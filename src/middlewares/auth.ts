import { Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { AuthenticatedRequest, AdminJwtPayload } from '../types';
import { UnauthorizedException, ForbiddenException } from './errorHandler';
import { timingSafeEqualString } from '../utils/idGenerator';

export function authenticateAdmin(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction
): void {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw new UnauthorizedException('Authentication token missing or malformed');
  }

  const token = authHeader.split(' ')[1];

  try {
    const decoded = jwt.verify(token, env.JWT_SECRET) as AdminJwtPayload;

    if (decoded.role !== 'admin') {
      throw new ForbiddenException('Access denied: administrative role required');
    }

    req.admin = decoded;
    next();
  } catch (error: any) {
    if (error instanceof ForbiddenException) {
      throw error;
    }
    throw new UnauthorizedException('Invalid or expired authentication session');
  }
}

export function validateAdminSecret(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction
): void {
  const secretHeader = req.headers['x-admin-sub-backend-secret'];

  if (!secretHeader || !timingSafeEqualString(String(secretHeader), env.ADMIN_SUB_BACKEND_SECRET)) {
    throw new ForbiddenException('Invalid or missing internal administrative secret key');
  }

  next();
}

/**
 * Allows requests authenticated either via Admin JWT Bearer token
 * or via internal microservice shared secret header (x-admin-sub-backend-secret).
 */
export function authenticateAdminOrSecret(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  const secretHeader = req.headers['x-admin-sub-backend-secret'];
  if (secretHeader) {
    if (timingSafeEqualString(String(secretHeader), env.ADMIN_SUB_BACKEND_SECRET)) {
      req.admin = {
        userId: 'internal-service',
        email: env.ADMIN_DEFAULT_EMAIL,
        role: 'admin',
      };
      return next();
    }
    throw new ForbiddenException('Invalid or unauthorized internal administrative secret key');
  }

  return authenticateAdmin(req, res, next);
}
