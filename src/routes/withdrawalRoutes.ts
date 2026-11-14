import { Router, Response, NextFunction } from 'express';
import { payoutService } from '../services/payoutService';
import { processPayoutSchema } from '../schemas';
import { authenticateAdmin } from '../middlewares/auth';
import { AuthenticatedRequest } from '../types';

const router = Router();

router.use(authenticateAdmin);

// GET /api/v1/admin/withdrawals/stats (Financial liability and disbursement statistics)
router.get('/stats', async (_req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const stats = await payoutService.getWithdrawalStats();
    res.status(200).json({
      success: true,
      message: 'Withdrawal statistics retrieved successfully',
      data: stats,
    });
  } catch (error) {
    next(error);
  }
});

// GET /api/v1/admin/withdrawals/export/csv (Financial ledger export for tax/banking reconciliation)
router.get('/export/csv', async (_req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const csvData = await payoutService.exportWithdrawalsCsv();
    const dateStr = new Date().toISOString().split('T')[0];
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="withdrawals-ledger-${dateStr}.csv"`);
    res.status(200).send(csvData);
  } catch (error) {
    next(error);
  }
});

// GET /api/v1/admin/withdrawals & /api/v1/wallet/admin/withdrawals
router.get('/', async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const status = req.query.status as string | undefined;
    const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : undefined;
    const skip = req.query.skip ? parseInt(req.query.skip as string, 10) : undefined;

    const withdrawals = await payoutService.getWithdrawals({ status, limit, skip });
    res.status(200).json({
      success: true,
      message: 'Withdrawal requests retrieved',
      total: withdrawals.length,
      data: withdrawals,
    });
  } catch (error) {
    next(error);
  }
});

// POST /api/v1/admin/withdrawals/:request_id/process
router.post(
  '/:request_id/process',
  async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const validated = processPayoutSchema.parse(req.body);
      const withdrawal = await payoutService.processPayout(
        req.params.request_id,
        validated.status,
        validated.transaction_reference,
        validated.admin_notes,
        req.admin?.email
      );
      res.status(200).json({
        success: true,
        message: `Withdrawal request processed as ${validated.status}`,
        data: withdrawal,
      });
    } catch (error) {
      next(error);
    }
  }
);

// PATCH /api/v1/admin/withdrawals/:request_id/approve
router.patch(
  '/:request_id/approve',
  async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const withdrawal = await payoutService.processPayout(
        req.params.request_id,
        'approved',
        req.body.transaction_reference || req.body.admin_reference || 'MANUAL_UPI_TRANSFER',
        req.body.admin_notes || 'Approved by Operations Admin',
        req.admin?.email
      );
      res.status(200).json({
        success: true,
        message: 'Withdrawal request approved successfully',
        data: withdrawal,
      });
    } catch (error) {
      next(error);
    }
  }
);

// PATCH /api/v1/admin/withdrawals/:request_id/reject
router.patch(
  '/:request_id/reject',
  async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const withdrawal = await payoutService.processPayout(
        req.params.request_id,
        'rejected',
        undefined,
        req.body.admin_notes || req.body.reason || 'Rejected by Admin',
        req.admin?.email
      );
      res.status(200).json({
        success: true,
        message: 'Withdrawal request rejected and funds refunded to partner wallet',
        data: withdrawal,
      });
    } catch (error) {
      next(error);
    }
  }
);

export default router;
