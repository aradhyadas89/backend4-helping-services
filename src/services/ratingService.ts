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
