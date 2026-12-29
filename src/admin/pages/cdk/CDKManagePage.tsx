import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  ColumnDef,
  OnChangeFn,
  RowSelectionState,
} from '@tanstack/react-table';
import dayjs from 'dayjs';
import {
  Ban,
  CheckCircle,
  Copy,
  Download,
  Edit,
  Eye,
  MoreHorizontal,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import adminApiService from '../../../services/adminApi';
import type {
  CDK,
  CDKQueryParams,
  CreateCDKRequest,
  Package as PackageType,
  SourceDomainStats,
  UpdateCDKRequest,
} from '../../../types/admin';
import { useAdminAuth } from '../../../contexts/AdminAuthContext';
import {
  DataTable,
  PackageIdentityCell,
  FilterBar,
  MetricStrip,
  PageHeader,
  type AdminColumnMeta,
  type MetricItem,
} from '../../components';
import { formatNumber } from '../../lib/format';
import {
  adminToast,
  Badge,
  Button,
  ConfirmDialog,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  type ConfirmRequest,
} from '../../ui';
import {
  CDKCreateDialog,
  CDKDetailDialog,
  CDKEditDialog,
  renderCDKStatusBadge,
  type CDKCreateFormState,
  type CDKUsageRecord,
} from './CDKDialogs';

const STATUS_OPTIONS = [
  { key: 'all', label: '全部状态' },
  { key: 'unused', label: '未使用' },
  { key: 'used', label: '已使用' },
  { key: 'disabled', label: '已停用' },
] as const;

interface OverviewStats {
  total: number;
  available: number;
  used: number;
  expired: number;
}

const EMPTY_STATS: OverviewStats = {
  total: 0,
  available: 0,
  used: 0,
  expired: 0,
};

const EMPTY_CREATE_FORM: CDKCreateFormState = {
  number: '',
  expires_days: '',
  package_id: undefined,
  distributor_id: null,
  redeem_scope: 'platform',
  remarks: '',
};

/**
 * CDK 管理页面
 * 概览统计 + 组合筛选 + 跨页批量操作 + 列表与详情兑换记录。
 */
const CDKManagePage: React.FC = () => {
  const { can } = useAdminAuth();
  const canCreate = can('cdk.create');
  const canUpdate = can('cdk.update');
  const canDelete = can('cdk.delete');
  const canExport = can('cdk.export');
  const canBatchSelect = canExport || canUpdate || canDelete;

  // 列表与筛选
  const [cdks, setCDKs] = useState<CDK[]>([]);
  const [loading, setLoading] = useState(false);
  const [listError, setListError] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [packageFilter, setPackageFilter] = useState<string>('all');
  const [distributorFilter, setDistributorFilter] = useState<string>('all');
  const [sourceDomainFilter, setSourceDomainFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(10);
  const [total, setTotal] = useState(0);

  // 选项与统计
  const [packages, setPackages] = useState<PackageType[]>([]);
  const [packagesLoading, setPackagesLoading] = useState(false);
  const [packagesError, setPackagesError] = useState('');
  const [distributors, setDistributors] = useState<
    Array<{ id: number; username: string }>
  >([]);
  const [sourceStats, setSourceStats] = useState<SourceDomainStats | null>(null);
  const [stats, setStats] = useState<OverviewStats>(EMPTY_STATS);

  // 跨页选择（id -> cdk 字符串）
  const [crossPageSelection, setCrossPageSelection] = useState<
    Map<number, string>
  >(new Map());

  // 详情与操作状态
  const [selectedCDK, setSelectedCDK] = useState<CDK | null>(null);
  const [usageLogs, setUsageLogs] = useState<CDKUsageRecord[]>([]);
  const [usageLoading, setUsageLoading] = useState(false);
  const [confirmRequest, setConfirmRequest] = useState<ConfirmRequest | null>(
    null,
  );

  // 表单与弹窗状态
  const [createOpen, setCreateOpen] = useState(false);
  const [createSaving, setCreateSaving] = useState(false);
  const [createForm, setCreateForm] =
    useState<CDKCreateFormState>(EMPTY_CREATE_FORM);

  const [editOpen, setEditOpen] = useState(false);
  const [editSaving, setEditSaving] = useState(false);
  const [editForm, setEditForm] = useState<Partial<UpdateCDKRequest>>({});
  const [extendDaysInput, setExtendDaysInput] = useState('');

  const [detailOpen, setDetailOpen] = useState(false);

  // 获取套餐列表
  const fetchPackages = useCallback(async () => {
    setPackagesLoading(true);
    setPackagesError('');
    try {
      const response = await adminApiService.getPackages({
        current_page: 1,
        page_size: 1000,
      });
      if (response.code !== 20000) {
        throw new Error(response.msg || '获取套餐选项失败');
      }
      const list = Array.isArray(response.data) ? response.data : [];
      setPackages(list);
      if (!list.length) {
        setPackagesError('后端没有返回任何套餐，请先在「套餐管理」创建套餐');
      }
      return list.length > 0;
    } catch (error) {
      setPackages([]);
      setPackagesError(
        error instanceof Error ? error.message : '获取套餐选项失败',
      );
      return false;
    } finally {
      setPackagesLoading(false);
    }
  }, []);

  // 获取分销商列表
  const fetchDistributors = useCallback(async () => {
    try {
      const response = await adminApiService.getDistributors({
        current_page: 1,
        page_size: 1000,
      });
      if (response.code === 20000) {
        const raw = response.data as
          | Array<{ id: number; username: string }>
          | { list?: Array<{ id: number; username: string }> }
          | undefined;
        const data = Array.isArray(raw) ? raw : raw?.list || [];
        setDistributors(
          data.map((d) => ({ id: d.id, username: d.username })),
        );
      }
    } catch {
      adminToast.error('获取分销商选项失败');
    }
  }, []);

  // 概览统计
  const fetchStats = useCallback(async () => {
    try {
      const [all, unused, used, expired] = await Promise.all([
        adminApiService.getCDKs({ current_page: 1, page_size: 1 }),
        adminApiService.getCDKs({
          current_page: 1,
          page_size: 1,
          status: 'unused',
        }),
        adminApiService.getCDKs({
          current_page: 1,
          page_size: 1,
          status: 'used',
        }),
        adminApiService.getCDKs({
          current_page: 1,
          page_size: 1,
          is_expired: true,
        }),
      ]);
      if ([all, unused, used, expired].some((res) => res.code !== 20000)) return;
      const expiredCount = Number(expired.total) || 0;
      const unusedCount = Number(unused.total) || 0;
      setStats({
        total: Number(all.total) || 0,
        used: Number(used.total) || 0,
        expired: expiredCount,
        available: Math.max(0, unusedCount - expiredCount),
      });
    } catch {
      // 概览失败不阻断列表
    }
  }, []);

  // 兑换来源统计
  const fetchSourceStats = useCallback(async () => {
    try {
      const response = await adminApiService.getCDKSourceStats();
      if (response.code === 20000) setSourceStats(response.data);
    } catch {
      // 忽略来源统计失败
    }
  }, []);

  // 获取 CDK 列表
  const fetchCDKs = useCallback(async () => {
    setLoading(true);
    setListError('');
    try {
      const params: CDKQueryParams = {
        current_page: currentPage,
        page_size: pageSize,
      };

      if (searchQuery.trim()) params.querystring = searchQuery.trim();
      if (statusFilter !== 'all') {
        params.status = statusFilter as 'used' | 'unused' | 'disabled';
      }
      if (packageFilter !== 'all') params.package_id = Number(packageFilter);
      if (distributorFilter !== 'all') {
        params.distributor_id =
          distributorFilter === 'self' ? 0 : Number(distributorFilter);
      }
      if (sourceDomainFilter.trim()) {
        params.source_domain = sourceDomainFilter.trim().toLowerCase();
      }
      if (dateFrom || dateTo) {
        const start = `${dateFrom || '2000-01-01'} 00:00:00`;
        const end = `${dateTo || '2099-12-31'} 23:59:59`;
        params.created_at = `${start},${end}`;
      }

      const response = await adminApiService.getCDKs(params);

      if (response.code === 20000) {
        setCDKs(Array.isArray(response.data) ? response.data : []);
        const totalNum = Number(response.total) || 0;
        const nextTotalPages = Math.max(1, Math.ceil(totalNum / pageSize));
        setTotal(totalNum);
        if (currentPage > nextTotalPages) setCurrentPage(nextTotalPages);
      } else {
        const msg = response.msg || '获取 CDK 列表失败';
        setCDKs([]);
        setTotal(0);
        setListError(msg);
        adminToast.error(msg);
      }
    } catch (error) {
      const msg =
        error instanceof Error ? error.message : '获取 CDK 列表失败';
      setCDKs([]);
      setTotal(0);
      setListError(msg);
      adminToast.error(msg);
    } finally {
      setLoading(false);
    }
  }, [
    currentPage,
    searchQuery,
    statusFilter,
    packageFilter,
    distributorFilter,
    sourceDomainFilter,
    dateFrom,
    dateTo,
    pageSize,
  ]);

  const refreshAll = useCallback(() => {
    void fetchCDKs();
    void fetchStats();
  }, [fetchCDKs, fetchStats]);

  useEffect(() => {
    void fetchPackages();
    void fetchDistributors();
    void fetchStats();
    void fetchSourceStats();
  }, [fetchPackages, fetchDistributors, fetchStats, fetchSourceStats]);

  useEffect(() => {
    void fetchCDKs();
  }, [fetchCDKs]);

  const handleSearch = () => {
    const nextQuery = searchInput.trim();
    if (currentPage === 1 && searchQuery === nextQuery) {
      refreshAll();
      return;
    }
    setCurrentPage(1);
    setSearchQuery(nextQuery);
  };

  const handleReset = () => {
    setSearchInput('');
    setSearchQuery('');
    setStatusFilter('all');
    setPackageFilter('all');
    setDistributorFilter('all');
    setSourceDomainFilter('');
    setDateFrom('');
    setDateTo('');
    setCurrentPage(1);
  };

  const handleRefresh = () => {
    refreshAll();
    void fetchSourceStats();
  };

  // TanStack Table 跨页勾选同步
  const rowSelection: RowSelectionState = useMemo(() => {
    const state: RowSelectionState = {};
    crossPageSelection.forEach((_, id) => {
      state[String(id)] = true;
    });
    return state;
  }, [crossPageSelection]);

  const handleRowSelectionChange: OnChangeFn<RowSelectionState> = useCallback(
    (updater) => {
      setCrossPageSelection((current) => {
        const prevState: RowSelectionState = {};
        current.forEach((_, id) => {
          prevState[String(id)] = true;
        });
        const nextState =
          typeof updater === 'function' ? updater(prevState) : updater;
        const next = new Map(current);
        for (const id of Array.from(next.keys())) {
          if (!nextState[String(id)]) {
            next.delete(id);
          }
        }
        for (const cdk of cdks) {
          if (nextState[String(cdk.id)]) {
            next.set(cdk.id, cdk.cdk);
          }
        }
        return next;
      });
    },
    [cdks],
  );

  // 导出 CDK（mode: full=完整, distribute=分发）
  const handleExport = async (mode: 'full' | 'distribute') => {
    try {
      const params: {
        mode: 'full' | 'distribute';
        status?: string;
        distributor_id?: number | null;
      } = { mode };
      if (statusFilter !== 'all') params.status = statusFilter;
      if (distributorFilter !== 'all') {
        params.distributor_id =
          distributorFilter === 'self' ? 0 : Number(distributorFilter);
      }
      const blob = await adminApiService.exportCDKs(params);
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `cdk_export_${mode}_${dayjs().format('YYYYMMDD_HHmmss')}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.URL.revokeObjectURL(url);
      adminToast.success('导出成功');
    } catch {
      adminToast.error('导出失败');
    }
  };

  // 复制单个 CDK
  const handleCopyCDK = useCallback(async (cdk: string) => {
    try {
      await navigator.clipboard.writeText(cdk);
      adminToast.success('CDK 已复制到剪贴板');
    } catch {
      adminToast.error('复制失败');
    }
  }, []);

  // 复制跨页选中的 CDK
  const handleCopySelectedCDKs = useCallback(async () => {
    try {
      if (crossPageSelection.size === 0) {
        adminToast.warning('请先选择需要复制的 CDK');
        return;
      }
      const text = Array.from(crossPageSelection.values()).join('\n');
      await navigator.clipboard.writeText(text);
      adminToast.success(`已复制 ${crossPageSelection.size} 个 CDK`);
    } catch {
      adminToast.error('复制失败');
    }
  }, [crossPageSelection]);

  // 复制全部筛选结果（跨所有页）
  const handleCopyAllFiltered = async () => {
    try {
      const params: CDKQueryParams = { page_size: 99999 };
      if (searchQuery.trim()) params.querystring = searchQuery.trim();
      if (statusFilter !== 'all') {
        params.status = statusFilter as CDKQueryParams['status'];
      }
      if (packageFilter !== 'all') params.package_id = Number(packageFilter);
      if (distributorFilter !== 'all') {
        params.distributor_id =
          distributorFilter === 'self' ? 0 : Number(distributorFilter);
      }
      if (sourceDomainFilter.trim()) {
        params.source_domain = sourceDomainFilter.trim().toLowerCase();
      }
      if (dateFrom || dateTo) {
        const start = `${dateFrom || '2000-01-01'} 00:00:00`;
        const end = `${dateTo || '2099-12-31'} 23:59:59`;
        params.created_at = `${start},${end}`;
      }
      const response = await adminApiService.getCDKs(params);
      if (response.code === 20000) {
        const list = Array.isArray(response.data) ? response.data : [];
        if (list.length === 0) {
          adminToast.warning('当前筛选条件下无 CDK');
          return;
        }
        const text = list.map((c) => c.cdk).join('\n');
        await navigator.clipboard.writeText(text);
        adminToast.success(`已复制全部 ${list.length} 个 CDK`);
      } else {
        adminToast.error(response.msg || '获取 CDK 列表失败');
      }
    } catch {
      adminToast.error('复制失败');
    }
  };

  // 导出当前页为 .txt 文件
  const handleExportTxt = () => {
    try {
      if (cdks.length === 0) {
        adminToast.warning('当前页没有可导出的 CDK');
        return;
      }
      const text = cdks.map((cdk) => cdk.cdk).join('\n');
      const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `cdk_export_page_${currentPage}_${dayjs().format('YYYYMMDD_HHmmss')}.txt`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      adminToast.success(`已导出当前页 ${cdks.length} 个 CDK`);
    } catch {
      adminToast.error('导出失败');
    }
  };

  // 批量生成 CDK
  const openCreate = () => {
    setCreateForm(EMPTY_CREATE_FORM);
    setCreateOpen(true);
    void fetchPackages();
  };

  const handleCreate = async () => {
    const countText = createForm.number.trim();
    const count = Number(countText);
    const expiresText = createForm.expires_days.trim();
    const expiresDays = expiresText === '' ? 0 : Number(expiresText);
    if (!countText) {
      adminToast.warning('请填写生成数量');
      return;
    }
    if (!Number.isInteger(count) || count < 1 || count > 10000) {
      adminToast.warning('生成数量必须是 1-10000 的整数');
      return;
    }
    if (!Number.isInteger(expiresDays) || expiresDays < 0) {
      adminToast.warning('有效期必须是大于等于 0 的整数');
      return;
    }
    if (!createForm.package_id) {
      adminToast.warning('请选择关联套餐');
      return;
    }
    if (!packages.length) {
      adminToast.warning(packagesError || '套餐列表为空，请先刷新套餐');
      return;
    }
    if (createForm.redeem_scope === 'distributor' && !createForm.distributor_id) {
      adminToast.warning('请选择归属分销商');
      return;
    }

    setCreateSaving(true);
    try {
      const createData = {
        number: count,
        package_id: createForm.package_id,
        expires_days: expiresDays,
        distributor_id: createForm.distributor_id,
        redeem_scope: createForm.redeem_scope || undefined,
        remarks: createForm.remarks.trim() || undefined,
      } as CreateCDKRequest & { redeem_scope?: string };

      const response = await adminApiService.createCDKs(createData);
      if (response.code === 20000) {
        const createdCount = response.data?.count || createData.number;
        const batchId = response.data?.batch_id || '';
        adminToast.success(
          `成功生成 ${createdCount} 个 CDK${batchId ? `（批次：${batchId}）` : ''}`,
        );
        setCreateOpen(false);
        setCreateForm(EMPTY_CREATE_FORM);
        refreshAll();
      } else {
        adminToast.error(response.msg || '生成 CDK 失败');
      }
    } catch (error) {
      adminToast.error(
        error instanceof Error ? error.message : '生成 CDK 失败',
      );
    } finally {
      setCreateSaving(false);
    }
  };

  // 单条状态切换（停用 / 启用）
  const setCDKStatus = useCallback(
    async (cdk: CDK, status: 'unused' | 'disabled') => {
      try {
        const response = await adminApiService.updateCDK({
          id: cdk.id,
          status,
        });
        if (response.code === 20000) {
          adminToast.success(
            status === 'disabled' ? '已停用该 CDK' : '已启用该 CDK',
          );
          setSelectedCDK((current) =>
            current && current.id === cdk.id
              ? { ...current, status }
              : current,
          );
          refreshAll();
        } else {
          adminToast.error(response.msg || '操作失败');
        }
      } catch {
        adminToast.error('操作失败');
      }
    },
    [refreshAll],
  );

  // 编辑 CDK
  const openEditModal = useCallback((cdk: CDK) => {
    setSelectedCDK(cdk);
    setEditForm({
      status: cdk.status,
      remarks: cdk.remarks || '',
      expires_days_extend: undefined,
    });
    setExtendDaysInput('');
    setEditOpen(true);
  }, []);

  const handleEdit = async () => {
    if (!selectedCDK) return;
    setEditSaving(true);
    try {
      const updateData = {
        id: selectedCDK.id,
        ...editForm,
      } as UpdateCDKRequest;
      const response = await adminApiService.updateCDK(updateData);
      if (response.code === 20000) {
        adminToast.success('更新 CDK 成功');
        setEditOpen(false);
        setEditForm({});
        setExtendDaysInput('');
        setSelectedCDK(null);
        refreshAll();
      } else {
        adminToast.error(response.msg || '更新 CDK 失败');
      }
    } catch {
      adminToast.error('更新 CDK 失败');
    } finally {
      setEditSaving(false);
    }
  };

  // 删除单条 CDK
  const deleteCDKById = useCallback(
    async (cdk: CDK) => {
      try {
        const response = await adminApiService.deleteCDK(cdk.id);
        if (response.code === 20000) {
          adminToast.success('删除 CDK 成功');
          setCrossPageSelection((current) => {
            const next = new Map(current);
            next.delete(cdk.id);
            return next;
          });
          setDetailOpen(false);
          setSelectedCDK(null);
          refreshAll();
        } else {
          adminToast.error(response.msg || '删除 CDK 失败');
        }
      } catch {
        adminToast.error('删除 CDK 失败');
      }
    },
    [refreshAll],
  );

  const openDeleteConfirm = useCallback(
    (cdk: CDK) => {
      setConfirmRequest({
        title: '确认删除 CDK',
        description: `确定要删除 CDK「${cdk.cdk}」吗？删除后将无法恢复。`,
        confirmLabel: '确认删除',
        danger: true,
        onConfirm: () => deleteCDKById(cdk),
      });
    },
    [deleteCDKById],
  );

  // 批量停用
  const openBatchDisableConfirm = useCallback(() => {
    const ids = Array.from(crossPageSelection.keys());
    if (!ids.length) return;
    setConfirmRequest({
      title: '批量停用 CDK',
      description: `确定要停用选中的 ${ids.length} 个 CDK 吗？停用后将无法被兑换。`,
      confirmLabel: '确认停用',
      danger: false,
      onConfirm: async () => {
        try {
          const results = await Promise.all(
            ids.map((id) =>
              adminApiService.updateCDK({ id, status: 'disabled' }),
            ),
          );
          const failed = results.filter((res) => res.code !== 20000).length;
          if (failed === 0) {
            adminToast.success(`已停用 ${ids.length} 个 CDK`);
            setCrossPageSelection(new Map());
          } else {
            adminToast.error(
              `已停用 ${ids.length - failed} 个，失败 ${failed} 个`,
            );
          }
          refreshAll();
        } catch {
          adminToast.error('批量停用失败');
        }
      },
    });
  }, [crossPageSelection, refreshAll]);

  // 批量删除
  const openBatchDeleteConfirm = useCallback(() => {
    const ids = Array.from(crossPageSelection.keys());
    if (!ids.length) return;
    setConfirmRequest({
      title: '批量删除 CDK',
      description: `确定要删除选中的 ${ids.length} 个 CDK 吗？删除后将无法恢复。`,
      confirmLabel: '确认删除',
      danger: true,
      onConfirm: async () => {
        try {
          const response = await adminApiService.deleteCDKs({ ids });
          if (response.code === 20000) {
            adminToast.success(`已删除 ${ids.length} 个 CDK`);
            setCrossPageSelection(new Map());
          } else {
            adminToast.error(response.msg || '批量删除失败');
          }
          refreshAll();
        } catch {
          adminToast.error('批量删除失败');
        }
      },
    });
  }, [crossPageSelection, refreshAll]);

  // 详情与兑换记录
  const fetchUsageLogs = useCallback(async (cdkId: number) => {
    setUsageLoading(true);
    try {
      const response = await adminApiService.getCDKUsageLog({
        cdk_id: cdkId,
        page: 1,
        page_size: 20,
      });
      setUsageLogs(
        response.code === 20000 && Array.isArray(response.data)
          ? (response.data as CDKUsageRecord[])
          : [],
      );
    } catch {
      setUsageLogs([]);
    } finally {
      setUsageLoading(false);
    }
  }, []);

  const openDetail = useCallback(
    (cdk: CDK) => {
      setSelectedCDK(cdk);
      setUsageLogs([]);
      setDetailOpen(true);
      void fetchUsageLogs(cdk.id);
    },
    [fetchUsageLogs],
  );

  // 概览指标
  const metricItems: MetricItem[] = useMemo(
    () => [
      {
        label: 'CDK 总数',
        value: formatNumber(stats.total),
        tone: 'primary',
      },
      {
        label: '可用',
        value: formatNumber(stats.available),
        tone: 'success',
      },
      {
        label: '已使用',
        value: formatNumber(stats.used),
        tone: 'default',
      },
      {
        label: '已过期',
        value: formatNumber(stats.expired),
        tone: 'warning',
      },
    ],
    [stats],
  );

  // 表格列定义
  const columns = useMemo<ColumnDef<CDK, unknown>[]>(
    () => [
      {
        id: 'cdk',
        accessorKey: 'cdk',
        header: '卡密',
        size: 240,
        meta: { label: '卡密' } as AdminColumnMeta,
        cell: ({ row }) => {
          const code = row.original.cdk;
          return (
            <div
              className="inline-flex max-w-[230px] items-center gap-1.5"
              onClick={(event) => event.stopPropagation()}
            >
              <code
                className="truncate rounded-md border border-[var(--a-border)] bg-[var(--a-surface-subtle)] px-2 py-0.5 font-mono text-xs text-[var(--a-fg)]"
                title={code}
              >
                {code}
              </code>
              <button
                type="button"
                aria-label={`复制 ${code}`}
                title="复制 CDK"
                onClick={() => void handleCopyCDK(code)}
                className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[var(--a-fg-muted)] transition-colors hover:bg-[var(--a-surface-hover)] hover:text-[var(--a-fg)]"
              >
                <Copy className="h-3.5 w-3.5" />
              </button>
            </div>
          );
        },
      },
      {
        id: 'package',
        header: '套餐',
        size: 225,
        meta: { label: '套餐' } as AdminColumnMeta,
        cell: ({ row }) => {
          const cdk = row.original;
          const pkg = packages.find((p) => p.id === cdk.package_id);
          return (
            <PackageIdentityCell
              className="max-w-[225px]"
              packageInfo={pkg}
              packageId={cdk.package_id}
              name={cdk.package_name || pkg?.package_name}
              showId={false}
            />
          );
        },
      },
      {
        id: 'distributor',
        header: '所属代理',
        size: 130,
        meta: { label: '所属代理' } as AdminColumnMeta,
        cell: ({ row }) => {
          const cdk = row.original;
          return cdk.distributor_id ? (
            <Badge tone="primary">
              {cdk.distributor_name || `代理#${cdk.distributor_id}`}
            </Badge>
          ) : (
            <Badge tone="success">自营</Badge>
          );
        },
      },
      {
        id: 'status',
        header: '状态',
        size: 100,
        meta: { label: '状态' } as AdminColumnMeta,
        cell: ({ row }) => renderCDKStatusBadge(row.original),
      },
      {
        id: 'expires_at',
        accessorKey: 'expires_at',
        header: '有效期',
        size: 155,
        meta: { label: '有效期' } as AdminColumnMeta,
        cell: ({ row }) => {
          const expiresAt = row.original.expires_at;
          if (!expiresAt) {
            return (
              <span className="text-[13px] text-[var(--a-fg-subtle)]">
                永不过期
              </span>
            );
          }
          const isExpired = dayjs(expiresAt).isBefore(dayjs());
          return (
            <div className="text-[13px] tabular-nums">
              <div
                className={
                  isExpired
                    ? 'text-[var(--a-danger)]'
                    : 'text-[var(--a-fg-muted)]'
                }
              >
                {dayjs(expiresAt).format('YYYY-MM-DD HH:mm')}
              </div>
              {isExpired && (
                <span className="text-[11px] text-[var(--a-warning)]">
                  已过期
                </span>
              )}
            </div>
          );
        },
      },
      {
        id: 'usage',
        header: '使用次数',
        size: 100,
        meta: { align: 'right', label: '使用次数' } as AdminColumnMeta,
        cell: ({ row }) => (
          <span className="text-[13px] tabular-nums text-[var(--a-fg-muted)]">
            {row.original.use_count || 0} / {row.original.max_uses || 1}
          </span>
        ),
      },
      {
        id: 'created_at',
        accessorKey: 'created_at',
        header: '创建时间',
        size: 155,
        meta: { label: '创建时间' } as AdminColumnMeta,
        cell: ({ row }) => (
          <span className="whitespace-nowrap text-[13px] tabular-nums text-[var(--a-fg-muted)]">
            {dayjs(row.original.created_at).format('YYYY-MM-DD HH:mm')}
          </span>
        ),
      },
      {
        id: 'actions',
        header: '操作',
        size: 120,
        enableSorting: false,
        enableHiding: false,
        meta: {
          align: 'right',
          stickyRight: true,
          label: '操作',
        } as AdminColumnMeta,
        cell: ({ row }) => {
          const cdk = row.original;
          return (
            <div
              className="inline-flex items-center justify-end gap-1 whitespace-nowrap"
              onClick={(event) => event.stopPropagation()}
            >
              <button
                type="button"
                onClick={() => openDetail(cdk)}
                className="inline-flex h-7 items-center rounded-md border border-[var(--a-border)] bg-[var(--a-surface)] px-2.5 text-xs font-medium text-[var(--a-fg)] transition-colors hover:border-[var(--a-border-strong)] hover:bg-[var(--a-surface-subtle)]"
              >
                详情
              </button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    aria-label={`CDK ${cdk.cdk} 操作`}
                    className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[var(--a-fg-muted)] transition-colors hover:bg-[var(--a-surface-hover)] hover:text-[var(--a-fg)]"
                  >
                    <MoreHorizontal className="h-4 w-4" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onSelect={() => openDetail(cdk)}>
                    <Eye className="h-3.5 w-3.5 text-[var(--a-fg-muted)]" />
                    查看详情
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onSelect={() => void handleCopyCDK(cdk.cdk)}
                  >
                    <Copy className="h-3.5 w-3.5 text-[var(--a-fg-muted)]" />
                    复制 CDK
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    disabled={!canUpdate}
                    onSelect={() => openEditModal(cdk)}
                  >
                    <Edit className="h-3.5 w-3.5 text-[var(--a-fg-muted)]" />
                    编辑
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    disabled={!canUpdate}
                    onSelect={() =>
                      void setCDKStatus(
                        cdk,
                        cdk.status === 'disabled' ? 'unused' : 'disabled',
                      )
                    }
                  >
                    {cdk.status === 'disabled' ? (
                      <>
                        <CheckCircle className="h-3.5 w-3.5 text-[var(--a-success)]" />
                        启用
                      </>
                    ) : (
                      <>
                        <Ban className="h-3.5 w-3.5 text-[var(--a-warning)]" />
                        停用
                      </>
                    )}
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    danger
                    disabled={!canDelete}
                    onSelect={() => openDeleteConfirm(cdk)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    删除
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          );
        },
      },
    ],
    [
      packages,
      canUpdate,
      canDelete,
      handleCopyCDK,
      openDetail,
      openEditModal,
      setCDKStatus,
      openDeleteConfirm,
    ],
  );

  const hasFilters = Boolean(
    searchInput.trim() ||
      searchQuery.trim() ||
      statusFilter !== 'all' ||
      packageFilter !== 'all' ||
      distributorFilter !== 'all' ||
      sourceDomainFilter.trim() ||
      dateFrom ||
      dateTo,
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        title="CDK 管理"
        count={total}
        description="管理兑换卡密的生成、状态、来源与使用记录。"
        actions={
          <>
            <Button
              variant="outline"
              size="sm"
              onClick={handleRefresh}
              disabled={loading}
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`}
              />
              刷新
            </Button>

            {canExport && crossPageSelection.size > 0 && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => void handleCopySelectedCDKs()}
              >
                <Copy className="h-3.5 w-3.5" />
                复制选中（{crossPageSelection.size}）
              </Button>
            )}

            {canExport && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" size="sm">
                    <Download className="h-3.5 w-3.5" />
                    导出 / 复制
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem
                    onSelect={() => void handleCopyAllFiltered()}
                  >
                    <Copy className="h-3.5 w-3.5 text-[var(--a-fg-muted)]" />
                    复制全部筛选结果
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={handleExportTxt}>
                    <Download className="h-3.5 w-3.5 text-[var(--a-fg-muted)]" />
                    导出当前页 TXT
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onSelect={() => void handleExport('distribute')}
                  >
                    <Download className="h-3.5 w-3.5 text-[var(--a-fg-muted)]" />
                    导出分发版 CSV
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => void handleExport('full')}>
                    <Download className="h-3.5 w-3.5 text-[var(--a-fg-muted)]" />
                    导出完整版 CSV
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}

            {(canUpdate || canDelete) && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={crossPageSelection.size === 0}
                  >
                    <MoreHorizontal className="h-3.5 w-3.5" />
                    批量操作
                    {crossPageSelection.size > 0
                      ? `（${crossPageSelection.size}）`
                      : ''}
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem
                    disabled={!canUpdate}
                    onSelect={openBatchDisableConfirm}
                  >
                    <Ban className="h-3.5 w-3.5 text-[var(--a-warning)]" />
                    停用选中
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    danger
                    disabled={!canDelete}
                    onSelect={openBatchDeleteConfirm}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    删除选中
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}

            {canCreate && (
              <Button variant="primary" size="sm" onClick={openCreate}>
                <Plus className="h-3.5 w-3.5" />
                批量生成
              </Button>
            )}
          </>
        }
      />

      {/* 概览指标与来源统计 */}
      <div className="space-y-2.5 px-4 pb-3.5 md:px-6 md:pb-4">
        <MetricStrip items={metricItems} columns={4} />

        {sourceStats && (
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-[var(--a-fg-muted)]">
            <span className="tabular-nums">
              兑换来源（共 {formatNumber(sourceStats.total)} 次）：
            </span>
            {sourceStats.domains.length === 0 && (
              <span className="text-[var(--a-fg-subtle)]">暂无记录</span>
            )}
            {sourceStats.domains.slice(0, 5).map((item) => (
              <Badge key={item.label} tone="neutral">
                {item.label} {formatNumber(item.count)}
              </Badge>
            ))}
          </div>
        )}
      </div>

      {/* 组合筛选栏 */}
      <FilterBar>
        <div className="w-full sm:w-64">
          <Input
            aria-label="搜索卡密 订单号 备注"
            placeholder="搜索卡密 / 订单号 / 备注…"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
            startIcon={<Search className="h-3.5 w-3.5" />}
            endIcon={
              searchInput ? (
                <button
                  type="button"
                  aria-label="清空搜索"
                  onClick={() => {
                    setSearchInput('');
                    setSearchQuery('');
                    setCurrentPage(1);
                  }}
                  className="rounded p-0.5 text-[var(--a-fg-muted)] hover:text-[var(--a-fg)]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              ) : undefined
            }
          />
        </div>

        <div className="w-[calc(50%-0.25rem)] sm:w-32">
          <Select
            value={statusFilter}
            onValueChange={(value) => {
              setStatusFilter(value);
              setCurrentPage(1);
            }}
          >
            <SelectTrigger aria-label="状态筛选">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {STATUS_OPTIONS.map((option) => (
                <SelectItem key={option.key} value={option.key}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="w-[calc(50%-0.25rem)] sm:w-40">
          <Select
            value={packageFilter}
            onValueChange={(value) => {
              setPackageFilter(value);
              setCurrentPage(1);
            }}
            disabled={packagesLoading}
          >
            <SelectTrigger aria-label="套餐筛选">
              <SelectValue placeholder="全部套餐" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">全部套餐</SelectItem>
              {packages.map((pkg) => (
                <SelectItem key={pkg.id} value={String(pkg.id)}>
                  {pkg.package_name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="w-[calc(50%-0.25rem)] sm:w-36">
          <Select
            value={distributorFilter}
            onValueChange={(value) => {
              setDistributorFilter(value);
              setCurrentPage(1);
            }}
          >
            <SelectTrigger aria-label="所属代理筛选">
              <SelectValue placeholder="全部代理" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">全部代理</SelectItem>
              <SelectItem value="self">自营</SelectItem>
              {distributors.map((d) => (
                <SelectItem key={d.id} value={String(d.id)}>
                  {d.username}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="w-[calc(50%-0.25rem)] sm:w-36">
          <Input
            type="date"
            aria-label="创建开始日期"
            title="创建开始日期"
            value={dateFrom}
            onChange={(e) => {
              setDateFrom(e.target.value);
              setCurrentPage(1);
            }}
          />
        </div>

        <div className="w-[calc(50%-0.25rem)] sm:w-36">
          <Input
            type="date"
            aria-label="创建结束日期"
            title="创建结束日期"
            value={dateTo}
            onChange={(e) => {
              setDateTo(e.target.value);
              setCurrentPage(1);
            }}
          />
        </div>

        <div className="w-full sm:w-40">
          <Input
            aria-label="兑换来源域名"
            placeholder="筛选兑换来源域名"
            value={sourceDomainFilter}
            onChange={(e) => {
              setSourceDomainFilter(e.target.value);
              setCurrentPage(1);
            }}
            onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
          />
        </div>

        <Button variant="primary" size="sm" onClick={handleSearch}>
          <Search className="h-3.5 w-3.5" />
          搜索
        </Button>

        {hasFilters && (
          <Button variant="ghost" size="sm" onClick={handleReset}>
            <RotateCcw className="h-3.5 w-3.5" />
            重置
          </Button>
        )}
      </FilterBar>

      {/* 统一数据表格 */}
      <DataTable
        columns={columns}
        data={cdks}
        highlightQuery={searchQuery}
        loading={loading}
        error={listError}
        onRetry={handleRefresh}
        emptyTitle="暂无 CDK 数据"
        emptyDescription="可调整筛选条件或点击右上角「批量生成」创建新卡密。"
        heightMode="viewport"
        enableColumnVisibility
        columnVisibilityStorageKey="star_admin_cdk_columns_v1"
        enableRowSelection={canBatchSelect}
        rowSelection={rowSelection}
        onRowSelectionChange={handleRowSelectionChange}
        getRowId={(row) => String(row.id)}
        onRowClick={openDetail}
        page={currentPage}
        pageSize={pageSize}
        total={total}
        pageSizeOptions={[10, 30, 100, 1000]}
        onPageChange={setCurrentPage}
        onPageSizeChange={(size) => {
          setPageSize(size);
          setCurrentPage(1);
        }}
        toolbarStart={
          <div className="flex flex-wrap items-center gap-2 text-xs tabular-nums text-[var(--a-fg-muted)]">
            <span>共 {formatNumber(total)} 个 CDK</span>
            {crossPageSelection.size > 0 && (
              <span className="inline-flex items-center gap-1.5">
                <Badge tone="primary">已跨页选 {crossPageSelection.size} 个</Badge>
                <button
                  type="button"
                  onClick={() => setCrossPageSelection(new Map())}
                  className="text-[var(--a-fg-muted)] transition-colors hover:text-[var(--a-fg)]"
                >
                  清空选择
                </button>
              </span>
            )}
          </div>
        }
        batchActions={() => (
          <div className="flex flex-wrap items-center gap-1.5">
            {crossPageSelection.size > 0 && (
              <span className="text-xs tabular-nums text-[var(--a-fg-muted)]">
                （累计跨页已选 {crossPageSelection.size} 个）
              </span>
            )}
            {canExport && (
              <Button
                size="xs"
                variant="outline"
                onClick={() => void handleCopySelectedCDKs()}
              >
                <Copy className="h-3 w-3" />
                复制选中
              </Button>
            )}
            {canUpdate && (
              <Button
                size="xs"
                variant="warningSoft"
                onClick={openBatchDisableConfirm}
              >
                <Ban className="h-3 w-3" />
                批量停用
              </Button>
            )}
            {canDelete && (
              <Button
                size="xs"
                variant="dangerSoft"
                onClick={openBatchDeleteConfirm}
              >
                <Trash2 className="h-3 w-3" />
                批量删除
              </Button>
            )}
          </div>
        )}
      />

      {/* 弹窗 */}
      <CDKCreateDialog
        open={createOpen}
        onOpenChange={(open) => {
          if (!open && createSaving) return;
          setCreateOpen(open);
        }}
        form={createForm}
        setForm={setCreateForm}
        packages={packages}
        packagesLoading={packagesLoading}
        packagesError={packagesError}
        onReloadPackages={() => void fetchPackages()}
        distributors={distributors}
        submitting={createSaving}
        onSubmit={() => void handleCreate()}
      />

      <CDKEditDialog
        open={editOpen}
        onOpenChange={(open) => {
          if (!open && editSaving) return;
          setEditOpen(open);
        }}
        cdk={selectedCDK}
        form={editForm}
        setForm={setEditForm}
        extendDaysInput={extendDaysInput}
        setExtendDaysInput={setExtendDaysInput}
        submitting={editSaving}
        onSubmit={() => void handleEdit()}
      />

      <CDKDetailDialog
        open={detailOpen}
        onOpenChange={setDetailOpen}
        cdk={selectedCDK}
        packages={packages}
        usageLogs={usageLogs}
        usageLoading={usageLoading}
        canUpdate={canUpdate}
        canDelete={canDelete}
        onCopy={(code) => void handleCopyCDK(code)}
        onToggleStatus={(cdk, status) => void setCDKStatus(cdk, status)}
        onEdit={openEditModal}
        onDelete={openDeleteConfirm}
      />

      <ConfirmDialog
        request={confirmRequest}
        onClose={() => setConfirmRequest(null)}
      />
    </div>
  );
};

export default CDKManagePage;
