import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { logger } from '../config/logger';
import { getAdminOtpModel } from '../models/AdminOtp';
import { emailService } from '../utils/emailService';
import { generateNumericOtp, timingSafeEqualString } from '../utils/idGenerator';
import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  UnauthorizedException,
} from '../middlewares/errorHandler';
import { AdminJwtPayload } from '../types';

function isProductionRuntime(): boolean {
  return process.env.NODE_ENV === 'production' || env.NODE_ENV === 'production';
}

export const adminAuthService = {
  async requestOtp(email: string): Promise<{ email: string; message: string; dev_otp?: string }> {
    const normalizedEmail = email.toLowerCase().trim();

    // Verify if email is in the allowed administrator list
    const isAllowed = env.ADMIN_ALLOWED_EMAILS.some((allowed) => allowed === normalizedEmail);

    if (!isAllowed) {
      throw new ForbiddenException(
        'Access denied: The provided email is not authorized for administrative access'
      );
    }

    const AdminOtpModel = getAdminOtpModel();

    // Clean up stale expired or consumed OTPs for this admin email
    await AdminOtpModel.deleteMany({
      email: normalizedEmail,
      $or: [{ isUsed: true }, { expiresAt: { $lte: new Date() } }],
    });

    // Rate-limit: Check existing recent unused OTP
    const recentOtp = await AdminOtpModel.findOne({
      email: normalizedEmail,
      isUsed: false,
      expiresAt: { $gt: new Date() },
    });

    const allowDevOtp = env.ADMIN_DEV_OTP_ENABLED && !isProductionRuntime();
    const otpCode = allowDevOtp ? env.ADMIN_DEV_OTP : generateNumericOtp(6);

    const expiresAt = new Date(Date.now() + env.OTP_EXPIRES_IN_MINUTES * 60 * 1000);

    let savedOtpId: any;
    if (recentOtp) {
      recentOtp.otp = otpCode;
      recentOtp.expiresAt = expiresAt;
      recentOtp.attempts = 0;
      const saved = await recentOtp.save();
      savedOtpId = saved._id;
    } else {
      const created = await AdminOtpModel.create({
        email: normalizedEmail,
        otp: otpCode,
        expiresAt,
        attempts: 0,
        isUsed: false,
      });
      savedOtpId = created._id;
    }

    // Dispatch email via configured HTTPS (Port 443) or SMTP transport
    const emailSent = await emailService.sendAdminOtp(normalizedEmail, otpCode);

    if (!emailSent) {
      if (!allowDevOtp) {
        await AdminOtpModel.deleteOne({ _id: savedOtpId }).catch(() => {});
        const diagnostics = emailService.getDiagnostics();
        const lastError = diagnostics.lastDelivery.error || 'Email delivery failed';
        const message = diagnostics.smtpPortBlockingRisk
          ? 'Failed to deliver admin OTP email: outbound SMTP timed out (Render Free Tier blocks ports 25/465/587). Configure an HTTPS email provider (BREVO_API_KEY, RESEND_API_KEY, SENDGRID_API_KEY, GMAIL_REFRESH_TOKEN, or EMAIL_WEBHOOK_URL) and retry.'
          : 'Failed to deliver admin OTP email. Please verify email transport configuration and try again.';

        logger.error(`[AdminAuth] Aborting OTP request for ${normalizedEmail}: ${lastError}`);
        throw new HttpException(503, message, {
          activeProviders: diagnostics.activeProviders,
          smtpPortBlockingRisk: diagnostics.smtpPortBlockingRisk,
        });
      }

      logger.warn(
        `[AdminAuth] Email delivery failed in non-production mode for ${normalizedEmail}; returning dev_otp fallback.`
      );
    }

    return {
      email: normalizedEmail,
      message: `Admin login OTP sent to ${normalizedEmail}.`,
      dev_otp: allowDevOtp ? otpCode : undefined,
    };
  },

  async verifyOtp(
    email: string,
    otp: string
  ): Promise<{
    access_token: string;
    refresh_token: string;
    token_type: string;
    expires_in: number;
    user: { id: string; email: string; full_name: string; role: string };
  }> {
    const normalizedEmail = email.toLowerCase().trim();
    const AdminOtpModel = getAdminOtpModel();

    const otpRecord = await AdminOtpModel.findOne({
      email: normalizedEmail,
      isUsed: false,
    }).sort({ createdAt: -1 });

    if (!otpRecord) {
      throw new UnauthorizedException('No active OTP request found for this email');
    }

    if (otpRecord.expiresAt.getTime() < Date.now()) {
      throw new UnauthorizedException('The OTP has expired. Please request a new passcode');
    }

    if (otpRecord.attempts >= 5) {
      await AdminOtpModel.deleteOne({ _id: otpRecord._id });
      throw new BadRequestException('Too many incorrect attempts. Please request a new OTP');
    }

    const allowDevOtp = env.ADMIN_DEV_OTP_ENABLED && !isProductionRuntime();
    const isDevMatch = allowDevOtp && timingSafeEqualString(otp, env.ADMIN_DEV_OTP);
    const isExactMatch = timingSafeEqualString(otpRecord.otp, otp);

    if (!isExactMatch && !isDevMatch) {
      // Atomic increment to prevent race conditions on brute-force attempts
      const updatedRecord = await AdminOtpModel.findByIdAndUpdate(
        otpRecord._id,
        { $inc: { attempts: 1 } },
        { new: true }
      );
      if (updatedRecord && updatedRecord.attempts >= 5) {
        await AdminOtpModel.deleteOne({ _id: otpRecord._id });
        throw new BadRequestException('Too many incorrect attempts. Please request a new OTP');
      }
      throw new UnauthorizedException('Invalid OTP passcode provided');
    }

    // Atomic compare-and-swap consumption to prevent OTP replay
    const consumed = await AdminOtpModel.findOneAndUpdate(
      { _id: otpRecord._id, isUsed: false },
      { $set: { isUsed: true } },
      { new: true }
    );

    if (!consumed) {
      throw new UnauthorizedException('This OTP has already been consumed. Please request a fresh passcode');
    }

    // Generate JWT token
    const payload: AdminJwtPayload = {
      userId: `admin-${Buffer.from(normalizedEmail).toString('hex').slice(0, 16)}`,
      email: normalizedEmail,
      role: 'admin',
      full_name: 'Administrator',
    };

    const accessToken = jwt.sign(payload, env.JWT_SECRET, {
      expiresIn: env.JWT_EXPIRES_IN as any,
    });

    const refreshToken = jwt.sign(
      { userId: payload.userId, email: payload.email, type: 'refresh' },
      env.JWT_SECRET,
      { expiresIn: env.JWT_REFRESH_EXPIRES_IN as any }
    );

    return {
      access_token: accessToken,
      refresh_token: refreshToken,
      token_type: 'bearer',
      expires_in: 7 * 24 * 3600, // 7 days in seconds
      user: {
        id: payload.userId,
        email: payload.email,
        full_name: 'Helping Services Operations Administrator',
        role: 'admin',
      },
    };
  },

  async refreshToken(refreshTokenStr: string): Promise<{
    access_token: string;
    refresh_token: string;
    token_type: string;
    expires_in: number;
  }> {
    try {
      const decoded = jwt.verify(refreshTokenStr, env.JWT_SECRET) as any;

      if (!decoded.email || !env.ADMIN_ALLOWED_EMAILS.includes(decoded.email.toLowerCase())) {
        throw new ForbiddenException('Invalid administrative refresh authorization');
      }

      const payload: AdminJwtPayload = {
        userId: decoded.userId || `admin-${Buffer.from(decoded.email).toString('hex').slice(0, 16)}`,
        email: decoded.email.toLowerCase(),
        role: 'admin',
        full_name: 'Administrator',
      };

      const newAccessToken = jwt.sign(payload, env.JWT_SECRET, {
        expiresIn: env.JWT_EXPIRES_IN as any,
      });

      const newRefreshToken = jwt.sign(
        { userId: payload.userId, email: payload.email, type: 'refresh' },
        env.JWT_SECRET,
        { expiresIn: env.JWT_REFRESH_EXPIRES_IN as any }
      );

      return {
        access_token: newAccessToken,
        refresh_token: newRefreshToken,
        token_type: 'bearer',
        expires_in: 7 * 24 * 3600,
      };
    } catch (error: any) {
      if (error instanceof ForbiddenException) {
        throw error;
      }
      throw new UnauthorizedException('Expired or invalid refresh token session');
    }
  },
};
