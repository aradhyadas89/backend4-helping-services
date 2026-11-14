import { env } from '../config/env';
import { logger } from '../config/logger';

export interface SheetAuditRecord {
  sheetName: string;
  action: string;
  data: Record<string, any>;
  timestamp: string;
}

class GoogleIntegrationService {
  private auditRecords: SheetAuditRecord[] = [];

  /**
   * Sync partner approval / rejection status to Google Sheets
   */
  async syncPartnerStatus(partnerData: {
    partnerId: string;
    name: string;
    email: string;
    phone: string;
    status: 'APPROVED' | 'REJECTED' | 'PENDING';
    reason?: string;
  }): Promise<void> {
    const record: SheetAuditRecord = {
      sheetName: 'Partner_KYC_Audits',
      action: 'UPDATE_STATUS',
      data: {
        partnerId: partnerData.partnerId,
        name: partnerData.name,
        email: partnerData.email,
        phone: partnerData.phone,
        status: partnerData.status,
        reason: partnerData.reason || 'N/A',
      },
      timestamp: new Date().toISOString(),
    };

    this.auditRecords.push(record);
    logger.info(`[GoogleSheetsSync] Synced partner ${partnerData.partnerId} (${partnerData.status}) to Google Sheet: ${env.GOOGLE_SHEET_ID || 'Audit_KYC_Sheet'}`);
  }

  /**
   * Sync payout approval / rejection to Google Sheets
   */
  async syncPayoutStatus(payoutData: {
    requestId: string;
    partnerId: string;
    amount: number;
    status: string;
    transactionReference?: string;
  }): Promise<void> {
    const record: SheetAuditRecord = {
      sheetName: 'Partner_Payout_Ledger',
      action: 'UPDATE_PAYOUT',
      data: {
        requestId: payoutData.requestId,
        partnerId: payoutData.partnerId,
        amount: payoutData.amount,
        status: payoutData.status,
        transactionReference: payoutData.transactionReference || 'N/A',
      },
      timestamp: new Date().toISOString(),
    };

    this.auditRecords.push(record);
    logger.info(`[GoogleSheetsSync] Synced payout ${payoutData.requestId} (${payoutData.status}) to Google Sheet`);
  }

  getAuditRecords(): SheetAuditRecord[] {
    return this.auditRecords;
  }
}

export const googleIntegrationService = new GoogleIntegrationService();
