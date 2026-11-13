import { Router, Response, NextFunction } from 'express';
import { supportService } from '../services/supportService';
import { solveTicketSchema } from '../schemas';
import { authenticateAdmin } from '../middlewares/auth';
import { AuthenticatedRequest } from '../types';

const router = Router();

router.use(authenticateAdmin);

// GET /api/v1/admin/support-tickets
router.get('/', async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const status = req.query.status as string | undefined;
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

// PATCH /api/v1/admin/support-tickets/:ticket_id/status
router.patch(
  '/:ticket_id/status',
  async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const validated = solveTicketSchema.parse(req.body);
      const ticket = await supportService.updateTicketStatus(
        req.params.ticket_id,
        validated.status,
        validated.admin_notes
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

export default router;
