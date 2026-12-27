import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
    Alert,
    Button,
    Card,
    CardBody,
    CardHeader,
    Chip,
    Divider,
    Form,
    Input,
    Modal,
    ModalBody,
    ModalContent,
    ModalFooter,
    ModalHeader,
    NumberInput,
    Pagination,
    Select,
    SelectItem,
    Snippet,
    Spinner,
    Switch,
    Tab,
    Table,
    TableBody,
    TableCell,
    TableColumn,
    TableHeader,
    TableRow,
    Tabs,
    Textarea,
    Tooltip,
    useDisclosure,
} from '@heroui/react';
import {
    ArrowLeft,
    CheckCircle2,
    Globe,
    Plus,
    RefreshCw,
    Search,
    ShieldCheck,
    Trash2,
    Users,
    XCircle,
} from 'lucide-react';
import dayjs from 'dayjs';
import adminApiService from '../../services/adminApi';
import siteApi, { siteData } from '../../services/siteApi';
import type { CommissionTransferAvailability, DistributorSite, SitePackage, SitePackagePatch } from '../../types/site';
import { showToast } from '../../components/Toast';
import { useAdminAuth } from '../../contexts/AdminAuthContext';
import SiteEditor from '../../components/site/SiteEditor';
import AdminPricingTable from '../../components/site/AdminPricingTable';
import { AdminQuoteList, SpreadFields, validRule } from '../../components/site/AdminSpread';
import { percent } from '../../components/site/distributorPricing';
import distributorLifecycleApi, { LifecycleRisk } from '../../services/distributorLifecycleApi';
import { useDebouncedValue } from '../../admin/useAdminDraft';
import { ErrorBlock } from '../../admin/ui';
import { AdminDatePicker } from '../../admin/date';

type PermissionKey = 'can_login' | 'can_generate_cdk' | 'can_withdraw' | 'can_create_sub_distributor';
type DetailTabKey = 'account' | 'discount' | 'wallet' | 'sites' | 'subs';

interface DiscountConfig {
    overall?: number;
    packages?: Record<string, number>;
}

interface BusinessSummary {
    site_count: number;
    active_site_count: number;
    primary_domain: string | null;
    sales_modes: string[];
    product_count: number;
    customer_count: number;
    monthly_sales: number;
    monthly_earnings: number;
}

interface Distributor {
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

interface DistributorFormState {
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

interface BalanceLog {
    id: number;
    change_amount: number;
    balance_after: number;
    type: string;
    remarks?: string;
    batch_id?: string;
    created_at: string;
}

interface PackageOption {
    id: number;
    package_name: string;
    price?: string | number;
    status?: number;
}

const DEFAULT_FORM: DistributorFormState = {
    username: '', password: '', status: 1, resetPassword: false, remarks: '', level: 1,
    defaultCdkExpireDays: 90, expiresAt: dayjs().add(365, 'day').format('YYYY-MM-DD'),
    can_login: true, can_generate_cdk: true, can_withdraw: true, can_create_sub_distributor: false,
    displayName: '', salesMode: 'cdk',
};

const PERMISSIONS: Array<{ key: PermissionKey; label: string; description: string }> = [
    { key: 'can_login', label: '登录分销商后台', description: '关闭后立即终止所有设备会话，并阻止后续登录。' },
    { key: 'can_generate_cdk', label: '余额生成卡密', description: '允许按最终折后价扣减余额并生成当前账号名下的卡密。' },
    { key: 'can_withdraw', label: '申请提现', description: '允许该代理申请收益提现。' },
    { key: 'can_create_sub_distributor', label: '管理二级代理', description: '允许一级代理创建和管理二级代理，默认关闭。' },
];

const SITE_STATUS_LABEL: Record<string, string> = { active: '正常经营', paused: '暂停新销售', pending_approval: '待审核' };

const toOptionalRate = (value: number) => (Number.isNaN(value) ? undefined : value);
const formatMoney = (value: number | string | undefined) => `¥${Number(value || 0).toFixed(2)}`;
const formatDiscount = (rate: number) => (rate >= 1 ? '原价' : `${Number((rate * 10).toFixed(2))} 折`);
/** 折扣统一写成「0.8 = 8 折」，避免与分成比例的百分数混用 */
const discountText = (rate: number) => (rate >= 1 ? '原价' : `${Number(rate.toFixed(2))} = ${formatDiscount(rate)}`);
const formatDateTime = (value?: string | null) => (value ? dayjs(value).format('YYYY-MM-DD HH:mm') : '-');
const formatDate = (value?: string | null) => (value ? dayjs(value).format('YYYY-MM-DD') : '永久有效');

const formFromDistributor = (distributor: Distributor): DistributorFormState => ({
    username: distributor.username, password: '', status: distributor.status, resetPassword: false,
    remarks: distributor.remarks || '', level: distributor.level || 1,
    defaultCdkExpireDays: distributor.default_cdk_expire_days ?? 90,
    expiresAt: distributor.expires_at ? dayjs(distributor.expires_at).format('YYYY-MM-DD') : '',
    can_login: distributor.can_login !== false, can_generate_cdk: distributor.can_generate_cdk !== false,
    can_withdraw: distributor.can_withdraw !== false, can_create_sub_distributor: distributor.can_create_sub_distributor === true,
    displayName: distributor.display_name || '', salesMode: 'cdk',
});

const DistributorsManagePage: React.FC = () => {
    const initialParams = new URLSearchParams(window.location.search);
    const { can } = useAdminAuth();
    const canCreate = can('distributor.create');
    const canUpdate = can('distributor.update');
    const canDelete = can('distributor.delete');
    const canAdjustBalance = can('distributor.balance.adjust');
    const canTransfer = can('distributor.commission.transfer');
    const canUpdateDiscount = can('distributor.discount.update');
    const canManageSite = can('site.manage');
    const canManageSiteFinance = can('site.financial.manage');

    // 列表
    const [distributors, setDistributors] = useState<Distributor[]>([]);
    const [loading, setLoading] = useState(true);
    const [listError, setListError] = useState('');
    const [searchInput, setSearchInput] = useState(initialParams.get('query') || '');
    const [query, setQuery] = useState(initialParams.get('query') || '');
    const debouncedSearch = useDebouncedValue(searchInput);
    const [statusFilter, setStatusFilter] = useState(initialParams.get('status') || '');
    const [currentPage, setCurrentPage] = useState(Math.max(1, Number(initialParams.get('page')) || 1));
    const [pageSize, setPageSize] = useState(Math.max(1, Number(initialParams.get('page_size')) || 10));
    const [total, setTotal] = useState(0);

    // 详情
    const [detail, setDetail] = useState<Distributor | null>(null);
    const [detailTab, setDetailTab] = useState<DetailTabKey>('account');
    const sequence = React.useRef({ list: 0, sites: 0, balance: 0, transfer: 0, discounts: 0, subs: 0 });
    const scrollPosition = React.useRef(0);
    const [pricing, setPricing] = useState(false);
    const [catalogReady, setCatalogReady] = useState(false);
    const [formData, setFormData] = useState<DistributorFormState>(DEFAULT_FORM);
    const [formSubmitting, setFormSubmitting] = useState(false);

    // 弹窗
    const createModal = useDisclosure();
    const closeModal = useDisclosure();
    const [closeTarget, setCloseTarget] = useState<Distributor | null>(null);
    const [closeConfirm, setCloseConfirm] = useState('');
    const [closeStockConfirmed, setCloseStockConfirmed] = useState(false);
    const [closeRisks, setCloseRisks] = useState<LifecycleRisk | null>(null);
    const [closing, setClosing] = useState(false);
    const [step, setStep] = useState(1);
    const [domain, setDomain] = useState('');
    const [selectedProducts, setSelectedProducts] = useState<string[]>([]);
    const [rule, setRule] = useState({ commission_rate: '0.35', min_profit_amount: '1.00', premium_fee_rate: '0.15' });
    const deleteModal = useDisclosure();
    const statusModal = useDisclosure();
    const [statusTarget, setStatusTarget] = useState<Distributor | null>(null);
    const [deleteTarget, setDeleteTarget] = useState<Distributor | null>(null);
    const [statusSubmitting, setStatusSubmitting] = useState(false);

    // 钱包
    const [balanceAction, setBalanceAction] = useState<'recharge' | 'deduct'>('recharge');
    const [balanceAmount, setBalanceAmount] = useState<number | undefined>(undefined);
    const [balanceRemarks, setBalanceRemarks] = useState('');
    const [balanceLogs, setBalanceLogs] = useState<BalanceLog[]>([]);
    const [balanceLoading, setBalanceLoading] = useState(false);
    const [balanceSubmitting, setBalanceSubmitting] = useState(false);
    const [balanceRequestKey, setBalanceRequestKey] = useState('');
    const [transferInfo, setTransferInfo] = useState<CommissionTransferAvailability | null>(null);
    const [transferLoading, setTransferLoading] = useState(false);
    const [transferAmount, setTransferAmount] = useState<number | undefined>(undefined);
    const [transferRemarks, setTransferRemarks] = useState('');
    const [transferRequestKey, setTransferRequestKey] = useState('');
    const [transferSubmitting, setTransferSubmitting] = useState(false);

    // 进货价
    const [packageOptions, setPackageOptions] = useState<PackageOption[]>([]);
    const [discountLoading, setDiscountLoading] = useState(false);
    const [discountSaving, setDiscountSaving] = useState(false);
    const [currentLevel, setCurrentLevel] = useState(1);
    const [levelMap, setLevelMap] = useState<Record<string, DiscountConfig>>({});
    const [distOverall, setDistOverall] = useState<number | undefined>(undefined);
    const [distPackageRates, setDistPackageRates] = useState<Record<string, number | undefined>>({});

    // 经营配置（该代理名下唯一站点）
    const [businessSite, setBusinessSite] = useState<DistributorSite | null>(null);
    const [businessLoading, setBusinessLoading] = useState(false);
    const [businessBusy, setBusinessBusy] = useState(false);
    const [businessPackages, setBusinessPackages] = useState<SitePackage[]>([]);
    const siteCreateModal = useDisclosure();
    const siteDeleteModal = useDisclosure();
    const [siteName, setSiteName] = useState('');
    const [siteDomain, setSiteDomain] = useState('');
    const [siteCreating, setSiteCreating] = useState(false);
    const [siteDeleting, setSiteDeleting] = useState(false);

    // 名下站点
    const [detailSites, setDetailSites] = useState<DistributorSite[]>([]);
    const [sitesTotal, setSitesTotal] = useState(0);

    // 下级代理
    const [subAccounts, setSubAccounts] = useState<Distributor[] | null>(null);
    const [subsLoading, setSubsLoading] = useState(false);
    const [subsTruncated, setSubsTruncated] = useState(false);

    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const loginUrl = `${window.location.origin}/distributor/login`;

    const updateUrl = useCallback((patch: Record<string, string | null>, push = false) => {
        const params = new URLSearchParams(window.location.search);
        Object.entries(patch).forEach(([key, value]) => value ? params.set(key, value) : params.delete(key));
        const queryString = params.toString();
        const next = `${window.location.pathname}${queryString ? `?${queryString}` : ''}${window.location.hash}`;
        if (push) window.history.pushState({}, '', next);
        else window.history.replaceState({}, '', next);
    }, []);

    const fetchDistributors = useCallback(async () => {
        const seq = ++sequence.current.list;
        setLoading(true);
        setListError('');
        try {
            const params = {
                current_page: currentPage,
                page_size: pageSize,
                querystring: query || undefined,
                ...(statusFilter ? { status: Number(statusFilter) } : {}),
            } as Parameters<typeof adminApiService.getDistributors>[0];
            const response = await adminApiService.getDistributors(params);
            if (seq !== sequence.current.list) return;
            if (response.code === 20000) {
                const list = Array.isArray(response.data) ? response.data : [];
                const totalNum = Number(response.total) || 0;
                const nextTotalPages = Math.max(1, Math.ceil(totalNum / pageSize));
                setDistributors(list);
                setTotal(totalNum);
                if (currentPage > nextTotalPages) setCurrentPage(nextTotalPages);
            } else {
                setDistributors([]);
                setTotal(0);
                setListError(response.msg || '获取分销商列表失败');
            }
        } catch (error: unknown) {
            if (seq !== sequence.current.list) return;
            setDistributors([]);
            setTotal(0);
            const failure = error as { response?: { data?: { msg?: string } }; message?: string };
            setListError(failure.response?.data?.msg || failure.message || '获取分销商列表失败');
        } finally {
            if (seq === sequence.current.list) setLoading(false);
        }
    }, [currentPage, pageSize, query, statusFilter]);

    useEffect(() => {
        fetchDistributors();
    }, [fetchDistributors]);
    useEffect(() => {
        updateUrl({ query: query || null, status: statusFilter || null, page: String(currentPage), page_size: String(pageSize) });
    }, [query, statusFilter, currentPage, pageSize, updateUrl]);
    useEffect(() => {
        if (debouncedSearch !== searchInput || debouncedSearch.trim() === query.trim()) return;
        setQuery(debouncedSearch.trim());
        setCurrentPage(1);
    }, [debouncedSearch, searchInput, query]);

    const applySearch = () => {
        setCurrentPage(1);
        setQuery(searchInput.trim());
    };

    const resetFilters = () => {
        setSearchInput('');
        setQuery('');
        setStatusFilter('');
        setCurrentPage(1);
    };

    const resetForm = () => {
        setFormData({ ...DEFAULT_FORM, expiresAt: dayjs().add(365, 'day').format('YYYY-MM-DD') });
    };

    const openCreateModal = () => {
        resetForm();
        setStep(1); setDomain(''); setSelectedProducts([]);
        setRule({ commission_rate: '0.35', min_profit_amount: '1.00', premium_fee_rate: '0.15' });
        void adminApiService.getPackages({ current_page: 1, page_size: 1000, status: 1 }).then(response => {
            if (response.code !== 20000) throw new Error(response.msg);
            setPackageOptions((response.data || []).filter((item: PackageOption) => Number(item.price) > 0));
        }).catch(() => showToast('商品加载失败，请稍后重试', 'error'));
        createModal.onOpen();
    };
    const openCloseModal = async (target: Distributor) => {
        setCloseTarget(target); setCloseConfirm(''); setCloseStockConfirmed(false);
        try { const data = await distributorLifecycleApi.detail(target.id); setCloseRisks(data.risks); }
        catch (error: unknown) { showToast(error instanceof Error ? error.message : '无法读取关闭风险', 'error'); return; }
        closeModal.onOpen();
    };
    const handleLifecycleCreate = async () => {
        if (!validateForm(true)) return;
        setFormSubmitting(true);
        try {
            await distributorLifecycleApi.create({ username: formData.username.trim(), password: formData.password,
                display_name: formData.displayName.trim() || formData.username.trim(), sales_mode: formData.salesMode,
                level: formData.level, default_cdk_expire_days: formData.defaultCdkExpireDays, expires_at: formData.expiresAt || null,
                package_ids: selectedProducts.map(Number), ...(formData.salesMode !== 'cdk' ? rule : {}), domain: domain.trim(),
                remarks: formData.remarks.trim(), can_login: formData.can_login, can_generate_cdk: formData.can_generate_cdk,
                can_withdraw: formData.can_withdraw, can_create_sub_distributor: formData.can_create_sub_distributor });
            createModal.onClose(); resetForm(); showToast('分销商及注册站草稿已创建', 'success'); await fetchDistributors();
        } catch (error: unknown) { showToast(error instanceof Error ? error.message : '创建失败', 'error'); }
        finally { setFormSubmitting(false); }
    };
    const handleCloseDistributor = async () => {
        if (closing || !closeTarget || closeConfirm !== closeTarget.username) return;
        setClosing(true);
        try { await distributorLifecycleApi.action(closeTarget.id, 'close', { confirm: closeConfirm, convert_cdk_to_public_white: closeStockConfirmed });
            closeModal.onClose(); setDetail(null); showToast('分销商已永久关闭', 'success'); await fetchDistributors(); }
        catch (error: unknown) { showToast(error instanceof Error ? error.message : '关闭失败', 'error'); }
        finally { setClosing(false); }
    };

    const validateForm = (isCreate: boolean): boolean => {
        if (!formData.username.trim()) {
            showToast('请输入分销商账号', 'warning');
            return false;
        }
        if (isCreate && formData.password.length < 8) {
            showToast('初始密码至少 8 位', 'warning');
            return false;
        }
        if (!isCreate && formData.resetPassword && formData.password.length < 8) {
            showToast('新密码至少 8 位', 'warning');
            return false;
        }
        if (!Number.isInteger(formData.level) || formData.level < 1) {
            showToast('分销商等级必须是大于等于 1 的整数', 'warning');
            return false;
        }
        if (!Number.isInteger(formData.defaultCdkExpireDays) || formData.defaultCdkExpireDays < 0) {
            showToast('默认卡密有效期必须是大于等于 0 的整数', 'warning');
            return false;
        }
        if (formData.expiresAt && !dayjs(formData.expiresAt).isValid()) {
            showToast('请选择有效的分销商有效期', 'warning');
            return false;
        }
        return true;
    };

    const loadBalanceLogs = async (distributor: Distributor) => {
        const seq = ++sequence.current.balance;
        setBalanceLoading(true);
        try {
            const response = await adminApiService.getDistributorBalanceLog({
                distributor_id: distributor.id,
                current_page: 1,
                page_size: 30,
            });
            if (seq !== sequence.current.balance) return;
            if (response.code === 20000) setBalanceLogs(response.data?.logs || []);
            else showToast(response.msg || '余额流水加载失败', 'error');
        } catch (error: any) {
            if (seq !== sequence.current.balance) return;
            showToast(error.response?.data?.msg || error.message || '余额流水加载失败', 'error');
        } finally {
            if (seq === sequence.current.balance) setBalanceLoading(false);
        }
    };

    const loadTransferInfo = async (distributor: Distributor) => {
        const seq = ++sequence.current.transfer;
        setTransferLoading(true);
        try {
            const response = await adminApiService.getDistributorCommissionTransfer(distributor.id);
            if (seq !== sequence.current.transfer) return;
            setTransferInfo(response.code === 20000 && response.data ? response.data : null);
        } catch {
            if (seq !== sequence.current.transfer) return;
            setTransferInfo(null);
        } finally {
            if (seq === sequence.current.transfer) setTransferLoading(false);
        }
    };

    const hydrateDiscountInputs = (config?: DiscountConfig) => {
        const rates: Record<string, number | undefined> = {};
        Object.entries(config?.packages || {}).forEach(([packageId, rate]) => { rates[packageId] = Number(rate); });
        return { overall: config?.overall != null ? Number(config.overall) : undefined, rates };
    };

    const loadDiscounts = useCallback(async (distributor: Distributor) => {
        const seq = ++sequence.current.discounts;
        setDiscountLoading(true);
        try {
            const [discountResponse, packageResponse] = await Promise.all([
                adminApiService.getDistributorDiscounts({ distributor_id: distributor.id }),
                adminApiService.getPackages({ current_page: 1, page_size: 1000, status: 1 }),
            ]);
            if (seq !== sequence.current.discounts) return;
            if (packageResponse.code === 20000 && Array.isArray(packageResponse.data)) {
                setPackageOptions(packageResponse.data
                    .filter((item: any) => Number(item.status) === 1)
                    .map((item: any) => ({ id: item.id, package_name: item.package_name, price: item.price, status: item.status })));
            } else {
                setPackageOptions([]);
            }
            if (discountResponse.code !== 20000) {
                showToast(discountResponse.msg || '折扣配置加载失败', 'error');
                return;
            }
            const levels = discountResponse.data?.level_discounts || {};
            const distributorConfig = discountResponse.data?.distributor?.discount_config || {};
            const level = distributor.level || 1;
            const distInputs = hydrateDiscountInputs(distributorConfig);
            setLevelMap(levels);
            setCurrentLevel(level);
            setDistOverall(distInputs.overall);
            setDistPackageRates(distInputs.rates);
        } catch (error: any) {
            if (seq !== sequence.current.discounts) return;
            showToast(error.response?.data?.msg || error.message || '折扣配置加载失败', 'error');
        } finally {
            if (seq === sequence.current.discounts) setDiscountLoading(false);
        }
    }, []);


    const loadBusinessSite = async (distributor: Distributor) => {
        const seq = ++sequence.current.sites;
        setBusinessLoading(true);
        try {
            const response = await siteApi.listSites({ distributor_id: distributor.id, current_page: 1, page_size: 1000 });
            if (seq !== sequence.current.sites) return;
            if (response.code !== 20000) {
                setBusinessSite(null);
                setBusinessPackages([]);
                showToast(response.msg || '经营配置加载失败', 'error');
                return;
            }
            const sites = Array.isArray(response.data) ? response.data : [];
            const requestedSite = Number(new URLSearchParams(window.location.search).get('site'));
            const site = sites.find((item) => item.id === requestedSite) || (sites.length === 1 ? sites[0] : null);
            setDetailSites(sites);
            setSitesTotal(Number(response.total || 0));
            setBusinessSite(site);
            setBusinessPackages([]);
            setCatalogReady(false);
        } catch (error: any) {
            if (seq !== sequence.current.sites) return;
            setBusinessSite(null);
            setBusinessPackages([]);
            showToast(error.response?.data?.msg || error.message || '经营配置加载失败', 'error');
        } finally {
            if (seq === sequence.current.sites) setBusinessLoading(false);
        }
    };

    useEffect(() => {
        if (!businessSite || detailTab !== 'sites' || !pricing || catalogReady) return;
        let active = true;
        void siteApi.getSitePackages(businessSite.id).then(siteData).then(data => {
            if (!active) return;
            if (data.site_revision !== businessSite.revision) throw new Error('站点刚刚被修改，请重新打开站点');
            setBusinessPackages(data.items);
            setCatalogReady(true);
        }).catch(e => { if (active) showToast(e.message || '套餐配置加载失败', 'error'); });
        return () => { active = false; };
    }, [businessSite, detailTab, pricing, catalogReady]);

    const saveBusinessSite = async (changes: Partial<DistributorSite>, impactToken?: string): Promise<boolean> => {
        if (!businessSite) return false;
        setBusinessBusy(true);
        try {
            const next = siteData(await siteApi.updateSite({ id: businessSite.id, revision: businessSite.revision, ...changes }, impactToken));
            setBusinessSite(next);
            setBusinessPackages([]);
            setCatalogReady(false);
            setDetailSites(rows => rows.map(row => row.id === next.id ? next : row));
            showToast('站点配置已发布', 'success');
            return true;
        } catch (error: any) {
            showToast(error.response?.data?.msg || error.message || '发布失败', 'error');
            return false;
        } finally {
            setBusinessBusy(false);
        }
    };

    const saveBusinessPackages = async (items: SitePackagePatch[], impactToken?: string): Promise<boolean> => {
        if (!businessSite) return false;
        setBusinessBusy(true);
        try {
            const next = siteData(await siteApi.updateSitePackages(businessSite.id, businessSite.revision, items, impactToken));
            setBusinessPackages(next.items);
            setBusinessSite((current) => current ? { ...current, revision: next.site_revision } : current);
            setDetailSites(rows => rows.map(row => row.id === businessSite.id ? { ...row, revision: next.site_revision } : row));
            showToast('套餐变更已发布', 'success');
            return true;
        } catch (error: any) {
            showToast(error.response?.data?.msg || error.message || '套餐保存失败', 'error');
            return false;
        } finally {
            setBusinessBusy(false);
        }
    };

    const openSiteCreateModal = () => {
        if (!detail) return;
        setSiteName(`${detail.username}的站点`);
        setSiteDomain('');
        siteCreateModal.onOpen();
    };

    const handleCreateSite = async () => {
        if (!detail) return;
        if (!siteName.trim()) {
            showToast('请输入站点名称', 'warning');
            return;
        }
        const domains = siteDomain.split(/[\n,，]+/).map((value) => value.trim()).filter(Boolean);
        if (domains.length === 0) {
            showToast('请至少填写一个域名', 'warning');
            return;
        }
        setSiteCreating(true);
        try {
            siteData(await siteApi.createSite({
                name: siteName.trim(),
                distributor_id: detail.id,
                domains,
                branding: 'white_label',
                sales_mode: 'cdk',
                notice_mode: 'custom',
                notice: '',
                features: { register: true, customer_service: true },
                feature_limits: {},
                permissions: {},
                commission_enabled: false,
                commission_rate: '0',
                allow_reward_stacking: false,
            }));
            siteCreateModal.onClose();
            showToast('站点已创建，请继续配置品牌、功能与套餐', 'success');
            await Promise.all([loadBusinessSite(detail), fetchDistributors()]);
        } catch (error: any) {
            showToast(error.response?.data?.msg || error.message || '站点创建失败', 'error');
        } finally {
            setSiteCreating(false);
        }
    };

    const handleDeleteSite = async () => {
        if (!detail || !businessSite) return;
        setSiteDeleting(true);
        try {
            siteData(await siteApi.deleteSite(businessSite.id));
            siteDeleteModal.onClose();
            showToast('站点配置已删除', 'success');
            await Promise.all([loadBusinessSite(detail), fetchDistributors()]);
        } catch (error: any) {
            showToast(error.response?.data?.msg || error.message || '删除站点失败', 'error');
        } finally {
            setSiteDeleting(false);
        }
    };

    const openDetail = useCallback((distributor: Distributor, fromUrl = false, shortcut?: DetailTabKey) => {
        if (!fromUrl) scrollPosition.current = window.scrollY;
        for (const key of Object.keys(sequence.current) as (keyof typeof sequence.current)[]) {
            if (key !== 'list') sequence.current[key]++;
        }
        setDetail(distributor);
        const params = new URLSearchParams(window.location.search);
        const requestedTab = fromUrl ? params.get('detail_tab') : shortcut;
        const tab = requestedTab === 'business' ? 'sites' : requestedTab;
        setDetailTab(tab && ['account', 'discount', 'wallet', 'sites', 'subs'].includes(tab) ? tab as DetailTabKey : 'account');
        setPricing(fromUrl ? params.get('section') === 'pricing' : shortcut === 'sites');
        setCatalogReady(false);
        if (!fromUrl) updateUrl({ distributor_id: String(distributor.id), detail_tab: shortcut || null, site: null, section: shortcut === 'sites' ? 'pricing' : null }, true);
        setFormData(formFromDistributor(distributor));
        setBalanceAction('recharge');
        setBalanceAmount(undefined);
        setBalanceRemarks('');
        setBalanceLogs([]);
        setBalanceRequestKey('');
        setTransferInfo(null);
        setTransferAmount(undefined);
        setTransferRemarks('');
        setTransferRequestKey('');
        setDistOverall(undefined);
        setDistPackageRates({});
        setDetailSites([]);
        setSitesTotal(0);
        setSubAccounts(null);
        setSubsTruncated(false);
        setBusinessSite(null);
        setBusinessPackages([]);
        setBusinessLoading(false);
    }, [updateUrl]);
    useEffect(() => {
        const requestedId = Number(new URLSearchParams(window.location.search).get('distributor_id'));
        if (!detail && requestedId) {
            const requested = distributors.find((item) => item.id === requestedId);
            if (requested) openDetail(requested, true);
        }
    }, [distributors, detail, openDetail]);
    useEffect(() => {
        const restore = () => {
            const id = Number(new URLSearchParams(window.location.search).get('distributor_id'));
            const target = distributors.find(row => row.id === id);
            if (target) openDetail(target, true);
            else { setDetail(null); requestAnimationFrame(() => window.scrollTo(0, scrollPosition.current)); }
        };
        window.addEventListener('popstate', restore);
        return () => window.removeEventListener('popstate', restore);
    }, [distributors, openDetail]);

    const backToList = () => {
        setDetail(null);
        updateUrl({ distributor_id: null, detail_tab: null, site: null, section: null });
        requestAnimationFrame(() => window.scrollTo(0, scrollPosition.current));
        void fetchDistributors();
    };

    const handleUpdate = async () => {
        if (!detail) return;
        if (!validateForm(false)) return;
        setFormSubmitting(true);
        try {
            const response = await adminApiService.updateDistributor({
                id: detail.id,
                password: formData.resetPassword ? formData.password : undefined,
                status: formData.status,
                remarks: formData.remarks.trim(),
                level: formData.level,
                default_cdk_expire_days: formData.defaultCdkExpireDays,
                expires_at: formData.expiresAt || null,
                can_login: formData.can_login,
                can_generate_cdk: formData.can_generate_cdk,
                can_withdraw: formData.can_withdraw, can_create_sub_distributor: formData.can_create_sub_distributor,
            });
            if (response.code === 20000) {
                setDetail((current) => current ? {
                    ...current,
                    status: formData.status,
                    remarks: formData.remarks.trim(),
                    level: formData.level,
                    default_cdk_expire_days: formData.defaultCdkExpireDays,
                    expires_at: formData.expiresAt || null,
                    can_login: formData.can_login,
                    can_generate_cdk: formData.can_generate_cdk,
                    can_withdraw: formData.can_withdraw, can_create_sub_distributor: formData.can_create_sub_distributor,
                } : current);
                setFormData((current) => ({ ...current, password: '', resetPassword: false }));
                setCurrentLevel(formData.level);
                showToast('账号与权限配置已更新', 'success');
                await fetchDistributors();
            } else {
                showToast(response.msg || '更新失败', 'error');
            }
        } catch (error: any) {
            showToast(error.response?.data?.msg || error.message || '更新失败', 'error');
        } finally {
            setFormSubmitting(false);
        }
    };

    const openStatusModal = (distributor: Distributor) => {
        setStatusTarget(distributor);
        statusModal.onOpen();
    };

    const handleToggleStatus = async () => {
        if (!statusTarget || statusSubmitting) return;
        setStatusSubmitting(true);
        try {
            const nextStatus = statusTarget.status === 1 ? 0 : 1;
            const response = await adminApiService.updateDistributor({ id: statusTarget.id, status: nextStatus });
            if (response.code === 20000) {
                statusModal.onClose();
                setDetail((current) => current && current.id === statusTarget.id ? { ...current, status: nextStatus } : current);
                showToast(nextStatus === 1 ? '账号已启用' : '账号已停用', 'success');
                await fetchDistributors();
            } else {
                showToast(response.msg || '状态更新失败', 'error');
            }
        } catch (error: any) {
            showToast(error.response?.data?.msg || error.message || '状态更新失败', 'error');
        } finally {
            setStatusSubmitting(false);
        }
    };

    const openDeleteModal = (distributor: Distributor) => {
        setDeleteTarget(distributor);
        deleteModal.onOpen();
    };

    const handleDelete = async () => {
        if (!deleteTarget || formSubmitting) return;
        setFormSubmitting(true);
        try {
            const response = await adminApiService.deleteDistributor(deleteTarget.id);
            if (response.code === 20000) {
                deleteModal.onClose();
                showToast('分销商账号记录已删除', 'success');
                if (detail?.id === deleteTarget.id) setDetail(null);
                setDeleteTarget(null);
                await fetchDistributors();
            } else {
                showToast(response.msg || '删除失败', 'error');
            }
        } catch (error: any) {
            showToast(error.response?.data?.msg || error.message || '删除失败', 'error');
        } finally {
            setFormSubmitting(false);
        }
    };

    const handleBalanceChange = async () => {
        if (!detail || !balanceAmount || balanceAmount <= 0) {
            showToast('请输入大于 0 的金额', 'warning');
            return;
        }
        if (balanceAction === 'deduct' && balanceAmount > Number(detail.balance || 0)) {
            showToast('扣减金额不能超过当前余额', 'warning');
            return;
        }
        setBalanceSubmitting(true);
        const requestKey = balanceRequestKey || crypto.randomUUID();
        setBalanceRequestKey(requestKey);
        try {
            const signedAmount = balanceAction === 'recharge' ? balanceAmount : -balanceAmount;
            const response = await adminApiService.rechargeDistributorBalance({
                distributor_id: detail.id,
                amount: signedAmount,
                remarks: balanceRemarks.trim(),
                request_key: requestKey,
            });
            if (response.code === 20000) {
                const nextBalance = Number(response.data?.balance ?? Number(detail.balance || 0) + signedAmount);
                const updated = { ...detail, balance: nextBalance };
                setDetail(updated);
                setBalanceAmount(undefined);
                setBalanceRemarks('');
                setBalanceRequestKey('');
                showToast(response.data?.replayed ? '该请求此前已入账，余额未重复变动' : (balanceAction === 'recharge' ? '余额已充值' : '余额已扣减'), 'success');
                await Promise.all([loadBalanceLogs(updated), loadTransferInfo(updated), fetchDistributors()]);
            } else {
                showToast(response.msg || '余额操作失败', 'error');
                setBalanceRequestKey('');
            }
        } catch (error: unknown) {
            // axios 错误形状由拦截器统一，这里只读 msg/message；响应缺失时保留请求号，重试命中服务端幂等键。
            const failure = error as { response?: { data?: { msg?: string } }; message?: string } | undefined;
            if (failure?.response) setBalanceRequestKey('');
            showToast(failure?.response?.data?.msg || failure?.message || '余额操作失败', 'error');
        } finally {
            setBalanceSubmitting(false);
        }
    };

    const handleCommissionTransfer = async () => {
        if (!detail || !transferAmount || transferAmount <= 0) {
            showToast('请输入大于 0 的划转金额', 'warning');
            return;
        }
        if (!transferInfo) {
            showToast('可划转金额未加载，请稍后重试', 'warning');
            return;
        }
        if (transferAmount > Number(transferInfo.available || 0)) {
            showToast(`划转金额不能超过可划转净佣金 ${formatMoney(transferInfo.available)}`, 'warning');
            return;
        }
        setTransferSubmitting(true);
        const requestKey = transferRequestKey || crypto.randomUUID();
        setTransferRequestKey(requestKey);
        try {
            const response = await adminApiService.transferDistributorCommission({
                distributor_id: detail.id,
                amount: transferAmount,
                remarks: transferRemarks.trim(),
                request_key: requestKey,
            });
            if (response.code === 20000) {
                const nextBalance = Number(response.data?.balance ?? Number(detail.balance || 0) + transferAmount);
                const updated = { ...detail, balance: nextBalance };
                setDetail(updated);
                setTransferAmount(undefined);
                setTransferRemarks('');
                setTransferRequestKey('');
                showToast(response.data?.replayed ? '该请求此前已划转，未重复入账' : `已划转 ${formatMoney(transferAmount)} 到进货余额`, 'success');
                await Promise.all([loadBalanceLogs(updated), loadTransferInfo(updated), fetchDistributors()]);
            } else {
                showToast(response.msg || '划转失败', 'error');
                setTransferRequestKey('');
            }
        } catch (error: unknown) {
            const failure = error as { response?: { data?: { msg?: string } }; message?: string } | undefined;
            if (failure?.response) setTransferRequestKey('');
            showToast(failure?.response?.data?.msg || failure?.message || '划转失败', 'error');
        } finally {
            setTransferSubmitting(false);
        }
    };

    const buildDiscountConfig = (overall: number | undefined, packageRates: Record<string, number | undefined>) => {
        if (overall !== undefined && (overall <= 0 || overall > 1)) return null;
        const packages: Record<string, number> = {};
        for (const [packageId, rate] of Object.entries(packageRates)) {
            if (rate === undefined) continue;
            if (rate <= 0 || rate > 1) return null;
            packages[packageId] = Math.round(rate * 10000) / 10000;
        }
        const config: DiscountConfig = {};
        if (overall !== undefined) config.overall = Math.round(overall * 10000) / 10000;
        if (Object.keys(packages).length > 0) config.packages = packages;
        return config;
    };

    const saveDistributorDiscount = async () => {
        if (!detail) return;
        const config = buildDiscountConfig(distOverall, distPackageRates);
        if (!config) {
            showToast('折扣率必须在 (0, 1] 范围内，0.8 表示 8 折', 'warning');
            return;
        }
        setDiscountSaving(true);
        try {
            const response = await adminApiService.saveDistributorDiscount({ distributor_id: detail.id, discount_config: config });
            if (response.code === 20000) {
                setDetail((current) => current ? { ...current, discount_config: config } : current);
                showToast('分销商进货价已保存', 'success');
                await loadDiscounts(detail);
                await fetchDistributors();
            } else {
                showToast(response.msg || '保存失败', 'error');
            }
        } catch (error: any) {
            showToast(error.response?.data?.msg || error.message || '保存失败', 'error');
        } finally {
            setDiscountSaving(false);
        }
    };

    const loadSubAccounts = async (distributor: Distributor) => {
        const seq = ++sequence.current.subs;
        if (distributor.parent_distributor_id) {
            setSubAccounts([]);
            setSubsTruncated(false);
            return;
        }
        setSubsLoading(true);
        try {
            const response = await adminApiService.getDistributors({ current_page: 1, page_size: 1000 });
            if (seq !== sequence.current.subs) return;
            if (response.code === 20000 && Array.isArray(response.data)) {
                const list = response.data as Distributor[];
                setSubAccounts(list.filter((item) => item.parent_distributor_id === distributor.id));
                setSubsTruncated(Number(response.total || 0) > list.length);
            } else {
                setSubAccounts([]);
                showToast(response.msg || '下级代理加载失败', 'error');
            }
        } catch (error: any) {
            if (seq !== sequence.current.subs) return;
            setSubAccounts([]);
            showToast(error.response?.data?.msg || error.message || '下级代理加载失败', 'error');
        } finally {
            if (seq === sequence.current.subs) setSubsLoading(false);
        }
    };

    const handleDetailTabChange = (key: React.Key) => {
        const next = String(key) as DetailTabKey;
        setDetailTab(next);
        updateUrl({ detail_tab: next });
    };

    useEffect(() => {
        if (!detail) return;
        if (detailTab === 'subs') void loadSubAccounts(detail);
        if (detailTab === 'discount') void loadDiscounts(detail);
        if (detailTab === 'sites') void loadBusinessSite(detail);
        if (detailTab === 'wallet') {
            void loadBalanceLogs(detail);
            void loadTransferInfo(detail);
        }
    }, [detail, detailTab, loadDiscounts]);

    const projectedBalance = useMemo(() => {
        const current = Number(detail?.balance || 0);
        if (!balanceAmount) return current;
        return balanceAction === 'recharge' ? current + balanceAmount : current - balanceAmount;
    }, [balanceAction, balanceAmount, detail?.balance]);

    const discountSummary = (distributor: Distributor) => {
        const config = distributor.discount_config || {};
        const packageCount = Object.keys(config.packages || {}).length;
        const overall = config.overall != null ? discountText(Number(config.overall)) : '未设整体折扣';
        return `等级 ${distributor.level || 1} · ${overall} / ${packageCount} 个套餐单独设置`;
    };

    const levelRule = levelMap[String(currentLevel)] || {};
    const levelPackageRates = levelRule.packages || {};

    const renderAccountForm = (mode: 'create' | 'edit') => (
        <div className="space-y-5">
            <Alert
                isVisible
                color="default"
                title={mode === 'create' ? '创建后默认启用' : '账号名创建后不可修改'}
                description={mode === 'create'
                    ? '先设置账号和销售方式，随后选择授权商品并核对站点。'
                    : '保存普通配置不会修改密码；只有主动开启“重置登录密码”并填写新密码才会重置。'}
            />
            <div className="grid gap-4 sm:grid-cols-2">
                <Input
                    label="分销商账号"
                    value={formData.username}
                    onValueChange={(value) => setFormData((current) => ({ ...current, username: value }))}
                    isDisabled={mode === 'edit'}
                    isRequired
                    autoComplete="off"
                />
                {mode === 'create' ? (
                    <Input
                        label="初始密码"
                        type="password"
                        value={formData.password}
                        onValueChange={(value) => setFormData((current) => ({ ...current, password: value }))}
                        description="至少 8 位"
                        isRequired
                        autoComplete="new-password"
                    />
                ) : (
                    <div className="space-y-3">
                        <Switch
                            isSelected={formData.resetPassword}
                            onValueChange={(resetPassword) => setFormData((current) => ({ ...current, resetPassword, password: '' }))}
                            isDisabled={!canUpdate}
                        >
                            重置登录密码
                        </Switch>
                        {formData.resetPassword && (
                            <Input
                                label="新登录密码"
                                type="password"
                                value={formData.password}
                                onValueChange={(value) => setFormData((current) => ({ ...current, password: value }))}
                                description="至少 8 位；保存后所有设备需要用新密码重新登录"
                                isRequired
                                autoComplete="new-password"
                                isDisabled={!canUpdate}
                            />
                        )}
                    </div>
                )}
                {mode === 'edit' && (
                    <Select
                        label="账号状态"
                        selectedKeys={[String(formData.status)]}
                        onSelectionChange={(keys) => setFormData((current) => ({ ...current, status: Number(Array.from(keys)[0] || 1) }))}
                        isDisabled={!canUpdate}
                    >
                        <SelectItem key="1">启用</SelectItem>
                        <SelectItem key="0">停用</SelectItem>
                    </Select>
                )}
                <NumberInput
                    label="分销商等级"
                    value={formData.level}
                    onValueChange={(value) => setFormData((current) => ({ ...current, level: Number.isNaN(value) ? 1 : value }))}
                    minValue={1}
                    step={1}
                    description="用于匹配等级默认进货价。"
                    isRequired
                    isDisabled={mode === 'edit' && !canUpdate}
                />
                <AdminDatePicker
                    aria-label="折扣有效期"
                    label="折扣有效期"
                    labelPlacement="outside"
                    value={formData.expiresAt}
                    onValueChange={(expiresAt) => setFormData((current) => ({ ...current, expiresAt }))}
                    description="到期后仍可登录和生成卡密，但卡密按套餐原价结算。留空表示折扣永久有效。"
                    isDisabled={mode === 'edit' && !canUpdate}
                />
                <NumberInput
                    label="默认卡密有效期（天）"
                    value={formData.defaultCdkExpireDays}
                    onValueChange={(value) => setFormData((current) => ({ ...current, defaultCdkExpireDays: Number.isNaN(value) ? 0 : value }))}
                    minValue={0}
                    step={1}
                    description="分销商生成时留空会使用此值；0 表示永不过期。"
                    isRequired
                    isDisabled={mode === 'edit' && !canUpdate}
                />
            </div>
            {mode === 'create' && <>
                <Input label="展示名称" value={formData.displayName} onValueChange={(displayName) => setFormData((current) => ({ ...current, displayName }))} />
                <Select label="注册站销售方式" selectedKeys={[formData.salesMode]} onSelectionChange={(keys) => setFormData((current) => ({ ...current, salesMode: String(Array.from(keys)[0] || 'cdk') as DistributorFormState['salesMode'] }))}>
                    <SelectItem key="cdk">卡密</SelectItem><SelectItem key="online">在线销售</SelectItem><SelectItem key="hybrid">混合</SelectItem>
                </Select>
            </>}
            <Textarea
                label="管理员备注"
                value={formData.remarks}
                onValueChange={(value) => setFormData((current) => ({ ...current, remarks: value }))}
                minRows={2}
                placeholder="内部备注，不会展示给分销商客户"
                isDisabled={mode === 'edit' && !canUpdate}
            />
            <Card shadow="none">
                <CardHeader className="font-medium">权限开关</CardHeader>
                <CardBody className="grid gap-4 sm:grid-cols-2">
                    {PERMISSIONS.map(({ key, label, description }) => (
                        <div key={key} className="space-y-1">
                            <Switch
                                isSelected={formData[key]}
                                onValueChange={(checked) => setFormData((current) => ({ ...current, [key]: checked }))}
                                isDisabled={mode === 'edit' && !canUpdate}
                            >
                                {label}
                            </Switch>
                            <p className="pl-10 text-xs text-default-500">{description}</p>
                        </div>
                    ))}
                </CardBody>
            </Card>
        </div>
    );

    const renderList = () => (
        <>
            <div className="admin-filter-bar">
                <Input
                    className="min-w-60 flex-1"
                    aria-label="搜索分销商"
                    value={searchInput}
                    onValueChange={setSearchInput}
                    onKeyDown={(event) => event.key === 'Enter' && !event.nativeEvent.isComposing && applySearch()}
                    placeholder="搜索账号 / 店名 / 域名 / 备注"
                    startContent={<Search className="h-4 w-4 text-default-400" />}
                    isClearable
                    onClear={resetFilters}
                />
                <Select
                    className="w-48"
                    aria-label="状态筛选"
                    placeholder="全部状态"
                    selectedKeys={[statusFilter || 'all']}
                    onSelectionChange={(keys) => {
                        const value = String(Array.from(keys)[0] || 'all');
                        setStatusFilter(value === 'all' ? '' : value);
                        setCurrentPage(1);
                    }}
                >
                    <SelectItem key="all">全部状态</SelectItem>
                    <SelectItem key="1">启用</SelectItem>
                    <SelectItem key="0">停用</SelectItem>
                </Select>
                <div className="flex gap-2">
                    <Button color="primary" onPress={applySearch}>查询</Button>
                    <Button variant="flat" onPress={resetFilters}>重置</Button>
                    <Tooltip content="刷新列表">
                        <Button isIconOnly variant="flat" aria-label="刷新列表" onPress={fetchDistributors}><RefreshCw className="h-4 w-4" /></Button>
                    </Tooltip>
                </div>
            </div>

            <Table aria-label="分销商列表" classNames={{ table: 'min-w-[1180px]' }}>
                <TableHeader>
                    <TableColumn>账号</TableColumn>
                    <TableColumn>状态</TableColumn>
                    <TableColumn>等级</TableColumn>
                    <TableColumn>余额</TableColumn>
                    <TableColumn>进货价摘要</TableColumn>
                    <TableColumn>经营摘要</TableColumn>
                    <TableColumn>创建时间</TableColumn>
                    <TableColumn>操作</TableColumn>
                </TableHeader>
                <TableBody isLoading={loading} loadingContent={<Spinner label="正在加载分销商…" />} emptyContent={listError ? <ErrorBlock error={listError} onRetry={fetchDistributors} /> : '没有符合条件的分销商'}>
                    {distributors.map((distributor) => (
                        <TableRow key={distributor.id}>
                            <TableCell>
                                <div>
                                    <p className="font-medium">{distributor.display_name || distributor.username}</p>
                                    <p className="text-xs text-default-500">{distributor.username} · #{distributor.id}</p>
                                </div>
                            </TableCell>
                            <TableCell>
                                <Chip
                                    color={distributor.status === 1 ? 'success' : 'danger'}
                                    variant="flat"
                                    size="sm"
                                    startContent={distributor.status === 1 ? <CheckCircle2 className="h-3 w-3" /> : <XCircle className="h-3 w-3" />}
                                >
                                    {distributor.business_status === 'closed' ? '已关停' : distributor.business_status === 'paused' ? '暂停经营' : distributor.status === 1 ? '营业中' : '账号停用'}
                                </Chip>
                            </TableCell>
                            <TableCell><Chip size="sm" color="secondary" variant="flat">L{distributor.level || 1}</Chip></TableCell>
                            <TableCell><span className="font-medium">{formatMoney(distributor.balance)}</span></TableCell>
                            <TableCell>
                                <div className="space-y-1">
                                    <p className="text-sm">{discountSummary(distributor)}</p>
                                    <Chip size="sm" variant="flat" color={distributor.discount_active === false ? 'warning' : 'success'}>
                                        {distributor.discount_active === false ? '折扣已到期' : `折扣至 ${formatDate(distributor.expires_at)}`}
                                    </Chip>
                                </div>
                            </TableCell>
                            <TableCell>
                                <div className="space-y-1 text-sm">
                                    {can('site.read') && <>
                                        <p>{distributor.business_summary?.site_count ?? 0} 站点 · 营业 {distributor.business_summary?.active_site_count ?? 0}</p>
                                        <p className="max-w-48 truncate text-xs text-default-500" title={distributor.business_summary?.primary_domain || ''}>{distributor.business_summary?.primary_domain || '暂无主域'}</p>
                                        <p className="text-xs text-default-500">{(distributor.business_summary?.sales_modes || []).map(mode => mode === 'online' ? '在线' : mode === 'hybrid' ? '在线＋卡密' : '卡密').join(' / ') || '无销售模式'} · {distributor.business_summary?.product_count ?? 0} 商品</p>
                                    </>}
                                    {can('distributor.read') && <p className="text-xs text-default-500">{distributor.business_summary?.customer_count ?? 0} 位专属客户</p>}
                                    {can('commission.read') && <p className="text-xs text-default-500">本月现金销售 {formatMoney(distributor.business_summary?.monthly_sales)} · 收益 {formatMoney(distributor.business_summary?.monthly_earnings)}</p>}
                                </div>
                            </TableCell>
                            <TableCell>{formatDateTime(distributor.created_at)}</TableCell>
                            <TableCell>
                                <div className="flex items-center gap-2">
                                    <Button size="sm" color="primary" variant="flat" onPress={() => openDetail(distributor)}>管理</Button>
                                    {can('site.read') && distributor.business_summary?.sales_modes.some(mode => mode !== 'cdk') && <Button size="sm" variant="light" onPress={() => openDetail(distributor, false, 'sites')}>调价</Button>}
                                    {distributor.can_generate_cdk && can('distributor.balance.adjust') && <Button size="sm" variant="light" onPress={() => openDetail(distributor, false, 'wallet')}>充值</Button>}
                                    <Button
                                        size="sm"
                                        variant="flat"
                                        color={distributor.status === 1 ? 'warning' : 'success'}
                                        isDisabled={!canUpdate || distributor.business_status === 'closed'}
                                        onPress={() => openStatusModal(distributor)}
                                    >
                                        {distributor.status === 1 ? '停用' : '启用'}
                                    </Button>
                                </div>
                            </TableCell>
                        </TableRow>
                    ))}
                </TableBody>
            </Table>

            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-2 text-sm text-default-500">
                    <span>每页</span>
                    <Select
                        aria-label="每页数量"
                        selectedKeys={[String(pageSize)]}
                        onSelectionChange={(keys) => { setPageSize(Number(Array.from(keys)[0] || 10)); setCurrentPage(1); }}
                        className="w-24"
                    >
                        <SelectItem key="10">10</SelectItem>
                        <SelectItem key="20">20</SelectItem>
                        <SelectItem key="50">50</SelectItem>
                    </Select>
                    <span>条，共 {total} 条</span>
                </div>
                <Pagination total={totalPages} page={currentPage} onChange={setCurrentPage} showControls />
            </div>
        </>
    );

    /** 单套餐的生效折扣：该代理专属 → 等级默认 → 原价 */
    const effectiveDiscountOf = (packageId: number) => {
        const distRate = distPackageRates[String(packageId)];
        if (distRate != null) return { rate: Number(distRate), source: '该代理专属' };
        if (distOverall != null) return { rate: distOverall, source: '该代理专属·整体' };
        const levelPackageRate = levelPackageRates[String(packageId)];
        if (levelPackageRate != null) return { rate: Number(levelPackageRate), source: '等级默认' };
        if (levelRule.overall != null) return { rate: Number(levelRule.overall), source: '等级默认·整体' };
        return { rate: undefined, source: '' };
    };

    const renderDiscountTab = () => (
        <div className="space-y-4">
            <Alert
                isVisible
                color="primary"
                title="这里是卡密进货价（代理向你买入卡密的折扣），与站点分账比例无关"
                description="结算顺序：该代理专属·指定套餐 → 该代理专属·整体 → 等级默认·指定套餐 → 等级默认·整体 → 原价。这里的数字是进货价折扣（0.8 = 8 折，即按主站价 80% 进货），不是分成比例。"
            />
            <Card shadow="none" className="border border-default-200">
                <CardBody className="gap-2 p-4">
                    <p className="font-medium">等级默认折扣（只读参考，仅在该代理专属留空时生效）</p>
                    <div className="flex flex-wrap gap-2">
                        <Chip size="sm" variant="flat">当前等级 L{currentLevel}</Chip>
                        <Chip size="sm" variant="flat" color={levelRule.overall != null ? 'primary' : 'default'}>
                            整体：{levelRule.overall != null ? discountText(Number(levelRule.overall)) : '未设置'}
                        </Chip>
                        {Object.entries(levelPackageRates).map(([packageId, rate]) => (
                            <Chip key={packageId} size="sm" variant="bordered">
                                {packageOptions.find((item) => String(item.id) === packageId)?.package_name || `套餐 ${packageId}`}：{discountText(Number(rate))}
                            </Chip>
                        ))}
                    </div>
                    <p className="text-xs text-default-500">等级默认折扣由管理员在「系统设置 · 等级折扣」统一维护，此处只读；代理专属留空时才会用它结算。</p>
                </CardBody>
            </Card>
            {discountLoading ? (
                <div className="flex min-h-60 items-center justify-center"><Spinner label="加载进货价配置中..." /></div>
            ) : (
                <>
                    <NumberInput
                        label="该代理专属整体折扣（留空继承等级默认）"
                        value={distOverall}
                        onValueChange={(value) => setDistOverall(toOptionalRate(value))}
                        minValue={0.0001}
                        maxValue={1}
                        step={0.01}
                        placeholder="留空表示继承等级默认"
                        description="0.8 = 8 折，即按主站价 80% 进货；对所有未单独设置的套餐生效。"
                        isDisabled={!canUpdateDiscount}
                    />
                    <Table aria-label="套餐进货价列表" classNames={{ wrapper: 'max-h-[32rem]' }}>
                        <TableHeader>
                            <TableColumn>套餐 · 主站价</TableColumn>
                            <TableColumn>该代理专属折扣</TableColumn>
                            <TableColumn>生效折扣</TableColumn>
                            <TableColumn>到手进货价</TableColumn>
                        </TableHeader>
                        <TableBody emptyContent="暂无在售套餐，请先在套餐管理中上架套餐">
                            {packageOptions.map((item) => {
                                const { rate, source } = effectiveDiscountOf(item.id);
                                const arrival = item.price != null && rate != null ? Number(item.price) * rate : undefined;
                                return (
                                    <TableRow key={item.id}>
                                        <TableCell>
                                            <p className="font-medium">{item.package_name}</p>
                                            <p className="text-xs text-default-500">
                                                ID {item.id} · 主站价 <span className="font-medium text-default-700">{item.price != null ? formatMoney(item.price) : '-'}</span>
                                            </p>
                                        </TableCell>
                                        <TableCell>
                                            <NumberInput
                                                aria-label={`${item.package_name}专属折扣`}
                                                label="专属折扣（0.8 = 8 折，留空继承等级默认）"
                                                labelPlacement="outside"
                                                size="sm"
                                                value={distPackageRates[String(item.id)]}
                                                onValueChange={(value) => setDistPackageRates((current) => ({ ...current, [String(item.id)]: toOptionalRate(value) }))}
                                                minValue={0.0001}
                                                maxValue={1}
                                                step={0.01}
                                                placeholder="留空继承等级默认"
                                                isDisabled={!canUpdateDiscount}
                                            />
                                        </TableCell>
                                        <TableCell>
                                            {rate != null ? (
                                                <div className="space-y-1">
                                                    <p className="font-medium">{discountText(rate)}</p>
                                                    <p className="text-xs text-default-500">来自{source}</p>
                                                </div>
                                            ) : (
                                                <Chip size="sm" variant="flat">原价</Chip>
                                            )}
                                        </TableCell>
                                        <TableCell>
                                            <p className="font-semibold tabular-nums">{item.price != null ? formatMoney(arrival ?? item.price) : '-'}</p>
                                            <p className="text-xs text-default-500">= 主站价 × 生效折扣</p>
                                        </TableCell>
                                    </TableRow>
                                );
                            })}
                        </TableBody>
                    </Table>
                    {canUpdateDiscount && (
                        <div className="flex justify-end">
                            <Button color="primary" isLoading={discountSaving} onPress={saveDistributorDiscount}>保存该代理进货价</Button>
                        </div>
                    )}
                </>
            )}
        </div>
    );

    const renderWalletTab = () => (
        <div className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
                <Card shadow="none"><CardBody><p className="text-sm text-default-500">当前余额</p><p className="mt-1 text-3xl font-semibold">{formatMoney(detail?.balance)}</p></CardBody></Card>
                <Card shadow="none">
                    <CardBody>
                        <p className="text-sm text-default-500">操作后余额</p>
                        <p className={`mt-1 text-3xl font-semibold ${projectedBalance < 0 ? 'text-danger' : ''}`}>{formatMoney(projectedBalance)}</p>
                    </CardBody>
                </Card>
            </div>
            <Form className="grid gap-4 sm:grid-cols-2" onSubmit={(event) => { event.preventDefault(); handleBalanceChange(); }}>
                <Select
                    label="余额操作"
                    selectedKeys={[balanceAction]}
                    onSelectionChange={(keys) => setBalanceAction(String(Array.from(keys)[0] || 'recharge') as 'recharge' | 'deduct')}
                    isDisabled={!canAdjustBalance}
                >
                    <SelectItem key="recharge">充值（增加余额）</SelectItem>
                    <SelectItem key="deduct">扣减（减少余额）</SelectItem>
                </Select>
                <NumberInput label="金额（元）" value={balanceAmount} onValueChange={(value) => setBalanceAmount(toOptionalRate(value))} minValue={0.01} step={0.01} isRequired isDisabled={!canAdjustBalance} />
                <Input className="sm:col-span-2" label="操作备注" value={balanceRemarks} onValueChange={setBalanceRemarks} placeholder="例如：首次充值、季度返点" isDisabled={!canAdjustBalance} />
                {canAdjustBalance && (
                    <Button className="sm:col-span-2" type="submit" color={balanceAction === 'recharge' ? 'success' : 'danger'} isLoading={balanceSubmitting}>
                        {balanceAction === 'recharge' ? '确认充值' : '确认扣减'}
                    </Button>
                )}
            </Form>
            <Divider />
            <div className="space-y-4">
                <div className="flex items-center justify-between">
                    <p className="font-medium">收益划转</p>
                    <Button size="sm" variant="flat" isLoading={transferLoading} startContent={<RefreshCw className="h-4 w-4" />} onPress={() => detail && loadTransferInfo(detail)}>刷新可划转</Button>
                </div>
                <p className="text-xs text-default-500">仅一级代理本人的可用收益可以转为进货余额，不含下级份额。</p>
                <div className="grid gap-4 sm:grid-cols-3">
                    <Card shadow="none"><CardBody><p className="text-sm text-default-500">累计净佣金</p><p className="mt-1 text-2xl font-semibold">{formatMoney(transferInfo?.earned_net)}</p></CardBody></Card>
                    <Card shadow="none"><CardBody><p className="text-sm text-default-500">累计已划转</p><p className="mt-1 text-2xl font-semibold">{formatMoney(transferInfo?.transferred)}</p></CardBody></Card>
                    <Card shadow="none"><CardBody><p className="text-sm text-default-500">可划转净佣金</p><p className={`mt-1 text-2xl font-semibold ${Number(transferInfo?.available || 0) > 0 ? 'text-primary' : 'text-default-400'}`}>{formatMoney(transferInfo?.available)}</p></CardBody></Card>
                </div>
                {transferInfo && !transferInfo.is_first_level && (
                    <Alert color="warning" title="二级代理不可划转" description="二级代理的收益由一级代理线下结算；平台只对一级代理划转。可在「收益与对账」查看其流水。" />
                )}
                <Form className="grid gap-4 sm:grid-cols-2" onSubmit={(event) => { event.preventDefault(); void handleCommissionTransfer(); }}>
                    <NumberInput label="划转金额（元）" value={transferAmount} onValueChange={(value) => setTransferAmount(toOptionalRate(value))} minValue={0.01} step={0.01} isDisabled={!canTransfer} />
                    <Input label="备注（可选）" value={transferRemarks} onValueChange={setTransferRemarks} placeholder="例如：2026-12 收益结算" isDisabled={!canTransfer} />
                    {canTransfer && (
                        <Button
                            className="sm:col-span-2"
                            type="submit"
                            color="primary"
                            isLoading={transferSubmitting}
                            isDisabled={!transferInfo?.is_first_level || Number(transferInfo?.available || 0) <= 0}
                        >
                            划转至进货余额
                        </Button>
                    )}
                </Form>
            </div>
            <Divider />
            <div>
                <div className="mb-3 flex items-center justify-between">
                    <p className="font-medium">最近余额流水</p>
                    <Button size="sm" variant="flat" startContent={<RefreshCw className="h-4 w-4" />} onPress={() => detail && loadBalanceLogs(detail)}>刷新</Button>
                </div>
                <Table aria-label="分销商余额流水">
                    <TableHeader>
                        <TableColumn>变动</TableColumn>
                        <TableColumn>操作后余额</TableColumn>
                        <TableColumn>说明</TableColumn>
                        <TableColumn>时间</TableColumn>
                    </TableHeader>
                    <TableBody isLoading={balanceLoading} loadingContent={<Spinner label="加载流水中..." />} emptyContent="暂无余额流水">
                        {balanceLogs.map((log) => (
                            <TableRow key={log.id}>
                                <TableCell>
                                    <strong className={log.change_amount >= 0 ? 'text-success' : 'text-danger'}>
                                        {log.change_amount >= 0 ? '+' : ''}{Number(log.change_amount).toFixed(2)}
                                    </strong>
                                </TableCell>
                                <TableCell>{formatMoney(log.balance_after)}</TableCell>
                                <TableCell><span className="block max-w-72 truncate" title={log.remarks || log.type}>{log.remarks || log.type}</span></TableCell>
                                <TableCell>{dayjs(log.created_at).format('YYYY-MM-DD HH:mm:ss')}</TableCell>
                            </TableRow>
                        ))}
                    </TableBody>
                </Table>
            </div>
        </div>
    );


    const renderSubsTab = () => {
        const isFirstLevel = !detail?.parent_distributor_id;
        if (!isFirstLevel) {
            return <Alert isVisible color="default" title="该账号为二级代理" description="系统仅支持两级分销，二级代理不再拥有下级代理。" />;
        }
        return (
            <div className="space-y-4">
                <Alert
                    isVisible
                    color="default"
                    title="直属二级账号"
                    description="以下账号来自分销商列表并按上级代理筛选；管理端暂未提供独立的下级代理查询接口，数据最多展示 1000 条。"
                />
                {subsLoading ? (
                    <div className="flex min-h-40 items-center justify-center"><Spinner label="加载下级代理中..." /></div>
                ) : (
                    <Table aria-label="直属二级代理列表">
                        <TableHeader>
                            <TableColumn>账号</TableColumn>
                            <TableColumn>状态</TableColumn>
                            <TableColumn>等级</TableColumn>
                            <TableColumn>余额</TableColumn>
                            <TableColumn>创建时间</TableColumn>
                        </TableHeader>
                        <TableBody emptyContent="该代理暂无直属二级账号">
                            {(subAccounts || []).map((item) => (
                                <TableRow key={item.id}>
                                    <TableCell>
                                        <p className="font-medium">{item.username}</p>
                                        <p className="text-xs text-default-500">ID {item.id}</p>
                                    </TableCell>
                                    <TableCell><Chip size="sm" variant="flat" color={item.status === 1 ? 'success' : 'danger'}>{item.status === 1 ? '启用' : '停用'}</Chip></TableCell>
                                    <TableCell>L{item.level || 1}</TableCell>
                                    <TableCell>{formatMoney(item.balance)}</TableCell>
                                    <TableCell>{formatDateTime(item.created_at)}</TableCell>
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                )}
                {subsTruncated && <p className="text-xs text-warning">分销商总数超过 1000 条，列表可能不完整。</p>}
            </div>
        );
    };

    const renderBusinessTab = () => {
        if (businessLoading) {
            return <div className="flex min-h-60 items-center justify-center"><Spinner label="加载经营配置中..." /></div>;
        }
        if (detailSites.length > 1 && !businessSite) {
            return <div className="space-y-3"><p className="font-medium">该代理有 {sitesTotal} 个站点，请选择要查看或修改的站点。</p><Select label="选择站点" placeholder="选择站点" onSelectionChange={(keys) => {
                const siteId = Number(Array.from(keys)[0]);
                const selected = detailSites.find((site) => site.id === siteId) || null;
                updateUrl({ site: selected ? String(selected.id) : null });
                setBusinessSite(selected);
                setBusinessPackages([]);
                setCatalogReady(false);
            }}>{detailSites.map((site) => <SelectItem key={String(site.id)}>{site.name} · #{site.id} · {site.domains.join(', ') || '无域名'}</SelectItem>)}</Select></div>;
        }
        if (!businessSite) {
            return (
                <div className="space-y-4">
                    <Alert
                        isVisible
                        color="default"
                        title="该代理还没有站点"
                        description="域名、公告、品牌、客服、功能开关、套餐售价与分账规则都挂在站点上；创建站点后即可在这里统一配置。"
                    />
                    <div className="flex min-h-40 flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-default-200 p-6 text-center">
                        <Globe className="h-8 w-8 text-default-400" />
                        <p className="text-sm text-default-500">创建后默认白牌、纯 CDK 兑换、不计佣，可再逐项调整。</p>
                        <Button color="primary" startContent={<Plus className="h-4 w-4" />} isDisabled={!canManageSite} onPress={openSiteCreateModal}>
                            为该代理创建站点
                        </Button>
                    </div>
                </div>
            );
        }
        return (
            <div className="space-y-4">
                {sitesTotal > 1 && <Select isDisabled={businessBusy} className="max-w-sm" label="当前站点" selectedKeys={businessSite ? [String(businessSite.id)] : []} onSelectionChange={(keys) => {
                    const siteId = Number(Array.from(keys)[0]);
                    const selected = detailSites.find((site) => site.id === siteId) || null;
                    updateUrl({ site: selected ? String(selected.id) : null });
                    setBusinessSite(selected);
                    setBusinessPackages([]);
                    setCatalogReady(false);
                }}>{detailSites.map((site) => <SelectItem key={String(site.id)}>{site.name} · #{site.id}</SelectItem>)}</Select>}
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-divider p-4">
                    <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium">{businessSite.name}</span>
                        <Chip size="sm" variant="flat" color={businessSite.status === 'active' ? 'success' : 'warning'}>
                            {SITE_STATUS_LABEL[businessSite.status] || businessSite.status}
                        </Chip>
                        {businessSite.domains.length > 0
                            ? businessSite.domains.map((domain) => <Chip key={domain} size="sm" variant="bordered">{domain}</Chip>)
                            : <span className="text-sm text-default-500">未配置域名</span>}
                    </div>
                    <Button size="sm" color="danger" variant="flat" startContent={<Trash2 className="h-4 w-4" />} isDisabled={!canManageSite} onPress={siteDeleteModal.onOpen}>
                        删除站点配置
                    </Button>
                </div>
                <Tabs aria-label="经营配置分类" variant="underlined" selectedKey={pricing ? 'pricing' : 'site'} onSelectionChange={key => {
                    setPricing(key === 'pricing'); updateUrl({ section: String(key) });
                }}>
                    <Tab key="site" title="域名·品牌·功能·分账">
                        <div className="py-3">
                            <SiteEditor
                                site={businessSite}
                                distributor={false}
                                canManage={canManageSite}
                                canFinancial={canManageSiteFinance}
                                busy={businessBusy}
                                onSave={saveBusinessSite}
                            />
                        </div>
                    </Tab>
                    <Tab key="pricing" title="套餐与售价">
                        <div className="py-3">
                            {!catalogReady ? <Spinner label="正在加载套餐" /> : <AdminPricingTable
                                site={businessSite}
                                items={businessPackages}
                                canManage={canManageSite}
                                canFinancial={canManageSiteFinance}
                                busy={businessBusy}
                                onSave={saveBusinessPackages}
                            />}
                        </div>
                    </Tab>
                </Tabs>
            </div>
        );
    };

    const renderDetail = () => {
        if (!detail) return null;
        return (
            <>
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <Button variant="light" startContent={<ArrowLeft className="h-4 w-4" />} onPress={backToList}>返回列表</Button>
                    <div className="flex flex-wrap gap-2">
                        <Button as="a" href={`/star-admin/distributor-customers?distributor_id=${detail.id}`} variant="flat">注册客户</Button>
                        {can('commission.read') && <Button as="a" href={`/star-admin/distributor-orders?distributor_id=${detail.id}`} variant="flat">销售订单</Button>}
                        {can('distributor.withdrawal.manage') && <Button as="a" href={`/star-admin/withdrawals?distributor_id=${detail.id}`} variant="flat">提现记录</Button>}
                        {canUpdate && detail.business_status !== 'closed' && <Button variant="flat" onPress={async () => {
                            const paused = detail.business_status === 'paused';
                            try {
                                await distributorLifecycleApi.action(detail.id, paused ? 'resume' : 'pause');
                                setDetail({ ...detail, business_status: paused ? 'active' : 'paused' });
                                await fetchDistributors();
                            } catch (error) { showToast(error instanceof Error ? error.message : '操作失败', 'error'); }
                        }}>{detail.business_status === 'paused' ? '恢复经营' : '暂停经营'}</Button>}
                        {canUpdate && detail.business_status !== 'closed' && (
                            <Button
                                variant="flat"
                                color={detail.status === 1 ? 'warning' : 'success'}
                                startContent={<ShieldCheck className="h-4 w-4" />}
                                onPress={() => openStatusModal(detail)}
                            >
                                {detail.status === 1 ? '停用账号' : '启用账号'}
                            </Button>
                        )}
                        {canDelete && (
                            <Button variant="flat" color="danger" startContent={<Trash2 className="h-4 w-4" />} onPress={() => openDeleteModal(detail)}>
                                删除账号
                            </Button>
                        )}
                        {canUpdate && can('distributor.close') && detail.business_status !== 'closed' && <Button variant="flat" color="danger" onPress={() => void openCloseModal(detail)}>永久关停</Button>}
                    </div>
                </div>

                <Card shadow="sm">
                    <CardBody className="gap-4">
                        <div className="flex flex-wrap items-center gap-3">
                            <h2 className="text-2xl font-semibold text-foreground">{detail.username}</h2>
                            <Chip color={detail.status === 1 ? 'success' : 'danger'} variant="flat" size="sm">
                                {detail.status === 1 ? '启用' : '停用'}
                            </Chip>
                            <Chip color="secondary" variant="flat" size="sm">等级 L{detail.level || 1}</Chip>
                            <span className="text-xs text-default-500">ID {detail.id}</span>
                        </div>
                        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                            <div className="rounded-lg bg-default-50 p-3">
                                <p className="text-xs text-default-500">余额</p>
                                <p className="mt-1 text-xl font-semibold">{formatMoney(detail.balance)}</p>
                            </div>
                            <div className="rounded-lg bg-default-50 p-3">
                                <p className="text-xs text-default-500">账号状态</p>
                                <p className="mt-1 text-xl font-semibold">{detail.status === 1 ? '启用' : '停用'}</p>
                            </div>
                            <div className="rounded-lg bg-default-50 p-3">
                                <p className="text-xs text-default-500">等级</p>
                                <p className="mt-1 text-xl font-semibold">L{detail.level || 1}</p>
                            </div>
                            <div className="rounded-lg bg-default-50 p-3">
                                <p className="text-xs text-default-500">折扣有效期</p>
                                <p className="mt-1 text-xl font-semibold">{formatDate(detail.expires_at)}</p>
                                <Chip className="mt-2" size="sm" color={detail.discount_active === false ? 'warning' : 'success'} variant="flat">
                                    {detail.discount_active === false ? '已到期，按原价结算' : '折扣有效'}
                                </Chip>
                            </div>
                        </div>
                    </CardBody>
                </Card>

                <Card shadow="sm">
                    <CardBody>
                        <Tabs aria-label="分销商详情分类" variant="underlined" selectedKey={detailTab} onSelectionChange={handleDetailTabChange}>
                            <Tab key="account" title="账号与权限">
                                <div className="space-y-5 py-3">
                                    {renderAccountForm('edit')}
                                    <div className="rounded-lg bg-default-50 p-4">
                                        <p className="text-sm font-medium">分销商后台地址</p>
                                        <Snippet hideSymbol className="mt-2" codeString={loginUrl} onCopy={() => showToast('登录地址已复制', 'success')}>{loginUrl}</Snippet>
                                    </div>
                                    {canUpdate && (
                                        <div className="flex justify-end">
                                            <Button color="primary" isLoading={formSubmitting} onPress={handleUpdate}>保存账号与权限</Button>
                                        </div>
                                    )}
                                </div>
                            </Tab>
                            {can('site.read') && <Tab key="sites" title="站点与经营配置"><div className="py-3">{renderBusinessTab()}</div></Tab>}
                            <Tab key="discount" title="进货价">
                                <div className="py-3">{renderDiscountTab()}</div>
                            </Tab>
                            <Tab key="wallet" title="钱包流水">
                                <div className="py-3">{renderWalletTab()}</div>
                            </Tab>
                            <Tab key="subs" title="下级代理">
                                <div className="py-3">{renderSubsTab()}</div>
                            </Tab>
                        </Tabs>
                    </CardBody>
                </Card>
            </>
        );
    };

    return (
        <div className="space-y-6">
            <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                    <div className="flex items-center gap-2">
                        <Users className="h-6 w-6 text-primary" />
                        <h1 className="text-2xl font-semibold text-foreground">分销商管理</h1>
                    </div>
                    <p className="mt-1 text-sm text-default-500">
                        {detail
                            ? '集中管理该代理的账号权限、经营配置、进货价、钱包流水、名下站点与下级代理。'
                            : '管理账号权限、余额、进货价和卡密生成规则；域名、公告、品牌、功能与套餐售价在详情的「经营配置」里设置。'}
                    </p>
                </div>
                {!detail && canCreate && canManageSite && canManageSiteFinance && (
                    <Button color="primary" startContent={<Plus className="h-4 w-4" />} onPress={openCreateModal}>创建分销商</Button>
                )}
            </header>

            {detail ? renderDetail() : <Card shadow="sm"><CardBody className="gap-4">{renderList()}</CardBody></Card>}

            <Modal isOpen={createModal.isOpen} onOpenChange={createModal.onOpenChange} size="3xl" scrollBehavior="inside">
                <ModalContent>
                    {(onClose) => (
                        <>
                            <ModalHeader>创建分销商 · {step}/3　{['账号与经营方式', '商品与价格', '站点与确认'][step - 1]}</ModalHeader>
                            <ModalBody>
                                {step === 1 && renderAccountForm('create')}
                                {step === 2 && <>
                                    <Select selectionMode="multiple" label="允许销售的套餐" selectedKeys={selectedProducts}
                                        onSelectionChange={keys => setSelectedProducts(keys === 'all' ? packageOptions.map(p => String(p.id)) : Array.from(keys, String))}>
                                        {packageOptions.map(item => <SelectItem key={String(item.id)}>{item.package_name} · ¥{item.price}</SelectItem>)}
                                    </Select>
                                    {formData.salesMode !== 'cdk' && <SpreadFields rule={rule} onChange={patch => setRule(current => ({ ...current, ...patch }))} />}
                                    {formData.salesMode !== 'cdk' && <AdminQuoteList rule={rule} products={packageOptions.filter((item) => selectedProducts.includes(String(item.id)))} />}
                                </>}
                                {step === 3 && <>
                                    <Input label="站点域名（可稍后绑定）" value={domain} onValueChange={setDomain} placeholder="shop.example.com" />
                                    <p>{formData.displayName || formData.username} · 已选 {selectedProducts.length} 个套餐 · {formData.salesMode === 'cdk' ? '卡密销售' : `基础分成 ${percent(rule.commission_rate)} · 最低收益 ¥${rule.min_profit_amount} · 超额服务费率 ${percent(rule.premium_fee_rate)}`}</p>
                                    <p className="text-sm text-default-500">创建后站点为待开通，仅默认允许注册。请核实域名与价格后在站点管理正式营业。</p>
                                </>}
                            </ModalBody>
                            <ModalFooter>
                                <Button variant="light" onPress={() => step === 1 ? onClose() : setStep(step - 1)}>{step === 1 ? '取消' : '上一步'}</Button>
                                {step === 3 ? <Button color="primary" isLoading={formSubmitting} onPress={handleLifecycleCreate}>确认创建</Button> :
                                    <Button color="primary" isDisabled={step === 2 && (!selectedProducts.length || (formData.salesMode !== 'cdk' && (!validRule(rule) || Number(rule.commission_rate) <= 0)))} onPress={() => { if (step !== 1 || validateForm(true)) setStep(step + 1); }}>下一步</Button>}
                            </ModalFooter>
                        </>
                    )}
                </ModalContent>
            </Modal>

            <Modal isOpen={statusModal.isOpen} onOpenChange={statusModal.onOpenChange} placement="center">
                <ModalContent>
                    {(onClose) => (
                        <>
                            <ModalHeader>{statusTarget?.status === 1 ? '停用分销商账号' : '启用分销商账号'}</ModalHeader>
                            <ModalBody className="gap-3">
                                <Alert
                                    isVisible
                                    color={statusTarget?.status === 1 ? 'warning' : 'success'}
                                    title={statusTarget?.username || '未选择账号'}
                                    description={statusTarget?.status === 1
                                        ? '停用会立即终止所有设备会话，并让域名映射和该分销商卡密的后续兑换失效；历史卡密与流水仍会保留。'
                                        : '启用后会恢复域名映射和名下有效卡密的兑换；能否重新登录还取决于“登录分销商后台”权限。'}
                                />
                                <p className="text-sm text-default-600">确认执行此状态变更吗？</p>
                            </ModalBody>
                            <ModalFooter>
                                <Button variant="light" onPress={onClose}>取消</Button>
                                <Button color={statusTarget?.status === 1 ? 'warning' : 'success'} isLoading={statusSubmitting} isDisabled={statusSubmitting} onPress={handleToggleStatus}>
                                    确认{statusTarget?.status === 1 ? '停用' : '启用'}
                                </Button>
                            </ModalFooter>
                        </>
                    )}
                </ModalContent>
            </Modal>

            <Modal isOpen={closeModal.isOpen} onOpenChange={() => { if (!closing) closeModal.onOpenChange(); }} isDismissable={!closing} placement="center">
                <ModalContent>
                    {(onClose) => <><ModalHeader>永久关闭分销商</ModalHeader><ModalBody className="gap-3">
                        <Alert color="danger" title={closeTarget?.username || ''} description="关闭不可撤销，不会删除已使用的账号记录。" />
                        {closeRisks && <p className="text-sm">余额 ¥{closeRisks.balance}，待处理收益 ¥{closeRisks.settlement?.pending || 0}，可用收益 ¥{closeRisks.settlement?.available || 0}，未使用卡密 {closeRisks.unresolved_cdk_stock} 张。</p>}
                        {closeRisks && <p>将关闭 {closeRisks.sites} 个站点，释放 {closeRisks.exclusive_members} 位会员。尚有 {closeRisks.open_orders} 笔未支付订单、{closeRisks.active_children} 个下级代理。</p>}
                        {Boolean(closeRisks?.unresolved_cdk_stock) && <Switch isSelected={closeStockConfirmed} onValueChange={setCloseStockConfirmed}>确认转换未使用卡密为公共白牌</Switch>}
                        <Input label="输入账号确认" value={closeConfirm} onValueChange={setCloseConfirm} />
                    </ModalBody><ModalFooter><Button variant="light" isDisabled={closing} onPress={onClose}>取消</Button><Button color="danger" isLoading={closing} isDisabled={closing || closeConfirm !== closeTarget?.username || Boolean(closeRisks?.unresolved_cdk_stock && !closeStockConfirmed)} onPress={handleCloseDistributor}>永久关闭</Button></ModalFooter></>}
                </ModalContent>
            </Modal>
            <Modal isOpen={deleteModal.isOpen} onOpenChange={deleteModal.onOpenChange} placement="center">
                <ModalContent>
                    {(onClose) => (
                        <>
                            <ModalHeader className="text-danger">删除分销商账号记录</ModalHeader>
                            <ModalBody className="gap-3">
                                <Alert isVisible color="danger" title="优先考虑停用账号" description="删除只移除分销商账号记录，不会自动回收此前生成的卡密，也不会清理历史余额流水。删除后无法在分销商后台登录。" />
                                <p>确定删除 <strong>{deleteTarget?.username}</strong> 吗？</p>
                            </ModalBody>
                            <ModalFooter>
                                <Button variant="light" onPress={onClose}>取消</Button>
                                <Button color="danger" isLoading={formSubmitting} isDisabled={formSubmitting} onPress={handleDelete}>确认删除</Button>
                            </ModalFooter>
                        </>
                    )}
                </ModalContent>
            </Modal>

            <Modal isOpen={siteCreateModal.isOpen} onOpenChange={siteCreateModal.onOpenChange} placement="center">
                <ModalContent>
                    {(onClose) => (
                        <>
                            <ModalHeader>为该代理创建站点</ModalHeader>
                            <ModalBody className="gap-3">
                                <Alert isVisible color="default" title="站点承载全部经营属性" description="创建后默认白牌、纯 CDK 兑换、不计佣；域名、品牌、公告、功能、套餐售价与分账规则都可以在「经营配置」里继续调整。" />
                                <Input
                                    label="站点名称"
                                    isRequired
                                    value={siteName}
                                    onValueChange={setSiteName}
                                    maxLength={120}
                                />
                                <Textarea
                                    label="访问域名"
                                    isRequired
                                    minRows={3}
                                    value={siteDomain}
                                    onValueChange={setSiteDomain}
                                    description="每行一个已配置好的域名；本功能不修改 DNS 或网关。"
                                />
                            </ModalBody>
                            <ModalFooter>
                                <Button variant="light" isDisabled={siteCreating} onPress={onClose}>取消</Button>
                                <Button color="primary" isLoading={siteCreating} onPress={handleCreateSite}>创建站点</Button>
                            </ModalFooter>
                        </>
                    )}
                </ModalContent>
            </Modal>

            <Modal isOpen={siteDeleteModal.isOpen} onOpenChange={siteDeleteModal.onOpenChange} placement="center">
                <ModalContent>
                    {(onClose) => (
                        <>
                            <ModalHeader className="text-danger">删除站点配置</ModalHeader>
                            <ModalBody className="gap-3">
                                <Alert
                                    isVisible
                                    color="danger"
                                    title="删除后该代理的经营配置将全部移除"
                                    description="有订单或佣金流水的站点只能停用不能删除；如果只是想暂停销售，请改为把站点状态设为「暂停新销售」。"
                                />
                                <p>确定删除站点 <strong>{businessSite?.name}</strong>（ID {businessSite?.id}）吗？</p>
                            </ModalBody>
                            <ModalFooter>
                                <Button variant="light" isDisabled={siteDeleting} onPress={onClose}>取消</Button>
                                <Button color="danger" isLoading={siteDeleting} onPress={handleDeleteSite}>确认删除</Button>
                            </ModalFooter>
                        </>
                    )}
                </ModalContent>
            </Modal>
        </div>
    );
};

export default DistributorsManagePage;
