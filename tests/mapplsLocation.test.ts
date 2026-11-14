import request from 'supertest';
import { app } from '../src/app';
import { mapplsService } from '../src/services/mapplsService';
import { getPartnerModel } from '../src/models/Partner';
import { getOrderModel } from '../src/models/Order';
import { getUserModel } from '../src/models/User';
import './setup';

describe('Mappls (MapmyIndia) Real-Time Geospatial & Location Suite', () => {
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

  describe('MapplsService Unit Logic', () => {
    it('should configure Mappls with key epdccakxxpiaskznoidkzaqidtjaawiodxbl and vector SDK URL', () => {
      const config = mapplsService.getMapplsConfig();
      expect(config.apiKey).toBe('epdccakxxpiaskznoidkzaqidtjaawiodxbl');
      expect(config.sdkUrl).toContain('epdccakxxpiaskznoidkzaqidtjaawiodxbl');
      expect(config.defaultCenter).toEqual([22.3149, 87.3105]);
      expect(config.zoom).toBe(15);
    });

    it('should calculate distance and ETA between partner and user', async () => {
      // Coordinates ~1km apart on campus
      const eta = await mapplsService.calculateDistanceAndEta(22.3149, 87.3105, 22.3200, 87.3150);
      expect(eta.distanceMeters).toBeGreaterThan(0);
      expect(eta.durationSeconds).toBeGreaterThan(0);
      expect(eta.durationFormatted).toBeDefined();
      expect(eta.distanceKm).toContain('km');
    });

    it('should resolve reverse geocode address', async () => {
      const addr = await mapplsService.reverseGeocode(22.3149, 87.3105);
      expect(addr.formattedAddress).toBeDefined();
    });

    it('should return live map feed with both tracked users and online partners', async () => {
      const PartnerModel = getPartnerModel();
      const OrderModel = getOrderModel();
      const UserModel = getUserModel();

      // Seed customer in DB 1
      const customer = await UserModel.create({
        name: 'Arjun Das',
        email: 'arjun@campus.edu',
        mobile: '9800112233',
        college: 'IIT Kharagpur',
        role: 'user',
      });

      // Seed partner in DB 2
      const partner = await PartnerModel.create({
        partnerId: 'P10080',
        name: 'Bikram Sen',
        email: 'bikram.sen@delivery.com',
        phone: '9811002233',
        isOnline: true,
        currentLocation: {
          type: 'Point',
          coordinates: [87.3110, 22.3155],
        },
        deliveryMode: 'bike',
        approvalStatus: 'approved',
      });

      // Seed active order linking both in DB 2
      await OrderModel.create({
        order_id: 'ORD-MAP-01',
        user_id: customer._id.toString(),
        customer_name: customer.name,
        customer_phone: customer.mobile,
        partner_id: partner.partnerId,
        partner_name: partner.name,
        status: 'out_for_delivery',
        delivery_address: 'Radhakrishnan Hall, Room B-201',
        total_amount: 180,
      });

      const feed = await mapplsService.getLiveMapFeed();

      expect(feed.mappls.apiKey).toBe('epdccakxxpiaskznoidkzaqidtjaawiodxbl');
      expect(feed.partners.length).toBeGreaterThanOrEqual(1);
      expect(feed.users.length).toBeGreaterThanOrEqual(1);

      const matchedPartner = feed.partners.find((p) => p.name === 'Bikram Sen');
      expect(matchedPartner).toBeDefined();
      expect(matchedPartner?.role).toBe('partner');
      expect(matchedPartner?.activeOrderId).toBe('ORD-MAP-01');

      const matchedUser = feed.users.find((u) => u.name === 'Arjun Das');
      expect(matchedUser).toBeDefined();
      expect(matchedUser?.role).toBe('user');
      expect(matchedUser?.activeOrderId).toBe('ORD-MAP-01');

      expect(feed.active_trips.length).toBeGreaterThanOrEqual(1);
      expect(feed.active_trips[0].orderId).toBe('ORD-MAP-01');
    });
  });

  describe('HTTP Endpoints /api/v1/admin/locations/*', () => {
    it('GET /api/v1/admin/locations/config should return Mappls configuration', async () => {
      const res = await request(app)
        .get('/api/v1/admin/locations/config')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.apiKey).toBe('epdccakxxpiaskznoidkzaqidtjaawiodxbl');
      expect(res.body.data.sdkUrl).toContain('epdccakxxpiaskznoidkzaqidtjaawiodxbl');
    });

    it('GET /api/v1/admin/locations/live should return live locations with users and partners', async () => {
      const res = await request(app)
        .get('/api/v1/admin/locations/live')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.mappls).toBeDefined();
      expect(res.body.data.partners).toBeDefined();
      expect(res.body.data.users).toBeDefined();
    });

    it('GET /api/v1/admin/locations/eta should calculate driving route ETA', async () => {
      const res = await request(app)
        .get('/api/v1/admin/locations/eta?originLat=22.3149&originLng=87.3105&destLat=22.3200&destLng=87.3150')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.distanceMeters).toBeGreaterThan(0);
      expect(res.body.data.durationFormatted).toBeDefined();
    });

    it('POST /api/v1/admin/locations/broadcast should broadcast real-time GPS coordinate ping', async () => {
      const res = await request(app)
        .post('/api/v1/admin/locations/broadcast')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          entityId: 'P10080',
          role: 'partner',
          coordinates: [87.3120, 22.3160],
          heading: 180,
          speed: 25,
          batteryLevel: 92,
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.coordinates).toEqual([87.3120, 22.3160]);
    });
  });
});
