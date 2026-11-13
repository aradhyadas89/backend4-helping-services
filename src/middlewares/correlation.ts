import { Response, NextFunction } from 'express';
import { AuthenticatedRequest } from '../types';

export function correlationMiddleware(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const correlationId =
    (req.headers['x-correlation-id'] as string) ||
    `adm-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;

  req.correlationId = correlationId;
  res.setHeader('x-correlation-id', correlationId);
  next();
}
