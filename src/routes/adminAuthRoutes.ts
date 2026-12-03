import { Router, Request, Response, NextFunction } from 'express';
import { env } from '../config/env';
import { adminAuthService } from '../services/adminAuthService';
import { adminOtpRequestSchema, adminOtpVerifySchema } from '../schemas';
import { authenticateAdmin } from '../middlewares/auth';
import { AuthenticatedRequest } from '../types';
import { BadRequestException, ForbiddenException } from '../middlewares/errorHandler';
import { emailService } from '../utils/emailService';

const router = Router();

// POST /api/v1/auth/admin/request-otp
router.post(
  '/request-otp',
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const validated = adminOtpRequestSchema.parse(req.body);
      const data = await adminAuthService.requestOtp(validated.email);
      res.status(200).json({
        success: true,
        message: data.message,
        data,
      });
    } catch (error) {
      next(error);
    }
  }
);

// POST /api/v1/auth/admin/verify-otp
router.post(
  '/verify-otp',
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const validated = adminOtpVerifySchema.parse(req.body);
      const data = await adminAuthService.verifyOtp(validated.email, validated.otp);
      res.status(200).json({
        success: true,
        message: 'Admin authentication successful. Welcome Administrator!',
        data,
      });
    } catch (error) {
      next(error);
    }
  }
);

// POST /api/v1/auth/admin/refresh
router.post(
  '/refresh',
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const refreshToken =
        (req.query.refresh_token_str as string) ||
        req.body?.refresh_token ||
        (req.headers['x-refresh-token'] as string);

      if (!refreshToken) {
        throw new BadRequestException('Refresh token is required');
      }

      const data = await adminAuthService.refreshToken(refreshToken);
      res.status(200).json({
        success: true,
        message: 'Administrative session refreshed successfully',
        data,
      });
    } catch (error) {
      next(error);
    }
  }
);

// POST /api/v1/auth/admin/logout
router.post(
  '/logout',
  authenticateAdmin,
  async (_req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      res.status(200).json({
        success: true,
        message: 'Logged out successfully',
        data: null,
      });
    } catch (error) {
      next(error);
    }
  }
);

// GET /api/v1/auth/admin/me
router.get(
  '/me',
  authenticateAdmin,
  async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      res.status(200).json({
        success: true,
        message: 'Admin profile retrieved',
        data: {
          id: req.admin?.userId,
          email: req.admin?.email,
          role: req.admin?.role,
          full_name: req.admin?.full_name || 'Helping Services Administrator',
        },
      });
    } catch (error) {
      next(error);
    }
  }
);

// GET /api/v1/auth/admin/email-status
router.get(
  '/email-status',
  authenticateAdmin,
  async (_req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      res.status(200).json({
        success: true,
        data: emailService.getDiagnostics(),
      });
    } catch (error) {
      next(error);
    }
  }
);

// POST /api/v1/auth/admin/test-email
router.post(
  '/test-email',
  authenticateAdmin,
  async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const targetEmail = String(req.body?.email || req.admin?.email || env.ADMIN_DEFAULT_EMAIL)
        .toLowerCase()
        .trim();

      if (!env.ADMIN_ALLOWED_EMAILS.includes(targetEmail)) {
        throw new ForbiddenException(
          'Test emails can only be sent to authorized administrator email addresses'
        );
      }

      const result = await emailService.sendMailDetailed(
        targetEmail,
        'Helping Services Admin Sub-Backend - Email Transport Test',
        `<p>Email delivery verification succeeded at ${new Date().toISOString()}.</p>`
      );

      res.status(result.success ? 200 : 503).json({
        success: result.success,
        message: result.success
          ? `Test email dispatched via ${result.provider}`
          : 'Email delivery failed across configured transports',
        data: result,
      });
    } catch (error) {
      next(error);
    }
  }
);

export default router;
