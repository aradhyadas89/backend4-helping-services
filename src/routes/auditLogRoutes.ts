import { Router, Response, NextFunction } from 'express';
import { auditLogService } from '../services/auditLogService';
import { authenticateAdmin } from '../middlewares/auth';
import { AuthenticatedRequest } from '../types';

const router = Router();

router.use(authenticateAdmin);

// GET /api/v1/admin/audit-logs
router.get('/', async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const resourceType = req.query.resourceType as string | undefined;
    const adminEmail = req.query.adminEmail as string | undefined;
    const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : undefined;
    const skip = req.query.skip ? parseInt(req.query.skip as string, 10) : undefined;

    const logs = await auditLogService.getAuditLogs({ resourceType, adminEmail, limit, skip });
    res.status(200).json({
      success: true,
      message: 'Admin audit logs retrieved successfully',
      total: logs.length,
      data: logs,
    });
  } catch (error) {
    next(error);
  }
});

export default router;
