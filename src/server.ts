import http from 'http';
import { app } from './app';
import { env } from './config/env';
import { logger } from './config/logger';
import { connectDB, disconnectDB } from './config/database';
import { getRedisClient } from './config/redis';
import { adminWsGateway } from './websocket/adminWebSocket';
import { renderKeepAliveService } from './services/renderKeepAliveService';

async function bootstrap(): Promise<void> {
  try {
    logger.info('========================================================');
    logger.info(`Starting ${env.PROJECT_NAME} v${env.VERSION}`);
    logger.info(`Environment: ${env.ENVIRONMENT} | Node: ${process.version}`);
    logger.info('========================================================');

    // 1. Establish database cluster connections
    await connectDB();

    // 2. Initialize Redis (if configured)
    getRedisClient();

    // 3. Create HTTP Server
    const server = http.createServer(app);

    // 4. Attach Admin WebSocket Gateway
    adminWsGateway.init(server);

    // 5. Start Listening
    server.listen(env.PORT, env.HOST, () => {
      logger.info(`🚀 Admin Sub-Backend server running on http://${env.HOST}:${env.PORT}`);
      logger.info(`📡 API Gateway Ingress: http://${env.HOST}:${env.PORT}${env.API_V1_STR}`);
      logger.info(`⚡ WebSocket Real-Time Channel: ws://${env.HOST}:${env.PORT}/ws/admin`);
      logger.info(`🩺 Health Check: http://${env.HOST}:${env.PORT}${env.API_V1_STR}/health`);
      logger.info(`🏓 Live Keepalive Ping: http://${env.HOST}:${env.PORT}${env.API_V1_STR}/ping`);

      // 6. Start Render Anti-Sleep Live Keepalive Worker
      renderKeepAliveService.start();
    });

    // 7. Graceful Shutdown Handlers
    const shutdown = async (signal: string) => {
      logger.info(`Received ${signal}. Gracefully shutting down Admin Sub-Backend...`);
      renderKeepAliveService.stop();
      adminWsGateway.close();

      server.close(async () => {
        logger.info('HTTP server closed.');
        try {
          await disconnectDB();
          logger.info('Database connections closed.');
          process.exit(0);
        } catch (err) {
          logger.error('Error during database disconnect:', err);
          process.exit(1);
        }
      });

      // Force terminate after 10s timeout
      setTimeout(() => {
        logger.error('Could not close connections in time, forcefully shutting down');
        process.exit(1);
      }, 10000);
    };

    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT', () => shutdown('SIGINT'));

    process.on('unhandledRejection', (reason: any) => {
      logger.error('Unhandled Rejection at Promise:', reason);
    });

    process.on('uncaughtException', (err: Error) => {
      logger.error('Uncaught Exception thrown:', err);
    });
  } catch (error: any) {
    logger.error('Fatal startup error in Admin Sub-Backend:', error);
    process.exit(1);
  }
}

bootstrap();
