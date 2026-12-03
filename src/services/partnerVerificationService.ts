import bcrypt from 'bcryptjs';
import { getPartnerModel } from '../models/Partner';
import { NotFoundException, BadRequestException } from '../middlewares/errorHandler';
import { generateUniquePartnerId, generateRandomPassword } from '../utils/idGenerator';
import { emailService } from '../utils/emailService';
import { adminWsGateway } from '../websocket/adminWebSocket';
import { googleIntegrationService } from './googleIntegrationService';
import { auditLogService } from './auditLogService';

export const partnerVerificationService = {
  async getPartners(params: { status?: string; limit?: number; skip?: number }): Promise<any[]> {
    const PartnerModel = getPartnerModel();
    const query: any = { isDeleted: false };

    if (params.status && params.status !== 'all') {
      query.approvalStatus = params.status;
    }

    const limit = Math.min(params.limit || 50, 200);
    const skip = params.skip || 0;

    const partners = await PartnerModel.find(query)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit);

    return partners.map((p) => p.toJSON());
  },

  async getPartnerById(identifier: string): Promise<any> {
    const PartnerModel = getPartnerModel();

    let partner = null;
    if (identifier.match(/^[0-9a-fA-F]{24}$/)) {
      partner = await PartnerModel.findById(identifier);
    }

    if (!partner) {
      partner = await PartnerModel.findOne({
        $or: [{ partnerId: identifier }, { userId: identifier }],
      });
    }

    if (!partner) {
      throw new NotFoundException(`Partner application not found for identifier: ${identifier}`);
    }

    return partner.toJSON();
  },

  async verifyPartner(
    identifier: string,
    action: 'approved' | 'rejected' | 'pending',
    rejectionReason?: string,
    adminEmail = 'helpingservicesteam@gmail.com'
  ): Promise<any> {
    const PartnerModel = getPartnerModel();

    let partner = null;
    if (identifier.match(/^[0-9a-fA-F]{24}$/)) {
      partner = await PartnerModel.findById(identifier);
    }

    if (!partner) {
      partner = await PartnerModel.findOne({
        $or: [{ partnerId: identifier }, { userId: identifier }],
      });
    }

    if (!partner) {
      throw new NotFoundException(`Partner not found with ID: ${identifier}`);
    }

    if (action === 'approved') {
      // If partner doesn't have an official 6-digit Pxxxxx ID yet, generate one
      let partnerId = partner.partnerId;
      if (!partnerId || !partnerId.startsWith('P')) {
        partnerId = await generateUniquePartnerId();
        partner.partnerId = partnerId;
      }

      // Generate a temporary credential password
      const tempPassword = generateRandomPassword(8);
      const salt = await bcrypt.genSalt(10);
      partner.passwordHash = await bcrypt.hash(tempPassword, salt);

      partner.approvalStatus = 'approved';
      partner.kycStatus = 'approved';
      partner.approvedAt = new Date();
      partner.rejectionReason = null;
      await partner.save();

      // Dispatch official Welcome Email (non-blocking to approval persistence)
      const emailSent = await emailService.sendPartnerApprovalEmail(
        partner.email,
        partner.name,
        partnerId,
        tempPassword
      );

      // Sync with Google Sheet
      await googleIntegrationService.syncPartnerStatus({
        partnerId,
        name: partner.name,
        email: partner.email,
        phone: partner.phone,
        status: 'APPROVED',
      });

      // Record Audit Log
      await auditLogService.recordAction({
        adminEmail,
        action: 'APPROVE_PARTNER',
        resourceType: 'partner',
        resourceId: partnerId,
        details: { partnerName: partner.name, partnerId, emailSent },
      });

      // Broadcast event to WebSocket
      adminWsGateway.broadcast('partner_verified', {
        partner_id: partnerId,
        name: partner.name,
        status: 'approved',
      });

      const json = partner.toJSON();
      // Include temporary password once for administrative visibility
      (json as any).generated_temp_password = tempPassword;
      (json as any).email_sent = emailSent;
      return json;
    } else if (action === 'rejected') {
      const reason =
        rejectionReason || 'Submitted identification or tax documents do not meet verification criteria.';

      partner.approvalStatus = 'rejected';
      partner.kycStatus = 'rejected';
      partner.rejectedAt = new Date();
      partner.rejectionReason = reason;
      await partner.save();

      // Dispatch Rejection Email (non-blocking to rejection persistence)
      const emailSent = await emailService.sendPartnerRejectionEmail(
        partner.email,
        partner.name,
        reason
      );

      // Sync with Google Sheet
      await googleIntegrationService.syncPartnerStatus({
        partnerId: partner.partnerId || partner._id.toString(),
        name: partner.name,
        email: partner.email,
        phone: partner.phone,
        status: 'REJECTED',
        reason,
      });

      // Record Audit Log
      await auditLogService.recordAction({
        adminEmail,
        action: 'REJECT_PARTNER',
        resourceType: 'partner',
        resourceId: partner._id.toString(),
        details: { partnerName: partner.name, reason, emailSent },
      });

      adminWsGateway.broadcast('partner_verified', {
        id: partner._id,
        name: partner.name,
        status: 'rejected',
        reason,
      });

      const json = partner.toJSON();
      (json as any).email_sent = emailSent;
      return json;
    } else {
      partner.approvalStatus = 'pending';
      partner.kycStatus = 'submitted';
      await partner.save();
      return partner.toJSON();
    }
  },

  async updatePartnerDetails(identifier: string, updateData: any): Promise<any> {
    const PartnerModel = getPartnerModel();

    let partner = null;
    if (identifier.match(/^[0-9a-fA-F]{24}$/)) {
      partner = await PartnerModel.findById(identifier);
    }
    if (!partner) {
      partner = await PartnerModel.findOne({
        $or: [{ partnerId: identifier }, { userId: identifier }],
      });
    }

    if (!partner) {
      throw new NotFoundException(`Partner not found: ${identifier}`);
    }

    // Assign allowable fields
    if (updateData.name) partner.name = updateData.name;
    if (updateData.phone) partner.phone = updateData.phone;
    if (updateData.delivery_mode) partner.deliveryMode = updateData.delivery_mode;
    if (updateData.current_address) partner.currentAddress = updateData.current_address;
    if (updateData.permanent_address) partner.permanentAddress = updateData.permanent_address;
    if (updateData.college) partner.collegeName = updateData.college;
    if (updateData.is_blocked !== undefined) partner.isBlocked = Boolean(updateData.is_blocked);

    await partner.save();
    return partner.toJSON();
  },

  async togglePartnerBlock(
    identifier: string,
    isBlocked: boolean,
    reason?: string,
    adminEmail = 'helpingservicesteam@gmail.com'
  ): Promise<any> {
    const PartnerModel = getPartnerModel();

    let partner = null;
    if (identifier.match(/^[0-9a-fA-F]{24}$/)) {
      partner = await PartnerModel.findById(identifier);
    }
    if (!partner) {
      partner = await PartnerModel.findOne({
        $or: [{ partnerId: identifier }, { userId: identifier }],
      });
    }

    if (!partner) {
      throw new NotFoundException(`Partner not found: ${identifier}`);
    }

    partner.isBlocked = isBlocked;
    if (isBlocked && partner.isOnline) {
      partner.isOnline = false;
    }

    if (reason) {
      partner.rejectionReason = isBlocked ? `Suspension: ${reason}` : null;
    }

    await partner.save();

    // Broadcast WebSocket event for real-time fleet UI sync
    adminWsGateway.broadcast('partner_status_changed', {
      partner_id: partner.partnerId || partner._id.toString(),
      is_blocked: isBlocked,
      is_online: partner.isOnline,
      reason,
    });

    // Record Immutable Audit Log
    await auditLogService.recordAction({
      adminEmail,
      action: isBlocked ? 'BLOCK_PARTNER' : 'UNBLOCK_PARTNER',
      resourceType: 'partner',
      resourceId: partner.partnerId || partner._id.toString(),
      details: {
        partnerName: partner.name,
        is_blocked: isBlocked,
        reason: reason || (isBlocked ? 'Administrative suspension' : 'Administrative clearance'),
      },
    });

    return partner.toJSON();
  },

  async getPartnerStats(): Promise<any> {
    const PartnerModel = getPartnerModel();

    const [
      totalPartners,
      pendingCount,
      approvedCount,
      rejectedCount,
      onlineCount,
      blockedCount,
      modeAggregation,
    ] = await Promise.all([
      PartnerModel.countDocuments({ isDeleted: false }).catch(() => 0),
      PartnerModel.countDocuments({ approvalStatus: 'pending', isDeleted: false }).catch(() => 0),
      PartnerModel.countDocuments({ approvalStatus: 'approved', isDeleted: false }).catch(() => 0),
      PartnerModel.countDocuments({ approvalStatus: 'rejected', isDeleted: false }).catch(() => 0),
      PartnerModel.countDocuments({ isOnline: true, isBlocked: false, isDeleted: false }).catch(() => 0),
      PartnerModel.countDocuments({ isBlocked: true, isDeleted: false }).catch(() => 0),
      PartnerModel.aggregate([
        { $match: { isDeleted: false } },
        {
          $group: {
            _id: { $ifNull: ['$deliveryMode', { $ifNull: ['$vehicleType', 'bicycle'] }] },
            count: { $sum: 1 },
          },
        },
      ]).catch(() => []),
    ]);

    const deliveryModes: Record<string, number> = {};
    (modeAggregation || []).forEach((m: any) => {
      if (m._id) {
        deliveryModes[String(m._id).toLowerCase()] = m.count;
      }
    });

    return {
      total_partners: totalPartners,
      pending_verifications: pendingCount,
      approved_partners: approvedCount,
      rejected_partners: rejectedCount,
      online_partners: onlineCount,
      blocked_partners: blockedCount,
      delivery_mode_breakdown: deliveryModes,
    };
  },

  async exportPartnersCsv(): Promise<string> {
    const PartnerModel = getPartnerModel();
    const partners = await PartnerModel.find({ isDeleted: false })
      .sort({ createdAt: -1 })
      .limit(1000);

    const headers = [
      'Partner ID',
      'Name',
      'Email',
      'Phone',
      'Delivery Mode',
      'Approval Status',
      'KYC Status',
      'Is Online',
      'Is Blocked',
      'Wallet Balance',
      'Total Deliveries',
      'Rating',
      'College',
      'Created At',
    ];

    const escapeCsv = (val: any) => {
      if (val === null || val === undefined) return '';
      const str = String(val);
      if (str.includes(',') || str.includes('"') || str.includes('\n')) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return str;
    };

    const rows = partners.map((p) => [
      p.partnerId || p._id.toString(),
      p.name,
      p.email,
      p.phone,
      p.deliveryMode || p.vehicleType || 'bicycle',
      p.approvalStatus,
      p.kycStatus,
      p.isOnline ? 'YES' : 'NO',
      p.isBlocked ? 'YES' : 'NO',
      p.walletBalance || 0,
      p.totalDeliveries || 0,
      p.rating || 5.0,
      p.collegeName || '',
      p.createdAt ? new Date(p.createdAt).toISOString() : '',
    ]);

    return [
      headers.join(','),
      ...rows.map((r) => r.map(escapeCsv).join(',')),
    ].join('\n');
  },
};
