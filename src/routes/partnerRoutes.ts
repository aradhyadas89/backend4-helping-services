import { Router, Response, NextFunction } from 'express';
import { partnerVerificationService } from '../services/partnerVerificationService';
import { pingService } from '../services/pingService';
import { verifyPartnerSchema, togglePartnerBlockSchema, liveTelemetryPingSchema } from '../schemas';
import { authenticateAdminOrSecret } from '../middlewares/auth';
import { AuthenticatedRequest } from '../types';

const router = Router();

router.use(authenticateAdminOrSecret);

// GET /api/v1/admin/partners/stats (Fleet analytics and verification status distribution)
router.get('/stats', async (_req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const stats = await partnerVerificationService.getPartnerStats();
    res.status(200).json({
      success: true,
      message: 'Partner fleet statistics retrieved successfully',
      data: stats,
    });
  } catch (error) {
    next(error);
  }
});

// GET /api/v1/admin/partners/export/csv (Roster & compliance audit export)
router.get('/export/csv', async (_req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const csvData = await partnerVerificationService.exportPartnersCsv();
    const dateStr = new Date().toISOString().split('T')[0];
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="partner-roster-${dateStr}.csv"`);
    res.status(200).send(csvData);
  } catch (error) {
    next(error);
  }
});

// GET /api/v1/admin/partners
router.get('/', async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const status = req.query.status as string | undefined;
    const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : undefined;
    const skip = req.query.skip ? parseInt(req.query.skip as string, 10) : undefined;

    const partners = await partnerVerificationService.getPartners({ status, limit, skip });
    res.status(200).json({
      success: true,
      message: 'Partners list retrieved successfully',
      total: partners.length,
      data: partners,
    });
  } catch (error) {
    next(error);
  }
});

// GET /api/v1/admin/partners/pending
router.get('/pending', async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : undefined;
    const skip = req.query.skip ? parseInt(req.query.skip as string, 10) : undefined;

    const partners = await partnerVerificationService.getPartners({ status: 'pending', limit, skip });
    res.status(200).json({
      success: true,
      message: 'Pending partner applications retrieved',
      total: partners.length,
      data: partners,
    });
  } catch (error) {
    next(error);
  }
});

// GET /api/v1/admin/partners/:partnerId
router.get('/:partnerId', async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const partner = await partnerVerificationService.getPartnerById(req.params.partnerId);
    res.status(200).json({
      success: true,
      message: 'Partner details retrieved',
      data: partner,
    });
  } catch (error) {
    next(error);
  }
});

// POST & PATCH /api/v1/admin/partners/:user_id/verify
const handlePartnerVerify = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const validated = verifyPartnerSchema.parse(req.body);
    const partner = await partnerVerificationService.verifyPartner(
      req.params.user_id,
      validated.status,
      validated.rejection_reason,
      req.admin?.email
    );
    res.status(200).json({
      success: true,
      message: `Partner application ${validated.status} successfully`,
      data: partner,
    });
  } catch (error) {
    next(error);
  }
};

router.post('/:user_id/verify', handlePartnerVerify);
router.patch('/:user_id/verify', handlePartnerVerify);

// POST & PATCH /api/v1/admin/partners/:partnerId/approve
const handlePartnerApprove = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const partner = await partnerVerificationService.verifyPartner(
      req.params.partnerId,
      'approved',
      undefined,
      req.admin?.email
    );
    res.status(200).json({
      success: true,
      message: 'Partner application approved successfully',
      data: partner,
    });
  } catch (error) {
    next(error);
  }
};

router.post('/:partnerId/approve', handlePartnerApprove);
router.patch('/:partnerId/approve', handlePartnerApprove);

// POST & PATCH /api/v1/admin/partners/:partnerId/reject
const handlePartnerReject = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const reason = req.body.rejection_reason || req.body.reason;
    const partner = await partnerVerificationService.verifyPartner(
      req.params.partnerId,
      'rejected',
      reason,
      req.admin?.email
    );
    res.status(200).json({
      success: true,
      message: 'Partner application rejected',
      data: partner,
    });
  } catch (error) {
    next(error);
  }
};

router.post('/:partnerId/reject', handlePartnerReject);
router.patch('/:partnerId/reject', handlePartnerReject);

// PATCH /api/v1/admin/partners/:partnerId
router.patch(
  '/:partnerId',
  async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const partner = await partnerVerificationService.updatePartnerDetails(
        req.params.partnerId,
        req.body
      );
      res.status(200).json({
        success: true,
        message: 'Partner details updated successfully',
        data: partner,
      });
    } catch (error) {
      next(error);
    }
  }
);

// PATCH /api/v1/admin/partners/:partnerId/block (Emergency freeze/unfreeze partner)
router.patch(
  '/:partnerId/block',
  async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const validated = togglePartnerBlockSchema.parse(req.body);
      const partner = await partnerVerificationService.togglePartnerBlock(
        req.params.partnerId,
        validated.is_blocked,
        validated.reason,
        req.admin?.email
      );
      res.status(200).json({
        success: true,
        message: `Partner successfully ${validated.is_blocked ? 'blocked and taken offline' : 'unblocked'}`,
        data: partner,
      });
    } catch (error) {
      next(error);
    }
  }
);

// POST /api/v1/admin/partners/:partnerId/ping (Live mobile partner telemetry heartbeat)
router.post(
  '/:partnerId/ping',
  async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const validated = liveTelemetryPingSchema.parse({
        ...req.body,
        entityId: req.params.partnerId,
        role: 'partner',
      });
      const result = await pingService.recordLiveLocationPing(validated);
      res.status(200).json({
        success: true,
        message: 'Partner live telemetry ping acknowledged',
        data: result,
      });
    } catch (error) {
      next(error);
    }
  }
);

export default router;
