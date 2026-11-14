import { getWithdrawalRequestModel } from '../models/WithdrawalRequest';
import { getPartnerWalletModel } from '../models/PartnerWallet';
import { NotFoundException } from '../middlewares/errorHandler';
import { PayoutStatus } from '../types';
import { googleIntegrationService } from './googleIntegrationService';
import { auditLogService } from './auditLogService';

export const payoutService = {
  async getWithdrawals(params: {
    status?: string;
    limit?: number;
    skip?: number;
  }): Promise<any[]> {
    const WithdrawalModel = getWithdrawalRequestModel();
    const query: any = {};

    if (params.status && params.status !== 'all') {
      query.status = params.status;
    }

    const limit = Math.min(params.limit || 50, 200);
    const skip = params.skip || 0;

    const withdrawals = await WithdrawalModel.find(query)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit);

    return withdrawals.map((w) => w.toJSON());
  },

  async processPayout(
    requestId: string,
    status: PayoutStatus,
    transactionReference?: string,
    adminNotes?: string
  ): Promise<any> {
    const WithdrawalModel = getWithdrawalRequestModel();

    let withdrawal = null;
    if (requestId.match(/^[0-9a-fA-F]{24}$/)) {
      withdrawal = await WithdrawalModel.findById(requestId);
    }
    if (!withdrawal) {
      withdrawal = await WithdrawalModel.findOne({ request_id: requestId });
    }

    if (!withdrawal) {
      throw new NotFoundException(`Withdrawal request not found: ${requestId}`);
    }

    withdrawal.status = status;
    if (transactionReference) withdrawal.transaction_reference = transactionReference;
    if (adminNotes) withdrawal.admin_notes = adminNotes;
    await withdrawal.save();

    // Reconcile Partner Wallet
    const PartnerWalletModel = getPartnerWalletModel();
    const wallet = await PartnerWalletModel.findOne({ partnerId: withdrawal.partner_id });

    if (wallet) {
      if (status === 'completed' || status === 'approved') {
        wallet.pendingWithdrawals = Math.max(0, wallet.pendingWithdrawals - withdrawal.amount);
        wallet.totalWithdrawn = (wallet.totalWithdrawn || 0) + withdrawal.amount;
        await wallet.save();
      } else if (status === 'rejected') {
        // Refund back to active wallet balance
        wallet.pendingWithdrawals = Math.max(0, wallet.pendingWithdrawals - withdrawal.amount);
        wallet.balance = (wallet.balance || 0) + withdrawal.amount;
        await wallet.save();
      }
    }

    // Sync to Google Sheet Ledger
    await googleIntegrationService.syncPayoutStatus({
      requestId: withdrawal.request_id || requestId,
      partnerId: withdrawal.partner_id,
      amount: withdrawal.amount,
      status,
      transactionReference,
    });

    // Record Audit Log
    await auditLogService.recordAction({
      adminEmail: 'helpingservicesteam@gmail.com',
      action: status === 'rejected' ? 'REJECT_PAYOUT' : 'APPROVE_PAYOUT',
      resourceType: 'withdrawal',
      resourceId: withdrawal.request_id || requestId,
      details: { amount: withdrawal.amount, partnerId: withdrawal.partner_id, status },
    });

    return withdrawal.toJSON();
  },
};
