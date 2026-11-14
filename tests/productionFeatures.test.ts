import request from 'supertest';
import { app } from '../src/app';
import { env } from '../src/config/env';
import './setup';

describe('Production Features & Aliases Suite', () => {
  let adminToken: string;
  let refreshToken: string;

  beforeEach(async () => {
    const reqRes = await request(app)
      .post('/api/v1/auth/admin/request-otp')
      .send({ email: 'helpingservicesteam@gmail.com' });
    const otp = reqRes.body.data.dev_otp || '998877';

    const verifyRes = await request(app)
      .post('/api/v1/auth/admin/verify-otp')
      .send({ email: 'helpingservicesteam@gmail.com', otp });

    adminToken = verifyRes.body.data.access_token;
    refreshToken = verifyRes.body.data.refresh_token;
  });

  it('should refresh administrative access token using refresh token', async () => {
    const res = await request(app)
      .post('/api/v1/auth/admin/refresh')
      .send({ refresh_token: refreshToken });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.access_token).toBeDefined();
    expect(res.body.data.token_type).toBe('bearer');
  });

  it('should get current admin profile via GET /api/v1/auth/admin/me', async () => {
    const res = await request(app)
      .get('/api/v1/auth/admin/me')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.email).toBe('helpingservicesteam@gmail.com');
    expect(res.body.data.role).toBe('admin');
  });

  it('should retrieve dashboard via alias GET /api/v1/admin/dashboard/overview', async () => {
    const res = await request(app)
      .get('/api/v1/admin/dashboard/overview')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.total_users).toBeDefined();
  });

  it('should retrieve live map locations via alias GET /api/v1/admin/dashboard/locations', async () => {
    const res = await request(app)
      .get('/api/v1/admin/dashboard/locations')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.partners).toBeDefined();
  });

  it('should retrieve realtime orders monitor via GET /api/v1/admin/dashboard/realtime-orders', async () => {
    const res = await request(app)
      .get('/api/v1/admin/dashboard/realtime-orders')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toBeDefined();
  });

  it('should retrieve feature usage statistics', async () => {
    const res = await request(app)
      .get('/api/v1/admin/dashboard/analytics/feature-usage')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data.features).toBeDefined();
    expect(res.body.data.features.length).toBeGreaterThan(0);
  });

  it('should create product with image via POST /api/v1/products/with-image', async () => {
    const res = await request(app)
      .post('/api/v1/products/with-image')
      .set('Authorization', `Bearer ${adminToken}`)
      .field('name', 'Pilot V7 Liquid Ink Pen')
      .field('category', 'stationery')
      .field('price', '110')
      .field('discount_price', '95')
      .attach('image', Buffer.from('fake image content'), 'pilot_v7.jpg');

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.name).toBe('Pilot V7 Liquid Ink Pen');
    expect(res.body.data.image_url).toBeDefined();
  });

  it('should return product suggestions via GET /api/v1/products/suggestions', async () => {
    const res = await request(app).get('/api/v1/products/suggestions?q=Pilot&limit=5');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(Array.isArray(res.body.data)).toBe(true);
  });

  it('should record and list admin audit logs', async () => {
    const res = await request(app)
      .get('/api/v1/admin/dashboard/audit-logs')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(Array.isArray(res.body.data)).toBe(true);
  });

  it('should accept and broadcast emergency SOS alert via internal webhook', async () => {
    const res = await request(app)
      .post('/api/v1/internal/sos-alert')
      .set('x-admin-sub-backend-secret', env.ADMIN_SUB_BACKEND_SECRET)
      .send({
        partnerId: 'P10001',
        partnerName: 'Ramesh Kumar',
        coordinates: [87.3105, 22.3149],
        batteryLevel: 14,
        orderId: 'ORD-98214',
      });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });
});
