# Helping Services Admin Sub-Backend — Business Rules (`rule.md`)

This document defines the administrative rules, access security controls, partner verification protocol, order reassignment constraints, payout reconciliation, and maintenance mode policies governing **`backend4-helping-services`** (Admin Sub-Backend, Port 8003).

---

## 1. Administrative Authentication & Security Rules

### Rule 1.1: Strict Email Whitelisting
- Only email addresses listed in `ADMIN_ALLOWED_EMAILS` (default: `helpingservicesteam@gmail.com`) can request or receive administrative login OTPs.
- Requests originating from non-whitelisted emails must be rejected immediately with `403 Forbidden` (`Access denied: The provided email is not authorized for administrative access`).

### Rule 1.2: One-Time Passcode (OTP) Lifecycle
- OTPs are 6-digit numeric strings valid for a maximum of 10 minutes (`OTP_EXPIRES_IN_MINUTES`).
- After 5 consecutive invalid verification attempts, the active OTP is permanently invalidated to mitigate brute-force attempts.
- In non-production environments with `ADMIN_DEV_OTP_ENABLED=true`, the static passcode `998877` is accepted for development and testing convenience.

### Rule 1.3: Administrative Role Isolation
- All administrative endpoints (under `/api/v1/admin/*` and administrative methods in `/api/v1/products`) require a signed Bearer JWT token with claim `role === 'admin'`.
- Tokens containing `role === 'partner'` or `role === 'user'` must immediately receive `403 Forbidden`.

### Rule 1.4: Inter-Service Secret Authentication
- Microservices communicating internally with `backend4` may supply the header `x-admin-sub-backend-secret`. If valid, inter-service operations are authorized without human interactive login.

---

## 2. Delivery Partner Verification & Approval Rules

### Rule 2.1: KYC Verification Pre-Condition
- A partner application can only be approved after inspection of:
  - Real legal name, phone number, and campus college name.
  - 12-digit Indian Aadhaar number and uploaded document photo.
  - 10-character Indian PAN card and uploaded document photo.
  - Live capture selfie photo.

### Rule 2.2: Unique 6-Digit Partner ID Generation
- Upon approval, if the applicant does not already have a valid `Pxxxxx` ID, the system must atomically generate the next available 6-digit identifier:
  - Must begin with `P` followed by 5 digits (e.g. `P10001`, `P10002`).
  - Monotonically increment based on the highest existing `Pxxxxx` record in the database.
  - Guarantee global uniqueness across all active and archived records.

### Rule 2.3: Initial Credential Provisioning & Notification
- Upon approval:
  1. The system creates a random 8-character alphanumeric temporary password.
  2. Hashes the password using `bcrypt` (10 salt rounds) and stores it in `passwordHash`.
  3. Updates `approvalStatus: 'approved'`, `kycStatus: 'approved'`, and records `approvedAt`.
  4. Automatically dispatches an official Welcome Email via Nodemailer containing the unique 6-digit Partner ID and temporary password.

### Rule 2.4: Administrative Rejection Protocol
- Upon rejection:
  1. The administrator must provide an operational rejection reason (e.g., blurred document, mismatching name, expired identification).
  2. Updates `approvalStatus: 'rejected'`, `kycStatus: 'rejected'`, and records `rejectionReason` and `rejectedAt`.
  3. Automatically dispatches a notification email explaining the decision with actionable feedback.

---

## 3. Order Management & Force-Reassignment Rules

### Rule 3.1: Partner Reassignment Constraint
- An administrator may force-assign or reassign an order to any registered delivery partner, provided:
  - The partner exists and has `approvalStatus === 'approved'`.
  - The partner does not have `isBlocked === true`.
- Upon reassignment, the order status transitions to `'assigned'`, partner contact details are populated, and an event is broadcast to the `/ws/admin` real-time channel.

### Rule 3.2: Order Cancellation Authority
- Administrators possess unilateral authority to force-cancel any order at any lifecycle stage prior to `'delivered'`.
- The administrative cancellation reason is appended to `special_instructions` for auditability.

---

## 4. Partner Payout & Virtual Wallet Reconciliation Rules

### Rule 4.1: Atomic Settlement Logic
- When a partner requests a payout (`WithdrawalRequest`), their virtual wallet deducts the amount from `balance` and credits it to `pendingWithdrawals`.
- **Upon Admin Approval (`status: 'completed' | 'approved'`)**:
  - The administrator records the banking or UPI transaction reference (e.g., UTR / transaction ID).
  - The amount is removed from `pendingWithdrawals` and added to `totalWithdrawn`.
- **Upon Admin Rejection (`status: 'rejected'`)**:
  - The requested amount is deducted from `pendingWithdrawals` and refunded back to the partner's active `balance`.
  - Admin notes explaining the rejection are preserved.

---

## 5. Maintenance Mode & Application Killswitch Rules

### Rule 5.1: Granular Target Isolation
- The killswitch operates on three distinct scopes:
  1. `'user'`: Pauses customer ordering while keeping the partner app online.
  2. `'partner'`: Pauses fleet delivery intake while keeping customer browsing active.
  3. `'all'`: Pauses the entire consumer and partner surface during critical infrastructure upgrades or severe weather emergencies.

### Rule 5.2: Public Splash Screen Check
- The endpoint `GET /api/v1/app-control/status?app=user|partner` is unauthenticated and cached with zero TTL to ensure mobile client splash screens receive instantaneous maintenance updates.

---

## 6. 2-Database Topology & Cross-Database Referential Integrity Rules

### Rule 6.1: Dedicated Cluster Isolation
- The Admin Sub-Backend must connect exclusively to its own dedicated databases (`helping_sub4_admin_governance` and `helping_sub4_admin_operations`) and never run blocking administrative writes against customer checkout databases (`helping_services_core`, `helping_services_catalog`, `helping_services_analytics`).
- Database 1 (`helping_sub4_admin_governance`) governs master users, admin credentials, product catalog, categories, OTPs, and audit logs.
- Database 2 (`helping_sub4_admin_operations`) governs delivery partners, live orders, fleet wallets, withdrawal requests, support tickets, ratings, feedbacks, and app killswitches.

### Rule 6.2: Cross-Database Referential Hydration via Bridge Service
- Cross-database relationships (such as an Order in Database 2 referencing a User or Product in Database 1) must be resolved via `CrossDatabaseBridgeService` using asynchronous parallel lookups (`Promise.all`), avoiding blocking sequential queries or illegal cross-cluster `$lookup` stages.
- The enriched bridge endpoints `/api/v1/admin/bridge/*` provide unified views of distributed records with zero cross-database locking.

### Rule 6.3: Administrative Audit Trail Immutability
- Every administrative mutation (partner verification, payout transition, product catalog modification, maintenance killswitch activation) must record an immutable entry in `AdminAuditLog` inside Database 1 (`helping_sub4_admin_governance`).
- Audit logs contain the admin's email, target resource, action type, changes delta, IP address, and user-agent string.
