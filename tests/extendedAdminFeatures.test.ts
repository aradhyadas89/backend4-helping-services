import request from 'supertest';
import { app } from '../src/app';
import { getPartnerModel } from '../src/models/Partner';
import { getOrderModel } from '../src/models/Order';
import { getWithdrawalRequestModel } from '../src/models/WithdrawalRequest';
import { getSupportTicketModel } from '../src/models/SupportTicket';
import { getUserModel } from '../src/models/User';
import './setup';

describe('Extended Administrative Operations & Analytics Suite', () => {
  let adminToken: string;

  beforeEach(async () => {
    const reqRes = await request(app)
      .post('/api/v1/auth/admin/request-otp')
      .send({ email: 'helpingservicesteam@gmail.com' });
    const otp = reqRes.body.data.dev_otp || '998877';

    const verifyRes = await request(app)
      .post('/api/v1/auth/admin/verify-otp')
      .send({ email: 'helpingservicesteam@gmail.com', otp });

    adminToken = verifyRes.body.data.access_token;
  });

  // ==========================================
  // 1. User Management & Analytics
  // ==========================================
  describe('User Provisioning & Statistics', () => {
    it('should provision a new user via POST /api/v1/admin/users', async () => {
      const res = await request(app)
        .post('/api/v1/admin/users')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'Aakash Verma',
          email: 'aakash.verma@college.edu',
          phone: '9876543210',
          college: 'IIT Delhi',
          role: 'user',
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.name).toBe('Aakash Verma');
      expect(res.body.data.email).toBe('aakash.verma@college.edu');
      expect(res.body.data.role).toBe('user');
    });

    it('should reject creating duplicate user with the same email', async () => {
      await request(app)
        .post('/api/v1/admin/users')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'Priya Singh',
          email: 'priya.singh@campus.edu',
          phone: '9123456789',
        });

      const duplicateRes = await request(app)
        .post('/api/v1/admin/users')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'Priya Singh Copy',
          email: 'priya.singh@campus.edu',
          phone: '9123456789',
        });

      expect(duplicateRes.status).toBe(400);
      expect(duplicateRes.body.success).toBe(false);
      expect(duplicateRes.body.message).toContain('already exists');
    });

    it('should retrieve comprehensive user statistics via GET /api/v1/admin/users/stats', async () => {
      const UserModel = getUserModel();
      await UserModel.create([
        { name: 'Student 1', email: 's1@univ.edu', role: 'user', is_active: true },
        { name: 'Student 2', email: 's2@univ.edu', role: 'user', is_active: false },
        { name: 'Rider 1', email: 'r1@univ.edu', role: 'partner', is_active: true },
        { name: 'Admin Staff', email: 'adm1@univ.edu', role: 'admin', is_active: true },
      ]);

      const res = await request(app)
        .get('/api/v1/admin/users/stats')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.total_users).toBeGreaterThanOrEqual(4);
      expect(res.body.data.role_breakdown.user).toBeGreaterThanOrEqual(2);
      expect(res.body.data.role_breakdown.partner).toBeGreaterThanOrEqual(1);
      expect(res.body.data.active_users).toBeGreaterThanOrEqual(3);
      expect(res.body.data.inactive_users).toBeGreaterThanOrEqual(1);
    });
  });

  // ==========================================
  // 2. Partner Fleet Control & Auditing
  // ==========================================
  describe('Partner Fleet Control & Auditing', () => {
    it('should toggle partner block status and take them offline via PATCH /api/v1/admin/partners/:id/block', async () => {
      const PartnerModel = getPartnerModel();
      const partner = await PartnerModel.create({
        partnerId: 'P10001',
        name: 'Rohan Sharma',
        email: 'rohan.sharma@delivery.com',
        phone: '9888877777',
        approvalStatus: 'approved',
        kycStatus: 'approved',
        isOnline: true,
        isBlocked: false,
        isDeleted: false,
      });

      // Freeze partner
      const blockRes = await request(app)
        .patch(`/api/v1/admin/partners/${partner._id}/block`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          is_blocked: true,
          reason: 'Customer complaint regarding package tampering',
        });

      expect(blockRes.status).toBe(200);
      expect(blockRes.body.success).toBe(true);
      expect(blockRes.body.data.is_blocked).toBe(true);
      expect(blockRes.body.data.is_online).toBe(false);

      // Unfreeze partner
      const unblockRes = await request(app)
        .patch(`/api/v1/admin/partners/${partner._id}/block`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          is_blocked: false,
          reason: 'Cleared after internal review',
        });

      expect(unblockRes.status).toBe(200);
      expect(unblockRes.body.data.is_blocked).toBe(false);
    });

    it('should return partner fleet statistics via GET /api/v1/admin/partners/stats', async () => {
      const PartnerModel = getPartnerModel();
      await PartnerModel.create([
        {
          partnerId: 'P10002',
          name: 'Partner 2',
          email: 'p2@fleet.com',
          phone: '9888877778',
          approvalStatus: 'pending',
          kycStatus: 'submitted',
          isOnline: false,
          isBlocked: false,
          isDeleted: false,
          deliveryMode: 'bike',
        },
        {
          partnerId: 'P10003',
          name: 'Partner 3',
          email: 'p3@fleet.com',
          phone: '9888877779',
          approvalStatus: 'approved',
          kycStatus: 'approved',
          isOnline: true,
          isBlocked: false,
          isDeleted: false,
          deliveryMode: 'bicycle',
        },
      ]);

      const res = await request(app)
        .get('/api/v1/admin/partners/stats')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.total_partners).toBeGreaterThanOrEqual(2);
      expect(res.body.data.pending_verifications).toBeGreaterThanOrEqual(1);
      expect(res.body.data.approved_partners).toBeGreaterThanOrEqual(1);
      expect(res.body.data.online_partners).toBeGreaterThanOrEqual(1);
    });

    it('should export partner roster as CSV via GET /api/v1/admin/partners/export/csv', async () => {
      const PartnerModel = getPartnerModel();
      await PartnerModel.create({
        partnerId: 'P10004',
        name: 'Karan Mehra',
        email: 'karan.mehra@delivery.com',
        phone: '9998887771',
        approvalStatus: 'approved',
        kycStatus: 'approved',
        isOnline: true,
        isBlocked: false,
        isDeleted: false,
        deliveryMode: 'bike',
        walletBalance: 2500,
      });

      const res = await request(app)
        .get('/api/v1/admin/partners/export/csv')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.header['content-type']).toContain('text/csv');
      expect(res.text).toContain('Partner ID,Name,Email,Phone,Delivery Mode');
      expect(res.text).toContain('Karan Mehra');
      expect(res.text).toContain('P10004');
    });
  });

  // ==========================================
  // 3. Order Lifecycle Enhancements
  // ==========================================
  describe('Order Lifecycle & Statistics', () => {
    it('should update order status via PATCH /api/v1/admin/orders/:order_id/status', async () => {
      const OrderModel = getOrderModel();
      const order = await OrderModel.create({
        order_id: 'ORD-EXT-001',
        user_id: 'USR-101',
        customer_name: 'Devang Joshi',
        total_amount: 150.0,
        delivery_fee: 25.0,
        status: 'pending',
        order_type: 'product_order',
        items: [{ name: 'Chips', quantity: 2, unit_price: 20, total_price: 40 }],
      });

      const res = await request(app)
        .patch(`/api/v1/admin/orders/${order.order_id}/status`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          status: 'out_for_delivery',
          notes: 'Dispatched with emergency backup rider',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('out_for_delivery');
      expect(res.body.data.special_instructions).toContain('Dispatched with emergency backup rider');
    });

    it('should reject reversing already delivered order', async () => {
      const OrderModel = getOrderModel();
      const order = await OrderModel.create({
        order_id: 'ORD-EXT-002',
        user_id: 'USR-102',
        customer_name: 'Anita Roy',
        total_amount: 80.0,
        status: 'delivered',
        order_type: 'product_order',
        items: [{ name: 'Pen', quantity: 1, unit_price: 80, total_price: 80 }],
      });

      const res = await request(app)
        .patch(`/api/v1/admin/orders/${order.order_id}/status`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          status: 'pending',
          notes: 'Attempting invalid reverse',
        });

      expect(res.status).toBe(400);
      expect(res.body.message).toContain('already been delivered');
    });

    it('should return aggregated order metrics via GET /api/v1/admin/orders/stats', async () => {
      const OrderModel = getOrderModel();
      await OrderModel.create([
        {
          order_id: 'ORD-EXT-003',
          total_amount: 250.0,
          delivery_fee: 30.0,
          status: 'delivered',
          order_type: 'product_order',
          items: [{ name: 'Stationery', quantity: 1, unit_price: 250, total_price: 250 }],
        },
        {
          order_id: 'ORD-EXT-004',
          total_amount: 50.0,
          delivery_fee: 20.0,
          status: 'pending',
          order_type: 'print_service',
          items: [{ name: 'Printing', quantity: 5, unit_price: 10, total_price: 50 }],
        },
      ]);

      const res = await request(app)
        .get('/api/v1/admin/orders/stats')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.total_orders).toBeGreaterThanOrEqual(2);
      expect(res.body.data.total_gmv).toBeGreaterThanOrEqual(300);
      expect(res.body.data.status_breakdown.delivered).toBeGreaterThanOrEqual(1);
      expect(res.body.data.status_breakdown.pending).toBeGreaterThanOrEqual(1);
      expect(res.body.data.type_breakdown.product_order).toBeGreaterThanOrEqual(1);
      expect(res.body.data.type_breakdown.print_service).toBeGreaterThanOrEqual(1);
    });
  });

  // ==========================================
  // 4. Financial Withdrawals Ledger & Export
  // ==========================================
  describe('Financial Withdrawals Ledger & Export', () => {
    it('should return financial payout statistics via GET /api/v1/admin/withdrawals/stats', async () => {
      const WithdrawalModel = getWithdrawalRequestModel();
      await WithdrawalModel.create([
        {
          request_id: 'WDR-EXT-001',
          partner_id: 'P9001',
          amount: 500.0,
          status: 'pending',
        },
        {
          request_id: 'WDR-EXT-002',
          partner_id: 'P9002',
          amount: 1200.0,
          status: 'completed',
          transaction_reference: 'UPI-TXN-112233',
        },
      ]);

      const res = await request(app)
        .get('/api/v1/admin/withdrawals/stats')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.total_requests).toBeGreaterThanOrEqual(2);
      expect(res.body.data.pending_liability_amount).toBeGreaterThanOrEqual(500);
      expect(res.body.data.total_disbursed_amount).toBeGreaterThanOrEqual(1200);
      expect(res.body.data.status_breakdown.pending.count).toBeGreaterThanOrEqual(1);
      expect(res.body.data.status_breakdown.completed.count).toBeGreaterThanOrEqual(1);
    });

    it('should export withdrawals ledger as CSV via GET /api/v1/admin/withdrawals/export/csv', async () => {
      const WithdrawalModel = getWithdrawalRequestModel();
      await WithdrawalModel.create({
        request_id: 'WDR-EXT-003',
        partner_id: 'P9003',
        partner_name: 'Vikas Gupta',
        amount: 800.0,
        payout_method: 'upi',
        upi_id: 'vikas@upi',
        status: 'approved',
        transaction_reference: 'BANK-REF-9988',
      });

      const res = await request(app)
        .get('/api/v1/admin/withdrawals/export/csv')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.header['content-type']).toContain('text/csv');
      expect(res.text).toContain('Request ID,Partner ID,Partner Name,Partner Phone,Amount');
      expect(res.text).toContain('WDR-EXT-003');
      expect(res.text).toContain('Vikas Gupta');
      expect(res.text).toContain('800');
    });
  });

  // ==========================================
  // 5. Support Ticket Analytics & Dedicated Audit Logs
  // ==========================================
  describe('Support & Audit Logs', () => {
    it('should return support ticket statistics via GET /api/v1/admin/support-tickets/stats', async () => {
      const SupportTicketModel = getSupportTicketModel();
      await SupportTicketModel.create([
        {
          ticket_id: 'TCK-EXT-001',
          subject: 'Late Delivery',
          status: 'pending',
          details: 'Food delivered 40 mins late',
        },
        {
          ticket_id: 'TCK-EXT-002',
          subject: 'Wrong Item Received',
          status: 'solved',
          details: 'Refunded successfully',
        },
      ]);

      const res = await request(app)
        .get('/api/v1/admin/support-tickets/stats')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.total_tickets).toBeGreaterThanOrEqual(2);
      expect(res.body.data.status_breakdown.pending).toBeGreaterThanOrEqual(1);
      expect(res.body.data.status_breakdown.solved).toBeGreaterThanOrEqual(1);
      expect(res.body.data.open_tickets).toBeGreaterThanOrEqual(1);
    });

    it('should fetch system audit trail logs via GET /api/v1/admin/audit-logs', async () => {
      const res = await request(app)
        .get('/api/v1/admin/audit-logs')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);
    });
  });
});
