# Helping Services Admin Sub-Backend — Algorithms & State Machines (`algorithms.md`)

This document details the mathematical algorithms, distributed data hydration pipelines, collision resolution methods, and state transition machines powering **`backend4-helping-services`** (Admin Sub-Backend, Port 8003).

---

## 1. 6-Digit Partner ID Generation Algorithm

### Mathematical Definition
Each delivery partner on the platform receives an administrative identifier $P_{id}$ conforming to the regular expression:
$$\text{Pattern} = \text{`^P[0-9]{5}\$'}$$

where $P_{id} \in \{P10001, P10002, \dots, P99999\}$.

### Monotonic Increment & Collision Resolution Procedure

```
                     +---------------------------------------------+
                     | Partner Approval Triggered: verifyPartner() |
                     +---------------------------------------------+
                                            |
                                            v
                     +---------------------------------------------+
                     | Query highest partnerId matching '^P[0-9]{5}$' |
                     +---------------------------------------------+
                                            |
                         +------------------+------------------+
                         |                                     |
                         v (Match Found)                       v (No Match)
             +-----------------------+              +-----------------------+
             | Parse numeric suffix: |              | Initialize baseline:  |
             |  N = parseInt(id[1:]) |              |       N = 10001       |
             |     N_next = N + 1    |              +-----------------------+
             +-----------------------+                         |
                         |                                     |
                         +------------------+------------------+
                                            |
                                            v
                                 +---------------------+
                                 | Candidate = "P" + N |
                                 +---------------------+
                                            |
                                            v
                              /---------------------------\
                             < Candidate Exists in DB?     >
                              \---------------------------/
                                      |             |
                                 YES  |             | NO
                                      v             v
                              +---------------+  +---------------------+
                              | N = N + 1     |  | Assign & Persist ID |
                              +---------------+  +---------------------+
```

---

## 2. Executive KPI Aggregation Pipeline

To avoid long running database operations and prevent latency spikes on active customer transactions, the KPI aggregation pipeline queries all 3 databases in parallel:

$$\text{GMV} = \sum_{i \in \text{Orders}} \text{total\_amount}_i$$
$$\text{Delivery Revenue} = \sum_{i \in \text{Orders}} \text{delivery\_fee}_i$$
$$\text{Platform Commission} = \lfloor \text{GMV} \times 0.10 \rfloor$$

### Distributed Concurrent Aggregation Routine
```typescript
const [
  totalUsers,
  totalPartners,
  onlinePartners,
  totalProducts,
  totalOrders,
  pendingOrders,
  deliveredOrders,
  revenueStats,
  pendingWithdrawals,
  openSupportTickets,
] = await Promise.all([
  UserModel.countDocuments(),
  PartnerModel.countDocuments({ isDeleted: false }),
  PartnerModel.countDocuments({ isOnline: true, isBlocked: false, isDeleted: false }),
  ProductModel.countDocuments(),
  OrderModel.countDocuments(),
  OrderModel.countDocuments({ status: { $in: ['pending', 'ringing', 'accepted', 'assigned'] } }),
  OrderModel.countDocuments({ status: 'delivered' }),
  OrderModel.aggregate([
    {
      $group: {
        _id: null,
        totalGmv: { $sum: '$total_amount' },
        totalDeliveryFee: { $sum: '$delivery_fee' },
      },
    },
  ]),
  WithdrawalModel.countDocuments({ status: 'pending' }),
  SupportTicketModel.countDocuments({ status: { $in: ['pending', 'in_progress'] } }),
]);
```

---

## 3. Partner Wallet Escrow & Payout Reconciliation State Machine

```mermaid
stateDiagram-v2
    [*] --> ActiveBalance : Partner completes delivery

    ActiveBalance --> PendingWithdrawal : Partner requests payout (Amount: A)
    note right of PendingWithdrawal
      balance = balance - A
      pendingWithdrawals = pendingWithdrawals + A
    end note

    PendingWithdrawal --> PayoutCompleted : Admin approves with UTR reference
    note right of PayoutCompleted
      pendingWithdrawals = pendingWithdrawals - A
      totalWithdrawn = totalWithdrawn + A
      Status: 'completed'
    end note

    PendingWithdrawal --> ActiveBalance : Admin rejects with reason
    note left of ActiveBalance
      pendingWithdrawals = pendingWithdrawals - A
      balance = balance + A (Refund)
      Status: 'rejected'
    end note

    PayoutCompleted --> [*]
```

---

## 4. Administrative Maintenance Killswitch State Transition

```mermaid
stateDiagram-v2
    [*] --> Operational : Default Startup
    
    Operational --> MaintenanceUser : stopUserApp()
    Operational --> MaintenancePartner : stopPartnerApp()
    Operational --> FullShutdown : stopAll()

    MaintenanceUser --> Operational : startUserApp()
    MaintenancePartner --> Operational : startPartnerApp()
    FullShutdown --> Operational : startAll()
```

- In `MaintenanceUser`: User checkout and ordering endpoints return HTTP 503 or display the maintenance modal; partner delivery tasks continue uninterrupted.
- In `MaintenancePartner`: Partners are prevented from switching on-duty; existing active customer orders can still be browsed.
- In `FullShutdown`: The entire ecosystem halts new orders, displaying the configured emergency broadcast title and message.

---

## 5. Cross-Database Referential Hydration Algorithm (`CrossDatabaseBridgeService`)

### Problem Formulation
Given an Order $O \in \text{Database 2 (Operations)}$, customer metadata $U \in \text{Database 1 (Governance)}$, and item catalog records $\{P_1, \dots, P_k\} \subset \text{Database 1 (Catalog)}$:
Traditional single-connection `$lookup` fails across decoupled cluster boundaries. Sequential waterfall queries induce $O(1 + 1 + k)$ network Round Trip Times (RTT).

### Algorithm: Concurrent Non-Blocking Hydration
1. **Fetch Primary Entity**:
   $$O = \text{OrderModel}_{\text{DB2}}.\text{findOne}(\{ \text{order\_id} \})$$
2. **Extract Referential Keys**:
   $$K_{\text{user}} = O.\text{user\_id} \lor O.\text{customer\_id}$$
   $$K_{\text{products}} = \{ \text{item.product\_id} \mid \text{item} \in O.\text{items} \}$$
3. **Execute Parallel Cross-Cluster Resolution**:
   $$\langle U, \mathbf{P} \rangle = \text{Promise.all}\left( [ \text{UserModel}_{\text{DB1}}.\text{findOne}(K_{\text{user}}), \text{ProductModel}_{\text{DB1}}.\text{find}(\{ \text{\_id} \in K_{\text{products}} \}) ] \right)$$
4. **Merge & Project**:
   $$\text{EnrichedOrder} = \text{Project}(O, U, \mathbf{P})$$
   Total execution time is bounded by:
   $$T_{\text{total}} \approx T_{\text{DB2}}(O) + \max\left(T_{\text{DB1}}(U), T_{\text{DB1}}(\mathbf{P})\right)$$
   reducing latency by up to $60\%$ compared to sequential hydration while maintaining complete cluster isolation.

---

## 6. Batched Cross-Database Hydration Algorithm ($O(N)$ Hash-Join)

When an administrator browses a paginated order list (e.g. 50 orders), executing 50 individual cross-database queries triggers $100+$ network roundtrips.

```
+---------------------------------------------------------------------------------------------------------+
| STEP 1: Query Batch from DB 2                                                                           |
| Orders = OrderModel.find().limit(50)                                                                    |
+---------------------------------------------------------------------------------------------------------+
                                                     |
                                                     v
+---------------------------------------------------------------------------------------------------------+
| STEP 2: Extract Distinct Foreign Keys                                                                   |
| U_ids = Set(orders.map(o => o.user_id)), P_ids = Set(orders.flatMap(o => o.items.map(i => i.product_id)))|
+---------------------------------------------------------------------------------------------------------+
                                                     |
                                                     v
+---------------------------------------------------------------------------------------------------------+
| STEP 3: Concurrently Fetch Remote Entities from DB 1                                                    |
| [Users, Products] = Promise.all([                                                                       |
|   UserModel.find({ _id: { $in: U_ids } }),                                                              |
|   ProductModel.find({ _id: { $in: P_ids } })                                                            |
| ])                                                                                                      |
+---------------------------------------------------------------------------------------------------------+
                                                     |
                                                     v
+---------------------------------------------------------------------------------------------------------+
| STEP 4: Build O(1) Memory Hash Indexes & Map in O(N)                                                    |
| userMap = Map(users.map(u => [u._id, u])), productMap = Map(products.map(p => [p._id, p]))             |
| EnrichedList = Orders.map(o => Assemble(o, userMap.get(o.user_id), o.items.map(p => productMap.get(p))))|
+---------------------------------------------------------------------------------------------------------+
```

Total Database RTT: Exactly **2 RTTs** (independent of batch size $N$).

---

## 7. Constant-Time Authentication & Atomic Brute-Force Lockout

### Timing-Safe Evaluation
To defeat timing analysis side-channel attacks on OTP evaluation:
$$T(\text{compare}(A, B)) = C \quad \forall A, B \text{ with } |A| = |B|$$
implemented via `crypto.timingSafeEqual` in `timingSafeEqualString`.

### Atomic Compare-And-Swap (CAS) Lockout
Incorrect OTP verification atomically increments the attempt counter:
$$\text{AdminOtpModel}.\text{findByIdAndUpdate}(\text{id}, \{ \$inc: \{ \text{attempts}: 1 \} \})$$
If $\text{attempts} \ge 5$, the token is immediately pruned from the database, precluding concurrent brute-force race conditions.

---

## 8. Financial Reconciliation & Double-Spending Prevention

To prevent double-spending or wallet corruption on payout approvals:
1. **Precondition State Check**:
   $$\text{status}_{\text{current}} = \text{'pending'}$$
2. **Atomic CAS Transition**:
   $$\text{WithdrawalModel}.\text{findOneAndUpdate}(\{ \text{\_id}: id, \text{status}: \text{'pending'} \}, \{ \$set: \{ \text{status}: \text{newStatus} \} \})$$
   Fails immediately with HTTP 400 if already transitioned by another concurrent administrator.
3. **Atomic Virtual Wallet Settlement**:
   $$\text{PartnerWalletModel}.\text{findOneAndUpdate}(\{ \text{partnerId} \}, \{ \$inc: \{ \text{pendingWithdrawals}: -A, \text{totalWithdrawn}: A \} \})$$
   guaranteeing mathematical ledger conservation:
   $$\Delta \text{Balance}_{\text{ledger}} = 0$$

---

## 9. Partner Suspension & Real-Time Fleet Isolation State Machine

When an administrator freezes a partner account via `togglePartnerBlock(partnerId, isBlocked, reason)`:
1. **Atomic Ingress Guard**:
   $$\text{Partner}.\text{isBlocked} \leftarrow \text{true}$$
2. **Immediate Fleet Eviction**:
   $$\text{Partner}.\text{isOnline} \leftarrow \text{false}$$
   preventing proximity matching engines from dispatching new active orders to the rider.
3. **Real-Time WebSocket Broadcast**:
   Dispatches event `partner_status_changed` to immediately synchronize operational dashboards and disconnect the partner's active navigation session.
4. **Immutable Audit Ledger**:
   Records `BLOCK_PARTNER` with operator email, timestamp, and audit trail metadata.

---

## 10. Administrative Order Transition Graph & Immutability Protection

Orders follow a directed acyclic state transition graph:
$$\text{pending} \rightarrow \text{ringing} \rightarrow \text{accepted} \rightarrow \text{assigned} \rightarrow \text{document\_picked\_up} \rightarrow \text{out\_for\_delivery} \rightarrow \text{delivered}$$
or transition to terminal state $\text{cancelled}$.

### Terminal State Immutability
Once $\text{status} = \text{delivered}$, any reverse state modification is rejected:
$$\text{If } \text{order.status} = \text{'delivered'} \wedge \text{targetStatus} \ne \text{'delivered'} \implies \text{Throw BadRequestException}$$
protecting customer fulfillment records, billing reconciliations, and payout allocations from accidental rollbacks.



