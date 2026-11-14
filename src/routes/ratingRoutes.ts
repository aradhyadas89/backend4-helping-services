import { Router, Response, NextFunction } from 'express';
import { ratingService } from '../services/ratingService';
import { moderateRatingSchema } from '../schemas';
import { authenticateAdmin } from '../middlewares/auth';
import { AuthenticatedRequest } from '../types';

const router = Router();

router.use(authenticateAdmin);

// GET /api/v1/admin/ratings/stats (Rating and review breakdown statistics)
router.get('/stats', async (_req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const stats = await ratingService.getRatingStats();
    res.status(200).json({
      success: true,
      message: 'Rating statistics retrieved successfully',
      data: stats,
    });
  } catch (error) {
    next(error);
  }
});

// GET /api/v1/admin/ratings
router.get('/', async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : undefined;
    const skip = req.query.skip ? parseInt(req.query.skip as string, 10) : undefined;

    const ratings = await ratingService.getRatings({ limit, skip });
    res.status(200).json({
      success: true,
      message: 'Ratings and reviews retrieved',
      total: ratings.length,
      data: ratings,
    });
  } catch (error) {
    next(error);
  }
});

// PATCH /api/v1/admin/ratings/:id/moderate
router.patch(
  '/:id/moderate',
  async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const validated = moderateRatingSchema.parse(req.body);
      const rating = await ratingService.moderateRating(
        req.params.id,
        validated.is_hidden,
        validated.admin_notes
      );
      res.status(200).json({
        success: true,
        message: `Rating review ${validated.is_hidden ? 'hidden' : 'unhidden'} successfully`,
        data: rating,
      });
    } catch (error) {
      next(error);
    }
  }
);

export default router;
