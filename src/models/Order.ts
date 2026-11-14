import { Document, Schema, Model } from 'mongoose';
import { getPartnerDb } from '../config/database';
import { IOrder, IOrderItem } from '../types';

export { IOrder, IOrderItem };

export interface IOrderDocument extends Document, Omit<IOrder, 'id' | '_id'> {
  createdAt: Date;
  updatedAt: Date;
}

const OrderItemSchema = new Schema<IOrderItem>(
  {
    product_id: { type: String },
    name: { type: String, required: true },
    quantity: { type: Number, required: true, min: 1, default: 1 },
    unit_price: { type: Number, default: 0 },
    total_price: { type: Number, default: 0 },
    image_url: { type: String, default: '' },
  },
  { _id: false }
);

export const OrderSchema = new Schema<IOrderDocument>(
  {
    order_id: {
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
    customer_id: {
      type: String,
      index: true,
    },
    customer_name: {
      type: String,
      default: '',
    },
    customer_phone: {
      type: String,
      default: '',
    },
    customer_email: {
      type: String,
      default: '',
    },
    partner_id: {
      type: String,
      default: null,
      index: true,
    },
    partner_name: {
      type: String,
      default: null,
    },
    partner_phone: {
      type: String,
      default: null,
    },
    order_type: {
      type: String,
      default: 'product_order',
      index: true,
    },
    status: {
      type: String,
      enum: [
        'pending',
        'ringing',
        'accepted',
        'assigned',
        'document_picked_up',
        'out_for_delivery',
        'delivered',
        'cancelled',
      ],
      default: 'pending',
      index: true,
    },
    items: {
      type: [OrderItemSchema],
      default: [],
    },
    subtotal: {
      type: Number,
      default: 0,
    },
    delivery_fee: {
      type: Number,
      default: 0,
    },
    total_amount: {
      type: Number,
      required: true,
      min: 0,
    },
    payment_method: {
      type: String,
      default: 'upi',
    },
    payment_status: {
      type: String,
      enum: ['pending', 'completed', 'failed'],
      default: 'pending',
    },
    delivery_address: {
      type: String,
      default: '',
    },
    special_instructions: {
      type: String,
      default: '',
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

export const getOrderModel = (): Model<IOrderDocument> => {
  const db = getPartnerDb();
  return db.models.Order || db.model<IOrderDocument>('Order', OrderSchema);
};
