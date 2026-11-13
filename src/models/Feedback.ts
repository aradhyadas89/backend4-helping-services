import { Document, Schema, Model } from 'mongoose';
import { getPartnerDb } from '../config/database';
import { IFeedback, FeedbackStatus, FeedbackCategory } from '../types';

export interface IFeedbackDocument extends Document, Omit<IFeedback, 'id' | '_id'> {
  createdAt: Date;
  updatedAt: Date;
}

export const FeedbackSchema = new Schema<IFeedbackDocument>(
  {
    user_id: {
      type: String,
      required: true,
      index: true,
    },
    user_name: {
      type: String,
      default: '',
    },
    user_email: {
      type: String,
      default: '',
    },
    user_phone: {
      type: String,
      default: '',
    },
    role: {
      type: String,
      default: 'user',
      index: true,
    },
    category: {
      type: String,
      enum: [
        'ui_ux',
        'delivery_speed',
        'feature_request',
        'pricing',
        'customer_support',
        'order_tracking',
        'app_bugs',
        'general',
      ],
      default: 'general',
      index: true,
    },
    rating: {
      type: Number,
      required: true,
      min: 1,
      max: 5,
    },
    title: {
      type: String,
      default: '',
    },
    feedback: {
      type: String,
      default: '',
    },
    comment: {
      type: String,
      default: '',
    },
    status: {
      type: String,
      enum: ['new', 'under_review', 'planned', 'in_progress', 'resolved', 'dismissed'],
      default: 'new',
      index: true,
    },
    admin_notes: {
      type: String,
      default: null,
    },
    admin_response: {
      type: String,
      default: null,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret: Record<string, any>) {
        ret.id = ret._id ? ret._id.toString() : ret.id;
        ret.feedback = ret.feedback || ret.comment;
        ret.created_at = ret.createdAt;
        ret.updated_at = ret.updatedAt;
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  }
);

export const getFeedbackModel = (): Model<IFeedbackDocument> => {
  const db = getPartnerDb();
  return db.models.Feedback || db.model<IFeedbackDocument>('Feedback', FeedbackSchema);
};
