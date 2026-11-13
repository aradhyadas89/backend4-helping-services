import { Router, Request, Response, NextFunction } from 'express';
import { appControlService } from '../services/appControlService';
import { updateAppControlSchema, stopAppSchema } from '../schemas';
import { authenticateAdmin } from '../middlewares/auth';
import { AuthenticatedRequest } from '../types';

const router = Router();

// =========================================================================
// 1. Public App Status Check (For Mobile App Splash Screen / Interceptors)
// =========================================================================
// GET /api/v1/app-control/status?app=user|partner
router.get('/status', async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const app = req.query.app as 'user' | 'partner' | undefined;
    const data = await appControlService.getPublicStatus(app);
    res.status(200).json({
      success: true,
      message: 'App status check retrieved',
      data,
    });
  } catch (error) {
    next(error);
  }
});

// =========================================================================
// 2. Protected Administrative Controls
// =========================================================================

// GET /api/v1/admin/app-control
export const adminAppControlRouter = Router();
adminAppControlRouter.use(authenticateAdmin);

adminAppControlRouter.get(
  '/',
  async (_req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await appControlService.getAppControlStatus();
      res.status(200).json({
        success: true,
        message: 'App control state retrieved',
        data,
      });
    } catch (error) {
      next(error);
    }
  }
);

// PATCH /api/v1/admin/app-control
adminAppControlRouter.patch(
  '/',
  async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const validated = updateAppControlSchema.parse(req.body);
      const data = await appControlService.updateAppControl(
        validated.app,
        validated.is_stopped,
        validated.title,
        validated.message,
        req.admin?.email
      );
      res.status(200).json({
        success: true,
        message: `App control updated for ${validated.app}`,
        data,
      });
    } catch (error) {
      next(error);
    }
  }
);

// POST /api/v1/admin/app-control/user/stop
adminAppControlRouter.post(
  '/user/stop',
  async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const validated = stopAppSchema.parse(req.body || {});
      const data = await appControlService.stopUserApp(
        validated.title,
        validated.message,
        req.admin?.email
      );
      res.status(200).json({
        success: true,
        message: 'Customer App successfully paused',
        data,
      });
    } catch (error) {
      next(error);
    }
  }
);

// POST /api/v1/admin/app-control/user/start
adminAppControlRouter.post(
  '/user/start',
  async (_req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await appControlService.startUserApp();
      res.status(200).json({
        success: true,
        message: 'Customer App resumed successfully',
        data,
      });
    } catch (error) {
      next(error);
    }
  }
);

// POST /api/v1/admin/app-control/partner/stop
adminAppControlRouter.post(
  '/partner/stop',
  async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const validated = stopAppSchema.parse(req.body || {});
      const data = await appControlService.stopPartnerApp(
        validated.title,
        validated.message,
        req.admin?.email
      );
      res.status(200).json({
        success: true,
        message: 'Partner App successfully paused',
        data,
      });
    } catch (error) {
      next(error);
    }
  }
);

// POST /api/v1/admin/app-control/partner/start
adminAppControlRouter.post(
  '/partner/start',
  async (_req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await appControlService.startPartnerApp();
      res.status(200).json({
        success: true,
        message: 'Partner App resumed successfully',
        data,
      });
    } catch (error) {
      next(error);
    }
  }
);

// POST /api/v1/admin/app-control/stop-all
adminAppControlRouter.post(
  '/stop-all',
  async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const validated = stopAppSchema.parse(req.body || {});
      const data = await appControlService.stopAll(
        validated.title,
        validated.message,
        req.admin?.email
      );
      res.status(200).json({
        success: true,
        message: 'Emergency Killswitch activated: All apps stopped',
        data,
      });
    } catch (error) {
      next(error);
    }
  }
);

// POST /api/v1/admin/app-control/start-all
adminAppControlRouter.post(
  '/start-all',
  async (_req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await appControlService.startAll();
      res.status(200).json({
        success: true,
        message: 'All applications resumed operational status',
        data,
      });
    } catch (error) {
      next(error);
    }
  }
);

export default router;
