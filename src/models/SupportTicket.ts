import { Document, Schema, Model } from 'mongoose';
import { getPartnerDb } from '../config/database';
import { ISupportTicket, TicketStatus } from '../types';

export interface ISupportTicketDocument extends Document, Omit<ISupportTicket, 'id' | '_id'> {
  createdAt: Date;
  updatedAt: Date;
}

export const SupportTicketSchema = new Schema<ISupportTicketDocument>(
  {
    ticket_id: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      index: true,
    },
    user_id: {
      type: String,
      index: true,
    },
    name: {
      type: String,
      default: '',
    },
    email: {
      type: String,
      default: '',
    },
    phone: {
      type: String,
      default: '',
    },
    subject: {
      type: String,
      required: true,
      trim: true,
    },
    details: {
      type: String,
      default: '',
    },
    description: {
      type: String,
      default: '',
    },
    status: {
      type: String,
      enum: ['pending', 'in_progress', 'solved', 'closed'],
      default: 'pending',
      index: true,
    },
    admin_notes: {
      type: String,
      default: null,
    },
    resolved_at: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret: Record<string, any>) {
        ret.id = ret._id ? ret._id.toString() : ret.id;
        ret.created_at = ret.createdAt;
        ret.updated_at = ret.updatedAt;
        ret.details = ret.details || ret.description;
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  }
);

export const getSupportTicketModel = (): Model<ISupportTicketDocument> => {
  const db = getPartnerDb();
  return (
    db.models.SupportTicket ||
    db.model<ISupportTicketDocument>('SupportTicket', SupportTicketSchema)
  );
};
