export type SiteStatus = 'active' | 'paused' | 'pending_approval';
export type SiteBranding = 'white_label' | 'branded';
export type SiteSalesMode = 'cdk' | 'online' | 'hybrid';
export type SiteEditPermission = 'edit_branding' | 'edit_notice' | 'edit_features' | 'edit_prices' | 'edit_packages' | 'edit_domains';
export type SiteCommissionMode = 'rate' | 'margin' | 'spread';
export interface SpreadQuote {
  main_price: string; price: string; rate: string; min_profit_amount: string; premium_fee_rate: string;
  floor: string; min_price: string; max_price: string | null; premium_amount: string; premium_fee: string;
  commission: string; platform: string; out_of_range: boolean; conflict: boolean;
}
export interface PriceImpact {
  site_id: number; site_name: string; package_id: number; name: string;
  old_price: string; new_price: string; old_profit: string; new_profit: string; reason: string;
}
export interface PriceNotice {
  id: number; site_id: number; site_name: string; created_at: string; read: boolean; changes: PriceImpact[];
}
export interface ImpactPreview { impacts: PriceImpact[]; impact_token: string; }
export interface SiteDomainRule { hostname: string; include_subdomains: boolean; }
export interface DomainReviewPayload {
  site_id: number;
  domains: string[];
  domain_rules: SiteDomainRule[];
  pending_domain_rules: SiteDomainRule[] | null;
}
export type SitePermissions = Partial<Record<SiteEditPermission, boolean>>;
export interface DistributorOption {
  id: number;
  username: string;
  status: number;
  parent_distributor_id: number | null;
}

export type SiteKind = 'self' | 'agent' | 'generic_white';
export interface DistributorSite {
  id: number;
  distributor_id: number | null;
  kind?: SiteKind;
  owner_name?: string | null;
  name: string;
  status: SiteStatus;
  branding: SiteBranding;
  sales_mode: SiteSalesMode;
  logo_url: string;
  customer_service_url: string;
  domains: string[];
  domain_rules?: SiteDomainRule[];
  /** 代理提交、等待管理员审批的域名；null 表示没有待审变更 */
  pending_domain_rules?: SiteDomainRule[] | null;
  notice_mode: 'inherit' | 'custom' | 'hidden';
  notice: string;
  notice_id: string;
  features: Record<string, boolean>;
  feature_limits: Record<string, boolean>;
  effective_features: Record<string, boolean>;
  permissions: SitePermissions;
  commission_enabled: boolean;
  commission_mode: SiteCommissionMode;
  commission_rate: string;
  rule_version?: number;
  min_profit_amount?: string;
  premium_fee_rate?: string;
  allow_reward_stacking: boolean;
  remarks?: string;
  revision: number;
  created_at?: string;
  updated_at?: string;
}
export interface SitePackage {
  package_id: number;
  name: string;
  category: string;
  duration: number;
  main_price: string;
  effective_price: string;
  price_source: string;
  allowed: boolean;
  enabled: boolean;
  custom_price: string | null;
  min_price: string;
  max_price: string | null;
  min_net_amount: string;
  quote?: SpreadQuote | null;
  extra_min_price?: string;
  commission_rate_override?: string | null;
  available: boolean;
  unavailable_reason?: string | null;
  earning?: PackageEarning | null;
}
/** 一种情形下的分账：platform 平台得、first_level 一级得、second_level 二级得、mine 当前账号得 */
export interface EarningShare {
  rejected: boolean;
  platform: string;
  invite_cost: string;
  commission: string;
  first_level: string;
  second_level: string;
  mine: string;
}
/** 售价试算结果，与真实下单同一套分账公式 */
export interface PackageEarning {
  package_id: number;
  price: string;
  main_price: string;
  mode: SiteCommissionMode | 'none';
  quote?: SpreadQuote | null;
  rate: string;
  floor: string;
  min_price: string;
  max_price: string | null;
  out_of_range: boolean;
  invite_rate: string;
  without_invite: EarningShare;
  with_invite: EarningShare | null;
  is_second_level_site: boolean;
}
export interface DistributorOverviewSite {
  site_id: number;
  name: string;
  status: SiteStatus;
  domains: string[];
  month_orders: number;
  month_sales: string;
  month_earning: string;
}
export interface DistributorTodo {
  kind: 'package_delisted' | 'price_out_of_range' | 'price_below_floor' | 'sub_site_pending';
  site_id: number;
  package_id: number | null;
  text: string;
}
export interface DistributorOverview {
  month: string;
  period_start: string;
  period_end: string;
  as_of: string;
  is_first_level: boolean;
  sales_scope: 'self' | 'self_and_direct_children';
  month_earning: string;
  month_clawback: string;
  month_net: string;
  month_orders: number;
  month_sales: string;
  sites: DistributorOverviewSite[];
  todos: DistributorTodo[];
}
export type DistributorOverviewPeriod = 'today' | 'yesterday' | 'week' | 'month';
export type DistributorOverviewScope = 'self' | 'team';
export interface DistributorDashboard {
  period: DistributorOverviewPeriod;
  scope: DistributorOverviewScope;
  from_date: string;
  to_date: string;
  timezone: 'Asia/Shanghai';
  as_of: string;
  is_first_level: boolean;
  has_team: boolean;
  site_id: number | null;
  sites: (Pick<DistributorOverviewSite, 'site_id' | 'name' | 'status' | 'domains'> & { sales_mode: SiteSalesMode; owned: boolean })[];
  metrics: { cash_orders: number; cash_sales: string; cdk_orders: number; new_customers: number; paid_customers: number; active_customers: number; net_earning: string };
  wallet: { balance: string; available: string; pending: string; can_withdraw: boolean };
  notices: { unread: number; items: { id: number; site_id: number; site_name: string; change_count: number }[] };
  todos: DistributorTodo[];
}
export type SitePackagePatch = Pick<SitePackage, 'package_id'> & Partial<Pick<SitePackage, 'allowed' | 'enabled' | 'custom_price' | 'min_price' | 'max_price' | 'min_net_amount' | 'commission_rate_override'>>;
export interface SitePackagesPayload { site_revision: number; items: SitePackage[]; }
export interface SiteAuditLog {
  id: number;
  actor_type: string;
  actor_id: string;
  action: string;
  before_data?: Record<string, unknown> | null;
  after_data?: Record<string, unknown> | null;
  created_at: string;
}
export interface PageQuery {
  current_page?: number;
  page_size?: number;
  site_id?: number;
  distributor_id?: number;
  status?: string;
  month?: string;
  from_date?: string;
  to_date?: string;
  querystring?: string;
}
export interface SiteOrder {
  id: number;
  order_id: string;
  site_id: number | null;
  distributor_id: number | null;
  seller_distributor_id?: number | null;
  seller_distributor_username?: string | null;
  seller_is_sub_distributor?: boolean;
  source_domain: string | null;
  status: string;
  paid_amount: string;
  payable_amount: string;
  base_amount: string;
  order_type: string;
  user_id: number;
  created_at: string;
  paid_at: string | null;
  commission_mode: SiteCommissionMode | null;
  quote?: SpreadQuote | null;
  commission_rate: string | null;
  commission_amount: string;
  commission_base_amount: string;
  commission_status: string | null;
  sub_distributor_id?: number | null;
  sub_commission_amount?: string;
  /** 仅代理端返回：当前账号在这笔订单里应得的份额 */
  my_commission?: string;
}
export interface CommissionLedger {
  id: number;
  /** 收益划转行没有订单和站点 */
  order_id: number | null;
  site_id: number | null;
  distributor_id: number;
  kind: 'accrual' | 'refund' | 'sub_accrual' | 'sub_refund' | 'transfer_out';
  amount: string;
  basis_amount: string;
  refund_amount: string;
  remark: string;
  created_at: string;
}
export interface CommissionSummary {
  timezone: string;
  period_start: string;
  period_end: string;
  as_of: string;
  distributor_id: number | null;
  distributor_name: string | null;
  site_id: number | null;
  sales_order_count: number;
  sales_amount: string;
  sales_scope: 'self' | 'self_and_direct_children' | null;
  opening_net_commission: string;
  period_commission: string;
  period_refund_commission: string;
  period_refund_amount: string;
  period_net_commission: string;
  closing_net_commission: string;
  lifetime_net_commission: string;
  /** 选择站点时按站点口径不返回累计划转 */
  transferred_total: string | null;
  /** 选择了站点时不计算（全局口径） */
  available_to_transfer: string | null;
  reconciliation_text: string;
}
export interface DistributorSiteStat {
  site_id: number;
  name: string;
  status: string;
  domains: string[];
  new_users: number;
  paid_orders: number;
  paid_amount: string;
}
export interface DistributorSiteStats {
  distributor_id: number;
  sites: DistributorSiteStat[];
  totals: { new_users: number; paid_orders: number; paid_amount: string };
  note: string;
}
export const siteFeatureLabels: Record<string, string> = {
  register: '注册账号', wechat_login: '微信登录', invite: '邀请入口', invite_rewards: '邀请奖励',
  activity: '活动与补偿', about: '关于与教程', customer_service: '客服', team: '组织团队',
  promotion_code: '优惠码', invoice: '开票', cashback_credit: '返现余额抵扣', reset_quota: '配额重置',
};
export const sitePermissionLabels: Record<SiteEditPermission, string> = {
  edit_branding: '品牌与客服', edit_notice: '公告', edit_features: '功能开关',
  edit_prices: '套餐售价', edit_packages: '套餐上下架', edit_domains: '自定义域名',
};

export interface CommissionTransferAvailability {
  distributor_id: number;
  /** 只有一级代理能被平台结算 */
  is_first_level: boolean;
  balance: string;
  earned_net: string;
  transferred: string;
  available: string;
}

export interface CommissionTransferResult {
  ledger_id: number;
  amount: string;
  balance: string;
  replayed: boolean;
  earned_net: string;
  transferred: string;
  available: string;
}
