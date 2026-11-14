import { getOrderModel, IOrder } from '../models/Order';
import { getUserModel } from '../models/User';
import { getProductModel } from '../models/Product';
import { getPartnerModel } from '../models/Partner';
import { getPartnerWalletModel } from '../models/PartnerWallet';
import { getAdminGovernanceDb, getAdminOperationsDb } from '../config/database';
import { logger } from '../config/logger';
import { NotFoundException } from '../middlewares/errorHandler';

export interface IEnrichedAdminOrder {
  order: any;
  customerProfile?: {
    id: string;
    name: string;
    email: string;
    phone?: string;
    college?: string;
    address?: string;
    isVerified?: boolean;
    is_active?: boolean;
  } | null;
  hydratedProducts: Array<{
    productId: string;
    name: string;
    category: string;
    catalogPrice: number;
    currentStock: number;
    isAvailable: boolean;
    imageUrl?: string;
  }>;
}

export interface IEnrichedPartnerDossier {
  partner: any;
  associatedUserAccount?: {
    id: string;
    name: string;
    email: string;
    college?: string;
    isVerified?: boolean;
  } | null;
  walletSummary?: {
    balance: number;
    totalEarned: number;
    pendingWithdrawals: number;
    totalWithdrawn: number;
  } | null;
}

/**
 * CrossDatabaseBridgeService
 * Orchestrates cross-database joins, referential hydration and integrity checks between:
 * - Database 1: Admin Governance & Catalog DB (helping_sub4_admin_governance)
 * - Database 2: Admin Operations & Fleet DB (helping_sub4_admin_operations)
 */
export class CrossDatabaseBridgeService {
  /**
   * Hydrates an Order (Database 2) with Customer profile (Database 1) & Products catalog details (Database 1)
   */
  async getEnrichedOrder(orderId: string): Promise<IEnrichedAdminOrder> {
    const OrderModel = getOrderModel();       // Database 2
    const UserModel = getUserModel();         // Database 1
    const ProductModel = getProductModel();   // Database 1

    let order = null;
    if (orderId.match(/^[0-9a-fA-F]{24}$/)) {
      order = await OrderModel.findById(orderId);
    }
    if (!order) {
      order = await OrderModel.findOne({ order_id: orderId });
    }

    if (!order) {
      throw new NotFoundException(`Order not found for bridge hydration: ${orderId}`);
    }

    const customerLookupId = order.user_id || order.customer_id;
    const productItemIds = (order.items || [])
      .map((item) => item.product_id)
      .filter((id): id is string => Boolean(id));

    // Parallel cross-database queries across Database 1
    const [customerUser, catalogProducts] = await Promise.all([
      customerLookupId
        ? UserModel.findOne({
            $or: [
              { _id: customerLookupId.match(/^[0-9a-fA-F]{24}$/) ? customerLookupId : null },
              { email: order.customer_email },
              { mobile: order.customer_phone },
              { phone: order.customer_phone },
            ],
          }).lean().catch(() => null)
        : null,

      productItemIds.length > 0
        ? ProductModel.find({
            $or: [
              { _id: { $in: productItemIds.filter((id) => id.match(/^[0-9a-fA-F]{24}$/)) } },
              { name: { $in: (order.items || []).map((i) => i.name) } },
            ],
          }).lean().catch(() => [])
        : Promise.resolve([]),
    ]);

    const enriched: IEnrichedAdminOrder = {
      order: order.toJSON(),
      customerProfile: customerUser
        ? {
            id: (customerUser as any)._id?.toString() || '',
            name: customerUser.name,
            email: customerUser.email,
            phone: customerUser.phone || customerUser.mobile,
            college: customerUser.college || customerUser.collegeName,
            address: customerUser.address || customerUser.currentAddress,
            isVerified: customerUser.isVerified,
            is_active: customerUser.is_active,
          }
        : null,
      hydratedProducts: (catalogProducts || []).map((p: any) => ({
        productId: p._id?.toString() || '',
        name: p.name,
        category: p.category,
        catalogPrice: p.price,
        currentStock: p.stock_quantity ?? p.inventory_count ?? 0,
        isAvailable: p.is_available ?? true,
        imageUrl: p.image_url,
      })),
    };

    logger.debug(`[CrossDbBridge] Successfully hydrated Order ${order.order_id} across Database 1 & Database 2`);
    return enriched;
  }

  /**
   * Batched Cross-Database Hydration Algorithm.
   * Resolves N+1 query performance bottleneck across decoupled clusters by:
   * 1. Querying DB2 for batch of orders
   * 2. Extracting distinct foreign keys (User IDs, Product IDs)
   * 3. Concurrently querying DB1 via $in operators
   * 4. Assembling enriched payloads in O(N) using O(1) hash maps.
   */
  async getEnrichedOrdersBatch(params: {
    status?: string;
    limit?: number;
    skip?: number;
  }): Promise<{
    orders: IEnrichedAdminOrder[];
    total: number;
    limit: number;
    skip: number;
  }> {
    const OrderModel = getOrderModel();
    const UserModel = getUserModel();
    const ProductModel = getProductModel();

    const query: any = {};
    if (params.status && params.status !== 'all') {
      query.status = params.status;
    }

    const limit = Math.min(params.limit || 20, 100);
    const skip = params.skip || 0;

    const [orders, total] = await Promise.all([
      OrderModel.find(query).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      OrderModel.countDocuments(query),
    ]);

    if (orders.length === 0) {
      return { orders: [], total, limit, skip };
    }

    // Collect unique keys for single-roundtrip batch resolution
    const userIds = new Set<string>();
    const userEmails = new Set<string>();
    const productIds = new Set<string>();
    const productNames = new Set<string>();

    for (const ord of orders) {
      if (ord.user_id && ord.user_id.match(/^[0-9a-fA-F]{24}$/)) userIds.add(ord.user_id);
      if (ord.customer_id && ord.customer_id.match(/^[0-9a-fA-F]{24}$/)) userIds.add(ord.customer_id);
      if (ord.customer_email) userEmails.add(ord.customer_email);

      for (const it of ord.items || []) {
        if (it.product_id && it.product_id.match(/^[0-9a-fA-F]{24}$/)) productIds.add(it.product_id);
        if (it.name) productNames.add(it.name);
      }
    }

    // Parallel lookups in Database 1
    const [users, products] = await Promise.all([
      UserModel.find({
        $or: [
          userIds.size > 0 ? { _id: { $in: Array.from(userIds) } } : null,
          userEmails.size > 0 ? { email: { $in: Array.from(userEmails) } } : null,
        ].filter(Boolean) as any[],
      }).lean().catch(() => []),

      ProductModel.find({
        $or: [
          productIds.size > 0 ? { _id: { $in: Array.from(productIds) } } : null,
          productNames.size > 0 ? { name: { $in: Array.from(productNames) } } : null,
        ].filter(Boolean) as any[],
      }).lean().catch(() => []),
    ]);

    // O(1) Lookup Maps
    const userMap = new Map<string, any>();
    for (const u of users) {
      if ((u as any)._id) userMap.set((u as any)._id.toString(), u);
      if (u.email) userMap.set(u.email.toLowerCase(), u);
    }

    const productMap = new Map<string, any>();
    for (const p of products) {
      if ((p as any)._id) productMap.set((p as any)._id.toString(), p);
      if (p.name) productMap.set(p.name, p);
    }

    // Assembly in O(N)
    const enrichedOrders: IEnrichedAdminOrder[] = orders.map((ord) => {
      const customer =
        (ord.user_id && userMap.get(ord.user_id)) ||
        (ord.customer_id && userMap.get(ord.customer_id)) ||
        (ord.customer_email && userMap.get(ord.customer_email.toLowerCase())) ||
        null;

      const hydratedProducts = (ord.items || []).map((it) => {
        const prod =
          (it.product_id && productMap.get(it.product_id)) ||
          productMap.get(it.name) ||
          null;

        return {
          productId: prod ? (prod as any)._id.toString() : it.product_id || '',
          name: it.name,
          category: prod?.category || 'General',
          catalogPrice: prod?.price ?? it.unit_price ?? 0,
          currentStock: prod?.stock_quantity ?? prod?.inventory_count ?? 0,
          isAvailable: prod?.is_available ?? true,
          imageUrl: prod?.image_url || it.image_url,
        };
      });

      return {
        order: ord,
        customerProfile: customer
          ? {
              id: (customer as any)._id?.toString() || '',
              name: customer.name,
              email: customer.email,
              phone: customer.phone || customer.mobile,
              college: customer.college || customer.collegeName,
              address: customer.address || customer.currentAddress,
              isVerified: customer.isVerified,
              is_active: customer.is_active,
            }
          : null,
        hydratedProducts,
      };
    });

    return { orders: enrichedOrders, total, limit, skip };
  }

  /**
   * Hydrates a Partner (Database 2) with Wallet (Database 2) and Master User Profile (Database 1)
   */
  async getEnrichedPartnerDossier(partnerId: string): Promise<IEnrichedPartnerDossier> {
    const PartnerModel = getPartnerModel();         // Database 2
    const PartnerWalletModel = getPartnerWalletModel(); // Database 2
    const UserModel = getUserModel();               // Database 1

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

    const [userAccount, wallet] = await Promise.all([
      UserModel.findOne({
        $or: [
          { email: partner.email },
          { mobile: partner.phone },
          { phone: partner.phone },
        ],
      }).lean().catch(() => null),

      PartnerWalletModel.findOne({
        partnerId: partner.partnerId || partner._id.toString(),
      }).lean().catch(() => null),
    ]);

    return {
      partner: partner.toJSON(),
      associatedUserAccount: userAccount
        ? {
            id: (userAccount as any)._id?.toString() || '',
            name: userAccount.name,
            email: userAccount.email,
            college: userAccount.college || userAccount.collegeName,
            isVerified: userAccount.isVerified,
          }
        : null,
      walletSummary: wallet
        ? {
            balance: wallet.balance,
            totalEarned: wallet.totalEarned,
            pendingWithdrawals: wallet.pendingWithdrawals,
            totalWithdrawn: wallet.totalWithdrawn,
          }
        : null,
    };
  }

  /**
   * Reports interconnection statistics across both databases
   */
  async getInterconnectedStats(): Promise<any> {
    const govDb = getAdminGovernanceDb();
    const opsDb = getAdminOperationsDb();

    const [govCollections, opsCollections] = await Promise.all([
      govDb.db?.listCollections().toArray().catch(() => []),
      opsDb.db?.listCollections().toArray().catch(() => []),
    ]);

    return {
      database_1_governance: {
        name: govDb.name,
        host: govDb.host || 'Atlas',
        status: govDb.readyState === 1 ? 'connected' : 'disconnected',
        collections: (govCollections || []).map((c) => c.name),
      },
      database_2_operations: {
        name: opsDb.name,
        host: opsDb.host || 'Atlas',
        status: opsDb.readyState === 1 ? 'connected' : 'disconnected',
        collections: (opsCollections || []).map((c) => c.name),
      },
      interconnection: {
        bridge_active: true,
        protocol: 'CrossDatabaseBridgeService (Non-blocking parallel hydration)',
        data_isolation: 'Strict Physical Cluster Separation',
      },
    };
  }
}

export const crossDbBridgeService = new CrossDatabaseBridgeService();
