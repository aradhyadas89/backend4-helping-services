import request from 'supertest';
import { app } from '../src/app';
import { getPartnerModel } from '../src/models/Partner';
import './setup';

describe('Partner KYC Verification & Approval Suite', () => {
  let adminToken: string;

  beforeEach(async () => {
    // Authenticate admin
    const reqRes = await request(app)
      .post('/api/v1/auth/admin/request-otp')
      .send({ email: 'helpingservicesteam@gmail.com' });
    const otp = reqRes.body.data.dev_otp || '998877';

    const verifyRes = await request(app)
      .post('/api/v1/auth/admin/verify-otp')
      .send({ email: 'helpingservicesteam@gmail.com', otp });

    adminToken = verifyRes.body.data.access_token;
  });

  it('should list pending partner applications', async () => {
    const PartnerModel = getPartnerModel();
    await PartnerModel.create({
      name: 'Ramesh Kumar',
      email: 'ramesh.partner@example.com',
      phone: '9876543210',
      approvalStatus: 'pending',
      kycStatus: 'submitted',
      deliveryMode: 'bike',
    });

    const res = await request(app)
      .get('/api/v1/admin/partners/pending')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.length).toBe(1);
    expect(res.body.data[0].email).toBe('ramesh.partner@example.com');
  });

  it('should approve partner application and auto-generate unique 6-digit Pxxxxx ID & temp password', async () => {
    const PartnerModel = getPartnerModel();
    const partner = await PartnerModel.create({
      name: 'Priya Sharma',
      email: 'priya.partner@example.com',
      phone: '9812345678',
      approvalStatus: 'pending',
      kycStatus: 'submitted',
      deliveryMode: 'scooter',
    });

    const res = await request(app)
      .post(`/api/v1/admin/partners/${partner._id}/verify`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'approved' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.partner_profile.partner_id).toMatch(/^P[0-9]{5}$/);
    expect(res.body.data.verification_status).toBe('approved');
    expect(res.body.data.generated_temp_password).toBeDefined();

    // Verify in database
    const updated = await PartnerModel.findById(partner._id);
    expect(updated?.approvalStatus).toBe('approved');
    expect(updated?.partnerId).toMatch(/^P[0-9]{5}$/);
    expect(updated?.passwordHash).toBeDefined();
  });

  it('should reject partner application with documented operational reason', async () => {
    const PartnerModel = getPartnerModel();
    const partner = await PartnerModel.create({
      name: 'Amit Verma',
      email: 'amit.partner@example.com',
      phone: '9123456789',
      approvalStatus: 'pending',
      kycStatus: 'submitted',
    });

    const res = await request(app)
      .post(`/api/v1/admin/partners/${partner._id}/verify`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        status: 'rejected',
        rejection_reason: 'Aadhaar document blurred, cannot read DOB.',
      });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.verification_status).toBe('rejected');
    expect(res.body.data.rejection_reason).toBe('Aadhaar document blurred, cannot read DOB.');
  });
});
