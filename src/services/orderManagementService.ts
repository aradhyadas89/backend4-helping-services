import { getOrderModel } from '../models/Order';
import { getPartnerModel } from '../models/Partner';
import { NotFoundException, BadRequestException } from '../middlewares/errorHandler';
import { adminWsGateway } from '../websocket/adminWebSocket';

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

  async assignPartner(orderId: string, partnerId: string): Promise<any> {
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

    if (partner.isBlocked) {
      throw new BadRequestException('Cannot assign order to a blocked partner account');
    }

    order.partner_id = partner.partnerId || partner._id.toString();
    order.partner_name = partner.name;
    order.partner_phone = partner.phone;
    order.status = 'assigned';
    await order.save();

    adminWsGateway.broadcast('order_assigned', {
      order_id: order.order_id,
      partner_id: order.partner_id,
      partner_name: order.partner_name,
      status: order.status,
    });

    return order.toJSON();
  },

  async cancelOrder(orderId: string, reason?: string): Promise<any> {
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

    return order.toJSON();
  },
};
