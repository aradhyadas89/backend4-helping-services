import { connectDB, disconnectDB } from '../src/config/database';
import { getUserModel } from '../src/models/User';
import { getProductModel } from '../src/models/Product';
import { getCategoryModel } from '../src/models/Category';
import { getPartnerModel } from '../src/models/Partner';
import { getOrderModel } from '../src/models/Order';
import { getWithdrawalRequestModel } from '../src/models/WithdrawalRequest';
import { getSupportTicketModel } from '../src/models/SupportTicket';
import { getFeedbackModel } from '../src/models/Feedback';
import { getRatingModel } from '../src/models/Rating';
import { getAppControlModel } from '../src/models/AppControl';
import { logger } from '../src/config/logger';

async function seedData(): Promise<void> {
  console.log('--- Seeding Initial Administrative Data ---');
  await connectDB();

  const UserModel = getUserModel();
  const ProductModel = getProductModel();
  const CategoryModel = getCategoryModel();
  const PartnerModel = getPartnerModel();
  const OrderModel = getOrderModel();
  const WithdrawalModel = getWithdrawalRequestModel();
  const SupportModel = getSupportTicketModel();
  const FeedbackModel = getFeedbackModel();
  const RatingModel = getRatingModel();
  const AppControlModel = getAppControlModel();

  // 1. Seed Categories
  const categories = [
    { name: 'Stationery', slug: 'stationery', description: 'Notebooks, pens, folders, and exam supplies' },
    { name: 'Snacks & Drinks', slug: 'snacks', description: 'Quick bites, chips, biscuits, and soft drinks' },
    { name: 'Personal Care', slug: 'personal_care', description: 'Soaps, toothpaste, shampoo, and hygiene' },
    { name: 'Printing & Binding', slug: 'printing', description: 'Color, B/W printouts, project binding' },
  ];

  for (const cat of categories) {
    await CategoryModel.findOneAndUpdate({ slug: cat.slug }, cat, { upsert: true });
  }
  console.log('Categories seeded.');

  // 2. Seed Sample Products
  const sampleProducts = [
    {
      name: 'Classmate Spiral Notebook (200 Pages)',
      category: 'stationery',
      description: 'Single line ruled notebook with perforated pages',
      price: 90,
      discount_price: 75,
      unit: 'book',
      stock_quantity: 120,
      is_available: true,
      image_url: 'https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?w=400',
      tags: ['notebook', 'spiral', 'study'],
    },
    {
      name: 'Parker Jotter Ball Pen (Blue)',
      category: 'stationery',
      description: 'Stainless steel body with iconic arrow clip',
      price: 250,
      discount_price: 220,
      unit: 'piece',
      stock_quantity: 45,
      is_available: true,
      image_url: 'https://images.unsplash.com/photo-1583485088034-697b5bc54ccd?w=400',
      tags: ['pen', 'parker'],
    },
    {
      name: 'Red Bull Energy Drink (250ml)',
      category: 'snacks',
      description: 'Vitalizes body and mind for late-night exams',
      price: 125,
      discount_price: 115,
      unit: 'can',
      stock_quantity: 80,
      is_available: true,
      image_url: 'https://images.unsplash.com/photo-1551024709-8f23befc6f87?w=400',
      tags: ['energy', 'drink'],
    },
    {
      name: 'Lays American Style Cream & Onion (50g)',
      category: 'snacks',
      description: 'Classic potato chips snack',
      price: 20,
      discount_price: 20,
      unit: 'packet',
      stock_quantity: 200,
      is_available: true,
      image_url: 'https://images.unsplash.com/photo-1566478989037-eec170784d0b?w=400',
      tags: ['chips', 'lays'],
    },
  ];

  for (const prod of sampleProducts) {
    await ProductModel.findOneAndUpdate({ name: prod.name }, prod, { upsert: true });
  }
  console.log('Products seeded.');

  // 3. Seed Sample Delivery Partner
  const samplePartner = {
    name: 'Ramesh Kumar',
    email: 'ramesh.partner@example.com',
    phone: '9876543210',
    collegeName: 'IIT Kharagpur',
    currentAddress: 'Room 204, LLR Hall of Residence',
    approvalStatus: 'approved',
    kycStatus: 'approved',
    partnerId: 'P10001',
    isOnline: true,
    isBlocked: false,
    isDeleted: false,
    deliveryMode: 'bike',
    walletBalance: 2450,
    totalDeliveries: 38,
    rating: 4.8,
    currentLocation: {
      type: 'Point',
      coordinates: [87.3105, 22.3149],
      lastUpdated: new Date(),
    },
  };
  await PartnerModel.findOneAndUpdate({ email: samplePartner.email }, samplePartner, { upsert: true });

  // 4. Seed Pending Partner Application
  const pendingPartner = {
    name: 'Suresh Patil',
    email: 'suresh.applicant@example.com',
    phone: '9123456780',
    collegeName: 'IIT Kharagpur',
    currentAddress: 'Patel Hall of Residence, Campus',
    approvalStatus: 'pending',
    kycStatus: 'submitted',
    deliveryMode: 'bicycle',
    aadharNumber: '123456789012',
    panCardNumber: 'ABCDE1234F',
    aadharCardPhotoUrl: 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=400',
    panCardPhotoUrl: 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=400',
    liveCapturePhotoUrl: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=400',
  };
  await PartnerModel.findOneAndUpdate({ email: pendingPartner.email }, pendingPartner, { upsert: true });
  console.log('Partners seeded.');

  // 5. Seed AppControl Singleton
  await AppControlModel.findOneAndUpdate(
    {},
    {
      user_app: {
        is_stopped: false,
        title: 'App Operational',
        message: 'All services operating normally.',
      },
      partner_app: {
        is_stopped: false,
        title: 'Fleet Ready',
        message: 'Delivery operations active.',
      },
    },
    { upsert: true }
  );
  console.log('AppControl seeded.');

  await disconnectDB();
  console.log('--- Seeding Completed Successfully ---');
}

seedData()
  .then(() => process.exit(0))
  .catch((err) => {
    logger.error('Seeding error:', err);
    process.exit(1);
  });
