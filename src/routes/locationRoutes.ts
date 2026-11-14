import { Router, Response, NextFunction } from 'express';
import { mapplsService } from '../services/mapplsService';
import { pingService } from '../services/pingService';
import { liveTelemetryPingSchema } from '../schemas';
import { adminWsGateway } from '../websocket/adminWebSocket';
import { authenticateAdminOrSecret } from '../middlewares/auth';
import { AuthenticatedRequest } from '../types';
import { BadRequestException } from '../middlewares/errorHandler';

const router = Router();

// Administrative or internal secret authentication
router.use(authenticateAdminOrSecret);

/**
 * GET /api/v1/admin/locations/live
 * Streams real-time GPS coordinates of active delivery partners and customer users
 */
router.get(
  '/live',
  async (_req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await mapplsService.getLiveMapFeed();
      res.status(200).json({
        success: true,
        message: 'Live GPS location feed of users and partners (Mappls Engine)',
        data,
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * GET /api/v1/admin/locations/config
 * Returns Mappls MapmyIndia credentials & SDK setup for frontend map initialization
 */
router.get(
  '/config',
  async (_req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const config = mapplsService.getMapplsConfig();
      res.status(200).json({
        success: true,
        message: 'Mappls Map SDK configuration',
        data: config,
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * GET /api/v1/admin/locations/reverse-geocode?lat=...&lng=...
 * Resolves human-readable Indian campus/street address via Mappls Reverse Geocoder
 */
router.get(
  '/reverse-geocode',
  async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const lat = parseFloat(req.query.lat as string);
      const lng = parseFloat(req.query.lng as string);

      if (isNaN(lat) || isNaN(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
        throw new BadRequestException('Query parameters "lat" (-90 to 90) and "lng" (-180 to 180) must be valid numeric coordinates');
      }

      const result = await mapplsService.reverseGeocode(lat, lng);
      res.status(200).json({
        success: true,
        message: 'Reverse geocode address resolved via Mappls',
        data: result,
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * GET /api/v1/admin/locations/eta?originLat=...&originLng=...&destLat=...&destLng=...
 * Computes driving/riding distance matrix and ETA between partner and customer
 */
router.get(
  '/eta',
  async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const originLat = parseFloat(req.query.originLat as string);
      const originLng = parseFloat(req.query.originLng as string);
      const destLat = parseFloat(req.query.destLat as string);
      const destLng = parseFloat(req.query.destLng as string);

      if (
        isNaN(originLat) || isNaN(originLng) || isNaN(destLat) || isNaN(destLng) ||
        originLat < -90 || originLat > 90 || destLat < -90 || destLat > 90 ||
        originLng < -180 || originLng > 180 || destLng < -180 || destLng > 180
      ) {
        throw new BadRequestException(
          'Origin and Destination coordinates (originLat, originLng, destLat, destLng) must be valid coordinates'
        );
      }

      const eta = await mapplsService.calculateDistanceAndEta(originLat, originLng, destLat, destLng);
      res.status(200).json({
        success: true,
        message: 'Distance and ETA calculated via Mappls Routing Engine',
        data: eta,
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * POST /api/v1/admin/locations/broadcast
 * Broadcasts an instant GPS location update over WebSockets
 */
router.post(
  '/broadcast',
  async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { entityId, role, coordinates, heading, speed, batteryLevel } = req.body;

      if (!entityId || !coordinates || !Array.isArray(coordinates)) {
        throw new BadRequestException('entityId and [lng, lat] coordinates are required');
      }

      const payload = {
        entityId,
        role: role || 'partner',
        coordinates,
        heading: heading || 0,
        speed: speed || 0,
        batteryLevel: batteryLevel || 100,
        timestamp: new Date().toISOString(),
      };

      adminWsGateway.broadcast('location_update', payload, 'locations');

      res.status(200).json({
        success: true,
        message: 'Live location update broadcasted to Admin WebSocket feed',
        data: payload,
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * POST /api/v1/admin/locations/ping & POST /api/v1/admin/locations/live-ping
 * Ingests a real-time partner or user GPS telemetry ping, persists to DB,
 * updates Mappls real-time map feed, and broadcasts to live WebSocket feed
 */
const handleLocationPing = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const validated = liveTelemetryPingSchema.parse(req.body);
    const result = await pingService.recordLiveLocationPing(validated);
    res.status(200).json({
      success: true,
      message: 'Live location telemetry ping ingested successfully',
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

router.post('/ping', handleLocationPing);
router.post('/live-ping', handleLocationPing);

/**
 * GET /api/v1/admin/locations/ping
 * Health probe of live location ping engine
 */
router.get('/ping', (_req: AuthenticatedRequest, res: Response): void => {
  res.status(200).json({
    success: true,
    message: 'Live location ping ingest service is active and listening',
    timestamp: new Date().toISOString(),
    engine: 'Mappls Geospatial Streaming Telemetry',
  });
});

export default router;
