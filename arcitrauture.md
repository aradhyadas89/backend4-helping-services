# Helping Services Admin Sub-Backend — Architecture (`arcitrauture.md`)

This document defines the architectural topology, distributed locking mechanisms, external integrations, multi-database routing, and cross-tier sequence diagrams powering **`backend4-helping-services`** (Admin Sub-Backend, Port 8003).

---

## 1. System Topology & Microservice Boundaries

```mermaid
flowchart TD
    subgraph Clients["Frontend Client Surfaces"]
        UserApp["Helping Services User App<br/>(Customer Ordering, P8000)"]
        PartnerPortal["Helping Services Partner Mobile App<br/>(Duty, Orders, Wallet, Telemetry, P8002)"]
        AdminHub["Admin Management Panel<br/>(React + Vite + Tailwind, P5173 / P3000)"]
    end

    subgraph Gateways["Ingress & Gateways"]
        Gateway["Cloudflare / Reverse Proxy / API Gateway"]
    end

    subgraph Services["Microservices Tier"]
        MainBackend["Main Backend (P8000)<br/>Helper-FullStack-Backend<br/>• Catalog & Products<br/>• User Cart & Orders Gateway"]
        TelemetryBackend["Telemetry Sub-Backend (P8001)<br/>backend2-helping-service<br/>• Live Map & Fleet Tracking<br/>• Geofence Zone Breaches"]
        PartnerBackend["Partner Sub-Backend (P8002)<br/>backend3-helping-services<br/>• Partner KYC & ID Generator<br/>• Atomic Order Acceptance<br/>• Dual-Phase OTP Handshakes<br/>• Wallet Ledger & Settlement"]
        AdminBackend["Admin Sub-Backend (P8003)<br/>backend4-helping-services<br/>• Executive KPI Aggregator<br/>• Partner KYC Approvals & 6-Digit ID<br/>• Order Force-Assignment<br/>• Payout Escrow Approvals<br/>• Emergency Maintenance Killswitch<br/>• WebSocket Live Feed"]
    end

    subgraph CloudStorage["Cloud Object Storage & External Services"]
        S3Storage["Cloudflare R2 / Supabase S3 Storage<br/>(Product Images & Documents)"]
        EmailService["Nodemailer SMTP Transporter<br/>(Admin OTPs, Partner Credentials & Rejection Notices)"]
        GoogleSheets["Google Sheets Service<br/>(KYC Roster & Financial Ledger Mirror)"]
    end

    subgraph MainDBTier["Main Backend Databases Tier"]
        MainCoreDB[("Main Core DB<br/>helping_services_core")]
        MainCatalogDB[("Main Catalog DB<br/>helping_services_catalog")]
        MainAnalyticsDB[("Main Analytics DB<br/>helping_services_analytics")]
    end

    subgraph Sub4DataTier["Sub-Backend 4: 2 Dedicated Interconnected Databases Tier"]
        RedisCluster["Upstash Redis / Distributed Cache<br/>• Dashboard KPI Cache (15s)<br/>• Rate Limiting & Admin Tokens"]
        
        Sub4GovDB[("Database 1: Admin Governance & Catalog DB<br/>(helping_sub4_admin_governance)<br/>• Master Users & Admin Identities<br/>• Product Catalog & Categories<br/>• Admin OTPs & Security Audit Logs")]
        
        Sub4OpsDB[("Database 2: Admin Operations & Fleet DB<br/>(helping_sub4_admin_operations)<br/>• Delivery Partners & KYC Submissions<br/>• Orders & Status Transitions<br/>• Partner Wallets & Payouts Escrow<br/>• Support Tickets, Ratings & Feedbacks<br/>• AppControl Emergency Killswitch")]
        
        Sub4GovDB <==>|"CrossDatabaseBridgeService<br/>(Parallel Non-Blocking Hydration)"| Sub4OpsDB
    end

    AdminHub -->|REST API & WSS| Gateway
    Gateway --> AdminBackend
    AdminBackend <-->|Distributed Cache| RedisCluster
    AdminBackend <-->|Connection Pool: getAdminGovernanceDb()| Sub4GovDB
    AdminBackend <-->|Connection Pool: getAdminOperationsDb()| Sub4OpsDB
    AdminBackend -->|Upload & Stream Assets| S3Storage
    AdminBackend -->|Dispatch Emails| EmailService
    AdminBackend -->|Audit Ledger Mirror| GoogleSheets
    AdminBackend -.->|Inter-Service Secret| PartnerBackend
    AdminBackend -.->|Inter-Service Secret| MainBackend
```

---

## 2. 2 Interconnected Databases Architecture

Sub-Backend 4 operates with **2 dedicated databases** that are physically isolated from the main backend databases (`helping_services_core`, `helping_services_catalog`, `helping_services_analytics`). This guarantees that heavy administrative aggregations, KYC document reviews, and executive reporting never degrade high-frequency student checkout transactions:

```
+----------------------------------------------------------------------------------------------------+
| DATABASE 1: ADMIN GOVERNANCE & CATALOG DB (helping_sub4_admin_governance)                         |
+----------------------------------------------------------------------------------------------------+
| Accessor: getAdminGovernanceDb() (aliases: getCoreDb(), getCatalogDb())                            |
| Primary Responsibility: Master identity governance, commercial product catalog, audit logs          |
| Collections:                                                                                       |
|   - `User`: Customer profiles, phone numbers, roles ('user' | 'partner' | 'admin'), active states   |
|   - `Product`: Item names, categories, prices in ₹, stock counts, image URLs, active flags         |
|   - `Category`: Category hierarchies, slugs, and display sorting order                             |
|   - `AdminOtp`: One-time passcodes for administrative multi-factor email authentication            |
|   - `AdminAuditLog`: Immutable audit trail for partner approvals, payouts, and killswitch actions  |
+----------------------------------------------------------------------------------------------------+
                                                ^
                                                |  Interconnected via CrossDatabaseBridgeService
                                                |  (Parallel Non-Blocking In-Memory Hydration)
                                                v
+----------------------------------------------------------------------------------------------------+
| DATABASE 2: ADMIN OPERATIONS & FLEET DB (helping_sub4_admin_operations)                           |
+----------------------------------------------------------------------------------------------------+
| Accessor: getAdminOperationsDb() (alias: getPartnerDb())                                           |
| Primary Responsibility: Partner KYC verification, live orders, wallet escrow, support & killswitch |
| Collections:                                                                                       |
|   - `Partner`: KYC dossier (Aadhaar, PAN, selfie), 6-digit Pxxxxx ID, approval status, GPS points   |
|   - `Order`: Active trips, delivery statuses, assigned partners, items, total amounts              |
|   - `WithdrawalRequest`: Partner payout requests, status ('pending', 'approved', 'rejected')       |
|   - `PartnerWallet`: Virtual balance, pending withdrawals, total withdrawn ledger                  |
|   - `SupportTicket`: User and partner support tickets, resolution timestamps, admin notes          |
|   - `Rating`: Customer delivery ratings, reviews, moderation flags (is_hidden)                     |
|   - `Feedback`: In-app user feedback, category distribution, official administrative replies       |
|   - `AppControl`: Maintenance mode toggle for user and partner applications                        |
+----------------------------------------------------------------------------------------------------+
```

### Interconnection via `CrossDatabaseBridgeService`
Because MongoDB does not allow cross-database or cross-cluster `$lookup` stages on separate connection pools without Atlas Data Federation, Sub-Backend 4 uses `CrossDatabaseBridgeService` to achieve high-performance referential joins:
1. **Enriched Orders (`GET /api/v1/admin/bridge/order/:order_id/enriched`)**: Queries Database 2 for the order, then simultaneously executes parallel queries against Database 1 to hydrate the customer's full academic profile and real-time product inventory counts.
2. **Enriched Partner Dossiers (`GET /api/v1/admin/bridge/partner/:partner_id/dossier`)**: Queries Database 2 for the partner KYC record and wallet ledger, then joins with Database 1 to verify student registration and campus identity.
3. **Interconnection Statistics (`GET /api/v1/admin/bridge/stats`)**: Validates live socket states, pool capacities, and collection sets across both databases.

---

## 3. End-to-End Delivery Partner Approval Sequence

```mermaid
sequenceDiagram
    autonumber
    actor Admin as Operations Admin
    participant Frontend as Admin Management Panel
    participant Backend4 as Admin Sub-Backend (P8003)
    participant GovDB as Database 1 (Governance)
    participant OpsDB as Database 2 (Operations)
    participant Email as Nodemailer SMTP Service
    participant Sheets as Google Sheets Ledger
    participant WebSocket as Admin WS Gateway (/ws/admin)
    actor Partner as Delivery Partner

    Admin->>Frontend: Open Pending Partner Applications
    Frontend->>Backend4: GET /api/v1/admin/partners/pending
    Backend4->>OpsDB: Query { approvalStatus: 'pending' }
    OpsDB-->>Backend4: Return partner dossiers + KYC URLs
    Backend4-->>Frontend: Render partner cards with Aadhaar/PAN/Selfie
    
    Admin->>Frontend: Inspect documents and click [APPROVE]
    Frontend->>Backend4: POST /api/v1/admin/partners/:user_id/verify { status: 'approved' }
    
    Backend4->>OpsDB: Query highest numeric Pxxxxx identifier
    OpsDB-->>Backend4: Return latest ID (e.g. P10005)
    Backend4->>Backend4: Generate next ID: P10006
    Backend4->>Backend4: Generate temporary password & hash via bcrypt
    
    Backend4->>OpsDB: Update { partnerId: 'P10006', approvalStatus: 'approved', kycStatus: 'approved', passwordHash }
    OpsDB-->>Backend4: Acknowledge write
    
    Backend4->>GovDB: Log Administrative Action in AdminAuditLog
    GovDB-->>Backend4: Acknowledge audit record
    
    Backend4->>Email: Send Welcome Email (Partner ID + Temp Password)
    Email-->>Partner: Receive credentials & download link
    
    Backend4->>Sheets: Append/Update Partner in Google Sheets
    Backend4->>WebSocket: Broadcast 'partner_verified' event
    WebSocket-->>Frontend: Live update dashboard counters
    
    Backend4-->>Frontend: 200 OK (Partner Approved)
```

---

## 4. Emergency Killswitch & Maintenance Architecture

```mermaid
sequenceDiagram
    autonumber
    actor Admin as Operations Admin
    participant Frontend as Admin Management Panel
    participant Backend4 as Admin Sub-Backend (P8003)
    participant GovDB as Database 1 (Governance)
    participant OpsDB as Database 2 (Operations)
    participant WebSocket as Admin WS Gateway
    actor MobileClient as User & Partner Mobile Apps

    Admin->>Frontend: Trigger "Stop Customer App"
    Frontend->>Backend4: POST /api/v1/admin/app-control/user/stop { title, message }
    Backend4->>OpsDB: Upsert AppControl { user_app.is_stopped: true }
    Backend4->>GovDB: Record Killswitch action in AdminAuditLog
    Backend4->>WebSocket: Broadcast 'app_control_changed'
    Backend4-->>Frontend: 200 OK (User App Paused)

    Note over MobileClient, Backend4: Mobile App Splash Screen Check
    MobileClient->>Backend4: GET /api/v1/app-control/status?app=user
    Backend4-->>MobileClient: { user_app: { is_stopped: true, title, message } }
    MobileClient->>MobileClient: Render blocking maintenance overlay
```
