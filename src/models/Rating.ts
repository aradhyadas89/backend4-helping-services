import { Document, Schema, Model } from 'mongoose';
import { getPartnerDb } from '../config/database';
import { IRatingReview } from '../types';

export interface IRatingDocument extends Document, Omit<IRatingReview, 'id' | '_id'> {
  createdAt: Date;
  updatedAt: Date;
}

export const RatingSchema = new Schema<IRatingDocument>(
  {
    user_id: {
      type: String,
      index: true,
    },
    user_name: {
      type: String,
      default: '',
    },
    customer_name: {
      type: String,
      default: '',
    },
    partner_id: {
      type: String,
      index: true,
    },
    partner_name: {
      type: String,
      default: '',
    },
    order_id: {
      type: String,
      index: true,
    },
    rating: {
      type: Number,
      required: true,
      min: 1,
      max: 5,
    },
    review: {
      type: String,
      default: '',
    },
    comment: {
      type: String,
      default: '',
    },
    is_hidden: {
      type: Boolean,
      default: false,
      index: true,
    },
    admin_notes: {
      type: String,
      default: null,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret: Record<string, any>) {
        ret.id = ret._id ? ret._id.toString() : ret.id;
        ret.user_name = ret.user_name || ret.customer_name;
        ret.review = ret.review || ret.comment;
        ret.created_at = ret.createdAt;
        ret.updated_at = ret.updatedAt;
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  }
);

export const getRatingModel = (): Model<IRatingDocument> => {
  const db = getPartnerDb();
  return db.models.Rating || db.model<IRatingDocument>('Rating', RatingSchema);
};
