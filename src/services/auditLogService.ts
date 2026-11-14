import { getAdminAuditLogModel } from '../models/AdminAuditLog';
import { logger } from '../config/logger';

export const auditLogService = {
  async recordAction(entry: {
    adminEmail: string;
    action: string;
    resourceType: 'partner' | 'user' | 'order' | 'product' | 'withdrawal' | 'support' | 'rating' | 'feedback' | 'app_control' | 'system';
    resourceId?: string;
    details?: Record<string, any>;
    ipAddress?: string;
    userAgent?: string;
  }): Promise<void> {
    try {
      const AuditModel = getAdminAuditLogModel();
      await AuditModel.create({
        adminEmail: entry.adminEmail,
        action: entry.action,
        resourceType: entry.resourceType,
        resourceId: entry.resourceId || null,
        details: entry.details || {},
        ipAddress: entry.ipAddress || null,
        userAgent: entry.userAgent || null,
      });
      logger.info(`[AuditLog] Admin (${entry.adminEmail}) executed [${entry.action}] on ${entry.resourceType}:${entry.resourceId || 'N/A'}`);
    } catch (err: any) {
      logger.warn(`Failed to record audit log: ${err.message}`);
    }
  },

  async getAuditLogs(params: {
    resourceType?: string;
    adminEmail?: string;
    limit?: number;
    skip?: number;
  }): Promise<any[]> {
    const AuditModel = getAdminAuditLogModel();
    const query: any = {};

    if (params.resourceType && params.resourceType !== 'all') {
      query.resourceType = params.resourceType;
    }
    if (params.adminEmail) {
      query.adminEmail = params.adminEmail;
    }

    const limit = Math.min(params.limit || 50, 200);
    const skip = params.skip || 0;

    const logs = await AuditModel.find(query)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit);

    return logs.map((l) => l.toJSON());
  },
};
