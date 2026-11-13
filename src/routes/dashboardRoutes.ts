import { Router, Response, NextFunction } from 'express';
import { dashboardService } from '../services/dashboardService';
import { authenticateAdmin } from '../middlewares/auth';
import { AuthenticatedRequest } from '../types';

const router = Router();

// Require admin authentication for dashboard endpoints
router.use(authenticateAdmin);

// GET /api/v1/admin/dashboard
router.get('/', async (_req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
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
});

// GET /api/v1/admin/dashboard/map
router.get('/map', async (_req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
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
});

// GET /api/v1/admin/dashboard/growth
router.get('/growth', async (_req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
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
});

// GET /api/v1/admin/dashboard/traffic
router.get('/traffic', async (_req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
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
});

export default router;
