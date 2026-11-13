import { Router, Request, Response, NextFunction } from 'express';
import { adminAuthService } from '../services/adminAuthService';
import { adminOtpRequestSchema, adminOtpVerifySchema } from '../schemas';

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

export default router;
