import { connectDB, disconnectDB, getCoreDb, getCatalogDb, getPartnerDb } from '../src/config/database';
import { logger } from '../src/config/logger';

async function verifyClusters(): Promise<void> {
  console.log('--- Verifying 3-Database Clustered Topology for Admin Sub-Backend ---');
  await connectDB();

  const core = getCoreDb();
  const catalog = getCatalogDb();
  const partner = getPartnerDb();

  console.log('1. Core DB Host:', core.host || 'Atlas', '| Name:', core.name, '| ReadyState:', core.readyState);
  console.log('2. Catalog DB Host:', catalog.host || 'Atlas', '| Name:', catalog.name, '| ReadyState:', catalog.readyState);
  console.log('3. Partner DB Host:', partner.host || 'Atlas', '| Name:', partner.name, '| ReadyState:', partner.readyState);

  const coreCollections = await core.db?.listCollections().toArray();
  const catalogCollections = await catalog.db?.listCollections().toArray();
  const partnerCollections = await partner.db?.listCollections().toArray();

  console.log(`Core DB Collections (${coreCollections?.length || 0}):`, coreCollections?.map((c) => c.name).join(', '));
  console.log(`Catalog DB Collections (${catalogCollections?.length || 0}):`, catalogCollections?.map((c) => c.name).join(', '));
  console.log(`Partner DB Collections (${partnerCollections?.length || 0}):`, partnerCollections?.map((c) => c.name).join(', '));

  await disconnectDB();
  console.log('--- Cluster Connectivity Verification Completed Successfully ---');
}

verifyClusters()
  .then(() => process.exit(0))
  .catch((err) => {
    logger.error('Verification failed:', err);
    process.exit(1);
  });
