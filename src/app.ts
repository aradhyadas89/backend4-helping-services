import express, { Application, Request, Response } from 'express';
import path from 'path';
import helmet from 'helmet';
import cors from 'cors';
import compression from 'compression';
import morgan from 'morgan';
import rateLimit from 'express-rate-limit';
import { env } from './config/env';
import apiRouter from './routes';
import { pingService } from './services/pingService';
import { correlationMiddleware } from './middlewares/correlation';
import { securitySanitizer } from './middlewares/sanitizer';
import { errorHandler, NotFoundException } from './middlewares/errorHandler';

export function createApp(): Application {
  const app: Application = express();

  // 1. Hardened Security Headers
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
      frameguard: { action: 'sameorigin' },
      dnsPrefetchControl: { allow: false },
      hidePoweredBy: true,
    })
  );

  // 2. CORS configuration with Production Origin Enforcement
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || env.CORS_ORIGINS.includes(origin) || env.CORS_ORIGINS.includes('*')) {
          callback(null, true);
        } else if (env.NODE_ENV === 'production') {
          callback(new Error('CORS Policy: Origin unauthorized'));
        } else {
          callback(null, true);
        }
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: [
        'Content-Type',
        'Authorization',
        'x-correlation-id',
        'x-admin-sub-backend-secret',
      ],
    })
  );

  // 3. Compression & JSON Parsers
  app.use(compression());
  app.use(express.json({ limit: '15mb' }));
  app.use(express.urlencoded({ extended: true, limit: '15mb' }));

  // 4. Input Sanitization Guard (Neutralizes NoSQL Injection & Prototype Pollution)
  app.use(securitySanitizer);

  // 4. Static Uploads Folder Serving
  app.use('/uploads', express.static(path.resolve(process.cwd(), env.LOCAL_UPLOADS_DIR)));

  // 5. Rate Limiter (Skipped in test environment)
  if (process.env.NODE_ENV !== 'test') {
    // Auth specific brute-force guard (30 attempts per 15 mins)
    const authLimiter = rateLimit({
      windowMs: 15 * 60 * 1000,
      max: 30,
      standardHeaders: true,
      legacyHeaders: false,
      message: {
        success: false,
        message: 'Too many authentication attempts. Please wait 15 minutes before trying again.',
      },
    });
    app.use(`${env.API_V1_STR}/auth/admin`, authLimiter);

    // General API rate limiter (600 requests per minute)
    const limiter = rateLimit({
      windowMs: 60 * 1000,
      max: 600, // 600 requests per minute
      standardHeaders: true,
      legacyHeaders: false,
      message: {
        success: false,
        message: 'Rate limit exceeded. Please wait a moment before trying again.',
      },
    });
    app.use(limiter);
  }

  // 6. Correlation & Request Tracing
  app.use(correlationMiddleware);

  // 7. HTTP Request Logging
  if (process.env.NODE_ENV !== 'test') {
    app.use(morgan(':date[iso] :method :url :status :response-time ms - :res[content-length]'));
  }

  // 8. Base Root Route & Serverless/Render Keepalive Probes
  app.get(['/', '/api'], (_req: Request, res: Response) => {
    res.json({
      service: env.PROJECT_NAME,
      version: env.VERSION,
      role: 'admin-sub-backend',
      status: 'operational',
      health: `${env.API_V1_STR}/health`,
      ping: `${env.API_V1_STR}/ping`,
    });
  });

  // Direct Fast Keepalive Ping Probe for Render / Health Checkers
  app.get(['/ping', '/api/ping', '/live-ping', '/api/live-ping'], (_req: Request, res: Response) => {
    res.status(200).json(pingService.getBasicPing());
  });

  // Root Health Check Route
  app.get(['/health', '/api/health'], (_req: Request, res: Response) => {
    res.status(200).json({
      status: 'healthy',
      service: env.PROJECT_NAME,
      version: env.VERSION,
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.floor(process.uptime()),
    });
  });

  // 9. Mount API v1 Router
  app.use(env.API_V1_STR, apiRouter);

  // 10. 404 Route Not Found Handler
  app.use((req: Request, _res: Response, next) => {
    next(new NotFoundException(`Route not found: ${req.method} ${req.originalUrl}`));
  });

  // 11. Centralized Error Handling Middleware
  app.use(errorHandler);

  return app;
}

export const app = createApp();
