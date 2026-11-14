import { Router, Response, NextFunction } from 'express';
import { supportService } from '../services/supportService';
import { solveTicketSchema } from '../schemas';
import { authenticateAdmin } from '../middlewares/auth';
import { AuthenticatedRequest } from '../types';

const router = Router();

router.use(authenticateAdmin);

// GET /api/v1/admin/support-tickets/stats (Ticket volume and resolution breakdown)
router.get('/stats', async (_req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const stats = await supportService.getTicketStats();
    res.status(200).json({
      success: true,
      message: 'Support ticket statistics retrieved successfully',
      data: stats,
    });
  } catch (error) {
    next(error);
  }
});

// GET /api/v1/admin/support-tickets & /api/v1/support/admin/tickets
router.get('/', async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const status = (req.query.status as string) || (req.query.status_filter as string) || undefined;
    const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : undefined;
    const skip = req.query.skip ? parseInt(req.query.skip as string, 10) : undefined;

    const tickets = await supportService.getTickets({ status, limit, skip });
    res.status(200).json({
      success: true,
      message: 'Support tickets retrieved',
      total: tickets.length,
      data: tickets,
    });
  } catch (error) {
    next(error);
  }
});

// GET /api/v1/admin/support-tickets/:ticket_id (Retrieve specific ticket details)
router.get('/:ticket_id', async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const ticket = await supportService.getTicketById(req.params.ticket_id);
    res.status(200).json({
      success: true,
      message: 'Support ticket details retrieved',
      data: ticket,
    });
  } catch (error) {
    next(error);
  }
});

// PATCH /api/v1/admin/support-tickets/:ticket_id/status
router.patch(
  '/:ticket_id/status',
  async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const validated = solveTicketSchema.parse(req.body);
      const ticket = await supportService.updateTicketStatus(
        req.params.ticket_id,
        validated.status,
        validated.admin_notes,
        req.admin?.email
      );
      res.status(200).json({
        success: true,
        message: `Support ticket status updated to ${validated.status}`,
        data: ticket,
      });
    } catch (error) {
      next(error);
    }
  }
);

// PATCH /api/v1/admin/support-tickets/:ticket_id/solve & /api/v1/support/admin/tickets/:ticket_id/solve
router.patch(
  '/:ticket_id/solve',
  async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const adminNotes = req.body.admin_notes || 'Solved by Operations Support Administrator';
      const ticket = await supportService.updateTicketStatus(
        req.params.ticket_id,
        'solved',
        adminNotes,
        req.admin?.email
      );
      res.status(200).json({
        success: true,
        message: 'Support ticket resolved and marked SOLVED',
        data: ticket,
      });
    } catch (error) {
      next(error);
    }
  }
);

export default router;
