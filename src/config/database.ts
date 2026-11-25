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

/**
 * 2 Interconnected Databases Architecture for Sub-Backend 4:
 * Database 1: Admin Governance & Catalog DB (helping_sub4_admin_governance)
 *   - Users, Products, Categories, AdminOtp, AdminAuditLog
 * Database 2: Admin Operations & Fleet DB (helping_sub4_admin_operations)
 *   - Partners, Orders, Wallets, Withdrawals, Tickets, Ratings, Feedback, AppControl
 */
let governanceConnection: Connection | null = null;
let operationsConnection: Connection | null = null;

function maskMongoUri(uri: string): string {
  return uri.replace(/\/\/([^:]+):([^@]+)@/, '//$1:***@');
}

export async function connectDB(): Promise<void> {
  if (
    governanceConnection &&
    governanceConnection.readyState === 1 &&
    operationsConnection &&
    operationsConnection.readyState === 1
  ) {
    return;
  }

  if (isTestEnv) {
    if (mongoose.connection.readyState === 0) {
      await mongoose.connect(env.MONGODB_URL, commonConnectionOptions);
    }
    governanceConnection = mongoose.connection;
    operationsConnection = mongoose.connection;
    logger.info('Connected to in-memory test database (unified 2-database simulation)');
    return;
  }

  try {
    const governanceUri =
      env.MONGODB_ADMIN_GOVERNANCE_URL ||
      env.MONGODB_CORE_URL ||
      env.MONGODB_CATALOG_URL ||
      env.MONGODB_URL;

    const operationsUri =
      env.MONGODB_ADMIN_OPERATIONS_URL ||
      env.MONGODB_PARTNER_URL ||
      env.MONGODB_ANALYTICS_URL ||
      env.MONGODB_URL;

    logger.info('========================================================================');
    logger.info('Initializing 2 Interconnected Databases Architecture for Admin Sub-Backend:');
    logger.info(`- Database 1 [Admin Governance DB]: ${maskMongoUri(governanceUri)} [${env.MONGODB_ADMIN_GOVERNANCE_DB_NAME}]`);
    logger.info(`- Database 2 [Admin Operations DB]: ${maskMongoUri(operationsUri)} [${env.MONGODB_ADMIN_OPERATIONS_DB_NAME}]`);
    logger.info('========================================================================');

    governanceConnection = mongoose.createConnection(governanceUri, {
      ...commonConnectionOptions,
      dbName: env.MONGODB_ADMIN_GOVERNANCE_DB_NAME,
    });

    operationsConnection = mongoose.createConnection(operationsUri, {
      ...commonConnectionOptions,
      dbName: env.MONGODB_ADMIN_OPERATIONS_DB_NAME,
    });

    await Promise.all([
      governanceConnection.asPromise(),
      operationsConnection.asPromise(),
    ]);

    logger.info(`Successfully connected to both dedicated databases:
  - Database 1 (Governance): [${governanceConnection.name}]
  - Database 2 (Operations): [${operationsConnection.name}]
  - Status: Fully Interconnected via CrossDatabaseBridgeService`);
  } catch (error: any) {
    logger.error('Failed to connect to one or both Sub-Backend 4 databases:', error.message);
    throw error;
  }
}

// Accessors for Database 1 (Admin Governance & Catalog DB)
export function getAdminGovernanceDb(): Connection {
  if (!governanceConnection) {
    return mongoose.connection;
  }
  return governanceConnection;
}
export const getGovernanceDb = getAdminGovernanceDb;
export const getCoreDb = getAdminGovernanceDb;
export const getCatalogDb = getAdminGovernanceDb;

// Accessors for Database 2 (Admin Operations & Fleet DB)
export function getAdminOperationsDb(): Connection {
  if (!operationsConnection) {
    return mongoose.connection;
  }
  return operationsConnection;
}
export const getOperationsDb = getAdminOperationsDb;
export const getPartnerDb = getAdminOperationsDb;

export async function disconnectDB(): Promise<void> {
  const closePromises = [];
  if (governanceConnection && governanceConnection !== mongoose.connection) {
    closePromises.push(governanceConnection.close());
  }
  if (operationsConnection && operationsConnection !== mongoose.connection) {
    closePromises.push(operationsConnection.close());
  }
  closePromises.push(mongoose.disconnect());
  await Promise.all(closePromises);
  logger.info('All MongoDB connections for Sub-Backend 4 closed.');
}
