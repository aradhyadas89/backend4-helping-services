import { getAppControlModel, IAppControlDocument } from '../models/AppControl';
import { adminWsGateway } from '../websocket/adminWebSocket';
import { AppTargetType } from '../types';

let memoryCache: { data: any; expiresAt: number } | null = null;
const CACHE_TTL_MS = 5000; // 5 seconds high-performance in-memory cache

export const appControlService = {
  invalidateCache(): void {
    memoryCache = null;
  },

  async getOrCreateAppControl(): Promise<IAppControlDocument> {
    const AppControlModel = getAppControlModel();
    let control = await AppControlModel.findOne();

    if (!control) {
      control = await AppControlModel.create({
        user_app: {
          is_stopped: false,
          title: 'App Temporarily Unavailable',
          message: 'We are currently performing routine upgrades. Please check back shortly!',
          stopped_at: null,
          stopped_by: null,
        },
        partner_app: {
          is_stopped: false,
          title: 'Partner Operations Paused',
          message: 'Partner delivery operations are paused temporarily by administrative control.',
          stopped_at: null,
          stopped_by: null,
        },
      });
    }

    return control;
  },

  async getAppControlStatus(): Promise<any> {
    const control = await this.getOrCreateAppControl();
    return control.toJSON();
  },

  /**
   * High-throughput splash screen check with microsecond in-memory caching.
   * Completely eliminates database bottlenecks when thousands of mobile apps launch simultaneously.
   */
  async getPublicStatus(app?: 'user' | 'partner'): Promise<any> {
    if (memoryCache && memoryCache.expiresAt > Date.now()) {
      const cached = memoryCache.data;
      if (app === 'user') {
        return { user_app: cached.user_app };
      }
      if (app === 'partner') {
        return { partner_app: cached.partner_app };
      }
      return {
        user_app: cached.user_app,
        partner_app: cached.partner_app,
      };
    }

    const control = await this.getOrCreateAppControl();
    const json = control.toJSON();
    memoryCache = { data: json, expiresAt: Date.now() + CACHE_TTL_MS };

    if (app === 'user') {
      return { user_app: json.user_app };
    }
    if (app === 'partner') {
      return { partner_app: json.partner_app };
    }

    return {
      user_app: json.user_app,
      partner_app: json.partner_app,
    };
  },

  async updateAppControl(
    targetApp: AppTargetType,
    isStopped: boolean,
    title?: string,
    message?: string,
    stoppedBy?: string
  ): Promise<any> {
    const control = await this.getOrCreateAppControl();
    const now = new Date();

    if (targetApp === 'user' || targetApp === 'all') {
      control.user_app.is_stopped = isStopped;
      if (title) control.user_app.title = title;
      if (message) control.user_app.message = message;
      control.user_app.stopped_at = isStopped ? now : null;
      control.user_app.stopped_by = isStopped ? stoppedBy || 'Admin' : null;
    }

    if (targetApp === 'partner' || targetApp === 'all') {
      control.partner_app.is_stopped = isStopped;
      if (title) control.partner_app.title = title;
      if (message) control.partner_app.message = message;
      control.partner_app.stopped_at = isStopped ? now : null;
      control.partner_app.stopped_by = isStopped ? stoppedBy || 'Admin' : null;
    }

    await control.save();

    // Instant cache invalidation
    this.invalidateCache();

    adminWsGateway.broadcast('app_control_changed', {
      user_app: control.user_app,
      partner_app: control.partner_app,
    });

    return control.toJSON();
  },

  async stopUserApp(title?: string, message?: string, stoppedBy?: string): Promise<any> {
    return this.updateAppControl(
      'user',
      true,
      title || 'Service Paused',
      message || 'Ordering is temporarily paused for routine system maintenance.',
      stoppedBy
    );
  },

  async startUserApp(): Promise<any> {
    return this.updateAppControl('user', false);
  },

  async stopPartnerApp(title?: string, message?: string, stoppedBy?: string): Promise<any> {
    return this.updateAppControl(
      'partner',
      true,
      title || 'Fleet Duty Paused',
      message || 'Delivery operations are temporarily paused by administrative control.',
      stoppedBy
    );
  },

  async startPartnerApp(): Promise<any> {
    return this.updateAppControl('partner', false);
  },

  async stopAll(title?: string, message?: string, stoppedBy?: string): Promise<any> {
    return this.updateAppControl(
      'all',
      true,
      title || 'Full System Maintenance',
      message || 'All customer and partner services are temporarily paused for emergency maintenance.',
      stoppedBy
    );
  },

  async startAll(): Promise<any> {
    return this.updateAppControl('all', false);
  },
};
