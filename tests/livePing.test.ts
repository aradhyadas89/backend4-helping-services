import request from 'supertest';
import { app } from '../src/app';
import { getPartnerModel } from '../src/models/Partner';
import { getUserModel } from '../src/models/User';
import './setup';

describe('Live Ping & Real-Time Telemetry Suite', () => {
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
  // 1. Ultra-Fast L4/L7 Keepalive Ping
  // ==========================================
  describe('HTTP Fast Keepalive Ping Probes', () => {
    it('GET /api/v1/health/ping should return 200 with pong: true and system vitals', async () => {
      const res = await request(app).get('/api/v1/health/ping');

      expect(res.status).toBe(200);
      expect(res.body.pong).toBe(true);
      expect(res.body.status).toBe('ok');
      expect(res.body.service).toContain('Helping Services');
      expect(res.body.port).toBe(8003);
      expect(res.body.uptimeSeconds).toBeGreaterThanOrEqual(0);
      expect(res.body.memory).toBeDefined();
      expect(res.body.memory.heapUsedMb).toBeGreaterThan(0);
      expect(res.body.timestamp).toBeDefined();
    });

    it('GET /api/v1/ping root endpoint should return 200 with pong: true', async () => {
      const res = await request(app).get('/api/v1/ping');

      expect(res.status).toBe(200);
      expect(res.body.pong).toBe(true);
      expect(res.body.status).toBe('ok');
    });
  });

  // ==========================================
  // 2. Deep Subsystem Round-Trip Latency Ping
  // ==========================================
  describe('Deep Subsystem Latency Ping', () => {
    it('GET /api/v1/health/deep-ping should probe both databases and cache latency', async () => {
      const res = await request(app).get('/api/v1/health/deep-ping');

      expect(res.status).toBe(200);
      expect(res.body.status).toBe('ok');
      expect(res.body.latencyMs).toBeDefined();
      expect(typeof res.body.latencyMs.governanceDb).toBe('number');
      expect(typeof res.body.latencyMs.operationsDb).toBe('number');
      expect(typeof res.body.latencyMs.redis).toBe('number');
      expect(typeof res.body.latencyMs.total).toBe('number');
      expect(res.body.subsystems.governanceDb.status).toBe('connected');
      expect(res.body.subsystems.operationsDb.status).toBe('connected');
      expect(res.body.subsystems.websocket.status).toBe('online');
    });

    it('GET /api/v1/ping/deep alias should return 200 deep diagnostics', async () => {
      const res = await request(app).get('/api/v1/ping/deep');

      expect(res.status).toBe(200);
      expect(res.body.status).toBe('ok');
      expect(res.body.subsystems).toBeDefined();
    });
  });

  // ==========================================
  // 3. Live GPS Telemetry Ping Ingestion
  // ==========================================
  describe('Live GPS Telemetry Ping Ingestion', () => {
    it('POST /api/v1/admin/locations/ping should ingest partner GPS ping and update location', async () => {
      const PartnerModel = getPartnerModel();
      const partner = await PartnerModel.create({
        partnerId: 'P70001',
        name: 'Sameer Khan',
        email: 'sameer.khan@delivery.com',
        phone: '9876500001',
        approvalStatus: 'approved',
        kycStatus: 'approved',
        isOnline: false,
        isBlocked: false,
        isDeleted: false,
      });

      const res = await request(app)
        .post('/api/v1/admin/locations/ping')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          entityId: partner.partnerId,
          role: 'partner',
          coordinates: [87.3110, 22.3155], // [lng, lat]
          speed: 24.5,
          heading: 180,
          batteryLevel: 82,
          isCharging: true,
          status: 'online',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.entityId).toBe(partner.partnerId);
      expect(res.body.data.isOnline).toBe(true);
      expect(res.body.data.coordinates).toEqual([87.3110, 22.3155]);
      expect(res.body.data.speed).toBe(24.5);
      expect(res.body.data.batteryLevel).toBe(82);

      // Verify MongoDB persistence in Database 2
      const updated = await PartnerModel.findById(partner._id);
      expect(updated?.isOnline).toBe(true);
      expect(updated?.currentLocation?.coordinates).toEqual([87.3110, 22.3155]);
      expect(updated?.deviceInfo?.batteryPercentage).toBe(82);
    });

    it('POST /api/v1/admin/locations/ping should ingest user GPS ping and update user location', async () => {
      const UserModel = getUserModel();
      const user = await UserModel.create({
        name: 'Meera Patel',
        email: 'meera.patel@college.edu',
        phone: '9876500002',
        role: 'user',
        is_active: true,
      });

      const res = await request(app)
        .post('/api/v1/admin/locations/ping')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          entityId: user._id.toString(),
          role: 'user',
          latitude: 22.3160,
          longitude: 87.3120,
          status: 'online',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.entityId).toBe(user._id.toString());
      expect(res.body.data.coordinates).toEqual([87.3120, 22.3160]);

      // Verify MongoDB persistence in Database 1
      const updatedUser = await UserModel.findById(user._id);
      expect(updatedUser?.lastLocation?.coordinates).toEqual([87.3120, 22.3160]);
    });

    it('GET /api/v1/admin/locations/ping should return live ping engine health probe', async () => {
      const res = await request(app)
        .get('/api/v1/admin/locations/ping')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.engine).toContain('Mappls');
    });

    it('POST /api/v1/admin/partners/:partnerId/ping should accept direct mobile partner heartbeat', async () => {
      const PartnerModel = getPartnerModel();
      const partner = await PartnerModel.create({
        partnerId: 'P70002',
        name: 'Gaurav Das',
        email: 'gaurav.das@delivery.com',
        phone: '9876500003',
        approvalStatus: 'approved',
        kycStatus: 'approved',
        isOnline: true,
        isBlocked: false,
        isDeleted: false,
      });

      const res = await request(app)
        .post(`/api/v1/admin/partners/${partner.partnerId}/ping`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          latitude: 22.3175,
          longitude: 87.3135,
          speed: 18.0,
          heading: 90,
          batteryLevel: 65,
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.entityId).toBe(partner.partnerId);
      expect(res.body.data.speed).toBe(18.0);
    });
  });

  // ==========================================
  // 4. Render Cloud Keepalive & Anti-Sleep System
  // ==========================================
  describe('Render Cloud Keepalive & Anti-Sleep Probes', () => {
    it('GET /ping (root level) should respond with 200 OK for Render health checkers', async () => {
      const res = await request(app).get('/ping');

      expect(res.status).toBe(200);
      expect(res.body.pong).toBe(true);
      expect(res.body.status).toBe('ok');
    });

    it('GET /health (root level) should respond with 200 OK healthy status', async () => {
      const res = await request(app).get('/health');

      expect(res.status).toBe(200);
      expect(res.body.status).toBe('healthy');
      expect(res.body.uptimeSeconds).toBeGreaterThanOrEqual(0);
    });

    it('GET /api/v1/ping/status should return consolidated ping vitals and keepalive metrics', async () => {
      const res = await request(app).get('/api/v1/ping/status');

      expect(res.status).toBe(200);
      expect(res.body.ping).toBeDefined();
      expect(res.body.ping.pong).toBe(true);
      expect(res.body.keepAlive).toBeDefined();
      expect(res.body.keepAlive.intervalMinutes).toBe(10);
      expect(typeof res.body.keepAlive.targetUrl).toBe('string');
    });

    it('GET /api/v1/health/keepalive should report live anti-sleep worker status', async () => {
      const res = await request(app).get('/api/v1/health/keepalive');

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.enabled).toBe(true);
      expect(res.body.data.targetUrl).toContain('/api/v1/ping');
    });
  });
});
