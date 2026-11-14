import { Document, Schema, Model } from 'mongoose';
import { getPartnerDb } from '../config/database';
import { PartnerVerificationStatus, IPartnerProfile } from '../types';

export interface IPartnerDocument extends Document {
  partnerId?: string | null;
  userId?: string;
  name: string;
  email: string;
  phone: string;
  gender?: 'male' | 'female' | 'other';
  currentAddress?: string;
  permanentAddress?: string;
  collegeName?: string;
  dob?: Date;

  // Documents & Identifiers
  aadharNumber?: string;
  panCardNumber?: string;
  aadharCardPhotoUrl?: string;
  panCardPhotoUrl?: string;
  liveCapturePhotoUrl?: string;
  drivingLicenseNumber?: string;
  drivingLicenseUrl?: string;
  deliveryMode?: string;
  vehicleType?: string;
  vehicleNumber?: string;

  // Status & Approvals
  approvalStatus: PartnerVerificationStatus;
  kycStatus: string;
  rejectionReason?: string | null;
  approvedAt?: Date;
  rejectedAt?: Date;
  applicationFeePaid?: boolean;
  applicationFeeAmount?: number;

  // Operations State
  isOnline: boolean;
  isBlocked: boolean;
  isDeleted: boolean;
  walletBalance: number;
  totalDeliveries: number;
  rating: number;
  passwordHash?: string;

  currentLocation?: {
    type: 'Point';
    coordinates: [number, number]; // [lng, lat]
    lastUpdated?: Date;
  };

  deviceInfo?: {
    batteryPercentage?: number;
    isCharging?: boolean;
    appVersion?: string;
    lastAppOpen?: Date;
  };

  createdAt: Date;
  updatedAt: Date;
}

export const PartnerSchema = new Schema<IPartnerDocument>(
  {
    partnerId: {
      type: String,
      unique: true,
      sparse: true,
      trim: true,
      index: true,
    },
    userId: {
      type: String,
      sparse: true,
      index: true,
    },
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
    phone: {
      type: String,
      required: true,
      trim: true,
      index: true,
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
    collegeName: {
      type: String,
      trim: true,
    },
    dob: {
      type: Date,
    },
    aadharNumber: {
      type: String,
      trim: true,
    },
    panCardNumber: {
      type: String,
      trim: true,
    },
    aadharCardPhotoUrl: {
      type: String,
      trim: true,
    },
    panCardPhotoUrl: {
      type: String,
      trim: true,
    },
    liveCapturePhotoUrl: {
      type: String,
      trim: true,
    },
    drivingLicenseNumber: {
      type: String,
      trim: true,
    },
    drivingLicenseUrl: {
      type: String,
      trim: true,
    },
    deliveryMode: {
      type: String,
      default: 'bike',
    },
    vehicleType: {
      type: String,
      default: 'bike',
    },
    vehicleNumber: {
      type: String,
      trim: true,
    },
    approvalStatus: {
      type: String,
      enum: ['pending', 'approved', 'rejected'],
      default: 'pending',
      index: true,
    },
    kycStatus: {
      type: String,
      default: 'submitted',
      index: true,
    },
    rejectionReason: {
      type: String,
      default: null,
    },
    approvedAt: {
      type: Date,
    },
    rejectedAt: {
      type: Date,
    },
    applicationFeePaid: {
      type: Boolean,
      default: true,
    },
    applicationFeeAmount: {
      type: Number,
      default: 0,
    },
    isOnline: {
      type: Boolean,
      default: false,
      index: true,
    },
    isBlocked: {
      type: Boolean,
      default: false,
      index: true,
    },
    isDeleted: {
      type: Boolean,
      default: false,
      index: true,
    },
    walletBalance: {
      type: Number,
      default: 0,
    },
    totalDeliveries: {
      type: Number,
      default: 0,
    },
    rating: {
      type: Number,
      default: 5.0,
    },
    passwordHash: {
      type: String,
    },
    currentLocation: {
      type: {
        type: String,
        enum: ['Point'],
        default: 'Point',
      },
      coordinates: {
        type: [Number], // [lng, lat]
        default: [0, 0],
      },
      lastUpdated: {
        type: Date,
        default: Date.now,
      },
    },
    deviceInfo: {
      batteryPercentage: { type: Number, default: 100 },
      isCharging: { type: Boolean, default: false },
      appVersion: { type: String, default: '1.0.0' },
      lastAppOpen: { type: Date, default: Date.now },
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret: Record<string, any>) {
        const partnerProfile: IPartnerProfile = {
          partner_id: ret.partnerId || null,
          delivery_mode: ret.deliveryMode || 'bike',
          vehicle_type: ret.vehicleType || 'bike',
          vehicle_number: ret.vehicleNumber || '',
          driving_license_number: ret.drivingLicenseNumber || '',
          driving_license_url: ret.drivingLicenseUrl || '',
          college: ret.collegeName || '',
          current_address: ret.currentAddress || '',
          permanent_address: ret.permanentAddress || '',
          dob: ret.dob ? ret.dob.toISOString() : undefined,
          phone: ret.phone,
          aadhaar_number: ret.aadharNumber || '',
          pan_number: ret.panCardNumber || '',
          aadhaar_url: ret.aadharCardPhotoUrl || '',
          pan_url: ret.panCardPhotoUrl || '',
          selfie_url: ret.liveCapturePhotoUrl || '',
          verification_status: ret.approvalStatus,
          rejection_reason: ret.rejectionReason || null,
          application_fee_paid: ret.applicationFeePaid ?? true,
          application_fee_amount: ret.applicationFeeAmount || 0,
          is_online: ret.isOnline,
          is_blocked: ret.isBlocked ?? false,
          wallet_balance: ret.walletBalance || 0,
          total_deliveries: ret.totalDeliveries || 0,
          rating: ret.rating || 5.0,
        };

        ret.id = ret._id ? ret._id.toString() : ret.id;
        ret.user_id = ret.userId || ret.id;
        ret.full_name = ret.name;
        ret.role = 'partner';
        ret.is_online = ret.isOnline;
        ret.is_blocked = ret.isBlocked ?? false;
        ret.verification_status = ret.approvalStatus;
        ret.rejection_reason = ret.rejectionReason;
        ret.partner_profile = partnerProfile;
        ret.created_at = ret.createdAt;
        ret.updated_at = ret.updatedAt;

        delete ret._id;
        delete ret.__v;
        delete ret.passwordHash;
        return ret;
      },
    },
  }
);

PartnerSchema.index({ 'currentLocation.coordinates': '2dsphere' }, { sparse: true });

export const getPartnerModel = (): Model<IPartnerDocument> => {
  const db = getPartnerDb();
  return db.models.Partner || db.model<IPartnerDocument>('Partner', PartnerSchema);
};
