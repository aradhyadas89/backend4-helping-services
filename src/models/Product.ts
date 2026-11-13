import { Document, Schema, Model } from 'mongoose';
import { getCatalogDb } from '../config/database';
import { IProduct } from '../types';

export interface IProductDocument extends Document, Omit<IProduct, 'id' | '_id'> {
  createdAt: Date;
  updatedAt: Date;
}

export const ProductSchema = new Schema<IProductDocument>(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    category: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    description: {
      type: String,
      default: '',
    },
    price: {
      type: Number,
      required: true,
      min: 0,
    },
    discount_price: {
      type: Number,
      default: 0,
      min: 0,
    },
    unit: {
      type: String,
      default: 'piece',
    },
    stock_quantity: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    inventory_count: {
      type: Number,
      default: 0,
      min: 0,
    },
    is_available: {
      type: Boolean,
      default: true,
      index: true,
    },
    image_url: {
      type: String,
      default: '',
    },
    tags: {
      type: [String],
      default: [],
    },
    search_keywords: {
      type: [String],
      default: [],
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret: Record<string, any>) {
        ret.id = ret._id ? ret._id.toString() : ret.id;
        ret.inventory_count = ret.inventory_count ?? ret.stock_quantity;
        ret.created_at = ret.createdAt;
        ret.updated_at = ret.updatedAt;
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  }
);

ProductSchema.index({ name: 'text', description: 'text', search_keywords: 'text' });

export const getProductModel = (): Model<IProductDocument> => {
  const db = getCatalogDb();
  return db.models.Product || db.model<IProductDocument>('Product', ProductSchema);
};
