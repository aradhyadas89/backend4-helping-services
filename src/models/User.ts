import { Document, Schema, Model } from 'mongoose';
import { getCoreDb } from '../config/database';
import { UserRole } from '../types';

export interface IUserDocument extends Document {
  name: string;
  email: string;
  mobile?: string;
  phone?: string;
  dob?: Date;
  gender?: 'male' | 'female' | 'other';
  currentAddress?: string;
  permanentAddress?: string;
  address?: string;
  collegeName?: string;
  college?: string;
  role: UserRole;
  isVerified: boolean;
  is_active: boolean;
  isOnline?: boolean;
  wallet_balance?: number;
  lastLocation?: {
    type: 'Point';
    coordinates: [number, number]; // [longitude, latitude]
    updatedAt?: Date;
  };
  createdAt: Date;
  updatedAt: Date;
}

export const UserSchema = new Schema<IUserDocument>(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    mobile: {
      type: String,
      trim: true,
    },
    phone: {
      type: String,
      trim: true,
    },
    dob: {
      type: Date,
    },
    gender: {
      type: String,
      enum: ['male', 'female', 'other'],
    },
    currentAddress: {
      type: String,
      trim: true,
    },
    permanentAddress: {
      type: String,
      trim: true,
    },
    address: {
      type: String,
      trim: true,
    },
    collegeName: {
      type: String,
      trim: true,
    },
    college: {
      type: String,
      trim: true,
    },
    role: {
      type: String,
      enum: ['user', 'partner', 'admin'],
      default: 'user',
      index: true,
    },
    isVerified: {
      type: Boolean,
      default: false,
    },
    is_active: {
      type: Boolean,
      default: true,
      index: true,
    },
    isOnline: {
      type: Boolean,
      default: false,
    },
    wallet_balance: {
      type: Number,
      default: 0,
    },
    lastLocation: {
      type: {
        type: String,
        enum: ['Point'],
        default: 'Point',
      },
      coordinates: {
        type: [Number], // [lng, lat]
        default: [0, 0],
      },
      updatedAt: {
        type: Date,
        default: Date.now,
      },
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret: Record<string, any>) {
        ret.id = ret._id ? ret._id.toString() : ret.id;
        ret.phone = ret.phone || ret.mobile;
        ret.college = ret.college || ret.collegeName;
        ret.address = ret.address || ret.currentAddress;
        ret.is_online = ret.isOnline;
        ret.created_at = ret.createdAt;
        ret.updated_at = ret.updatedAt;
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  }
);

UserSchema.index({ 'lastLocation.coordinates': '2dsphere' }, { sparse: true });

export const getUserModel = (): Model<IUserDocument> => {
  const db = getCoreDb();
  return db.models.User || db.model<IUserDocument>('User', UserSchema);
};
