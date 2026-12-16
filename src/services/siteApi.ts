import axios from 'axios';
import type { AxiosInstance } from 'axios';
import { storage } from '../config';
import type { CommissionLedger, CommissionSummary, CommissionTransferAvailability, CommissionTransferResult, DistributorOption, DistributorDashboard, PackageEarning, DistributorSite, DistributorSiteStats, PageQuery, SiteAuditLog, SiteOrder, SitePackagePatch, SitePackagesPayload, DomainReviewPayload } from '../types/site';
import type { ImpactPreview, PriceNotice, SpreadQuote } from '../types/site';

export interface SiteApiResponse<T> { code: number; msg?: string; data?: T; total?: number; }
export function siteData<T>(response: SiteApiResponse<T>): T { if (response.code !== 20000 || response.data === undefined) throw new Error(response.msg || '操作失败'); return response.data; }
const adminWritable = ['name', 'kind', 'status', 'distributor_id', 'branding', 'sales_mode', 'logo_url', 'customer_service_url', 'notice_mode', 'notice', 'remarks', 'features', 'feature_limits', 'permissions', 'commission_enabled', 'commission_rate', 'min_profit_amount', 'premium_fee_rate', 'allow_reward_stacking', 'domains', 'domain_rules'];
const adminUpdateWritable = adminWritable.filter((field) => field !== 'kind');
const distributorWritable = ['name', 'branding', 'logo_url', 'customer_service_url', 'notice_mode', 'notice', 'features', 'domain_rules'];
const pickFields = (source: Partial<DistributorSite>, fields: string[]) => Object.fromEntries(Object.entries(source).filter(([key, value]) => fields.includes(key) && value !== undefined));
class SiteApiService {
  private admin: AxiosInstance; private distributor: AxiosInstance;
  constructor() { this.admin = axios.create({ baseURL: process.env.REACT_APP_API_BASE_URL || '', timeout: 30000 }); this.distributor = axios.create({ baseURL: '/star', timeout: 30000 }); this.admin.interceptors.request.use((config) => { const token = localStorage.getItem(storage.tokenKey || 'admin_token'); if (token) config.headers.admin_token = token; return config; }); this.distributor.interceptors.request.use((config) => { const token = localStorage.getItem('dtoken'); if (token) config.headers.dtoken = token; return config; }); }
  private async get<T>(client: AxiosInstance, url: string, params?: object): Promise<SiteApiResponse<T>> { return (await client.get<SiteApiResponse<T>>(url, { params })).data; }
  private async post<T>(client: AxiosInstance, url: string, data: object): Promise<SiteApiResponse<T>> { return (await client.post<SiteApiResponse<T>>(url, data)).data; }
  private async put<T>(client: AxiosInstance, url: string, data: object): Promise<SiteApiResponse<T>> { return (await client.put<SiteApiResponse<T>>(url, data)).data; }
  private async delete<T>(client: AxiosInstance, url: string): Promise<SiteApiResponse<T>> { return (await client.delete<SiteApiResponse<T>>(url)).data; }
  private siteList?: { token: string; key: string; expires: number; request: Promise<SiteApiResponse<DistributorSite[]>> };
  invalidateDistributorSites() { this.siteList = undefined; }
  private async saveDistributor<T>(url: string, data: object) {
    const result = await this.put<T>(this.distributor, url, data);
    if (result.code === 20000) this.invalidateDistributorSites();
    return result;
  }
  quote(data: {main_price: string; price: string; rate: string; min_profit_amount: string; premium_fee_rate: string; extra_min_price?: string; max_price?: string | null}) {
    return this.post<SpreadQuote>(this.admin, '/star/price_preview', data);
  }
  quoteBatch(items: Parameters<SiteApiService['quote']>[0][]) {
    return this.post<SpreadQuote[]>(this.admin, '/star/price_preview', { items });
  }
  getPriceNotices(site_id: number, current_page: number, summary: boolean, focus_id?: number) {
    return this.get<{ unread: number; items: PriceNotice[]; has_more: boolean }>(this.distributor, '/my/price-notices', {
      site_id, current_page, page_size: 10, summary_only: summary ? 1 : undefined, focus_id,
    });
  }
  ackPriceNotice(id: number) { return this.post<{ id: number }>(this.distributor, '/my/price-notices', { id }); }
  listSites(params?: PageQuery) { return this.get<DistributorSite[]>(this.admin, '/star/sites', params); }
  listDistributorOptions() { return this.get<DistributorOption[]>(this.admin, '/star/sites', { distributor_options: true }); }
  getSite(id: number) { return this.get<DistributorSite>(this.admin, `/star/sites/${id}`); }
  createSite(data: Partial<DistributorSite>) { return this.post<DistributorSite>(this.admin, '/star/sites', pickFields(data, adminWritable)); }
  previewSite(data: Partial<DistributorSite> & Pick<DistributorSite, 'id' | 'revision'>) {
    return this.put<ImpactPreview>(this.admin, '/star/sites', { id: data.id, revision: data.revision, ...pickFields(data, adminUpdateWritable), preview_only: true });
  }
  updateSite(data: Partial<DistributorSite> & Pick<DistributorSite, 'id' | 'revision'>, impact_token?: string) {
    return this.put<DistributorSite>(this.admin, '/star/sites', { id: data.id, revision: data.revision, ...pickFields(data, adminUpdateWritable), impact_token });
  }
  deleteSite(id: number) { return this.delete<{ id: number }>(this.admin, `/star/sites/${id}`); }
  getSitePackages(site_id: number) { return this.get<SitePackagesPayload>(this.admin, `/star/sites/${site_id}/packages`); }
  previewSitePackages(id: number, revision: number, items: SitePackagePatch[]) {
    return this.put<ImpactPreview>(this.admin, `/star/sites/${id}/packages`, { revision, items, preview_only: true });
  }
  updateSitePackages(id: number, revision: number, items: SitePackagePatch[], impact_token?: string) {
    return this.put<SitePackagesPayload>(this.admin, `/star/sites/${id}/packages`, { revision, items, impact_token });
  }
  getSiteAudit(site_id: number, params?: PageQuery) { return this.get<SiteAuditLog[]>(this.admin, `/star/sites/${site_id}/audit`, params); }
  listDistributorSites({ force, ...params }: PageQuery & { force?: boolean } = {}) {
    const token = localStorage.getItem('dtoken') || '';
    const key = JSON.stringify(params);
    const now = Date.now();
    const cached = this.siteList;
    if (!force && token && cached && cached.token === token && cached.key === key && cached.expires > now) return cached.request;
    const request = this.get<DistributorSite[]>(this.distributor, '/my/sites', params);
    this.siteList = { token, key, expires: now + 30000, request };
    const discard = () => { if (this.siteList?.request === request) this.invalidateDistributorSites(); };
    void request.then(response => { if (response.code !== 20000) discard(); }, discard);
    return request;
  }
  getDistributorSite(id: number) { return this.get<DistributorSite>(this.distributor, `/my/sites/${id}`); }
  updateDistributorSite(data: Partial<DistributorSite> & Pick<DistributorSite, 'id' | 'revision'>) { return this.saveDistributor<DistributorSite>(`/my/sites/${data.id}`, { revision: data.revision, ...pickFields(data, distributorWritable) }); }
  getDistributorSitePackages(site_id: number) { return this.get<SitePackagesPayload>(this.distributor, `/my/sites/${site_id}/packages`); }
  updateDistributorSitePackages(site_id: number, revision: number, items: SitePackagePatch[]) { return this.saveDistributor<SitePackagesPayload>(`/my/sites/${site_id}/packages`, { revision, items }); }
  getDistributorSiteAudit(site_id: number, params?: PageQuery) { return this.get<SiteAuditLog[]>(this.distributor, `/my/sites/${site_id}/audit`, params); }
  getDistributorOverview(params: { period: 'today' | 'yesterday' | 'week' | 'month'; site_id?: number; scope: 'self' | 'team' }) {
    return this.get<DistributorDashboard>(this.distributor, '/my/overview', params);
  }
  previewEarnings(siteId: number, revision: number, items: { package_id: number; price?: string | null; target_profit?: string }[]) {
    return this.post<{ site_revision: number; items: { package_id: number; price: string | null; earning?: PackageEarning; error?: string }[] }>(
      this.distributor, `/my/sites/${siteId}/preview`, { revision, items });
  }
  getDomainReview(id: number) { return this.get<DomainReviewPayload>(this.admin, `/sites/${id}/domain_review`); }
  decideDomainReview(id: number, action: 'approve' | 'reject') { return this.post<DomainReviewPayload>(this.admin, `/sites/${id}/domain_review`, { action }); }
  getDistributorSiteStats() { return this.get<DistributorSiteStats>(this.distributor, '/distributor/site_stats'); }
  orders(params?: PageQuery, distributor = false) { return this.get<SiteOrder[]>(distributor ? this.distributor : this.admin, distributor ? '/my/orders' : '/star/site_orders', params); }
  ledger(params?: PageQuery, distributor = false) { return this.get<CommissionLedger[]>(distributor ? this.distributor : this.admin, distributor ? '/my/ledger' : '/star/commissions', params); }
  summary(params?: PageQuery, distributor = false) { return this.get<CommissionSummary>(distributor ? this.distributor : this.admin, distributor ? '/my/summary' : '/star/commission_summary', params); }
  getCommissionTransfer(distributor_id: number) { return this.get<CommissionTransferAvailability>(this.admin, '/star/distributor/commission_transfer', { distributor_id }); }
  transferCommission(data: { distributor_id: number; amount: string; request_key: string; remarks?: string }) { return this.post<CommissionTransferResult>(this.admin, '/star/distributor/commission_transfer', data); }
}
const siteApi = new SiteApiService();
export default siteApi;
