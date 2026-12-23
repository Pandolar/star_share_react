import config from '../config';
import { getCookie } from '../utils/cookies';
import type { ChatAttachment, ChatCardPayment, ChatConfig, ChatConversation, ChatMessage, ChatMessagesPage } from '../components/chat/types';
import type { HomeInfo } from '../types/homeInfo';

export type SiteFeatureName = 'register' | 'wechat_login' | 'invite' | 'invite_rewards' | 'activity' | 'about' | 'customer_service' | 'team' | 'promotion_code' | 'invoice' | 'cashback_credit' | 'reset_quota' | 'speedtest' | 'online_purchase' | 'cdk_exchange';

export interface SiteModePayload {
    mode: 'normal' | 'agent' | 'whitelabel';
    kind?: 'self' | 'generic_white' | 'agent';
    is_agent_site?: boolean;
    is_white_label: boolean;
    site_id: number | null;
    distributor_id: number | null;
    site_name: string;
    display_name?: string;
    branding: 'white_label' | 'branded' | 'self';
    sales_mode: 'cdk' | 'online' | 'hybrid';
    status: 'active' | 'paused';
    logo_url: string;
    customer_service_url: string;
    features: Partial<Record<SiteFeatureName, boolean>>;
    payment_methods: PaymentMethod[];
    notice: string;
    notice_id: string;
    enable_register: boolean;
    enable_wechat_login: boolean;
    enable_promotion_code: boolean;
    user_agreement_url: string;
    subscription_notice: string;
}

export interface ApiResponse<T = unknown> {
    code: number;
    msg: string;
    data: T;
    total?: number;
}

// 请求配置接口
interface RequestConfig extends RequestInit {
    timeout?: number;
}

// 统一使用 utils/cookies 中的实现（支持解码，且与域名策略一致）

// 获取用户认证信息
const getUserAuthHeaders = (): { [key: string]: string } => {
    const xuserid = getCookie('xuserid');
    const xtoken = getCookie('xtoken');
    const xy_uuid_token = getCookie('xy_uuid_token');
    const headers: { [key: string]: string } = {};

    if (xuserid) {
        headers['xuserid'] = xuserid;
    }

    if (xtoken) {
        headers['xtoken'] = xtoken;
    }

    if (xy_uuid_token) {
        headers['xy_uuid_token'] = xy_uuid_token;
    }

    return headers;
};

// 创建用户端请求函数
async function createUserRequest<T = unknown>(
    url: string,
    options: RequestConfig = {}
): Promise<ApiResponse<T>> {
    const {
        timeout = config.api.timeout,
        ...fetchOptions
    } = options;

    const headers = new Headers({
        'Content-Type': 'application/json',
        ...getUserAuthHeaders(),
    });
    new Headers(fetchOptions.headers).forEach((value, key) => headers.set(key, value));

    // 创建超时控制
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeout);

    try {
        const response = await fetch(url, {
            ...fetchOptions,
            headers,
            signal: controller.signal,
        });

        clearTimeout(timeoutId);

        // 处理HTTP错误
        if (!response.ok) {
            if (response.status === 401) {
                const message = '登录状态已失效，请重新登录';
                window.dispatchEvent(new CustomEvent('authFailure', { detail: { message, binding: url.startsWith('/u/wechat_bind_email/') } }));
                throw new Error(message);
            }
            if (response.status === 403) throw new Error('当前账号无权执行此操作');
            throw new Error(`HTTP Error: ${response.status}`);
        }

        // 解析响应数据
        const data: ApiResponse<T> = await response.json();

        // 检查业务错误码
        if (data.code !== undefined && data.code !== 20000) {
            // 微信账号未绑定真实邮箱：由全局闸门接管，阻止当前调用继续。
            if (Number(data.code) === 20022) {
                window.dispatchEvent(new CustomEvent('wechatEmailBindRequired', { detail: data }));
                throw new Error(data.msg || '请先绑定安全邮箱');
            }
            // 仅当为 20009（登录过期）时触发全局登录失效
            if (Number(data.code) === 20009) {
                const event = new CustomEvent('authFailure', {
                    detail: {
                        binding: url.startsWith('/u/wechat_bind_email/'),
                        message: data.msg || '登录状态已过期，请重新登录',
                        code: data.code,
                    },
                });
                window.dispatchEvent(event);
                throw new Error(data.msg || '请求失败');
            }
            // 其他非20000的业务错误，直接返回给调用方处理
            return data;
        }

        return data;
    } catch (error) {
        clearTimeout(timeoutId);

        if (error instanceof Error) {
            if (error.name === 'AbortError') {
                throw new Error('请求超时');
            }
            throw error;
        }

        throw new Error('网络错误');
    }
}

// Public user APIs are always relative so the request Host remains authoritative.
const getUserApiUrl = (path: string): string => {
    const cleanPath = path.startsWith('/') ? path : `/${path}`;
    return cleanPath;
};

// 用户认证管理
export const userAuthApi = {
    // 检查是否已登录
    isAuthenticated: (): boolean => {
        const xuserid = getCookie('xuserid');
        const xtoken = getCookie('xtoken');
        const xy_uuid_token = getCookie('xy_uuid_token');
        return !!(xuserid && xtoken && xy_uuid_token);
    },
};

// 公告API
export const announcementApi = {
    // 获取公告信息
    getPublicInfo: async (): Promise<ApiResponse<{ notice: string; about_enabled?: boolean; about_content?: string; limited_activity_enabled?: boolean; limited_activity_title?: string; limited_activity_content?: string }>> => {
        return createUserRequest(getUserApiUrl('/u/get_public_info'), {
            method: 'GET',
        });
    },

    // 获取公告信息和Home页面配置信息
    getPublicAndHomeInfo: async (): Promise<ApiResponse<{
        notice: string;
        home_info: HomeInfo;
    }>> => {
        return createUserRequest(getUserApiUrl('/u/get_public_info'), {
            method: 'GET',
        });
    },
};

// Public site configuration is resolved from the request Host by the backend.
export const siteModeApi = {
    getSiteMode: async (): Promise<ApiResponse<SiteModePayload>> => {
        return createUserRequest<SiteModePayload>(getUserApiUrl('/u/get_site_mode'), {
            method: 'GET',
        });
    },
};

// 用户信息API
export const userInfoApi = {
    // 获取用户信息
    getUserInfo: async (): Promise<ApiResponse<{
        username: string;
        email: string;
        user_active_packages: {
            package_id: string;
            package_name: string;
            level: string;
            priority: string;
            expiry_date?: string | null;
            status?: 'active' | 'frozen';
            status_text?: string;
            remaining_duration?: number | null;
            remaining_text?: string;
        };
        status: number;
        inviter_user: string;
        created_at: string;
        wechat_openid?: string;
        email_bind_required?: boolean;
        chat_email_bind_required?: boolean;
    }>> => {
        return createUserRequest(getUserApiUrl('/u/get_user_info'), {
            method: 'GET',
        });
    },

    // 发送邮箱验证码
    sendEmailCode: async (email: string): Promise<ApiResponse<any>> => {
        return createUserRequest(getUserApiUrl('/u/send_email'), {
            method: 'POST',
            body: JSON.stringify({
                email,
                type_: 'register'
            }),
        });
    },

    // 微信强制绑定邮箱：发送验证码
    sendWechatBindEmailCode: async (email: string): Promise<ApiResponse<any>> => {
        return createUserRequest(getUserApiUrl('/u/wechat_bind_email/send_code'), {
            method: 'POST',
            body: JSON.stringify({ email }),
        });
    },

    // 微信强制绑定邮箱：验证码校验 + 接管预检
    precheckWechatBindEmail: async (email: string, email_code: string): Promise<ApiResponse<any>> => {
        return createUserRequest(getUserApiUrl('/u/wechat_bind_email/precheck'), {
            method: 'POST',
            body: JSON.stringify({ email, email_code }),
        });
    },

    // 微信强制绑定邮箱：绑定或接管
    bindWechatEmail: async (params: {
        ticket: string;
        password: string;
        confirm_takeover: boolean;
        confirm_email?: string;
    }): Promise<ApiResponse<any>> => {
        return createUserRequest(getUserApiUrl('/u/wechat_bind_email/bind'), {
            method: 'POST',
            body: JSON.stringify(params),
        });
    },

    // 修改用户信息
    changeUserInfo: async (params: {
        change_type: 'username' | 'email' | 'password' | 'payment_info' | 'billing_profile';
        username?: string;
        email?: string;
        email_code?: string;
        // 为 change_type='password' 增加字段
        old_password?: string; // base64 编码
        password?: string;     // base64 编码（新密码）
        // 为 change_type='payment_info' 增加字段
        payment_info?: {
            real_name: string;
            account: string;
        };
        billing_profile?: {
            title: string;
            tax_number: string;
            confirmed: boolean;
        };
    }): Promise<ApiResponse<any>> => {
        return createUserRequest(getUserApiUrl('/u/change_user_info'), {
            method: 'POST',
            body: JSON.stringify(params),
        });
    },

    // 微信绑定
    wechatBind: async (params: {
        is_bind: boolean;
        wechat_temp_token: string;
        xuserid?: number;
        xtoken?: string;
    }): Promise<ApiResponse<any>> => {
        return createUserRequest(getUserApiUrl('/u/wechat_bind'), {
            method: 'POST',
            body: JSON.stringify(params),
        });
    },
};
export interface DeleteAccountBlocker {
    code: string;
    message: string;
}

export interface DeleteAccountPreview {
    can_delete: boolean;
    blockers: DeleteAccountBlocker[];
    consequences: {
        packages: number;
        team_memberships: number;
        owned_teams: number;
        pending_orders: number;
        cashback_available: string;
    };
    verification_methods: Array<'password' | 'email' | 'wechat'>;
    email: string | null;
    wechat_bound: boolean;
}

export const deleteAccountApi = {
    preview: async (): Promise<ApiResponse<DeleteAccountPreview>> => createUserRequest(getUserApiUrl('/u/delete_account/preview'), { method: 'GET' }),
    sendCode: async (): Promise<ApiResponse<unknown>> => createUserRequest(getUserApiUrl('/u/delete_account/send_code'), { method: 'POST', body: JSON.stringify({}) }),
    wechatQr: async (): Promise<ApiResponse<{ qr_code_url: string; ticket: string }>> => createUserRequest(getUserApiUrl('/u/delete_account/wechat_qr'), { method: 'GET' }),
    wechatQrStatus: async (ticket: string): Promise<ApiResponse<{ status: 'waiting' | 'verified'; credential?: string }>> => createUserRequest(getUserApiUrl(`/u/delete_account/wechat_qr_status?ticket=${encodeURIComponent(ticket)}`), { method: 'GET' }),
    submit: async (params: { method: 'password' | 'email' | 'wechat'; credential: string; confirmation: string }): Promise<ApiResponse<{ deleted: boolean }>> => createUserRequest(getUserApiUrl('/u/delete_account'), { method: 'POST', body: JSON.stringify(params) }),
};

 // 补偿活动API

// 补偿活动API
export interface CompensationItem {
    id: string;
    title: string;
    days: number;
    level_mode: 'fixed' | 'follow';
    level: string | null;
    category: string;
    expires_at?: string;
    claimable: boolean;
    reason: string;
}

export const compensationApi = {
    // 获取当前用户可领取的补偿活动
    getAvailable: async (): Promise<ApiResponse<CompensationItem[]>> => {
        return createUserRequest(getUserApiUrl('/u/compensation_available'), {
            method: 'GET',
        });
    },

    // 领取补偿
    claim: async (campaign_id: string): Promise<ApiResponse<any>> => {
        return createUserRequest(getUserApiUrl('/u/compensation_claim'), {
            method: 'POST',
            body: JSON.stringify({ campaign_id }),
        });
    },
};

export interface PackageInfoResponse {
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
    purchasable: boolean;
    price_source: 'main' | 'custom';
}

export interface InvoiceEligibility {
    eligible: boolean;
    reason: 'invoice_disabled' | 'below_threshold' | 'email_unbound' | 'email_not_allowed' | 'billing_profile_missing' | 'non_self_site' | null;
    original_amount: string;
    min_package_amount: string;
    discount_amount: string;
    promotion_code: string | null;
    base_amount: string;
    surcharge_rate: string;
    surcharge_amount: string;
    payable_amount: string;
    cashback_credit_amount: string;
    delivery_workdays: number;
    email: string;
    billing_profile: { title: string; tax_number: string } | null;
}

// 套餐API
export const packageUserApi = {
    getPackages: async (): Promise<ApiResponse<PackageInfoResponse[]>> => {
        return createUserRequest(getUserApiUrl('/u/package'), {
            method: 'GET',
        });
    },
    getLatestPackage: async (packageId: number): Promise<PackageInfoResponse | undefined> => {
        const response = await createUserRequest<PackageInfoResponse[]>(getUserApiUrl('/u/package'), {
            method: 'GET',
            cache: 'no-store',
        });
        if (response.code !== 20000) throw new Error(response.msg || '获取最新套餐价格失败');
        return response.data.find((pkg) => pkg.id === packageId);
    },
};

export type PaymentMethod = 'wxpay' | 'alipay';

export interface CheckoutPayment {
    success: boolean;
    trade_no: string;
    order_id: string;
    checkout_id: string;
    package_id: number;
    payment_url: string | null;
    qr_code: string | null;
    channel: string;
    pay_type: PaymentMethod;
    payable_amount: string;
    invoice_requested: boolean;
    expires_at: string | null;
    expires_in_seconds: number;
    purchase_id?: string | null;
    payment_state?: string | null;
    invalid_reason?: string | null;
    gateway_paid_at?: string | null;
    refund_status?: 'pending' | 'refunded' | null;
    refund_remark?: string | null;
}

export interface CreateOrderOptions {
    device?: 'mobile' | 'pc';
    payment_method?: PaymentMethod;
    invoice_requested?: boolean;
    checkout_id?: string;
    promotion_code?: string;
    replace_checkout_id?: string;
    use_cashback_credit?: boolean;
    expected_price?: string;
    refresh_checkout_id?: string;
}

type CheckoutQuoteErrorCode = 'package_price_changed' | 'package_unavailable';

export interface PromotionOrderSnapshot {
    code: string;
    name: string;
    discount_type: 'rate' | 'fixed';
    discount_value: number;
    scope_type: 'all' | 'packages' | 'levels';
    original_amount: string;
    discount_amount: string;
    discounted_amount: string;
}

export interface InvoiceOrderSnapshot {
    title: string;
    tax_number: string;
    email: string;
    original_amount: string;
    discount_amount: string;
    promotion_code: string | null;
    base_amount: string;
    surcharge_rate: string;
    surcharge_amount: string;
    payable_amount: string;
    delivery_workdays: number;
}

// 订单API
export const orderUserApi = {
    createOrder: async (package_id: number, extraData?: CreateOrderOptions): Promise<ApiResponse<{
        success: boolean;
        trade_no: string;
        order_id: string;
        checkout_id: string;
        payment_url: string | null;
        qr_code: string;
        channel: string;
        pay_type: string;
        base_amount?: string;
        payable_amount?: string;
        invoice_requested?: boolean;
        invoice_snapshot?: InvoiceOrderSnapshot | null;
        discount_amount?: string;
        promotion_code?: string | null;
        promotion_snapshot?: PromotionOrderSnapshot | null;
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
        purchase_id?: string | null;
        payment_state?: string | null;
        invalid_reason?: string | null;
        gateway_paid_at?: string | null;
        refund_status?: 'pending' | 'refunded' | null;
        refund_remark?: string | null;
        payment_requires_review?: boolean;
        invoice_order?: (CheckoutPayment & { invoice_snapshot?: InvoiceOrderSnapshot | null }) | null;
        expires_at?: string | null;
        expires_in_seconds?: number;
    }> & { error_code?: CheckoutQuoteErrorCode }> => {
        return createUserRequest(getUserApiUrl('/u/pay_order'), {
            method: 'POST',
            body: JSON.stringify({ package_id, ...extraData }),
        });
    },

    getCheckoutStatus: async (checkout_id: string): Promise<ApiResponse<{
        paid: boolean;
        payment_received?: boolean;
        winning_order_id: string | null;
        payment_requires_review?: boolean;
        refund_status?: 'pending' | 'refunded' | null;
        invoice_requested: boolean | null;
        expires_at?: string | null;
        expires_in_seconds?: number;
        orders: Array<{ order_id: string; checkout_id?: string | null; invoice_requested: boolean; payment_method: string | null; status: string; can_verify?: boolean; payment_state?: string | null; paid_amount?: string | number | null }>;
    }>> => {
        return createUserRequest(getUserApiUrl(`/u/checkout_status?checkout_id=${encodeURIComponent(checkout_id)}`), {
            method: 'GET',
        });
    },

    getInvoiceEligibility: async (package_id: number, promotion_code?: string, checkout_id?: string): Promise<ApiResponse<InvoiceEligibility>> => {
        const query = new URLSearchParams({ package_id: String(package_id) });
        if (promotion_code) query.set('promotion_code', promotion_code);
        if (checkout_id) query.set('checkout_id', checkout_id);
        return createUserRequest(getUserApiUrl(`/u/invoice/eligibility?${query.toString()}`), {
            method: 'GET',
        });
    },

    getCheckoutPayment: async (
        checkout_id: string,
        payment_method: PaymentMethod,
        invoice_requested = false,
        device: 'mobile' | 'pc' = 'pc',
    ): Promise<ApiResponse<CheckoutPayment>> => {
        return createUserRequest(getUserApiUrl('/u/checkout_payment'), {
            method: 'POST',
            body: JSON.stringify({ checkout_id, payment_method, invoice_requested, device }),
        });
    },

    cancelCheckout: async (checkout_id: string): Promise<ApiResponse<{ cancelled: boolean }>> => {
        return createUserRequest(getUserApiUrl('/u/checkout_cancel'), {
            method: 'POST',
            body: JSON.stringify({ checkout_id }),
        });
    },

    getOrders: async (): Promise<ApiResponse<Array<{
        order_id: string;
        package_id: number;
        package_name: string;
        status: string;
        created_at: string;
        is_cdk: boolean;
        invoice_requested: boolean;
        invoice_status?: 'not_requested' | 'awaiting_payment' | 'pending_issue' | 'processing' | 'on_hold' | 'issued' | 'cancelled' | 'payment_exception' | null;
        base_amount?: number | null;
        payable_amount?: number | null;
        paid_amount?: number | null;
    }>>> => {
        return createUserRequest(getUserApiUrl('/u/pay_order'), {
            method: 'GET',
        });
    },

    // 查询订单支付状态
    getPayStatus: async (order_id: string): Promise<ApiResponse<{}>> => {
        return createUserRequest(getUserApiUrl(`/u/get_pay_status?order_id=${order_id}`), {
            method: 'GET',
        });
    },

    // 强制查询订单支付状态
    forceGetPayStatus: async (order_id: string): Promise<ApiResponse<{}>> => {
        return createUserRequest(getUserApiUrl(`/u/force_get_pay_status?order_id=${order_id}`), {
            method: 'GET',
        });
    },
};

// 兑换激活码API
export const exchangeUserApi = {
    // 兑换CDK
    exchangeCdk: async (cdk: string): Promise<ApiResponse<any>> => {
        return createUserRequest(getUserApiUrl('/u/exchange_cdk'), {
            method: 'POST',
            body: JSON.stringify({ cdk }),
        });
    },
};

// 付费重置配额API
export const resetQuotaApi = {
    // 获取重置配额展示信息（是否开放、价格、当前用户是否可重置）
    getInfo: async (): Promise<ApiResponse<{
        enabled: boolean;
        eligible: boolean;
        price: number;
        package_name?: string;
    }>> => {
        return createUserRequest(getUserApiUrl('/u/reset_quota_info'), {
            method: 'GET',
        });
    },

    // 创建重置配额订单（支付成功后清空本周期配额）
    createOrder: async (extraData?: { device?: 'mobile' | 'pc'; payment_method?: PaymentMethod; refresh_checkout_id?: string }): Promise<ApiResponse<{
        settled?: boolean;
        success: boolean;
        trade_no: string;
        order_id: string;
        checkout_id: string;
        expires_at?: string | null;
        expires_in_seconds?: number;
        payable_amount?: string;
        payment_url: string | null;
        qr_code: string;
        channel: string;
        pay_type: PaymentMethod;
    }>> => {
        return createUserRequest(getUserApiUrl('/u/reset_quota_order'), {
            method: 'POST',
            body: JSON.stringify({ ...extraData }),
        });
    },
};



// 邀请相关API
export interface InviteCashbackCampaign {
    id: string;
    name: string;
    auto_enroll_eligible: boolean;
    starts_at: string;
    ends_at: string;
    copywriting: {
        headline: string;
        share_template: string;
        ended_message: string;
    };
}

export interface InviteCashbackEligibility {
    eligible: boolean;
    account_age_days: number;
    cash_paid_amount: number;
    package_duration_days: number;
    account_age_required: number;
    cash_paid_required: number;
    package_duration_required: number;
    account_age_met: boolean;
    cash_paid_met: boolean;
    package_duration_met: boolean;
}

export interface InviteCashbackSummary {
    available_amount: number;
    reserved_amount?: number;
    purchase_consumed_amount?: number;
    withdraw_pending_amount: number;
    withdraw_done_amount: number;
}

/** 返现活动奖励展示值，由后端按活动配置计算，仅用于页面文案。 */
export interface InviteCashbackRewardSummary {
    cashback_rate_percent: number;
    has_package_specific_rules: boolean;
    invitee_reward_enabled: boolean;
    invitee_duration_ratio_percent: number;
}

export interface InviteCashbackHistoricalCampaign {
    id: string;
    name: string;
    starts_at: string;
    ends_at: string;
    ended_message: string;
    rule_summary: {
        cashback_rate_percent: number;
        min_order_basis_amount: number;
        max_reward_orders_per_invitee: number;
        invitee_reward_enabled: boolean;
        invitee_duration_ratio_percent: number;
    };
}

export interface InviteCashbackOverview {
    config_enabled: boolean;
    active_campaign: InviteCashbackCampaign | null;
    campaign_reward_summary: InviteCashbackRewardSummary | null;
    historical_campaigns: InviteCashbackHistoricalCampaign[];
    enrollment: {
        id: number;
        campaign_id: string;
        status: 'active' | 'opted_out' | 'completed';
        activated_at: string | null;
        opted_out_at: string | null;
        activation_source: string;
    } | null;
    eligibility: InviteCashbackEligibility | null;
    cashback_summary: InviteCashbackSummary;
    withdrawal: {
        enabled: boolean;
        min_amount: number;
        notice: string;
    };
    purchase_credit?: { enabled: boolean; min_payable_amount: number };
    invite_code: string;
    invite_link: string;
    share_copy: string;
}

export interface InviteWithdrawalWorkorder {
    id: number;
    ticket_type: 'invite_withdraw';
    status: string;
    title: string;
    content: string | null;
    amount: number;
    extra_data: Record<string, unknown>;
    admin_remark: string | null;
    created_at: string | null;
    updated_at: string | null;
}


/**
 * 客服公开配置：内置客服不可用或 provider=off 时，后端只回 { enabled: false, provider }；
 * 可用时才回完整配置（已去掉 admin/scope 等敏感字段）。
 */
export type ChatDisabledConfig = { enabled: false; provider: 'chatwoot' | 'off' };
export type ChatPublicConfigRaw = ChatDisabledConfig | ChatConfig;

export const getCsConfig = async (): Promise<ChatPublicConfigRaw> => {
    const response = await createUserRequest(getUserApiUrl('/u/cs_config'), { method: 'GET' });
    if (response.code !== 20000) throw new Error(response.msg || '获取客服配置失败');
    return response.data as ChatPublicConfigRaw;
};

export const customerServiceApi = {
    getConfig: getCsConfig,
    getConversations: async (params?: { status?: string }): Promise<ChatConversation[]> => {
        const query = params?.status ? `?status=${encodeURIComponent(params.status)}` : '';
        const response = await createUserRequest(getUserApiUrl(`/u/cs_conversations${query}`), { method: 'GET' });
        if (response.code !== 20000) throw new Error(response.msg || '获取会话失败');
        return response.data as ChatConversation[];
    },
    createConversation: async (payload: { category_id?: string; subject?: string; content: string; attachment_ids: string[]; client_msg_id?: string; client_context?: Record<string, unknown> }): Promise<ChatConversation> => {
        const response = await createUserRequest(getUserApiUrl('/u/cs_conversations'), { method: 'POST', body: JSON.stringify(payload) });
        if (response.code !== 20000) throw new Error(response.msg || '创建会话失败');
        return response.data as ChatConversation;
    },
    updateConversation: async (payload: { id: number; action: 'close' | 'reopen' }): Promise<ChatConversation> => {
        const response = await createUserRequest(getUserApiUrl('/u/cs_conversations'), { method: 'PUT', body: JSON.stringify(payload) });
        if (response.code !== 20000) throw new Error(response.msg || '更新会话失败');
        return response.data as ChatConversation;
    },
    getMessages: async (params: { conversation_id: number; after_id?: number; before_id?: number; limit?: number }): Promise<ChatMessagesPage> => {
        const query = new URLSearchParams(Object.entries(params).filter(([, value]) => value !== undefined).map(([key, value]) => [key, String(value)])).toString();
        const response = await createUserRequest(getUserApiUrl(`/u/cs_messages?${query}`), { method: 'GET' });
        if (response.code !== 20000) throw new Error(response.msg || '获取消息失败');
        return response.data as ChatMessagesPage;
    },
    sendMessage: async (payload: { conversation_id: number; content: string; attachment_ids: string[]; client_msg_id?: string }): Promise<ChatMessage> => {
        const response = await createUserRequest(getUserApiUrl('/u/cs_messages'), { method: 'POST', body: JSON.stringify(payload) });
        if (response.code !== 20000) throw new Error(response.msg || '发送消息失败');
        return response.data as ChatMessage;
    },
    payCard: async (payload: { message_id: number; device?: 'pc' | 'mobile' }): Promise<ChatCardPayment> => {
        const response = await createUserRequest(getUserApiUrl('/u/cs_card_pay'), { method: 'POST', body: JSON.stringify(payload) });
        if (response.code !== 20000) throw new Error(response.msg || '创建支付失败');
        return response.data as ChatCardPayment;
    },
    markRead: async (conversation_id?: number): Promise<{ read_at: string; unread: number }> => {
        const response = await createUserRequest(getUserApiUrl('/u/cs_conversation_read'), { method: 'POST', body: JSON.stringify(conversation_id ? { conversation_id } : {}) });
        if (response.code !== 20000) throw new Error(response.msg || '标记已读失败');
        return response.data as { read_at: string; unread: number };
    },
    getUnread: async (): Promise<{ unread: number; by_conversation: Record<string, number> }> => {
        const response = await createUserRequest(getUserApiUrl('/u/cs_unread'), { method: 'GET' });
        if (response.code !== 20000) throw new Error(response.msg || '获取未读消息失败');
        return response.data as { unread: number; by_conversation: Record<string, number> };
    },
    uploadAttachment: async (payload: { data_base64: string; filename: string; mime_type?: string; conversation_id?: number }): Promise<ChatAttachment> => {
        const response = await createUserRequest(getUserApiUrl('/u/cs_attachment'), { method: 'POST', body: JSON.stringify(payload) });
        if (response.code !== 20000) throw new Error(response.msg || '上传附件失败');
        return response.data as ChatAttachment;
    },
    attachmentUrl: (id: string): string => getUserApiUrl(`/u/cs_attachment/${encodeURIComponent(id)}`),
};

export interface FeedbackAttachment {
    id: string;
    mime_type: string;
    bytes: number;
    width: number;
    height: number;
}

export interface FeedbackMessage {
    id: string;
    role: 'user' | 'admin';
    content: string;
    attachments: FeedbackAttachment[];
    created_at: string;
}

export interface FeedbackTicket {
    id: number;
    ticket_type: 'user_feedback';
    status: 'open' | 'processing' | 'resolved' | 'closed';
    category_id: string;
    title: string;
    content: string;
    admin_remark?: string | null;
    created_at?: string | null;
    updated_at?: string | null;
    last_reply_at?: string | null;
    closed_at?: string | null;
    messages: FeedbackMessage[];
    linked_order_id?: string | null;
}

export interface UserFeedbackConfig {
    enabled: boolean;
    entry_title: string;
    entry_description: string;
    notice: string;
    categories: Array<{ id: string; name: string; enabled: boolean; description: string }>;
    attachments: { enabled: boolean; max_count: number; max_upload_mb: number; max_compressed_mb: number; allowed_mime_types: string[] };
    limits: { max_title_length: number; max_content_length: number; max_open_tickets_per_user: number; max_messages_per_ticket: number; submit_cooldown_seconds: number };
}

export interface UserBadgeData {
    tabs: { invite: { unread_count: number } };
    defaults: { enabled: boolean; tabs: Record<string, { enabled: boolean; emoji: string }> };
    overrides: Record<string, string>;
}

export const feedbackApi = {
    getConfig: async (): Promise<ApiResponse<UserFeedbackConfig>> => createUserRequest(getUserApiUrl('/u/feedback_config'), { method: 'GET' }),
    getTickets: async (): Promise<ApiResponse<FeedbackTicket[]>> => createUserRequest(getUserApiUrl('/u/feedback_ticket'), { method: 'GET' }),
    createTicket: async (data: { category_id: string; title: string; content: string; attachment_ids?: string[]; linked_order_id?: string; client_context?: Record<string, string> }): Promise<ApiResponse<FeedbackTicket>> => createUserRequest(getUserApiUrl('/u/feedback_ticket'), { method: 'POST', body: JSON.stringify(data) }),
    updateTicket: async (id: number, action: 'close' | 'append', content?: string, attachment_ids?: string[]): Promise<ApiResponse<FeedbackTicket>> => createUserRequest(getUserApiUrl('/u/feedback_ticket'), { method: 'PUT', body: JSON.stringify({ id, action, content, attachment_ids }) }),
    markRead: async (): Promise<ApiResponse<{ read_at: string }>> => createUserRequest(getUserApiUrl('/u/feedback_ticket_read'), { method: 'POST' }),
    getAttachment: async (id: string): Promise<ApiResponse<{ id: string; mime_type: string; data_base64: string }>> => createUserRequest(getUserApiUrl(`/u/feedback_attachment/${encodeURIComponent(id)}`), { method: 'GET' }),
    uploadAttachment: async (data_base64: string, mime_type: string): Promise<ApiResponse<FeedbackAttachment>> => createUserRequest(getUserApiUrl('/u/feedback_attachment'), { method: 'POST', body: JSON.stringify({ data_base64, mime_type }) }),
    getBadges: async (): Promise<ApiResponse<UserBadgeData>> => createUserRequest(getUserApiUrl('/u/user_badges'), { method: 'GET' }),
    setTabBadges: async (tab_badges: Record<string, string>): Promise<ApiResponse<{ tab_badges: Record<string, string> }>> => createUserRequest(getUserApiUrl('/u/user_badges'), { method: 'PUT', body: JSON.stringify({ tab_badges }) }),
};

export const inviteCashbackApi = {
    getOverview: async (): Promise<ApiResponse<InviteCashbackOverview>> => {
        return createUserRequest(getUserApiUrl('/u/invite_cashback'), { method: 'GET' });
    },
    activate: async (): Promise<ApiResponse<InviteCashbackOverview>> => {
        return createUserRequest(getUserApiUrl('/u/invite_cashback_activate'), { method: 'POST' });
    },
    optOut: async (): Promise<ApiResponse<InviteCashbackOverview>> => {
        return createUserRequest(getUserApiUrl('/u/invite_cashback_opt_out'), { method: 'POST' });
    },
    withdraw: async (): Promise<ApiResponse<{ workorder_id: number; status: string; amount: number }>> => {
        return createUserRequest(getUserApiUrl('/u/invite_withdraw'), { method: 'POST' });
    },
    getWorkorders: async (): Promise<ApiResponse<InviteWithdrawalWorkorder[]>> => {
        return createUserRequest(getUserApiUrl('/u/invite_workorder'), { method: 'GET' });
    },
};

 // 邀请相关API
export const inviteUserApi = {
    getOverview: async (): Promise<ApiResponse<{
        inviter_id: number;
        inviter_code: string;
        invite_link: string;
        invite_eligible: boolean;
        history_package_value: number;
        min_history_package_value: number;
        invite_ineligible_reason: string;
        invitees_count: number;
        granted_orders_count: number;
        total_duration_days: number;
        cash_summary?: {
            available_amount: number;
            withdraw_pending_amount: number;
            withdraw_done_amount: number;
        };
        reward_policy_summary?: {
            reward_mode: 'duration' | 'cash';
            reward_ratio: number;
            reward_ratio_percent: number;
            invitee_reward_ratio?: number;
            invitee_reward_ratio_percent?: number;
            has_package_specific_rules: boolean;
            min_reward_duration_days: number;
        };
    }>> => {
        return createUserRequest(getUserApiUrl('/u/invite_overview'), {
            method: 'GET',
        });
    },

    getRecords: async (): Promise<ApiResponse<{
        inviter_id: number;
        invitees_count: number;
        invitees: Array<{
            user_id: number;
            masked: string;
            created_at: string;
            orders_by_package: Array<{ package_name: string; count: number }>;
            orders: Array<{
                order_id: string;
                package_id: number;
                package_name: string;
                package_price: number;
                reward_mode?: string;
                reward_status?: string;
                reward_ratio?: number | null;
                reward_amount?: number;
                reward_days?: number;
                reward_order_index?: number | null;
                created_at: string;
            }>;
            total_reward_amount?: number;
            total_reward_days?: number;
        }>;
    }>> => {
        return createUserRequest(getUserApiUrl('/u/get_inviter_data'), {
            method: 'GET',
        });
    },
};

export interface TeamPlan {
    package_id: number;
    package_name: string;
    category: string;
    level: string;
    duration: number;
    min_seats: number;
    max_seats: number;
    discount_rate: number;
    unit_price: string;
    discounted_unit_price: string;
}

export interface TeamMember {
    id: number;
    user_id: number;
    username?: string | null;
    email?: string | null;
    role: 'owner' | 'member';
    status: string;
    joined_at?: string | null;
    left_at?: string | null;
}

export interface TeamInvitation {
    id: number;
    team_id: number;
    team_name?: string | null;
    inviter_user_id: number;
    inviter_name?: string | null;
    invitee_user_id: number;
    invitee_name?: string | null;
    status: string;
    expires_at: string;
    created_at?: string;
}

export interface TeamCheckout {
    order_id: string;
    checkout_id?: string | null;
    package_id: number;
    package_name?: string | null;
    seat_count: number;
    pay_type?: PaymentMethod;
    base_amount?: string;
    payable_amount?: string;
    payment_url?: string | null;
    qr_code?: string | null;
    expires_at?: string | null;
    order_type?: 'team_initial' | 'team_change' | 'team_renewal';
    action?: 'initial' | 'change' | 'renewal' | 'expand';
    old_seat_count?: number;
    added_seats?: number;
    cycle_expires_at?: string | null;
    expires_in_seconds?: number;
    invoice_requested?: boolean;
    invoice_snapshot?: InvoiceOrderSnapshot | null;
    recoverable?: boolean;
    settled?: boolean;
    reused?: boolean;
    payment_requires_review?: boolean;
    purchase_id?: string | null;
    payment_state?: string | null;
    refund_status?: 'pending' | 'refunded' | null;
    refund_remark?: string | null;
}
export interface TeamExpansionEstimate {
    base_amount: string;
    old_seat_count: number;
    added_seats: number;
    cycle_expires_at: string;
}

export interface TeamOverview {
    team: ({
        id: number;
        team_name: string;
        owner_user_id: number;
        package_id: number;
        package_name?: string | null;
        package_level?: string | null;
        seat_count: number;
        status: string;
        starts_at?: string | null;
        expires_at?: string | null;
        pending_package_id?: number | null;
        pending_package_name?: string | null;
        pending_seat_count?: number | null;
        pending_effective_at?: string | null;
        is_owner: boolean;
    } | null);
    members: TeamMember[];
    invitations: { incoming: TeamInvitation[]; outgoing: TeamInvitation[] };
    plan_config: { enabled: boolean; min_seats: number; max_seats: number; plans: TeamPlan[] };
    pending_checkout?: TeamCheckout | null;
    seat_expansion_enabled?: boolean;
    current_user?: { email?: string | null; username?: string | null };
}

export const teamUserApi = {
    getTeam: async (): Promise<ApiResponse<TeamOverview>> => createUserRequest(getUserApiUrl('/u/team'), { method: 'GET' }),
    createOrder: async (params: {
        action: 'initial' | 'change' | 'renewal' | 'expand';
        payment_method?: PaymentMethod;
        device?: 'mobile' | 'pc';
        package_id: number;
        seat_count: number;
        team_name?: string;
        replace_pending?: boolean;
        checkout_id?: string;
        invoice_requested?: boolean;
    }): Promise<ApiResponse<TeamCheckout & { success?: boolean }>> => createUserRequest(getUserApiUrl('/u/team/order'), {
        method: 'POST',
        body: JSON.stringify(params),
    }),
    getExpansionEstimate: async (packageId: number, seatCount: number): Promise<ApiResponse<TeamExpansionEstimate>> => createUserRequest(getUserApiUrl(`/u/team/order?action=expand&package_id=${packageId}&seat_count=${seatCount}`), { method: 'GET' }),
    cancelPending: async (): Promise<ApiResponse<{ team_id: number; cancelled: boolean }>> => createUserRequest(getUserApiUrl('/u/team/cancel'), { method: 'POST' }),
    getInvoiceEligibility: async (packageId: number, seatCount: number, checkoutId?: string | null): Promise<ApiResponse<InvoiceEligibility>> => {
        const checkout = checkoutId ? `&checkout_id=${encodeURIComponent(checkoutId)}` : '';
        return createUserRequest(getUserApiUrl(`/u/team/invoice/eligibility?package_id=${packageId}&seat_count=${seatCount}${checkout}`), { method: 'GET' });
    },
    invite: async (params: { email: string }): Promise<ApiResponse<TeamInvitation>> => createUserRequest(getUserApiUrl('/u/team/invitations'), { method: 'POST', body: JSON.stringify(params) }),
    acceptInvitation: async (invitationId: number): Promise<ApiResponse<unknown>> => createUserRequest(getUserApiUrl(`/u/team/invitations/${invitationId}/accept`), { method: 'POST' }),
    rejectInvitation: async (invitationId: number): Promise<ApiResponse<unknown>> => createUserRequest(getUserApiUrl(`/u/team/invitations/${invitationId}/reject`), { method: 'POST' }),
    revokeInvitation: async (invitationId: number): Promise<ApiResponse<unknown>> => createUserRequest(getUserApiUrl(`/u/team/invitations/${invitationId}/revoke`), { method: 'POST' }),
    leave: async (): Promise<ApiResponse<unknown>> => createUserRequest(getUserApiUrl('/u/team/leave'), { method: 'POST' }),
    suspendMember: async (memberId: number): Promise<ApiResponse<unknown>> => createUserRequest(getUserApiUrl(`/u/team/members/${memberId}/suspend`), { method: 'POST' }),
    resumeMember: async (memberId: number): Promise<ApiResponse<unknown>> => createUserRequest(getUserApiUrl(`/u/team/members/${memberId}/resume`), { method: 'POST' }),
    removeMember: async (memberId: number): Promise<ApiResponse<unknown>> => createUserRequest(getUserApiUrl(`/u/team/members/${memberId}/remove`), { method: 'POST' }),
};

// 额度使用详情类型
export interface LimitUsageItem {
    scope: 'model' | 'group' | 'default';
    name: string;
    mode: 'fixed' | 'sliding';
    mode_label: string;
    limit: number;
    used: number;
    remaining: number;
    window: string;
    reset_in_seconds: number | null;
    reset_in: string | null;
    models: string[];
    model_costs: Record<string, number>;
}

export interface LimitUsageData {
    package_level: string;
    limits: LimitUsageItem[];
    expired_package?: { name: string; level?: string; expires_at: string; expired_days?: number } | null;
    usage_note?: string;
}

// 额度使用API
export const limitUsageApi = {
    // 获取当前用户额度使用详情
    getUsage: async (): Promise<ApiResponse<LimitUsageData>> => {
        return createUserRequest(getUserApiUrl('/u/limit_usage'), {
            method: 'GET',
        });
    },
};

// 导出所有用户端API
const userApi = {
    auth: userAuthApi,
    announcement: announcementApi,
    userInfo: userInfoApi,
    package: packageUserApi,
    order: orderUserApi,
    exchange: exchangeUserApi,
    invite: inviteUserApi,
    inviteCashback: inviteCashbackApi,
    team: teamUserApi,
    limitUsage: limitUsageApi,
    customerService: customerServiceApi,
};

export default userApi; 
