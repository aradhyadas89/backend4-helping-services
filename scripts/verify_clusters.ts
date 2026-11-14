import { connectDB, disconnectDB, getAdminGovernanceDb, getAdminOperationsDb } from '../src/config/database';
import { crossDbBridgeService } from '../src/services/crossDbBridgeService';
import { logger } from '../src/config/logger';

async function verifyClusters(): Promise<void> {
  console.log('--- Verifying 2-Database Dedicated & Interconnected Topology for Admin Sub-Backend ---');
  await connectDB();

  const gov = getAdminGovernanceDb();
  const ops = getAdminOperationsDb();

  console.log('1. Database 1 [Admin Governance & Catalog DB] Host:', gov.host || 'Atlas', '| Name:', gov.name, '| ReadyState:', gov.readyState);
  console.log('2. Database 2 [Admin Operations & Fleet DB] Host:', ops.host || 'Atlas', '| Name:', ops.name, '| ReadyState:', ops.readyState);

  const govCollections = await gov.db?.listCollections().toArray();
  const opsCollections = await ops.db?.listCollections().toArray();

  console.log(`Database 1 Collections (${govCollections?.length || 0}):`, govCollections?.map((c) => c.name).join(', '));
  console.log(`Database 2 Collections (${opsCollections?.length || 0}):`, opsCollections?.map((c) => c.name).join(', '));

  console.log('--- Verifying CrossDatabaseBridgeService Interconnection ---');
  const stats = await crossDbBridgeService.getInterconnectedStats();
  console.log('Bridge Status:', stats.interconnection);

  await disconnectDB();
  console.log('--- Cluster Connectivity & Interconnection Verification Completed Successfully ---');
}

verifyClusters()
  .then(() => process.exit(0))
  .catch((err) => {
    logger.error('Verification failed:', err);
    process.exit(1);
  });
