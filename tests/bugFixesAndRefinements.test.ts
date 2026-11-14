import request from 'supertest';
import { app } from '../src/app';
import { getUserModel } from '../src/models/User';
import { getProductModel } from '../src/models/Product';
import { getCategoryModel } from '../src/models/Category';
import { getPartnerModel } from '../src/models/Partner';
import { getSupportTicketModel } from '../src/models/SupportTicket';
import { getRatingModel } from '../src/models/Rating';
import { getFeedbackModel } from '../src/models/Feedback';
import { env } from '../src/config/env';
import './setup';

describe('Comprehensive Bug Fixes and System Refinements Suite', () => {
  let adminToken: string;

  beforeAll(async () => {
    // Authenticate admin to obtain JWT
    const email = 'helpingservicesteam@gmail.com';
    await request(app)
      .post('/api/v1/auth/admin/request-otp')
      .send({ email });

    const verifyRes = await request(app)
      .post('/api/v1/auth/admin/verify-otp')
      .send({ email, otp: env.ADMIN_DEV_OTP });

    adminToken = verifyRes.body.data.access_token;
  });

  describe('Bugfix 1: User by ID Resolution (GET /api/v1/admin/users/:user_id)', () => {
    it('should retrieve a specific user by MongoDB ID and by email identifier', async () => {
      const UserModel = getUserModel();
      const user = await UserModel.create({
        name: 'Arjun Das',
        email: 'arjun.das@example.com',
        phone: '9876543299',
        college: 'IIT Kharagpur',
        role: 'user',
        is_active: true,
        isVerified: true,
      });

      // Query by ObjectId
      const resById = await request(app)
        .get(`/api/v1/admin/users/${user._id.toString()}`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(resById.status).toBe(200);
      expect(resById.body.success).toBe(true);
      expect(resById.body.data.email).toBe('arjun.das@example.com');
      expect(resById.body.data.name).toBe('Arjun Das');

      // Query by email
      const resByEmail = await request(app)
        .get(`/api/v1/admin/users/arjun.das@example.com`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(resByEmail.status).toBe(200);
      expect(resByEmail.body.data.name).toBe('Arjun Das');
    });

    it('should return 404 for non-existent user identifier', async () => {
      const res = await request(app)
        .get('/api/v1/admin/users/nonexistent-user-id')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(404);
      expect(res.body.success).toBe(false);
    });
  });

  describe('Bugfix 2: Product Categories & Route Collision Prevention', () => {
    it('should retrieve categories via GET /api/v1/products/categories without routing to /:id', async () => {
      const CategoryModel = getCategoryModel();
      await CategoryModel.create({
        name: 'Academic Stationery',
        slug: 'academic-stationery',
        description: 'Notebooks, pens, and paper supplies',
        isActive: true,
        displayOrder: 1,
      });

      const res = await request(app).get('/api/v1/products/categories');
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.body.data.some((c: any) => c.name === 'Academic Stationery')).toBe(true);
    });

    it('should create a new category via POST /api/v1/products/categories with admin auth', async () => {
      const res = await request(app)
        .post('/api/v1/products/categories')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'Hostel Essentials',
          description: 'Cleaning, laundry and room supplies',
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.slug).toBe('hostel-essentials');
    });
  });

  describe('Bugfix 3: Inventory Stock Deduction Error Code (400 vs 500)', () => {
    it('should return 400 Bad Request when deducting more inventory than available', async () => {
      const ProductModel = getProductModel();
      const product = await ProductModel.create({
        name: 'Scientific Calculator fx-991CW',
        category: 'Electronics',
        price: 1250,
        stock_quantity: 5,
        inventory_count: 5,
        is_available: true,
      });

      // Attempt to deduct 10 units (more than 5 available)
      const res = await request(app)
        .patch(`/api/v1/products/${product._id.toString()}/adjust-stock`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ delta: -10 });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toContain('Insufficient inventory stock');
    });
  });

  describe('Bugfix 4: Support Ticket by ID Resolution', () => {
    it('should retrieve a single ticket via GET /api/v1/admin/support-tickets/:ticket_id', async () => {
      const SupportTicketModel = getSupportTicketModel();
      const ticket = await SupportTicketModel.create({
        ticket_id: 'TCK-TEST-9901',
        user_id: '6af83fab88a8c4bd62cdd137',
        user_name: 'Sneha Roy',
        user_email: 'sneha.roy@example.com',
        user_role: 'user',
        subject: 'Late night print delivery query',
        description: 'Wanted to check if 2 AM binding delivery is operational',
        priority: 'medium',
        status: 'pending',
      });

      const res = await request(app)
        .get(`/api/v1/admin/support-tickets/${ticket.ticket_id}`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.ticket_id).toBe('TCK-TEST-9901');
      expect(res.body.data.subject).toContain('Late night print');
    });
  });

  describe('Bugfix 5: Rating Analytics & Stats (GET /api/v1/admin/ratings/stats)', () => {
    it('should return aggregated rating statistics and star distribution', async () => {
      const RatingModel = getRatingModel();
      await RatingModel.create([
        {
          rating_id: 'RAT-TEST-01',
          order_id: 'ORD-RAT-01',
          user_id: '6af83fab88a8c4bd62cdd137',
          user_name: 'User 1',
          partner_id: 'P10001',
          partner_name: 'Partner 1',
          rating: 5,
          review: 'Superb and ultra fast delivery!',
        },
        {
          rating_id: 'RAT-TEST-02',
          order_id: 'ORD-RAT-02',
          user_id: '6af83fab88a8c4bd62cdd138',
          user_name: 'User 2',
          partner_id: 'P10001',
          partner_name: 'Partner 1',
          rating: 4,
          review: 'Very good service',
        },
      ]);

      const res = await request(app)
        .get('/api/v1/admin/ratings/stats')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.total_ratings).toBeGreaterThanOrEqual(2);
      expect(res.body.data.average_rating).toBeGreaterThan(0);
      expect(res.body.data.star_distribution).toBeDefined();
    });
  });

  describe('Bugfix 6: Feedback Root and Admin Route Aliases', () => {
    it('should support GET /api/v1/feedback/admin without requiring /all', async () => {
      const FeedbackModel = getFeedbackModel();
      await FeedbackModel.create({
        feedback_id: 'FDB-TEST-01',
        user_id: '6af83fab88a8c4bd62cdd137',
        user_name: 'Pooja Verma',
        user_email: 'pooja@example.com',
        user_role: 'user',
        category: 'ui_ux',
        rating: 5,
        title: 'Smooth interface',
        description: 'Ordering is seamless and dark mode looks sharp',
      });

      const res = await request(app)
        .get('/api/v1/feedback/admin')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);
    });

    it('should support standard admin alias GET /api/v1/admin/feedback', async () => {
      const res = await request(app)
        .get('/api/v1/admin/feedback')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });
  });

  describe('Bugfix 7: Partner HTTP Method Flexibility (PATCH on approve/reject)', () => {
    it('should accept PATCH /api/v1/admin/partners/:partnerId/approve', async () => {
      const PartnerModel = getPartnerModel();
      const partner = await PartnerModel.create({
        partnerId: 'P88001',
        name: 'Rohan Sharma',
        email: 'rohan.sharma@example.com',
        phone: '9888877771',
        approvalStatus: 'pending',
        kycStatus: 'submitted',
      });

      const res = await request(app)
        .patch(`/api/v1/admin/partners/${partner.partnerId}/approve`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.verification_status).toBe('approved');
    });

    it('should accept PATCH /api/v1/admin/partners/:partnerId/reject with documented reason', async () => {
      const PartnerModel = getPartnerModel();
      const partner = await PartnerModel.create({
        partnerId: 'P88002',
        name: 'Manish Singh',
        email: 'manish.singh@example.com',
        phone: '9888877772',
        approvalStatus: 'pending',
        kycStatus: 'submitted',
      });

      const res = await request(app)
        .patch(`/api/v1/admin/partners/${partner.partnerId}/reject`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ rejection_reason: 'Aadhaar card scan blurry' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.verification_status).toBe('rejected');
    });
  });

  describe('Bugfix 8: Partner Mobile Route Alias and Internal Secret Auth', () => {
    it('should accept partner telemetry ping via non-admin alias /api/v1/partners/:partnerId/ping with internal secret', async () => {
      const PartnerModel = getPartnerModel();
      await PartnerModel.create({
        partnerId: 'P88003',
        name: 'Kunal Verma',
        email: 'kunal.verma@example.com',
        phone: '9888877773',
        approvalStatus: 'approved',
        kycStatus: 'approved',
      });

      const res = await request(app)
        .post('/api/v1/partners/P88003/ping')
        .set('x-admin-sub-backend-secret', env.ADMIN_SUB_BACKEND_SECRET)
        .send({
          coordinates: [87.3108, 22.3150],
          speed: 24.5,
          heading: 180,
          batteryLevel: 88,
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.entityId).toBe('P88003');
    });
  });

  describe('Bugfix 9: Geocode Coordinates Bounds Validation', () => {
    it('should reject invalid out-of-range coordinates with 400 Bad Request', async () => {
      const res = await request(app)
        .get('/api/v1/admin/locations/reverse-geocode?lat=999&lng=999')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toContain('valid numeric coordinates');
    });
  });
});
