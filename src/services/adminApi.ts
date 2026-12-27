import axios from 'axios';
import type { AxiosInstance } from 'axios';
import type { ConversationAggregate, PerformanceAlert, PerformanceAlertEvent, PerformanceEndpoint, PerformanceSettings, PerformanceSummaryData, PerformanceTrendItem } from '../types/performance';
import type { UsageDay, UsageModel, UsageOverviewData, UsageSummary, UsageUserRow } from '../types/usage';
import type { AssistMode, CsAssistTask, CsDraftMeta } from '../types/csAssist';
import { storage as storageConfig } from '../config';
import type {
    AdminApiResponse,
    Package,
    CreatePackageRequest,
    UpdatePackageRequest,
    PackageQueryParams,
    User,
    UserOwnerOption,
    CreateUserRequest,
    UpdateUserRequest,
    UserQueryParams,
    UserPackage,
    UserPackageQueryParams,
    CDK,
    CreateCDKRequest,
    UpdateCDKRequest,
    CDKQueryParams,
    SystemConfig,
    UpdateConfigRequest,
    Order,
    UpdateOrderRequest,
    OrderQueryParams,
    InvitePolicyResponseData,
    InviteCashbackConfig,
    InviteCashbackResponseData,
    InviteCashbackOverviewData,
    InviteCashbackUserRecord,
    InviteRewardRecord,
    InviteRewardQueryParams,
    WorkOrder,
    WorkOrderQueryParams,
    UpdateWorkOrderRequest,
    BatchUpdateWorkOrderRequest,
    BatchUpdateWorkOrderResult,
    InvoiceRecord,
    InvoiceQueryParams,
    InvoiceTarget,
    AuditLogQueryParams,
    AuditLogResponseData,
    AuditLogRetentionPolicy,
    DashboardData,
    DashboardQueryParams,
    Article,
    ArticleSummary,
    SaveArticleRequest,
    SourceDomainStats,
    AdminTeamDetailData,
    AdminTeamQueryParams,
    AdminTeamRecord,
    AdminCsConversation,
    AdminCsConversationDetail,
    AdminCsProductContext,
    AdminCsStats,
    AdminLoginResult,
    AdminPermission,
    AdminPrincipal,
    AdminRole,
    AdministratorAccount,
    AdministratorAuditRecord,
    AdministratorSession,
} from '../types/admin';
import type { ChatAttachment, ChatConversation, ChatMessage } from '../components/chat/types';

export interface PagePatchState {
    host: string;
    revision: number;
    active: { path: string; source: string; selectors: string[] };
    previous: { path: string; source: string; selectors: string[] } | null;
}

/**
 * 管理后台API服务类
 * 处理所有与后台管理相关的API请求
 */
class AdminApiService {
    private api: AxiosInstance;
    private readonly tokenKey: string;
    private csConversationRequests = new Map<string, Promise<{ data: AdminCsConversation[]; total: number }>>();

    constructor() {
        // 读取存储key（默认使用配置中的 key）
        this.tokenKey = (storageConfig && storageConfig.tokenKey) || 'admin_token';

        // 创建axios实例
        this.api = axios.create({
            baseURL: process.env.REACT_APP_API_BASE_URL || '',
            timeout: 30000,
        });

        // 请求拦截器 - 添加认证token
        this.api.interceptors.request.use(
            (config) => {
                const adminToken = this.getAdminToken();
                if (adminToken) {
                    config.headers.admin_token = adminToken;
                }
                return config;
            },
            (error) => Promise.reject(error)
        );

        // 响应拦截器 - 处理认证错误
        this.api.interceptors.response.use(
            (response) => {
                if (response.data?.code === 20009) this.invalidateAdminSession();
                return response;
            },
            (error) => {
                if (error.response?.data?.code === 20009) this.invalidateAdminSession();
                return Promise.reject(error);
            }
        );
    }

    private invalidateAdminSession(): void {
        this.clearAdminToken();
        window.dispatchEvent(new Event('admin-auth-invalid'));
        if (window.location.pathname.startsWith('/star-admin') && window.location.pathname !== '/star-admin/login') {
            window.location.assign('/star-admin/login');
        }
    }

    /**
     * 获取管理员token
     */
    private getAdminToken(): string | null {
        try {
            const fromLocal = localStorage.getItem(this.tokenKey);
            if (fromLocal) return fromLocal;
        } catch (_) {
            // ignore
        }

        // 尝试从 cookie 读取（作为兜底方案）
        try {
            const name = `${this.tokenKey}=`;
            const decodedCookie = decodeURIComponent(document.cookie || '');
            const ca = decodedCookie.split(';');
            for (let c of ca) {
                while (c.charAt(0) === ' ') c = c.substring(1);
                if (c.indexOf(name) === 0) {
                    return c.substring(name.length, c.length);
                }
            }
        } catch (_) {
            // ignore
        }
        return null;
    }

    hasAdminToken(): boolean {
        return Boolean(this.getAdminToken());
    }

    /**
     * 保存管理员token
     */
    private setAdminToken(token: string, expiresAt?: string): void {
        // Prefer localStorage, with a persistent cookie fallback for browsers where it is unavailable.
        let written = false;
        try {
            const testKey = `__ls_test___${Date.now()}`;
            localStorage.setItem(testKey, '1');
            localStorage.removeItem(testKey);
            localStorage.setItem(this.tokenKey, token);
            written = true;
        } catch {
            written = false;
        }

        try {
            const expiry = expiresAt ? new Date(expiresAt) : null;
            if (expiry && !Number.isNaN(expiry.getTime()) && expiry.getTime() > Date.now()) {
                document.cookie = `${this.tokenKey}=${encodeURIComponent(token)}; expires=${expiry.toUTCString()}; path=/; SameSite=Lax`;
            }
        } catch {
            // ignore
        }

        if (!written) {
            try {
                sessionStorage.setItem(this.tokenKey, token);
            } catch {
                // ignore
            }
        }
    }

    /**
     * 清除管理员token
     */
    private clearAdminToken(): void {
        try { localStorage.removeItem(this.tokenKey); } catch {}
        try { sessionStorage.removeItem(this.tokenKey); } catch {}
        try {
            // 通过设置过期时间清除 cookie
            document.cookie = `${this.tokenKey}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/; SameSite=Lax`;
        } catch {
            // ignore
        }
    }

    /**
     * 构建查询参数字符串
     */
    private buildQueryString(params: Record<string, any>): string {
        const searchParams = new URLSearchParams();
        Object.entries(params).forEach(([key, value]) => {
            if (value !== undefined && value !== null && value !== '') {
                searchParams.append(key, String(value));
            }
        });
        return searchParams.toString();
    }

    // ==================== 认证相关 ====================

    /**
     * 管理员登录
     */
    async login(username: string, password: string): Promise<AdminApiResponse<AdminLoginResult>> {
        const response = await this.api.post('/star/auth/login', { username, password });
        if (response.data.code === 20000 && response.data.data?.admin_token) {
            this.setAdminToken(response.data.data.admin_token, response.data.data.expires_at);
        }
        return response.data;
    }

    async verifyMfa(challenge_token: string, code: string): Promise<AdminApiResponse<AdminLoginResult>> {
        const response = await this.api.post('/star/auth/mfa/verify', { challenge_token, code });
        if (response.data.code === 20000 && response.data.data?.admin_token) {
            this.setAdminToken(response.data.data.admin_token, response.data.data.expires_at);
        }
        return response.data;
    }

    async getMe(): Promise<AdminApiResponse<AdminPrincipal>> {
        const response = await this.api.get('/star/auth/me');
        return response.data;
    }

    async logout(): Promise<void> {
        try {
            if (this.getAdminToken()) await this.api.post('/star/auth/logout');
        } finally {
            this.clearAdminToken();
            window.dispatchEvent(new Event('admin-auth-invalid'));
        }
    }

    clearLocalSession(): void {
        this.clearAdminToken();
    }

    async changeOwnPassword(current_password: string, new_password: string): Promise<AdminApiResponse> {
        const response = await this.api.post('/star/auth/change-password', { current_password, new_password });
        return response.data;
    }

    async setupMfa(): Promise<AdminApiResponse<{ secret: string; otpauth_uri: string }>> {
        const response = await this.api.post('/star/auth/mfa/setup');
        return response.data;
    }

    async enableMfa(code: string): Promise<AdminApiResponse> {
        const response = await this.api.post('/star/auth/mfa/enable', { code });
        return response.data;
    }

    async disableMfa(password: string, code: string): Promise<AdminApiResponse> {
        const response = await this.api.post('/star/auth/mfa/disable', { password, code });
        return response.data;
    }

    async getOwnSessions(): Promise<AdminApiResponse<AdministratorSession[]>> {
        const response = await this.api.get('/star/auth/sessions');
        return response.data;
    }

    async revokeOwnSession(id: string): Promise<AdminApiResponse<{ current: boolean }>> {
        const response = await this.api.delete(`/star/auth/sessions/${encodeURIComponent(id)}`);
        return response.data;
    }

    async getAdministratorAccounts(params: { current_page?: number; page_size?: number; querystring?: string; status?: string } = {}): Promise<AdminApiResponse<AdministratorAccount[]>> {
        const response = await this.api.get(`/star/admin/accounts?${this.buildQueryString(params)}`);
        return response.data;
    }

    async createAdministratorAccount(data: {
        username: string; display_name: string; email?: string; password: string;
        role_codes: string[]; remarks?: string;
    }): Promise<AdminApiResponse<AdministratorAccount>> {
        const response = await this.api.post('/star/admin/accounts', data);
        return response.data;
    }

    async updateAdministratorAccount(data: {
        id: number; display_name?: string; email?: string | null; status?: 'active' | 'disabled';
        role_codes?: string[]; remarks?: string;
    }): Promise<AdminApiResponse<AdministratorAccount>> {
        const response = await this.api.put('/star/admin/accounts', data);
        return response.data;
    }

    async deleteAdministratorAccount(id: number): Promise<AdminApiResponse> {
        const response = await this.api.delete('/star/admin/accounts', { data: { id } });
        return response.data;
    }

    async resetAdministratorPassword(id: number, new_password: string): Promise<AdminApiResponse<{ sessions_revoked: number }>> {
        const response = await this.api.post(`/star/admin/accounts/${id}/reset-password`, { new_password });
        return response.data;
    }

    async resetAdministratorMfa(id: number): Promise<AdminApiResponse<{ sessions_revoked: number }>> {
        const response = await this.api.post(`/star/admin/accounts/${id}/reset-mfa`);
        return response.data;
    }

    async getAdministratorRoles(): Promise<AdminApiResponse<AdminRole[]>> {
        const response = await this.api.get('/star/admin/roles');
        return response.data;
    }


    async updateAdministratorRole(data: { code: string; name?: string; description?: string; permissions: string[]; revision: number }): Promise<AdminApiResponse<{ revision: number; sessions_revoked: number; affected_accounts: number }>> {
        const response = await this.api.put('/star/admin/roles', data);
        return response.data;
    }

    async resetAdministratorRole(data: { code: string; revision: number }): Promise<AdminApiResponse<{ revision: number; sessions_revoked: number; affected_accounts: number }>> {
        const response = await this.api.put('/star/admin/roles', { ...data, reset: true });
        return response.data;
    }

    async getAdministratorPermissions(): Promise<AdminApiResponse<AdminPermission[]>> {
        const response = await this.api.get('/star/admin/permissions');
        return response.data;
    }

    async getAdministratorSessions(params: { admin_id?: number; active?: boolean } = {}): Promise<AdminApiResponse<AdministratorSession[]>> {
        const response = await this.api.get(`/star/admin/sessions?${this.buildQueryString(params)}`);
        return response.data;
    }

    async revokeAdministratorSession(id: string): Promise<AdminApiResponse<{ current: boolean }>> {
        const response = await this.api.delete(`/star/admin/sessions/${encodeURIComponent(id)}`);
        return response.data;
    }

    async getAdministratorAuditLogs(params: { current_page?: number; page_size?: number; admin_id?: number; action?: string; result?: string; permission_key?: string; querystring?: string } = {}): Promise<AdminApiResponse<AdministratorAuditRecord[]>> {
        const response = await this.api.get(`/star/admin/audit-logs?${this.buildQueryString(params)}`);
        return response.data;
    }


    // ==================== 套餐管理 ====================

    /**
     * 创建套餐
     */
    async createPackage(data: CreatePackageRequest): Promise<AdminApiResponse<Package>> {
        const response = await this.api.post('/star/package', data);
        return response.data;
    }

    /**
     * 查询套餐列表
     */
    async getPackages(params: PackageQueryParams = {}): Promise<AdminApiResponse<Package[]>> {
        const queryString = this.buildQueryString(params);
        const response = await this.api.get(`/star/package?${queryString}`);
        return response.data;
    }

    /**
     * 更新套餐
     */
    async updatePackage(data: UpdatePackageRequest): Promise<AdminApiResponse> {
        const response = await this.api.put('/star/package', data);
        return response.data;
    }

    /**
     * 删除套餐
     */
    async deletePackage(id: number): Promise<AdminApiResponse> {
        const response = await this.api.delete('/star/package', { data: { id } });
        return response.data;
    }

    // ==================== 用户管理 ====================

    /**
     * 创建用户
     */
    async createUser(data: CreateUserRequest): Promise<AdminApiResponse<User>> {
        const response = await this.api.post('/star/user', data);
        return response.data;
    }

    /**
     * 查询用户列表
     */
    async getUsers(params: UserQueryParams = {}): Promise<AdminApiResponse<User[]>> {
        const queryString = this.buildQueryString(params);
        const response = await this.api.get(`/star/user?${queryString}`);
        return response.data;
    }
    async getUserOwners(): Promise<AdminApiResponse<UserOwnerOption[]>> {
        const response = await this.api.get('/star/user/ownership');
        return response.data;
    }

    async changeUserOwner(data: { id: number; membership_version: number; owner_distributor_id: number | null; reason: string }): Promise<AdminApiResponse> {
        const response = await this.api.post('/star/user/ownership', data);
        return response.data;
    }


    /**
     * 更新用户
     */
    async updateUser(data: UpdateUserRequest): Promise<AdminApiResponse> {
        const response = await this.api.put('/star/user', data);
        return response.data;
    }

    /**
     * 删除用户
     */
    async deleteUser(id: number): Promise<AdminApiResponse> {
        const response = await this.api.delete('/star/user', { data: { id } });
        return response.data;
    }

    /**
     * 清除用户限速
     */
    async clearUserLimit(userId: number): Promise<AdminApiResponse> {
        const response = await this.api.get(`/star/clear_user_limit?user_id=${userId}`);
        return response.data;
    }

    async refreshUserPackages(userId: number): Promise<AdminApiResponse<{ user_id: number; packages: Record<string, unknown> }>> {
        const response = await this.api.post('/star/refresh_user_packages', { user_id: userId });
        return response.data;
    }

    // ==================== 用户套餐记录 ====================

    /**
     * 查询用户套餐记录
     */
    async getUserPackages(params: UserPackageQueryParams = {}): Promise<AdminApiResponse<UserPackage[]>> {
        const queryString = this.buildQueryString(params);
        const response = await this.api.get(`/star/user_packages?${queryString}`);
        return response.data;
    }

    async updateUserPackage(data: { id: number; package_id?: number; status?: string; created_at?: string; remaining_duration?: number | null; remarks?: string }): Promise<AdminApiResponse<UserPackage>> {
        const response = await this.api.put('/star/user_packages', data);
        return response.data;
    }

    async deleteUserPackage(id: number): Promise<AdminApiResponse> {
        const response = await this.api.delete('/star/user_packages', { data: { id } });
        return response.data;
    }

    // ==================== CDK管理 ====================

    /**
     * 查询CDK列表
     */
    async getCDKs(params: CDKQueryParams = {}): Promise<AdminApiResponse<CDK[]>> {
        const queryString = this.buildQueryString(params);
        const response = await this.api.get(`/star/cdk?${queryString}`);
        return response.data;
    }

    async getCDKSourceStats(): Promise<AdminApiResponse<SourceDomainStats>> {
        const response = await this.api.get('/star/cdk/source_stats');
        return response.data;
    }

    /**
     * 批量生成CDK
     */
    async createCDKs(data: CreateCDKRequest): Promise<AdminApiResponse<{ batch_id: string; count: number }>> {
        const response = await this.api.post('/star/cdk', data);
        return response.data;
    }

    /**
     * 更新CDK
     */
    async updateCDK(data: UpdateCDKRequest): Promise<AdminApiResponse> {
        const response = await this.api.put('/star/cdk', data);
        return response.data;
    }

    /**
     * 删除CDK（支持单个ID、ID列表或批次）
     */
    async deleteCDK(id: number): Promise<AdminApiResponse> {
        const response = await this.api.delete('/star/cdk', { data: { ids: [id] } });
        return response.data;
    }

    /**
     * 批量删除CDK（按ID列表或批次ID）
     */
    async deleteCDKs(params: { ids?: number[]; batch_id?: string }): Promise<AdminApiResponse> {
        const response = await this.api.delete('/star/cdk', { data: params });
        return response.data;
    }

    /**
     * 导出CDK（full=完整模式，distribute=分发模式）
     */
    async exportCDKs(params: {
        distributor_id?: number | null;
        status?: string;
        batch_id?: string;
        package_id?: number;
        mode?: 'full' | 'distribute';
    }): Promise<Blob> {
        const response = await this.api.post('/star/cdk/export', params, { responseType: 'blob' });
        return response.data;
    }

    /**
     * 获取CDK使用日志
     */
    async getCDKUsageLog(params: {
        cdk_id?: number;
        user_id?: number;
        distributor_id?: number;
        cdk_code?: string;
        page?: number;
        page_size?: number;
    } = {}): Promise<AdminApiResponse<any[]>> {
        const queryString = this.buildQueryString(params);
        const response = await this.api.get(`/star/cdk/usage_log?${queryString}`);
        return response.data;
    }

    /**
     * 统一审计日志：支持类型、用户、关联ID和全文筛选。
     */
    async getAuditLogs(params: AuditLogQueryParams = {}): Promise<AdminApiResponse<AuditLogResponseData>> {
        const queryString = this.buildQueryString(params);
        const response = await this.api.get(`/star/audit_logs?${queryString}`);
        return response.data;
    }

    async updateAuditLogRetention(retention: AuditLogRetentionPolicy): Promise<AdminApiResponse<{
        retention: AuditLogRetentionPolicy;
        deleted: number;
        deleted_by_type: Record<string, number>;
    }>> {
        const response = await this.api.put('/star/audit_logs/retention', { retention });
        return response.data;
    }

    // ==================== 文章管理 ====================

    async getArticles(querystring = ''): Promise<AdminApiResponse<ArticleSummary[]>> {
        const query = querystring ? `?${this.buildQueryString({ querystring })}` : '';
        const response = await this.api.get(`/star/articles${query}`);
        return response.data;
    }

    async getArticle(identifier: string): Promise<AdminApiResponse<Article>> {
        const response = await this.api.get(`/star/articles/${encodeURIComponent(identifier)}`);
        return response.data;
    }

    async createArticle(data: SaveArticleRequest): Promise<AdminApiResponse<Article>> {
        const response = await this.api.post('/star/articles', data);
        return response.data;
    }

    async updateArticle(currentIdentifier: string, data: SaveArticleRequest): Promise<AdminApiResponse<Article>> {
        const response = await this.api.put(`/star/articles/${encodeURIComponent(currentIdentifier)}`, data);
        return response.data;
    }

    async deleteArticle(identifier: string, revision: string): Promise<AdminApiResponse> {
        const response = await this.api.delete(`/star/articles/${encodeURIComponent(identifier)}`, { data: { revision } });
        return response.data;
    }

    // ==================== 系统配置管理 ====================

    /**
     * 获取系统配置列表
     */
    async getConfigs(): Promise<AdminApiResponse<SystemConfig[]>> {
        const response = await this.api.get('/star/config');
        return response.data;
    }

    /**
     * 更新系统配置
     */
    async updateConfig(data: UpdateConfigRequest): Promise<AdminApiResponse> {
        const response = await this.api.put('/star/config', data);
        return response.data;
    }

    async getPagePatch(signal?: AbortSignal): Promise<AdminApiResponse<PagePatchState>> {
        const response = await this.api.get('/star/page_patch', { signal });
        return response.data;
    }

    async updatePagePatch(state: PagePatchState, action: 'publish' | 'disable' | 'rollback', path: string, source: string): Promise<AdminApiResponse<PagePatchState>> {
        const response = await this.api.put('/star/page_patch', { host: state.host, revision: state.revision, action, path, source });
        return response.data;
    }
    async previewExpiryNoticeTemplate(data: { scene: string; template: Record<string, unknown> }): Promise<AdminApiResponse<{ subject: string; body: string; is_html: boolean }>> {
        const response = await this.api.post('/star/expiry_notice_templates/preview', { action: 'preview', ...data });
        return response.data;
    }

    async testExpiryNoticeTemplate(data: { scene: string; template: Record<string, unknown>; recipient: string }): Promise<AdminApiResponse<{ sent: boolean; recipient: string }>> {
        const response = await this.api.post('/star/expiry_notice_templates/preview', { action: 'test', ...data });
        return response.data;
    }
    async getDefaultExpiryNoticeTemplates(): Promise<AdminApiResponse<Record<string, unknown>>> {
        const response = await this.api.post('/star/expiry_notice_templates/preview', { action: 'defaults' });
        return response.data;
    }
    async publishExpiryNoticeTemplates(revision: number): Promise<AdminApiResponse<Record<string, unknown>>> {
        const response = await this.api.post('/star/expiry_notice_templates/preview', { action: 'publish', revision });
        return response.data;
    }

    async getExpiryNoticeTemplateHistory(): Promise<AdminApiResponse<Array<{ revision: number; published_at: string; editor: string }>>> {
        const response = await this.api.post('/star/expiry_notice_templates/preview', { action: 'history' });
        return response.data;
    }

    async rollbackExpiryNoticeTemplate(revision: number, current_revision: number): Promise<AdminApiResponse<Record<string, unknown>>> {
        const response = await this.api.post('/star/expiry_notice_templates/preview', { action: 'rollback', revision, current_revision });
        return response.data;
    }

    async reloadLimitConfig(): Promise<AdminApiResponse<{ reloaded: boolean }>> {
        const response = await this.api.get('/star/reload_limit_config');
        return response.data;
    }

    /**
     * 定向补偿：给指定用户补 N 天指定等级会员
     */
    async grantCompensation(data: { user_id: number; level: string; days: number; category: string }): Promise<AdminApiResponse> {
        const response = await this.api.post('/star/compensation_manual', data);
        return response.data;
    }

    // ==================== 订单管理 ====================

    /**
     * 查询订单列表
     */
    async getOrders(params: OrderQueryParams = {}): Promise<AdminApiResponse<Order[]>> {
        const queryString = this.buildQueryString(params);
        const response = await this.api.get(`/star/order?${queryString}`);
        return response.data;
    }

    async getOrderSourceStats(): Promise<AdminApiResponse<SourceDomainStats>> {
        const response = await this.api.get('/star/order/source_stats');
        return response.data;
    }

    /**
     * 更新订单
     */
    async updateOrder(data: UpdateOrderRequest): Promise<AdminApiResponse> {
        const response = await this.api.put('/star/order', data);
        return response.data;
    }

    async fulfillOrder(id: number): Promise<AdminApiResponse<{
        id: number;
        order_id: string;
        status: 'paid';
        user_id: number;
        package_id: number;
        invite_reward_processed: boolean;
    }>> {
        const response = await this.api.post('/star/order/fulfill', { id });
        return response.data;
    }
    async updateOrderRefund(data: { id: number; action: 'refund_pending' | 'refund_confirm'; reason?: string; remark?: string }): Promise<AdminApiResponse> {
        const response = await this.api.post('/star/order/refund', data);
        return response.data;
    }

    /**
     * 删除订单
     */
    async deleteOrder(id: number): Promise<AdminApiResponse> {
        const response = await this.api.delete('/star/order', { data: { id } });
        return response.data;
    }

    async getInvoices(params: InvoiceQueryParams = {}): Promise<AdminApiResponse<InvoiceRecord[]>> {
        const queryString = this.buildQueryString(params);
        const response = await this.api.get(`/star/invoices?${queryString}`);
        return response.data;
    }

    async updateInvoiceStatus(id: number, invoice_status: InvoiceTarget, remarks?: string): Promise<AdminApiResponse> {
        const response = await this.api.put('/star/invoices', { id, invoice_status, remarks });
        return response.data;
    }

    async updateInvoiceStatuses(ids: number[], invoice_status: InvoiceTarget, remarks?: string): Promise<AdminApiResponse> {
        const response = await this.api.put('/star/invoices', { ids, invoice_status, remarks });
        return response.data;
    }

    async exportInvoices(params: InvoiceQueryParams & { export_mode?: 'history' } = {}): Promise<Blob> {
        const queryString = this.buildQueryString(params);
        const response = await this.api.get(`/star/invoices/export?${queryString}`, { responseType: 'blob' });
        return response.data;
    }


    // ==================== 邀请管理 ====================

    /**
     * 获取邀请规则
     */
    async getInvitePolicy(): Promise<AdminApiResponse<InvitePolicyResponseData>> {
        const response = await this.api.get('/star/invite_policy');
        return response.data;
    }

    /**
     * 更新邀请规则
     */
    async updateInvitePolicy(policy: Record<string, any>): Promise<AdminApiResponse> {
        const response = await this.api.put('/star/invite_policy', { policy });
        return response.data;
    }

    /** 获取限时邀请返现活动配置 */
    async getInviteCashback(): Promise<AdminApiResponse<InviteCashbackResponseData>> {
        const response = await this.api.get('/star/invite_cashback');
        return response.data;
    }

    /** 更新限时邀请返现活动配置 */
    async updateInviteCashback(config: InviteCashbackConfig): Promise<AdminApiResponse<InviteCashbackResponseData>> {
        const response = await this.api.put('/star/invite_cashback', { config });
        return response.data;
    }

    async getInviteCashbackOverview(campaignId: string): Promise<AdminApiResponse<InviteCashbackOverviewData>> {
        const response = await this.api.get(`/star/invite_cashback/overview?campaign_id=${encodeURIComponent(campaignId)}`);
        return response.data;
    }

    async getInviteCashbackUsers(params: { campaign_id: string; querystring?: string; rewarded_only?: boolean; current_page?: number; page_size?: number }): Promise<AdminApiResponse<InviteCashbackUserRecord[]>> {
        const response = await this.api.get(`/star/invite_cashback/users?${this.buildQueryString(params)}`);
        return response.data;
    }

    /**
     * 获取邀请奖励流水
     */
    async getInviteRewards(params: InviteRewardQueryParams = {}): Promise<AdminApiResponse<InviteRewardRecord[]>> {
        const queryString = this.buildQueryString(params);
        const response = await this.api.get(`/star/invite_reward?${queryString}`);
        return response.data;
    }

    /**
     * 获取工单列表
     */
    async getWorkorders(params: WorkOrderQueryParams = {}): Promise<AdminApiResponse<WorkOrder[]>> {
        const queryString = this.buildQueryString(params);
        const response = await this.api.get(`/star/workorder?${queryString}`);
        return response.data;
    }

    /**
     * 更新工单
     */
    async updateWorkorder(data: UpdateWorkOrderRequest): Promise<AdminApiResponse> {
        const response = await this.api.put('/star/workorder', data);
        return response.data;
    }

    /**
     * 将选中的待处理提现工单直接批量标记为已打款
     */
    async markWorkordersPaid(data: BatchUpdateWorkOrderRequest): Promise<AdminApiResponse<BatchUpdateWorkOrderResult>> {
        const response = await this.api.put('/star/workorder', data);
        return response.data;
    }

    async getFeedbackTickets(params: { status?: string; category_id?: string; querystring?: string } = {}): Promise<AdminApiResponse<WorkOrder[]>> {
        const response = await this.api.get(`/star/feedback_ticket?${this.buildQueryString(params)}`);
        return response.data;
    }

    async updateFeedbackTicket(data: { id: number; status?: string; reply?: string; internal_remark?: string }): Promise<AdminApiResponse<WorkOrder>> {
        const response = await this.api.put('/star/feedback_ticket', data);
        return response.data;
    }

    async getFeedbackAttachment(id: string): Promise<AdminApiResponse<{ id: string; mime_type: string; data_base64: string }>> {
        const response = await this.api.get(`/star/feedback_attachment/${encodeURIComponent(id)}`);
        return response.data;
    }

    // ==================== 在线客服 ====================

    async getCsRuntimeConfig(): Promise<{ quick_replies: Array<{ id: string; title: string; content: string; attachments?: ChatAttachment[]; enabled: boolean }>; recall_window_minutes: number; conversation_groups: Array<{ id: string; name: string }> }> {
        const response = await this.api.get('/star/cs_runtime_config');
        if (response.data.code !== 20000) throw new Error(response.data.msg || '获取客服运行配置失败');
        return response.data.data;
    }

    async getCsConversations(params: { current_page?: number; page_size?: number; filter?: string; category_id?: string; group_id?: string; query?: string; product_id?: number; querystring?: string } = {}): Promise<{ data: AdminCsConversation[]; total: number }> {
        const queryString = this.buildQueryString(params);
        const active = this.csConversationRequests.get(queryString);
        if (active) return active;
        const request = this.api.get(`/star/cs_conversations?${queryString}`)
            .then((response) => {
                if (response.data.code !== 20000) throw new Error(response.data.msg || '获取客服会话失败');
                return { data: response.data.data || [], total: Number(response.data.total) || 0 };
            })
            .finally(() => this.csConversationRequests.delete(queryString));
        this.csConversationRequests.set(queryString, request);
        return request;
    }

    async getCsStats(): Promise<AdminCsStats> {
        const response = await this.api.get('/star/cs_conversations/stats');
        if (response.data.code !== 20000) throw new Error(response.data.msg || '获取客服统计失败');
        return response.data.data;
    }

    async getCsConversation(id: number, params: { orders_page?: number; orders_page_size?: number } = {}): Promise<AdminCsConversationDetail> {
        const queryString = this.buildQueryString(params);
        const response = await this.api.get(`/star/cs_conversations/${id}${queryString ? `?${queryString}` : ''}`);
        if (response.data.code !== 20000) throw new Error(response.data.msg || '获取客服会话失败');
        return response.data.data;
    }

    async getCsProductContext(conversationId: number): Promise<AdminCsProductContext> {
        const response = await this.api.get(`/star/cs_conversation/product_context?id=${conversationId}`);
        if (response.data.code !== 20000) throw new Error(response.data.msg || '获取产品侧计费信息失败');
        return response.data.data;
    }

    async refreshCsProductContext(conversationId: number): Promise<AdminCsProductContext> {
        const response = await this.api.post('/star/cs_conversation/product_context', { id: conversationId });
        if (response.data.code !== 20000) throw new Error(response.data.msg || '刷新产品侧计费信息失败');
        return response.data.data;
    }

    async updateCsConversation(data: { id: number; status?: string; internal_remark?: string; priority?: string; is_pinned?: boolean; group_id?: string; user_remark?: string; follow_up_state?: string | null; follow_up_at?: string | null }): Promise<AdminCsConversation> {
        const response = await this.api.put('/star/cs_conversations', data);
        if (response.data.code !== 20000) throw new Error(response.data.msg || '更新客服会话失败');
        return response.data.data;
    }

    async unbanCsUser(userId: number): Promise<void> {
        const response = await this.api.post(`/star/cs_users/${userId}/unban`);
        if (response.data.code !== 20000) throw new Error(response.data.msg || '解封失败');
    }

    async clearCsUserLimit(userId: number): Promise<void> {
        const response = await this.api.post(`/star/cs_users/${userId}/clear_limit`);
        if (response.data.code !== 20000) throw new Error(response.data.msg || '解除限速失败');
    }

    async getCsMessages(params: { conversation_id: number; after_id?: number; before_id?: number; limit?: number }): Promise<{ conversation: ChatConversation; messages: ChatMessage[]; has_more: boolean }> {
        const response = await this.api.get(`/star/cs_messages?${this.buildQueryString(params)}`);
        if (response.data.code !== 20000) throw new Error(response.data.msg || '获取客服消息失败');
        return response.data.data;
    }

    async retryCsAi(conversationId: number, expected_revision: number): Promise<AdminCsConversation> {
        const response = await this.api.post(`/star/cs_conversations/${conversationId}/ai_retry`, { expected_revision });
        if (response.data.code !== 20000) throw new Error(response.data.msg || '重新生成失败');
        return response.data.data;
    }

    async sendCsMessage(data: { conversation_id: number; content: string; attachment_ids: string[]; quick_reply_id?: string; client_msg_id?: string }): Promise<ChatMessage> {
        const response = await this.api.post('/star/cs_messages', data);
        if (response.data.code !== 20000) throw new Error(response.data.msg || '发送客服消息失败');
        return response.data.data;
    }

    async batchSendCsMessages(data: { conversation_ids: number[]; content: string; quick_reply_id?: string; client_msg_id: string }): Promise<{ sent_count: number; conversation_ids: number[]; messages: ChatMessage[] }> {
        const response = await this.api.post('/star/cs_messages/batch', data);
        if (response.data.code !== 20000) throw new Error(response.data.msg || '批量回复失败');
        return response.data.data;
    }

    async createCsQuickReply(data: { title: string; content: string; group?: string; attachment_ids?: string[] }): Promise<{ id: string; title: string; content: string; group?: string; attachments: ChatAttachment[]; enabled: boolean }> {
        const response = await this.api.post('/star/cs_quick_replies', data);
        if (response.data.code !== 20000) throw new Error(response.data.msg || '保存快捷短语失败');
        return response.data.data;
    }

    async deleteCsQuickReply(id: string): Promise<{ id: string }> {
        const response = await this.api.delete('/star/cs_quick_replies', { data: { id } });
        if (response.data.code !== 20000) throw new Error(response.data.msg || '删除快捷短语失败');
        return response.data.data;
    }

    /**
     * 撤回客服消息：后端软撤回，返回被撤回消息、撤回事件与刷新后的会话。
     * 后台接口的业务失败是 HTTP 200 + code!=20000 + data=[]，这里必须转成异常：
     * 撤回失败是常态（超出时限、已被其他客服撤回、消息不存在），
     * 直接返回空载荷会让调用方在渲染期解引用 undefined。
     */
    async recallCsMessage(data: { message_id: number }): Promise<{ message: ChatMessage; event: ChatMessage | null; conversation: ChatConversation }> {
        const response = await this.api.post('/star/cs_messages/recall', data);
        if (response.data.code !== 20000) throw new Error(response.data.msg || '撤回消息失败');
        return response.data.data;
    }

    async sendCsPaymentCard(data: { conversation_id: number; title: string; amount: string; payment_method: string; note?: string }): Promise<ChatMessage> {
        const response = await this.api.post('/star/cs_payment_cards', data);
        if (response.data.code !== 20000) throw new Error(response.data.msg || '发送收款卡片失败');
        return response.data.data;
    }

    async createManualInvoice(data: { user_id: number; amount: string; email?: string; send_notice?: boolean }): Promise<InvoiceRecord & { notice_sent: boolean }> {
        const response = await this.api.post('/star/invoices', data);
        if (response.data.code !== 20000) throw new Error(response.data.msg || '补录开票失败');
        return response.data.data;
    }

    async updateInvoiceAmount(data: { id: number; amount: string }): Promise<InvoiceRecord> {
        const response = await this.api.post('/star/invoices/amount', data);
        if (response.data.code !== 20000) throw new Error(response.data.msg || '修改开票金额失败');
        return response.data.data;
    }

    async markCsRead(conversation_id?: number, read_through_message_id?: number): Promise<{ read_at: string; unread: number }> {
        const response = await this.api.post('/star/cs_conversation_read', {
            ...(conversation_id === undefined ? {} : { conversation_id }),
            ...(read_through_message_id === undefined ? {} : { read_through_message_id }),
        });
        if (response.data.code !== 20000) throw new Error(response.data.msg || '标记客服消息已读失败');
        return response.data.data;
    }

    async uploadCsAttachment(data: { data_base64: string; filename: string; mime_type?: string; conversation_id: number }): Promise<ChatAttachment> {
        const response = await this.api.post('/star/cs_attachment', data);
        if (response.data.code !== 20000) throw new Error(response.data.msg || '上传客服附件失败');
        return response.data.data;
    }

    async uploadCsQuickReplyImage(data: { data_base64: string; filename: string; mime_type: string }): Promise<ChatAttachment> {
        const response = await this.api.post('/star/cs_attachment', { ...data, quick_reply_asset: true });
        if (response.data.code !== 20000) throw new Error(response.data.msg || '上传快捷回复图片失败');
        return response.data.data;
    }

    csAttachmentUrl(id: string): string {
        const baseUrl = process.env.REACT_APP_API_BASE_URL || '';
        return `${baseUrl}/star/cs_attachment/${encodeURIComponent(id)}`;
    }

    async getCsAiConfig(): Promise<Record<string, unknown>> {
        const response = await this.api.get('/star/cs_ai_config');
        if (response.data.code !== 20000) throw new Error(response.data.msg || '获取 AI 配置失败');
        return response.data.data;
    }

    async updateCsAiConfig(data: Record<string, unknown>): Promise<Record<string, unknown>> {
        const response = await this.api.put('/star/cs_ai_config', data);
        if (response.data.code !== 20000) throw new Error(response.data.msg || '保存 AI 配置失败');
        return response.data.data;
    }

    async stopCsAi(): Promise<void> {
        const response = await this.api.post('/star/cs_ai_stop');
        if (response.data.code !== 20000) throw new Error(response.data.msg || '停止 AI 失败');
    }

    async listCsDrafts(params: { conversation_id: number; all_states?: number | boolean }): Promise<{ data: Array<{ id: number; content?: string; created_at?: string; draft_state?: string; draft_source?: string; draft_expired?: boolean; ai_meta?: CsDraftMeta }>; total: number }> {
        const response = await this.api.get(`/star/cs_drafts?${this.buildQueryString(params)}`);
        if (response.data.code !== 20000) throw new Error(response.data.msg || '获取 AI 草稿失败');
        return { data: response.data.data || [], total: Number(response.data.total) || 0 };
    }

    async sendCsDraft(id: number, data: { expected_revision: number; content?: string; client_msg_id?: string }): Promise<{ message: ChatMessage; conversation: AdminCsConversation; draft: unknown }> {
        const response = await this.api.post(`/star/cs_drafts/${id}/send`, data);
        if (response.data.code !== 20000) throw new Error(response.data.msg || '发送 AI 草稿失败');
        return response.data.data;
    }

    async rejectCsDraft(id: number, data: { expected_revision: number; reason?: string }): Promise<{ conversation: AdminCsConversation; draft: unknown }> {
        const response = await this.api.post(`/star/cs_drafts/${id}/reject`, data);
        if (response.data.code !== 20000) throw new Error(response.data.msg || '拒绝 AI 草稿失败');
        return response.data.data;
    }

    async setCsConversationHandling(id: number, data: { taken_over: boolean; expected_revision: number }): Promise<AdminCsConversation> {
        const response = await this.api.post(`/star/cs_conversations/${id}/handling`, data);
        if (response.data.code !== 20000) throw new Error(response.data.msg || '更新会话处理失败');
        return response.data.data;
    }

    async listCsTodos(): Promise<{ revision: number; items: Array<Record<string, unknown>>; todo_count: number }> {
        const response = await this.api.get('/star/cs_todos');
        if (response.data.code !== 20000) throw new Error(response.data.msg || '获取待办失败');
        return response.data.data;
    }

    async createCsTodo(data: { title: string; note?: string }): Promise<{ revision: number; item: Record<string, unknown> }> {
        const response = await this.api.post('/star/cs_todos', data);
        if (response.data.code !== 20000) throw new Error(response.data.msg || '新增待办失败');
        return response.data.data;
    }

    async updateCsTodo(data: { id: number; revision: number; action?: 'delete' }): Promise<{ revision: number; item: Record<string, unknown> }> {
        const response = await this.api.put('/star/cs_todos', data);
        if (response.data.code !== 20000) throw new Error(response.data.msg || '更新待办失败');
        return response.data.data;
    }

    async postCsAiAudit(data: { message_id: number; score: 'correct' | 'incorrect' | 'tone'; comment?: string }): Promise<void> {
        const response = await this.api.post('/star/cs_ai_audit', data);
        if (response.data.code !== 20000) throw new Error(response.data.msg || '提交 AI 审核失败');
    }

    async getCsAiStats(days?: number, product_id = 0): Promise<Record<string, unknown>> {
        const response = await this.api.get('/star/cs_ai_stats', { params: { days, product_id } });
        if (response.data.code !== 20000) throw new Error(response.data.msg || '获取 AI 统计失败');
        return response.data.data;
    }

    // ==================== 仪表盘 ====================

    /**
     * 获取仪表盘汇总数据
     */
    async getDashboard(params: DashboardQueryParams = {}): Promise<AdminApiResponse<DashboardData>> {
        const queryString = this.buildQueryString(params);
        const response = await this.api.get(`/star/dashboard?${queryString}`);
        return response.data;
    }

    // ==================== 团队管理 ====================

    async getTeams(params: AdminTeamQueryParams = {}): Promise<AdminApiResponse<AdminTeamRecord[]>> {
        const queryString = this.buildQueryString(params);
        const response = await this.api.get(`/star/teams?${queryString}`);
        return response.data;
    }

    async getTeamDetail(teamId: number): Promise<AdminApiResponse<AdminTeamDetailData>> {
        const response = await this.api.get(`/star/teams/${teamId}`);
        return response.data;
    }

    async manageTeamMember(teamId: number, memberId: number, action: 'suspend' | 'resume' | 'remove' | 'revoke'): Promise<AdminApiResponse> {
        const response = await this.api.post(`/star/teams/${teamId}/members/${memberId}/${action}`);
        return response.data;
    }

    async cancelPendingTeam(teamId: number): Promise<AdminApiResponse> {
        const response = await this.api.post(`/star/teams/${teamId}/cancel`);
        return response.data;
    }

    // ==================== 分销商管理 ====================

    /**
     * 获取分销商列表
     */
    async getDistributors(params: { current_page?: number; page_size?: number; querystring?: string } = {}): Promise<AdminApiResponse<any>> {
        const queryString = this.buildQueryString(params);
        const response = await this.api.get(`/star/distributors?${queryString}`);
        return response.data;
    }

    /**
     * 创建分销商
     */
    async createDistributor(data: {
        username: string;
        password: string;
        remarks?: string;
        level?: number;
        default_cdk_expire_days?: number;
        expires_at?: string | null;
        can_login?: boolean;
        can_generate_cdk?: boolean;
    }): Promise<AdminApiResponse> {
        const response = await this.api.post('/star/distributors', data);
        return response.data;
    }

    /**
     * 更新分销商
     */
    async updateDistributor(data: {
        id: number;
        username?: string;
        password?: string;
        status?: number;
        remarks?: string;
        level?: number;
        default_cdk_expire_days?: number;
        expires_at?: string | null;
        can_login?: boolean;
        can_generate_cdk?: boolean;
        can_withdraw?: boolean;
        can_create_sub_distributor?: boolean;
    }): Promise<AdminApiResponse> {
        const response = await this.api.put('/star/distributors', data);
        return response.data;
    }

    /**
     * 删除分销商
     */
    async deleteDistributor(id: number): Promise<AdminApiResponse> {
        const response = await this.api.delete('/star/distributors', { data: { id } });
        return response.data;
    }

    /**
     * 分销商余额：充值/扣减（amount 正=充值，负=扣减）；request_key 防重复入账
     */
    async rechargeDistributorBalance(data: { distributor_id: number; amount: number; remarks?: string; request_key: string }): Promise<AdminApiResponse> {
        const response = await this.api.post('/star/distributor/balance', data);
        return response.data;
    }

    /** 可划转收益（已赚、已划转、可划转） */
    async getDistributorCommissionTransfer(distributor_id: number): Promise<AdminApiResponse<any>> {
        const queryString = this.buildQueryString({ distributor_id });
        const response = await this.api.get(`/star/distributor/commission_transfer?${queryString}`);
        return response.data;
    }

    /** 收益划转到进货余额；request_key 防重复划转 */
    async transferDistributorCommission(data: { distributor_id: number; amount: number; request_key: string; remarks?: string }): Promise<AdminApiResponse<any>> {
        const response = await this.api.post('/star/distributor/commission_transfer', data);
        return response.data;
    }

    /**
     * 分销商余额流水
     */
    async getDistributorBalanceLog(params: { distributor_id: number; current_page?: number; page_size?: number }): Promise<AdminApiResponse<any>> {
        const queryString = this.buildQueryString(params);
        const response = await this.api.get(`/star/distributor/balance?${queryString}`);
        return response.data;
    }

    /**
     * 折扣信息：等级默认折扣 + 指定分销商的个体折扣
     * 返回 { level_discounts: {...}, distributor: {id, discount_config}|null }
     */
    async getDistributorDiscounts(params: { distributor_id?: number | null } = {}): Promise<AdminApiResponse<any>> {
        const queryString = this.buildQueryString(params);
        const response = await this.api.get(`/star/distributor/discounts?${queryString}`);
        return response.data;
    }

    /**
     * 保存某分销商的个体折扣配置
     * discount_config: {"overall": 0.8, "packages": {"2": 0.6}}
     */
    async saveDistributorDiscount(data: {
        distributor_id: number;
        discount_config: { overall?: number; packages?: Record<string, number> };
    }): Promise<AdminApiResponse> {
        const response = await this.api.put('/star/distributor/discounts', data);
        return response.data;
    }

    /**
     * 保存等级默认折扣（整体覆盖）
     * level_discounts: {"1": {"overall": 0.9, "packages": {"2": 0.85}}, ...}
     */
    async saveLevelDiscounts(level_discounts: Record<string, { overall?: number; packages?: Record<string, number> }>): Promise<AdminApiResponse> {
        const response = await this.api.put('/star/distributor/discounts', { level_discounts });
        return response.data;
    }

    // ==================== 性能与对话用量 ====================
    private async performanceGet<T>(path: string, params: Record<string, string|number|undefined> = {}): Promise<T> {
        const query = this.buildQueryString(params);
        const response = await this.api.get(`${path}${query ? `?${query}` : ''}`);
        if (response.data.code !== 20000) throw new Error(response.data.msg || '获取性能数据失败');
        return response.data.data as T;
    }
    getPerformanceSummary(params: Record<string,string|undefined> = {}) { return this.performanceGet<PerformanceSummaryData>('/star/performance/summary', params); }
    getPerformanceTrends(params: Record<string,string|undefined> = {}) { return this.performanceGet<{group:string;series:PerformanceTrendItem[]}>('/star/performance/trends', params); }
    getPerformanceEndpoints(params: Record<string,string|number|undefined> = {}) { return this.performanceGet<{total:number;page:number;page_size:number;items:PerformanceEndpoint[]}>('/star/performance/endpoints', params); }
    getPerformanceEndpoint(params: {route:string;method:string;start?:string;end?:string}) { return this.performanceGet<PerformanceEndpoint & {errors:Array<{reason:string;count:number}>;series:PerformanceTrendItem[]}>('/star/performance/endpoint', params); }
    getPerformanceLogin(params: Record<string,string|undefined> = {}) { return this.performanceGet<{items:Array<PerformanceEndpoint & {provider:string}>;total:PerformanceEndpoint}>('/star/performance/login', params); }
    getPerformanceLimits(params: Record<string,string|undefined> = {}) { return this.performanceGet<{phases:Record<string,PerformanceEndpoint>;models:Array<PerformanceEndpoint & {phase:string;model:string}>;stages:Array<PerformanceEndpoint & {stage:string}>}>('/star/performance/limits', params); }
    getPerformanceConversations(params: Record<string,string|undefined> = {}) { return this.performanceGet<{items:Array<PerformanceEndpoint & {model:string;paired_count:number;coverage:number|null}>;total:ConversationAggregate}>('/star/performance/conversations', params); }
    getPerformanceResources(params: Record<string,string|undefined> = {}) { return this.performanceGet<{metrics:Record<string,{value:number;unit:string;at:string}>;runtime:Record<string,unknown>}>('/star/performance/resources', params); }
    getPerformanceJobs(params: Record<string,string|undefined> = {}) { return this.performanceGet<{items:Array<{job_id:string;count:number;success:number;failure:number;skipped:number;avg_ms:number|null;p95_ms:number|null;last_at:string|null}>}>('/star/performance/jobs', params); }
    getPerformanceBusiness(params: Record<string,string|undefined> = {}) { return this.performanceGet<{chains:Array<PerformanceEndpoint & {name:string}>}>('/star/performance/business', params); }
    getPerformanceAlerts() { return this.performanceGet<{alerts:PerformanceAlert[];history:PerformanceAlertEvent[];generated_at?:string}>('/star/performance/alerts'); }
    alertAction(data: {action:'ack'|'silence';key:string;seconds?:number}) { return this.performanceGetWithPost('/star/performance/alerts/action',data); }
    private async performanceGetWithPost<T>(path:string,data:unknown):Promise<T> { const r=await this.api.post(path,data); if(r.data.code!==20000) throw new Error(r.data.msg||'操作失败'); return r.data.data as T; }
    getPerformanceSettings() { return this.performanceGet<{config:PerformanceSettings;runtime:Record<string,unknown>}>('/star/performance/settings'); }
    async savePerformanceSettings(data: Partial<PerformanceSettings>) { const r=await this.api.put('/star/performance/settings',data); if(r.data.code!==20000) throw new Error(r.data.msg||'保存失败'); return r.data.data as {config:PerformanceSettings}; }
    getUsageOverview(params: Record<string,string|undefined> = {}) { return this.performanceGet<UsageOverviewData>('/star/dashboard/usage', params); }
    getUsageModels(params: Record<string,string|undefined> = {}) { return this.performanceGet<{period:{start:string;end:string};items:UsageModel[]}>('/star/dashboard/models', params); }
    getUsageUsers(params: Record<string,string|number|undefined> = {}) { return this.performanceGet<{total:number;page:number;page_size:number;items:UsageUserRow[];period:{start:string;end:string}}>('/star/dashboard/usage/users', params); }
    getUsageUser(userId: number, params: Record<string,string|undefined> = {}) { return this.performanceGet<{user:{id:number;username:string|null;email:string|null;status:number;deleted_at:string|null};summary:UsageSummary;models:UsageModel[];trend:Array<UsageDay & {paired_samples:number;avg_dialogue_ms:number|null}>;period:{start:string;end:string};first_used_at:string|null;last_used_at:string|null}>('/star/dashboard/usage/user', {user_id:userId,...params}); }
    getUsageBatch(userIds: number[], days=1) { return this.performanceGet<{items:Record<string,{questions:number;quota_cost:number;last_used_at:string|null}>;period:{start:string;end:string;days:number}|null}>('/star/dashboard/usage/summary',{user_ids:userIds.join(','),days}); }
    async exportUsage(params: Record<string,string|undefined> = {}) { const query=this.buildQueryString(params); const r=await this.api.get('/star/dashboard/usage/export'+(query?'?'+query:''),{responseType:'text'}); if (typeof r.data !== 'string' || (!r.data.startsWith('\ufeff') && !r.data.includes('\n'))) throw new Error('导出用户用量失败'); return r.data as string; }
    getUsageActivity(period='30d') { return this.performanceGet<Record<string,unknown>>('/star/dashboard/activity',{period}); }
    getUsageSubscriptions(params: Record<string,string|undefined> = {}) { return this.performanceGet<Record<string,unknown>>('/star/dashboard/subscriptions',params); }

    // ==================== 人工 AI 助手 ====================
    async startCsAssist(conversationId:number, data:{mode?:AssistMode;input_text?:string;instruction?:string;target_message_id?:number|null;expected_revision?:number;request_id?:string}) {
        const r=await this.api.post(`/star/cs_conversations/${conversationId}/assist`, data);
        if(r.data.code!==20000) throw new Error(r.data.msg||'提交 AI 生成失败');
        return r.data.data as {conversation:any;task:CsAssistTask};
    }
    async getCsAssistTasks() {
        const r=await this.api.get('/star/cs_assist/tasks');
        if(r.data.code!==20000) throw new Error(r.data.msg||'获取 AI 任务失败');
        return r.data.data as {active:CsAssistTask[];recent:CsAssistTask[];enabled:boolean};
    }
    async cancelCsAssist(conversationId:number, taskId?:string) {
        const r=await this.api.post(`/star/cs_assist/${conversationId}/cancel`,{task_id:taskId});
        if(r.data.code!==20000) throw new Error(r.data.msg||'取消生成失败');
        return r.data.data as {task:CsAssistTask;conversation:any};
    }
    async revalidateCsDraft(id:number, data:{expected_revision:number}) {
        const r=await this.api.post(`/star/cs_drafts/${id}/revalidate`,data);
        if(r.data.code!==20000) throw new Error(r.data.msg||'重新核验失败');
        return r.data.data as {draft:any;conversation:any};
    }
    async getCsComposer(conversationId:number) {
        const r=await this.api.get(`/star/cs_composer/${conversationId}`);
        if(r.data.code!==20000) throw new Error(r.data.msg||'恢复输入草稿失败');
        return r.data.data as {enabled:boolean;text?:string;attachments?:Array<Record<string,unknown>>;version?:number;saved_at?:number};
    }
    async saveCsComposer(conversationId:number, data:{text:string;attachments?:Array<Record<string,unknown>>;version?:number}) {
        const r=await this.api.put(`/star/cs_composer/${conversationId}`,data);
        if(r.data.code!==20000) throw new Error(r.data.msg||'保存输入草稿失败');
        return r.data.data as {enabled:boolean;version?:number;saved_at?:number};
    }
    async clearCsComposer(conversationId:number) {
        const r=await this.api.delete(`/star/cs_composer/${conversationId}`);
        if(r.data.code!==20000) throw new Error(r.data.msg||'清除输入草稿失败');
        return r.data.data;
    }

    async getRuntimeLogs(params: { file: string; level?: string; lines?: number }): Promise<AdminApiResponse<{ file: string; lines: string[] }>> {
        const queryString = this.buildQueryString(params);
        const response = await this.api.get(`/star/runtime_logs?${queryString}`);
        return response.data;
    }

    async getRuntimeLogFiles(): Promise<AdminApiResponse<{ files: Array<{ name: string; bytes: number; modified_at: number }> }>> {
        const response = await this.api.get('/star/runtime_logs/files');
        return response.data;
    }
}

// 创建单例实例
const adminApiService = new AdminApiService();

export default adminApiService;
