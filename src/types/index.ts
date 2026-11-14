import { Request } from 'express';

export interface ApiResponse<T = any> {
  success: boolean;
  message?: string;
  total?: number;
  data: T;
}

export interface AdminJwtPayload {
  userId: string;
  email: string;
  role: 'admin';
  full_name?: string;
  iat?: number;
  exp?: number;
}

export interface AuthenticatedRequest extends Request {
  admin?: AdminJwtPayload;
  correlationId?: string;
  file?: Express.Multer.File;
  files?: Express.Multer.File[] | { [fieldname: string]: Express.Multer.File[] };
}

// User Types
export type UserRole = 'user' | 'partner' | 'admin';

export interface IUser {
  _id?: any;
  id?: string;
  email: string;
  name?: string;
  full_name?: string;
  phone?: string;
  role: UserRole;
  is_active: boolean;
  is_online?: boolean;
  college?: string;
  address?: string;
  wallet_balance?: number;
  created_at?: Date;
  updated_at?: Date;
}

// Partner Verification & KYC Types
export type PartnerVerificationStatus = 'pending' | 'approved' | 'rejected';

export interface IPartnerProfile {
  partner_id?: string | null;
  delivery_mode?: string;
  vehicle_type?: string;
  vehicle_number?: string;
  driving_license_number?: string;
  driving_license_url?: string;
  college?: string;
  current_address?: string;
  permanent_address?: string;
  dob?: string;
  phone?: string;
  aadhaar_number?: string;
  pan_number?: string;
  aadhaar_url?: string;
  pan_url?: string;
  selfie_url?: string;
  verification_status: PartnerVerificationStatus;
  rejection_reason?: string | null;
  application_fee_paid?: boolean;
  application_fee_amount?: number;
  is_online?: boolean;
  is_blocked?: boolean;
  wallet_balance?: number;
  total_deliveries?: number;
  rating?: number;
}

export interface IPartner {
  _id?: any;
  id?: string;
  user_id?: string;
  partner_id?: string;
  email: string;
  name: string;
  full_name?: string;
  phone: string;
  gender?: string;
  role: string;
  approvalStatus: PartnerVerificationStatus;
  kycStatus: string;
  isOnline: boolean;
  isBlocked: boolean;
  is_online?: boolean;
  is_blocked?: boolean;
  isDeleted: boolean;
  partner_profile?: IPartnerProfile;
  rejectionReason?: string | null;
  currentLocation?: {
    type: 'Point';
    coordinates: [number, number]; // [lng, lat]
    lastUpdated?: Date;
  };
  deviceInfo?: {
    batteryPercentage?: number;
    isCharging?: boolean;
    appVersion?: string;
  };
  createdAt?: Date;
  updatedAt?: Date;
}

// Order Types
export type OrderStatus =
  | 'pending'
  | 'ringing'
  | 'accepted'
  | 'assigned'
  | 'document_picked_up'
  | 'out_for_delivery'
  | 'delivered'
  | 'cancelled';

export type OrderType =
  | 'product_order'
  | 'print_service'
  | 'porter_service'
  | 'assignment_writer';

export interface IOrderItem {
  product_id?: string;
  name: string;
  quantity: number;
  unit_price: number;
  total_price: number;
  image_url?: string;
}

export interface IOrder {
  _id?: any;
  id?: string;
  order_id: string;
  user_id?: string;
  customer_id?: string;
  customer_name?: string;
  customer_phone?: string;
  customer_email?: string;
  partner_id?: string | null;
  partner_name?: string | null;
  partner_phone?: string | null;
  order_type: OrderType | string;
  status: OrderStatus | string;
  items: IOrderItem[];
  subtotal: number;
  delivery_fee: number;
  total_amount: number;
  payment_method?: string;
  payment_status?: 'pending' | 'completed' | 'failed';
  delivery_address?: string;
  special_instructions?: string;
  created_at: Date;
  updated_at?: Date;
}

// Product Types
export interface IProduct {
  _id?: any;
  id?: string;
  name: string;
  category: string;
  description?: string;
  price: number;
  discount_price?: number;
  unit?: string;
  stock_quantity: number;
  inventory_count?: number;
  is_available: boolean;
  image_url?: string;
  tags?: string[];
  search_keywords?: string[];
  created_at?: Date;
  updated_at?: Date;
}

// Payout / Withdrawal Types
export type PayoutStatus = 'pending' | 'completed' | 'approved' | 'rejected';

export interface IWithdrawalRequest {
  _id?: any;
  id?: string;
  request_id: string;
  partner_id: string;
  partner_name?: string;
  partner_phone?: string;
  amount: number;
  payout_method: 'upi' | 'bank_transfer' | string;
  upi_id?: string | null;
  bank_account_number?: string | null;
  ifsc_code?: string | null;
  account_holder_name?: string | null;
  status: PayoutStatus;
  admin_notes?: string | null;
  transaction_reference?: string | null;
  created_at: Date;
  updated_at?: Date;
}

// Support Tickets
export type TicketStatus = 'pending' | 'in_progress' | 'solved' | 'closed';

export interface ISupportTicket {
  _id?: any;
  id?: string;
  ticket_id: string;
  user_id?: string;
  name?: string;
  email?: string;
  phone?: string;
  subject: string;
  details?: string;
  description?: string;
  status: TicketStatus;
  admin_notes?: string | null;
  created_at: Date;
  resolved_at?: Date | null;
  updated_at?: Date;
}

// Ratings & Reviews
export interface IRatingReview {
  _id?: any;
  id?: string;
  user_id?: string;
  user_name?: string;
  customer_name?: string;
  partner_id?: string;
  partner_name?: string;
  order_id?: string;
  rating: number;
  review?: string;
  comment?: string;
  is_hidden: boolean;
  admin_notes?: string | null;
  created_at: Date;
  updated_at?: Date;
}

// Feedback Types
export type FeedbackStatus =
  | 'new'
  | 'under_review'
  | 'planned'
  | 'in_progress'
  | 'resolved'
  | 'dismissed';

export type FeedbackCategory =
  | 'ui_ux'
  | 'delivery_speed'
  | 'feature_request'
  | 'pricing'
  | 'customer_support'
  | 'order_tracking'
  | 'app_bugs'
  | 'general';

export interface IFeedback {
  _id?: any;
  id?: string;
  user_id: string;
  user_name?: string;
  user_email?: string;
  user_phone?: string;
  role: string;
  category: FeedbackCategory | string;
  rating: number;
  title?: string;
  feedback?: string;
  comment?: string;
  status: FeedbackStatus;
  admin_notes?: string | null;
  admin_response?: string | null;
  created_at: Date;
  updated_at?: Date;
}

// App Control & Maintenance Mode
export type AppTargetType = 'user' | 'partner' | 'all';

export interface IAppControlState {
  is_stopped: boolean;
  title: string;
  message: string;
  stopped_at?: Date | null;
  stopped_by?: string | null;
}

export interface IAppControl {
  _id?: any;
  user_app: IAppControlState;
  partner_app: IAppControlState;
  updated_at?: Date;
}

// Dashboard Overview
export interface IDashboardOverview {
  total_users: number;
  total_partners: number;
  active_online_partners: number;
  total_products: number;
  total_orders: number;
  pending_orders: number;
  delivered_orders: number;
  total_gmv: number;
  total_platform_revenue: number;
  total_delivery_fees: number;
  pending_withdrawals: number;
  open_support_tickets: number;
}
