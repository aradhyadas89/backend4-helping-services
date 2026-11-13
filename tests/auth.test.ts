import request from 'supertest';
import { app } from '../src/app';
import './setup';

describe('Admin Authentication & OTP Flow', () => {
  const adminEmail = 'helpingservicesteam@gmail.com';

  it('should reject OTP request for unauthorized email', async () => {
    const res = await request(app)
      .post('/api/v1/auth/admin/request-otp')
      .send({ email: 'unauthorized_user@gmail.com' });

    expect(res.status).toBe(403);
    expect(res.body.success).toBe(false);
  });

  it('should successfully generate and send OTP for authorized admin email', async () => {
    const res = await request(app)
      .post('/api/v1/auth/admin/request-otp')
      .send({ email: adminEmail });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.email).toBe(adminEmail);
    expect(res.body.data.dev_otp).toBeDefined();
  });

  it('should verify OTP and return administrative JWT access token', async () => {
    // 1. Request OTP
    const reqRes = await request(app)
      .post('/api/v1/auth/admin/request-otp')
      .send({ email: adminEmail });

    const otp = reqRes.body.data.dev_otp || '998877';

    // 2. Verify OTP
    const verifyRes = await request(app)
      .post('/api/v1/auth/admin/verify-otp')
      .send({ email: adminEmail, otp });

    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.success).toBe(true);
    expect(verifyRes.body.data.access_token).toBeDefined();
    expect(verifyRes.body.data.user.role).toBe('admin');
  });

  it('should reject access to protected admin route without JWT token', async () => {
    const res = await request(app).get('/api/v1/admin/dashboard');
    expect(res.status).toBe(401);
  });

  it('should allow access to protected admin route with valid JWT token', async () => {
    // 1. Get token
    const reqRes = await request(app)
      .post('/api/v1/auth/admin/request-otp')
      .send({ email: adminEmail });
    const otp = reqRes.body.data.dev_otp || '998877';

    const verifyRes = await request(app)
      .post('/api/v1/auth/admin/verify-otp')
      .send({ email: adminEmail, otp });

    const token = verifyRes.body.data.access_token;

    // 2. Access dashboard
    const dashRes = await request(app)
      .get('/api/v1/admin/dashboard')
      .set('Authorization', `Bearer ${token}`);

    expect(dashRes.status).toBe(200);
    expect(dashRes.body.success).toBe(true);
    expect(dashRes.body.data.total_users).toBeDefined();
  });
});
