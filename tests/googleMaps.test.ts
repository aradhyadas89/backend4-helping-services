import request from 'supertest';
import { app } from '../src/app';
import { googleMapsService } from '../src/services/googleMapsService';
import { getUserModel } from '../src/models/User';
import './setup';

describe('Google Maps Live Location Suite', () => {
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

  describe('GoogleMapsService Unit Functions', () => {
    it('should return configured Google Maps API key', () => {
      const key = googleMapsService.getApiKey();
      expect(key).toBeDefined();
      expect(key.length).toBeGreaterThan(10);
    });

    it('should generate interactive Google Maps embed URL', () => {
      const url = googleMapsService.generateEmbedUrl(22.3149, 87.3105, 'Student Hostel');
      expect(url).toContain('https://maps.google.com/maps?q=');
      expect(url).toContain('output=embed');
    });

    it('should generate direct navigation URL', () => {
      const url = googleMapsService.generateDirectUrl(22.3149, 87.3105);
      expect(url).toContain('https://www.google.com/maps/search/?api=1&query=22.3149,87.3105');
    });

    it('should generate directions routing URL between partner and customer', () => {
      const url = googleMapsService.generateDirectionsUrl(22.3100, 87.3100, 22.3200, 87.3200);
      expect(url).toContain('https://www.google.com/maps/dir/?api=1');
      expect(url).toContain('origin=22.31,87.31');
      expect(url).toContain('destination=22.32,87.32');
    });
  });

  describe('Google Maps Live Location HTTP Endpoints', () => {
    it('GET /api/v1/admin/maps/config should return Google Maps configuration', async () => {
      const res = await request(app)
        .get('/api/v1/admin/maps/config')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.google_maps_api_key).toBeDefined();
      expect(res.body.data.provider).toBe('google_maps');
      expect(res.body.data.default_center).toBeDefined();
    });

    it('GET /api/v1/admin/maps/users/live should return live users location feed', async () => {
      const UserModel = getUserModel();
      await UserModel.create({
        name: 'Siddharth Sen',
        email: 'siddharth@iit.edu',
        mobile: '9898989898',
        role: 'user',
        is_active: true,
        isOnline: true,
        lastLocation: {
          type: 'Point',
          coordinates: [87.3105, 22.3149],
          updatedAt: new Date(),
        },
      });

      const res = await request(app)
        .get('/api/v1/admin/maps/users/live')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.length).toBeGreaterThanOrEqual(1);

      const target = res.body.data.find((u: any) => u.email === 'siddharth@iit.edu');
      expect(target).toBeDefined();
      expect(target.googleMapsEmbedUrl).toContain('output=embed');
      expect(target.latitude).toBeCloseTo(22.3149);
      expect(target.longitude).toBeCloseTo(87.3105);
    });

    it('GET /api/v1/admin/maps/users/:id/location should return specific user location', async () => {
      const UserModel = getUserModel();
      const user = await UserModel.create({
        name: 'Meera Nair',
        email: 'meera@univ.ac.in',
        role: 'user',
        is_active: true,
        lastLocation: {
          type: 'Point',
          coordinates: [87.3120, 22.3160],
          updatedAt: new Date(),
        },
      });

      const res = await request(app)
        .get(`/api/v1/admin/maps/users/${user._id.toString()}/location`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.name).toBe('Meera Nair');
      expect(res.body.data.googleMapsEmbedUrl).toBeDefined();
      expect(res.body.data.googleMapsDirectUrl).toBeDefined();
    });

    it('POST /api/v1/admin/maps/users/:id/location should update live user GPS location ping', async () => {
      const UserModel = getUserModel();
      const user = await UserModel.create({
        name: 'Arjun Das',
        email: 'arjun@campus.edu',
        role: 'user',
      });

      const res = await request(app)
        .post(`/api/v1/admin/maps/users/${user._id.toString()}/location`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ latitude: 22.3188, longitude: 87.3142 });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.latitude).toBe(22.3188);
      expect(res.body.data.longitude).toBe(87.3142);
      expect(res.body.data.googleMapsEmbedUrl).toContain('22.3188');
    });

    it('should reject unauthenticated calls to maps endpoints', async () => {
      const res = await request(app).get('/api/v1/admin/maps/config');
      expect(res.status).toBe(401);
    });
  });
});
