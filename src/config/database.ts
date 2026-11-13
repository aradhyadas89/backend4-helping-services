import dns from 'dns';
import mongoose, { Connection, ConnectOptions } from 'mongoose';
import { env } from './env';
import { logger } from './logger';

// Fix for Node.js SRV DNS lookup issues on Windows / local ISP networks
if (process.platform === 'win32' && !process.env.VERCEL) {
  try {
    dns.setServers(['8.8.8.8', '1.1.1.1', '8.8.4.4']);
  } catch {
    // Ignore if local sandbox restricts custom DNS
  }
}

const isTestEnv = process.env.NODE_ENV === 'test';

const commonConnectionOptions: ConnectOptions = {
  autoIndex: true,
  maxPoolSize: env.MONGODB_MAX_POOL_SIZE,
  minPoolSize: env.MONGODB_MIN_POOL_SIZE,
  serverSelectionTimeoutMS: 10000,
  socketTimeoutMS: 45000,
  family: 4,
};

let coreConnection: Connection | null = null;
let catalogConnection: Connection | null = null;
let partnerConnection: Connection | null = null;

function maskMongoUri(uri: string): string {
  return uri.replace(/\/\/([^:]+):([^@]+)@/, '//$1:***@');
}

export async function connectDB(): Promise<void> {
  if (isTestEnv) {
    if (mongoose.connection.readyState === 0) {
      await mongoose.connect(env.MONGODB_URL, commonConnectionOptions);
    }
    coreConnection = mongoose.connection;
    catalogConnection = mongoose.connection;
    partnerConnection = mongoose.connection;
    logger.info('Connected to in-memory test database (unified connections)');
    return;
  }

  try {
    // Check if separate cluster URLs are provided
    const coreUri = env.MONGODB_CORE_URL || env.MONGODB_URL;
    const catalogUri = env.MONGODB_CATALOG_URL || env.MONGODB_URL;
    const partnerUri = env.MONGODB_PARTNER_URL || env.MONGODB_URL;

    logger.info('Initializing 3-Database Clustered Infrastructure for Admin Sub-Backend:');
    logger.info(`- Core DB: ${maskMongoUri(coreUri)} [${env.MONGODB_CORE_DB_NAME}]`);
    logger.info(`- Catalog DB: ${maskMongoUri(catalogUri)} [${env.MONGODB_CATALOG_DB_NAME}]`);
    logger.info(`- Partner/Ops DB: ${maskMongoUri(partnerUri)} [${env.MONGODB_PARTNER_DB_NAME}]`);

    partnerConnection = mongoose.createConnection(partnerUri, {
      ...commonConnectionOptions,
      dbName: env.MONGODB_PARTNER_DB_NAME,
    });

    coreConnection = mongoose.createConnection(coreUri, {
      ...commonConnectionOptions,
      dbName: env.MONGODB_CORE_DB_NAME,
    });

    catalogConnection = mongoose.createConnection(catalogUri, {
      ...commonConnectionOptions,
      dbName: env.MONGODB_CATALOG_DB_NAME,
    });

    await Promise.all([
      partnerConnection.asPromise(),
      coreConnection.asPromise(),
      catalogConnection.asPromise(),
    ]);

    logger.info('Successfully established connection to all 3 interconnected MongoDB clusters!');
  } catch (error: any) {
    logger.error('Failed to connect to one or more MongoDB clusters:', error.message);
    throw error;
  }
}

export function getCoreDb(): Connection {
  if (!coreConnection) {
    return mongoose.connection;
  }
  return coreConnection;
}

export function getCatalogDb(): Connection {
  if (!catalogConnection) {
    return mongoose.connection;
  }
  return catalogConnection;
}

export function getPartnerDb(): Connection {
  if (!partnerConnection) {
    return mongoose.connection;
  }
  return partnerConnection;
}

export async function disconnectDB(): Promise<void> {
  const closePromises = [];
  if (coreConnection && coreConnection !== mongoose.connection) {
    closePromises.push(coreConnection.close());
  }
  if (catalogConnection && catalogConnection !== mongoose.connection) {
    closePromises.push(catalogConnection.close());
  }
  if (partnerConnection && partnerConnection !== mongoose.connection) {
    closePromises.push(partnerConnection.close());
  }
  closePromises.push(mongoose.disconnect());
  await Promise.all(closePromises);
  logger.info('All MongoDB connections closed.');
}
