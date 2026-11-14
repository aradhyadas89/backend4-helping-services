import { getRatingModel } from '../models/Rating';
import { NotFoundException } from '../middlewares/errorHandler';

export const ratingService = {
  async getRatings(params: { limit?: number; skip?: number }): Promise<any[]> {
    const RatingModel = getRatingModel();

    const limit = Math.min(params.limit || 50, 200);
    const skip = params.skip || 0;

    const ratings = await RatingModel.find()
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit);

    return ratings.map((r) => r.toJSON());
  },

  async getRatingStats(): Promise<any> {
    const RatingModel = getRatingModel();

    const [totalRatings, hiddenRatings, ratingAgg] = await Promise.all([
      RatingModel.countDocuments().catch(() => 0),
      RatingModel.countDocuments({ is_hidden: true }).catch(() => 0),
      RatingModel.aggregate([
        {
          $group: {
            _id: '$rating',
            count: { $sum: 1 },
          },
        },
      ]).catch(() => []),
    ]);

    const distribution: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    let totalScore = 0;
    (ratingAgg || []).forEach((r: any) => {
      const star = Math.round(Number(r._id));
      if (star >= 1 && star <= 5) {
        distribution[star] = (distribution[star] || 0) + r.count;
        totalScore += star * r.count;
      }
    });

    const averageRating = totalRatings > 0 ? Math.round((totalScore / totalRatings) * 10) / 10 : 5.0;

    return {
      total_ratings: totalRatings,
      average_rating: averageRating,
      hidden_ratings: hiddenRatings,
      star_distribution: distribution,
    };
  },

  async moderateRating(
    ratingId: string,
    isHidden: boolean,
    adminNotes?: string
  ): Promise<any> {
    const RatingModel = getRatingModel();
    const rating = await RatingModel.findById(ratingId);

    if (!rating) {
      throw new NotFoundException(`Rating record not found: ${ratingId}`);
    }

    rating.is_hidden = isHidden;
    if (adminNotes) rating.admin_notes = adminNotes;

    await rating.save();
    return rating.toJSON();
  },
};
