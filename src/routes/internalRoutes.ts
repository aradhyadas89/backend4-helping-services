import { Router, Response, NextFunction } from 'express';
import { validateAdminSecret } from '../middlewares/auth';
import { AuthenticatedRequest } from '../types';
import { adminWsGateway } from '../websocket/adminWebSocket';
import { logger } from '../config/logger';

const router = Router();

// Validate internal sub-backend secret key
router.use(validateAdminSecret);

// POST /api/v1/internal/partner-registered
router.post(
  '/partner-registered',
  async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      logger.info('[InternalWebhook] Partner registered event received:', req.body);
      adminWsGateway.broadcast('partner_registered', req.body);
      res.status(200).json({ success: true, message: 'Event broadcasted' });
    } catch (error) {
      next(error);
    }
  }
);

// POST /api/v1/internal/order-placed
router.post(
  '/order-placed',
  async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      logger.info('[InternalWebhook] New order placed event received:', req.body);
      adminWsGateway.broadcast('order_created', req.body);
      res.status(200).json({ success: true, message: 'Event broadcasted' });
    } catch (error) {
      next(error);
    }
  }
);

// POST /api/v1/internal/sos-alert
router.post(
  '/sos-alert',
  async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      logger.warn('[InternalWebhook] CRITICAL SOS EMERGENCY ALERT RECEIVED:', req.body);
      adminWsGateway.broadcast('sos_distress_alert', {
        ...req.body,
        severity: 'CRITICAL',
        timestamp: new Date().toISOString(),
      });
      res.status(200).json({ success: true, message: 'Emergency SOS alert broadcasted to Admin Panel' });
    } catch (error) {
      next(error);
    }
  }
);

// POST /api/v1/internal/payout-requested
router.post(
  '/payout-requested',
  async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      logger.info('[InternalWebhook] Payout requested event received:', req.body);
      adminWsGateway.broadcast('payout_requested', req.body);
      res.status(200).json({ success: true, message: 'Event broadcasted' });
    } catch (error) {
      next(error);
    }
  }
);

export default router;
