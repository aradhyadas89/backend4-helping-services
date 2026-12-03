import request from 'supertest';
import axios from 'axios';
import nodemailer from 'nodemailer';
import { app } from '../src/app';
import { env } from '../src/config/env';
import {
  EmailService,
  escapeHtml,
  parseEmailAddress,
  emailService,
} from '../src/utils/emailService';
import { getAdminOtpModel } from '../src/models/AdminOtp';
import './setup';

describe('Email Delivery Engine & Render Failover Suite', () => {
  const originalEnvSnapshot = {
    EMAIL_PROVIDER: env.EMAIL_PROVIDER,
    EMAIL_FROM: env.EMAIL_FROM,
    BREVO_API_KEY: env.BREVO_API_KEY,
    RESEND_API_KEY: env.RESEND_API_KEY,
    RESEND_FROM: env.RESEND_FROM,
    SENDGRID_API_KEY: env.SENDGRID_API_KEY,
    GMAIL_CLIENT_ID: env.GMAIL_CLIENT_ID,
    GMAIL_CLIENT_SECRET: env.GMAIL_CLIENT_SECRET,
    GMAIL_REFRESH_TOKEN: env.GMAIL_REFRESH_TOKEN,
    EMAIL_WEBHOOK_URL: env.EMAIL_WEBHOOK_URL,
    EMAIL_WEBHOOK_SECRET: env.EMAIL_WEBHOOK_SECRET,
    SMTP_HOST: env.SMTP_HOST,
    SMTP_PORT: env.SMTP_PORT,
    SMTP_USER: env.SMTP_USER,
    SMTP_PASS: env.SMTP_PASS,
    SMTP_SECURE: env.SMTP_SECURE,
    SMTP_CONNECTION_TIMEOUT_MS: env.SMTP_CONNECTION_TIMEOUT_MS,
    RENDER: env.RENDER,
    NODE_ENV: process.env.NODE_ENV,
  };

  afterEach(() => {
    jest.restoreAllMocks();
    Object.assign(env, {
      EMAIL_PROVIDER: originalEnvSnapshot.EMAIL_PROVIDER,
      EMAIL_FROM: originalEnvSnapshot.EMAIL_FROM,
      BREVO_API_KEY: originalEnvSnapshot.BREVO_API_KEY,
      RESEND_API_KEY: originalEnvSnapshot.RESEND_API_KEY,
      RESEND_FROM: originalEnvSnapshot.RESEND_FROM,
      SENDGRID_API_KEY: originalEnvSnapshot.SENDGRID_API_KEY,
      GMAIL_CLIENT_ID: originalEnvSnapshot.GMAIL_CLIENT_ID,
      GMAIL_CLIENT_SECRET: originalEnvSnapshot.GMAIL_CLIENT_SECRET,
      GMAIL_REFRESH_TOKEN: originalEnvSnapshot.GMAIL_REFRESH_TOKEN,
      EMAIL_WEBHOOK_URL: originalEnvSnapshot.EMAIL_WEBHOOK_URL,
      EMAIL_WEBHOOK_SECRET: originalEnvSnapshot.EMAIL_WEBHOOK_SECRET,
      SMTP_HOST: originalEnvSnapshot.SMTP_HOST,
      SMTP_PORT: originalEnvSnapshot.SMTP_PORT,
      SMTP_USER: originalEnvSnapshot.SMTP_USER,
      SMTP_PASS: originalEnvSnapshot.SMTP_PASS,
      SMTP_SECURE: originalEnvSnapshot.SMTP_SECURE,
      SMTP_CONNECTION_TIMEOUT_MS: originalEnvSnapshot.SMTP_CONNECTION_TIMEOUT_MS,
      RENDER: originalEnvSnapshot.RENDER,
    });
    process.env.NODE_ENV = originalEnvSnapshot.NODE_ENV;
  });

  describe('Helpers: Email Address Parsing & XSS Escaping', () => {
    it('should parse display-name and bare email addresses cleanly', () => {
      expect(parseEmailAddress('Helping Services Admin <helpingservicesteam@gmail.com>')).toEqual({
        name: 'Helping Services Admin',
        email: 'helpingservicesteam@gmail.com',
      });
      expect(parseEmailAddress('helpingservicesteam@gmail.com')).toEqual({
        email: 'helpingservicesteam@gmail.com',
      });
    });

    it('should HTML-escape unsafe characters in dynamic template values', () => {
      expect(escapeHtml('<script>alert("xss")</script> & \'quote\'')).toBe(
        '&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt; &amp; &#39;quote&#39;'
      );
    });
  });

  describe('HTTPS Port-443 Email Transports (Bypassing Render SMTP Block)', () => {
    it('should dispatch email via Webhook / Apps Script over HTTPS', async () => {
      env.EMAIL_WEBHOOK_URL = 'https://script.google.com/macros/s/test-deploy/exec';
      env.EMAIL_WEBHOOK_SECRET = 'webhook-secret-xyz';
      env.EMAIL_PROVIDER = 'webhook';

      const axiosPostSpy = jest.spyOn(axios, 'post').mockResolvedValue({
        status: 200,
        data: { success: true },
      } as any);

      const svc = new EmailService({ bypassTestSimulation: true });
      const res = await svc.sendMailDetailed(
        'helpingservicesteam@gmail.com',
        'Admin OTP',
        '<p>123456</p>'
      );

      expect(res.success).toBe(true);
      expect(res.provider).toBe('webhook');
      expect(axiosPostSpy).toHaveBeenCalledWith(
        'https://script.google.com/macros/s/test-deploy/exec',
        expect.objectContaining({
          to: 'helpingservicesteam@gmail.com',
          subject: 'Admin OTP',
          html: '<p>123456</p>',
          secret: 'webhook-secret-xyz',
        }),
        expect.objectContaining({
          headers: expect.objectContaining({
            'x-email-webhook-secret': 'webhook-secret-xyz',
          }),
        })
      );
    });

    it('should dispatch email via Gmail REST API OAuth2 and cache token across requests', async () => {
      env.EMAIL_PROVIDER = 'gmail_api';
      env.GMAIL_CLIENT_ID = 'client-id-123';
      env.GMAIL_CLIENT_SECRET = 'client-secret-456';
      env.GMAIL_REFRESH_TOKEN = 'refresh-token-789';

      const axiosPostSpy = jest
        .spyOn(axios, 'post')
        .mockImplementation(async (url: string) => {
          if (url.includes('oauth2.googleapis.com/token')) {
            return { status: 200, data: { access_token: 'oauth-token-abc', expires_in: 3600 } } as any;
          }
          return { status: 200, data: { id: 'gmail-msg-1' } } as any;
        });

      const svc = new EmailService({ bypassTestSimulation: true });
      const first = await svc.sendMailDetailed('helpingservicesteam@gmail.com', 'OTP 1', '<p>111111</p>');
      const second = await svc.sendMailDetailed('helpingservicesteam@gmail.com', 'OTP 2', '<p>222222</p>');

      expect(first.success).toBe(true);
      expect(first.provider).toBe('gmail_api');
      expect(second.success).toBe(true);
      // 1 OAuth token call + 2 Gmail API sends = 3 total calls (cached token reused)
      expect(axiosPostSpy).toHaveBeenCalledTimes(3);
    });

    it('should dispatch email via Brevo HTTP API v3', async () => {
      env.EMAIL_PROVIDER = 'brevo';
      env.BREVO_API_KEY = 'xkeysib-test-key';

      const axiosPostSpy = jest.spyOn(axios, 'post').mockResolvedValue({
        status: 201,
        data: { messageId: '<msg-brevo-1>' },
      } as any);

      const svc = new EmailService({ bypassTestSimulation: true });
      const res = await svc.sendMailDetailed(
        'helpingservicesteam@gmail.com',
        'Brevo OTP Test',
        '<p>Code</p>'
      );

      expect(res.success).toBe(true);
      expect(res.provider).toBe('brevo');
      expect(axiosPostSpy).toHaveBeenCalledWith(
        'https://api.brevo.com/v3/smtp/email',
        expect.objectContaining({
          sender: { name: 'Helping Services Admin', email: 'helpingservicesteam@gmail.com' },
          to: [{ email: 'helpingservicesteam@gmail.com' }],
          subject: 'Brevo OTP Test',
        }),
        expect.objectContaining({
          headers: expect.objectContaining({ 'api-key': 'xkeysib-test-key' }),
        })
      );
    });

    it('should dispatch email via Resend HTTP API and fallback unverified gmail sender to onboarding@resend.dev', async () => {
      env.EMAIL_PROVIDER = 'resend';
      env.RESEND_API_KEY = 're_test_key';
      env.RESEND_FROM = '';

      const axiosPostSpy = jest.spyOn(axios, 'post').mockResolvedValue({
        status: 200,
        data: { id: 're_msg_1' },
      } as any);

      const svc = new EmailService({ bypassTestSimulation: true });
      const res = await svc.sendMailDetailed(
        'helpingservicesteam@gmail.com',
        'Resend Test',
        '<p>Hello</p>'
      );

      expect(res.success).toBe(true);
      expect(res.provider).toBe('resend');
      expect(axiosPostSpy).toHaveBeenCalledWith(
        'https://api.resend.com/emails',
        expect.objectContaining({
          from: 'Helping Services Admin <onboarding@resend.dev>',
          to: ['helpingservicesteam@gmail.com'],
        }),
        expect.anything()
      );
    });

    it('should dispatch email via SendGrid HTTP API v3', async () => {
      env.EMAIL_PROVIDER = 'sendgrid';
      env.SENDGRID_API_KEY = 'SG.test_key';

      const axiosPostSpy = jest.spyOn(axios, 'post').mockResolvedValue({
        status: 202,
        data: '',
      } as any);

      const svc = new EmailService({ bypassTestSimulation: true });
      const res = await svc.sendMailDetailed(
        'helpingservicesteam@gmail.com',
        'SendGrid Test',
        '<p>SG</p>'
      );

      expect(res.success).toBe(true);
      expect(res.provider).toBe('sendgrid');
      expect(axiosPostSpy).toHaveBeenCalledWith(
        'https://api.sendgrid.com/v3/mail/send',
        expect.objectContaining({
          personalizations: [{ to: [{ email: 'helpingservicesteam@gmail.com' }] }],
        }),
        expect.objectContaining({
          headers: expect.objectContaining({ Authorization: 'Bearer SG.test_key' }),
        })
      );
    });
  });

  describe('Automatic Failover & Hardened SMTP Port Fallback', () => {
    it('should automatically failover from failing Brevo provider to Resend in auto mode', async () => {
      env.EMAIL_PROVIDER = 'auto';
      env.BREVO_API_KEY = 'xkeysib-failing';
      env.RESEND_API_KEY = 're_working';

      jest.spyOn(axios, 'post').mockImplementation(async (url: string) => {
        if (url.includes('api.brevo.com')) {
          const err: any = new Error('Request failed');
          err.response = { status: 429, data: { message: 'Daily quota reached' } };
          throw err;
        }
        return { status: 200, data: { id: 're_ok' } } as any;
      });

      const svc = new EmailService({ bypassTestSimulation: true });
      const res = await svc.sendMailDetailed(
        'helpingservicesteam@gmail.com',
        'Failover OTP',
        '<p>998877</p>'
      );

      expect(res.success).toBe(true);
      expect(res.provider).toBe('resend');
      expect(res.attempts).toEqual([{ provider: 'brevo', error: 'Daily quota reached' }]);
    });

    it('should configure bounded SMTP timeouts and fallback from port 465 timeout to port 587 STARTTLS', async () => {
      env.EMAIL_PROVIDER = 'smtp';
      env.SMTP_PORT = 465;
      env.SMTP_CONNECTION_TIMEOUT_MS = 4500;
      env.RENDER = 'true';

      const createdOptions: any[] = [];
      const mockClose = jest.fn();

      jest.spyOn(nodemailer, 'createTransport').mockImplementation((opts: any) => {
        createdOptions.push(opts);
        return {
          sendMail: jest.fn(async () => {
            if (opts.port === 465) {
              const timeoutErr: any = new Error('Connection timeout');
              timeoutErr.code = 'ETIMEDOUT';
              throw timeoutErr;
            }
            return { messageId: 'smtp-587-ok' };
          }),
          close: mockClose,
        } as any;
      });

      const svc = new EmailService({ bypassTestSimulation: true });
      const res = await svc.sendMailDetailed(
        'helpingservicesteam@gmail.com',
        'SMTP Fallback',
        '<p>OTP</p>'
      );

      expect(res.success).toBe(true);
      expect(res.provider).toBe('smtp');
      expect(createdOptions.length).toBe(2);
      expect(createdOptions[0]).toMatchObject({
        port: 465,
        secure: true,
        connectionTimeout: 4500,
        greetingTimeout: 4500,
      });
      expect(createdOptions[1]).toMatchObject({
        port: 587,
        secure: false,
        requireTLS: true,
      });
      expect(mockClose).toHaveBeenCalledTimes(1);
    });

    it('should report renderSmtpBlockedHint when both 465 and 587 timeout on Render', async () => {
      env.EMAIL_PROVIDER = 'smtp';
      env.SMTP_PORT = 465;
      env.RENDER = 'true';

      jest.spyOn(nodemailer, 'createTransport').mockImplementation(
        () =>
          ({
            sendMail: jest.fn(async () => {
              const timeoutErr: any = new Error('Connection timeout');
              timeoutErr.code = 'ETIMEDOUT';
              throw timeoutErr;
            }),
            close: jest.fn(),
          }) as any
      );

      const svc = new EmailService({ bypassTestSimulation: true });
      const res = await svc.sendMailDetailed(
        'helpingservicesteam@gmail.com',
        'Blocked Test',
        '<p>OTP</p>'
      );

      expect(res.success).toBe(false);
      expect(res.renderSmtpBlockedHint).toBe(true);
      expect(svc.getDiagnostics().smtpPortBlockingRisk).toBe(true);
    });
  });

  describe('Production Auth Security & Email Failure Guard', () => {
    it('should return 503 and delete orphaned OTP if email delivery fails in production, and never accept static dev OTP', async () => {
      process.env.NODE_ENV = 'production';

      const sendOtpSpy = jest.spyOn(emailService, 'sendAdminOtp').mockResolvedValueOnce(false);
      jest.spyOn(emailService, 'getDiagnostics').mockReturnValueOnce({
        configuredProviderMode: 'auto',
        activeProviders: ['smtp'],
        hasHttpsTransport: false,
        hasSmtpTransport: true,
        isRenderEnvironment: true,
        smtpPortBlockingRisk: true,
        smtpConfig: {
          host: 'smtp.gmail.com',
          port: 465,
          secure: true,
          connectionTimeoutMs: 6000,
          userConfigured: true,
        },
        lastDelivery: {
          attemptedAt: new Date().toISOString(),
          success: false,
          error: 'smtp: Connection timeout',
        },
      });

      const failRes = await request(app)
        .post('/api/v1/auth/admin/request-otp')
        .send({ email: 'helpingservicesteam@gmail.com' });

      expect(sendOtpSpy).toHaveBeenCalledTimes(1);
      expect(failRes.status).toBe(503);
      expect(failRes.body.success).toBe(false);
      expect(failRes.body.message).toContain('Render Free Tier blocks ports 25/465/587');

      const AdminOtpModel = getAdminOtpModel();
      const remaining = await AdminOtpModel.countDocuments({
        email: 'helpingservicesteam@gmail.com',
      });
      expect(remaining).toBe(0);

      // Now simulate email working in production: must NOT expose dev_otp and must reject static 998877
      let capturedOtp = '';
      jest.spyOn(emailService, 'sendAdminOtp').mockImplementationOnce(async (_email, otp) => {
        capturedOtp = otp;
        return true;
      });

      const okRes = await request(app)
        .post('/api/v1/auth/admin/request-otp')
        .send({ email: 'helpingservicesteam@gmail.com' });

      expect(okRes.status).toBe(200);
      expect(okRes.body.data.dev_otp).toBeUndefined();
      expect(capturedOtp).toMatch(/^[0-9]{6}$/);

      // Static dev OTP 998877 must be rejected in production unless it matches the random OTP
      if (capturedOtp !== env.ADMIN_DEV_OTP) {
        const devBypassRes = await request(app)
          .post('/api/v1/auth/admin/verify-otp')
          .send({ email: 'helpingservicesteam@gmail.com', otp: env.ADMIN_DEV_OTP });
        expect(devBypassRes.status).toBe(401);
      }

      const realVerifyRes = await request(app)
        .post('/api/v1/auth/admin/verify-otp')
        .send({ email: 'helpingservicesteam@gmail.com', otp: capturedOtp });
      expect(realVerifyRes.status).toBe(200);
      expect(realVerifyRes.body.data.access_token).toBeDefined();
    });
  });

  describe('Diagnostics & Test Email Endpoints', () => {
    it('should expose GET /api/v1/health/email and admin test-email endpoints safely', async () => {
      const healthRes = await request(app).get('/api/v1/health/email');
      expect(healthRes.status).toBe(200);
      expect(healthRes.body.success).toBe(true);
      expect(healthRes.body.data.smtpConfig).toBeDefined();
      expect((healthRes.body.data.smtpConfig as any).pass).toBeUndefined();

      // Authenticate as admin
      const reqRes = await request(app)
        .post('/api/v1/auth/admin/request-otp')
        .send({ email: 'helpingservicesteam@gmail.com' });
      const verifyRes = await request(app)
        .post('/api/v1/auth/admin/verify-otp')
        .send({ email: 'helpingservicesteam@gmail.com', otp: reqRes.body.data.dev_otp });
      const adminToken = verifyRes.body.data.access_token;

      const statusRes = await request(app)
        .get('/api/v1/auth/admin/email-status')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(statusRes.status).toBe(200);
      expect(statusRes.body.success).toBe(true);

      // Should block non-admin recipient on test-email
      const blockedTestRes = await request(app)
        .post('/api/v1/auth/admin/test-email')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ email: 'random-external@example.com' });
      expect(blockedTestRes.status).toBe(403);

      // Should allow sending test-email to authorized admin email
      const okTestRes = await request(app)
        .post('/api/v1/auth/admin/test-email')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ email: 'helpingservicesteam@gmail.com' });
      expect(okTestRes.status).toBe(200);
      expect(okTestRes.body.success).toBe(true);
      expect(okTestRes.body.data.provider).toBe('simulated');
    });
  });
});
