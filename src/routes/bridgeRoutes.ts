import { Router, Response, NextFunction } from 'express';
import { crossDbBridgeService } from '../services/crossDbBridgeService';
import { authenticateAdmin } from '../middlewares/auth';
import { AuthenticatedRequest } from '../types';

const router = Router();

router.use(authenticateAdmin);

// GET /api/v1/admin/bridge/order/:order_id/enriched
router.get(
  '/order/:order_id/enriched',
  async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await crossDbBridgeService.getEnrichedOrder(req.params.order_id);
      res.status(200).json({
        success: true,
        message: 'Order enriched via 2-Database Bridge successfully',
        data,
      });
    } catch (error) {
      next(error);
    }
  }
);

// GET /api/v1/admin/bridge/partner/:partner_id/dossier
router.get(
  '/partner/:partner_id/dossier',
  async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await crossDbBridgeService.getEnrichedPartnerDossier(req.params.partner_id);
      res.status(200).json({
        success: true,
        message: 'Partner dossier bridged across Database 1 & Database 2',
        data,
      });
    } catch (error) {
      next(error);
    }
  }
);

// GET /api/v1/admin/bridge/stats
router.get(
  '/stats',
  async (_req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const stats = await crossDbBridgeService.getInterconnectedStats();
      res.status(200).json({
        success: true,
        message: '2-Database Interconnection Topology Stats',
        data: stats,
      });
    } catch (error) {
      next(error);
    }
  }
);

export default router;
