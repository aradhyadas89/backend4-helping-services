import { Router, Request, Response, NextFunction } from 'express';
import { catalogService } from '../services/catalogService';
import { createProductSchema, updateProductSchema } from '../schemas';
import { authenticateAdmin } from '../middlewares/auth';
import { upload } from '../middlewares/upload';
import { storageService } from '../config/s3Storage';
import { BadRequestException } from '../middlewares/errorHandler';

const router = Router();

// GET /api/v1/products/search
router.get('/search', async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const search = (req.query.q as string) || (req.query.search as string) || '';
    const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 50;

    const products = await catalogService.getProducts({ search, limit });
    res.status(200).json({
      success: true,
      message: 'Product search results',
      total: products.length,
      data: products,
    });
  } catch (error) {
    next(error);
  }
});

// GET /api/v1/products/suggestions
router.get('/suggestions', async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const query = (req.query.q as string) || '';
    const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 5;

    const products = await catalogService.getProducts({ search: query, limit });
    const suggestions = products.map((p) => ({
      id: p.id,
      name: p.name,
      category: p.category,
      price: p.price,
      image_url: p.image_url,
    }));

    res.status(200).json({
      success: true,
      message: 'Product suggestions',
      data: suggestions,
    });
  } catch (error) {
    next(error);
  }
});

// GET /api/v1/products (Public / Admin)
router.get('/', async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const category = req.query.category as string | undefined;
    const search = req.query.search as string | undefined;
    const available_only =
      req.query.available_only !== undefined ? req.query.available_only === 'true' : undefined;
    const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : undefined;
    const skip = req.query.skip ? parseInt(req.query.skip as string, 10) : undefined;

    const products = await catalogService.getProducts({
      category,
      search,
      available_only,
      limit,
      skip,
    });

    res.status(200).json({
      success: true,
      message: 'Products retrieved successfully',
      total: products.length,
      data: products,
    });
  } catch (error) {
    next(error);
  }
});

// POST /api/v1/products/with-image (Admin Only - Atomic Multipart Creation)
router.post(
  '/with-image',
  authenticateAdmin,
  upload.single('image'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const price = parseFloat(req.body.price);
      const discount_price = req.body.discount_price ? parseFloat(req.body.discount_price) : 0;
      const stock_quantity = req.body.stock_quantity ? parseInt(req.body.stock_quantity, 10) : 100;

      let tags: string[] = [];
      if (req.body.tags) {
        tags = Array.isArray(req.body.tags) ? req.body.tags : req.body.tags.split(',').map((s: string) => s.trim());
      }

      let imageUrl = '';
      if (req.file) {
        const uploaded = await storageService.uploadFile(
          req.file.buffer,
          req.file.originalname,
          req.file.mimetype
        );
        imageUrl = uploaded.fileUrl;
      }

      const product = await catalogService.createProduct({
        name: req.body.name,
        category: req.body.category,
        description: req.body.description || '',
        price,
        discount_price,
        unit: req.body.unit || 'piece',
        stock_quantity,
        is_available: req.body.is_available === 'false' ? false : true,
        image_url: imageUrl,
        tags,
      });

      res.status(201).json({
        success: true,
        message: 'Product created with image successfully',
        data: product,
      });
    } catch (error) {
      next(error);
    }
  }
);

// GET /api/v1/products/low-stock (Admin Only)
router.get(
  '/low-stock',
  authenticateAdmin,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const threshold = req.query.threshold ? parseInt(req.query.threshold as string, 10) : 10;
      const products = await catalogService.getLowStockProducts(threshold);
      res.status(200).json({
        success: true,
        message: 'Low-stock inventory alert list',
        threshold,
        total: products.length,
        data: products,
      });
    } catch (error) {
      next(error);
    }
  }
);

// GET /api/v1/products/categories (Product Categories List)
router.get('/categories', async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const categories = await catalogService.getCategories();
    res.status(200).json({
      success: true,
      message: 'Product categories retrieved successfully',
      total: categories.length,
      data: categories,
    });
  } catch (error) {
    next(error);
  }
});

// POST /api/v1/products/categories (Admin Only - Create Category)
router.post(
  '/categories',
  authenticateAdmin,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.body.name) {
        throw new BadRequestException('Category name is required');
      }
      const category = await catalogService.createCategory(req.body);
      res.status(201).json({
        success: true,
        message: 'Product category created successfully',
        data: category,
      });
    } catch (error) {
      next(error);
    }
  }
);

// GET /api/v1/products/:id/image (Direct Public Image Stream)
router.get('/:id/image', async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const product = await catalogService.getProductById(req.params.id);
    if (!product.image_url) {
      res.status(404).send('No image available for this product');
      return;
    }

    if (product.image_url.startsWith('http')) {
      res.redirect(product.image_url);
      return;
    }

    const stream = await storageService.getFileStream(product.image_url);
    if (!stream) {
      res.status(404).send('Image file not found on storage');
      return;
    }

    res.setHeader('Content-Type', 'image/jpeg');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    stream.pipe(res);
  } catch (error) {
    next(error);
  }
});

// GET /api/v1/products/:id
router.get('/:id', async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const product = await catalogService.getProductById(req.params.id);
    res.status(200).json({
      success: true,
      message: 'Product retrieved',
      data: product,
    });
  } catch (error) {
    next(error);
  }
});

// POST /api/v1/products (Admin Only)
router.post(
  '/',
  authenticateAdmin,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const validated = createProductSchema.parse(req.body);
      const product = await catalogService.createProduct(validated);
      res.status(201).json({
        success: true,
        message: 'Product created successfully',
        data: product,
      });
    } catch (error) {
      next(error);
    }
  }
);

// PUT /api/v1/products/:id (Admin Only)
router.put(
  '/:id',
  authenticateAdmin,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const validated = updateProductSchema.parse(req.body);
      const product = await catalogService.updateProduct(req.params.id, validated);
      res.status(200).json({
        success: true,
        message: 'Product updated successfully',
        data: product,
      });
    } catch (error) {
      next(error);
    }
  }
);

// PATCH /api/v1/products/:id/adjust-stock (Admin Only - Atomic Delta Adjustment)
router.patch(
  '/:id/adjust-stock',
  authenticateAdmin,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const delta = parseInt(req.body.delta, 10);
      if (isNaN(delta) || delta === 0) {
        throw new BadRequestException('Delta must be a non-zero integer (+ to restock, - to deduct)');
      }

      const product = await catalogService.adjustStock(req.params.id, delta);
      res.status(200).json({
        success: true,
        message: `Inventory stock adjusted by ${delta > 0 ? '+' : ''}${delta}`,
        data: product,
      });
    } catch (error) {
      next(error);
    }
  }
);

// POST /api/v1/products/:id/upload-image (Admin Only)
router.post(
  '/:id/upload-image',
  authenticateAdmin,
  upload.single('image'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.file) {
        throw new BadRequestException('Image file is required');
      }

      const product = await catalogService.uploadProductImage(
        req.params.id,
        req.file.buffer,
        req.file.originalname,
        req.file.mimetype
      );

      res.status(200).json({
        success: true,
        message: 'Product image uploaded successfully',
        data: product,
      });
    } catch (error) {
      next(error);
    }
  }
);

// DELETE /api/v1/products/:id (Admin Only)
router.delete(
  '/:id',
  authenticateAdmin,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      await catalogService.deleteProduct(req.params.id);
      res.status(200).json({
        success: true,
        message: 'Product deleted successfully',
        data: null,
      });
    } catch (error) {
      next(error);
    }
  }
);

export default router;
