import { Router, Response, NextFunction } from 'express';
import { feedbackService } from '../services/feedbackService';
import { updateFeedbackSchema } from '../schemas';
import { authenticateAdmin } from '../middlewares/auth';
import { AuthenticatedRequest } from '../types';

const router = Router();

router.use(authenticateAdmin);

// Handler for listing all feedbacks
const handleListFeedbacks = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const category = req.query.category as string | undefined;
    const role = req.query.role as string | undefined;
    const status = req.query.status as string | undefined;
    const min_rating = req.query.min_rating ? parseInt(req.query.min_rating as string, 10) : undefined;
    const max_rating = req.query.max_rating ? parseInt(req.query.max_rating as string, 10) : undefined;
    const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : undefined;
    const skip = req.query.skip ? parseInt(req.query.skip as string, 10) : undefined;

    const feedbacks = await feedbackService.getFeedbacks({
      category,
      role,
      status,
      min_rating,
      max_rating,
      limit,
      skip,
    });

    res.status(200).json({
      success: true,
      message: 'App feedback entries retrieved',
      total: feedbacks.length,
      data: feedbacks,
    });
  } catch (error) {
    next(error);
  }
};

// GET /api/v1/feedback/admin & /api/v1/feedback/admin/all
router.get('/', handleListFeedbacks);
router.get('/all', handleListFeedbacks);

// GET /api/v1/feedback/admin/summary
router.get('/summary', async (_req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const summary = await feedbackService.getFeedbackSummary();
    res.status(200).json({
      success: true,
      message: 'Feedback analytics summary generated',
      data: summary,
    });
  } catch (error) {
    next(error);
  }
});

// PATCH /api/v1/feedback/admin/:feedback_id
router.patch(
  '/:feedback_id',
  async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const validated = updateFeedbackSchema.parse(req.body);
      const feedback = await feedbackService.updateFeedback(req.params.feedback_id, validated);
      res.status(200).json({
        success: true,
        message: 'Feedback updated successfully',
        data: feedback,
      });
    } catch (error) {
      next(error);
    }
  }
);

// DELETE /api/v1/feedback/admin/:feedback_id
router.delete(
  '/:feedback_id',
  async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      await feedbackService.deleteFeedback(req.params.feedback_id);
      res.status(200).json({
        success: true,
        message: 'Feedback entry deleted',
        data: null,
      });
    } catch (error) {
      next(error);
    }
  }
);

export default router;
