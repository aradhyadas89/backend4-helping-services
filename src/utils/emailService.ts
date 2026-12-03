import crypto from 'crypto';
import axios from 'axios';
import nodemailer, { Transporter } from 'nodemailer';
import { env } from '../config/env';
import { logger } from '../config/logger';

export type EmailProviderName =
  | 'webhook'
  | 'gmail_api'
  | 'brevo'
  | 'resend'
  | 'sendgrid'
  | 'smtp'
  | 'simulated';

export interface EmailAttemptFailure {
  provider: EmailProviderName;
  error: string;
}

export interface EmailDispatchResult {
  success: boolean;
  provider?: EmailProviderName;
  error?: string;
  attempts: EmailAttemptFailure[];
  renderSmtpBlockedHint?: boolean;
}

export interface EmailDiagnostics {
  configuredProviderMode: string;
  activeProviders: EmailProviderName[];
  hasHttpsTransport: boolean;
  hasSmtpTransport: boolean;
  isRenderEnvironment: boolean;
  smtpPortBlockingRisk: boolean;
  smtpConfig: {
    host: string;
    port: number;
    secure: boolean;
    connectionTimeoutMs: number;
    userConfigured: boolean;
  };
  lastDelivery: {
    attemptedAt?: string;
    success?: boolean;
    provider?: EmailProviderName;
    error?: string;
  };
}

interface ParsedEmailAddress {
  name?: string;
  email: string;
}

export function escapeHtml(input: string): string {
  return String(input)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function parseEmailAddress(raw: string): ParsedEmailAddress {
  const trimmed = raw.trim();
  const match = trimmed.match(/^(?:"?([^"<]+?)"?\s*)?<([^<>@\s]+@[^<>@\s]+)>$/);
  if (match) {
    const name = match[1]?.trim();
    const email = match[2].trim();
    return name ? { name, email } : { email };
  }
  return { email: trimmed };
}

function resolveSmtpSecure(port: number, configuredSecure: boolean): boolean {
  if (port === 465) return true;
  if (port === 587 || port === 2525) return false;
  return configuredSecure;
}

function isNetworkOrTimeoutError(error: any): boolean {
  const msg = String(error?.message || '').toLowerCase();
  const code = String(error?.code || '').toUpperCase();
  return (
    ['ETIMEDOUT', 'ECONNREFUSED', 'ENETUNREACH', 'EHOSTUNREACH', 'ECONNRESET', 'ESOCKET'].includes(
      code
    ) ||
    msg.includes('connection timeout') ||
    msg.includes('greeting never received') ||
    msg.includes('timed out') ||
    msg.includes('socket hang up')
  );
}

function extractAxiosErrorMessage(error: any): string {
  const data = error?.response?.data;
  if (data) {
    if (typeof data === 'string') return data.slice(0, 300);
    if (typeof data.message === 'string') return data.message;
    if (typeof data.error === 'string') return data.error;
    if (typeof data.error?.message === 'string') return data.error.message;
    if (Array.isArray(data.errors) && data.errors[0]?.message) {
      return String(data.errors[0].message);
    }
  }
  return error?.message || 'HTTP email request failed';
}

export class EmailService {
  private smtpTransporter: Transporter | null = null;
  private smtpSignature = '';
  private gmailAccessToken: string | null = null;
  private gmailTokenExpiresAt = 0;
  private lastDelivery: {
    attemptedAt?: string;
    success?: boolean;
    provider?: EmailProviderName;
    error?: string;
  } = {};

  constructor(private readonly options?: { bypassTestSimulation?: boolean }) {
    this.ensureSmtpTransporter();
  }

  private getEffectiveFrom(): string {
    return (env.EMAIL_FROM || env.SMTP_FROM || 'Helping Services Admin <helpingservicesteam@gmail.com>').trim();
  }

  private isRenderEnv(): boolean {
    return Boolean(env.RENDER || env.RENDER_EXTERNAL_URL || process.env.RENDER);
  }

  private buildSmtpTransporter(port: number, timeoutMs: number): Transporter {
    const secure = resolveSmtpSecure(port, env.SMTP_SECURE);
    return nodemailer.createTransport({
      host: env.SMTP_HOST,
      port,
      secure,
      requireTLS: !secure && (port === 587 || port === 2525),
      connectionTimeout: timeoutMs,
      greetingTimeout: timeoutMs,
      socketTimeout: Math.max(timeoutMs, 10000),
      dnsTimeout: Math.min(timeoutMs, 4000),
      tls: {
        servername: env.SMTP_HOST,
        minVersion: 'TLSv1.2',
      },
      auth: {
        user: env.SMTP_USER,
        pass: env.SMTP_PASS,
      },
    });
  }

  private ensureSmtpTransporter(): Transporter | null {
    if (!env.SMTP_HOST || !env.SMTP_USER || !env.SMTP_PASS) {
      this.smtpTransporter = null;
      this.smtpSignature = '';
      return null;
    }

    const timeoutMs = Math.max(1000, env.SMTP_CONNECTION_TIMEOUT_MS || 6000);
    const passDigest = crypto.createHash('sha256').update(env.SMTP_PASS).digest('hex').slice(0, 12);
    const sig = `${env.SMTP_HOST}:${env.SMTP_PORT}:${env.SMTP_SECURE}:${env.SMTP_USER}:${passDigest}:${timeoutMs}`;

    if (this.smtpTransporter && this.smtpSignature === sig) {
      return this.smtpTransporter;
    }

    this.smtpTransporter = this.buildSmtpTransporter(env.SMTP_PORT, timeoutMs);
    this.smtpSignature = sig;

    if (this.getConfiguredHttpsProviders().length === 0) {
      logger.info(
        `EmailService initialized with SMTP fallback (${env.SMTP_HOST}:${env.SMTP_PORT}) for ${env.SMTP_USER}`
      );
    }

    return this.smtpTransporter;
  }

  private getConfiguredHttpsProviders(): EmailProviderName[] {
    const providers: EmailProviderName[] = [];
    if (env.EMAIL_WEBHOOK_URL?.trim()) providers.push('webhook');
    if (
      env.GMAIL_CLIENT_ID?.trim() &&
      env.GMAIL_CLIENT_SECRET?.trim() &&
      env.GMAIL_REFRESH_TOKEN?.trim()
    ) {
      providers.push('gmail_api');
    }
    if (env.BREVO_API_KEY?.trim()) providers.push('brevo');
    if (env.RESEND_API_KEY?.trim()) providers.push('resend');
    if (env.SENDGRID_API_KEY?.trim()) providers.push('sendgrid');
    return providers;
  }

  private resolveProviderChain(): EmailProviderName[] {
    const mode = (env.EMAIL_PROVIDER || 'auto').toLowerCase();
    const configuredHttps = this.getConfiguredHttpsProviders();
    const hasSmtp = Boolean(this.ensureSmtpTransporter());

    if (mode !== 'auto') {
      if (mode === 'smtp') return hasSmtp ? ['smtp'] : [];
      return configuredHttps.includes(mode as EmailProviderName) ? [mode as EmailProviderName] : [];
    }

    const chain: EmailProviderName[] = [...configuredHttps];
    if (hasSmtp) {
      chain.push('smtp');
    }
    return chain;
  }

  getDiagnostics(): EmailDiagnostics {
    const httpsProviders = this.getConfiguredHttpsProviders();
    const hasSmtp = Boolean(env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS);
    const activeProviders = this.resolveProviderChain();
    const isRender = this.isRenderEnv();

    return {
      configuredProviderMode: env.EMAIL_PROVIDER || 'auto',
      activeProviders,
      hasHttpsTransport: httpsProviders.length > 0,
      hasSmtpTransport: hasSmtp,
      isRenderEnvironment: isRender,
      smtpPortBlockingRisk: isRender && httpsProviders.length === 0,
      smtpConfig: {
        host: env.SMTP_HOST,
        port: env.SMTP_PORT,
        secure: resolveSmtpSecure(env.SMTP_PORT, env.SMTP_SECURE),
        connectionTimeoutMs: env.SMTP_CONNECTION_TIMEOUT_MS,
        userConfigured: Boolean(env.SMTP_USER && env.SMTP_PASS),
      },
      lastDelivery: { ...this.lastDelivery },
    };
  }

  private async getGmailAccessToken(): Promise<string> {
    if (this.gmailAccessToken && Date.now() < this.gmailTokenExpiresAt - 60_000) {
      return this.gmailAccessToken;
    }

    const params = new URLSearchParams({
      client_id: env.GMAIL_CLIENT_ID.trim(),
      client_secret: env.GMAIL_CLIENT_SECRET.trim(),
      refresh_token: env.GMAIL_REFRESH_TOKEN.trim(),
      grant_type: 'refresh_token',
    });

    const response = await axios.post('https://oauth2.googleapis.com/token', params.toString(), {
      timeout: 10000,
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    });

    const accessToken = response.data?.access_token;
    if (!accessToken) {
      throw new Error('Google OAuth2 response did not include an access_token');
    }

    const expiresInSec = Number(response.data?.expires_in || 3600);
    this.gmailAccessToken = accessToken;
    this.gmailTokenExpiresAt = Date.now() + expiresInSec * 1000;
    return accessToken;
  }

  private encodeMimeSubject(subject: string): string {
    if (/^[\x20-\x7E]*$/.test(subject)) {
      return subject;
    }
    return `=?UTF-8?B?${Buffer.from(subject, 'utf8').toString('base64')}?=`;
  }

  private async sendViaGmailApi(
    to: string,
    subject: string,
    html: string,
    from: string
  ): Promise<void> {
    const token = await this.getGmailAccessToken();
    const rawMime = [
      `From: ${from}`,
      `To: ${to}`,
      `Subject: ${this.encodeMimeSubject(subject)}`,
      'MIME-Version: 1.0',
      'Content-Type: text/html; charset="UTF-8"',
      '',
      html,
    ].join('\r\n');

    const encodedMessage = Buffer.from(rawMime, 'utf8')
      .toString('base64')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');

    try {
      await axios.post(
        'https://gmail.googleapis.com/gmail/v1/users/me/messages/send',
        { raw: encodedMessage },
        {
          timeout: 10000,
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
        }
      );
    } catch (error: any) {
      if (error?.response?.status === 401) {
        this.gmailAccessToken = null;
        this.gmailTokenExpiresAt = 0;
      }
      throw new Error(extractAxiosErrorMessage(error));
    }
  }

  private async sendViaWebhook(
    to: string,
    subject: string,
    html: string,
    from: string
  ): Promise<void> {
    const url = env.EMAIL_WEBHOOK_URL.trim();
    const secret = env.EMAIL_WEBHOOK_SECRET?.trim();
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (secret) {
      headers['x-email-webhook-secret'] = secret;
      headers['Authorization'] = `Bearer ${secret}`;
    }

    try {
      const response = await axios.post(
        url,
        {
          to,
          from,
          subject,
          html,
          ...(secret ? { secret } : {}),
        },
        {
          timeout: 12000,
          headers,
          maxRedirects: 5,
        }
      );

      if (response.data?.success === false || response.data?.ok === false) {
        throw new Error(response.data?.error || response.data?.message || 'Webhook rejected email');
      }
    } catch (error: any) {
      throw new Error(extractAxiosErrorMessage(error));
    }
  }

  private async sendViaBrevo(
    to: string,
    subject: string,
    html: string,
    from: string
  ): Promise<void> {
    const sender = parseEmailAddress(from);
    try {
      await axios.post(
        'https://api.brevo.com/v3/smtp/email',
        {
          sender: sender.name ? { name: sender.name, email: sender.email } : { email: sender.email },
          to: [{ email: to }],
          subject,
          htmlContent: html,
        },
        {
          timeout: 10000,
          headers: {
            'api-key': env.BREVO_API_KEY.trim(),
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
        }
      );
    } catch (error: any) {
      throw new Error(extractAxiosErrorMessage(error));
    }
  }

  private async sendViaResend(
    to: string,
    subject: string,
    html: string,
    from: string
  ): Promise<void> {
    const parsedDefault = parseEmailAddress(from);
    let resendFrom = env.RESEND_FROM?.trim();
    if (!resendFrom) {
      // Unverified free webmail domains like @gmail.com are rejected by Resend; default to onboarding@resend.dev
      resendFrom = parsedDefault.email.toLowerCase().endsWith('@gmail.com')
        ? 'Helping Services Admin <onboarding@resend.dev>'
        : from;
    }

    try {
      await axios.post(
        'https://api.resend.com/emails',
        {
          from: resendFrom,
          to: [to],
          subject,
          html,
        },
        {
          timeout: 10000,
          headers: {
            Authorization: `Bearer ${env.RESEND_API_KEY.trim()}`,
            'Content-Type': 'application/json',
          },
        }
      );
    } catch (error: any) {
      throw new Error(extractAxiosErrorMessage(error));
    }
  }

  private async sendViaSendGrid(
    to: string,
    subject: string,
    html: string,
    from: string
  ): Promise<void> {
    const sender = parseEmailAddress(from);
    try {
      await axios.post(
        'https://api.sendgrid.com/v3/mail/send',
        {
          personalizations: [{ to: [{ email: to }] }],
          from: sender.name ? { name: sender.name, email: sender.email } : { email: sender.email },
          subject,
          content: [{ type: 'text/html', value: html }],
        },
        {
          timeout: 10000,
          headers: {
            Authorization: `Bearer ${env.SENDGRID_API_KEY.trim()}`,
            'Content-Type': 'application/json',
          },
        }
      );
    } catch (error: any) {
      throw new Error(extractAxiosErrorMessage(error));
    }
  }

  private async sendViaSmtp(
    to: string,
    subject: string,
    html: string,
    from: string
  ): Promise<void> {
    const primary = this.ensureSmtpTransporter();
    if (!primary) {
      throw new Error('SMTP credentials are not configured');
    }

    try {
      await primary.sendMail({ from, to, subject, html });
      return;
    } catch (primaryErr: any) {
      const primaryPort = env.SMTP_PORT;
      const shouldTryAltPort =
        isNetworkOrTimeoutError(primaryErr) && (primaryPort === 465 || primaryPort === 587);

      if (!shouldTryAltPort) {
        throw primaryErr;
      }

      const fallbackPort = primaryPort === 465 ? 587 : 465;
      const timeoutMs = Math.max(1000, Math.min(env.SMTP_CONNECTION_TIMEOUT_MS || 6000, 5000));
      const fallbackTransporter = this.buildSmtpTransporter(fallbackPort, timeoutMs);

      try {
        logger.warn(
          `[EmailService] Primary SMTP port ${primaryPort} failed (${primaryErr.message}); retrying port ${fallbackPort}...`
        );
        await fallbackTransporter.sendMail({ from, to, subject, html });
      } finally {
        if (typeof fallbackTransporter.close === 'function') {
          fallbackTransporter.close();
        }
      }
    }
  }

  private async dispatchViaProvider(
    provider: EmailProviderName,
    to: string,
    subject: string,
    html: string,
    from: string
  ): Promise<void> {
    switch (provider) {
      case 'webhook':
        return this.sendViaWebhook(to, subject, html, from);
      case 'gmail_api':
        return this.sendViaGmailApi(to, subject, html, from);
      case 'brevo':
        return this.sendViaBrevo(to, subject, html, from);
      case 'resend':
        return this.sendViaResend(to, subject, html, from);
      case 'sendgrid':
        return this.sendViaSendGrid(to, subject, html, from);
      case 'smtp':
        return this.sendViaSmtp(to, subject, html, from);
      default:
        throw new Error(`Unsupported email provider: ${provider}`);
    }
  }

  async sendAdminOtp(email: string, otp: string): Promise<boolean> {
    const safeOtp = escapeHtml(otp);
    const subject = 'Helping Services Admin Access OTP';
    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 500px; margin: 0 auto; padding: 20px; border: 1px solid #e0e0e0; border-radius: 8px;">
        <h2 style="color: #1a73e8; text-align: center;">Helping Services Admin Portal</h2>
        <p>Hello Administrator,</p>
        <p>Your one-time verification passcode for admin login is:</p>
        <div style="background-color: #f1f3f4; padding: 15px; text-align: center; font-size: 28px; font-weight: bold; letter-spacing: 5px; color: #202124; border-radius: 6px; margin: 20px 0;">
          ${safeOtp}
        </div>
        <p style="color: #5f6368; font-size: 13px;">This passcode is valid for ${env.OTP_EXPIRES_IN_MINUTES} minutes. If you did not request this login attempt, please secure your administrative credentials immediately.</p>
        <hr style="border: none; border-top: 1px solid #e0e0e0; margin: 20px 0;" />
        <p style="font-size: 11px; color: #9aa0a6; text-align: center;">Helping Services Internal Administration Platform</p>
      </div>
    `;

    return this.sendMail(email, subject, html);
  }

  async sendPartnerApprovalEmail(
    email: string,
    partnerName: string,
    partnerId: string,
    initialPassword: string
  ): Promise<boolean> {
    const safeName = escapeHtml(partnerName);
    const safePartnerId = escapeHtml(partnerId);
    const safePassword = escapeHtml(initialPassword);
    const subject = 'Congratulations! Your Helping Services Partner Application is Approved';
    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 550px; margin: 0 auto; padding: 20px; border: 1px solid #e0e0e0; border-radius: 8px;">
        <h2 style="color: #0f9d58; text-align: center;">Welcome to Helping Services Delivery Fleet!</h2>
        <p>Dear <strong>${safeName}</strong>,</p>
        <p>We are excited to inform you that your delivery partner application and KYC documents have been reviewed and <strong>APPROVED</strong> by the operations team.</p>
        
        <div style="background-color: #f8f9fa; padding: 20px; border-left: 4px solid #0f9d58; border-radius: 4px; margin: 20px 0;">
          <p style="margin: 0 0 10px 0; font-size: 16px;"><strong>Your Partner ID:</strong> <span style="color: #1a73e8; font-size: 18px; font-weight: bold;">${safePartnerId}</span></p>
          <p style="margin: 0; font-size: 16px;"><strong>Temporary Password:</strong> <code style="background-color: #e8eaed; padding: 3px 6px; border-radius: 4px; font-size: 16px;">${safePassword}</code></p>
        </div>

        <p>You can now log in to the Helping Services Partner App using either your registered email or your 6-digit Partner ID with the temporary password above.</p>
        <p style="color: #d93025; font-size: 13px;"><strong>Security Tip:</strong> Please change your temporary password immediately upon your first login in the profile settings.</p>
        
        <p>We wish you smooth deliveries and look forward to working together!</p>
        <hr style="border: none; border-top: 1px solid #e0e0e0; margin: 20px 0;" />
        <p style="font-size: 11px; color: #9aa0a6; text-align: center;">Helping Services Fleet Operations Team</p>
      </div>
    `;

    return this.sendMail(email, subject, html);
  }

  async sendPartnerRejectionEmail(
    email: string,
    partnerName: string,
    reason: string
  ): Promise<boolean> {
    const safeName = escapeHtml(partnerName);
    const safeReason = escapeHtml(reason);
    const subject = 'Update Regarding Your Helping Services Partner Application';
    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 550px; margin: 0 auto; padding: 20px; border: 1px solid #e0e0e0; border-radius: 8px;">
        <h2 style="color: #d93025; text-align: center;">Partner Application Update</h2>
        <p>Dear <strong>${safeName}</strong>,</p>
        <p>Thank you for your interest in joining the Helping Services delivery fleet. After careful verification of your submitted documents, we regret to inform you that your application could not be approved at this time.</p>
        
        <div style="background-color: #fce8e6; padding: 15px; border-left: 4px solid #d93025; border-radius: 4px; margin: 20px 0;">
          <p style="margin: 0; font-size: 14px; color: #c5221f;"><strong>Reason for Decision:</strong></p>
          <p style="margin: 8px 0 0 0; font-size: 14px; color: #3c4043;">${safeReason}</p>
        </div>

        <p>If you believe this was an error or if you have updated, clearer documents, you may contact our support team or submit a new application with the required corrections.</p>
        <p>We wish you the best in your future endeavors.</p>
        <hr style="border: none; border-top: 1px solid #e0e0e0; margin: 20px 0;" />
        <p style="font-size: 11px; color: #9aa0a6; text-align: center;">Helping Services Onboarding & Verification</p>
      </div>
    `;

    return this.sendMail(email, subject, html);
  }

  async sendMailDetailed(to: string, subject: string, html: string): Promise<EmailDispatchResult> {
    const attemptedAt = new Date().toISOString();

    if (!this.options?.bypassTestSimulation && process.env.NODE_ENV === 'test') {
      logger.info(`[EmailSimulated] TO: ${to} | SUBJECT: ${subject}`);
      this.lastDelivery = { attemptedAt, success: true, provider: 'simulated' };
      return { success: true, provider: 'simulated', attempts: [] };
    }

    const providers = this.resolveProviderChain();
    if (providers.length === 0) {
      const errorMsg = `No configured email transport available for EMAIL_PROVIDER="${env.EMAIL_PROVIDER}"`;
      logger.error(`[EmailService] Failed to send email to ${to}: ${errorMsg}`);
      this.lastDelivery = { attemptedAt, success: false, error: errorMsg };
      return { success: false, error: errorMsg, attempts: [] };
    }

    const from = this.getEffectiveFrom();
    const attempts: EmailAttemptFailure[] = [];

    for (const provider of providers) {
      try {
        await this.dispatchViaProvider(provider, to, subject, html, from);
        logger.info(`Email successfully sent to: ${to} via [${provider}] | Subject: "${subject}"`);
        this.lastDelivery = { attemptedAt, success: true, provider };
        return { success: true, provider, attempts };
      } catch (err: any) {
        const message = err?.message || 'Unknown email delivery error';
        attempts.push({ provider, error: message });
        logger.warn(`[EmailService] Provider [${provider}] failed for ${to}: ${message}`);
      }
    }

    const finalError = attempts.map((a) => `${a.provider}: ${a.error}`).join(' | ');
    const renderSmtpBlocked =
      this.isRenderEnv() &&
      attempts.some(
        (a) => a.provider === 'smtp' && isNetworkOrTimeoutError({ message: a.error })
      );

    if (renderSmtpBlocked) {
      logger.error(
        `Failed to send email to ${to}: ${finalError}. ` +
          `HINT: Render Free Tier blocks outbound SMTP ports (25/465/587). ` +
          `Configure an HTTPS Port-443 provider (BREVO_API_KEY, RESEND_API_KEY, SENDGRID_API_KEY, GMAIL_REFRESH_TOKEN, or EMAIL_WEBHOOK_URL) or upgrade to a paid Render plan.`
      );
    } else {
      logger.error(`Failed to send email to ${to}: ${finalError}`);
    }

    this.lastDelivery = { attemptedAt, success: false, error: finalError };
    return {
      success: false,
      error: finalError,
      attempts,
      renderSmtpBlockedHint: renderSmtpBlocked,
    };
  }

  async sendMail(to: string, subject: string, html: string): Promise<boolean> {
    const result = await this.sendMailDetailed(to, subject, html);
    return result.success;
  }
}

export const emailService = new EmailService();
