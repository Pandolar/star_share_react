import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import dayjs from 'dayjs';
import { useTranslation } from 'react-i18next';
import {
  Clock,
  Edit,
  Eye,
  Gift,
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
  CreatePackageRequest,
  Package as PackageType,
  PackageQueryParams,
  UpdatePackageRequest,
} from '../../../types/admin';
import type { ImpactPreview } from '../../../types/site';
import { useAdminAuth } from '../../../contexts/AdminAuthContext';
import {
  DataTable,
  FilterBar,
  FormField,
  InfoGrid,
  PageHeader,
  type AdminColumnMeta,
} from '../../components';
import {
  adminToast,
  Alert,
  Badge,
  Button,
  ConfirmDialog,
  getPackageTierTone,
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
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
  Switch,
  Textarea,
  type BadgeProps,
  type ConfirmRequest,
} from '../../ui';

const CATEGORY_FILTER_OPTIONS = [
  { key: 'all', label: '全部类型' },
  { key: 'GPT', label: 'GPT' },
  { key: '克劳德', label: '克劳德' },
  { key: 'Claude', label: 'Claude' },
  { key: 'reset', label: '配额重置' },
  { key: '其他', label: '其他' },
] as const;

const CATEGORY_FORM_OPTIONS = CATEGORY_FILTER_OPTIONS.filter((opt) => opt.key !== 'all');

const LEVEL_OPTIONS = [
  { key: '基础', label: '基础' },
  { key: '黄金', label: '黄金' },
  { key: '钻石', label: '钻石' },
  { key: '终极', label: '终极' },
  { key: 'Supreme', label: 'Supreme' },
  { key: 'VIP', label: 'VIP' },
] as const;

function levelBadgeTone(level?: string | null): BadgeProps['tone'] {
  return getPackageTierTone(level);
}

interface PackageFormState {
  package_name: string;
  category: string;
  price: string;
  duration: string;
  level: string;
  priority: string;
  status: '0' | '1';
  introduce: string;
  remarks: string;
}

const EMPTY_FORM: PackageFormState = {
  package_name: '',
  category: '',
  price: '',
  duration: '',
  level: '',
  priority: '',
  status: '1',
  introduce: '',
  remarks: '',
};

const PriceImpactSummary: React.FC<ImpactPreview> = ({ impacts }) => {
  const { t } = useTranslation('utils');
  if (!impacts.length) {
    return <p className="text-sm text-[var(--a-fg-muted)]">{t('priceImpact.empty')}</p>;
  }
  const sites = new Set(impacts.map((row) => row.site_id)).size;
  const changed = impacts.filter((row) => Number(row.old_price) !== Number(row.new_price)).length;
  const paused = impacts.filter((row) => row.reason.includes('暂停')).length;

  return (
    <div className="space-y-3">
      <div className="space-y-1 text-[13px] text-[var(--a-fg)]">
        <p className="font-sans tabular-nums">
          {t('priceImpact.summary', { sites, total: impacts.length, changed })}
        </p>
        {paused > 0 && (
          <p className="font-sans font-medium tabular-nums text-[var(--a-danger)]">
            {t('priceImpact.paused', { paused })}
          </p>
        )}
      </div>
      <ul className="divide-y divide-[var(--a-border)] rounded-xl border border-[var(--a-border)] bg-[var(--a-surface-subtle)] px-3.5 text-[13px]">
        {impacts.map((row) => (
          <li key={`${row.site_id}-${row.package_id}`} className="space-y-1 py-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong className="font-medium text-[var(--a-fg)]">
                {row.site_name} · {row.name}
              </strong>
              <span className="text-xs text-[var(--a-fg-muted)]">{row.reason}</span>
            </div>
            <div className="flex flex-wrap gap-x-6 font-sans text-xs tabular-nums text-[var(--a-fg-muted)]">
              <span>{t('priceImpact.priceChange', { old: row.old_price, new: row.new_price })}</span>
              <span>{t('priceImpact.profitChange', { old: row.old_profit, new: row.new_profit })}</span>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
};

/**
 * 套餐管理页面
 * 提供套餐的增删改查、上下架切换与调价影响预览功能
 */
const PackagesManagePage: React.FC = () => {
  const queryClient = useQueryClient();
  const { can } = useAdminAuth();
  const canCreate = can('package.create');
  const canUpdate = can('package.update');
  const canDelete = can('package.delete');

  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('1');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  const [statusUpdatingId, setStatusUpdatingId] = useState<number | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [editTarget, setEditTarget] = useState<PackageType | null>(null);
  const [editing, setEditing] = useState(false);
  const [review, setReview] = useState<ImpactPreview | undefined>(undefined);
  const [viewTarget, setViewTarget] = useState<PackageType | null>(null);
  const [formState, setFormState] = useState<PackageFormState>(EMPTY_FORM);
  const [confirmReq, setConfirmReq] = useState<ConfirmRequest | null>(null);

  const queryParams: PackageQueryParams = useMemo(() => {
    const params: PackageQueryParams = {
      current_page: page,
      page_size: pageSize,
    };
    if (searchQuery.trim()) {
      params.querystring = searchQuery.trim();
    }
    if (categoryFilter !== 'all') {
      params.category = categoryFilter;
    }
    if (statusFilter !== 'all') {
      params.status = Number(statusFilter) as 0 | 1;
    }
    return params;
  }, [page, pageSize, searchQuery, categoryFilter, statusFilter]);

  const {
    data: packagesResult,
    isLoading,
    isFetching,
    error: packagesError,
    refetch,
  } = useQuery({
    queryKey: ['admin', 'packages', 'list', queryParams],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const resp = await adminApiService.getPackages(queryParams);
      if (resp.code !== 20000) throw new Error(resp.msg || '获取套餐列表失败');
      return {
        rows: Array.isArray(resp.data) ? resp.data : [],
        total: Number(resp.total) || 0,
      };
    },
  });

  const packages = useMemo(() => packagesResult?.rows ?? [], [packagesResult]);
  const total = packagesResult?.total ?? 0;

  useEffect(() => {
    const maxPage = Math.max(1, Math.ceil(total / pageSize));
    if (total > 0 && page > maxPage) setPage(maxPage);
  }, [total, pageSize, page]);

  const invalidatePackages = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: ['admin', 'packages'] });
  }, [queryClient]);

  const handleSearch = () => {
    const nextQuery = searchInput.trim();
    if (page === 1 && searchQuery === nextQuery) {
      void refetch();
      return;
    }
    setPage(1);
    setSearchQuery(nextQuery);
  };

  const handleReset = () => {
    setSearchInput('');
    setSearchQuery('');
    setCategoryFilter('all');
    setStatusFilter('1');
    setPage(1);
  };

  const openCreateModal = () => {
    setFormState({ ...EMPTY_FORM, status: '1' });
    setCreateOpen(true);
  };

  const openEditModal = useCallback((pkg: PackageType) => {
    setEditTarget(pkg);
    setReview(undefined);
    setFormState({
      package_name: pkg.package_name || '',
      category: pkg.category || '',
      price: pkg.price != null ? String(Number(pkg.price)) : '',
      duration: pkg.duration != null ? String(pkg.duration) : '',
      level: pkg.level || '',
      priority: pkg.priority != null ? String(pkg.priority) : '',
      status: pkg.status === 0 ? '0' : '1',
      introduce: pkg.introduce || '',
      remarks: pkg.remarks || '',
    });
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creating) return;

    const packageName = formState.package_name.trim();
    const category = formState.category.trim();
    const price = formState.price.trim() === '' ? NaN : Number(formState.price);
    const duration = formState.duration.trim() === '' ? NaN : Number(formState.duration);
    const level = formState.level.trim();
    const priority = formState.priority.trim() === '' ? NaN : Number(formState.priority);

    if (
      !packageName ||
      !category ||
      Number.isNaN(price) ||
      Number.isNaN(duration) ||
      !level ||
      Number.isNaN(priority)
    ) {
      adminToast.warning('套餐名称、类型、价格、时长、等级和优先级不能为空');
      return;
    }
    if (
      price <= 0 ||
      !Number.isInteger(duration) ||
      duration <= 0 ||
      !Number.isInteger(priority) ||
      priority <= 0
    ) {
      adminToast.warning('价格必须大于 0，时长和优先级必须是正整数');
      return;
    }

    setCreating(true);
    try {
      const payload: CreatePackageRequest = {
        package_name: packageName,
        category,
        price,
        duration,
        level,
        priority,
        status: Number(formState.status) as 0 | 1,
        introduce: formState.introduce || undefined,
        remarks: formState.remarks || undefined,
      };
      const resp = await adminApiService.createPackage(payload);
      if (resp.code === 20000) {
        adminToast.success('创建套餐成功');
        setCreateOpen(false);
        setFormState(EMPTY_FORM);
        await invalidatePackages();
      } else {
        adminToast.error(resp.msg || '创建套餐失败');
      }
    } catch {
      adminToast.error('创建套餐失败');
    } finally {
      setCreating(false);
    }
  };

  const handleEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget || editing) return;

    const priceVal = formState.price.trim() === '' ? undefined : Number(formState.price);
    const durationVal = formState.duration.trim() === '' ? undefined : Number(formState.duration);
    const priorityVal = formState.priority.trim() === '' ? undefined : Number(formState.priority);

    if (
      (priceVal !== undefined && (Number.isNaN(priceVal) || priceVal < 0)) ||
      (durationVal !== undefined && (!Number.isInteger(durationVal) || durationVal < 1)) ||
      (priorityVal !== undefined && (!Number.isInteger(priorityVal) || priorityVal < 0))
    ) {
      adminToast.warning('请检查价格、时长和优先级格式');
      return;
    }

    setEditing(true);
    try {
      const updateData: UpdatePackageRequest = {
        id: editTarget.id,
        package_name: formState.package_name,
        category: formState.category || undefined,
        price: priceVal,
        duration: durationVal,
        level: formState.level || undefined,
        priority: priorityVal,
        introduce: formState.introduce,
        remarks: formState.remarks,
        status: Number(formState.status) as 0 | 1,
      };

      let impactToken = review?.impact_token;
      if (
        !review &&
        updateData.price !== undefined &&
        Number(updateData.price) !== Number(editTarget.price)
      ) {
        const preview = await adminApiService.updatePackage({ ...updateData, preview_only: true });
        const previewData = preview.data as ImpactPreview | undefined;
        if (
          preview.code !== 20000 ||
          !previewData?.impact_token ||
          !Array.isArray(previewData.impacts)
        ) {
          adminToast.error(preview.msg || '未获取到调价预览，请刷新后重试');
          return;
        }
        if (previewData.impacts.length > 0) {
          setReview(previewData);
          return;
        }
        impactToken = previewData.impact_token;
      }

      const resp = await adminApiService.updatePackage({
        ...updateData,
        ...(impactToken ? { impact_token: impactToken } : {}),
      });
      if (resp.code === 20000) {
        adminToast.success('更新套餐成功');
        setEditTarget(null);
        setReview(undefined);
        setFormState(EMPTY_FORM);
        await invalidatePackages();
      } else {
        setReview(undefined);
        adminToast.error(resp.msg || '更新套餐失败');
      }
    } catch {
      adminToast.error('更新套餐失败');
    } finally {
      setEditing(false);
    }
  };

  const handleStatusChange = useCallback(
    async (pkg: PackageType, nextStatus: 0 | 1) => {
      if (pkg.status === nextStatus || statusUpdatingId !== null) return;
      setStatusUpdatingId(pkg.id);
      try {
        const resp = await adminApiService.updatePackage({ id: pkg.id, status: nextStatus });
        if (resp.code !== 20000) {
          adminToast.error(resp.msg || `${nextStatus === 1 ? '上架' : '下架'}套餐失败`);
          return;
        }
        adminToast.success(`套餐已${nextStatus === 1 ? '上架' : '下架'}`);
        await invalidatePackages();
      } catch {
        adminToast.error(`${nextStatus === 1 ? '上架' : '下架'}套餐失败`);
      } finally {
        setStatusUpdatingId(null);
      }
    },
    [invalidatePackages, statusUpdatingId],
  );

  const openDeleteConfirm = useCallback(
    (pkg: PackageType) => {
      setConfirmReq({
        title: '确认删除套餐',
        danger: true,
        confirmLabel: '确认删除',
        description: `确定要删除套餐「${pkg.package_name}」（#${pkg.id}）吗？\n\n删除后将无法恢复，请谨慎操作。`,
        onConfirm: async () => {
          try {
            const resp = await adminApiService.deletePackage(pkg.id);
            if (resp.code === 20000) {
              adminToast.success('删除套餐成功');
              await invalidatePackages();
            } else {
              adminToast.error(resp.msg || '删除套餐失败');
            }
          } catch {
            adminToast.error('删除套餐失败');
          }
        },
      });
    },
    [invalidatePackages],
  );

  const categoryFormItems = useMemo(() => {
    const base = CATEGORY_FORM_OPTIONS.map((o) => ({ key: o.key as string, label: o.label as string }));
    if (formState.category && !base.some((o) => o.key === formState.category)) {
      base.push({ key: formState.category, label: formState.category });
    }
    return base;
  }, [formState.category]);

  const levelFormItems = useMemo(() => {
    const base = LEVEL_OPTIONS.map((o) => ({ key: o.key as string, label: o.label as string }));
    if (formState.level && !base.some((o) => o.key === formState.level)) {
      base.push({ key: formState.level, label: formState.level });
    }
    return base;
  }, [formState.level]);

  const columns = useMemo<ColumnDef<PackageType, unknown>[]>(
    () => [
      {
        id: 'id',
        header: 'ID',
        size: 84,
        enableSorting: true,
        accessorKey: 'id',
        meta: { label: 'ID' } as AdminColumnMeta,
        cell: ({ row }) => (
          <span className="font-mono text-[13px] text-[var(--a-fg-muted)]">#{row.original.id}</span>
        ),
      },
      {
        id: 'package',
        header: '套餐信息',
        size: 240,
        enableSorting: false,
        enableHiding: false,
        meta: { label: '套餐信息' } as AdminColumnMeta,
        cell: ({ row }) => {
          const pkg = row.original;
          return (
            <div className="min-w-[180px] max-w-[260px]">
              <div className="truncate text-[14px] font-medium text-[var(--a-fg)]" title={pkg.package_name}>
                {pkg.package_name}
              </div>
              <div className="mt-0.5 truncate text-[12.5px] text-[var(--a-fg-muted)]">
                {pkg.category}
              </div>
            </div>
          );
        },
      },
      {
        id: 'price',
        header: '价格',
        size: 112,
        enableSorting: true,
        accessorFn: (row) => Number(row.price) || 0,
        meta: { align: 'right', label: '价格' } as AdminColumnMeta,
        cell: ({ row }) => (
          <span className="whitespace-nowrap font-sans text-[14px] font-medium tabular-nums text-[var(--a-success)]">
            ¥{row.original.price}
          </span>
        ),
      },
      {
        id: 'duration',
        header: '时长',
        size: 100,
        enableSorting: true,
        accessorKey: 'duration',
        meta: { align: 'right', label: '时长' } as AdminColumnMeta,
        cell: ({ row }) => (
          <span className="inline-flex items-center justify-end gap-1 whitespace-nowrap font-sans text-[13px] tabular-nums text-[var(--a-fg-muted)]">
            <Clock className="h-3.5 w-3.5 shrink-0" />
            {row.original.duration} 天
          </span>
        ),
      },
      {
        id: 'level',
        header: '等级',
        size: 104,
        enableSorting: false,
        meta: { label: '等级' } as AdminColumnMeta,
        cell: ({ row }) => (
          <Badge tone={levelBadgeTone(row.original.level)}>{row.original.level}</Badge>
        ),
      },
      {
        id: 'priority',
        header: '优先级',
        size: 92,
        enableSorting: true,
        accessorKey: 'priority',
        meta: { align: 'right', label: '优先级' } as AdminColumnMeta,
        cell: ({ row }) => (
          <Badge tone="neutral" className="font-sans tabular-nums">
            {row.original.priority}
          </Badge>
        ),
      },
      {
        id: 'status',
        header: '状态',
        size: 132,
        enableSorting: false,
        meta: { label: '状态' } as AdminColumnMeta,
        cell: ({ row }) => {
          const pkg = row.original;
          const isUpdating = statusUpdatingId === pkg.id;
          return (
            <div
              className="inline-flex items-center gap-2 whitespace-nowrap"
              onClick={(e) => e.stopPropagation()}
              onDoubleClick={(e) => e.stopPropagation()}
            >
              <Switch
                checked={pkg.status === 1}
                disabled={!canUpdate || statusUpdatingId !== null}
                onCheckedChange={(checked) => void handleStatusChange(pkg, checked ? 1 : 0)}
                aria-label={`${pkg.package_name}${pkg.status === 1 ? '下架' : '上架'}`}
              />
              <span
                className={
                  pkg.status === 1
                    ? 'text-[12.5px] font-medium text-[var(--a-success)]'
                    : 'text-[12.5px] text-[var(--a-fg-muted)]'
                }
              >
                {isUpdating ? '更新中' : pkg.status === 1 ? '已上架' : '已下架'}
              </span>
            </div>
          );
        },
      },
      {
        id: 'remarks',
        header: '备注',
        size: 180,
        enableSorting: false,
        meta: { label: '备注' } as AdminColumnMeta,
        cell: ({ row }) => (
          <div
            className="max-w-[180px] truncate text-[13px] text-[var(--a-fg-muted)]"
            title={row.original.remarks || ''}
          >
            {row.original.remarks || '—'}
          </div>
        ),
      },
      {
        id: 'actions',
        header: '操作',
        size: 112,
        enableSorting: false,
        enableHiding: false,
        meta: { align: 'right', stickyRight: true, label: '操作' } as AdminColumnMeta,
        cell: ({ row }) => {
          const pkg = row.original;
          return (
            <div
              className="inline-flex items-center justify-end gap-1.5 whitespace-nowrap"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={() => setViewTarget(pkg)}
                className="inline-flex h-7 items-center rounded-md border border-[var(--a-border)] bg-[var(--a-surface)] px-2.5 text-xs font-medium text-[var(--a-fg)] transition-colors hover:border-[var(--a-border-strong)] hover:bg-[var(--a-surface-subtle)]"
              >
                详情
              </button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    aria-label={`套餐 #${pkg.id} 更多操作`}
                    className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[var(--a-fg-muted)] transition-colors hover:bg-[var(--a-surface-hover)] hover:text-[var(--a-fg)]"
                  >
                    <MoreHorizontal className="h-4 w-4" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onSelect={() => setViewTarget(pkg)}>
                    <Eye className="h-3.5 w-3.5 text-[var(--a-fg-muted)]" />
                    查看详情
                  </DropdownMenuItem>
                  <DropdownMenuItem disabled={!canUpdate} onSelect={() => openEditModal(pkg)}>
                    <Edit className="h-3.5 w-3.5 text-[var(--a-fg-muted)]" />
                    编辑套餐
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem danger disabled={!canDelete} onSelect={() => openDeleteConfirm(pkg)}>
                    <Trash2 className="h-3.5 w-3.5" />
                    删除套餐
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          );
        },
      },
    ],
    [canDelete, canUpdate, handleStatusChange, openDeleteConfirm, openEditModal, statusUpdatingId],
  );

  const hasFilters = Boolean(
    searchInput.trim() ||
      searchQuery.trim() ||
      categoryFilter !== 'all' ||
      statusFilter !== '1',
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        title="套餐管理"
        count={total}
        description="维护会员套餐、定价、权益与可用状态"
        actions={
          canCreate && (
            <Button variant="primary" size="sm" onClick={openCreateModal}>
              <Plus className="h-3.5 w-3.5" />
              添加套餐
            </Button>
          )
        }
      />

      <FilterBar className="justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <div className="w-full sm:w-64">
            <Input
              id="packages-search-input"
              name="q"
              aria-label="搜索套餐名称"
              placeholder="搜索套餐名称…"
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
                      setPage(1);
                    }}
                    className="rounded p-0.5 text-[var(--a-fg-muted)] hover:text-[var(--a-fg)]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                ) : undefined
              }
            />
          </div>

          <div className="w-[calc(50%-0.25rem)] sm:w-36">
            <Select
              value={categoryFilter}
              onValueChange={(val) => {
                setCategoryFilter(val);
                setPage(1);
              }}
            >
              <SelectTrigger aria-label="按套餐类型筛选">
                <SelectValue placeholder="选择类型" />
              </SelectTrigger>
              <SelectContent>
                {CATEGORY_FILTER_OPTIONS.map((opt) => (
                  <SelectItem key={opt.key} value={opt.key}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="w-[calc(50%-0.25rem)] sm:w-32">
            <Select
              value={statusFilter}
              onValueChange={(val) => {
                setStatusFilter(val);
                setPage(1);
              }}
            >
              <SelectTrigger aria-label="按套餐状态筛选">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="1">已上架</SelectItem>
                <SelectItem value="0">已下架</SelectItem>
                <SelectItem value="all">全部状态</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <Button variant="secondary" size="sm" onClick={handleSearch}>
            搜索
          </Button>

          {hasFilters && (
            <Button variant="ghost" size="sm" onClick={handleReset}>
              <RotateCcw className="h-3.5 w-3.5" />
              重置
            </Button>
          )}
        </div>

        <Button
          variant="outline"
          size="icon"
          aria-label="刷新套餐列表"
          title="刷新套餐列表"
          onClick={() => void refetch()}
          disabled={isFetching}
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} />
        </Button>
      </FilterBar>

      <DataTable
        columns={columns}
        data={packages}
        highlightQuery={searchQuery}
        loading={isLoading || isFetching}
        error={packagesError instanceof Error ? packagesError.message : ''}
        onRetry={() => void refetch()}
        emptyTitle="暂无套餐数据"
        emptyDescription="可尝试调整筛选条件或点击右上角添加新套餐。"
        heightMode="viewport"
        enableSorting
        enableColumnVisibility
        columnVisibilityStorageKey="star_admin_packages_columns_v1"
        getRowId={(row) => String(row.id)}
        onRowDoubleClick={(pkg) => {
          if (canUpdate) openEditModal(pkg);
          else setViewTarget(pkg);
        }}
        page={page}
        pageSize={pageSize}
        total={total}
        pageSizeOptions={[10, 20, 50, 100, 1000]}
        onPageChange={setPage}
        onPageSizeChange={(nextSize) => {
          setPageSize(nextSize);
          setPage(1);
        }}
      />

      {/* 创建套餐弹窗 */}
      <Dialog open={createOpen} onOpenChange={(open) => !creating && setCreateOpen(open)}>
        <DialogContent size="lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Gift className="h-4 w-4 text-[var(--a-primary-text)]" />
              添加套餐
            </DialogTitle>
            <DialogDescription>填写套餐基础信息、定价与权益配置，创建后可随时上下架。</DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => void handleCreate(e)} noValidate>
            <DialogBody className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <FormField htmlFor="create-pkg-name" label="套餐名称" required>
                  <Input
                    id="create-pkg-name"
                    placeholder="请输入套餐名称"
                    value={formState.package_name}
                    onChange={(e) => setFormState((prev) => ({ ...prev, package_name: e.target.value }))}
                  />
                </FormField>

                <FormField label="套餐类型" required>
                  <Select
                    value={formState.category || undefined}
                    onValueChange={(val) => setFormState((prev) => ({ ...prev, category: val }))}
                  >
                    <SelectTrigger aria-label="套餐类型">
                      <SelectValue placeholder="选择套餐类型" />
                    </SelectTrigger>
                    <SelectContent>
                      {CATEGORY_FORM_OPTIONS.map((opt) => (
                        <SelectItem key={opt.key} value={opt.key}>
                          {opt.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </FormField>

                <FormField htmlFor="create-pkg-price" label="套餐价格（元）" required>
                  <Input
                    id="create-pkg-price"
                    type="number"
                    min="0.01"
                    step="0.01"
                    placeholder="请输入价格（元）"
                    className="font-sans tabular-nums"
                    value={formState.price}
                    onChange={(e) => setFormState((prev) => ({ ...prev, price: e.target.value }))}
                  />
                </FormField>

                <FormField htmlFor="create-pkg-duration" label="套餐时长（天）" required>
                  <Input
                    id="create-pkg-duration"
                    type="number"
                    min="1"
                    step="1"
                    placeholder="请输入时长（天）"
                    className="font-sans tabular-nums"
                    value={formState.duration}
                    onChange={(e) => setFormState((prev) => ({ ...prev, duration: e.target.value }))}
                  />
                </FormField>

                <FormField label="套餐等级" required>
                  <Select
                    value={formState.level || undefined}
                    onValueChange={(val) => setFormState((prev) => ({ ...prev, level: val }))}
                  >
                    <SelectTrigger aria-label="套餐等级">
                      <SelectValue placeholder="选择套餐等级" />
                    </SelectTrigger>
                    <SelectContent>
                      {LEVEL_OPTIONS.map((opt) => (
                        <SelectItem key={opt.key} value={opt.key}>
                          {opt.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </FormField>

                <FormField
                  htmlFor="create-pkg-priority"
                  label="优先级"
                  required
                  hint="正整数，数字越大越靠前"
                >
                  <Input
                    id="create-pkg-priority"
                    type="number"
                    min="1"
                    step="1"
                    placeholder="请输入优先级"
                    className="font-sans tabular-nums"
                    value={formState.priority}
                    onChange={(e) => setFormState((prev) => ({ ...prev, priority: e.target.value }))}
                  />
                </FormField>

                <FormField label="状态">
                  <Select
                    value={formState.status}
                    onValueChange={(val) =>
                      setFormState((prev) => ({ ...prev, status: val === '0' ? '0' : '1' }))
                    }
                  >
                    <SelectTrigger aria-label="套餐状态">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="1">上架</SelectItem>
                      <SelectItem value="0">下架</SelectItem>
                    </SelectContent>
                  </Select>
                </FormField>
              </div>

              <FormField htmlFor="create-pkg-introduce" label="套餐介绍">
                <Textarea
                  id="create-pkg-introduce"
                  rows={3}
                  placeholder="请输入套餐介绍（可选）"
                  value={formState.introduce}
                  onChange={(e) => setFormState((prev) => ({ ...prev, introduce: e.target.value }))}
                />
              </FormField>

              <FormField htmlFor="create-pkg-remarks" label="备注">
                <Textarea
                  id="create-pkg-remarks"
                  rows={2}
                  placeholder="请输入备注信息（可选）"
                  value={formState.remarks}
                  onChange={(e) => setFormState((prev) => ({ ...prev, remarks: e.target.value }))}
                />
              </FormField>
            </DialogBody>
            <DialogFooter>
              <Button variant="ghost" disabled={creating} onClick={() => setCreateOpen(false)}>
                取消
              </Button>
              <Button type="submit" variant="primary" loading={creating}>
                创建
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* 编辑套餐弹窗（含调价影响预览二段确认） */}
      <Dialog
        open={editTarget !== null}
        onOpenChange={(open) => {
          if (!open && !editing) {
            setEditTarget(null);
            setReview(undefined);
          }
        }}
      >
        <DialogContent size="lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Edit className="h-4 w-4 text-[var(--a-primary-text)]" />
              {review ? '确认售价与收益变更' : '编辑套餐'}
            </DialogTitle>
            {editTarget && (
              <DialogDescription className="font-sans tabular-nums">
                {review
                  ? `${editTarget.package_name} · 参考价 ¥${editTarget.price} → ¥${formState.price}`
                  : `套餐 #${editTarget.id} · ${editTarget.package_name}`}
              </DialogDescription>
            )}
          </DialogHeader>
          <form onSubmit={(e) => void handleEdit(e)} noValidate>
            <DialogBody className="space-y-4">
              {review ? (
                <PriceImpactSummary {...review} />
              ) : (
                <>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <FormField htmlFor="edit-pkg-name" label="套餐名称">
                      <Input
                        id="edit-pkg-name"
                        placeholder="请输入套餐名称"
                        value={formState.package_name}
                        onChange={(e) =>
                          setFormState((prev) => ({ ...prev, package_name: e.target.value }))
                        }
                      />
                    </FormField>

                    <FormField label="套餐类型">
                      <Select
                        value={formState.category || undefined}
                        onValueChange={(val) => setFormState((prev) => ({ ...prev, category: val }))}
                      >
                        <SelectTrigger aria-label="套餐类型">
                          <SelectValue placeholder="选择套餐类型" />
                        </SelectTrigger>
                        <SelectContent>
                          {categoryFormItems.map((opt) => (
                            <SelectItem key={opt.key} value={opt.key}>
                              {opt.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </FormField>

                    <FormField htmlFor="edit-pkg-price" label="套餐价格（元）">
                      <Input
                        id="edit-pkg-price"
                        type="number"
                        min="0"
                        step="0.01"
                        placeholder="请输入价格（元）"
                        className="font-sans tabular-nums"
                        value={formState.price}
                        onChange={(e) => setFormState((prev) => ({ ...prev, price: e.target.value }))}
                      />
                    </FormField>

                    <FormField htmlFor="edit-pkg-duration" label="套餐时长（天）">
                      <Input
                        id="edit-pkg-duration"
                        type="number"
                        min="1"
                        step="1"
                        placeholder="请输入时长（天）"
                        className="font-sans tabular-nums"
                        value={formState.duration}
                        onChange={(e) =>
                          setFormState((prev) => ({ ...prev, duration: e.target.value }))
                        }
                      />
                    </FormField>

                    <FormField label="套餐等级">
                      <Select
                        value={formState.level || undefined}
                        onValueChange={(val) => setFormState((prev) => ({ ...prev, level: val }))}
                      >
                        <SelectTrigger aria-label="套餐等级">
                          <SelectValue placeholder="选择套餐等级" />
                        </SelectTrigger>
                        <SelectContent>
                          {levelFormItems.map((opt) => (
                            <SelectItem key={opt.key} value={opt.key}>
                              {opt.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </FormField>

                    <FormField htmlFor="edit-pkg-priority" label="优先级">
                      <Input
                        id="edit-pkg-priority"
                        type="number"
                        min="0"
                        step="1"
                        placeholder="请输入优先级"
                        className="font-sans tabular-nums"
                        value={formState.priority}
                        onChange={(e) =>
                          setFormState((prev) => ({ ...prev, priority: e.target.value }))
                        }
                      />
                    </FormField>

                    <FormField
                      label="上架状态"
                      hint="下架后用户端不可购买或兑换该套餐，历史订单和套餐记录不受影响。"
                      className="sm:col-span-2"
                    >
                      <Select
                        value={formState.status}
                        onValueChange={(val) =>
                          setFormState((prev) => ({ ...prev, status: val === '0' ? '0' : '1' }))
                        }
                      >
                        <SelectTrigger aria-label="上架状态">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="1">上架</SelectItem>
                          <SelectItem value="0">下架</SelectItem>
                        </SelectContent>
                      </Select>
                    </FormField>
                  </div>

                  <FormField htmlFor="edit-pkg-introduce" label="套餐介绍">
                    <Textarea
                      id="edit-pkg-introduce"
                      rows={3}
                      placeholder="请输入套餐介绍"
                      value={formState.introduce}
                      onChange={(e) =>
                        setFormState((prev) => ({ ...prev, introduce: e.target.value }))
                      }
                    />
                  </FormField>

                  <FormField htmlFor="edit-pkg-remarks" label="备注">
                    <Textarea
                      id="edit-pkg-remarks"
                      rows={2}
                      placeholder="请输入备注信息"
                      value={formState.remarks}
                      onChange={(e) => setFormState((prev) => ({ ...prev, remarks: e.target.value }))}
                    />
                  </FormField>
                </>
              )}
            </DialogBody>
            <DialogFooter>
              <Button
                variant="ghost"
                disabled={editing}
                onClick={() => {
                  if (review) {
                    setReview(undefined);
                  } else {
                    setEditTarget(null);
                  }
                }}
              >
                {review ? '返回修改' : '取消'}
              </Button>
              <Button type="submit" variant="primary" loading={editing}>
                {review ? '确认修改并同步' : '保存'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* 查看套餐详情弹窗 */}
      <Dialog open={viewTarget !== null} onOpenChange={(open) => !open && setViewTarget(null)}>
        <DialogContent size="lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Eye className="h-4 w-4 text-[var(--a-primary-text)]" />
              套餐详情
            </DialogTitle>
            {viewTarget && (
              <DialogDescription>
                {viewTarget.package_name} · <span className="font-mono">#{viewTarget.id}</span>
              </DialogDescription>
            )}
          </DialogHeader>
          <DialogBody className="space-y-4">
            {viewTarget && (
              <>
                <InfoGrid
                  items={[
                    { label: '套餐 ID', value: `#${viewTarget.id}`, mono: true },
                    { label: '套餐名称', value: viewTarget.package_name },
                    { label: '套餐类型', value: viewTarget.category },
                    {
                      label: '价格',
                      value: (
                        <span className="font-sans font-semibold tabular-nums text-[var(--a-success)]">
                          ¥{viewTarget.price}
                        </span>
                      ),
                    },
                    {
                      label: '时长',
                      value: (
                        <span className="font-sans tabular-nums">{viewTarget.duration} 天</span>
                      ),
                    },
                    {
                      label: '等级',
                      value: <Badge tone={levelBadgeTone(viewTarget.level)}>{viewTarget.level}</Badge>,
                    },
                    {
                      label: '优先级',
                      value: <span className="font-sans tabular-nums">{viewTarget.priority}</span>,
                    },
                    {
                      label: '状态',
                      value: (
                        <Badge tone={viewTarget.status === 1 ? 'success' : 'danger'}>
                          {viewTarget.status === 1 ? '上架' : '下架'}
                        </Badge>
                      ),
                    },
                    ...(viewTarget.created_at
                      ? [
                          {
                            label: '创建时间',
                            value: (
                              <span className="font-sans tabular-nums">
                                {dayjs(viewTarget.created_at).format('YYYY-MM-DD HH:mm:ss')}
                              </span>
                            ),
                          },
                        ]
                      : []),
                    ...(viewTarget.updated_at
                      ? [
                          {
                            label: '更新时间',
                            value: (
                              <span className="font-sans tabular-nums">
                                {dayjs(viewTarget.updated_at).format('YYYY-MM-DD HH:mm:ss')}
                              </span>
                            ),
                          },
                        ]
                      : []),
                  ]}
                />

                {viewTarget.introduce && (
                  <Alert tone="info" title="套餐介绍">
                    <span className="whitespace-pre-wrap break-words">{viewTarget.introduce}</span>
                  </Alert>
                )}

                {viewTarget.remarks && (
                  <div className="rounded-xl border border-[var(--a-border)] bg-[var(--a-surface-subtle)] px-3.5 py-3 text-[13px]">
                    <div className="font-semibold text-[var(--a-fg)]">备注</div>
                    <p className="mt-1 whitespace-pre-wrap break-words text-[var(--a-fg-muted)]">
                      {viewTarget.remarks}
                    </p>
                  </div>
                )}
              </>
            )}
          </DialogBody>
          <DialogFooter>
            {canUpdate && viewTarget && (
              <Button
                variant="outline"
                onClick={() => {
                  const target = viewTarget;
                  setViewTarget(null);
                  openEditModal(target);
                }}
              >
                <Edit className="h-3.5 w-3.5" />
                编辑
              </Button>
            )}
            <Button variant="primary" onClick={() => setViewTarget(null)}>
              关闭
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog request={confirmReq} onClose={() => setConfirmReq(null)} />
    </div>
  );
};

export default PackagesManagePage;
