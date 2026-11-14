import { getUserModel } from '../models/User';
import { getPartnerModel } from '../models/Partner';
import { getProductModel } from '../models/Product';
import { getOrderModel } from '../models/Order';
import { getWithdrawalRequestModel } from '../models/WithdrawalRequest';
import { getSupportTicketModel } from '../models/SupportTicket';
import { cacheService } from '../config/redis';
import { mapplsService } from './mapplsService';

export const dashboardService = {
  async getDashboardData(): Promise<any> {
    const cacheKey = 'admin:dashboard:summary';
    const cached = await cacheService.get(cacheKey);
    if (cached) {
      try {
        return JSON.parse(cached);
      } catch {
        // Continue to fresh calculation
      }
    }

    const UserModel = getUserModel();
    const PartnerModel = getPartnerModel();
    const ProductModel = getProductModel();
    const OrderModel = getOrderModel();
    const WithdrawalModel = getWithdrawalRequestModel();
    const SupportTicketModel = getSupportTicketModel();

    const [
      totalUsers,
      totalPartners,
      onlinePartners,
      totalProducts,
      totalOrders,
      pendingOrders,
      deliveredOrders,
      revenueStats,
      pendingWithdrawals,
      openSupportTickets,
      recentOrders,
    ] = await Promise.all([
      UserModel.countDocuments().catch(() => 0),
      PartnerModel.countDocuments({ isDeleted: false }).catch(() => 0),
      PartnerModel.countDocuments({ isOnline: true, isBlocked: false, isDeleted: false }).catch(() => 0),
      ProductModel.countDocuments().catch(() => 0),
      OrderModel.countDocuments().catch(() => 0),
      OrderModel.countDocuments({ status: { $in: ['pending', 'ringing', 'accepted', 'assigned'] } }).catch(() => 0),
      OrderModel.countDocuments({ status: 'delivered' }).catch(() => 0),
      OrderModel.aggregate([
        {
          $group: {
            _id: null,
            totalGmv: { $sum: '$total_amount' },
            totalDeliveryFee: { $sum: '$delivery_fee' },
          },
        },
      ]).catch(() => []),
      WithdrawalModel.countDocuments({ status: 'pending' }).catch(() => 0),
      SupportTicketModel.countDocuments({ status: { $in: ['pending', 'in_progress'] } }).catch(() => 0),
      OrderModel.find()
        .sort({ createdAt: -1 })
        .limit(10)
        .lean()
        .catch(() => []),
    ]);

    const totalGmv = revenueStats[0]?.totalGmv || 0;
    const totalDeliveryFees = revenueStats[0]?.totalDeliveryFee || 0;
    const platformCommission = Math.round(totalGmv * 0.1); // 10% platform revenue cut

    // Safe mathematical ratio metrics (guarded against division by zero)
    const fulfillmentRate = totalOrders > 0 ? Math.round((deliveredOrders / totalOrders) * 100) : 0;
    const activeFleetRatio = totalPartners > 0 ? Math.round((onlinePartners / totalPartners) * 100) : 0;
    const averageOrderValue = totalOrders > 0 ? Math.round(totalGmv / totalOrders) : 0;

    const overview = {
      total_users: totalUsers,
      total_partners: totalPartners,
      active_online_partners: onlinePartners,
      online_partners: onlinePartners,
      total_products: totalProducts,
      total_orders: totalOrders,
      pending_orders: pendingOrders,
      delivered_orders: deliveredOrders,
      total_gmv: totalGmv,
      total_revenue: totalGmv,
      total_platform_revenue: platformCommission,
      total_delivery_fees: totalDeliveryFees,
      pending_withdrawals: pendingWithdrawals,
      open_support_tickets: openSupportTickets,
      fulfillment_rate: fulfillmentRate,
      active_fleet_ratio: activeFleetRatio,
      average_order_value: averageOrderValue,
    };

    const formattedRecentOrders = (recentOrders || []).map((o: any) => ({
      id: o._id ? o._id.toString() : o.order_id,
      order_id: o.order_id,
      customer_id: o.customer_id || o.user_id,
      customer_name: o.customer_name || 'Customer',
      customer_phone: o.customer_phone || '',
      partner_id: o.partner_id || null,
      partner_name: o.partner_name || null,
      order_type: o.order_type || 'product_order',
      status: o.status,
      items: o.items || [],
      total_amount: o.total_amount,
      payment_method: o.payment_method || 'upi',
      delivery_address: o.delivery_address || '',
      created_at: o.createdAt || o.created_at,
    }));

    const result = {
      ...overview,
      overview,
      recent_orders: formattedRecentOrders,
    };

    // Cache summary for 15 seconds to prevent hammering databases
    await cacheService.set(cacheKey, JSON.stringify(result), 15);

    return result;
  },

  /**
   * Real-time GPS location feed powered by Mappls (MapmyIndia).
   * Streams live coordinates, heading, speed and trips for both Users and Delivery Partners.
   */
  async getMapFeed(): Promise<any> {
    const feed = await mapplsService.getLiveMapFeed();

    return {
      mappls: feed.mappls,
      partners: feed.partners.map((p) => ({
        id: p.id,
        partner_id: p.id,
        name: p.name,
        phone: p.phone,
        vehicle: p.deliveryMode || 'bike',
        deliveryMode: p.deliveryMode || 'bike',
        coordinates: p.coordinates,
        latitude: p.latitude,
        longitude: p.longitude,
        speed: p.speed,
        heading: p.heading,
        batteryLevel: p.batteryLevel,
        status: p.status,
        active_order_id: p.activeOrderId,
        last_updated: p.lastUpdated,
      })),
      users: feed.users,
      active_trips: feed.active_trips,
      active_orders: feed.active_trips.map((t) => ({
        order_id: t.orderId,
        partner_id: t.partnerId,
        partner_name: t.partnerName,
        user_name: t.userName,
        delivery_address: t.deliveryAddress,
        status: t.status,
        estimated_distance: t.estimatedDistanceMeters,
        estimated_duration: t.estimatedDurationSeconds,
      })),
      total_online_partners: feed.total_online_partners,
      total_active_users: feed.total_active_users,
    };
  },

  async getGrowthAnalytics(): Promise<any> {
    const UserModel = getUserModel();
    const PartnerModel = getPartnerModel();

    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

    const [userGrowth, partnerGrowth] = await Promise.all([
      UserModel.aggregate([
        { $match: { createdAt: { $gte: thirtyDaysAgo } } },
        {
          $group: {
            _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
            count: { $sum: 1 },
          },
        },
        { $sort: { _id: 1 } },
      ]).catch(() => []),
      PartnerModel.aggregate([
        { $match: { createdAt: { $gte: thirtyDaysAgo } } },
        {
          $group: {
            _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
            count: { $sum: 1 },
          },
        },
        { $sort: { _id: 1 } },
      ]).catch(() => []),
    ]);

    return {
      user_growth: userGrowth.map((g) => ({ date: g._id, new_users: g.count })),
      partner_growth: partnerGrowth.map((g) => ({ date: g._id, new_partners: g.count })),
    };
  },

  async getTrafficAnalytics(): Promise<any> {
    const OrderModel = getOrderModel();

    const [orderTypeBreakdown, hourlyAggregation] = await Promise.all([
      OrderModel.aggregate([
        {
          $group: {
            _id: '$order_type',
            count: { $sum: 1 },
            totalValue: { $sum: '$total_amount' },
          },
        },
      ]).catch(() => []),

      OrderModel.aggregate([
        {
          $project: {
            hour: { $hour: '$createdAt' },
          },
        },
        {
          $group: {
            _id: '$hour',
            orders: { $sum: 1 },
          },
        },
      ]).catch(() => []),
    ]);

    const hourMap = new Map<number, number>();
    for (const h of hourlyAggregation) {
      if (typeof h._id === 'number') {
        hourMap.set(h._id, h.orders);
      }
    }

    const intervals = [8, 10, 12, 14, 16, 18, 20, 22];
    const hourly_distribution = intervals.map((hour) => {
      const padded = hour.toString().padStart(2, '0') + ':00';
      const count = (hourMap.get(hour) || 0) + (hourMap.get(hour + 1) || 0);
      return { hour: padded, orders: count };
    });

    return {
      order_types: orderTypeBreakdown.map((b) => ({
        type: b._id || 'product_order',
        count: b.count,
        volume: b.totalValue,
      })),
      hourly_distribution,
    };
  },
};
