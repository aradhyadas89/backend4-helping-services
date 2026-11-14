import { Document, Schema, Model } from 'mongoose';
import { getAdminGovernanceDb } from '../config/database';

export interface IAdminAuditLogDocument extends Document {
  adminEmail: string;
  action: string;
  resourceType: 'partner' | 'user' | 'order' | 'product' | 'withdrawal' | 'support' | 'rating' | 'feedback' | 'app_control' | 'system';
  resourceId?: string;
  details?: Record<string, any>;
  ipAddress?: string;
  userAgent?: string;
  createdAt: Date;
}

export const AdminAuditLogSchema = new Schema<IAdminAuditLogDocument>(
  {
    adminEmail: {
      type: String,
      required: true,
      index: true,
    },
    action: {
      type: String,
      required: true,
      index: true,
    },
    resourceType: {
      type: String,
      required: true,
      index: true,
    },
    resourceId: {
      type: String,
      default: null,
      index: true,
    },
    details: {
      type: Schema.Types.Mixed,
      default: {},
    },
    ipAddress: {
      type: String,
      default: null,
    },
    userAgent: {
      type: String,
      default: null,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    toJSON: {
      transform(_doc, ret: Record<string, any>) {
        ret.id = ret._id ? ret._id.toString() : ret.id;
        ret.created_at = ret.createdAt;
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  }
);

AdminAuditLogSchema.index({ createdAt: -1 });

export const getAdminAuditLogModel = (): Model<IAdminAuditLogDocument> => {
  const db = getAdminGovernanceDb();
  return (
    db.models.AdminAuditLog ||
    db.model<IAdminAuditLogDocument>('AdminAuditLog', AdminAuditLogSchema)
  );
};
