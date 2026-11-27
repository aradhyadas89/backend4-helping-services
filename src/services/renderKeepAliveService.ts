import axios from 'axios';
import { env } from '../config/env';
import { logger } from '../config/logger';

export interface RenderKeepAliveStatus {
  enabled: boolean;
  isActive: boolean;
  isRender: boolean;
  targetUrl: string;
  intervalMinutes: number;
  totalPings: number;
  successfulPings: number;
  failedPings: number;
  lastPingAt?: string;
  lastLatencyMs?: number;
  lastStatusCode?: number;
  lastStatus: 'idle' | 'success' | 'failed';
  lastError?: string;
  uptimeSeconds: number;
}

export class RenderKeepAliveService {
  private timer: NodeJS.Timeout | null = null;
  private initialTimeout: NodeJS.Timeout | null = null;
  private isActive = false;
  private totalPings = 0;
  private successfulPings = 0;
  private failedPings = 0;
  private lastPingAt?: string;
  private lastLatencyMs?: number;
  private lastStatusCode?: number;
  private lastStatus: 'idle' | 'success' | 'failed' = 'idle';
  private lastError?: string;

  /**
   * Resolves the target URL for live keepalive pings.
   * Priority:
   * 1. Explicit SELF_PING_URL from environment
   * 2. Render auto-injected RENDER_EXTERNAL_URL (e.g. https://your-service.onrender.com)
   * 3. Localhost fallback
   */
  getTargetUrl(): string {
    if (env.SELF_PING_URL && env.SELF_PING_URL.trim().length > 0) {
      return env.SELF_PING_URL.trim();
    }

    if (env.RENDER_EXTERNAL_URL && env.RENDER_EXTERNAL_URL.trim().length > 0) {
      const baseUrl = env.RENDER_EXTERNAL_URL.trim().replace(/\/$/, '');
      return `${baseUrl}${env.API_V1_STR}/ping`;
    }

    const host = env.HOST === '0.0.0.0' ? '127.0.0.1' : env.HOST;
    return `http://${host}:${env.PORT}${env.API_V1_STR}/ping`;
  }

  /**
   * Performs an immediate HTTP keepalive ping against the live backend
   */
  async pingNow(): Promise<{
    success: boolean;
    latencyMs: number;
    statusCode?: number;
    targetUrl: string;
    error?: string;
  }> {
    const targetUrl = this.getTargetUrl();
    const startTime = Date.now();
    this.totalPings++;

    try {
      const response = await axios.get(targetUrl, {
        timeout: 15000,
        headers: {
          'User-Agent': 'HelpingServices-RenderKeepAlive/1.0',
          'x-keepalive-ping': 'true',
        },
        validateStatus: () => true, // Accept any status code to prevent unnecessary throw
      });

      const latencyMs = Date.now() - startTime;
      this.successfulPings++;
      this.lastPingAt = new Date().toISOString();
      this.lastLatencyMs = latencyMs;
      this.lastStatusCode = response.status;
      this.lastStatus = response.status >= 200 && response.status < 400 ? 'success' : 'failed';
      this.lastError = response.status >= 400 ? `HTTP ${response.status}` : undefined;

      logger.info(
        `[RenderKeepAlive] Live ping successful -> ${targetUrl} [${response.status}] in ${latencyMs}ms`
      );

      return {
        success: this.lastStatus === 'success',
        latencyMs,
        statusCode: response.status,
        targetUrl,
      };
    } catch (err: any) {
      const latencyMs = Date.now() - startTime;
      this.failedPings++;
      this.lastPingAt = new Date().toISOString();
      this.lastLatencyMs = latencyMs;
      this.lastStatus = 'failed';
      this.lastError = err.message;

      logger.warn(`[RenderKeepAlive] Live ping failed -> ${targetUrl}: ${err.message}`);

      return {
        success: false,
        latencyMs,
        targetUrl,
        error: err.message,
      };
    }
  }

  /**
   * Activates automated recurring background pinger.
   * Keeps Render free/starter instances continuously warm and prevents 15-minute sleep shutdown.
   */
  start(): void {
    if (process.env.NODE_ENV === 'test') {
      return; // Do not run background timers during unit tests
    }

    if (!env.AUTO_PING_ENABLED) {
      logger.info('[RenderKeepAlive] Auto-ping keepalive is disabled via configuration');
      return;
    }

    if (this.timer) {
      return; // Already running
    }

    this.isActive = true;
    const intervalMinutes = Math.max(1, env.AUTO_PING_INTERVAL_MINUTES);
    const intervalMs = intervalMinutes * 60 * 1000;
    const targetUrl = this.getTargetUrl();

    logger.info(
      `[RenderKeepAlive] Auto-ping keepalive activated. Interval: ${intervalMinutes}m | Target: ${targetUrl}`
    );

    // Initial warm-up ping 15 seconds after server startup
    this.initialTimeout = setTimeout(() => {
      this.pingNow().catch(() => {});
    }, 15000);

    // Recurring keepalive interval
    this.timer = setInterval(() => {
      this.pingNow().catch(() => {});
    }, intervalMs);
  }

  /**
   * Stops background keepalive timer gracefully
   */
  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    if (this.initialTimeout) {
      clearTimeout(this.initialTimeout);
      this.initialTimeout = null;
    }
    this.isActive = false;
    logger.info('[RenderKeepAlive] Auto-ping keepalive worker stopped');
  }

  /**
   * Returns live diagnostic metrics for the Render keepalive subsystem
   */
  getStatus(): RenderKeepAliveStatus {
    return {
      enabled: env.AUTO_PING_ENABLED,
      isActive: this.isActive,
      isRender: Boolean(env.RENDER || env.RENDER_EXTERNAL_URL),
      targetUrl: this.getTargetUrl(),
      intervalMinutes: env.AUTO_PING_INTERVAL_MINUTES,
      totalPings: this.totalPings,
      successfulPings: this.successfulPings,
      failedPings: this.failedPings,
      lastPingAt: this.lastPingAt,
      lastLatencyMs: this.lastLatencyMs,
      lastStatusCode: this.lastStatusCode,
      lastStatus: this.lastStatus,
      lastError: this.lastError,
      uptimeSeconds: Math.floor(process.uptime()),
    };
  }
}

export const renderKeepAliveService = new RenderKeepAliveService();
