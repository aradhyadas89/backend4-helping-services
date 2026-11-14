import { getProductModel } from '../models/Product';
import { getCategoryModel } from '../models/Category';
import { NotFoundException, BadRequestException } from '../middlewares/errorHandler';
import { storageService } from '../config/s3Storage';

export const catalogService = {
  async getProducts(params: {
    category?: string;
    search?: string;
    available_only?: boolean;
    limit?: number;
    skip?: number;
  }): Promise<any[]> {
    const ProductModel = getProductModel();
    const query: any = {};

    if (params.category && params.category !== 'all') {
      query.category = params.category;
    }

    if (params.available_only !== undefined) {
      query.is_available = params.available_only;
    }

    if (params.search) {
      query.$or = [
        { name: { $regex: params.search, $options: 'i' } },
        { description: { $regex: params.search, $options: 'i' } },
        { tags: { $in: [new RegExp(params.search, 'i')] } },
      ];
    }

    const limit = Math.min(params.limit || 50, 200);
    const skip = params.skip || 0;

    const products = await ProductModel.find(query)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit);

    return products.map((p) => p.toJSON());
  },

  async getProductById(productId: string): Promise<any> {
    const ProductModel = getProductModel();
    const product = await ProductModel.findById(productId);

    if (!product) {
      throw new NotFoundException(`Product not found with ID: ${productId}`);
    }

    return product.toJSON();
  },

  async createProduct(payload: any): Promise<any> {
    const ProductModel = getProductModel();

    const product = await ProductModel.create({
      name: payload.name,
      category: payload.category,
      description: payload.description || '',
      price: payload.price,
      discount_price: payload.discount_price || 0,
      unit: payload.unit || 'piece',
      stock_quantity: payload.stock_quantity ?? 100,
      inventory_count: payload.inventory_count ?? payload.stock_quantity ?? 100,
      is_available: payload.is_available ?? true,
      image_url: payload.image_url || '',
      tags: payload.tags || [],
      search_keywords: payload.search_keywords || [],
    });

    return product.toJSON();
  },

  async updateProduct(productId: string, payload: any): Promise<any> {
    const ProductModel = getProductModel();
    const product = await ProductModel.findById(productId);

    if (!product) {
      throw new NotFoundException(`Product not found with ID: ${productId}`);
    }

    if (payload.name !== undefined) product.name = payload.name;
    if (payload.category !== undefined) product.category = payload.category;
    if (payload.description !== undefined) product.description = payload.description;
    if (payload.price !== undefined) product.price = payload.price;
    if (payload.discount_price !== undefined) product.discount_price = payload.discount_price;
    if (payload.unit !== undefined) product.unit = payload.unit;
    if (payload.stock_quantity !== undefined) {
      product.stock_quantity = payload.stock_quantity;
      product.inventory_count = payload.stock_quantity;
    }
    if (payload.inventory_count !== undefined) product.inventory_count = payload.inventory_count;
    if (payload.is_available !== undefined) product.is_available = payload.is_available;
    if (payload.image_url !== undefined) product.image_url = payload.image_url;
    if (payload.tags !== undefined) product.tags = payload.tags;
    if (payload.search_keywords !== undefined) product.search_keywords = payload.search_keywords;

    await product.save();
    return product.toJSON();
  },

  async uploadProductImage(
    productId: string,
    fileBuffer: Buffer,
    fileName: string,
    mimeType: string
  ): Promise<any> {
    const ProductModel = getProductModel();
    const product = await ProductModel.findById(productId);

    if (!product) {
      throw new NotFoundException(`Product not found with ID: ${productId}`);
    }

    const { fileUrl } = await storageService.uploadFile(fileBuffer, fileName, mimeType);
    product.image_url = fileUrl;
    await product.save();

    return product.toJSON();
  },

  /**
   * Retrieves products with inventory at or below the safety threshold.
   */
  async getLowStockProducts(threshold = 10): Promise<any[]> {
    const ProductModel = getProductModel();
    const products = await ProductModel.find({
      stock_quantity: { $lte: threshold },
    })
      .sort({ stock_quantity: 1 })
      .lean();

    return products;
  },

  /**
   * Atomically adjusts inventory counts (+ or -) with boundary protection.
   * Prevents stock from dipping below zero.
   */
  async adjustStock(productId: string, delta: number): Promise<any> {
    const ProductModel = getProductModel();

    if (delta < 0) {
      // Ensure sufficient stock before deducting
      const updated = await ProductModel.findOneAndUpdate(
        {
          _id: productId,
          stock_quantity: { $gte: Math.abs(delta) },
        },
        {
          $inc: {
            stock_quantity: delta,
            inventory_count: delta,
          },
        },
        { new: true }
      );

      if (!updated) {
        throw new BadRequestException('Insufficient inventory stock to complete deduction');
      }
      return updated.toJSON();
    }

    const updated = await ProductModel.findByIdAndUpdate(
      productId,
      {
        $inc: {
          stock_quantity: delta,
          inventory_count: delta,
        },
      },
      { new: true }
    );

    if (!updated) {
      throw new NotFoundException(`Product not found with ID: ${productId}`);
    }

    return updated.toJSON();
  },

  async getCategories(): Promise<any[]> {
    const CategoryModel = getCategoryModel();
    const categories = await CategoryModel.find({ isActive: true }).sort({ displayOrder: 1, name: 1 });
    return categories.map((c) => c.toJSON());
  },

  async createCategory(payload: { name: string; slug?: string; description?: string; icon?: string }): Promise<any> {
    const CategoryModel = getCategoryModel();
    const slug = (payload.slug || payload.name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
    const existing = await CategoryModel.findOne({ $or: [{ name: payload.name }, { slug }] });
    if (existing) {
      throw new BadRequestException(`Category with name "${payload.name}" or slug "${slug}" already exists`);
    }

    const category = await CategoryModel.create({
      name: payload.name,
      slug,
      description: payload.description || '',
      icon: payload.icon || '',
      isActive: true,
    });

    return category.toJSON();
  },

  async deleteProduct(productId: string): Promise<void> {
    const ProductModel = getProductModel();
    const result = await ProductModel.findByIdAndDelete(productId);

    if (!result) {
      throw new NotFoundException(`Product not found with ID: ${productId}`);
    }
  },
};
