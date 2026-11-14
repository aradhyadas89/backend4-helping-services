import { Router, Response, NextFunction } from "express";
import { crossDbBridgeService } from "../services/crossDbBridgeService";
import { authenticateAdminOrSecret } from "../middlewares/auth";
import { AuthenticatedRequest } from "../types";

const router = Router();

router.use(authenticateAdminOrSecret);

// GET /api/v1/admin/bridge/orders (Batched enriched orders)
router.get(
  "/orders",
  async (
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const status = req.query.status as string | undefined;
      const limit = req.query.limit
        ? parseInt(req.query.limit as string, 10)
        : undefined;
      const skip = req.query.skip
        ? parseInt(req.query.skip as string, 10)
        : undefined;

      const result = await crossDbBridgeService.getEnrichedOrdersBatch({
        status,
        limit,
        skip,
      });
      res.status(200).json({
        success: true,
        message: "Batched orders enriched via 2-Database Bridge successfully",
        data: result.orders,
        meta: {
          total: result.total,
          limit: result.limit,
          skip: result.skip,
        },
      });
    } catch (error) {
      next(error);
    }
  },
);

// GET /api/v1/admin/bridge/order/:order_id/enriched
router.get(
  "/order/:order_id/enriched",
  async (
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const data = await crossDbBridgeService.getEnrichedOrder(
        req.params.order_id,
      );
      res.status(200).json({
        success: true,
        message: "Order enriched via 2-Database Bridge successfully",
        data,
      });
    } catch (error) {
      next(error);
    }
  },
);

// GET /api/v1/admin/bridge/partner/:partner_id/dossier
router.get(
  "/partner/:partner_id/dossier",
  async (
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const data = await crossDbBridgeService.getEnrichedPartnerDossier(
        req.params.partner_id,
      );
      res.status(200).json({
        success: true,
        message: "Partner dossier bridged across Database 1 & Database 2",
        data,
      });
    } catch (error) {
      next(error);
    }
  },
);

// GET /api/v1/admin/bridge/stats
router.get(
  "/stats",
  async (
    _req: AuthenticatedRequest,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const stats = await crossDbBridgeService.getInterconnectedStats();
      res.status(200).json({
        success: true,
        message: "2-Database Interconnection Topology Stats",
        data: stats,
      });
    } catch (error) {
      next(error);
    }
  },
);

export default router;
