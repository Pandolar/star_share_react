import dayjs from 'dayjs';

export type PermissionKey =
  | 'can_login'
  | 'can_generate_cdk'
  | 'can_withdraw'
  | 'can_create_sub_distributor';

export type DetailTabKey = 'account' | 'discount' | 'wallet' | 'sites' | 'subs';

export interface DiscountConfig {
  overall?: number;
  packages?: Record<string, number>;
}

export interface BusinessSummary {
  site_count: number;
  active_site_count: number;
  primary_domain: string | null;
  sales_modes: string[];
  product_count: number;
  customer_count: number;
  monthly_sales: number;
  monthly_earnings: number;
}

export interface Distributor {
  id: number;
  username: string;
  status: number;
  remarks?: string;
  balance?: number;
  level?: number;
  default_cdk_expire_days?: number;
  expires_at?: string | null;
  discount_active?: boolean;
  can_login?: boolean;
  can_generate_cdk?: boolean;
  discount_config?: DiscountConfig;
  can_withdraw?: boolean;
  can_create_sub_distributor?: boolean;
  display_name?: string;
  business_status?: 'active' | 'paused' | 'closed';
  parent_distributor_id?: number | null;
  created_at?: string;
  updated_at?: string;
  business_summary?: BusinessSummary;
}

export interface DistributorFormState {
  username: string;
  password: string;
  status: number;
  remarks: string;
  resetPassword: boolean;
  level: number;
  defaultCdkExpireDays: number;
  expiresAt: string;
  can_login: boolean;
  can_generate_cdk: boolean;
  can_withdraw: boolean;
  can_create_sub_distributor: boolean;
  displayName: string;
  salesMode: 'cdk' | 'online' | 'hybrid';
}

export interface BalanceLog {
  id: number;
  change_amount: number;
  balance_after: number;
  type: string;
  remarks?: string;
  batch_id?: string;
  created_at: string;
}

export interface PackageOption {
  id: number;
  package_name: string;
  price?: string | number;
  status?: number;
}

export const DEFAULT_FORM: DistributorFormState = {
  username: '',
  password: '',
  status: 1,
  resetPassword: false,
  remarks: '',
  level: 1,
  defaultCdkExpireDays: 90,
  expiresAt: dayjs().add(365, 'day').format('YYYY-MM-DD'),
  can_login: true,
  can_generate_cdk: true,
  can_withdraw: true,
  can_create_sub_distributor: false,
  displayName: '',
  salesMode: 'cdk',
};

export const PERMISSIONS: Array<{ key: PermissionKey; label: string; description: string }> = [
  {
    key: 'can_login',
    label: '登录分销商后台',
    description: '关闭后立即终止所有设备会话，并阻止后续登录。',
  },
  {
    key: 'can_generate_cdk',
    label: '余额生成卡密',
    description: '允许按最终折后价扣减余额并生成当前账号名下的卡密。',
  },
  {
    key: 'can_withdraw',
    label: '申请提现',
    description: '允许该代理申请收益提现。',
  },
  {
    key: 'can_create_sub_distributor',
    label: '管理二级代理',
    description: '允许一级代理创建和管理二级代理，默认关闭。',
  },
];

export const SITE_STATUS_LABEL: Record<string, string> = {
  active: '正常经营',
  paused: '暂停新销售',
  pending_approval: '待审核',
};

export const toOptionalNumber = (raw: string): number | undefined => {
  if (!raw.trim()) return undefined;
  const num = Number(raw);
  return Number.isNaN(num) ? undefined : num;
};

export const formatMoney = (value: number | string | undefined) => `¥${Number(value || 0).toFixed(2)}`;

export const formatDiscount = (rate: number) =>
  rate >= 1 ? '原价' : `${Number((rate * 10).toFixed(2))} 折`;

/** 折扣统一写成「0.8 = 8 折」，避免与分成比例的百分数混用 */
export const discountText = (rate: number) =>
  rate >= 1 ? '原价' : `${Number(rate.toFixed(2))} = ${formatDiscount(rate)}`;

export const formatDateTime = (value?: string | null) =>
  value ? dayjs(value).format('YYYY-MM-DD HH:mm') : '—';

export const formatDate = (value?: string | null) =>
  value ? dayjs(value).format('YYYY-MM-DD') : '永久有效';

export const formFromDistributor = (distributor: Distributor): DistributorFormState => ({
  username: distributor.username,
  password: '',
  status: distributor.status,
  resetPassword: false,
  remarks: distributor.remarks || '',
  level: distributor.level || 1,
  defaultCdkExpireDays: distributor.default_cdk_expire_days ?? 90,
  expiresAt: distributor.expires_at ? dayjs(distributor.expires_at).format('YYYY-MM-DD') : '',
  can_login: distributor.can_login !== false,
  can_generate_cdk: distributor.can_generate_cdk !== false,
  can_withdraw: distributor.can_withdraw !== false,
  can_create_sub_distributor: distributor.can_create_sub_distributor === true,
  displayName: distributor.display_name || '',
  salesMode: 'cdk',
});

export const discountSummary = (distributor: Distributor) => {
  const config = distributor.discount_config || {};
  const packageCount = Object.keys(config.packages || {}).length;
  const overall = config.overall != null ? discountText(Number(config.overall)) : '未设整体折扣';
  return `等级 ${distributor.level || 1} · ${overall} / ${packageCount} 个套餐单独设置`;
};
