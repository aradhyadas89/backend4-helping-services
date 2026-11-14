import nodemailer, { Transporter } from 'nodemailer';
import { env } from '../config/env';
import { logger } from '../config/logger';

class EmailService {
  private transporter: Transporter | null = null;

  constructor() {
    this.initTransporter();
  }

  private initTransporter(): void {
    if (env.SMTP_USER && env.SMTP_PASS) {
      this.transporter = nodemailer.createTransport({
        host: env.SMTP_HOST,
        port: env.SMTP_PORT,
        secure: env.SMTP_SECURE,
        auth: {
          user: env.SMTP_USER,
          pass: env.SMTP_PASS,
        },
      });
      logger.info(`EmailService initialized with SMTP user: ${env.SMTP_USER}`);
    } else {
      logger.warn('EmailService: SMTP credentials not set, email dispatch will be simulated in logs.');
    }
  }

  async sendAdminOtp(email: string, otp: string): Promise<boolean> {
    const subject = 'Helping Services Admin Access OTP';
    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 500px; margin: 0 auto; padding: 20px; border: 1px solid #e0e0e0; border-radius: 8px;">
        <h2 style="color: #1a73e8; text-align: center;">Helping Services Admin Portal</h2>
        <p>Hello Administrator,</p>
        <p>Your one-time verification passcode for admin login is:</p>
        <div style="background-color: #f1f3f4; padding: 15px; text-align: center; font-size: 28px; font-weight: bold; letter-spacing: 5px; color: #202124; border-radius: 6px; margin: 20px 0;">
          ${otp}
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
    const subject = 'Congratulations! Your Helping Services Partner Application is Approved';
    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 550px; margin: 0 auto; padding: 20px; border: 1px solid #e0e0e0; border-radius: 8px;">
        <h2 style="color: #0f9d58; text-align: center;">Welcome to Helping Services Delivery Fleet!</h2>
        <p>Dear <strong>${partnerName}</strong>,</p>
        <p>We are excited to inform you that your delivery partner application and KYC documents have been reviewed and <strong>APPROVED</strong> by the operations team.</p>
        
        <div style="background-color: #f8f9fa; padding: 20px; border-left: 4px solid #0f9d58; border-radius: 4px; margin: 20px 0;">
          <p style="margin: 0 0 10px 0; font-size: 16px;"><strong>Your Partner ID:</strong> <span style="color: #1a73e8; font-size: 18px; font-weight: bold;">${partnerId}</span></p>
          <p style="margin: 0; font-size: 16px;"><strong>Temporary Password:</strong> <code style="background-color: #e8eaed; padding: 3px 6px; border-radius: 4px; font-size: 16px;">${initialPassword}</code></p>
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
    const subject = 'Update Regarding Your Helping Services Partner Application';
    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 550px; margin: 0 auto; padding: 20px; border: 1px solid #e0e0e0; border-radius: 8px;">
        <h2 style="color: #d93025; text-align: center;">Partner Application Update</h2>
        <p>Dear <strong>${partnerName}</strong>,</p>
        <p>Thank you for your interest in joining the Helping Services delivery fleet. After careful verification of your submitted documents, we regret to inform you that your application could not be approved at this time.</p>
        
        <div style="background-color: #fce8e6; padding: 15px; border-left: 4px solid #d93025; border-radius: 4px; margin: 20px 0;">
          <p style="margin: 0; font-size: 14px; color: #c5221f;"><strong>Reason for Decision:</strong></p>
          <p style="margin: 8px 0 0 0; font-size: 14px; color: #3c4043;">${reason}</p>
        </div>

        <p>If you believe this was an error or if you have updated, clearer documents, you may contact our support team or submit a new application with the required corrections.</p>
        <p>We wish you the best in your future endeavors.</p>
        <hr style="border: none; border-top: 1px solid #e0e0e0; margin: 20px 0;" />
        <p style="font-size: 11px; color: #9aa0a6; text-align: center;">Helping Services Onboarding & Verification</p>
      </div>
    `;

    return this.sendMail(email, subject, html);
  }

  private async sendMail(to: string, subject: string, html: string): Promise<boolean> {
    if (process.env.NODE_ENV === 'test' || !this.transporter) {
      logger.info(`[EmailSimulated] TO: ${to} | SUBJECT: ${subject}`);
      return true;
    }

    try {
      await this.transporter.sendMail({
        from: env.SMTP_FROM,
        to,
        subject,
        html,
      });
      logger.info(`Email successfully sent to: ${to} | Subject: "${subject}"`);
      return true;
    } catch (error: any) {
      logger.error(`Failed to send email to ${to}:`, error.message);
      return false;
    }
  }
}

export const emailService = new EmailService();
