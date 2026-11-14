import request from 'supertest';
import { app } from '../src/app';
import { getUserModel } from '../src/models/User';
import { getProductModel } from '../src/models/Product';
import { getOrderModel } from '../src/models/Order';
import { getPartnerModel } from '../src/models/Partner';
import { getPartnerWalletModel } from '../src/models/PartnerWallet';
import { crossDbBridgeService } from '../src/services/crossDbBridgeService';
import './setup';

describe('2 Interconnected Databases Architecture Suite', () => {
  let adminToken: string;

  beforeEach(async () => {
    // Acquire administrative JWT
    const otpRes = await request(app)
      .post('/api/v1/auth/admin/request-otp')
      .send({ email: 'helpingservicesteam@gmail.com' });
    const otp = otpRes.body.data.dev_otp || '998877';

    const verifyRes = await request(app)
      .post('/api/v1/auth/admin/verify-otp')
      .send({ email: 'helpingservicesteam@gmail.com', otp });

    adminToken = verifyRes.body.data.access_token;
  });

  describe('CrossDatabaseBridgeService Unit Logic', () => {
    it('should enrich an Order (DB 2) with Customer Profile (DB 1) and Products (DB 1)', async () => {
      const UserModel = getUserModel();
      const ProductModel = getProductModel();
      const OrderModel = getOrderModel();

      // Seed Database 1: Governance & Catalog
      const customer = await UserModel.create({
        name: 'Rahul Sharma',
        email: 'rahul.student@college.edu',
        mobile: '9876543210',
        college: 'IIT Delhi',
        address: 'Hostel 4, Room 210',
        role: 'user',
        isVerified: true,
      });

      const product = await ProductModel.create({
        name: 'Engineering Notebook A4',
        category: 'Stationery',
        price: 80,
        stock_quantity: 45,
        is_available: true,
      });

      // Seed Database 2: Operations & Fleet
      const order = await OrderModel.create({
        order_id: 'ORD-TEST-9901',
        user_id: customer._id.toString(),
        customer_name: 'Rahul Sharma',
        customer_phone: '9876543210',
        customer_email: 'rahul.student@college.edu',
        items: [
          {
            product_id: product._id.toString(),
            name: product.name,
            quantity: 2,
            price: 80,
            unit_price: 80,
            total_price: 160,
          },
        ],
        total_amount: 160,
        delivery_fee: 20,
        delivery_address: 'Hostel 4, Room 210',
        status: 'pending',
      });

      // Bridge Hydration
      const enriched = await crossDbBridgeService.getEnrichedOrder(order._id.toString());

      expect(enriched).toBeDefined();
      expect(enriched.order.order_id).toBe('ORD-TEST-9901');
      expect(enriched.customerProfile).toBeDefined();
      expect(enriched.customerProfile?.name).toBe('Rahul Sharma');
      expect(enriched.customerProfile?.college).toBe('IIT Delhi');
      expect(enriched.hydratedProducts).toHaveLength(1);
      expect(enriched.hydratedProducts[0].name).toBe('Engineering Notebook A4');
      expect(enriched.hydratedProducts[0].catalogPrice).toBe(80);
      expect(enriched.hydratedProducts[0].currentStock).toBe(45);
    });

    it('should enrich a Partner Dossier (DB 2) with Wallet (DB 2) and User Profile (DB 1)', async () => {
      const UserModel = getUserModel();
      const PartnerModel = getPartnerModel();
      const PartnerWalletModel = getPartnerWalletModel();

      // Seed Database 1: Governance (User identity)
      const user = await UserModel.create({
        name: 'Amit Patel',
        email: 'amit.patel@delivery.com',
        mobile: '9811223344',
        college: 'Delhi University',
        role: 'partner',
        isVerified: true,
      });

      // Seed Database 2: Operations (Partner fleet & Wallet)
      const partner = await PartnerModel.create({
        partnerId: 'P10099',
        name: 'Amit Patel',
        email: 'amit.patel@delivery.com',
        phone: '9811223344',
        collegeName: 'Delhi University',
        approvalStatus: 'approved',
        kycStatus: 'approved',
      });

      await PartnerWalletModel.create({
        partnerId: 'P10099',
        balance: 1450,
        totalEarned: 5200,
        pendingWithdrawals: 500,
        totalWithdrawn: 3250,
      });

      // Bridge Hydration
      const dossier = await crossDbBridgeService.getEnrichedPartnerDossier('P10099');

      expect(dossier).toBeDefined();
      expect(dossier.partner.partnerId).toBe('P10099');
      expect(dossier.associatedUserAccount?.email).toBe('amit.patel@delivery.com');
      expect(dossier.associatedUserAccount?.college).toBe('Delhi University');
      expect(dossier.walletSummary?.balance).toBe(1450);
      expect(dossier.walletSummary?.pendingWithdrawals).toBe(500);
      expect(dossier.walletSummary?.totalWithdrawn).toBe(3250);
    });

    it('should return interconnection topology stats', async () => {
      const stats = await crossDbBridgeService.getInterconnectedStats();
      expect(stats.interconnection.bridge_active).toBe(true);
      expect(stats.interconnection.protocol).toContain('CrossDatabaseBridgeService');
      expect(stats.database_1_governance).toBeDefined();
      expect(stats.database_2_operations).toBeDefined();
    });
  });

  describe('HTTP Endpoints /api/v1/admin/bridge/*', () => {
    it('GET /api/v1/admin/bridge/stats should return 200 with connection topology', async () => {
      const res = await request(app)
        .get('/api/v1/admin/bridge/stats')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.interconnection.bridge_active).toBe(true);
      expect(res.body.data.database_1_governance).toBeDefined();
      expect(res.body.data.database_2_operations).toBeDefined();
    });

    it('GET /api/v1/admin/bridge/order/:order_id/enriched should return 200 with enriched data', async () => {
      const OrderModel = getOrderModel();
      const testOrder = await OrderModel.create({
        order_id: 'ORD-HTTP-BRIDGE-01',
        customer_name: 'Priya Verma',
        customer_phone: '9988776655',
        customer_email: 'priya@example.com',
        total_amount: 350,
        status: 'pending',
      });

      const res = await request(app)
        .get(`/api/v1/admin/bridge/order/${testOrder.order_id}/enriched`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.order.order_id).toBe('ORD-HTTP-BRIDGE-01');
      expect(res.body.data.hydratedProducts).toBeDefined();
    });

    it('GET /api/v1/admin/bridge/partner/:partner_id/dossier should return 200 with dossier', async () => {
      const PartnerModel = getPartnerModel();
      await PartnerModel.create({
        partnerId: 'P10055',
        name: 'Vikas Singh',
        email: 'vikas@helping.com',
        phone: '9876501234',
        approvalStatus: 'approved',
      });

      const res = await request(app)
        .get('/api/v1/admin/bridge/partner/P10055/dossier')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.partner.partnerId).toBe('P10055');
    });

    it('should reject unauthenticated access to bridge endpoints', async () => {
      const res = await request(app).get('/api/v1/admin/bridge/stats');
      expect(res.status).toBe(401);
    });
  });
});
