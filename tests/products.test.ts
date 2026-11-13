import request from 'supertest';
import { app } from '../src/app';
import './setup';

describe('Catalog & Product Management Suite', () => {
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

  it('should reject creating a product without admin authentication', async () => {
    const res = await request(app).post('/api/v1/products').send({
      name: 'Notebook 200 Pages',
      category: 'stationery',
      price: 65,
    });

    expect(res.status).toBe(401);
  });

  it('should create and retrieve a product with admin credentials', async () => {
    const createRes = await request(app)
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Casio Scientific Calculator',
        category: 'stationery',
        description: 'FX-991EX Classwiz with 552 functions',
        price: 1250,
        discount_price: 1100,
        stock_quantity: 25,
      });

    expect(createRes.status).toBe(201);
    expect(createRes.body.success).toBe(true);
    expect(createRes.body.data.name).toBe('Casio Scientific Calculator');
    expect(createRes.body.data.price).toBe(1250);

    const productId = createRes.body.data.id;

    // Fetch single product
    const getRes = await request(app).get(`/api/v1/products/${productId}`);
    expect(getRes.status).toBe(200);
    expect(getRes.body.data.id).toBe(productId);

    // Update product
    const updateRes = await request(app)
      .put(`/api/v1/products/${productId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ price: 1200 });

    expect(updateRes.status).toBe(200);
    expect(updateRes.body.data.price).toBe(1200);

    // Delete product
    const deleteRes = await request(app)
      .delete(`/api/v1/products/${productId}`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(deleteRes.status).toBe(200);

    // Confirm deletion
    const verifyDelete = await request(app).get(`/api/v1/products/${productId}`);
    expect(verifyDelete.status).toBe(404);
  });
});
