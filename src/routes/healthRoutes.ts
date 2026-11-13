import { Router, Request, Response } from 'express';
import { env } from '../config/env';
import { getCoreDb, getCatalogDb, getPartnerDb } from '../config/database';
import { getRedisClient } from '../config/redis';

const router = Router();

router.get('/', async (_req: Request, res: Response) => {
  const coreDb = getCoreDb();
  const catalogDb = getCatalogDb();
  const partnerDb = getPartnerDb();
  const redis = getRedisClient();

  const getDbState = (state: number): string => {
    switch (state) {
      case 0:
        return 'disconnected';
      case 1:
        return 'connected';
      case 2:
        return 'connecting';
      case 3:
        return 'disconnecting';
      default:
        return 'unknown';
    }
  };

  const partnerState = partnerDb.readyState as number;
  const isHealthy =
    partnerState === 1 ||
    (process.env.NODE_ENV === 'test' && (partnerState === 1 || partnerState === 2));

  res.status(isHealthy ? 200 : 503).json({
    status: isHealthy ? 'healthy' : 'degraded',
    service: env.PROJECT_NAME,
    version: env.VERSION,
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.floor(process.uptime()),
    memoryUsageMB: Math.round(process.memoryUsage().heapUsed / 1024 / 1024),
    databases: {
      core_db: {
        name: coreDb.name || env.MONGODB_CORE_DB_NAME,
        status: getDbState(coreDb.readyState),
      },
      catalog_db: {
        name: catalogDb.name || env.MONGODB_CATALOG_DB_NAME,
        status: getDbState(catalogDb.readyState),
      },
      partner_db: {
        name: partnerDb.name || env.MONGODB_PARTNER_DB_NAME,
        status: getDbState(partnerDb.readyState),
      },
    },
    redis: {
      configured: Boolean(env.REDIS_URL),
      status: redis?.status || 'memory_fallback',
    },
  });
});

export default router;
