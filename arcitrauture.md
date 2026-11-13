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
    end

    subgraph DataTier["3 Interconnected Databases Tier"]
        RedisCluster["Upstash Redis / Distributed Cache<br/>• Dashboard KPI Cache (15s)<br/>• Rate Limiting & Admin Tokens"]
        CoreDB[("Database 1: Core Platform DB<br/>cluster0.pyawg8c.mongodb.net (helping_services_core)<br/>• Master Users & Identities<br/>• Roles & Permissions")]
        CatalogDB[("Database 2: Product Catalog DB<br/>cluster0.vmzf51i.mongodb.net (helping_services_catalog)<br/>• Commercial Product Catalog<br/>• Inventory Counts & Categories")]
        PartnerDB[("Database 3: Operations & Partner DB<br/>cluster0.ahrotxv.mongodb.net (helping_services_partner)<br/>• Delivery Partners & KYC Submissions<br/>• Orders & Status Transitions<br/>• Wallets & Withdrawal Requests<br/>• Support Tickets, Ratings & Feedbacks<br/>• AppControl Maintenance State")]
        CoreDB <-->|"Cross-DB Bridge"| CatalogDB
        CatalogDB <-->|"Cross-DB Bridge"| PartnerDB
        PartnerDB <-->|"Cross-DB Bridge"| CoreDB
    end

    AdminHub -->|REST API & WSS| Gateway
    Gateway --> AdminBackend
    AdminBackend <-->|Distributed Cache| RedisCluster
    AdminBackend <-->|Connection Pool: getCoreDb()| CoreDB
    AdminBackend <-->|Connection Pool: getCatalogDb()| CatalogDB
    AdminBackend <-->|Connection Pool: getPartnerDb()| PartnerDB
    AdminBackend -->|Upload & Stream Assets| S3Storage
    AdminBackend -->|Dispatch Emails| EmailService
    AdminBackend -.->|Inter-Service Secret| PartnerBackend
    AdminBackend -.->|Inter-Service Secret| MainBackend
```

---

## 2. 3 Interconnected Databases Architecture

The Admin Sub-Backend connects to a high-throughput **triple-database clustered topology** using separate, dedicated Mongoose connection pools managed in `src/config/database.ts`:

```
+----------------------------------------------------------------------------------------------------+
| DATABASE 1: CORE PLATFORM DB (helping_services_core) — cluster0.pyawg8c.mongodb.net                |
+----------------------------------------------------------------------------------------------------+
| Accessor: getCoreDb()                                                                              |
| Primary Responsibility: Master identity, customer profiles, student verification & user roles      |
| Collections:                                                                                       |
|   - `User`: Customer profiles, phone numbers, roles ('user' | 'partner' | 'admin'), active states   |
+----------------------------------------------------------------------------------------------------+
                                                ^
                                                |  Interconnected Multi-Database Bridge
                                                v
+----------------------------------------------------------------------------------------------------+
| DATABASE 2: PRODUCT CATALOG DB (helping_services_catalog) — cluster0.vmzf51i.mongodb.net          |
+----------------------------------------------------------------------------------------------------+
| Accessor: getCatalogDb()                                                                           |
| Primary Responsibility: Commercial catalog, pricing in ₹, inventory stock counts & images           |
| Collections:                                                                                       |
|   - `Product`: Item names, categories, prices, discounts, stock quantities, and image URLs          |
|   - `Category`: Category hierarchies, slugs, and display sorting order                             |
+----------------------------------------------------------------------------------------------------+
                                                ^
                                                |  Interconnected Multi-Database Bridge
                                                v
+----------------------------------------------------------------------------------------------------+
| DATABASE 3: OPERATIONS & PARTNER DB (helping_services_partner) — cluster0.ahrotxv.mongodb.net      |
+----------------------------------------------------------------------------------------------------+
| Accessor: getPartnerDb()                                                                           |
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
|   - `AdminOtp`: One-time passcodes for administrative multi-factor email authentication            |
+----------------------------------------------------------------------------------------------------+
```

---

## 3. End-to-End Delivery Partner Approval Sequence

```mermaid
sequenceDiagram
    autonumber
    actor Admin as Operations Admin
    participant Frontend as Admin Management Panel
    participant Backend4 as Admin Sub-Backend (P8003)
    participant PartnerDB as Partner Operations DB
    participant Email as Nodemailer SMTP Service
    participant WebSocket as Admin WS Gateway (/ws/admin)
    actor Partner as Delivery Partner

    Admin->>Frontend: Open Pending Partner Applications
    Frontend->>Backend4: GET /api/v1/admin/partners/pending
    Backend4->>PartnerDB: Query { approvalStatus: 'pending' }
    PartnerDB-->>Backend4: Return partner dossiers + KYC URLs
    Backend4-->>Frontend: Render partner cards with Aadhaar/PAN/Selfie
    
    Admin->>Frontend: Inspect documents and click [APPROVE]
    Frontend->>Backend4: POST /api/v1/admin/partners/:user_id/verify { status: 'approved' }
    
    Backend4->>PartnerDB: Query highest numeric Pxxxxx identifier
    PartnerDB-->>Backend4: Return latest ID (e.g. P10005)
    Backend4->>Backend4: Generate next ID: P10006
    Backend4->>Backend4: Generate temporary password & hash via bcrypt
    
    Backend4->>PartnerDB: Update { partnerId: 'P10006', approvalStatus: 'approved', kycStatus: 'approved', passwordHash }
    PartnerDB-->>Backend4: Acknowledge write
    
    Backend4->>Email: Send Welcome Email (Partner ID + Temp Password)
    Email-->>Partner: Receive credentials & download link
    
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
    participant PartnerDB as Partner Operations DB
    participant WebSocket as Admin WS Gateway
    actor MobileClient as User & Partner Mobile Apps

    Admin->>Frontend: Trigger "Stop Customer App"
    Frontend->>Backend4: POST /api/v1/admin/app-control/user/stop { title, message }
    Backend4->>PartnerDB: Upsert AppControl { user_app.is_stopped: true }
    Backend4->>WebSocket: Broadcast 'app_control_changed'
    Backend4-->>Frontend: 200 OK (User App Paused)

    Note over MobileClient, Backend4: Mobile App Splash Screen Check
    MobileClient->>Backend4: GET /api/v1/app-control/status?app=user
    Backend4-->>MobileClient: { user_app: { is_stopped: true, title, message } }
    MobileClient->>MobileClient: Render blocking maintenance overlay
```
