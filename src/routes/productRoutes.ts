import { Router, Request, Response, NextFunction } from 'express';
import { catalogService } from '../services/catalogService';
import { createProductSchema, updateProductSchema } from '../schemas';
import { authenticateAdmin } from '../middlewares/auth';
import { upload } from '../middlewares/upload';
import { storageService } from '../config/s3Storage';
import { BadRequestException } from '../middlewares/errorHandler';

const router = Router();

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
