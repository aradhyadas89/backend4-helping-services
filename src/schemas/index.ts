import { z } from 'zod';

export const adminOtpRequestSchema = z.object({
  email: z.string().email('Please enter a valid email address').toLowerCase().trim(),
});

export const adminOtpVerifySchema = z.object({
  email: z.string().email('Please enter a valid email address').toLowerCase().trim(),
  otp: z.string().min(4, 'OTP must be at least 4 digits').max(10, 'OTP is too long').trim(),
});

export const createUserAdminSchema = z.object({
  name: z.string().min(2, 'Name must have at least 2 characters').trim(),
  email: z.string().email('Please enter a valid email address').toLowerCase().trim(),
  mobile: z.string().optional(),
  phone: z.string().optional(),
  college: z.string().optional(),
  collegeName: z.string().optional(),
  address: z.string().optional(),
  currentAddress: z.string().optional(),
  role: z.enum(['user', 'partner', 'admin']).optional().default('user'),
  is_active: z.boolean().optional().default(true),
  password: z.string().min(6).optional(),
});

export const updateUserStatusSchema = z.object({
  is_active: z.boolean(),
});

export const updateUserRoleSchema = z.object({
  role: z.enum(['user', 'partner', 'admin']),
});

export const verifyPartnerSchema = z.object({
  status: z.enum(['approved', 'rejected', 'pending']),
  rejection_reason: z.string().optional(),
});

export const togglePartnerBlockSchema = z.object({
  is_blocked: z.boolean(),
  reason: z.string().optional(),
});

export const assignPartnerSchema = z.object({
  partner_id: z.string().min(1, 'Partner ID is required').trim(),
});

export const updateOrderStatusSchema = z.object({
  status: z.enum([
    'pending',
    'ringing',
    'accepted',
    'assigned',
    'document_picked_up',
    'dispatched',
    'out_for_delivery',
    'delivered',
    'cancelled',
  ]),
  notes: z.string().optional(),
});

export const createProductSchema = z.object({
  name: z.string().min(2, 'Product name must have at least 2 characters').trim(),
  category: z.string().min(1, 'Product category is required').trim(),
  description: z.string().optional().default(''),
  price: z.number().min(0, 'Price cannot be negative'),
  discount_price: z.number().min(0).optional().default(0),
  unit: z.string().optional().default('piece'),
  stock_quantity: z.number().int().min(0).optional().default(100),
  inventory_count: z.number().int().min(0).optional(),
  is_available: z.boolean().optional().default(true),
  image_url: z.string().optional().default(''),
  tags: z.array(z.string()).optional().default([]),
  search_keywords: z.array(z.string()).optional().default([]),
});

export const updateProductSchema = createProductSchema.partial();

export const processPayoutSchema = z.object({
  status: z.enum(['completed', 'approved', 'rejected']),
  transaction_reference: z.string().optional(),
  admin_notes: z.string().optional(),
});

export const solveTicketSchema = z.object({
  status: z.enum(['pending', 'in_progress', 'solved', 'closed']),
  admin_notes: z.string().optional(),
});

export const moderateRatingSchema = z.object({
  is_hidden: z.boolean(),
  admin_notes: z.string().optional(),
});

export const updateFeedbackSchema = z.object({
  status: z
    .enum(['new', 'under_review', 'planned', 'in_progress', 'resolved', 'dismissed'])
    .optional(),
  admin_notes: z.string().optional(),
  admin_response: z.string().optional(),
});

export const updateAppControlSchema = z.object({
  app: z.enum(['user', 'partner', 'all']),
  is_stopped: z.boolean(),
  title: z.string().optional(),
  message: z.string().optional(),
});

export const stopAppSchema = z.object({
  title: z.string().optional(),
  message: z.string().optional(),
});

export const liveTelemetryPingSchema = z.object({
  entityId: z.string().min(1, 'Entity ID is required').trim(),
  role: z.enum(['partner', 'user', 'rider', 'admin']).optional().default('partner'),
  coordinates: z
    .array(z.number())
    .length(2)
    .optional(),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
  accuracy: z.number().min(0).optional(),
  speed: z.number().min(0).optional(),
  heading: z.number().min(0).max(360).optional(),
  batteryLevel: z.number().min(0).max(100).optional(),
  isCharging: z.boolean().optional(),
  networkStatus: z.enum(['wifi', '4g', '5g', '3g', 'offline']).optional(),
  appVersion: z.string().optional(),
  status: z.enum(['online', 'offline', 'busy', 'delivering', 'idle']).optional().default('online'),
});
