import request from 'supertest';
import { app } from '../src/app';
import { timingSafeEqualString, generateUniquePartnerId } from '../src/utils/idGenerator';
import { getPartnerModel } from '../src/models/Partner';
import { getOrderModel } from '../src/models/Order';
import { getPartnerWalletModel } from '../src/models/PartnerWallet';
import { getWithdrawalRequestModel } from '../src/models/WithdrawalRequest';
import { getProductModel } from '../src/models/Product';
import { getUserModel } from '../src/models/User';
import { getAdminOtpModel } from '../src/models/AdminOtp';
import { payoutService } from '../src/services/payoutService';
import { orderManagementService } from '../src/services/orderManagementService';
import { catalogService } from '../src/services/catalogService';
import { crossDbBridgeService } from '../src/services/crossDbBridgeService';
import { dashboardService } from '../src/services/dashboardService';
import './setup';

describe('Production-Grade Algorithms & Edge-Case Resilience Suite', () => {
  let adminToken: string;

  beforeEach(async () => {
    const otpRes = await request(app)
      .post('/api/v1/auth/admin/request-otp')
      .send({ email: 'helpingservicesteam@gmail.com' });
    const otp = otpRes.body.data.dev_otp || '998877';

    const verifyRes = await request(app)
      .post('/api/v1/auth/admin/verify-otp')
      .send({ email: 'helpingservicesteam@gmail.com', otp });

    adminToken = verifyRes.body.data.access_token;
  });

  describe('Algorithm 1: Constant-Time Comparison & OTP Security', () => {
    it('timingSafeEqualString should return true for exact matches and false for mismatches', () => {
      expect(timingSafeEqualString('998877', '998877')).toBe(true);
      expect(timingSafeEqualString('123456', '123457')).toBe(false);
      expect(timingSafeEqualString('123', '123456')).toBe(false);
      expect(timingSafeEqualString('', '')).toBe(true);
    });

    it('should lock out after 5 consecutive incorrect OTP verification attempts', async () => {
      const email = 'helpingservicesteam@gmail.com';
      await request(app).post('/api/v1/auth/admin/request-otp').send({ email });

      // Send 4 invalid attempts
      for (let i = 0; i < 4; i++) {
        const res = await request(app)
          .post('/api/v1/auth/admin/verify-otp')
          .send({ email, otp: '000000' });
        expect(res.status).toBe(401);
      }

      // 5th invalid attempt should trigger lockout
      const fifthRes = await request(app)
        .post('/api/v1/auth/admin/verify-otp')
        .send({ email, otp: '000000' });

      expect(fifthRes.status).toBe(400);
      expect(fifthRes.body.message).toContain('Too many incorrect attempts');
    });
  });

  describe('Algorithm 2: Financial Payout Double-Settlement & Atomic Reconciliation', () => {
    it('should reject processing an already completed or rejected withdrawal', async () => {
      const WithdrawalModel = getWithdrawalRequestModel();
      const PartnerWalletModel = getPartnerWalletModel();

      await PartnerWalletModel.create({
        partnerId: 'P10010',
        balance: 500,
        pendingWithdrawals: 1000,
        totalWithdrawn: 2000,
      });

      const withdrawal = await WithdrawalModel.create({
        request_id: 'WTH-ATOMIC-01',
        partner_id: 'P10010',
        amount: 500,
        upi_id: 'partner@upi',
        status: 'pending',
      });

      // 1st approval succeeds
      const approved = await payoutService.processPayout(
        withdrawal.request_id,
        'completed',
        'UTR-SUCCESS-999'
      );
      expect(approved.status).toBe('completed');

      // Verify wallet update
      const walletAfter = await PartnerWalletModel.findOne({ partnerId: 'P10010' });
      expect(walletAfter?.pendingWithdrawals).toBe(500);
      expect(walletAfter?.totalWithdrawn).toBe(2500);

      // 2nd approval attempt must be rejected (idempotency guard)
      await expect(
        payoutService.processPayout(withdrawal.request_id, 'completed', 'UTR-DUPLICATE')
      ).rejects.toThrow(/already been processed/);
    });
  });

  describe('Algorithm 3: Order State Machine & Force-Assignment Guards', () => {
    it('should reject assigning partner to an already delivered or cancelled order', async () => {
      const OrderModel = getOrderModel();
      const PartnerModel = getPartnerModel();

      const partner = await PartnerModel.create({
        partnerId: 'P10020',
        name: 'Suresh Kumar',
        phone: '9876543210',
        email: 'suresh@test.com',
        approvalStatus: 'approved',
      });

      const deliveredOrder = await OrderModel.create({
        order_id: 'ORD-DELIVERED-01',
        customer_name: 'Test Customer',
        customer_phone: '9876543210',
        status: 'delivered',
        total_amount: 250,
      });

      await expect(
        orderManagementService.assignPartner(deliveredOrder.order_id, partner.partnerId!)
      ).rejects.toThrow(/terminal state/);
    });

    it('should reject cancelling an already delivered order', async () => {
      const OrderModel = getOrderModel();
      const deliveredOrder = await OrderModel.create({
        order_id: 'ORD-DELIVERED-02',
        customer_name: 'Customer 2',
        customer_phone: '9876543210',
        status: 'delivered',
        total_amount: 150,
      });

      await expect(
        orderManagementService.cancelOrder(deliveredOrder.order_id, 'Customer requested')
      ).rejects.toThrow(/already been delivered/);
    });
  });

  describe('Algorithm 4: Catalog Low-Stock Alerts & Atomic Stock Adjustment', () => {
    it('should accurately detect products at or below low-stock threshold', async () => {
      const ProductModel = getProductModel();

      await ProductModel.create([
        { name: 'Pen High Stock', category: 'Stationery', price: 10, stock_quantity: 50 },
        { name: 'Eraser Low Stock', category: 'Stationery', price: 5, stock_quantity: 3 },
        { name: 'Ruler Critical', category: 'Stationery', price: 15, stock_quantity: 8 },
      ]);

      const lowStock = await catalogService.getLowStockProducts(10);
      expect(lowStock.length).toBe(2);
      expect(lowStock.some((p) => p.name === 'Eraser Low Stock')).toBe(true);
      expect(lowStock.some((p) => p.name === 'Ruler Critical')).toBe(true);
    });

    it('should atomically adjust stock and reject negative stock deduction', async () => {
      const ProductModel = getProductModel();

      const prod = await ProductModel.create({
        name: 'Spiral Diary',
        category: 'Stationery',
        price: 120,
        stock_quantity: 10,
        inventory_count: 10,
      });

      // Valid restock (+5)
      const restocked = await catalogService.adjustStock(prod._id.toString(), 5);
      expect(restocked.stock_quantity).toBe(15);

      // Valid deduction (-10)
      const deducted = await catalogService.adjustStock(prod._id.toString(), -10);
      expect(deducted.stock_quantity).toBe(5);

      // Invalid deduction (-20 exceeding stock 5)
      await expect(
        catalogService.adjustStock(prod._id.toString(), -20)
      ).rejects.toThrow(/Insufficient inventory/);
    });
  });

  describe('Algorithm 5: Batched Cross-Database Order Hydration (Solving N+1 Problem)', () => {
    it('should batch hydrate orders with customer academic profiles and product catalog details in O(N)', async () => {
      const UserModel = getUserModel();
      const ProductModel = getProductModel();
      const OrderModel = getOrderModel();

      const customer1 = await UserModel.create({
        name: 'Ananya Roy',
        email: 'ananya@iitkgp.ac.in',
        college: 'IIT Kharagpur',
        role: 'user',
        isVerified: true,
      });

      const prod1 = await ProductModel.create({
        name: 'Casio Calculator FX-991EX',
        category: 'Electronics',
        price: 1250,
        stock_quantity: 15,
      });

      await OrderModel.create({
        order_id: 'ORD-BATCH-01',
        user_id: customer1._id.toString(),
        customer_name: 'Ananya Roy',
        customer_email: 'ananya@iitkgp.ac.in',
        items: [
          {
            product_id: prod1._id.toString(),
            name: prod1.name,
            quantity: 1,
            unit_price: 1250,
            total_price: 1250,
          },
        ],
        total_amount: 1250,
        status: 'pending',
      });

      const batchResult = await crossDbBridgeService.getEnrichedOrdersBatch({ limit: 10 });
      expect(batchResult.orders.length).toBeGreaterThanOrEqual(1);

      const targetOrder = batchResult.orders.find((o) => o.order.order_id === 'ORD-BATCH-01');
      expect(targetOrder).toBeDefined();
      expect(targetOrder?.customerProfile?.college).toBe('IIT Kharagpur');
      expect(targetOrder?.hydratedProducts[0].category).toBe('Electronics');
      expect(targetOrder?.hydratedProducts[0].catalogPrice).toBe(1250);
    });
  });

  describe('Algorithm 6: Executive Ratios & Zero Division Safety', () => {
    it('dashboard ratios should be resilient to zero orders and zero partners', async () => {
      const data = await dashboardService.getDashboardData();
      expect(data.fulfillment_rate).toBeDefined();
      expect(data.active_fleet_ratio).toBeDefined();
      expect(data.average_order_value).toBeDefined();
      expect(isNaN(data.fulfillment_rate)).toBe(false);
      expect(isNaN(data.average_order_value)).toBe(false);
    });
  });
});
