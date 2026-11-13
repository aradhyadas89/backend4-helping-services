import { Document, Schema, Model } from 'mongoose';
import { getPartnerDb } from '../config/database';

export interface IPartnerWalletDocument extends Document {
  partnerId: string;
  balance: number;
  totalEarned: number;
  pendingWithdrawals: number;
  totalWithdrawn: number;
  createdAt: Date;
  updatedAt: Date;
}

export const PartnerWalletSchema = new Schema<IPartnerWalletDocument>(
  {
    partnerId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    balance: {
      type: Number,
      default: 0,
    },
    totalEarned: {
      type: Number,
      default: 0,
    },
    pendingWithdrawals: {
      type: Number,
      default: 0,
    },
    totalWithdrawn: {
      type: Number,
      default: 0,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret: Record<string, any>) {
        ret.id = ret._id ? ret._id.toString() : ret.id;
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  }
);

export const getPartnerWalletModel = (): Model<IPartnerWalletDocument> => {
  const db = getPartnerDb();
  return (
    db.models.PartnerWallet ||
    db.model<IPartnerWalletDocument>('PartnerWallet', PartnerWalletSchema)
  );
};
