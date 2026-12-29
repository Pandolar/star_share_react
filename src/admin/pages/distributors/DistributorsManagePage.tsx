import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import dayjs from 'dayjs';
import {
  ArrowLeft,
  CheckCircle2,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import adminApiService from '../../../services/adminApi';
import siteApi, { siteData } from '../../../services/siteApi';
import distributorLifecycleApi, { type LifecycleRisk } from '../../../services/distributorLifecycleApi';
import type {
  CommissionTransferAvailability,
  DistributorSite,
  SitePackage,
  SitePackagePatch,
} from '../../../types/site';
import { useAdminAuth } from '../../../contexts/AdminAuthContext';
import {
  DataTable,
  FilterBar,
  PageHeader,
  RowActions,
  type AdminColumnMeta,
} from '../../components';
import {
  adminToast,
  Badge,
  Button,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../ui';
import { useDebouncedValue, type SpreadRule } from '../sites/adminSiteHelpers';
import { DistributorDetailView } from './DistributorDetailView';
import {
  CloseDistributorDialog,
  CreateDistributorDialog,
  CreateDistributorSiteDialog,
  DeleteDistributorDialog,
  DeleteDistributorSiteDialog,
  ToggleStatusDialog,
} from './DistributorDialogs';
import {
  DEFAULT_FORM,
  discountSummary,
  formatDate,
  formatDateTime,
  formatMoney,
  formFromDistributor,
  type BalanceLog,
  type DetailTabKey,
  type DiscountConfig,
  type Distributor,
  type DistributorFormState,
  type PackageOption,
} from './types';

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
  const [currentPage, setCurrentPage] = useState(
    Math.max(1, Number(initialParams.get('page')) || 1),
  );
  const [pageSize, setPageSize] = useState(
    Math.max(1, Number(initialParams.get('page_size')) || 10),
  );
  const [total, setTotal] = useState(0);

  // 详情
  const [detail, setDetail] = useState<Distributor | null>(null);
  const [detailTab, setDetailTab] = useState<DetailTabKey>('account');
  const sequence = useRef({ list: 0, sites: 0, balance: 0, transfer: 0, discounts: 0, subs: 0 });
  const scrollPosition = useRef(0);
  const [pricing, setPricing] = useState(false);
  const [catalogReady, setCatalogReady] = useState(false);
  const [formData, setFormData] = useState<DistributorFormState>(DEFAULT_FORM);
  const [formSubmitting, setFormSubmitting] = useState(false);

  // 弹窗
  const [createOpen, setCreateOpen] = useState(false);
  const [step, setStep] = useState(1);
  const [domain, setDomain] = useState('');
  const [selectedProducts, setSelectedProducts] = useState<string[]>([]);
  const [rule, setRule] = useState<SpreadRule>({
    commission_rate: '0.35',
    min_profit_amount: '1.00',
    premium_fee_rate: '0.15',
  });

  const [closeTarget, setCloseTarget] = useState<Distributor | null>(null);
  const [closeConfirm, setCloseConfirm] = useState('');
  const [closeStockConfirmed, setCloseStockConfirmed] = useState(false);
  const [closeRisks, setCloseRisks] = useState<LifecycleRisk | null>(null);
  const [closing, setClosing] = useState(false);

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

  // 经营配置（该代理名下站点）
  const [businessSite, setBusinessSite] = useState<DistributorSite | null>(null);
  const [businessLoading, setBusinessLoading] = useState(false);
  const [businessBusy, setBusinessBusy] = useState(false);
  const [businessPackages, setBusinessPackages] = useState<SitePackage[]>([]);
  const [siteCreateOpen, setSiteCreateOpen] = useState(false);
  const [siteDeleteOpen, setSiteDeleteOpen] = useState(false);
  const [siteName, setSiteName] = useState('');
  const [siteDomain, setSiteDomain] = useState('');
  const [siteCreating, setSiteCreating] = useState(false);
  const [siteDeleting, setSiteDeleting] = useState(false);
  const [detailSites, setDetailSites] = useState<DistributorSite[]>([]);
  const [sitesTotal, setSitesTotal] = useState(0);

  // 下级代理
  const [subAccounts, setSubAccounts] = useState<Distributor[] | null>(null);
  const [subsLoading, setSubsLoading] = useState(false);
  const [subsTruncated, setSubsTruncated] = useState(false);

  const loginUrl = `${window.location.origin}/distributor/login`;

  const updateUrl = useCallback((patch: Record<string, string | null>, push = false) => {
    const params = new URLSearchParams(window.location.search);
    Object.entries(patch).forEach(([key, value]) =>
      value ? params.set(key, value) : params.delete(key),
    );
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
    void fetchDistributors();
  }, [fetchDistributors]);

  useEffect(() => {
    updateUrl({
      query: query || null,
      status: statusFilter || null,
      page: String(currentPage),
      page_size: String(pageSize),
    });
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
    setFormData({
      ...DEFAULT_FORM,
      expiresAt: dayjs().add(365, 'day').format('YYYY-MM-DD'),
    });
  };

  const validateForm = (isCreate: boolean): boolean => {
    if (!formData.username.trim()) {
      adminToast.warning('请输入分销商账号');
      return false;
    }
    if (isCreate && formData.password.length < 8) {
      adminToast.warning('初始密码至少 8 位');
      return false;
    }
    if (!isCreate && formData.resetPassword && formData.password.length < 8) {
      adminToast.warning('新密码至少 8 位');
      return false;
    }
    if (!Number.isInteger(formData.level) || formData.level < 1) {
      adminToast.warning('分销商等级必须是大于等于 1 的整数');
      return false;
    }
    if (!Number.isInteger(formData.defaultCdkExpireDays) || formData.defaultCdkExpireDays < 0) {
      adminToast.warning('默认卡密有效期必须是大于等于 0 的整数');
      return false;
    }
    if (formData.expiresAt && !dayjs(formData.expiresAt).isValid()) {
      adminToast.warning('请选择有效的分销商有效期');
      return false;
    }
    return true;
  };

  const openCreateModal = () => {
    resetForm();
    setStep(1);
    setDomain('');
    setSelectedProducts([]);
    setRule({ commission_rate: '0.35', min_profit_amount: '1.00', premium_fee_rate: '0.15' });
    void adminApiService
      .getPackages({ current_page: 1, page_size: 1000, status: 1 })
      .then((response) => {
        if (response.code !== 20000) throw new Error(response.msg);
        setPackageOptions(
          (response.data || []).filter((item: PackageOption) => Number(item.price) > 0),
        );
      })
      .catch(() => adminToast.error('商品加载失败，请稍后重试'));
    setCreateOpen(true);
  };

  const openCloseModal = async (target: Distributor) => {
    setCloseConfirm('');
    setCloseStockConfirmed(false);
    try {
      const data = await distributorLifecycleApi.detail(target.id);
      setCloseRisks(data.risks);
      setCloseTarget(target);
    } catch (error: unknown) {
      adminToast.error(error instanceof Error ? error.message : '无法读取关闭风险');
    }
  };

  const handleLifecycleCreate = async () => {
    if (!validateForm(true)) return;
    setFormSubmitting(true);
    try {
      await distributorLifecycleApi.create({
        username: formData.username.trim(),
        password: formData.password,
        display_name: formData.displayName.trim() || formData.username.trim(),
        sales_mode: formData.salesMode,
        level: formData.level,
        default_cdk_expire_days: formData.defaultCdkExpireDays,
        expires_at: formData.expiresAt || null,
        package_ids: selectedProducts.map(Number),
        ...(formData.salesMode !== 'cdk' ? rule : {}),
        domain: domain.trim(),
        remarks: formData.remarks.trim(),
        can_login: formData.can_login,
        can_generate_cdk: formData.can_generate_cdk,
        can_withdraw: formData.can_withdraw,
        can_create_sub_distributor: formData.can_create_sub_distributor,
      });
      setCreateOpen(false);
      resetForm();
      adminToast.success('分销商及注册站草稿已创建');
      await fetchDistributors();
    } catch (error: unknown) {
      adminToast.error(error instanceof Error ? error.message : '创建失败');
    } finally {
      setFormSubmitting(false);
    }
  };

  const handleCloseDistributor = async () => {
    if (closing || !closeTarget || closeConfirm !== closeTarget.username) return;
    setClosing(true);
    try {
      await distributorLifecycleApi.action(closeTarget.id, 'close', {
        confirm: closeConfirm,
        convert_cdk_to_public_white: closeStockConfirmed,
      });
      setCloseTarget(null);
      setDetail(null);
      adminToast.success('分销商已永久关闭');
      await fetchDistributors();
    } catch (error: unknown) {
      adminToast.error(error instanceof Error ? error.message : '关闭失败');
    } finally {
      setClosing(false);
    }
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
      else adminToast.error(response.msg || '余额流水加载失败');
    } catch (error: unknown) {
      if (seq !== sequence.current.balance) return;
      const failure = error as { response?: { data?: { msg?: string } }; message?: string };
      adminToast.error(failure.response?.data?.msg || failure.message || '余额流水加载失败');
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
    Object.entries(config?.packages || {}).forEach(([packageId, rate]) => {
      rates[packageId] = Number(rate);
    });
    return {
      overall: config?.overall != null ? Number(config.overall) : undefined,
      rates,
    };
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
        setPackageOptions(
          packageResponse.data
            .filter((item: PackageOption) => Number(item.status) === 1)
            .map((item: PackageOption) => ({
              id: item.id,
              package_name: item.package_name,
              price: item.price,
              status: item.status,
            })),
        );
      } else {
        setPackageOptions([]);
      }
      if (discountResponse.code !== 20000) {
        adminToast.error(discountResponse.msg || '折扣配置加载失败');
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
    } catch (error: unknown) {
      if (seq !== sequence.current.discounts) return;
      const failure = error as { response?: { data?: { msg?: string } }; message?: string };
      adminToast.error(failure.response?.data?.msg || failure.message || '折扣配置加载失败');
    } finally {
      if (seq === sequence.current.discounts) setDiscountLoading(false);
    }
  }, []);

  const loadBusinessSite = async (distributor: Distributor) => {
    const seq = ++sequence.current.sites;
    setBusinessLoading(true);
    try {
      const response = await siteApi.listSites({
        distributor_id: distributor.id,
        current_page: 1,
        page_size: 1000,
      });
      if (seq !== sequence.current.sites) return;
      if (response.code !== 20000) {
        setBusinessSite(null);
        setBusinessPackages([]);
        adminToast.error(response.msg || '经营配置加载失败');
        return;
      }
      const sites = Array.isArray(response.data) ? response.data : [];
      const requestedSite = Number(new URLSearchParams(window.location.search).get('site'));
      const site =
        sites.find((item) => item.id === requestedSite) || (sites.length === 1 ? sites[0] : null);
      setDetailSites(sites);
      setSitesTotal(Number(response.total || 0));
      setBusinessSite(site);
      setBusinessPackages([]);
      setCatalogReady(false);
    } catch (error: unknown) {
      if (seq !== sequence.current.sites) return;
      setBusinessSite(null);
      setBusinessPackages([]);
      const failure = error as { response?: { data?: { msg?: string } }; message?: string };
      adminToast.error(failure.response?.data?.msg || failure.message || '经营配置加载失败');
    } finally {
      if (seq === sequence.current.sites) setBusinessLoading(false);
    }
  };

  useEffect(() => {
    if (!businessSite || detailTab !== 'sites' || !pricing || catalogReady) return;
    let active = true;
    void siteApi
      .getSitePackages(businessSite.id)
      .then(siteData)
      .then((data) => {
        if (!active) return;
        if (data.site_revision !== businessSite.revision) {
          throw new Error('站点刚刚被修改，请重新打开站点');
        }
        setBusinessPackages(data.items);
        setCatalogReady(true);
      })
      .catch((e) => {
        if (active) adminToast.error(e instanceof Error ? e.message : '套餐配置加载失败');
      });
    return () => {
      active = false;
    };
  }, [businessSite, detailTab, pricing, catalogReady]);

  const saveBusinessSite = async (
    changes: Partial<DistributorSite>,
    impactToken?: string,
  ): Promise<boolean> => {
    if (!businessSite) return false;
    setBusinessBusy(true);
    try {
      const next = siteData(
        await siteApi.updateSite(
          { id: businessSite.id, revision: businessSite.revision, ...changes },
          impactToken,
        ),
      );
      setBusinessSite(next);
      setBusinessPackages([]);
      setCatalogReady(false);
      setDetailSites((rows) => rows.map((row) => (row.id === next.id ? next : row)));
      adminToast.success('站点配置已发布');
      return true;
    } catch (error: unknown) {
      const failure = error as { response?: { data?: { msg?: string } }; message?: string };
      adminToast.error(failure.response?.data?.msg || failure.message || '发布失败');
      return false;
    } finally {
      setBusinessBusy(false);
    }
  };

  const saveBusinessPackages = async (
    items: SitePackagePatch[],
    impactToken?: string,
  ): Promise<boolean> => {
    if (!businessSite) return false;
    setBusinessBusy(true);
    try {
      const next = siteData(
        await siteApi.updateSitePackages(businessSite.id, businessSite.revision, items, impactToken),
      );
      setBusinessPackages(next.items);
      setBusinessSite((current) =>
        current ? { ...current, revision: next.site_revision } : current,
      );
      setDetailSites((rows) =>
        rows.map((row) =>
          row.id === businessSite.id ? { ...row, revision: next.site_revision } : row,
        ),
      );
      adminToast.success('套餐变更已发布');
      return true;
    } catch (error: unknown) {
      const failure = error as { response?: { data?: { msg?: string } }; message?: string };
      adminToast.error(failure.response?.data?.msg || failure.message || '套餐保存失败');
      return false;
    } finally {
      setBusinessBusy(false);
    }
  };

  const openSiteCreateModal = () => {
    if (!detail) return;
    setSiteName(`${detail.username}的站点`);
    setSiteDomain('');
    setSiteCreateOpen(true);
  };

  const handleCreateSite = async () => {
    if (!detail) return;
    if (!siteName.trim()) {
      adminToast.warning('请输入站点名称');
      return;
    }
    const domains = siteDomain
      .split(/[\n,，]+/)
      .map((value) => value.trim())
      .filter(Boolean);
    if (domains.length === 0) {
      adminToast.warning('请至少填写一个域名');
      return;
    }
    setSiteCreating(true);
    try {
      siteData(
        await siteApi.createSite({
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
        }),
      );
      setSiteCreateOpen(false);
      adminToast.success('站点已创建，请继续配置品牌、功能与套餐');
      await Promise.all([loadBusinessSite(detail), fetchDistributors()]);
    } catch (error: unknown) {
      const failure = error as { response?: { data?: { msg?: string } }; message?: string };
      adminToast.error(failure.response?.data?.msg || failure.message || '站点创建失败');
    } finally {
      setSiteCreating(false);
    }
  };

  const handleDeleteSite = async () => {
    if (!detail || !businessSite) return;
    setSiteDeleting(true);
    try {
      siteData(await siteApi.deleteSite(businessSite.id));
      setSiteDeleteOpen(false);
      adminToast.success('站点配置已删除');
      await Promise.all([loadBusinessSite(detail), fetchDistributors()]);
    } catch (error: unknown) {
      const failure = error as { response?: { data?: { msg?: string } }; message?: string };
      adminToast.error(failure.response?.data?.msg || failure.message || '删除站点失败');
    } finally {
      setSiteDeleting(false);
    }
  };

  const openDetail = useCallback(
    (distributor: Distributor, fromUrl = false, shortcut?: DetailTabKey) => {
      if (!fromUrl) scrollPosition.current = window.scrollY;
      for (const key of Object.keys(sequence.current) as (keyof typeof sequence.current)[]) {
        if (key !== 'list') sequence.current[key]++;
      }
      setDetail(distributor);
      const params = new URLSearchParams(window.location.search);
      const requestedTab = fromUrl ? params.get('detail_tab') : shortcut;
      const tab = requestedTab === 'business' ? 'sites' : requestedTab;
      setDetailTab(
        tab && ['account', 'discount', 'wallet', 'sites', 'subs'].includes(tab)
          ? (tab as DetailTabKey)
          : 'account',
      );
      setPricing(fromUrl ? params.get('section') === 'pricing' : shortcut === 'sites');
      setCatalogReady(false);
      if (!fromUrl) {
        updateUrl(
          {
            distributor_id: String(distributor.id),
            detail_tab: shortcut || null,
            site: null,
            section: shortcut === 'sites' ? 'pricing' : null,
          },
          true,
        );
      }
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
    },
    [updateUrl],
  );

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
      const target = distributors.find((row) => row.id === id);
      if (target) openDetail(target, true);
      else {
        setDetail(null);
        requestAnimationFrame(() => window.scrollTo(0, scrollPosition.current));
      }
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
        can_withdraw: formData.can_withdraw,
        can_create_sub_distributor: formData.can_create_sub_distributor,
      });
      if (response.code === 20000) {
        setDetail((current) =>
          current
            ? {
                ...current,
                status: formData.status,
                remarks: formData.remarks.trim(),
                level: formData.level,
                default_cdk_expire_days: formData.defaultCdkExpireDays,
                expires_at: formData.expiresAt || null,
                can_login: formData.can_login,
                can_generate_cdk: formData.can_generate_cdk,
                can_withdraw: formData.can_withdraw,
                can_create_sub_distributor: formData.can_create_sub_distributor,
              }
            : current,
        );
        setFormData((current) => ({ ...current, password: '', resetPassword: false }));
        setCurrentLevel(formData.level);
        adminToast.success('账号与权限配置已更新');
        await fetchDistributors();
      } else {
        adminToast.error(response.msg || '更新失败');
      }
    } catch (error: unknown) {
      const failure = error as { response?: { data?: { msg?: string } }; message?: string };
      adminToast.error(failure.response?.data?.msg || failure.message || '更新失败');
    } finally {
      setFormSubmitting(false);
    }
  };

  const handleToggleStatus = async () => {
    if (!statusTarget || statusSubmitting) return;
    setStatusSubmitting(true);
    try {
      const nextStatus = statusTarget.status === 1 ? 0 : 1;
      const response = await adminApiService.updateDistributor({
        id: statusTarget.id,
        status: nextStatus,
      });
      if (response.code === 20000) {
        setStatusTarget(null);
        setDetail((current) =>
          current && current.id === statusTarget.id ? { ...current, status: nextStatus } : current,
        );
        adminToast.success(nextStatus === 1 ? '账号已启用' : '账号已停用');
        await fetchDistributors();
      } else {
        adminToast.error(response.msg || '状态更新失败');
      }
    } catch (error: unknown) {
      const failure = error as { response?: { data?: { msg?: string } }; message?: string };
      adminToast.error(failure.response?.data?.msg || failure.message || '状态更新失败');
    } finally {
      setStatusSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget || formSubmitting) return;
    setFormSubmitting(true);
    try {
      const response = await adminApiService.deleteDistributor(deleteTarget.id);
      if (response.code === 20000) {
        adminToast.success('分销商账号记录已删除');
        if (detail?.id === deleteTarget.id) setDetail(null);
        setDeleteTarget(null);
        await fetchDistributors();
      } else {
        adminToast.error(response.msg || '删除失败');
      }
    } catch (error: unknown) {
      const failure = error as { response?: { data?: { msg?: string } }; message?: string };
      adminToast.error(failure.response?.data?.msg || failure.message || '删除失败');
    } finally {
      setFormSubmitting(false);
    }
  };

  const handleBalanceChange = async () => {
    if (!detail || !balanceAmount || balanceAmount <= 0) {
      adminToast.warning('请输入大于 0 的金额');
      return;
    }
    if (balanceAction === 'deduct' && balanceAmount > Number(detail.balance || 0)) {
      adminToast.warning('扣减金额不能超过当前余额');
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
        const nextBalance = Number(
          response.data?.balance ?? Number(detail.balance || 0) + signedAmount,
        );
        const updated = { ...detail, balance: nextBalance };
        setDetail(updated);
        setBalanceAmount(undefined);
        setBalanceRemarks('');
        setBalanceRequestKey('');
        adminToast.success(
          response.data?.replayed
            ? '该请求此前已入账，余额未重复变动'
            : balanceAction === 'recharge'
              ? '余额已充值'
              : '余额已扣减',
        );
        await Promise.all([loadBalanceLogs(updated), loadTransferInfo(updated), fetchDistributors()]);
      } else {
        adminToast.error(response.msg || '余额操作失败');
        setBalanceRequestKey('');
      }
    } catch (error: unknown) {
      const failure = error as { response?: { data?: { msg?: string } }; message?: string } | undefined;
      if (failure?.response) setBalanceRequestKey('');
      adminToast.error(failure?.response?.data?.msg || failure?.message || '余额操作失败');
    } finally {
      setBalanceSubmitting(false);
    }
  };

  const handleCommissionTransfer = async () => {
    if (!detail || !transferAmount || transferAmount <= 0) {
      adminToast.warning('请输入大于 0 的划转金额');
      return;
    }
    if (!transferInfo) {
      adminToast.warning('可划转金额未加载，请稍后重试');
      return;
    }
    if (transferAmount > Number(transferInfo.available || 0)) {
      adminToast.warning(`划转金额不能超过可划转净佣金 ${formatMoney(transferInfo.available)}`);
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
        const nextBalance = Number(
          response.data?.balance ?? Number(detail.balance || 0) + transferAmount,
        );
        const updated = { ...detail, balance: nextBalance };
        setDetail(updated);
        setTransferAmount(undefined);
        setTransferRemarks('');
        setTransferRequestKey('');
        adminToast.success(
          response.data?.replayed
            ? '该请求此前已划转，未重复入账'
            : `已划转 ${formatMoney(transferAmount)} 到进货余额`,
        );
        await Promise.all([loadBalanceLogs(updated), loadTransferInfo(updated), fetchDistributors()]);
      } else {
        adminToast.error(response.msg || '划转失败');
        setTransferRequestKey('');
      }
    } catch (error: unknown) {
      const failure = error as { response?: { data?: { msg?: string } }; message?: string } | undefined;
      if (failure?.response) setTransferRequestKey('');
      adminToast.error(failure?.response?.data?.msg || failure?.message || '划转失败');
    } finally {
      setTransferSubmitting(false);
    }
  };

  const buildDiscountConfig = (
    overall: number | undefined,
    packageRates: Record<string, number | undefined>,
  ) => {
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
      adminToast.warning('折扣率必须在 (0, 1] 范围内，0.8 表示 8 折');
      return;
    }
    setDiscountSaving(true);
    try {
      const response = await adminApiService.saveDistributorDiscount({
        distributor_id: detail.id,
        discount_config: config,
      });
      if (response.code === 20000) {
        setDetail((current) => (current ? { ...current, discount_config: config } : current));
        adminToast.success('分销商进货价已保存');
        await loadDiscounts(detail);
        await fetchDistributors();
      } else {
        adminToast.error(response.msg || '保存失败');
      }
    } catch (error: unknown) {
      const failure = error as { response?: { data?: { msg?: string } }; message?: string };
      adminToast.error(failure.response?.data?.msg || failure.message || '保存失败');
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
        adminToast.error(response.msg || '下级代理加载失败');
      }
    } catch (error: unknown) {
      if (seq !== sequence.current.subs) return;
      setSubAccounts([]);
      const failure = error as { response?: { data?: { msg?: string } }; message?: string };
      adminToast.error(failure.response?.data?.msg || failure.message || '下级代理加载失败');
    } finally {
      if (seq === sequence.current.subs) setSubsLoading(false);
    }
  };

  const handleDetailTabChange = (next: DetailTabKey) => {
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

  const levelRule = levelMap[String(currentLevel)] || {};

  const listColumns = useMemo<ColumnDef<Distributor, unknown>[]>(
    () => [
      {
        id: 'account',
        header: '账号',
        size: 190,
        enableHiding: false,
        cell: ({ row }) => (
          <div>
            <p className="font-medium text-[var(--a-fg)]">
              {row.original.display_name || row.original.username}
            </p>
            <p className="mt-0.5 text-xs text-[var(--a-fg-muted)]">
              {row.original.username} · #{row.original.id}
            </p>
          </div>
        ),
      },
      {
        id: 'status',
        header: '状态',
        size: 115,
        meta: { label: '状态' } as AdminColumnMeta,
        cell: ({ row }) => {
          const d = row.original;
          const tone =
            d.business_status === 'closed'
              ? 'danger'
              : d.business_status === 'paused'
                ? 'warning'
                : d.status === 1
                  ? 'success'
                  : 'danger';
          const text =
            d.business_status === 'closed'
              ? '已关停'
              : d.business_status === 'paused'
                ? '暂停经营'
                : d.status === 1
                  ? '营业中'
                  : '账号停用';
          return (
            <Badge tone={tone}>
              {d.status === 1 ? (
                <CheckCircle2 className="h-3 w-3" />
              ) : (
                <XCircle className="h-3 w-3" />
              )}
              {text}
            </Badge>
          );
        },
      },
      {
        id: 'level',
        header: '等级',
        size: 76,
        meta: { label: '等级' } as AdminColumnMeta,
        cell: ({ row }) => <Badge tone="primary">L{row.original.level || 1}</Badge>,
      },
      {
        id: 'balance',
        header: '余额',
        size: 115,
        meta: { align: 'right', label: '余额' } as AdminColumnMeta,
        cell: ({ row }) => (
          <span className="font-medium tabular-nums text-[var(--a-fg)]">
            {formatMoney(row.original.balance)}
          </span>
        ),
      },
      {
        id: 'discount',
        header: '进货价摘要',
        size: 220,
        meta: { label: '进货价摘要' } as AdminColumnMeta,
        cell: ({ row }) => (
          <div className="space-y-1">
            <p className="text-xs text-[var(--a-fg)]">{discountSummary(row.original)}</p>
            <Badge tone={row.original.discount_active === false ? 'danger' : 'success'}>
              {row.original.discount_active === false
                ? '折扣已到期'
                : `折扣至 ${formatDate(row.original.expires_at)}`}
            </Badge>
          </div>
        ),
      },
      {
        id: 'business',
        header: '经营摘要',
        size: 250,
        meta: { label: '经营摘要' } as AdminColumnMeta,
        cell: ({ row }) => {
          const summary = row.original.business_summary;
          return (
            <div className="space-y-0.5 text-xs">
              {can('site.read') && (
                <>
                  <p className="text-[var(--a-fg)]">
                    {summary?.site_count ?? 0} 站点 · 营业 {summary?.active_site_count ?? 0}
                  </p>
                  <p
                    className="max-w-48 truncate text-[var(--a-fg-muted)]"
                    title={summary?.primary_domain || ''}
                  >
                    {summary?.primary_domain || '暂无主域'}
                  </p>
                  <p className="text-[var(--a-fg-muted)]">
                    {(summary?.sales_modes || [])
                      .map((mode) =>
                        mode === 'online' ? '在线' : mode === 'hybrid' ? '在线＋卡密' : '卡密',
                      )
                      .join(' / ') || '无销售模式'}{' '}
                    · {summary?.product_count ?? 0} 商品
                  </p>
                </>
              )}
              {can('distributor.read') && (
                <p className="text-[var(--a-fg-muted)]">{summary?.customer_count ?? 0} 位专属客户</p>
              )}
              {can('commission.read') && (
                <p className="text-[var(--a-fg-muted)]">
                  本月现金销售 {formatMoney(summary?.monthly_sales)} · 收益{' '}
                  {formatMoney(summary?.monthly_earnings)}
                </p>
              )}
            </div>
          );
        },
      },
      {
        id: 'created_at',
        header: '创建时间',
        size: 145,
        meta: { label: '创建时间' } as AdminColumnMeta,
        cell: ({ row }) => (
          <span className="whitespace-nowrap text-xs tabular-nums text-[var(--a-fg-muted)]">
            {formatDateTime(row.original.created_at)}
          </span>
        ),
      },
      {
        id: 'actions',
        header: '操作',
        size: 112,
        enableHiding: false,
        meta: { align: 'right', stickyRight: true, label: '操作' } as AdminColumnMeta,
        cell: ({ row }) => {
          const d = row.original;
          const canPricing =
            can('site.read') && d.business_summary?.sales_modes.some((m) => m !== 'cdk');
          const canWallet = Boolean(d.can_generate_cdk && canAdjustBalance);
          return (
            <RowActions
              menuAriaLabel={`分销商 ${d.username} 更多操作`}
              primary={{
                label: '管理',
                onClick: () => openDetail(d),
              }}
              items={[
                {
                  key: 'pricing',
                  label: '调整售价',
                  hidden: !canPricing,
                  onSelect: () => openDetail(d, false, 'sites'),
                },
                {
                  key: 'wallet',
                  label: '余额充值',
                  hidden: !canWallet,
                  onSelect: () => openDetail(d, false, 'wallet'),
                },
                {
                  key: 'status',
                  label: d.status === 1 ? '停用分销商' : '启用分销商',
                  danger: d.status === 1,
                  disabled: !canUpdate || d.business_status === 'closed',
                  dividerBefore: true,
                  onSelect: () => setStatusTarget(d),
                },
              ]}
            />
          );
        },
      },
    ],
    [can, canAdjustBalance, canUpdate, openDetail],
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        title="分销商管理"
        count={detail ? undefined : total}
        description={
          detail
            ? '集中管理该代理的账号权限、经营配置、进货价、钱包流水、名下站点与下级代理。'
            : '管理账号权限、余额、进货价和卡密生成规则；域名、公告、品牌、功能与套餐售价在详情的「经营配置」里设置。'
        }
        actions={
          detail ? (
            <>
              <Button variant="ghost" size="sm" onClick={backToList}>
                <ArrowLeft className="h-3.5 w-3.5" />
                返回列表
              </Button>
              <Button asChild variant="outline" size="sm">
                <Link to={`/star-admin/distributor-customers?distributor_id=${detail.id}`}>
                  注册客户
                </Link>
              </Button>
              {can('commission.read') && (
                <Button asChild variant="outline" size="sm">
                  <Link to={`/star-admin/distributor-orders?distributor_id=${detail.id}`}>
                    销售订单
                  </Link>
                </Button>
              )}
              {can('distributor.withdrawal.manage') && (
                <Button asChild variant="outline" size="sm">
                  <Link to={`/star-admin/withdrawals?distributor_id=${detail.id}`}>提现记录</Link>
                </Button>
              )}
              {canUpdate && detail.business_status !== 'closed' && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={async () => {
                    const paused = detail.business_status === 'paused';
                    try {
                      await distributorLifecycleApi.action(detail.id, paused ? 'resume' : 'pause');
                      setDetail({ ...detail, business_status: paused ? 'active' : 'paused' });
                      await fetchDistributors();
                    } catch (error) {
                      adminToast.error(error instanceof Error ? error.message : '操作失败');
                    }
                  }}
                >
                  {detail.business_status === 'paused' ? '恢复经营' : '暂停经营'}
                </Button>
              )}
              {canUpdate && detail.business_status !== 'closed' && (
                <Button
                  variant={detail.status === 1 ? 'warningSoft' : 'secondary'}
                  size="sm"
                  onClick={() => setStatusTarget(detail)}
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  {detail.status === 1 ? '停用账号' : '启用账号'}
                </Button>
              )}
              {canDelete && (
                <Button variant="dangerSoft" size="sm" onClick={() => setDeleteTarget(detail)}>
                  <Trash2 className="h-3.5 w-3.5" />
                  删除账号
                </Button>
              )}
              {canUpdate && can('distributor.close') && detail.business_status !== 'closed' && (
                <Button variant="danger" size="sm" onClick={() => void openCloseModal(detail)}>
                  永久关停
                </Button>
              )}
            </>
          ) : (
            canCreate &&
            canManageSite &&
            canManageSiteFinance && (
              <Button variant="primary" size="sm" onClick={openCreateModal}>
                <Plus className="h-3.5 w-3.5" />
                创建分销商
              </Button>
            )
          )
        }
      />

      {detail ? (
        <DistributorDetailView
          detail={detail}
          detailTab={detailTab}
          onDetailTabChange={handleDetailTabChange}
          loginUrl={loginUrl}
          canUpdate={canUpdate}
          canAdjustBalance={canAdjustBalance}
          canTransfer={canTransfer}
          canUpdateDiscount={canUpdateDiscount}
          canReadSite={can('site.read')}
          canManageSite={canManageSite}
          canManageSiteFinance={canManageSiteFinance}
          formData={formData}
          setFormData={setFormData}
          formSubmitting={formSubmitting}
          onSaveAccount={() => void handleUpdate()}
          packageOptions={packageOptions}
          discountLoading={discountLoading}
          discountSaving={discountSaving}
          currentLevel={currentLevel}
          levelRule={levelRule}
          distOverall={distOverall}
          setDistOverall={setDistOverall}
          distPackageRates={distPackageRates}
          setDistPackageRates={setDistPackageRates}
          onSaveDiscount={() => void saveDistributorDiscount()}
          balanceAction={balanceAction}
          setBalanceAction={setBalanceAction}
          balanceAmount={balanceAmount}
          setBalanceAmount={setBalanceAmount}
          balanceRemarks={balanceRemarks}
          setBalanceRemarks={setBalanceRemarks}
          balanceSubmitting={balanceSubmitting}
          projectedBalance={projectedBalance}
          onBalanceSubmit={() => void handleBalanceChange()}
          balanceLogs={balanceLogs}
          balanceLoading={balanceLoading}
          onRefreshBalanceLogs={() => void loadBalanceLogs(detail)}
          transferInfo={transferInfo}
          transferLoading={transferLoading}
          transferAmount={transferAmount}
          setTransferAmount={setTransferAmount}
          transferRemarks={transferRemarks}
          setTransferRemarks={setTransferRemarks}
          transferSubmitting={transferSubmitting}
          onRefreshTransfer={() => void loadTransferInfo(detail)}
          onTransferSubmit={() => void handleCommissionTransfer()}
          businessSite={businessSite}
          detailSites={detailSites}
          sitesTotal={sitesTotal}
          businessLoading={businessLoading}
          businessBusy={businessBusy}
          businessPackages={businessPackages}
          catalogReady={catalogReady}
          pricingTab={pricing}
          onSelectSite={(siteId) => {
            const selected = detailSites.find((site) => site.id === siteId) || null;
            updateUrl({ site: selected ? String(selected.id) : null });
            setBusinessSite(selected);
            setBusinessPackages([]);
            setCatalogReady(false);
          }}
          onChangeBusinessSubTab={(isPricing) => {
            setPricing(isPricing);
            updateUrl({ section: isPricing ? 'pricing' : 'site' });
          }}
          onSaveBusinessSite={saveBusinessSite}
          onSaveBusinessPackages={saveBusinessPackages}
          onOpenSiteCreate={openSiteCreateModal}
          onOpenSiteDelete={() => setSiteDeleteOpen(true)}
          subAccounts={subAccounts}
          subsLoading={subsLoading}
          subsTruncated={subsTruncated}
        />
      ) : (
        <>
          <FilterBar>
            <div className="min-w-[220px] flex-1 max-w-md">
              <Input
                aria-label="搜索分销商"
                placeholder="搜索账号 / 店名 / 域名 / 备注"
                startIcon={<Search className="h-3.5 w-3.5" />}
                endIcon={
                  searchInput ? (
                    <button
                      type="button"
                      aria-label="清空搜索"
                      onClick={resetFilters}
                      className="rounded p-0.5 text-[var(--a-fg-subtle)] hover:text-[var(--a-fg)]"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  ) : undefined
                }
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.nativeEvent.isComposing) applySearch();
                }}
              />
            </div>

            <div className="w-40">
              <Select
                value={statusFilter || 'all'}
                onValueChange={(value) => {
                  setStatusFilter(value === 'all' ? '' : value);
                  setCurrentPage(1);
                }}
              >
                <SelectTrigger aria-label="状态筛选">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">全部状态</SelectItem>
                  <SelectItem value="1">启用</SelectItem>
                  <SelectItem value="0">停用</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="flex items-center gap-2">
              <Button variant="primary" size="sm" onClick={applySearch}>
                查询
              </Button>
              <Button variant="ghost" size="sm" onClick={resetFilters}>
                重置
              </Button>
              <Button
                variant="outline"
                size="icon"
                aria-label="刷新列表"
                disabled={loading}
                onClick={() => void fetchDistributors()}
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              </Button>
            </div>
          </FilterBar>

          <DataTable
            columns={listColumns}
            data={distributors}
            highlightQuery={query}
            loading={loading}
            error={listError}
            onRetry={() => void fetchDistributors()}
            emptyTitle="没有符合条件的分销商"
            heightMode="viewport"
            enableColumnVisibility
            columnVisibilityStorageKey="star_admin_distributors_columns_v1"
            getRowId={(row) => String(row.id)}
            onRowDoubleClick={(d) => openDetail(d)}
            getRowContextActions={(d) => [
              {
                key: 'manage',
                label: '管理分销商',
                onSelect: () => openDetail(d),
              },
              {
                key: 'pricing',
                label: '调整售价',
                hidden: !(
                  can('site.read') && d.business_summary?.sales_modes.some((m) => m !== 'cdk')
                ),
                onSelect: () => openDetail(d, false, 'sites'),
              },
              {
                key: 'wallet',
                label: '余额充值',
                hidden: !(d.can_generate_cdk && canAdjustBalance),
                onSelect: () => openDetail(d, false, 'wallet'),
              },
              {
                key: 'status',
                label: d.status === 1 ? '停用分销商' : '启用分销商',
                danger: d.status === 1,
                disabled: !canUpdate || d.business_status === 'closed',
                dividerBefore: true,
                onSelect: () => setStatusTarget(d),
              },
            ]}
            page={currentPage}
            pageSize={pageSize}
            total={total}
            pageSizeOptions={[10, 20, 50]}
            onPageChange={setCurrentPage}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setCurrentPage(1);
            }}
          />
        </>
      )}

      {/* Dialogs */}
      <CreateDistributorDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        step={step}
        setStep={setStep}
        formData={formData}
        setFormData={setFormData}
        packageOptions={packageOptions}
        selectedProducts={selectedProducts}
        setSelectedProducts={setSelectedProducts}
        rule={rule}
        setRule={setRule}
        domain={domain}
        setDomain={setDomain}
        submitting={formSubmitting}
        validateForm={validateForm}
        onSubmit={() => void handleLifecycleCreate()}
      />

      <ToggleStatusDialog
        target={statusTarget}
        submitting={statusSubmitting}
        onClose={() => setStatusTarget(null)}
        onConfirm={() => void handleToggleStatus()}
      />

      <CloseDistributorDialog
        target={closeTarget}
        risks={closeRisks}
        confirmText={closeConfirm}
        setConfirmText={setCloseConfirm}
        stockConfirmed={closeStockConfirmed}
        setStockConfirmed={setCloseStockConfirmed}
        closing={closing}
        onClose={() => setCloseTarget(null)}
        onConfirm={() => void handleCloseDistributor()}
      />

      <DeleteDistributorDialog
        target={deleteTarget}
        submitting={formSubmitting}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void handleDelete()}
      />

      <CreateDistributorSiteDialog
        open={siteCreateOpen}
        onOpenChange={setSiteCreateOpen}
        siteName={siteName}
        setSiteName={setSiteName}
        siteDomain={siteDomain}
        setSiteDomain={setSiteDomain}
        creating={siteCreating}
        onConfirm={() => void handleCreateSite()}
      />

      <DeleteDistributorSiteDialog
        open={siteDeleteOpen}
        onOpenChange={setSiteDeleteOpen}
        site={businessSite}
        deleting={siteDeleting}
        onConfirm={() => void handleDeleteSite()}
      />
    </div>
  );
};

export default DistributorsManagePage;
