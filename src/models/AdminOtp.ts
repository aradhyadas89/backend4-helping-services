import { Document, Schema, Model } from 'mongoose';
import { getAdminGovernanceDb } from '../config/database';

export interface IAdminOtpDocument extends Document {
  email: string;
  otp: string;
  attempts: number;
  expiresAt: Date;
  isUsed: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export const AdminOtpSchema = new Schema<IAdminOtpDocument>(
  {
    email: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    otp: {
      type: String,
      required: true,
    },
    attempts: {
      type: Number,
      default: 0,
    },
    expiresAt: {
      type: Date,
      required: true,
      index: { expires: 0 }, // TTL index
    },
    isUsed: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
  }
);

export const getAdminOtpModel = (): Model<IAdminOtpDocument> => {
  const db = getAdminGovernanceDb();
  return db.models.AdminOtp || db.model<IAdminOtpDocument>('AdminOtp', AdminOtpSchema);
};
