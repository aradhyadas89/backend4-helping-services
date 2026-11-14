import { env } from '../config/env';
import { getAdminGovernanceDb, getAdminOperationsDb } from '../config/database';
import { getRedisClient, cacheService } from '../config/redis';
import { storageService } from '../config/s3Storage';
import { adminWsGateway } from '../websocket/adminWebSocket';
import { getPartnerModel } from '../models/Partner';
import { getUserModel } from '../models/User';
import { mapplsService } from './mapplsService';
import { logger } from '../config/logger';

export interface BasicPingResult {
  status: 'ok';
  pong: true;
  service: string;
  version: string;
  port: number;
  runtime: string;
  uptimeSeconds: number;
  timestamp: string;
  activeWsClients: number;
  memory: {
    rssMb: number;
    heapUsedMb: number;
    heapTotalMb: number;
  };
}

export interface SubsystemPingLatency {
  governanceDb: {
    status: 'connected' | 'disconnected';
    latencyMs: number;
    name: string;
  };
  operationsDb: {
    status: 'connected' | 'disconnected';
    latencyMs: number;
    name: string;
  };
  redis: {
    status: string;
    latencyMs: number;
    provider: string;
  };
  storage: {
    configured: boolean;
    provider: string;
  };
  websocket: {
    status: 'online';
    activeClients: number;
  };
  totalLatencyMs: number;
}

export interface DeepPingResult {
  status: 'ok' | 'degraded';
  timestamp: string;
  uptimeSeconds: number;
  latencyMs: {
    governanceDb: number;
    operationsDb: number;
    redis: number;
    total: number;
  };
  subsystems: SubsystemPingLatency;
}

export interface LiveTelemetryPingPayload {
  entityId: string;
  role?: 'partner' | 'user' | 'rider' | 'admin';
  coordinates?: [number, number] | number[];
  latitude?: number;
  longitude?: number;
  accuracy?: number;
  speed?: number;
  heading?: number;
  batteryLevel?: number;
  isCharging?: boolean;
  networkStatus?: 'wifi' | '4g' | '5g' | '3g' | 'offline';
  appVersion?: string;
  status?: 'online' | 'offline' | 'busy' | 'delivering' | 'idle';
}

export interface LiveTelemetryPingResult {
  entityId: string;
  role: string;
  isOnline: boolean;
  coordinates: [number, number]; // [lng, lat]
  latitude: number;
  longitude: number;
  receivedAt: string;
  speed: number;
  heading: number;
  batteryLevel: number;
  latencyMs: number;
}

export class PingService {
  /**
   * Fast, ultra-lightweight L4/L7 health keepalive ping probe for load balancers & CDN edge checks
   */
  getBasicPing(): BasicPingResult {
    const mem = process.memoryUsage();
    return {
      status: 'ok',
      pong: true,
      service: env.PROJECT_NAME,
      version: env.VERSION,
      port: env.PORT,
      runtime: `Node.js ${process.version}`,
      uptimeSeconds: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
      activeWsClients: adminWsGateway.getConnectedClientsCount(),
      memory: {
        rssMb: Math.round((mem.rss / 1024 / 1024) * 100) / 100,
        heapUsedMb: Math.round((mem.heapUsed / 1024 / 1024) * 100) / 100,
        heapTotalMb: Math.round((mem.heapTotal / 1024 / 1024) * 100) / 100,
      },
    };
  }

  /**
   * Deep round-trip live ping measuring RTT latency to:
   * - Database 1 (Governance DB on Atlas)
   * - Database 2 (Operations DB on Atlas)
   * - Redis / Memory cache
   * - WebSocket Gateway active clients
   */
  async getDeepLivePing(): Promise<DeepPingResult> {
    const totalStart = Date.now();

    // 1. Measure Database 1 (Admin Governance) RTT
    let db1Latency = 0;
    let db1Connected = false;
    const db1 = getAdminGovernanceDb();
    const db1Start = Date.now();
    try {
      if (db1.readyState === 1) {
        if (db1.db) {
          await db1.db.admin().ping();
        }
        db1Connected = true;
      }
    } catch {
      db1Connected = false;
    }
    db1Latency = Date.now() - db1Start;

    // 2. Measure Database 2 (Admin Operations) RTT
    let db2Latency = 0;
    let db2Connected = false;
    const db2 = getAdminOperationsDb();
    const db2Start = Date.now();
    try {
      if (db2.readyState === 1) {
        if (db2.db) {
          await db2.db.admin().ping();
        }
        db2Connected = true;
      }
    } catch {
      db2Connected = false;
    }
    db2Latency = Date.now() - db2Start;

    // 3. Measure Redis / Cache Latency
    const redisClient = getRedisClient();
    let redisLatency = 0;
    let redisStatus = 'memory_fallback';
    const redisStart = Date.now();
    if (redisClient && redisClient.status === 'ready') {
      try {
        await redisClient.ping();
        redisStatus = 'connected';
      } catch {
        redisStatus = 'degraded';
      }
    } else {
      // Test in-memory cache
      await cacheService.set('ping:probe', '1', 5);
      await cacheService.get('ping:probe');
      redisStatus = 'in_memory_cache_active';
    }
    redisLatency = Date.now() - redisStart;

    const totalLatency = Date.now() - totalStart;
    const isDegraded = !db1Connected || !db2Connected;

    return {
      status: isDegraded ? 'degraded' : 'ok',
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.floor(process.uptime()),
      latencyMs: {
        governanceDb: db1Latency,
        operationsDb: db2Latency,
        redis: redisLatency,
        total: totalLatency,
      },
      subsystems: {
        governanceDb: {
          status: db1Connected ? 'connected' : 'disconnected',
          latencyMs: db1Latency,
          name: db1.name || env.MONGODB_ADMIN_GOVERNANCE_DB_NAME,
        },
        operationsDb: {
          status: db2Connected ? 'connected' : 'disconnected',
          latencyMs: db2Latency,
          name: db2.name || env.MONGODB_ADMIN_OPERATIONS_DB_NAME,
        },
        redis: {
          status: redisStatus,
          latencyMs: redisLatency,
          provider: env.REDIS_URL ? 'Upstash Redis' : 'In-Memory Cache (LRU)',
        },
        storage: {
          configured: storageService.isConfigured,
          provider: storageService.provider,
        },
        websocket: {
          status: 'online',
          activeClients: adminWsGateway.getConnectedClientsCount(),
        },
        totalLatencyMs: totalLatency,
      },
    };
  }

  /**
   * Records a live GPS telemetry ping for an active partner or customer user:
   * 1. Normalizes coordinates [lng, lat]
   * 2. Atomically persists new coordinate into MongoDB (Database 2 for Partner, Database 1 for User)
   * 3. Ingests into Mappls in-memory telemetry feed for instant map rendering
   * 4. Broadcasts real-time 'live_location_ping' over WebSockets to admin console
   */
  async recordLiveLocationPing(payload: LiveTelemetryPingPayload): Promise<LiveTelemetryPingResult> {
    const startTime = Date.now();
    const role = (payload.role || 'partner').toLowerCase();
    const entityId = payload.entityId;

    // Normalize coordinates: [longitude, latitude]
    let lng = 87.3105;
    let lat = 22.3149;

    if (payload.coordinates && Array.isArray(payload.coordinates) && payload.coordinates.length === 2) {
      lng = Number(payload.coordinates[0]);
      lat = Number(payload.coordinates[1]);
    } else if (payload.latitude !== undefined && payload.longitude !== undefined) {
      lat = Number(payload.latitude);
      lng = Number(payload.longitude);
    }

    const speed = payload.speed ?? 0;
    const heading = payload.heading ?? 0;
    const batteryLevel = payload.batteryLevel ?? 100;
    const isCharging = payload.isCharging ?? false;
    const appVersion = payload.appVersion || '1.0.0';
    const isOnline = payload.status !== 'offline';
    const now = new Date();

    // 1. Update Persistent MongoDB Document
    if (role === 'partner' || role === 'rider') {
      const PartnerModel = getPartnerModel();
      let partner = null;
      if (entityId.match(/^[0-9a-fA-F]{24}$/)) {
        partner = await PartnerModel.findById(entityId);
      }
      if (!partner) {
        partner = await PartnerModel.findOne({
          $or: [{ partnerId: entityId }, { userId: entityId }],
        });
      }

      if (partner) {
        partner.currentLocation = {
          type: 'Point',
          coordinates: [lng, lat],
          lastUpdated: now,
        };
        partner.isOnline = isOnline;
        partner.deviceInfo = {
          batteryPercentage: batteryLevel,
          isCharging,
          appVersion,
          lastAppOpen: now,
        };
        await partner.save();
      }
    } else if (role === 'user') {
      const UserModel = getUserModel();
      let user = null;
      if (entityId.match(/^[0-9a-fA-F]{24}$/)) {
        user = await UserModel.findById(entityId);
      }
      if (!user) {
        user = await UserModel.findOne({ email: entityId });
      }

      if (user) {
        user.lastLocation = {
          type: 'Point',
          coordinates: [lng, lat],
          updatedAt: now,
        };
        user.isOnline = isOnline;
        await user.save();
      }
    }

    // 2. Ingest into Mappls in-memory local telemetry feed
    mapplsService.recordLocalPing({
      userId: entityId,
      latitude: lat,
      longitude: lng,
      speedKmph: speed,
      heading,
      batteryLevel,
      lastPingAt: now,
    });

    const pingResult: LiveTelemetryPingResult = {
      entityId,
      role,
      isOnline,
      coordinates: [lng, lat],
      latitude: lat,
      longitude: lng,
      speed,
      heading,
      batteryLevel,
      receivedAt: now.toISOString(),
      latencyMs: Date.now() - startTime,
    };

    // 3. Broadcast real-time ping event to connected Admin WebSocket subscribers
    adminWsGateway.broadcast(
      'live_location_ping',
      pingResult,
      'locations'
    );

    // Also broadcast companion event matching mobile client subscription protocols
    if (role === 'partner' || role === 'rider') {
      adminWsGateway.broadcast('partner_location_updated', {
        partner_id: entityId,
        location: { latitude: lat, longitude: lng, speed, heading, batteryLevel },
        timestamp: now.toISOString(),
      });
    }

    logger.info(`[LivePing] Ingested live ping from ${role}:${entityId} at [${lng.toFixed(4)}, ${lat.toFixed(4)}]`);

    return pingResult;
  }
}

export const pingService = new PingService();
