import { Router, Response, NextFunction } from 'express';
import { orderManagementService } from '../services/orderManagementService';
import { assignPartnerSchema, updateOrderStatusSchema } from '../schemas';
import { authenticateAdmin } from '../middlewares/auth';
import { AuthenticatedRequest } from '../types';

const router = Router();

router.use(authenticateAdmin);

// GET /api/v1/admin/orders/stats (Volume, GMV, and status breakdown)
router.get('/stats', async (_req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const stats = await orderManagementService.getOrderStats();
    res.status(200).json({
      success: true,
      message: 'Order statistics retrieved successfully',
      data: stats,
    });
  } catch (error) {
    next(error);
  }
});

// GET /api/v1/admin/orders
router.get('/', async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const status = req.query.status as string | undefined;
    const order_type = req.query.order_type as string | undefined;
    const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : undefined;
    const skip = req.query.skip ? parseInt(req.query.skip as string, 10) : undefined;

    const orders = await orderManagementService.getOrders({ status, order_type, limit, skip });
    res.status(200).json({
      success: true,
      message: 'Orders retrieved successfully',
      total: orders.length,
      data: orders,
    });
  } catch (error) {
    next(error);
  }
});

// GET /api/v1/admin/orders/:order_id
router.get('/:order_id', async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const order = await orderManagementService.getOrderById(req.params.order_id);
    res.status(200).json({
      success: true,
      message: 'Order details retrieved',
      data: order,
    });
  } catch (error) {
    next(error);
  }
});

// PATCH /api/v1/admin/orders/:order_id/status (Administrative state transition override)
router.patch(
  '/:order_id/status',
  async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const validated = updateOrderStatusSchema.parse(req.body);
      const order = await orderManagementService.updateOrderStatus(
        req.params.order_id,
        validated.status,
        validated.notes,
        req.admin?.email
      );
      res.status(200).json({
        success: true,
        message: `Order status updated to ${validated.status} successfully`,
        data: order,
      });
    } catch (error) {
      next(error);
    }
  }
);

// POST /api/v1/admin/orders/:order_id/assign-partner
router.post(
  '/:order_id/assign-partner',
  async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const validated = assignPartnerSchema.parse(req.body);
      const order = await orderManagementService.assignPartner(
        req.params.order_id,
        validated.partner_id,
        req.admin?.email
      );
      res.status(200).json({
        success: true,
        message: 'Partner assigned to order successfully',
        data: order,
      });
    } catch (error) {
      next(error);
    }
  }
);

// POST /api/v1/admin/orders/:order_id/cancel
router.post(
  '/:order_id/cancel',
  async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const reason = req.body.reason || 'Cancelled by Administrator';
      const order = await orderManagementService.cancelOrder(req.params.order_id, reason, req.admin?.email);
      res.status(200).json({
        success: true,
        message: 'Order cancelled successfully',
        data: order,
      });
    } catch (error) {
      next(error);
    }
  }
);

export default router;
