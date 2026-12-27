/**
 * 管理后台相关类型定义
 */

import type { ChatConversation } from '../components/chat/types';
import type { CsAssistTask } from './csAssist';

// 通用响应接口
export interface AdminApiResponse<T = any> {
    code: number;
    msg: string;
    data: T;
    total?: number;
}

export type AdminAccountStatus = 'active' | 'disabled';
export type AdminPermissionRisk = 'low' | 'medium' | 'high' | 'critical';

export interface AdminRoleSummary {
    code: string;
    name: string;
}

export interface AdminPrincipal {
    id: number;
    username: string;
    display_name: string;
    email?: string | null;
    status: AdminAccountStatus;
    is_superadmin: boolean;
    mfa_enabled: boolean;
    must_change_password: boolean;
    permissions: string[];
    roles: AdminRoleSummary[];
    session_id: string;
}

export interface AdminPermission {
    permission_key: string;
    module: string;
    label: string;
    description?: string | null;
    risk_level: AdminPermissionRisk;
}

export interface AdminRole extends AdminRoleSummary {
    description?: string | null;
    sort_order: number;
    permissions: string[];
    assigned_accounts: number;
    revision: number;
    customized?: boolean;
    updated_by?: string | null;
}


export interface AdministratorAccount {
    id: number;
    username: string;
    display_name: string;
    email?: string | null;
    status: AdminAccountStatus;
    is_superadmin: boolean;
    mfa_enabled: boolean;
    must_change_password: boolean;
    authz_version: number;
    failed_login_count: number;
    locked_until?: string | null;
    last_login_at?: string | null;
    last_login_ip?: string | null;
    last_seen_at?: string | null;
    remarks?: string | null;
    created_at?: string | null;
    updated_at?: string | null;
    role_codes: string[];
    roles: AdminRoleSummary[];
    permissions: string[];
}

export interface AdministratorSession {
    id: string;
    admin_id?: number;
    username?: string;
    display_name?: string;
    current?: boolean;
    ip?: string | null;
    user_agent?: string | null;
    created_at?: string | null;
    last_seen_at?: string | null;
    idle_expires_at?: string | null;
    absolute_expires_at?: string | null;
    mfa_verified: boolean;
    revoked_at?: string | null;
    revoke_reason?: string | null;
    active: boolean;
}

export interface AdministratorAuditRecord {
    id: number;
    admin_id?: number | null;
    admin_username?: string | null;
    session_id?: string | null;
    request_id?: string | null;
    action: string;
    permission_key?: string | null;
    resource_type?: string | null;
    resource_id?: string | null;
    result: 'success' | 'denied' | 'failure';
    reason?: string | null;
    before_data?: Record<string, unknown> | null;
    after_data?: Record<string, unknown> | null;
    ip?: string | null;
    user_agent?: string | null;
    method?: string | null;
    path?: string | null;
    error_code?: string | null;
    created_at?: string | null;
}

export interface AdminLoginResult {
    mfa_required: boolean;
    challenge_token?: string;
    expires_in_seconds?: number;
    admin_token?: string;
    principal?: AdminPrincipal;
    expires_at?: string;
}

// 通用查询参数
export interface CommonQueryParams {
    querystring?: string;
    current_page?: number;
    page_size?: number;
    order_column?: string;
    order?: 'asc' | 'desc';
}

export interface AuditLogCatalogItem {
    type: string;
    label: string;
    group: string;
    description: string;
    count: number;
}

export type AuditLogRetentionMode = 'forever' | 'days' | 'count';

export interface AuditLogRetentionRule {
    mode: Exclude<AuditLogRetentionMode, 'forever'>;
    value: number;
}

export type AuditLogRetentionPolicy = Record<string, AuditLogRetentionRule>;

export interface AuditLogRecord {
    id: number;
    type: string;
    type_label: string;
    user_id: number | null;
    ref_id: number | null;
    created_at: string | null;
    data: Record<string, unknown>;
}

export interface AuditLogQueryParams extends CommonQueryParams {
    type?: string;
    user_id?: number;
    ref_id?: number;
}

export interface AuditLogResponseData {
    list: AuditLogRecord[];
    catalog: AuditLogCatalogItem[];
    retention: AuditLogRetentionPolicy;
}

// 套餐管理相关类型
export interface Package {
    id: number;
    package_name: string;
    category: string;
    price: string;
    duration: number;
    introduce?: string;
    level: string;
    priority: number;
    status: 0 | 1;
    remarks?: string;
    created_at?: string;
    updated_at?: string;
}

export interface CreatePackageRequest {
    package_name: string;
    category: string;
    price: number;
    duration: number;
    level: string;
    priority: number;
    introduce?: string;
    status?: 0 | 1;
    remarks?: string;
}

export interface UpdatePackageRequest {
    id: number;
    package_name?: string;
    category?: string;
    price?: number;
    duration?: number;
    level?: string;
    priority?: number;
    introduce?: string;
    status?: 0 | 1;
    remarks?: string;
    preview_only?: boolean;
    impact_token?: string;
}

export interface PackageQueryParams extends CommonQueryParams {
    id?: number;
    package_name?: string;
    category?: string;
    price?: number;
    duration?: number;
    level?: string;
    priority?: number;
    status?: 0 | 1;
}

// 用户管理相关类型
export interface InvitePolicyOverride {
    enabled?: boolean;
    reward_mode?: 'duration' | 'cash';
    reward_ratio?: number;
    max_reward_order_count?: number;
    min_withdraw_amount?: number;
    package_rules?: Record<string, {
        reward_mode?: 'duration' | 'cash';
        reward_ratio?: number;
        max_reward_order_count?: number;
        min_withdraw_amount?: number;
    }>;
}

export interface InviteCashbackPackageRule {
    enabled: boolean;
    rate: number;
}

export interface InviteCashbackCampaign {
    id: string;
    name: string;
    enabled: boolean;
    auto_enroll_eligible: boolean;
    starts_at: string;
    ends_at: string;
    eligibility: {
        min_account_age_days: number;
        min_cash_paid_amount: number;
        min_package_duration_days: number;
    };
    cashback: {
        default_rate: number;
        min_order_basis_amount: number;
        max_reward_orders_per_invitee: number;
        package_rules: Record<string, InviteCashbackPackageRule>;
    };
    invitee_reward: {
        enabled: boolean;
        duration_ratio: number;
    };
    copywriting: {
        headline: string;
        share_template: string;
        ended_message: string;
    };
}

export interface InviteCashbackConfig {
    enabled: boolean;
    withdrawal: {
        enabled: boolean;
        min_amount: number;
        notice: string;
    };
    purchase_credit: {
        enabled: boolean;
        min_payable_amount: number;
    };
    campaigns: InviteCashbackCampaign[];
}
export interface InviteCashbackResponseData {
    config?: InviteCashbackConfig;
    enabled?: boolean;
    withdrawal?: InviteCashbackConfig['withdrawal'];
    purchase_credit?: InviteCashbackConfig['purchase_credit'];
    campaigns?: InviteCashbackCampaign[];
    stats?: Record<string, { enrollments: number; reward_orders: number; reward_amount: number }>;
}

export interface InviteCashbackSummary {
    enrolled_users: number;
    rewarded_inviters: number;
    rewarded_invitees: number;
    reward_orders: number;
    cashback_basis_amount: number;
    reward_amount: number;
    reserved_amount?: number;
    purchase_consumed_amount?: number;
    effective_rate: number;
    available_amount: number;
    withdraw_pending_amount: number;
    withdraw_done_amount: number;
    withdraw_ticket_count: number;
}

export interface InviteCashbackOverviewData {
    campaign: InviteCashbackCampaign;
    summary: InviteCashbackSummary;
    generated_at: string;
}

export interface InviteCashbackUserRecord {
    user_id: number;
    username?: string;
    email: string;
    activated_at?: string | null;
    reward_orders: number;
    rewarded_invitees: number;
    cashback_basis_amount: number;
    reward_amount: number;
    available_amount: number;
    withdraw_pending_amount: number;
    withdraw_done_amount: number;
}

export interface UserOwnerOption {
    id: number;
    username: string;
    parent_distributor_id: number | null;
    hostname: string;
}

export interface User {
    id: number;
    username?: string;
    email: string;
    tel?: string;
    created_at: string;
    status: 0 | 1;
    deleted_at?: string | null;
    membership_type?: 'standard' | 'exclusive' | 'released';
    owner_distributor_id?: number | null;
    owner_distributor_name?: string | null;
    membership_version?: number;
    preferences?: Record<string, any>;
    inviter_user?: number | string;
    inviter_code?: string;
    invite_bound_at?: string;
    remarks?: string;
    xy_uuid_token?: string;
    wechat_openid?: string;
    inviter?: AdminUserSummary | null;
    membership?: {
        status: 'active' | 'frozen' | 'free';
        package_id?: number | null;
        package_name?: string | null;
        category?: string | null;
        level: string;
        expires_at?: string | null;
        remaining_minutes?: number | null;
        active_count: number;
        frozen_count: number;
    };
    cash_summary?: {
        paid_orders: number;
        paid_amount: number;
    };
}

export interface CreateUserRequest {
    email: string;
    password: string;
    username?: string;
    preferences?: Record<string, any>;
    status?: 0 | 1;
    inviter_user?: number;
    invite_policy_override?: InvitePolicyOverride | Record<string, any>;
    remarks?: string;
}

export interface UpdateUserRequest {
    id: number;
    username?: string;
    email?: string;
    preferences?: Record<string, any>;
    status?: 0 | 1;
    inviter_user?: number;
    invite_policy_override?: InvitePolicyOverride | Record<string, any>;
    remarks?: string;
}

export interface UserQueryParams extends CommonQueryParams {
    id?: number;
    username?: string;
    email?: string;
    status?: 0 | 1;
    inviter_user?: number;
    preferences?: Record<string, any>;
    remarks?: string;
}

export interface AdminUserSummary {
    id: number;
    username?: string | null;
    email?: string | null;
    tel?: string | null;
    status: 0 | 1;
    created_at?: string | null;
}

export interface AdminPackageSummary {
    id: number;
    package_name: string;
    category: string;
    level: string;
    price: number;
    duration: number;
    priority: number;
    status: 0 | 1;
    introduce?: string | null;
    remarks?: string | null;
}

export interface RelatedOrderSummary {
    id: number;
    order_id: string;
    trade_no?: string | null;
    status: 'pending' | 'paid' | 'failed';
    base_amount?: number | null;
    payable_amount?: number | null;
    paid_amount?: number | null;
    paid_at?: string | null;
}

// 用户套餐记录类型
export interface UserPackage {
    id: number;
    user_id: number;
    package_id: number;
    order_id?: string;
    created_at: string;
    status: 'active' | 'frozen' | 'expired';
    way?: string;
    remaining_duration?: number;
    remarks?: string;
    user?: AdminUserSummary | null;
    package?: AdminPackageSummary | null;
    related_order?: RelatedOrderSummary | null;
}

export interface UserPackageQueryParams extends CommonQueryParams {
    id?: number;
    user_id?: number;
    package_id?: number;
    email?: string;
    order_id?: string;
    created_at?: string;
    status?: 'active' | 'frozen' | 'expired';
    remaining_duration?: number;
    remarks?: string;
}

// CDK管理相关类型
export interface CDK {
    id: number;
    cdk: string;
    status: 'used' | 'unused' | 'disabled';
    created_at: string;
    used_at?: string;
    user_id?: number;
    user_username?: string;
    user_email?: string;
    package_id: number;
    package_name?: string;
    remarks?: string;
    expires_at?: string | null;
    distributor_id?: number | null;
    distributor_name?: string;
    batch_id?: string | null;
    max_uses?: number;
    use_count?: number;
    created_by?: string;
    latest_source_domain?: string | null;
    redemption_count?: number;
}

export interface SourceDomainStats {
    total: number;
    domains: Array<{ domain: string | null; label: string; count: number }>;
}

export interface CreateCDKRequest {
    number: number;
    package_id: number;
    status?: 'used' | 'unused' | 'disabled';
    remarks?: string;
    expires_days?: number;       // 有效期天数（0=永不过期）
    distributor_id?: number | null;  // 归属分销商（null=自营）
    prefix?: string;             // CDK前缀
    max_uses?: number;           // 每码可用次数
}

export interface UpdateCDKRequest {
    id: number;
    status?: 'used' | 'unused' | 'disabled';
    package_id?: number;
    remarks?: string;
    expires_days_extend?: number;  // 延期天数
}

export interface CDKQueryParams extends CommonQueryParams {
    id?: number;
    cdk?: string;
    status?: 'used' | 'unused' | 'disabled';
    created_at?: string;
    used_at?: string;
    user_id?: number;
    package_id?: number;
    distributor_id?: number;
    batch_id?: string;
    is_expired?: boolean;
    remarks?: string;
    source_domain?: string;
}

export type ArticleStatus = 'draft' | 'published';

export interface ArticleSummary {
    identifier: string;
    title: string;
    description: string;
    status: ArticleStatus;
    created_at: string;
    updated_at: string;
    published_at?: string | null;
    revision: string;
}

export interface Article extends ArticleSummary {
    version: 1;
    format: 'markdown';
    content: string;
}

export interface SaveArticleRequest {
    identifier: string;
    title: string;
    description?: string;
    content: string;
    status: ArticleStatus;
    revision?: string;
}

// 系统配置相关类型
export interface SystemConfig {
    id: number;
    key: string;
    value: string;
    description: string;
    group: string;
    editable: boolean;
    type: 'str' | 'int' | 'bool' | 'json';
    required: boolean;
    created_at: string;
    updated_at: string;
    sensitive?: boolean;
    configured?: boolean | null;
}

export interface UpdateConfigRequest {
    key: string;
    value: string;
}

// 订单管理相关类型
export interface Order {
    id: number;
    user_id: number;
    package_id: number;
    order_id: string;
    trade_no?: string;
    created_at: string;
    status: 'pending' | 'paid' | 'failed';
    way?: string;
    remarks?: string;
    invoice_requested?: boolean;
    invoice_status?: 'not_requested' | InvoiceRecord['invoice_status'] | null;
    base_amount?: number | null;
    payable_amount?: number | null;
    paid_amount?: number | null;
    payment_state?: 'active' | 'superseded' | 'expired' | 'cancelled' | 'received' | 'fulfilled' | 'review' | 'refund_pending' | 'refunded' | null;
    invalid_reason?: string | null;
    gateway_paid_at?: string | null;
    refund_status?: 'pending' | 'refunded' | null;
    refund_remark?: string | null;
    paid_at?: string | null;
    checkout_id?: string | null;
    invoice_snapshot?: Record<string, unknown> | null;
    promotion_code?: string | null;
    discount_amount?: number | null;
    promotion_snapshot?: Record<string, unknown> | null;
    user?: AdminUserSummary | null;
    package?: AdminPackageSummary | null;
    source_domain?: string | null;
    cdk_id?: number | null;
    manual_fulfillment_allowed?: boolean;
    financial_order?: boolean;

}

export interface UpdateOrderRequest {
    id: number;
    status?: 'pending' | 'paid' | 'failed';
    remarks?: string;
}

export interface OrderQueryParams extends CommonQueryParams {
    id?: number;
    user_id?: number;
    package_id?: number;
    email?: string;
    trade_no?: string;
    order_id?: string;
    status?: 'pending' | 'paid' | 'failed';
    created_at?: string;
    way?: string;
    remarks?: string;
    source_domain?: string;
    payment_state?: string;
}
export interface InvoiceRecord {
    id: number;
    order_id: string;
    user_id: number;
    user_email: string;
    package_name: string;
    order_type?: string;
    team_id?: number | null;
    pricing_type?: 'personal' | 'team';
    original_amount?: number;
    order_status: 'pending' | 'paid' | 'failed';
    invoice_status: 'awaiting_payment' | 'pending_issue' | 'processing' | 'on_hold' | 'issued' | 'cancelled' | 'payment_exception';
    base_amount: number;
    surcharge_amount: number;
    payable_amount: number;
    paid_amount: number;
    discount_amount?: number;
    invoice_base_amount?: number;
    cashback_credit_amount?: number;
    promotion_code?: string | null;
    title: string;
    tax_number: string;
    delivery_workdays?: number;
    created_at?: string | null;
    paid_at?: string | null;
    invoice_issued_at?: string | null;
    remarks?: string | null;
    invoice_status_history?: Array<{
        from: string;
        to: string;
        at: string;
        by?: string;
        reason?: string;
    }>;
}

export type InvoiceTarget = 'processing' | 'issued' | 'on_hold' | 'pending_issue' | 'cancelled';

export interface InvoiceQueryParams extends CommonQueryParams {
    invoice_status?: string;
    order_status?: string;
    ids?: string;
}

export type AdminTeamStatus = 'pending' | 'active' | 'expired' | 'cancelled';
export type AdminTeamMemberStatus = 'invited' | 'active' | 'suspended' | 'removed' | 'left';

export interface AdminTeamUserSummary {
    id: number;
    username?: string | null;
    email?: string | null;
    status?: number;
}

export interface AdminTeamPackageSummary {
    id: number;
    package_name: string;
    category: string;
    level: string;
    price: number;
    duration: number;
}

export interface AdminTeamMemberCounts {
    active: number;
    suspended: number;
    invited: number;
    removed: number;
    left: number;
}

export interface AdminTeamRecord {
    id: number;
    team_name: string;
    owner: AdminTeamUserSummary | null;
    package: AdminTeamPackageSummary | null;
    seat_count: number;
    status: AdminTeamStatus;
    starts_at?: string | null;
    expires_at?: string | null;
    pending_package_id?: number | null;
    pending_seat_count?: number | null;
    pending_effective_at?: string | null;
    member_counts: AdminTeamMemberCounts;
    created_at?: string | null;
    updated_at?: string | null;
}

export interface AdminTeamMember {
    id: number;
    user_id: number;
    username?: string | null;
    email?: string | null;
    role: 'owner' | 'member';
    status: AdminTeamMemberStatus;
    inviter?: AdminTeamUserSummary | null;
    invited_at?: string | null;
    invite_expires_at?: string | null;
    joined_at?: string | null;
    left_at?: string | null;
    created_at?: string | null;
    updated_at?: string | null;
}

export interface AdminTeamOrder {
    id: number;
    order_id: string;
    order_type: 'team_initial' | 'team_change' | 'team_renewal';
    status: 'pending' | 'paid' | 'failed';
    package_id: number;
    old_package_id?: number | null;
    new_package_id?: number | null;
    old_seat_count?: number | null;
    new_seat_count?: number | null;
    payable_amount?: number | null;
    paid_amount?: number | null;
    paid_at?: string | null;
    created_at?: string | null;
}

export interface AdminTeamDetailData {
    team: AdminTeamRecord;
    pending_package: AdminTeamPackageSummary | null;
    members: AdminTeamMember[];
    orders: AdminTeamOrder[];
}

export interface AdminTeamQueryParams extends CommonQueryParams {
    status?: AdminTeamStatus;
    package_id?: number;
}

// 分页数据类型
export interface PaginatedData<T> {
    list: T[];
    total: number;
    current_page: number;
    page_size: number;
} 

// 可筛选运营总览
export interface DashboardQueryParams {
    start_date?: string;
    end_date?: string;
    granularity?: 'auto' | 'hour' | 'day';
    package_id?: number;
    user_status?: 'all' | 'active' | 'disabled';
}

export interface DashboardPeriod {
    start_date: string;
    end_date: string;
    previous_start_date: string;
    previous_end_date: string;
    granularity: 'hour' | 'day';
    package_id: number | null;
    user_status: 'all' | 'active' | 'disabled';
    timezone: string;
}

export interface DashboardSummary {
    new_users: number;
    paid_orders: number;
    revenue: number;
    paid_users: number;
    first_paid_users: number;
    package_grants: number;
    cdk_redemptions: number;
    average_order_value: number;
    arppu: number;
    payment_success_rate: number;
    repeat_purchase_rate: number;
    new_user_paid_conversion: number;
}

export interface DashboardTrendPoint {
    bucket: string;
    new_users: number;
    paid_orders: number;
    revenue: number;
    paid_users: number;
    first_paid_users: number;
    package_grants: number;
    cdk_redemptions: number;
    average_order_value: number;
}

export interface DashboardPackagePerformance {
    package_id: number;
    package_name: string;
    category: string;
    level: string;
    paid_orders: number;
    revenue: number;
    average_order_value: number;
}

export interface DashboardInventory {
    total_users: number;
    active_users: number;
    disabled_users: number;
    active_package_records: number;
    active_package_users: number;
    frozen_package_records: number;

    unused_cdks: number;
    disabled_cdks: number;
    pending_orders: number;
    packages_on_sale: number;
    lifetime_paid_orders: number;
    lifetime_paid_users: number;
    lifetime_revenue: number;
}

export interface DashboardData {
    period: DashboardPeriod;
    summary: DashboardSummary;
    previous_summary: DashboardSummary;
    trend: DashboardTrendPoint[];
    previous_trend: DashboardTrendPoint[];
    dimensions: {
        order_status: Array<{ key: 'pending' | 'paid' | 'failed'; label: string; count: number }>;
        acquisition_sources: Array<{ key: 'purchase' | 'exchange' | 'other'; label: string; count: number }>;
        top_packages: DashboardPackagePerformance[];
    };
    inventory: DashboardInventory;
    package_options: Array<{
        id: number;
        package_name: string;
        category: string;
        level: string;
        status: 0 | 1;
    }>;
    meta: {
        generated_at: string;
        max_range_days: number;
        revenue_definition: string;
        package_filter_note: string;
    };
}


export interface InvitePolicyConfig {
    enabled: boolean;
    bind_only_on_register: boolean;
    reward_only_paid_purchase: boolean;
    exclude_exchange_orders: boolean;
    default_policy: {
        reward_mode: 'duration' | 'cash';
        reward_ratio: string | number;
        max_reward_order_count: number;
        min_withdraw_amount: string | number;
    };
    package_rules: Record<string, any>;
}

export interface InvitePolicyResponseData {
    policy: InvitePolicyConfig;
    docs?: Record<string, any>;
}

export interface InviteRewardRecord {
    id: number;
    order_id: string;
    user_id: number;
    invitee_email?: string;
    inviter_id: number;
    package_id: number;
    package_name: string;
    package_price: number;
    status: 'pending' | 'paid' | 'failed';
    invite_reward_status?: string;
    invite_reward_mode?: 'duration' | 'cash';
    invite_reward_ratio?: number | null;
    invite_reward_order_index?: number | null;
    invite_reward_days?: number;
    invite_reward_amount?: number;
    invite_reward_processed_at?: string | null;
    invite_withdraw_ticket_id?: number | null;
    invite_cashback_campaign_id?: string | null;
    invite_cashback_basis_amount?: number;
    created_at: string;
    invite_reward_meta?: Record<string, any>;
    invite_reward_remark?: string;
}

export interface InviteRewardQueryParams extends CommonQueryParams {
    inviter_id?: number;
    user_id?: number;
    invite_reward_status?: string;
    invite_reward_mode?: 'duration' | 'cash';
}

export interface WorkOrderMessage {
    id: string;
    role: 'user' | 'admin';
    content: string;
    attachments: Array<{ id: string; mime_type: string; bytes: number; width: number; height: number }>;
    created_at: string;
}

export interface WorkOrder {
    id: number;
    user_id: number;
    ticket_type: string;
    status: string;
    title: string;
    content?: string;
    amount?: number;
    category_id?: string | null;
    messages?: WorkOrderMessage[];
    last_reply_at?: string | null;
    closed_at?: string | null;
    extra_data?: Record<string, unknown> & { withdraw_account?: { real_name?: string; account?: string } };
    admin_remark?: string;
    handled_admin?: string;
    handled_at?: string | null;
    created_at?: string | null;
    updated_at?: string | null;
}

export interface WorkOrderQueryParams extends CommonQueryParams {
    ticket_type?: string;
    status?: string;
    user_id?: number;
}

export interface UpdateWorkOrderRequest {
    id: number;
    status?: string;
    admin_remark?: string;
}

export interface BatchUpdateWorkOrderRequest {
    ids: number[];
    status: 'paid';
    admin_remark?: string;
}

export interface BatchUpdateWorkOrderResult {
    ids: number[];
    status: 'paid';
    updated_count: number;
}

export interface AdminCsUserProfile {
    username: string | null;
    email: string | null;
    tel: string | null;
    status: number;
    created_at: string | null;
    remarks: string;
}

export interface AdminCsBillingSummary {
    billing_profile: { title: string; tax_number?: string } | null;
    current_package: { name: string; category: string; level: string; status: string; remaining_duration: number | null; activated_at: string | null } | null;
    paid_orders: number;
    paid_amount: number;
    last_paid_at: string | null;
    entitlements: (NonNullable<AdminCsBillingSummary['current_package']> & { source: 'personal' | 'team'; expires_at: string | null })[];
    has_entitlement: boolean;
}

export interface AdminCsUserSummary {
    id: number;
    profile: AdminCsUserProfile;
    billing: AdminCsBillingSummary;
}

export interface AdminCsConversation extends ChatConversation {
    product_id?: number;
    user: AdminCsUserSummary;
    waiting_seconds: number | null;
    assigned_admin: string | null;
    source_domain?: string | null;
    taken_over: boolean;
    internal_remark: string;
    is_pinned: boolean;
    group_id: string | null;
    user_last_read_message_id: number | null;
    user_last_read_at: string | null;
    handler?: 'human' | 'ai';
    ai_state?: 'idle' | 'waiting' | 'running' | 'draft_pending';
    ai_revision?: number;
    ai_due_at?: string | null;
    incident_id?: string | null;
    follow_up_at?: string | null;
    follow_up_state?: 'waiting_user' | 'waiting_internal' | 'escalated' | null;
    handoff_reason?: string | null;
    reply_diagnosis?: { code: string; label: string; detail: string; at?: string | null } | null;
    sla_overdue?: boolean;
    assist?: CsAssistTask | null;
}

export interface AdminCsPurchaseOrder {
    id: number;
    order_id: string;
    package_name: string | null;
    order_type: string;
    status: 'paid';
    paid_amount: string | null;
    cashback_credit_amount: string;
    created_at: string | null;
    paid_at: string | null;
    invoice_requested?: boolean;
    invoice_status?: string | null;
}

export interface AdminCsProductContext {
    external: {
        version: number;
        as_of: string;
        billing?: { model: string; summary?: string };
        account?: Record<string, string | number | boolean>;
        balances?: Array<{ key: string; label: string; remaining: number; total?: number; unit?: string; reset_at?: string }>;
        subscriptions?: Array<{ id?: string; plan_name: string; status: string; started_at?: string; expires_at?: string; auto_renew?: boolean; seats?: number; features?: string[] }>;
        orders?: Array<{ id?: string; plan_name: string; amount: string; currency: string; status: string; created_at?: string; paid_at?: string }>;
        links?: Record<string, string>;
        extra?: Record<string, string | number | boolean>;
    } | null;
    as_of: string | null;
    received_at: string | null;
    stale: boolean;
    source?: string;
    error: string | null;
    can_refresh: boolean;
    product: { id: number; key: string; name: string };
}

export interface AdminCsConversationDetail extends AdminCsConversation {
    purchase_history: {
        orders: AdminCsPurchaseOrder[];
        total: number;
        current_page: number;
        page_size: number;
    };
    product_context?: AdminCsProductContext;
}

export interface AdminCsStats {
    total: number;
    open: number;
    processing: number;
    resolved: number;
    closed: number;
    unread_total: number;
    awaiting_reply: number;
}
