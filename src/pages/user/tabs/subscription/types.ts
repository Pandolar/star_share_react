/** Subscription Tab 共享类型与工具 */
import type { PackageInfoResponse, PaymentMethod } from '../../../../services/userApi';
import { formatDuration } from '../../../../i18n/format';

export type PurchasablePackage = PackageInfoResponse & { price: number };
export const isPurchasablePackage = (pkg: PackageInfoResponse | undefined): pkg is PurchasablePackage =>
  pkg?.status === 1 && pkg.purchasable && typeof pkg.price === 'number' && Number.isFinite(pkg.price) && pkg.price > 0;


export interface PackageInfo {
  id: number;
  package_name: string;
  category: string;
  price: number | null;
  duration: number;
  introduce: string;
  level: string;
  priority: number;
  remarks: string;
  status: number;
}

export interface PromotionSnapshot {
  code: string;
  name: string;
  discount_type: 'rate' | 'fixed';
  discount_value: number;
  scope_type: 'all' | 'packages' | 'levels';
  original_amount: string;
  discount_amount: string;
  discounted_amount: string;
}

export interface OrderInfo {
  success: boolean;
  trade_no: string;
  order_id: string;
  checkout_id: string;
  payment_url: string | null;
  qr_code: string;
  channel: string;
  pay_type: PaymentMethod;
  base_amount?: string;
  payable_amount?: string;
  invoice_requested?: boolean;
  discount_amount?: string;
  promotion_code?: string | null;
  promotion_snapshot?: PromotionSnapshot | null;
  cashback_credit_amount?: string;
  cashback_credit_snapshot?: { non_refundable: boolean; pricing_before_credit: string; min_payable_amount?: string } | null;
  cashback_credit?: {
    enabled: boolean;
    available_amount: string;
    selected: boolean;
    applied_amount: string;
    min_payable_amount?: string;
  };
  settled?: boolean;
  reused?: boolean;
  payment_requires_review?: boolean;
  purchase_id?: string | null;
  payment_state?: string | null;
  invalid_reason?: string | null;
  gateway_paid_at?: string | null;
  refund_status?: 'pending' | 'refunded' | null;
  refund_remark?: string | null;
  expires_at?: string | null;
  expires_in_seconds?: number;
  invoice_snapshot?: {
    title: string;
    tax_number: string;
    email: string;
    surcharge_amount: string;
    surcharge_rate?: string;
    original_amount?: string;
    base_amount?: string;
    discount_amount?: string;
    cashback_credit_amount?: string;
    promotion_code?: string | null;
    payable_amount?: string;
    delivery_workdays: number;
  } | null;
}

export type SubscriptionType = 'weekly' | 'monthly' | 'quarterly' | 'yearly' | 'more';

export interface SubscriptionCategory {
  key: SubscriptionType;
  label: string;
  icon: React.ReactNode;
  description: string;
}

/** 时长归类 */
export const categorizePackage = (duration: number): SubscriptionType => {
  if (duration === 7) return 'weekly';
  if (duration >= 30 && duration <= 31) return 'monthly';
  if (duration >= 90 && duration <= 93) return 'quarterly';
  if (duration >= 364 && duration <= 366) return 'yearly';
  return 'more';
};

/** 按实际天数展示，避免被理解为自然月、季度或年。 */
export const getDurationText = (duration: number) => formatDuration('days', duration);

/** 日均价格（保留 1 位小数，四舍五入） */
export const calculateDailyPrice = (price: number, duration: number): string => {
  if (duration <= 0) return '0.0';
  return (Math.round((price / duration) * 10) / 10).toString();
};

/** 月均价格（保留 1 位小数，四舍五入） */
export const calculateMonthlyPrice = (price: number, duration: number): string => {
  if (duration <= 0) return '0.0';
  return (Math.round((price / duration) * 30 * 10) / 10).toString();
};

/** 是否显示月均价格（年卡/季卡） */
export const shouldShowMonthlyPrice = (duration: number): boolean =>
  (duration >= 90 && duration <= 93) || (duration >= 364 && duration <= 366);
