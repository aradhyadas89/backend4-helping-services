import { getAppControlModel, IAppControlDocument } from '../models/AppControl';
import { adminWsGateway } from '../websocket/adminWebSocket';
import { AppTargetType } from '../types';

export const appControlService = {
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

  async getPublicStatus(app?: 'user' | 'partner'): Promise<any> {
    const control = await this.getOrCreateAppControl();

    if (app === 'user') {
      return { user_app: control.user_app };
    }
    if (app === 'partner') {
      return { partner_app: control.partner_app };
    }

    return {
      user_app: control.user_app,
      partner_app: control.partner_app,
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
