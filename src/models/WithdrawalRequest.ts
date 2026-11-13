import { Document, Schema, Model } from 'mongoose';
import { getPartnerDb } from '../config/database';
import { IWithdrawalRequest, PayoutStatus } from '../types';

export interface IWithdrawalRequestDocument extends Document, Omit<IWithdrawalRequest, 'id' | '_id'> {
  createdAt: Date;
  updatedAt: Date;
}

export const WithdrawalRequestSchema = new Schema<IWithdrawalRequestDocument>(
  {
    request_id: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      index: true,
    },
    partner_id: {
      type: String,
      required: true,
      index: true,
    },
    partner_name: {
      type: String,
      default: '',
    },
    partner_phone: {
      type: String,
      default: '',
    },
    amount: {
      type: Number,
      required: true,
      min: 1,
    },
    payout_method: {
      type: String,
      default: 'upi',
    },
    upi_id: {
      type: String,
      default: null,
    },
    bank_account_number: {
      type: String,
      default: null,
    },
    ifsc_code: {
      type: String,
      default: null,
    },
    account_holder_name: {
      type: String,
      default: null,
    },
    status: {
      type: String,
      enum: ['pending', 'completed', 'approved', 'rejected'],
      default: 'pending',
      index: true,
    },
    admin_notes: {
      type: String,
      default: null,
    },
    transaction_reference: {
      type: String,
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
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  }
);

export const getWithdrawalRequestModel = (): Model<IWithdrawalRequestDocument> => {
  const db = getPartnerDb();
  return (
    db.models.WithdrawalRequest ||
    db.model<IWithdrawalRequestDocument>('WithdrawalRequest', WithdrawalRequestSchema)
  );
};
