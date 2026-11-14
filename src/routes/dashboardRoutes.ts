import { Router, Response, NextFunction } from 'express';
import { dashboardService } from '../services/dashboardService';
import { auditLogService } from '../services/auditLogService';
import { orderManagementService } from '../services/orderManagementService';
import { authenticateAdmin } from '../middlewares/auth';
import { AuthenticatedRequest } from '../types';

const router = Router();

// Require admin authentication for dashboard endpoints
router.use(authenticateAdmin);

// GET /api/v1/admin/dashboard & /api/v1/admin/dashboard/overview
const handleDashboardOverview = async (
  _req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const data = await dashboardService.getDashboardData();
    res.status(200).json({
      success: true,
      message: 'Dashboard data retrieved successfully',
      data,
    });
  } catch (error) {
    next(error);
  }
};

router.get('/', handleDashboardOverview);
router.get('/overview', handleDashboardOverview);

// GET /api/v1/admin/dashboard/map & /api/v1/admin/dashboard/locations
const handleLocationMap = async (
  _req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const data = await dashboardService.getMapFeed();
    res.status(200).json({
      success: true,
      message: 'Real-time GPS feed retrieved successfully',
      data,
    });
  } catch (error) {
    next(error);
  }
};

router.get('/map', handleLocationMap);
router.get('/locations', handleLocationMap);

// GET /api/v1/admin/dashboard/realtime-orders
router.get(
  '/realtime-orders',
  async (_req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const orders = await orderManagementService.getOrders({
        status: 'all',
        limit: 50,
      });
      res.status(200).json({
        success: true,
        message: 'Active real-time orders monitor retrieved',
        total: orders.length,
        data: orders,
      });
    } catch (error) {
      next(error);
    }
  }
);

// GET /api/v1/admin/dashboard/growth & /analytics/users-graph
const handleGrowthGraph = async (
  _req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const data = await dashboardService.getGrowthAnalytics();
    res.status(200).json({
      success: true,
      message: 'User and partner growth analytics retrieved',
      data,
    });
  } catch (error) {
    next(error);
  }
};

router.get('/growth', handleGrowthGraph);
router.get('/analytics/users-graph', handleGrowthGraph);

// GET /api/v1/admin/dashboard/traffic & /analytics/traffic-graph
const handleTrafficGraph = async (
  _req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const data = await dashboardService.getTrafficAnalytics();
    res.status(200).json({
      success: true,
      message: 'API traffic volume analytics retrieved',
      data,
    });
  } catch (error) {
    next(error);
  }
};

router.get('/traffic', handleTrafficGraph);
router.get('/analytics/traffic-graph', handleTrafficGraph);

// GET /api/v1/admin/dashboard/analytics/feature-usage
router.get(
  '/analytics/feature-usage',
  async (_req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await dashboardService.getTrafficAnalytics();
      res.status(200).json({
        success: true,
        message: 'Feature usage statistics retrieved',
        data: {
          features: [
            { name: 'Quick Commerce Delivery', usage_percentage: 58, requests: 1240 },
            { name: 'Print & Binding Service', usage_percentage: 24, requests: 512 },
            { name: 'Porter & Parcel Moving', usage_percentage: 12, requests: 256 },
            { name: 'Assignment Helper & Stationery', usage_percentage: 6, requests: 128 },
          ],
          ...data,
        },
      });
    } catch (error) {
      next(error);
    }
  }
);

// GET /api/v1/admin/dashboard/audit-logs
router.get(
  '/audit-logs',
  async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const resourceType = req.query.resourceType as string | undefined;
      const adminEmail = req.query.adminEmail as string | undefined;
      const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : undefined;
      const skip = req.query.skip ? parseInt(req.query.skip as string, 10) : undefined;

      const logs = await auditLogService.getAuditLogs({ resourceType, adminEmail, limit, skip });
      res.status(200).json({
        success: true,
        message: 'Admin audit trail logs retrieved',
        total: logs.length,
        data: logs,
      });
    } catch (error) {
      next(error);
    }
  }
);

export default router;
