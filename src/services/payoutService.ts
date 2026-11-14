import { getWithdrawalRequestModel } from '../models/WithdrawalRequest';
import { getPartnerWalletModel } from '../models/PartnerWallet';
import { NotFoundException, BadRequestException } from '../middlewares/errorHandler';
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

  /**
   * Processes a partner payout with atomic state transitions and idempotency guards.
   * Prevents double settlement and race-condition wallet balance corruption.
   */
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

    // Idempotency & Terminal State Guard
    if (withdrawal.status !== 'pending') {
      throw new BadRequestException(
        `Withdrawal request has already been processed and is in terminal state: '${withdrawal.status}'`
      );
    }

    // Atomic compare-and-swap status transition
    const updatedWithdrawal = await WithdrawalModel.findOneAndUpdate(
      {
        _id: withdrawal._id,
        status: 'pending',
      },
      {
        $set: {
          status,
          transaction_reference: transactionReference || withdrawal.transaction_reference,
          admin_notes: adminNotes || withdrawal.admin_notes,
          processedAt: new Date(),
        },
      },
      { new: true }
    );

    if (!updatedWithdrawal) {
      throw new BadRequestException(
        'Concurrent modification conflict: withdrawal request was already processed by another administrator'
      );
    }

    // Atomic Partner Wallet Reconciliation using $inc
    const PartnerWalletModel = getPartnerWalletModel();
    if (status === 'completed' || status === 'approved') {
      await PartnerWalletModel.findOneAndUpdate(
        { partnerId: withdrawal.partner_id },
        {
          $inc: {
            pendingWithdrawals: -withdrawal.amount,
            totalWithdrawn: withdrawal.amount,
          },
        }
      );
    } else if (status === 'rejected') {
      // Refund escrowed funds back to active balance
      await PartnerWalletModel.findOneAndUpdate(
        { partnerId: withdrawal.partner_id },
        {
          $inc: {
            pendingWithdrawals: -withdrawal.amount,
            balance: withdrawal.amount,
          },
        }
      );
    }

    // Sync to Google Sheet Ledger
    await googleIntegrationService.syncPayoutStatus({
      requestId: updatedWithdrawal.request_id || requestId,
      partnerId: updatedWithdrawal.partner_id,
      amount: updatedWithdrawal.amount,
      status,
      transactionReference,
    });

    // Record Immutable Audit Log
    await auditLogService.recordAction({
      adminEmail: 'helpingservicesteam@gmail.com',
      action: status === 'rejected' ? 'REJECT_PAYOUT' : 'APPROVE_PAYOUT',
      resourceType: 'withdrawal',
      resourceId: updatedWithdrawal.request_id || requestId,
      details: {
        amount: updatedWithdrawal.amount,
        partnerId: updatedWithdrawal.partner_id,
        status,
        transactionReference,
      },
    });

    return updatedWithdrawal.toJSON();
  },
};
