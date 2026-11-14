import axios from 'axios';
import { env } from '../config/env';
import { logger } from '../config/logger';
import { getPartnerModel } from '../models/Partner';
import { getOrderModel } from '../models/Order';
import { getUserModel } from '../models/User';

export interface MapplsTrackedEntity {
  id: string;
  name: string;
  role: 'partner' | 'user';
  phone?: string;
  coordinates: [number, number]; // [lng, lat] GeoJSON format
  latitude: number;
  longitude: number;
  address?: string;
  deliveryMode?: string;
  speed?: number;
  heading?: number;
  batteryLevel?: number;
  activeOrderId?: string;
  status: 'online' | 'busy' | 'offline' | 'delivering' | 'waiting_delivery';
  lastUpdated: string | Date;
}

export interface MapplsActiveTrip {
  orderId: string;
  partnerId: string;
  partnerName: string;
  partnerCoordinates: [number, number];
  userId: string;
  userName: string;
  userCoordinates: [number, number];
  deliveryAddress: string;
  status: string;
  estimatedDistanceMeters?: number;
  estimatedDurationSeconds?: number;
}

export interface MapplsReverseGeocodeResult {
  formattedAddress: string;
  locality?: string;
  district?: string;
  city?: string;
  state?: string;
  pincode?: string;
}

export interface MapplsEtaResult {
  distanceMeters: number;
  distanceKm: string;
  durationSeconds: number;
  durationFormatted: string;
}

/**
 * MapplsService (MapmyIndia Geospatial Engine)
 * Orchestrates real-time GPS tracking for delivery partners and customer users,
 * distance matrix computations, and live map feeds for the Admin Panel.
 */
class MapplsService {
  private readonly apiKey = env.MAPPLS_API_KEY;
  private readonly baseUrl = 'https://apis.mappls.com/advancedmaps/v1';
  private readonly localTelemetryMap = new Map<string, any>();

  /**
   * Records an immediate in-memory telemetry ping so the live map feed updates in sub-milliseconds
   */
  recordLocalPing(ping: {
    userId: string;
    latitude: number;
    longitude: number;
    speedKmph?: number;
    heading?: number;
    batteryLevel?: number;
    lastPingAt?: Date;
  }): void {
    this.localTelemetryMap.set(ping.userId, {
      ...ping,
      lastPingAt: ping.lastPingAt || new Date(),
    });
  }

  /**
   * Returns Mappls Map SDK configuration for frontend rendering
   */
  getMapplsConfig(): {
    apiKey: string;
    sdkUrl: string;
    style: string;
    defaultCenter: [number, number]; // [lat, lng]
    zoom: number;
    pollIntervalMs: number;
  } {
    return {
      apiKey: this.apiKey,
      sdkUrl: `https://apis.mappls.com/advancedmaps/api/${this.apiKey}/map_sdk?layer=vector&v=3.0`,
      style: 'standard',
      defaultCenter: [22.3149, 87.3105], // IIT Kharagpur / Campus Hub
      zoom: 15,
      pollIntervalMs: 3000,
    };
  }

  /**
   * Reverse Geocodes coordinates [lat, lng] into an address via Mappls API
   */
  async reverseGeocode(latitude: number, longitude: number): Promise<MapplsReverseGeocodeResult> {
    try {
      const url = `${this.baseUrl}/${this.apiKey}/rev_geocode?lat=${latitude}&lng=${longitude}`;
      const response = await axios.get(url, { timeout: 3000 });

      if (response.data && response.data.results && response.data.results.length > 0) {
        const item = response.data.results[0];
        return {
          formattedAddress: item.formatted_address || `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`,
          locality: item.locality || item.subLocality,
          district: item.district,
          city: item.city,
          state: item.state,
          pincode: item.pincode,
        };
      }
    } catch (error: any) {
      logger.debug(`[MapplsService] Reverse geocode lookup note: ${error.message}`);
    }

    // Heuristic campus fallback
    return {
      formattedAddress: `Campus Geopoint (${latitude.toFixed(5)}, ${longitude.toFixed(5)})`,
      city: 'Campus Hub',
    };
  }

  /**
   * Computes driving/riding distance and ETA between partner and user
   */
  async calculateDistanceAndEta(
    originLat: number,
    originLng: number,
    destLat: number,
    destLng: number
  ): Promise<MapplsEtaResult> {
    try {
      // Mappls Distance Matrix API
      const url = `${this.baseUrl}/${this.apiKey}/distance_matrix/driving/${originLng},${originLat};${destLng},${destLat}`;
      const response = await axios.get(url, { timeout: 3500 });

      if (response.data?.results?.distances?.[0]?.[1] !== undefined) {
        const distanceMeters = Math.round(response.data.results.distances[0][1]);
        const durationSeconds = Math.round(response.data.results.durations?.[0]?.[1] || (distanceMeters / 6.94)); // default ~25km/h

        const minutes = Math.ceil(durationSeconds / 60);
        return {
          distanceMeters,
          distanceKm: (distanceMeters / 1000).toFixed(2) + ' km',
          durationSeconds,
          durationFormatted: `${minutes} mins`,
        };
      }
    } catch (error: any) {
      logger.debug(`[MapplsService] Routing distance fallback: ${error.message}`);
    }

    // Haversine fallback calculation
    const R = 6371e3; // Earth radius in meters
    const phi1 = (originLat * Math.PI) / 180;
    const phi2 = (destLat * Math.PI) / 180;
    const deltaPhi = ((destLat - originLat) * Math.PI) / 180;
    const deltaLambda = ((destLng - originLng) * Math.PI) / 180;

    const a =
      Math.sin(deltaPhi / 2) * Math.sin(deltaPhi / 2) +
      Math.cos(phi1) * Math.cos(phi2) * Math.sin(deltaLambda / 2) * Math.sin(deltaLambda / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    const distanceMeters = Math.round(R * c);

    // Estimate speed @ 20 km/h (5.55 m/s) on campus
    const durationSeconds = Math.round(distanceMeters / 5.55);
    const minutes = Math.max(1, Math.ceil(durationSeconds / 60));

    return {
      distanceMeters,
      distanceKm: (distanceMeters / 1000).toFixed(2) + ' km',
      durationSeconds,
      durationFormatted: `${minutes} mins`,
    };
  }

  /**
   * Fetches real-time GPS tracking feed of both Users and Delivery Partners.
   * Merges database state with live telemetry streams from Telemetry Sub-Backend (Port 8001).
   */
  async getLiveMapFeed(): Promise<{
    mappls: ReturnType<MapplsService['getMapplsConfig']>;
    partners: MapplsTrackedEntity[];
    users: MapplsTrackedEntity[];
    active_trips: MapplsActiveTrip[];
    total_online_partners: number;
    total_active_users: number;
  }> {
    const PartnerModel = getPartnerModel();
    const OrderModel = getOrderModel();
    const UserModel = getUserModel();

    // 1. Fetch live partners and active orders from Database 2
    const [onlinePartners, activeOrders] = await Promise.all([
      PartnerModel.find({
        isOnline: true,
        isBlocked: false,
        isDeleted: false,
      })
        .select('name partnerId phone currentLocation deliveryMode rating')
        .lean()
        .catch(() => []),

      OrderModel.find({
        status: { $in: ['ringing', 'assigned', 'document_picked_up', 'out_for_delivery'] },
      })
        .select('order_id status partner_id user_id customer_id customer_name customer_phone delivery_address items total_amount')
        .limit(50)
        .lean()
        .catch(() => []),
    ]);

    // 2. Fetch associated users for active orders from Database 1
    const activeCustomerIds = activeOrders
      .map((o) => (o.user_id || o.customer_id) as string | undefined)
      .filter((id): id is string => typeof id === 'string' && /^[0-9a-fA-F]{24}$/.test(id));

    const activeUsersFromDb = activeCustomerIds.length > 0
      ? await UserModel.find({ _id: { $in: activeCustomerIds } })
          .select('name email mobile phone college address')
          .lean()
          .catch(() => [])
      : [];

    const userMap = new Map<string, any>();
    for (const u of activeUsersFromDb) {
      userMap.set((u as any)._id.toString(), u);
    }

    // 3. Optional: Poll Telemetry Sub-Backend (backend2 on port 8001) for live streaming telemetry
    let telemetryPositions: any[] = [];
    try {
      const telemetryRes = await axios.get(
        `${env.TELEMETRY_SUB_BACKEND_URL}/api/v1/locations/live?maxAgeMinutes=10`,
        {
          headers: { 'x-admin-sub-backend-secret': env.ADMIN_SUB_BACKEND_SECRET },
          timeout: 1000,
        }
      );
      if (telemetryRes.data?.data && Array.isArray(telemetryRes.data.data)) {
        telemetryPositions = telemetryRes.data.data;
      }
    } catch {
      // Telemetry sub-backend can be idle or starting up; graceful fallback
    }

    const telemetryMap = new Map<string, any>();
    for (const pos of telemetryPositions) {
      if (pos.userId) telemetryMap.set(pos.userId, pos);
    }
    // Overlay real-time local live pings recorded in this sub-backend
    for (const [key, val] of this.localTelemetryMap.entries()) {
      telemetryMap.set(key, val);
    }

    // 4. Transform Partners
    const trackedPartners: MapplsTrackedEntity[] = onlinePartners.map((p: any) => {
      const partnerKey = p.partnerId || p._id?.toString();
      const telemetry = telemetryMap.get(partnerKey) || telemetryMap.get(p._id?.toString());

      const lng = telemetry?.longitude ?? p.currentLocation?.coordinates?.[0] ?? 87.3105;
      const lat = telemetry?.latitude ?? p.currentLocation?.coordinates?.[1] ?? 22.3149;

      const activeOrder = activeOrders.find(
        (o) => o.partner_id === p.partnerId || o.partner_id === p._id?.toString()
      );

      return {
        id: p._id?.toString() || p.partnerId,
        name: p.name,
        role: 'partner',
        phone: p.phone,
        coordinates: [lng, lat],
        latitude: lat,
        longitude: lng,
        deliveryMode: p.deliveryMode || 'bike',
        speed: telemetry?.speedKmph ?? 0,
        heading: telemetry?.heading ?? 0,
        batteryLevel: telemetry?.batteryLevel ?? 85,
        activeOrderId: activeOrder?.order_id,
        status: activeOrder ? 'delivering' : 'online',
        lastUpdated: telemetry?.lastPingAt || p.currentLocation?.lastUpdated || new Date(),
      };
    });

    // 5. Transform Users
    const trackedUsers: MapplsTrackedEntity[] = activeOrders.map((ord: any, index: number) => {
      const customer = userMap.get(ord.user_id) || userMap.get(ord.customer_id);
      const userTelemetry = telemetryMap.get(ord.user_id) || telemetryMap.get(ord.customer_id);

      // Default user coordinates offset slightly around campus center if not streaming GPS
      const latOffset = (index % 5) * 0.002 - 0.004;
      const lngOffset = (index % 4) * 0.002 - 0.003;
      const defaultUserLat = 22.3149 + latOffset;
      const defaultUserLng = 87.3105 + lngOffset;

      const lat = userTelemetry?.latitude ?? defaultUserLat;
      const lng = userTelemetry?.longitude ?? defaultUserLng;

      return {
        id: ord.user_id || ord.customer_id || `user-order-${ord.order_id}`,
        name: customer?.name || ord.customer_name || 'Customer',
        role: 'user',
        phone: customer?.mobile || customer?.phone || ord.customer_phone,
        coordinates: [lng, lat],
        latitude: lat,
        longitude: lng,
        address: ord.delivery_address || customer?.address || 'Campus Residence',
        activeOrderId: ord.order_id,
        status: 'waiting_delivery',
        lastUpdated: userTelemetry?.lastPingAt || new Date(),
      };
    });

    // 6. Assemble Active Connected Trips (Partner -> Customer Polyline pairs)
    const activeTrips: MapplsActiveTrip[] = [];
    for (const ord of activeOrders) {
      const partner = trackedPartners.find((p) => p.activeOrderId === ord.order_id || p.id === ord.partner_id);
      const user = trackedUsers.find((u) => u.activeOrderId === ord.order_id);

      if (partner && user) {
        const eta = this.calculateDistanceAndEtaSync(partner.latitude, partner.longitude, user.latitude, user.longitude);
        activeTrips.push({
          orderId: ord.order_id,
          partnerId: partner.id,
          partnerName: partner.name,
          partnerCoordinates: partner.coordinates,
          userId: user.id,
          userName: user.name,
          userCoordinates: user.coordinates,
          deliveryAddress: ord.delivery_address || 'Campus Location',
          status: ord.status,
          estimatedDistanceMeters: eta.distanceMeters,
          estimatedDurationSeconds: eta.durationSeconds,
        });
      }
    }

    return {
      mappls: this.getMapplsConfig(),
      partners: trackedPartners,
      users: trackedUsers,
      active_trips: activeTrips,
      total_online_partners: trackedPartners.length,
      total_active_users: trackedUsers.length,
    };
  }

  private calculateDistanceAndEtaSync(
    lat1: number,
    lon1: number,
    lat2: number,
    lon2: number
  ): { distanceMeters: number; durationSeconds: number } {
    const R = 6371e3;
    const phi1 = (lat1 * Math.PI) / 180;
    const phi2 = (lat2 * Math.PI) / 180;
    const deltaPhi = ((lat2 - lat1) * Math.PI) / 180;
    const deltaLambda = ((lon2 - lon1) * Math.PI) / 180;

    const a =
      Math.sin(deltaPhi / 2) * Math.sin(deltaPhi / 2) +
      Math.cos(phi1) * Math.cos(phi2) * Math.sin(deltaLambda / 2) * Math.sin(deltaLambda / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    const distanceMeters = Math.round(R * c);
    const durationSeconds = Math.max(60, Math.round(distanceMeters / 5.55));

    return { distanceMeters, durationSeconds };
  }
}

export const mapplsService = new MapplsService();
