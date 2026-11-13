import { Document, Schema, Model } from 'mongoose';
import { getPartnerDb } from '../config/database';
import { IAppControl, IAppControlState } from '../types';

export interface IAppControlDocument extends Document, Omit<IAppControl, '_id'> {
  createdAt: Date;
  updatedAt: Date;
}

const AppStateSchema = new Schema<IAppControlState>(
  {
    is_stopped: { type: Boolean, default: false },
    title: { type: String, default: 'Under Maintenance' },
    message: {
      type: String,
      default: 'Services are temporarily paused for routine maintenance. We will be back shortly!',
    },
    stopped_at: { type: Date, default: null },
    stopped_by: { type: String, default: null },
  },
  { _id: false }
);

export const AppControlSchema = new Schema<IAppControlDocument>(
  {
    user_app: {
      type: AppStateSchema,
      default: () => ({
        is_stopped: false,
        title: 'App Temporarily Unavailable',
        message: 'We are currently performing routine upgrades. Please check back shortly!',
        stopped_at: null,
        stopped_by: null,
      }),
    },
    partner_app: {
      type: AppStateSchema,
      default: () => ({
        is_stopped: false,
        title: 'Partner Operations Paused',
        message: 'Partner delivery operations are paused temporarily by administrative control.',
        stopped_at: null,
        stopped_by: null,
      }),
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret: Record<string, any>) {
        ret.updated_at = ret.updatedAt;
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  }
);

export const getAppControlModel = (): Model<IAppControlDocument> => {
  const db = getPartnerDb();
  return db.models.AppControl || db.model<IAppControlDocument>('AppControl', AppControlSchema);
};
