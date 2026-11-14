import { getOrderModel } from '../models/Order';
import { getPartnerModel } from '../models/Partner';
import { NotFoundException, BadRequestException } from '../middlewares/errorHandler';
import { adminWsGateway } from '../websocket/adminWebSocket';
import { auditLogService } from './auditLogService';

export const orderManagementService = {
  async getOrders(params: {
    status?: string;
    order_type?: string;
    limit?: number;
    skip?: number;
  }): Promise<any[]> {
    const OrderModel = getOrderModel();
    const query: any = {};

    if (params.status && params.status !== 'all') {
      query.status = params.status;
    }

    if (params.order_type && params.order_type !== 'all') {
      query.order_type = params.order_type;
    }

    const limit = Math.min(params.limit || 50, 200);
    const skip = params.skip || 0;

    const orders = await OrderModel.find(query)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit);

    return orders.map((o) => o.toJSON());
  },

  async getOrderById(orderId: string): Promise<any> {
    const OrderModel = getOrderModel();

    let order = null;
    if (orderId.match(/^[0-9a-fA-F]{24}$/)) {
      order = await OrderModel.findById(orderId);
    }
    if (!order) {
      order = await OrderModel.findOne({ order_id: orderId });
    }

    if (!order) {
      throw new NotFoundException(`Order not found: ${orderId}`);
    }

    return order.toJSON();
  },

  /**
   * Forces order assignment to a designated delivery partner with strict validation.
   * Prevents assigning unapproved/blocked partners or modifying completed/cancelled orders.
   */
  async assignPartner(
    orderId: string,
    partnerId: string,
    adminEmail = 'helpingservicesteam@gmail.com'
  ): Promise<any> {
    const OrderModel = getOrderModel();
    const PartnerModel = getPartnerModel();

    let order = null;
    if (orderId.match(/^[0-9a-fA-F]{24}$/)) {
      order = await OrderModel.findById(orderId);
    }
    if (!order) {
      order = await OrderModel.findOne({ order_id: orderId });
    }

    if (!order) {
      throw new NotFoundException(`Order not found: ${orderId}`);
    }

    // Terminal State Protection
    if (['delivered', 'cancelled'].includes(order.status)) {
      throw new BadRequestException(
        `Cannot reassign order: target order is already in terminal state '${order.status}'`
      );
    }

    let partner = null;
    if (partnerId.match(/^[0-9a-fA-F]{24}$/)) {
      partner = await PartnerModel.findById(partnerId);
    }
    if (!partner) {
      partner = await PartnerModel.findOne({
        $or: [{ partnerId }, { userId: partnerId }],
      });
    }

    if (!partner) {
      throw new NotFoundException(`Partner not found: ${partnerId}`);
    }

    if (partner.approvalStatus !== 'approved') {
      throw new BadRequestException('Cannot assign order to a partner whose KYC application is not approved');
    }

    if (partner.isBlocked) {
      throw new BadRequestException('Cannot assign order to a blocked partner account');
    }

    const previousPartnerId = order.partner_id;
    order.partner_id = partner.partnerId || partner._id.toString();
    order.partner_name = partner.name;
    order.partner_phone = partner.phone;
    order.status = 'assigned';
    await order.save();

    // Broadcast real-time assignment update
    adminWsGateway.broadcast('order_assigned', {
      order_id: order.order_id,
      partner_id: order.partner_id,
      partner_name: order.partner_name,
      previous_partner_id: previousPartnerId,
      status: order.status,
    });

    // Record Immutable Audit Log
    await auditLogService.recordAction({
      adminEmail,
      action: 'REASSIGN_ORDER',
      resourceType: 'order',
      resourceId: order.order_id,
      details: {
        partnerId: order.partner_id,
        partnerName: order.partner_name,
        previousPartnerId,
      },
    });

    return order.toJSON();
  },

  /**
   * Unilateral administrative order cancellation with terminal validation and audit trail.
   */
  async cancelOrder(
    orderId: string,
    reason?: string,
    adminEmail = 'helpingservicesteam@gmail.com'
  ): Promise<any> {
    const OrderModel = getOrderModel();

    let order = null;
    if (orderId.match(/^[0-9a-fA-F]{24}$/)) {
      order = await OrderModel.findById(orderId);
    }
    if (!order) {
      order = await OrderModel.findOne({ order_id: orderId });
    }

    if (!order) {
      throw new NotFoundException(`Order not found: ${orderId}`);
    }

    if (order.status === 'delivered') {
      throw new BadRequestException('Cannot cancel an order that has already been delivered');
    }

    if (order.status === 'cancelled') {
      return order.toJSON(); // Idempotent return
    }

    order.status = 'cancelled';
    if (reason) {
      order.special_instructions = order.special_instructions
        ? `${order.special_instructions} | Cancelled by Admin: ${reason}`
        : `Cancelled by Admin: ${reason}`;
    }
    await order.save();

    adminWsGateway.broadcast('order_cancelled', {
      order_id: order.order_id,
      status: 'cancelled',
      reason,
    });

    // Record Immutable Audit Log
    await auditLogService.recordAction({
      adminEmail,
      action: 'CANCEL_ORDER',
      resourceType: 'order',
      resourceId: order.order_id,
      details: { reason: reason || 'Administrative Cancellation' },
    });

    return order.toJSON();
  },

  /**
   * Administrative status transition override with validation and real-time broadcast.
   */
  async updateOrderStatus(
    orderId: string,
    status: string,
    notes?: string,
    adminEmail = 'helpingservicesteam@gmail.com'
  ): Promise<any> {
    const OrderModel = getOrderModel();

    let order = null;
    if (orderId.match(/^[0-9a-fA-F]{24}$/)) {
      order = await OrderModel.findById(orderId);
    }
    if (!order) {
      order = await OrderModel.findOne({ order_id: orderId });
    }

    if (!order) {
      throw new NotFoundException(`Order not found: ${orderId}`);
    }

    // Guard against reversing delivered orders
    if (order.status === 'delivered' && status !== 'delivered') {
      throw new BadRequestException('Cannot change status of an order that has already been delivered');
    }

    const previousStatus = order.status;
    const finalStatus = status === 'dispatched' ? 'out_for_delivery' : status;
    order.status = finalStatus as any;

    if (notes) {
      order.special_instructions = order.special_instructions
        ? `${order.special_instructions} | Admin Note: ${notes}`
        : `Admin Note: ${notes}`;
    }

    await order.save();

    // Broadcast WebSocket event
    adminWsGateway.broadcast('order_status_updated', {
      order_id: order.order_id,
      status: order.status,
      previous_status: previousStatus,
      notes,
    });

    // Record Immutable Audit Log
    await auditLogService.recordAction({
      adminEmail,
      action: 'UPDATE_ORDER_STATUS',
      resourceType: 'order',
      resourceId: order.order_id,
      details: {
        previousStatus,
        newStatus: order.status,
        notes: notes || 'Administrative override',
      },
    });

    return order.toJSON();
  },

  /**
   * Aggregated order metrics, revenue and volume analytics.
   */
  async getOrderStats(): Promise<any> {
    const OrderModel = getOrderModel();

    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    const [
      totalOrders,
      statusAggregation,
      typeAggregation,
      financialAggregation,
      todayCount,
    ] = await Promise.all([
      OrderModel.countDocuments().catch(() => 0),
      OrderModel.aggregate([
        {
          $group: {
            _id: '$status',
            count: { $sum: 1 },
          },
        },
      ]).catch(() => []),
      OrderModel.aggregate([
        {
          $group: {
            _id: '$order_type',
            count: { $sum: 1 },
          },
        },
      ]).catch(() => []),
      OrderModel.aggregate([
        {
          $group: {
            _id: null,
            totalGmv: { $sum: '$total_amount' },
            totalDeliveryFee: { $sum: '$delivery_fee' },
          },
        },
      ]).catch(() => []),
      OrderModel.countDocuments({ createdAt: { $gte: startOfToday } }).catch(() => 0),
    ]);

    const statusBreakdown: Record<string, number> = {
      pending: 0,
      ringing: 0,
      accepted: 0,
      assigned: 0,
      document_picked_up: 0,
      out_for_delivery: 0,
      delivered: 0,
      cancelled: 0,
    };
    (statusAggregation || []).forEach((s: any) => {
      if (s._id) statusBreakdown[s._id] = s.count;
    });

    const typeBreakdown: Record<string, number> = {
      product_order: 0,
      print_service: 0,
      porter_service: 0,
      assignment_writer: 0,
    };
    (typeAggregation || []).forEach((t: any) => {
      if (t._id) typeBreakdown[t._id] = t.count;
    });

    const totalGmv = financialAggregation[0]?.totalGmv || 0;
    const totalDeliveryFees = financialAggregation[0]?.totalDeliveryFee || 0;

    return {
      total_orders: totalOrders,
      orders_today: todayCount,
      total_gmv: totalGmv,
      total_delivery_fees: totalDeliveryFees,
      status_breakdown: statusBreakdown,
      type_breakdown: typeBreakdown,
    };
  },
};
