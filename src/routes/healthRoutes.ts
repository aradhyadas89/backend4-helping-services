import { Router, Request, Response } from 'express';
import { env } from '../config/env';
import { getCoreDb, getCatalogDb, getPartnerDb } from '../config/database';
import { getRedisClient } from '../config/redis';
import { pingService } from '../services/pingService';
import { renderKeepAliveService } from '../services/renderKeepAliveService';
import { emailService } from '../utils/emailService';

const router = Router();

/**
 * GET /api/v1/health/ping
 * Ultra-fast L4/L7 keepalive probe for load balancers & CDN edge monitors
 */
router.get('/ping', (_req: Request, res: Response) => {
  const result = pingService.getBasicPing();
  res.status(200).json(result);
});

/**
 * GET /api/v1/health/deep-ping & /api/v1/health/ping/deep
 * Deep live round-trip latency probe across all dedicated databases, Redis, and WebSockets
 */
const handleDeepPing = async (_req: Request, res: Response): Promise<void> => {
  const result = await pingService.getDeepLivePing();
  res.status(result.status === 'ok' ? 200 : 503).json(result);
};

router.get('/deep-ping', handleDeepPing);
router.get('/ping/deep', handleDeepPing);

/**
 * GET /api/v1/health/keepalive
 * Render Keepalive Anti-Sleep System Status and Metrics
 */
router.get('/keepalive', (_req: Request, res: Response) => {
  res.status(200).json({
    success: true,
    data: renderKeepAliveService.getStatus(),
  });
});

/**
 * POST /api/v1/health/keepalive/ping
 * Manually dispatches an instant keepalive self-ping
 */
router.post('/keepalive/ping', async (_req: Request, res: Response) => {
  const result = await renderKeepAliveService.pingNow();
  res.status(result.success ? 200 : 502).json({
    success: result.success,
    message: result.success ? 'Keepalive ping executed' : 'Keepalive ping failed',
    data: result,
  });
});

/**
 * GET /api/v1/health/email
 * Reports non-sensitive email delivery diagnostics and Render SMTP risk detection
 */
router.get('/email', (_req: Request, res: Response) => {
  res.status(200).json({
    success: true,
    data: emailService.getDiagnostics(),
  });
});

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
