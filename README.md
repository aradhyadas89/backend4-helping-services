# Helping Services — Admin Sub-Backend (`backend4-helping-services`)

[![Node.js Version](https://img.shields.io/badge/Node.js-v22%20LTS-green.svg)](https://nodejs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-blue.svg)](https://www.typescriptlang.org/)
[![Express](https://img.shields.io/badge/Express-4.21-lightgrey.svg)](https://expressjs.com/)
[![Database](https://img.shields.io/badge/MongoDB-3--Database%20Cluster-forestgreen.svg)](https://www.mongodb.com/atlas)
[![Cache](https://img.shields.io/badge/Cache-Upstash%20Redis-red.svg)](https://upstash.com/)
[![License](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

The **Admin Sub-Backend** (`backend4-helping-services`, running on port **8003**) is the administrative engine of the **Helping Services** ecosystem. It powers the [Admin Management Panel](file:///e:/AdminPnel) and orchestrates executive control across all sub-backend microservices.

---

## 1. Core Architectural Pillars

- **Zero-Trust Administrative Authentication**: Restricted OTP-based authentication via Nodemailer SMTP with 6-digit numeric passcodes, rate limits, attempt throttling, and signed JWT Bearer authorization.
- **2-Database Dedicated & Interconnected Topology**:
  - The Admin Sub-Backend connects to **2 dedicated MongoDB databases** that are completely separate from the main backend's databases (`helping_services_core`, `helping_services_catalog`, `helping_services_analytics`):
    1. **Database 1: Admin Governance & Catalog DB (`helping_sub4_admin_governance`)**: Master User profiles, campus IDs, product inventory, categories, admin credentials, OTPs, and immutable audit logs.
    2. **Database 2: Admin Operations & Fleet DB (`helping_sub4_admin_operations`)**: Delivery partner KYC dossiers, live orders, fleet wallets, withdrawal requests, support tickets, ratings, feedbacks, and app killswitches.
  - Interconnected via `CrossDatabaseBridgeService` with parallel non-blocking hydration and `/api/v1/admin/bridge/*` endpoints.
- **Delivery Partner KYC & 6-Digit ID Engine**:
  - Administrative review interface for Aadhaar, PAN card, and live selfie photos.
  - **Approval Pipeline**: Generates official 6-digit Partner ID (`Pxxxxx`), creates temporary cryptographically hashed credentials, updates approval states, and dispatches a welcome email with credentials.
  - **Rejection Protocol**: Records operational justification and dispatches an automated notification email.
- **Live Operations & Executive Dashboard**: Aggregates platform-wide GMV, total delivered orders, active online delivery partners, and live GPS coordinate streams.
- **Order Force-Assignment & Moderation**: Emergency partner re-assignment and order cancellation controls.
- **Product & Inventory Catalog**: Full CRUD with Cloudflare R2 / Supabase S3 asset uploads and direct public streaming.
- **Partner Escrow Payouts**: Review and approval/rejection of UPI and Bank Transfer withdrawal requests with automatic ledger balance reconciliation.
- **Real-Time WebSocket Gateway (`/ws/admin`)**: Low-latency event streaming for online partner status updates, incoming orders, and critical distress alerts.
- **Emergency Killswitch & Maintenance System**: Real-time stop/start control over customer and partner applications with public splash screen status endpoints.

---

## 2. Microservice Topology

```
                                  +------------------------------------+
                                  |         CLIENT SURFACES            |
                                  +------------------------------------+
                                     |               |               |
                                     v               v               v
                        +------------------+ +---------------+ +---------------+
                        | Customer User App| | Partner Portal| |  Admin Panel  |
                        |     (P8000)      | |    (P8002)    | |  (React+Vite) |
                        +------------------+ +---------------+ +---------------+
                                     |               |               |
                                     +---------------+---------------+
                                                     |
                                                     v
                                  +------------------------------------+
                                  |            API GATEWAY             |
                                  +------------------------------------+
                                                     |
                         +---------------------------+---------------------------+
                         |                           |                           |
                         v                           v                           v
              +======================+    +======================+    +======================+
              |     Main Backend     |    | Telemetry Sub-Backend|    |   Admin Sub-Backend  |
              |Helper-FullStack-Bcknd|    |backend2-helping-serv |    |backend4-helping-serv |
              |     (Port 8000)      |    |     (Port 8001)      |    |     (Port 8003)      |
              +======================+    +======================+    +======================+
                         |                           |                           |
                         +---------------------------+---------------------------+
                                                     |
                                                     v
                         +=======================================================+
                         |      SUB-BACKEND 4: 2 DEDICATED INTERCONNECTED DBS    |
                         +=======================================================+
                         |  1. Admin Governance DB (helping_sub4_admin_governance)|
                         |     • Users, Catalog, Admin OTPs, Admin Audit Logs    |
                         |  2. Admin Operations DB (helping_sub4_admin_operations)|
                         |     • Partners, Orders, Wallets, Tickets, App Control |
                         |     (Interconnected via CrossDatabaseBridgeService)   |
                         +=======================================================+
                         |  Main Backend DBs: helping_services_{core,catalog,...}|
                         +=======================================================+
```

---

## 3. Directory Layout

```
backend4-helping-services/
├── src/
│   ├── config/             # Environment, Database Pools, Logger, S3, Redis
│   │   ├── env.ts
│   │   ├── database.ts
│   │   ├── logger.ts
│   │   ├── redis.ts
│   │   └── s3Storage.ts
│   ├── middlewares/        # Auth guards, correlation ID, error handling, file upload
│   │   ├── auth.ts
│   │   ├── correlation.ts
│   │   ├── errorHandler.ts
│   │   └── upload.ts
│   ├── models/             # Mongoose schemas for all 3 database namespaces
│   │   ├── AdminOtp.ts
│   │   ├── AppControl.ts
│   │   ├── Category.ts
│   │   ├── Feedback.ts
│   │   ├── Order.ts
│   │   ├── Partner.ts
│   │   ├── PartnerWallet.ts
│   │   ├── Product.ts
│   │   ├── Rating.ts
│   │   ├── SupportTicket.ts
│   │   ├── User.ts
│   │   └── WithdrawalRequest.ts
│   ├── routes/             # REST API endpoint routers
│   │   ├── adminAuthRoutes.ts
│   │   ├── appControlRoutes.ts
│   │   ├── dashboardRoutes.ts
│   │   ├── feedbackRoutes.ts
│   │   ├── healthRoutes.ts
│   │   ├── index.ts
│   │   ├── orderRoutes.ts
│   │   ├── partnerRoutes.ts
│   │   ├── productRoutes.ts
│   │   ├── ratingRoutes.ts
│   │   ├── supportRoutes.ts
│   │   ├── userRoutes.ts
│   │   └── withdrawalRoutes.ts
│   ├── schemas/            # Zod request validation schemas
│   │   └── index.ts
│   ├── services/           # Core business logic & database orchestration
│   │   ├── adminAuthService.ts
│   │   ├── appControlService.ts
│   │   ├── catalogService.ts
│   │   ├── dashboardService.ts
│   │   ├── feedbackService.ts
│   │   ├── orderManagementService.ts
│   │   ├── partnerVerificationService.ts
│   │   ├── payoutService.ts
│   │   ├── ratingService.ts
│   │   ├── supportService.ts
│   │   └── userManagementService.ts
│   ├── types/              # Comprehensive TypeScript interfaces
│   │   └── index.ts
│   ├── utils/              # Email transporter, OTP generator, ID generator
│   │   ├── emailService.ts
│   │   └── idGenerator.ts
│   ├── websocket/          # Real-time WebSocket server
│   │   └── adminWebSocket.ts
│   ├── app.ts              # Express application factory & middleware chain
│   └── server.ts           # HTTP & WS server lifecycle bootstrap
├── tests/                  # Automated Jest & Supertest integration suite
│   ├── appControl.test.ts
│   ├── auth.test.ts
│   ├── partnerVerification.test.ts
│   ├── products.test.ts
│   └── setup.ts
├── Dockerfile
├── docker-compose.yml
├── jest.config.js
├── package.json
├── tsconfig.json
├── arcitrauture.md
├── rule.md
├── algorithms.md
└── README.md
```

---

## 4. API Specification Summary

### 4.1 Admin Authentication (`/api/v1/auth/admin`)
| Method | Endpoint | Description |
| ------ | -------- | ----------- |
| `POST` | `/request-otp` | Sends 6-digit OTP to authorized admin email |
| `POST` | `/verify-otp` | Validates OTP & returns JWT access & refresh tokens |

### 4.2 Executive Dashboard (`/api/v1/admin/dashboard`)
| Method | Endpoint | Description |
| ------ | -------- | ----------- |
| `GET` | `/` | Platform KPIs, GMV, total orders, partner counts |
| `GET` | `/map` | Live online delivery partner GPS coordinates |
| `GET` | `/growth` | 30-day time-series user and partner growth curves |
| `GET` | `/traffic` | Order type breakdown and hourly volume distribution |

### 4.3 Delivery Partner KYC & Verification (`/api/v1/admin/partners`)
| Method | Endpoint | Description |
| ------ | -------- | ----------- |
| `GET` | `/` | List partners (filters: `status`, `skip`, `limit`) |
| `GET` | `/pending` | List pending verification applications |
| `GET` | `/:partnerId` | Detailed partner KYC dossier & document URLs |
| `POST` | `/:user_id/verify` | Approve or reject partner application |
| `POST` | `/:partnerId/approve` | Direct approval with `Pxxxxx` ID & password email |
| `POST` | `/:partnerId/reject` | Direct rejection with reason & email dispatch |
| `PATCH` | `/:partnerId` | Modify partner profile fields |

### 4.4 User & Role Management (`/api/v1/admin/users`)
| Method | Endpoint | Description |
| ------ | -------- | ----------- |
| `GET` | `/` | List users with pagination and role filter |
| `PATCH` | `/:user_id/status` | Activate or deactivate user account |
| `PATCH` | `/:user_id/role` | Elevate or modify user role (`user`, `partner`, `admin`) |
| `DELETE` | `/:user_id` | Permanently delete user |

### 4.5 Product Catalog Management (`/api/v1/products`)
| Method | Endpoint | Description |
| ------ | -------- | ----------- |
| `GET` | `/` | List catalog products (public/admin) |
| `GET` | `/:id` | Single product details |
| `GET` | `/:id/image` | Direct image streaming endpoint |
| `POST` | `/` | Create product (JSON) |
| `PUT` | `/:id` | Update product details |
| `POST` | `/:id/upload-image` | Upload image file (Multipart form) |
| `DELETE` | `/:id` | Remove product |

### 4.6 Partner Payouts & Escrow (`/api/v1/admin/withdrawals`)
| Method | Endpoint | Description |
| ------ | -------- | ----------- |
| `GET` | `/` | List withdrawal requests (pending, approved, rejected) |
| `POST` | `/:request_id/process` | Approve/reject payout with reference & wallet reconciliation |

### 4.7 Support, Ratings & Feedback
| Method | Endpoint | Description |
| ------ | -------- | ----------- |
| `GET` | `/api/v1/admin/support-tickets` | List customer support tickets |
| `PATCH` | `/api/v1/admin/support-tickets/:id/status` | Mark ticket solved with admin resolution notes |
| `GET` | `/api/v1/admin/ratings` | List ratings and reviews |
| `PATCH` | `/api/v1/admin/ratings/:id/moderate` | Moderate or hide inappropriate reviews |
| `GET` | `/api/v1/feedback/admin/all` | Query app feedback entries |
| `GET` | `/api/v1/feedback/admin/summary` | Categorical feedback summary & average rating |
| `PATCH` | `/api/v1/feedback/admin/:id` | Update feedback status & add official admin response |

### 4.8 App Control & Emergency Killswitch
| Method | Endpoint | Description |
| ------ | -------- | ----------- |
| `GET` | `/api/v1/admin/app-control` | Current user & partner maintenance status |
| `GET` | `/api/v1/app-control/status` | **Public** status check for mobile splash screen |
| `PATCH` | `/api/v1/admin/app-control` | Unified maintenance settings update |
| `POST` | `/api/v1/admin/app-control/user/stop` | Pause Customer (User) App |
| `POST` | `/api/v1/admin/app-control/user/start` | Resume Customer (User) App |
| `POST` | `/api/v1/admin/app-control/partner/stop` | Pause Delivery Partner App |
| `POST` | `/api/v1/admin/app-control/partner/start` | Resume Delivery Partner App |
| `POST` | `/api/v1/admin/app-control/stop-all` | Emergency halt all services |
| `POST` | `/api/v1/admin/app-control/start-all` | Resume all operations |

---

## 5. Getting Started

### Prerequisites
- Node.js >= 22.0.0
- npm >= 10.0.0
- MongoDB Atlas account or local MongoDB instance

### Installation
```bash
git clone https://github.com/aradhyadas89/backend4-helping-services.git
cd backend4-helping-services
npm install
```

### Environment Configuration
Copy `.env.example` to `.env` and verify database and email credentials:
```bash
cp .env.example .env
```

### Development Server
```bash
npm run dev
```

### Build & Production
```bash
npm run build
npm start
```

### Running Tests
```bash
npm test
```
