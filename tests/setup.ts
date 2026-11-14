import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { env } from '../src/config/env';
import { connectDB, disconnectDB } from '../src/config/database';

let mongoServer: MongoMemoryServer;

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  mongoServer = await MongoMemoryServer.create();
  const uri = mongoServer.getUri();

  env.MONGODB_URL = uri;
  env.MONGODB_ADMIN_GOVERNANCE_URL = uri;
  env.MONGODB_ADMIN_OPERATIONS_URL = uri;
  env.MONGODB_CORE_URL = uri;
  env.MONGODB_CATALOG_URL = uri;
  env.MONGODB_PARTNER_URL = uri;
  env.MONGODB_ANALYTICS_URL = uri;

  await connectDB();
}, 60000);

afterAll(async () => {
  await disconnectDB();
  if (mongoServer) {
    await mongoServer.stop();
  }
});

afterEach(async () => {
  if (mongoose.connection.readyState === 1) {
    const collections = mongoose.connection.collections;
    for (const key of Object.keys(collections)) {
      await collections[key].deleteMany({});
    }
  }
});
