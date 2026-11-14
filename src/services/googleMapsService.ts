import { env } from '../config/env';
import { logger } from '../config/logger';
import { getUserModel } from '../models/User';
import { getOrderModel } from '../models/Order';
import { NotFoundException } from '../middlewares/errorHandler';

export interface UserLiveLocationData {
  userId: string;
  name: string;
  email: string;
  phone?: string;
  college?: string;
  isOnline: boolean;
  coordinates: [number, number]; // [lng, lat]
  latitude: number;
  longitude: number;
  formattedAddress: string;
  googleMapsEmbedUrl: string;
  googleMapsDirectUrl: string;
  lastUpdated: Date;
  activeOrder?: {
    order_id: string;
    status: string;
    delivery_address: string;
  } | null;
}

export class GoogleMapsService {
  /**
   * Retrieves the configured Google Maps API Key
   */
  getApiKey(): string {
    return env.GOOGLE_MAPS_API_KEY || '';
  }

  /**
   * Generates a Google Maps Embed URL for iframes.
   * Produces an interactive embed centered at the exact latitude/longitude.
   */
  generateEmbedUrl(latitude: number, longitude: number, label?: string): string {
    const query = label ? encodeURIComponent(`${label} (${latitude},${longitude})`) : `${latitude},${longitude}`;
    return `https://maps.google.com/maps?q=${query}&hl=en&z=16&output=embed`;
  }

  /**
   * Generates a direct Google Maps navigational URL
   */
  generateDirectUrl(latitude: number, longitude: number): string {
    return `https://www.google.com/maps/search/?api=1&query=${latitude},${longitude}`;
  }

  /**
   * Generates a Google Maps turn-by-turn route URL between partner and user
   */
  generateDirectionsUrl(
    partnerLat: number,
    partnerLng: number,
    userLat: number,
    userLng: number
  ): string {
    return `https://www.google.com/maps/dir/?api=1&origin=${partnerLat},${partnerLng}&destination=${userLat},${userLng}&travelmode=driving`;
  }

  /**
   * Reverse geocodes [latitude, longitude] to a human-readable street address.
   * Leverages Google Maps Geocoding API with intelligent fallback to prevent runtime failures.
   */
  async reverseGeocode(latitude: number, longitude: number): Promise<string> {
    const apiKey = this.getApiKey();

    if (apiKey) {
      try {
        const response = await fetch(
          `https://maps.googleapis.com/maps/api/geocode/json?latlng=${latitude},${longitude}&key=${apiKey}`,
          { signal: AbortSignal.timeout(4000) }
        );

        if (response.ok) {
          const data = (await response.json()) as any;
          if (data.status === 'OK' && data.results && data.results.length > 0) {
            return data.results[0].formatted_address;
          }
        }
      } catch (err: any) {
        logger.debug(`[GoogleMaps] Reverse geocode lookup failed: ${err.message}`);
      }
    }

    // Graceful fallback coordinate format
    return `Location (${latitude.toFixed(4)}° N, ${longitude.toFixed(4)}° E)`;
  }

  /**
   * Geocodes a textual address to [latitude, longitude] using Google Maps API
   */
  async geocode(address: string): Promise<{ latitude: number; longitude: number; formattedAddress: string } | null> {
    const apiKey = this.getApiKey();
    if (!apiKey || !address) return null;

    try {
      const response = await fetch(
        `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(address)}&key=${apiKey}`,
        { signal: AbortSignal.timeout(4000) }
      );

      if (response.ok) {
        const data = (await response.json()) as any;
        if (data.status === 'OK' && data.results && data.results.length > 0) {
          const loc = data.results[0].geometry.location;
          return {
            latitude: loc.lat,
            longitude: loc.lng,
            formattedAddress: data.results[0].formatted_address,
          };
        }
      }
    } catch (err: any) {
      logger.debug(`[GoogleMaps] Geocode lookup failed: ${err.message}`);
    }

    return null;
  }

  /**
   * Retrieves user's live location with enriched Google Maps metadata
   */
  async getUserLiveLocation(userId: string): Promise<UserLiveLocationData> {
    const UserModel = getUserModel();
    const OrderModel = getOrderModel();

    let user = null;
    if (userId.match(/^[0-9a-fA-F]{24}$/)) {
      user = await UserModel.findById(userId);
    }
    if (!user) {
      user = await UserModel.findOne({
        $or: [{ email: userId }, { mobile: userId }, { phone: userId }],
      });
    }

    if (!user) {
      throw new NotFoundException(`User not found for live location: ${userId}`);
    }

    // Coordinates: [longitude, latitude] in GeoJSON
    let coordinates: [number, number] = user.lastLocation?.coordinates || [88.3639, 22.5726];
    if (!coordinates || (coordinates[0] === 0 && coordinates[1] === 0)) {
      // Default to campus central coordinates if uninitialized
      coordinates = [88.3639, 22.5726];
    }

    const longitude = coordinates[0];
    const latitude = coordinates[1];

    // Find any active order for this user
    const activeOrder = await OrderModel.findOne({
      $or: [{ user_id: user._id.toString() }, { customer_id: user._id.toString() }, { customer_email: user.email }],
      status: { $in: ['pending', 'assigned', 'ringing', 'accepted', 'out_for_delivery'] },
    }).lean();

    const formattedAddress =
      user.address ||
      user.currentAddress ||
      (await this.reverseGeocode(latitude, longitude));

    return {
      userId: user._id.toString(),
      name: user.name,
      email: user.email,
      phone: user.phone || user.mobile,
      college: user.college || user.collegeName,
      isOnline: user.isOnline ?? true,
      coordinates,
      latitude,
      longitude,
      formattedAddress,
      googleMapsEmbedUrl: this.generateEmbedUrl(latitude, longitude, user.name),
      googleMapsDirectUrl: this.generateDirectUrl(latitude, longitude),
      lastUpdated: user.lastLocation?.updatedAt || user.updatedAt || new Date(),
      activeOrder: activeOrder
        ? {
            order_id: activeOrder.order_id,
            status: activeOrder.status,
            delivery_address: activeOrder.delivery_address || '',
          }
        : null,
    };
  }

  /**
   * Retrieves live locations for all active / online users
   */
  async getLiveUsersFeed(limit = 50): Promise<UserLiveLocationData[]> {
    const UserModel = getUserModel();
    const OrderModel = getOrderModel();

    // Query users who are active, online, or have registered location
    const users = await UserModel.find({
      is_active: true,
      'lastLocation.coordinates': { $exists: true },
    })
      .sort({ updatedAt: -1 })
      .limit(limit)
      .lean();

    // Get active orders to correlate
    const activeOrders = await OrderModel.find({
      status: { $in: ['pending', 'assigned', 'ringing', 'accepted', 'out_for_delivery'] },
    }).lean();

    const orderUserMap = new Map<string, any>();
    for (const o of activeOrders) {
      if (o.user_id) orderUserMap.set(o.user_id, o);
      if (o.customer_id) orderUserMap.set(o.customer_id, o);
      if (o.customer_email) orderUserMap.set(o.customer_email.toLowerCase(), o);
    }

    return users.map((u: any) => {
      let coords: [number, number] = u.lastLocation?.coordinates || [88.3639, 22.5726];
      if (coords[0] === 0 && coords[1] === 0) {
        coords = [88.3639, 22.5726];
      }

      const lng = coords[0];
      const lat = coords[1];

      const activeOrd =
        orderUserMap.get(u._id.toString()) ||
        (u.email ? orderUserMap.get(u.email.toLowerCase()) : null);

      return {
        userId: u._id.toString(),
        name: u.name,
        email: u.email,
        phone: u.phone || u.mobile,
        college: u.college || u.collegeName,
        isOnline: u.isOnline ?? true,
        coordinates: coords,
        latitude: lat,
        longitude: lng,
        formattedAddress: u.address || u.currentAddress || `Coords: ${lat.toFixed(4)}, ${lng.toFixed(4)}`,
        googleMapsEmbedUrl: this.generateEmbedUrl(lat, lng, u.name),
        googleMapsDirectUrl: this.generateDirectUrl(lat, lng),
        lastUpdated: u.lastLocation?.updatedAt || u.updatedAt || new Date(),
        activeOrder: activeOrd
          ? {
              order_id: activeOrd.order_id,
              status: activeOrd.status,
              delivery_address: activeOrd.delivery_address || '',
            }
          : null,
      };
    });
  }

  /**
   * Updates user live GPS location ping
   */
  async updateUserLocation(
    userId: string,
    latitude: number,
    longitude: number
  ): Promise<UserLiveLocationData> {
    const UserModel = getUserModel();
    const user = await UserModel.findById(userId);

    if (!user) {
      throw new NotFoundException(`User not found: ${userId}`);
    }

    user.lastLocation = {
      type: 'Point',
      coordinates: [longitude, latitude], // GeoJSON order: [lng, lat]
      updatedAt: new Date(),
    };
    user.isOnline = true;
    await user.save();

    return this.getUserLiveLocation(userId);
  }
}

export const googleMapsService = new GoogleMapsService();
