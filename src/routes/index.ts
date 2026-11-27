import { Router } from 'express';
import healthRoutes from './healthRoutes';
import adminAuthRoutes from './adminAuthRoutes';
import dashboardRoutes from './dashboardRoutes';
import userRoutes from './userRoutes';
import partnerRoutes from './partnerRoutes';
import orderRoutes from './orderRoutes';
import productRoutes from './productRoutes';
import withdrawalRoutes from './withdrawalRoutes';
import supportRoutes from './supportRoutes';
import ratingRoutes from './ratingRoutes';
import feedbackRoutes from './feedbackRoutes';
import appControlRoutes, { adminAppControlRouter } from './appControlRoutes';
import internalRoutes from './internalRoutes';
import bridgeRoutes from './bridgeRoutes';
import locationRoutes from './locationRoutes';
import auditLogRoutes from './auditLogRoutes';
import { pingService } from '../services/pingService';
import { renderKeepAliveService } from '../services/renderKeepAliveService';

const router = Router();

// Fast Live Ping Keepalive Probe (GET /api/v1/ping & GET /api/v1/ping/deep)
router.get('/ping', (_req, res) => {
  res.status(200).json(pingService.getBasicPing());
});
router.get('/ping/deep', async (_req, res) => {
  const result = await pingService.getDeepLivePing();
  res.status(result.status === 'ok' ? 200 : 503).json(result);
});
router.get('/ping/status', (_req, res) => {
  res.status(200).json({
    ping: pingService.getBasicPing(),
    keepAlive: renderKeepAliveService.getStatus(),
  });
});
router.post('/ping/self', async (_req, res) => {
  const result = await renderKeepAliveService.pingNow();
  res.status(result.success ? 200 : 502).json({
    success: result.success,
    message: result.success ? 'Keepalive self-ping successful' : 'Keepalive self-ping failed',
    data: result,
  });
});

// Health Check
router.use('/health', healthRoutes);

// Admin Authentication & Aliases
router.use('/auth/admin', adminAuthRoutes);
router.use('/admin/auth', adminAuthRoutes);

// Executive Dashboard & Real-Time Monitoring
router.use('/admin/dashboard', dashboardRoutes);

// User & Role Management
router.use('/admin/users', userRoutes);

// Partner KYC Verification & Fleet Approvals
router.use('/admin/partners', partnerRoutes);
router.use('/partners', partnerRoutes); // Direct mobile partner route alias

// Order Monitoring & Reassignment
router.use('/admin/orders', orderRoutes);

// Products & Catalog Inventory Management
router.use('/products', productRoutes);

// Partner Payouts & Escrow Withdrawals
router.use('/admin/withdrawals', withdrawalRoutes);
router.use('/wallet/admin/withdrawals', withdrawalRoutes); // API Docs Section 6 alias

// Customer Support Tickets
router.use('/admin/support-tickets', supportRoutes);
router.use('/support/admin/tickets', supportRoutes); // API Docs Section 5 alias

// Customer Ratings & Review Moderation
router.use('/admin/ratings', ratingRoutes);

// Application Feedback & Bug Reports
router.use('/feedback/admin', feedbackRoutes);
router.use('/admin/feedback', feedbackRoutes); // Standard admin path alias

// Administrative Killswitch & Maintenance Controls
router.use('/admin/app-control', adminAppControlRouter);

// Public Mobile Splash Status Endpoint (/api/v1/app-control/status)
router.use('/app-control', appControlRoutes);

// Inter-Service Internal Webhook Ingress
router.use('/internal', internalRoutes);

// 2-Database Interconnection Bridge
router.use('/admin/bridge', bridgeRoutes);

// Mappls Real-Time Location & Geospatial Tracking (Users & Partners)
router.use('/admin/locations', locationRoutes);
router.use('/locations', locationRoutes); // Live telemetry alias

// Immutable System Audit Logs & Administrator Trail
router.use('/admin/audit-logs', auditLogRoutes);

export default router;
