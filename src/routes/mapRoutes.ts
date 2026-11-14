import { Router, Response, NextFunction } from 'express';
import { googleMapsService } from '../services/googleMapsService';
import { authenticateAdmin } from '../middlewares/auth';
import { AuthenticatedRequest } from '../types';
import { BadRequestException } from '../middlewares/errorHandler';

const router = Router();

router.use(authenticateAdmin);

// GET /api/v1/admin/maps/config - Public map client configuration
router.get(
  '/config',
  async (_req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      res.status(200).json({
        success: true,
        message: 'Google Maps configuration',
        data: {
          google_maps_api_key: googleMapsService.getApiKey(),
          default_center: {
            latitude: 22.3149,
            longitude: 87.3105,
            name: 'Campus Central Hub',
          },
          provider: 'google_maps',
          status: 'ready',
        },
      });
    } catch (error) {
      next(error);
    }
  }
);

// GET /api/v1/admin/maps/users/live - Live users location feed
router.get(
  '/users/live',
  async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 50;
      const users = await googleMapsService.getLiveUsersFeed(limit);
      res.status(200).json({
        success: true,
        message: 'Live users location feed',
        total: users.length,
        data: users,
      });
    } catch (error) {
      next(error);
    }
  }
);

// GET /api/v1/admin/maps/users/:id/location - Individual user live location with Google Maps URL
router.get(
  '/users/:id/location',
  async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const location = await googleMapsService.getUserLiveLocation(req.params.id);
      res.status(200).json({
        success: true,
        message: 'User live location retrieved with Google Maps data',
        data: location,
      });
    } catch (error) {
      next(error);
    }
  }
);

// POST /api/v1/admin/maps/users/:id/location - Update user live GPS location ping
router.post(
  '/users/:id/location',
  async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const latitude = parseFloat(req.body.latitude);
      const longitude = parseFloat(req.body.longitude);

      if (isNaN(latitude) || isNaN(longitude)) {
        throw new BadRequestException('Valid numeric latitude and longitude are required');
      }

      const updated = await googleMapsService.updateUserLocation(req.params.id, latitude, longitude);
      res.status(200).json({
        success: true,
        message: 'User live location updated successfully',
        data: updated,
      });
    } catch (error) {
      next(error);
    }
  }
);

// POST /api/v1/admin/maps/geocode - Geocode address or reverse geocode lat/lng
router.post(
  '/geocode',
  async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { address, latitude, longitude } = req.body;

      if (latitude !== undefined && longitude !== undefined) {
        const formattedAddress = await googleMapsService.reverseGeocode(
          parseFloat(latitude),
          parseFloat(longitude)
        );
        res.status(200).json({
          success: true,
          data: {
            latitude: parseFloat(latitude),
            longitude: parseFloat(longitude),
            formatted_address: formattedAddress,
            google_maps_embed_url: googleMapsService.generateEmbedUrl(
              parseFloat(latitude),
              parseFloat(longitude)
            ),
          },
        });
        return;
      }

      if (address) {
        const result = await googleMapsService.geocode(address);
        if (!result) {
          throw new BadRequestException('Unable to geocode the provided address');
        }
        res.status(200).json({
          success: true,
          data: {
            ...result,
            google_maps_embed_url: googleMapsService.generateEmbedUrl(
              result.latitude,
              result.longitude,
              address
            ),
          },
        });
        return;
      }

      throw new BadRequestException('Provide either address or latitude/longitude for geocoding');
    } catch (error) {
      next(error);
    }
  }
);

export default router;
