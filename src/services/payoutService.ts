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
    adminNotes?: string,
    adminEmail = 'helpingservicesteam@gmail.com'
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
      adminEmail,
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

  async getWithdrawalStats(): Promise<any> {
    const WithdrawalModel = getWithdrawalRequestModel();

    const [
      totalRequests,
      statusAggregation,
      financialAggregation,
    ] = await Promise.all([
      WithdrawalModel.countDocuments().catch(() => 0),
      WithdrawalModel.aggregate([
        {
          $group: {
            _id: '$status',
            count: { $sum: 1 },
            amount: { $sum: '$amount' },
          },
        },
      ]).catch(() => []),
      WithdrawalModel.aggregate([
        {
          $group: {
            _id: null,
            totalDisbursed: {
              $sum: {
                $cond: [{ $in: ['$status', ['completed', 'approved']] }, '$amount', 0],
              },
            },
            pendingLiability: {
              $sum: {
                $cond: [{ $eq: ['$status', 'pending'] }, '$amount', 0],
              },
            },
          },
        },
      ]).catch(() => []),
    ]);

    const statusBreakdown: Record<string, { count: number; amount: number }> = {
      pending: { count: 0, amount: 0 },
      approved: { count: 0, amount: 0 },
      completed: { count: 0, amount: 0 },
      rejected: { count: 0, amount: 0 },
    };

    (statusAggregation || []).forEach((s: any) => {
      if (s._id && statusBreakdown[s._id]) {
        statusBreakdown[s._id] = { count: s.count, amount: s.amount };
      }
    });

    return {
      total_requests: totalRequests,
      total_disbursed_amount: financialAggregation[0]?.totalDisbursed || 0,
      pending_liability_amount: financialAggregation[0]?.pendingLiability || 0,
      status_breakdown: statusBreakdown,
    };
  },

  async exportWithdrawalsCsv(): Promise<string> {
    const WithdrawalModel = getWithdrawalRequestModel();
    const withdrawals = await WithdrawalModel.find()
      .sort({ createdAt: -1 })
      .limit(1000);

    const headers = [
      'Request ID',
      'Partner ID',
      'Partner Name',
      'Partner Phone',
      'Amount',
      'Payout Method',
      'UPI ID',
      'Bank Account',
      'IFSC Code',
      'Account Holder',
      'Status',
      'Transaction Reference',
      'Admin Notes',
      'Created At',
      'Updated At',
    ];

    const escapeCsv = (val: any) => {
      if (val === null || val === undefined) return '';
      const str = String(val);
      if (str.includes(',') || str.includes('"') || str.includes('\n')) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return str;
    };

    const rows = withdrawals.map((w) => [
      w.request_id || w._id.toString(),
      w.partner_id,
      w.partner_name || '',
      w.partner_phone || '',
      w.amount,
      w.payout_method || 'upi',
      w.upi_id || '',
      w.bank_account_number || '',
      w.ifsc_code || '',
      w.account_holder_name || '',
      w.status,
      w.transaction_reference || '',
      w.admin_notes || '',
      w.createdAt ? new Date(w.createdAt).toISOString() : '',
      w.updatedAt ? new Date(w.updatedAt).toISOString() : '',
    ]);

    return [
      headers.join(','),
      ...rows.map((r) => r.map(escapeCsv).join(',')),
    ].join('\n');
  },
};
