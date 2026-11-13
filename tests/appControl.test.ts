import request from 'supertest';
import { app } from '../src/app';
import './setup';

describe('Administrative App Control & Emergency Killswitch Suite', () => {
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

  it('should fetch public app control status without authentication', async () => {
    const res = await request(app).get('/api/v1/app-control/status?app=user');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.user_app).toBeDefined();
    expect(res.body.data.user_app.is_stopped).toBe(false);
  });

  it('should allow admin to stop customer app', async () => {
    const stopRes = await request(app)
      .post('/api/v1/admin/app-control/user/stop')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'Maintenance in Progress',
        message: 'System undergoing database upgrade.',
      });

    expect(stopRes.status).toBe(200);
    expect(stopRes.body.success).toBe(true);
    expect(stopRes.body.data.user_app.is_stopped).toBe(true);
    expect(stopRes.body.data.user_app.title).toBe('Maintenance in Progress');

    // Verify public status reflects change immediately
    const publicRes = await request(app).get('/api/v1/app-control/status?app=user');
    expect(publicRes.body.data.user_app.is_stopped).toBe(true);
  });

  it('should allow admin to resume customer app', async () => {
    const resumeRes = await request(app)
      .post('/api/v1/admin/app-control/user/start')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(resumeRes.status).toBe(200);
    expect(resumeRes.body.data.user_app.is_stopped).toBe(false);
  });

  it('should activate emergency killswitch (stop-all) across user and partner apps', async () => {
    const killswitchRes = await request(app)
      .post('/api/v1/admin/app-control/stop-all')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'Severe Weather Emergency',
        message: 'All services halted due to flash flood alerts.',
      });

    expect(killswitchRes.status).toBe(200);
    expect(killswitchRes.body.data.user_app.is_stopped).toBe(true);
    expect(killswitchRes.body.data.partner_app.is_stopped).toBe(true);
  });
});
