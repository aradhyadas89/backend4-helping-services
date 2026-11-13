import { getFeedbackModel } from '../models/Feedback';
import { NotFoundException } from '../middlewares/errorHandler';
import { FeedbackStatus } from '../types';

export const feedbackService = {
  async getFeedbacks(params: {
    category?: string;
    role?: string;
    status?: string;
    min_rating?: number;
    max_rating?: number;
    limit?: number;
    skip?: number;
  }): Promise<any[]> {
    const FeedbackModel = getFeedbackModel();
    const query: any = {};

    if (params.category && params.category !== 'all') {
      query.category = params.category;
    }
    if (params.role && params.role !== 'all') {
      query.role = params.role;
    }
    if (params.status && params.status !== 'all') {
      query.status = params.status;
    }
    if (params.min_rating !== undefined || params.max_rating !== undefined) {
      query.rating = {};
      if (params.min_rating !== undefined) query.rating.$gte = params.min_rating;
      if (params.max_rating !== undefined) query.rating.$lte = params.max_rating;
    }

    const limit = Math.min(params.limit || 50, 200);
    const skip = params.skip || 0;

    const feedbacks = await FeedbackModel.find(query)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit);

    return feedbacks.map((f) => f.toJSON());
  },

  async getFeedbackSummary(): Promise<any> {
    const FeedbackModel = getFeedbackModel();

    const feedbacks = await FeedbackModel.find().lean();
    const total = feedbacks.length;

    let ratingSum = 0;
    const statusBreakdown: Record<string, number> = {};
    const categoryBreakdown: Record<string, number> = {};
    const roleBreakdown: Record<string, number> = {};

    feedbacks.forEach((f: any) => {
      ratingSum += f.rating || 0;

      const status = f.status || 'new';
      statusBreakdown[status] = (statusBreakdown[status] || 0) + 1;

      const cat = f.category || 'general';
      categoryBreakdown[cat] = (categoryBreakdown[cat] || 0) + 1;

      const role = f.role || 'user';
      roleBreakdown[role] = (roleBreakdown[role] || 0) + 1;
    });

    const averageRating = total > 0 ? parseFloat((ratingSum / total).toFixed(2)) : 5.0;

    return {
      total,
      average_rating: averageRating,
      status_breakdown: statusBreakdown,
      category_breakdown: categoryBreakdown,
      role_breakdown: roleBreakdown,
    };
  },

  async updateFeedback(
    feedbackId: string,
    payload: { status?: FeedbackStatus; admin_notes?: string; admin_response?: string }
  ): Promise<any> {
    const FeedbackModel = getFeedbackModel();
    const feedback = await FeedbackModel.findById(feedbackId);

    if (!feedback) {
      throw new NotFoundException(`Feedback entry not found: ${feedbackId}`);
    }

    if (payload.status) feedback.status = payload.status;
    if (payload.admin_notes !== undefined) feedback.admin_notes = payload.admin_notes;
    if (payload.admin_response !== undefined) feedback.admin_response = payload.admin_response;

    await feedback.save();
    return feedback.toJSON();
  },

  async deleteFeedback(feedbackId: string): Promise<void> {
    const FeedbackModel = getFeedbackModel();
    const result = await FeedbackModel.findByIdAndDelete(feedbackId);

    if (!result) {
      throw new NotFoundException(`Feedback entry not found: ${feedbackId}`);
    }
  },
};
