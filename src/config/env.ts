import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const envSchema = z.object({
  PROJECT_NAME: z.string().default('Helping Services Admin Sub-Backend'),
  VERSION: z.string().default('1.0.0'),
  API_V1_STR: z.string().default('/api/v1'),
  ENVIRONMENT: z.string().default('development'),
  NODE_ENV: z.string().default('development'),
  DEBUG: z
    .string()
    .optional()
    .transform((val) => val === 'true'),
  HOST: z.string().default('0.0.0.0'),
  PORT: z
    .string()
    .default('8003')
    .transform((val) => parseInt(val, 10)),

  // CORS
  BACKEND_CORS_ORIGINS: z
    .string()
    .default('["http://localhost:3000","http://localhost:5173","http://localhost:8000","http://localhost:8001","http://localhost:8002","http://localhost:8003"]')
    .transform((val) => {
      try {
        const parsed = JSON.parse(val);
        return Array.isArray(parsed) ? parsed : [val];
      } catch {
        return val.split(',').map((s) => s.trim());
      }
    }),

  // Admin Security
  ADMIN_ALLOWED_EMAILS: z
    .string()
    .default('["helpingservicesteam@gmail.com"]')
    .transform((val) => {
      try {
        const parsed = JSON.parse(val);
        return Array.isArray(parsed) ? (parsed as string[]).map((e) => e.toLowerCase()) : [val.toLowerCase()];
      } catch {
        return val.split(',').map((s) => s.trim().toLowerCase());
      }
    }),
  ADMIN_DEFAULT_EMAIL: z.string().default('helpingservicesteam@gmail.com'),
  ADMIN_DEV_OTP_ENABLED: z
    .string()
    .default('true')
    .transform((val) => val === 'true'),
  ADMIN_DEV_OTP: z.string().default('998877'),
  JWT_SECRET: z.string().default('helping-services-admin-secret-key-2026'),
  JWT_EXPIRES_IN: z.string().default('7d'),
  JWT_REFRESH_EXPIRES_IN: z.string().default('30d'),
  OTP_EXPIRES_IN_MINUTES: z
    .string()
    .default('10')
    .transform((val) => parseInt(val, 10)),

  // Inter-Service Internal Secret
  ADMIN_SUB_BACKEND_SECRET: z.string().default('helping-services-admin-sub-backend-secret-2026'),
  MAIN_BACKEND_URL: z.string().default('http://localhost:8000'),
  TELEMETRY_SUB_BACKEND_URL: z.string().default('http://localhost:8001'),
  PARTNER_SUB_BACKEND_URL: z.string().default('http://localhost:8002'),

  // 2 Interconnected Databases for Sub-Backend 4
  MONGODB_URL: z.string().default('mongodb://127.0.0.1:27017/helping_sub4_admin_governance'),
  MONGODB_DB_NAME: z.string().default('helping_sub4_admin_governance'),

  // Database 1: Admin Governance & Catalog DB (Users, Products, Categories, AdminOtp, Audit Logs)
  MONGODB_ADMIN_GOVERNANCE_URL: z.string().optional(),
  MONGODB_ADMIN_GOVERNANCE_DB_NAME: z.string().default('helping_sub4_admin_governance'),
  MONGODB_CORE_URL: z.string().optional(),
  MONGODB_CORE_DB_NAME: z.string().default('helping_sub4_admin_governance'),
  MONGODB_CATALOG_URL: z.string().optional(),
  MONGODB_CATALOG_DB_NAME: z.string().default('helping_sub4_admin_governance'),

  // Database 2: Admin Operations & Fleet DB (Partners, Orders, Wallets, Withdrawals, Tickets, Ratings, Feedback, AppControl)
  MONGODB_ADMIN_OPERATIONS_URL: z.string().optional(),
  MONGODB_ADMIN_OPERATIONS_DB_NAME: z.string().default('helping_sub4_admin_operations'),
  MONGODB_PARTNER_URL: z.string().optional(),
  MONGODB_PARTNER_DB_NAME: z.string().default('helping_sub4_admin_operations'),
  MONGODB_ANALYTICS_URL: z.string().optional(),
  MONGODB_ANALYTICS_DB_NAME: z.string().default('helping_sub4_admin_operations'),

  MONGODB_MAX_POOL_SIZE: z
    .string()
    .default('50')
    .transform((val) => parseInt(val, 10)),
  MONGODB_MIN_POOL_SIZE: z
    .string()
    .default('10')
    .transform((val) => parseInt(val, 10)),

  // Redis
  REDIS_URL: z.string().optional(),
  UPSTASH_REDIS_REST_URL: z.string().optional(),
  UPSTASH_REDIS_REST_TOKEN: z.string().optional(),

  // Email Delivery (HTTPS Port-443 APIs + Hardened SMTP Fallback)
  EMAIL_PROVIDER: z
    .enum(['auto', 'smtp', 'brevo', 'resend', 'sendgrid', 'gmail_api', 'webhook'])
    .default('auto'),
  EMAIL_FROM: z.string().optional(),
  SMTP_HOST: z.string().default('smtp.gmail.com'),
  SMTP_PORT: z
    .string()
    .default('465')
    .transform((val) => parseInt(val, 10)),
  SMTP_USER: z.string().default('helpingservicesteam@gmail.com'),
  SMTP_PASS: z.string().default('aked qsid htwl djcf'),
  SMTP_FROM: z.string().default('Helping Services Admin <helpingservicesteam@gmail.com>'),
  SMTP_SECURE: z
    .string()
    .default('true')
    .transform((val) => val === 'true'),
  SMTP_CONNECTION_TIMEOUT_MS: z
    .string()
    .default('6000')
    .transform((val) => parseInt(val, 10)),

  // HTTPS Port-443 Transactional Email Providers (Recommended for Render Free Tier where SMTP 25/465/587 are blocked)
  BREVO_API_KEY: z.string().optional().default(''),
  RESEND_API_KEY: z.string().optional().default(''),
  RESEND_FROM: z.string().optional().default(''),
  SENDGRID_API_KEY: z.string().optional().default(''),
  GMAIL_CLIENT_ID: z.string().optional().default(''),
  GMAIL_CLIENT_SECRET: z.string().optional().default(''),
  GMAIL_REFRESH_TOKEN: z.string().optional().default(''),
  EMAIL_WEBHOOK_URL: z.string().optional().default(''),
  EMAIL_WEBHOOK_SECRET: z.string().optional().default(''),

  // Google Integration (Drive & Sheets)
  GOOGLE_SERVICE_ACCOUNT_EMAIL: z.string().optional().default(''),
  GOOGLE_PRIVATE_KEY: z.string().optional().default(''),
  GOOGLE_SHEET_ID: z.string().optional().default(''),
  GOOGLE_DRIVE_FOLDER_ID: z.string().optional().default(''),

  // Storage
  STORAGE_PROVIDER: z.string().default('s3'),
  CLOUDFLARE_R2_ACCOUNT_ID: z.string().optional(),
  CLOUDFLARE_R2_ACCESS_KEY_ID: z.string().optional(),
  CLOUDFLARE_R2_SECRET_ACCESS_KEY: z.string().optional(),
  CLOUDFLARE_R2_BUCKET_NAME: z.string().default('helping-services-uploads'),
  CLOUDFLARE_R2_ENDPOINT: z.string().optional(),
  CLOUDFLARE_R2_PUBLIC_URL: z.string().default(''),
  STORAGE_REGION: z.string().default('ap-southeast-2'),
  LOCAL_UPLOADS_DIR: z.string().default('./uploads'),

  // Mappls (MapmyIndia) Geospatial & Location API
  MAPPLS_API_KEY: z.string().default('epdccakxxpiaskznoidkzaqidtjaawiodxbl'),

  // Render & KeepAlive Live Ping System (Anti-Sleep for Cloud Deployments)
  RENDER: z.string().optional(),
  RENDER_EXTERNAL_URL: z.string().optional(),
  AUTO_PING_ENABLED: z
    .string()
    .default('true')
    .transform((val) => val === 'true'),
  AUTO_PING_INTERVAL_MINUTES: z
    .string()
    .default('10')
    .transform((val) => parseInt(val, 10)),
  SELF_PING_URL: z.string().optional(),
});

const parsedEnv = envSchema.safeParse(process.env);

if (!parsedEnv.success) {
  console.error('Invalid environment variables in Admin Sub-Backend:');
  console.error(JSON.stringify(parsedEnv.error.format(), null, 2));
  throw new Error('Environment configuration validation failed');
}

export const env = {
  ...parsedEnv.data,
  CORS_ORIGINS: parsedEnv.data.BACKEND_CORS_ORIGINS,
};
