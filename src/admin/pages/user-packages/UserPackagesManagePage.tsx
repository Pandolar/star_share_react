import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import dayjs from 'dayjs';
import {
  ExternalLink,
  Eye,
  MoreHorizontal,
  Pencil,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import adminApiService from '../../../services/adminApi';
import type {
  AdminUserSummary,
  Package as PackageType,
  UserPackage,
  UserPackageQueryParams,
} from '../../../types/admin';
import { useAdminAuth } from '../../../contexts/AdminAuthContext';
import {
  DataTable,
  ExactSearchPopover,
  FilterBar,
  FormField,
  InfoGrid,
  PackageIdentityCell,
  PageHeader,
  UserIdentityCell,
  type AdminColumnMeta,
} from '../../components';
import {
  adminToast,
  Alert,
  Badge,
  Button,
  ConfirmDialog,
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
  StatusDot,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
  type BadgeProps,
  type ConfirmRequest,
} from '../../ui';

const WAY_LABELS: Record<string, string> = {
  purchase: '购买',
  exchange: 'CDK兑换',
  other: '其他',
};

const STATUS_FILTER_OPTIONS = [
  { key: 'all', label: '全部状态' },
  { key: 'active', label: '有效' },
  { key: 'frozen', label: '冻结' },
  { key: 'expired', label: '过期' },
] as const;

function formatRemainingDuration(duration?: number | null): string {
  if (!duration) return '—';
  const hours = Math.floor(duration / 60);
  const minutes = duration % 60;
  if (hours > 0) {
    return `${hours}小时${minutes}分钟`;
  }
  return `${minutes}分钟`;
}

function renderStatusBadge(status: string): React.ReactNode {
  const toneMap: Record<string, BadgeProps['tone']> = {
    active: 'success',
    frozen: 'warning',
    expired: 'danger',
  };
  const labelMap: Record<string, string> = {
    active: '有效',
    frozen: '冻结',
    expired: '过期',
  };
  return <Badge tone={toneMap[status] || 'neutral'}>{labelMap[status] || status}</Badge>;
}

function renderOrderStatusBadge(status: 'pending' | 'paid' | 'failed'): React.ReactNode {
  const config: Record<'pending' | 'paid' | 'failed', { label: string; tone: BadgeProps['tone'] }> = {
    pending: { label: '待支付', tone: 'warning' },
    paid: { label: '已支付', tone: 'success' },
    failed: { label: '支付失败', tone: 'danger' },
  };
  return <Badge tone={config[status].tone}>{config[status].label}</Badge>;
}

interface UserSummaryCardProps {
  user?: AdminUserSummary | null;
  userId: number;
  canSearchUsers: boolean;
  onRequestJumpToUser: (email: string) => void;
}

const UserSummaryCard: React.FC<UserSummaryCardProps> = ({
  user,
  userId,
  canSearchUsers,
  onRequestJumpToUser,
}) => {
  const email = user?.email?.trim() || '';
  const primary = user?.username || user?.email || `用户 #${userId}`;
  const statusLabel = user ? (user.status === 1 ? '正常' : '已禁用') : '信息缺失';
  const statusTone: 'success' | 'danger' | 'neutral' = user
    ? user.status === 1
      ? 'success'
      : 'danger'
    : 'neutral';

  const triggerJump = () => {
    if (!canSearchUsers) return;
    if (!email) {
      adminToast.warning('该用户未填写邮箱，无法按邮箱搜索');
      return;
    }
    onRequestJumpToUser(email);
  };

  return (
    <div
      className={`inline-flex min-w-0 max-w-[260px] rounded-lg px-1 py-0.5 ${
        canSearchUsers ? 'cursor-pointer transition-colors hover:bg-[var(--a-surface-hover)]' : ''
      }`}
      role={canSearchUsers ? 'button' : undefined}
      tabIndex={canSearchUsers ? 0 : undefined}
      title={canSearchUsers ? `双击前往用户管理搜索 ${email || primary}` : undefined}
      aria-label={canSearchUsers ? `双击在用户管理中搜索 ${email || primary}` : undefined}
      onKeyDown={(event) => {
        if (canSearchUsers && (event.key === 'Enter' || event.key === ' ')) {
          event.preventDefault();
          event.stopPropagation();
          triggerJump();
        }
      }}
      onDoubleClick={(event) => {
        event.stopPropagation();
        triggerJump();
      }}
    >
      <UserIdentityCell
        userId={userId}
        username={user?.username}
        email={user?.email}
        tel={user?.tel}
        extraMeta={
          <StatusDot tone={statusTone} className="text-[11px] text-[var(--a-fg-subtle)]">
            {statusLabel}
          </StatusDot>
        }
      />
    </div>
  );
};

const LongTextCell: React.FC<{ value?: string | null }> = ({ value }) => {
  const text = String(value || '').trim();
  if (!text) return <span className="text-[var(--a-fg-subtle)]">—</span>;

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <p
          className="line-clamp-2 max-w-[200px] min-w-0 cursor-help whitespace-pre-wrap break-all text-[13px] text-[var(--a-fg-muted)]"
          title={text}
        >
          {text}
        </p>
      </TooltipTrigger>
      <TooltipContent
        side="top"
        align="start"
        className="max-h-64 w-80 max-w-[90vw] overflow-y-auto whitespace-pre-wrap break-words p-2.5 text-left font-normal leading-relaxed"
        style={{
          backgroundColor: 'var(--a-surface)',
          color: 'var(--a-fg)',
          borderColor: 'var(--a-border)',
        }}
      >
        {text}
      </TooltipContent>
    </Tooltip>
  );
};

/**
 * 用户套餐记录管理页面
 * 提供用户套餐记录的查询、详情查看、编辑与删除功能
 */
const UserPackagesManagePage: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { can } = useAdminAuth();
  const canEdit = can('user_package.update');
  const canDelete = can('user_package.delete');
  const canReadUsers = can('user.read');

  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [exactDraft, setExactDraft] = useState<Record<string, string>>({});
  const [exactFilters, setExactFilters] = useState<Record<string, string>>({});
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  const [viewTarget, setViewTarget] = useState<UserPackage | null>(null);
  const [editTarget, setEditTarget] = useState<UserPackage | null>(null);
  const [editPackageId, setEditPackageId] = useState('');
  const [editStatus, setEditStatus] = useState<'active' | 'frozen' | 'expired'>('active');
  const [editCreatedAt, setEditCreatedAt] = useState('');
  const [editRemainingDuration, setEditRemainingDuration] = useState('');
  const [editRemarks, setEditRemarks] = useState('');
  const [editSaving, setEditSaving] = useState(false);
  const [confirmReq, setConfirmReq] = useState<ConfirmRequest | null>(null);

  const queryParams: UserPackageQueryParams = useMemo(() => {
    const params: UserPackageQueryParams = {
      current_page: page,
      page_size: pageSize,
    };
    if (searchQuery.trim()) {
      params.querystring = searchQuery.trim();
    }
    if (statusFilter !== 'all') {
      params.status = statusFilter as 'active' | 'frozen' | 'expired';
    }
    if (exactFilters.id) params.id = Number(exactFilters.id);
    if (exactFilters.user_id) params.user_id = Number(exactFilters.user_id);
    if (exactFilters.email) params.email = exactFilters.email;
    if (exactFilters.package_id) params.package_id = Number(exactFilters.package_id);
    if (exactFilters.order_id) params.order_id = exactFilters.order_id;
    return params;
  }, [page, pageSize, searchQuery, statusFilter, exactFilters]);

  const {
    data: recordsResult,
    isLoading,
    isFetching,
    error: recordsError,
    refetch,
  } = useQuery({
    queryKey: ['admin', 'user-packages', 'list', queryParams],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const resp = await adminApiService.getUserPackages(queryParams);
      if (resp.code !== 20000) throw new Error(resp.msg || '获取用户套餐记录失败');
      return {
        rows: Array.isArray(resp.data) ? resp.data : [],
        total: Number(resp.total) || 0,
      };
    },
  });

  const userPackages = useMemo(() => recordsResult?.rows ?? [], [recordsResult]);
  const total = recordsResult?.total ?? 0;

  useEffect(() => {
    const maxPage = Math.max(1, Math.ceil(total / pageSize));
    if (total > 0 && page > maxPage) setPage(maxPage);
  }, [total, pageSize, page]);

  // 编辑弹窗需要套餐候选，仅在首次打开编辑时加载并缓存
  const { data: packageOptions = [], isLoading: packageOptionsLoading } = useQuery<PackageType[]>({
    queryKey: ['admin', 'packages', 'all-options'],
    enabled: editTarget !== null,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const resp = await adminApiService.getPackages({ page_size: 1000 });
      if (resp.code !== 20000) {
        adminToast.error(resp.msg || '获取套餐列表失败');
        return [];
      }
      return Array.isArray(resp.data) ? resp.data : [];
    },
  });

  const invalidateUserPackages = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: ['admin', 'user-packages'] });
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
    setStatusFilter('all');
    setExactDraft({});
    setExactFilters({});
    setPage(1);
  };

  const openRelatedOrder = useCallback(
    (orderId: string) => {
      navigate(`/star-admin/orders?query=${encodeURIComponent(orderId)}`);
    },
    [navigate],
  );

  const requestJumpToUser = useCallback(
    (email: string) => {
      setConfirmReq({
        title: '前往用户管理？',
        confirmLabel: '确认跳转',
        description: `将按邮箱 ${email} 精确搜索该用户。`,
        onConfirm: () => {
          navigate(`/star-admin/users?email=${encodeURIComponent(email)}`);
        },
      });
    },
    [navigate],
  );

  const openEditModal = useCallback((record: UserPackage) => {
    setEditTarget(record);
    setEditPackageId(String(record.package_id));
    setEditStatus(record.status);
    setEditCreatedAt(dayjs(record.created_at).format('YYYY-MM-DDTHH:mm'));
    setEditRemainingDuration(
      record.remaining_duration != null ? String(record.remaining_duration) : '',
    );
    setEditRemarks(record.remarks || '');
  }, []);

  const submitEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget || editSaving || !editPackageId) return;
    setEditSaving(true);
    try {
      const resp = await adminApiService.updateUserPackage({
        id: editTarget.id,
        package_id: Number(editPackageId),
        status: editStatus,
        created_at: editCreatedAt ? editCreatedAt.replace('T', ' ') : undefined,
        remaining_duration:
          editRemainingDuration.trim() === '' ? null : Number(editRemainingDuration),
        remarks: editRemarks,
      });
      if (resp.code !== 20000) throw new Error(resp.msg || '更新失败');
      adminToast.success('套餐记录已更新');
      setEditTarget(null);
      await invalidateUserPackages();
    } catch (err) {
      adminToast.error(err instanceof Error ? err.message : '更新套餐记录失败');
    } finally {
      setEditSaving(false);
    }
  };

  const openDeleteConfirm = useCallback(
    (record: UserPackage) => {
      const userLabel = record.user?.email || record.user_id;
      const pkgLabel = record.package?.package_name || `套餐 ${record.package_id}`;
      setConfirmReq({
        title: '删除套餐记录',
        danger: true,
        confirmLabel: '确认删除',
        description: `确定删除用户「${userLabel}」的套餐记录 #${record.id}（${pkgLabel}）吗？\n\n删除后该权益立即失效，订单记录不受影响，此操作无法撤销。`,
        onConfirm: async () => {
          try {
            const resp = await adminApiService.deleteUserPackage(record.id);
            if (resp.code !== 20000) throw new Error(resp.msg || '删除失败');
            adminToast.success('套餐记录已删除');
            await invalidateUserPackages();
          } catch (err) {
            adminToast.error(err instanceof Error ? err.message : '删除套餐记录失败');
          }
        },
      });
    },
    [invalidateUserPackages],
  );

  const editPackageSelectItems = useMemo(() => {
    const items = packageOptions.map((pkg) => ({
      id: String(pkg.id),
      label: `${pkg.package_name}（${pkg.level}） · #${pkg.id} · ${pkg.duration}天`,
    }));
    if (editTarget && editPackageId && !items.some((item) => item.id === editPackageId)) {
      const fallbackName = editTarget.package
        ? `${editTarget.package.package_name}（${editTarget.package.level}） · #${editTarget.package_id} · ${editTarget.package.duration}天`
        : `套餐 #${editTarget.package_id}`;
      items.unshift({ id: editPackageId, label: fallbackName });
    }
    return items;
  }, [editPackageId, editTarget, packageOptions]);

  const columns = useMemo<ColumnDef<UserPackage, unknown>[]>(
    () => [
      {
        id: 'record',
        header: '记录',
        size: 168,
        enableSorting: true,
        accessorKey: 'id',
        enableHiding: false,
        meta: { label: '记录' } as AdminColumnMeta,
        cell: ({ row }) => {
          const item = row.original;
          return (
            <div className="space-y-1">
              <div className="flex items-center gap-1.5">
                <span className="font-mono text-[13px] font-medium text-[var(--a-fg)]">
                  #{item.id}
                </span>
                <Badge tone="primary">
                  {WAY_LABELS[item.way || ''] || item.way || '未知来源'}
                </Badge>
              </div>
              <p
                className="font-sans text-[12px] tabular-nums text-[var(--a-fg-muted)]"
                title={dayjs(item.created_at).format('YYYY-MM-DD HH:mm:ss')}
              >
                {dayjs(item.created_at).format('YYYY-MM-DD HH:mm')}
              </p>
            </div>
          );
        },
      },
      {
        id: 'user',
        header: '用户',
        size: 250,
        enableSorting: false,
        meta: { label: '用户' } as AdminColumnMeta,
        cell: ({ row }) => (
          <UserSummaryCard
            user={row.original.user}
            userId={row.original.user_id}
            canSearchUsers={canReadUsers}
            onRequestJumpToUser={requestJumpToUser}
          />
        ),
      },
      {
        id: 'package',
        header: '套餐',
        size: 270,
        enableSorting: false,
        meta: { label: '套餐' } as AdminColumnMeta,
        cell: ({ row }) => (
          <PackageIdentityCell
            className="max-w-[270px]"
            packageInfo={row.original.package}
            packageId={row.original.package_id}
          />
        ),
      },
      {
        id: 'relatedOrder',
        header: '关联订单 / 交易号',
        size: 250,
        enableSorting: false,
        meta: { label: '关联订单 / 交易号' } as AdminColumnMeta,
        cell: ({ row }) => {
          const item = row.original;
          return (
            <div className="max-w-[240px] space-y-1">
              <p
                className="break-all font-mono text-[12.5px] font-medium text-[var(--a-fg)]"
                title={item.order_id || ''}
              >
                {item.order_id || '—'}
              </p>
              {item.related_order ? (
                <>
                  <p
                    className="break-all font-mono text-[11.5px] text-[var(--a-fg-muted)]"
                    title={item.related_order.trade_no || ''}
                  >
                    交易号：{item.related_order.trade_no || '渠道未返回'}
                  </p>
                  <div
                    className="flex items-center gap-1.5"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {renderOrderStatusBadge(item.related_order.status)}
                    <button
                      type="button"
                      aria-label={`在订单管理查看 ${item.order_id}`}
                      title="前往订单管理查看"
                      onClick={() =>
                        openRelatedOrder(item.order_id || item.related_order!.order_id)
                      }
                      className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--a-fg-muted)] transition-colors hover:bg-[var(--a-surface-hover)] hover:text-[var(--a-fg)]"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </>
              ) : (
                <p className="text-[11.5px] text-[var(--a-fg-subtle)]">无对应的订单管理记录</p>
              )}
            </div>
          );
        },
      },
      {
        id: 'status',
        header: '权益状态',
        size: 145,
        enableSorting: true,
        accessorKey: 'status',
        meta: { label: '权益状态' } as AdminColumnMeta,
        cell: ({ row }) => {
          const item = row.original;
          return (
            <div className="space-y-1">
              <div>{renderStatusBadge(item.status)}</div>
              <p className="font-sans text-[12px] tabular-nums text-[var(--a-fg-muted)]">
                {item.status === 'frozen'
                  ? `剩余 ${formatRemainingDuration(item.remaining_duration)}`
                  : item.status === 'active'
                    ? '权益生效中'
                    : '权益已结束'}
              </p>
            </div>
          );
        },
      },
      {
        id: 'remarks',
        header: '备注',
        size: 200,
        enableSorting: false,
        meta: { label: '备注' } as AdminColumnMeta,
        cell: ({ row }) => <LongTextCell value={row.original.remarks} />,
      },
      {
        id: 'actions',
        header: '操作',
        size: 112,
        enableSorting: false,
        enableHiding: false,
        meta: { align: 'right', stickyRight: true, label: '操作' } as AdminColumnMeta,
        cell: ({ row }) => {
          const item = row.original;
          return (
            <div
              className="inline-flex items-center justify-end gap-1.5 whitespace-nowrap"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                aria-label={`查看用户套餐记录 ${item.id}`}
                onClick={() => setViewTarget(item)}
                className="inline-flex h-7 items-center rounded-md border border-[var(--a-border)] bg-[var(--a-surface)] px-2.5 text-xs font-medium text-[var(--a-fg)] transition-colors hover:border-[var(--a-border-strong)] hover:bg-[var(--a-surface-subtle)]"
              >
                详情
              </button>
              {(canEdit || canDelete) && (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button
                      type="button"
                      aria-label={`套餐记录 #${item.id} 更多操作`}
                      className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[var(--a-fg-muted)] transition-colors hover:bg-[var(--a-surface-hover)] hover:text-[var(--a-fg)]"
                    >
                      <MoreHorizontal className="h-4 w-4" />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onSelect={() => setViewTarget(item)}>
                      <Eye className="h-3.5 w-3.5 text-[var(--a-fg-muted)]" />
                      查看详情
                    </DropdownMenuItem>
                    {canEdit && (
                      <DropdownMenuItem onSelect={() => openEditModal(item)}>
                        <Pencil className="h-3.5 w-3.5 text-[var(--a-fg-muted)]" />
                        编辑记录
                      </DropdownMenuItem>
                    )}
                    {canDelete && (
                      <>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem danger onSelect={() => openDeleteConfirm(item)}>
                          <Trash2 className="h-3.5 w-3.5" />
                          删除记录
                        </DropdownMenuItem>
                      </>
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
            </div>
          );
        },
      },
    ],
    [canDelete, canEdit, canReadUsers, openDeleteConfirm, openEditModal, openRelatedOrder, requestJumpToUser],
  );

  const hasFilters = Boolean(
    searchInput.trim() ||
      searchQuery.trim() ||
      statusFilter !== 'all' ||
      Object.values(exactFilters).some(Boolean),
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        title="用户套餐记录"
        count={total}
        description="查看用户套餐发放、消耗与状态变更记录"
      />

      <FilterBar className="justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <div className="w-full sm:w-72">
            <Input
              id="user-packages-search-input"
              name="q"
              aria-label="搜索用户ID、套餐ID或订单号"
              placeholder="搜索用户ID、套餐ID或订单号…"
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

          <div className="w-[calc(50%-0.25rem)] sm:w-32">
            <Select
              value={statusFilter}
              onValueChange={(val) => {
                setStatusFilter(val);
                setPage(1);
              }}
            >
              <SelectTrigger aria-label="按权益状态筛选">
                <SelectValue placeholder="选择状态" />
              </SelectTrigger>
              <SelectContent>
                {STATUS_FILTER_OPTIONS.map((opt) => (
                  <SelectItem key={opt.key} value={opt.key}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <ExactSearchPopover
            fields={[
              { key: 'id', label: '记录 ID', type: 'number', placeholder: '精确记录 ID' },
              { key: 'user_id', label: '用户 ID', type: 'number', placeholder: '精确用户 ID' },
              { key: 'email', label: '用户邮箱', type: 'email', placeholder: '完整邮箱地址' },
              { key: 'package_id', label: '套餐 ID', type: 'number', placeholder: '精确套餐 ID' },
              { key: 'order_id', label: '订单号', placeholder: '精确订单号' },
            ]}
            values={exactDraft}
            onChange={(key, value) => setExactDraft((prev) => ({ ...prev, [key]: value }))}
            onApply={() => {
              setExactFilters({ ...exactDraft });
              setPage(1);
            }}
            onClear={() => {
              setExactDraft({});
              setExactFilters({});
              setPage(1);
            }}
          />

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
          aria-label="刷新用户套餐记录"
          title="刷新用户套餐记录"
          onClick={() => void refetch()}
          disabled={isFetching}
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} />
        </Button>
      </FilterBar>

      <DataTable
        columns={columns}
        data={userPackages}
        highlightQuery={[searchQuery, ...Object.values(exactFilters)].filter(Boolean).join(' ')}
        loading={isLoading || isFetching}
        error={recordsError instanceof Error ? recordsError.message : ''}
        onRetry={() => void refetch()}
        emptyTitle="暂无用户套餐记录"
        emptyDescription="可尝试调整筛选条件或清空搜索关键词。"
        heightMode="viewport"
        enableSorting
        enableColumnVisibility
        columnVisibilityStorageKey="star_admin_user_packages_columns_v1"
        getRowId={(row) => String(row.id)}
        onRowDoubleClick={(record) => setViewTarget(record)}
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

      {/* 查看用户套餐详情弹窗 */}
      <Dialog open={viewTarget !== null} onOpenChange={(open) => !open && setViewTarget(null)}>
        <DialogContent size="lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Eye className="h-4 w-4 text-[var(--a-primary-text)]" />
              用户套餐详情
            </DialogTitle>
            {viewTarget && (
              <DialogDescription>
                记录 <span className="font-mono">#{viewTarget.id}</span> ·{' '}
                {WAY_LABELS[viewTarget.way || ''] || viewTarget.way || '未知来源'}
              </DialogDescription>
            )}
          </DialogHeader>
          <DialogBody className="space-y-4">
            {viewTarget && (
              <>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="rounded-xl border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-3">
                    <p className="mb-1.5 text-xs text-[var(--a-fg-subtle)]">用户</p>
                    <UserSummaryCard
                      user={viewTarget.user}
                      userId={viewTarget.user_id}
                      canSearchUsers={canReadUsers}
                      onRequestJumpToUser={requestJumpToUser}
                    />
                  </div>
                  <div className="rounded-xl border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-3">
                    <p className="mb-1.5 text-xs text-[var(--a-fg-subtle)]">套餐</p>
                    <PackageIdentityCell
                      packageInfo={viewTarget.package}
                      packageId={viewTarget.package_id}
                    />
                  </div>
                </div>

                <InfoGrid
                  items={[
                    {
                      label: '记录 / 获取方式',
                      value: (
                        <span>
                          <span className="font-mono">#{viewTarget.id}</span> ·{' '}
                          {WAY_LABELS[viewTarget.way || ''] || viewTarget.way || '—'}
                        </span>
                      ),
                    },
                    {
                      label: '权益状态',
                      value: (
                        <div className="mt-0.5 flex flex-wrap items-center gap-2">
                          {renderStatusBadge(viewTarget.status)}
                          <span className="font-sans text-xs tabular-nums text-[var(--a-fg-muted)]">
                            {formatRemainingDuration(viewTarget.remaining_duration)}
                          </span>
                        </div>
                      ),
                    },
                    {
                      label: '订单号',
                      value: viewTarget.order_id || '—',
                      mono: true,
                      fullWidth: true,
                    },
                    {
                      label: '交易号',
                      value: (
                        <div className="space-y-2">
                          <div className="break-all font-mono">
                            {viewTarget.related_order?.trade_no || '无对应订单或渠道未返回'}
                          </div>
                          {viewTarget.related_order && (
                            <div className="flex flex-wrap items-center gap-2">
                              {renderOrderStatusBadge(viewTarget.related_order.status)}
                              <Button
                                variant="secondary"
                                size="xs"
                                onClick={() =>
                                  openRelatedOrder(
                                    viewTarget.order_id || viewTarget.related_order!.order_id,
                                  )
                                }
                              >
                                前往订单管理
                                <ExternalLink className="h-3 w-3" />
                              </Button>
                            </div>
                          )}
                        </div>
                      ),
                      fullWidth: true,
                    },
                    {
                      label: '创建时间',
                      value: (
                        <span className="font-sans tabular-nums">
                          {dayjs(viewTarget.created_at).format('YYYY-MM-DD HH:mm:ss')}
                        </span>
                      ),
                    },
                  ]}
                />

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
            {canEdit && viewTarget && (
              <Button
                variant="outline"
                onClick={() => {
                  const target = viewTarget;
                  setViewTarget(null);
                  openEditModal(target);
                }}
              >
                <Pencil className="h-3.5 w-3.5" />
                编辑记录
              </Button>
            )}
            <Button variant="primary" onClick={() => setViewTarget(null)}>
              关闭
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 编辑用户套餐记录弹窗 */}
      <Dialog
        open={editTarget !== null}
        onOpenChange={(open) => {
          if (!open && !editSaving) setEditTarget(null);
        }}
      >
        <DialogContent size="lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Pencil className="h-4 w-4 text-[var(--a-primary-text)]" />
              编辑套餐记录 <span className="font-mono">#{editTarget?.id}</span>
            </DialogTitle>
            {editTarget && (
              <DialogDescription>
                用户：{editTarget.user?.email || editTarget.user?.username || `#${editTarget.user_id}`}
              </DialogDescription>
            )}
          </DialogHeader>
          <form onSubmit={(e) => void submitEdit(e)} noValidate>
            <DialogBody className="space-y-4">
              <Alert tone="warning" title="谨慎操作">
                修改套餐或激活时间会立即改变用户的实际权益与到期时间，操作会记录审计日志。
              </Alert>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <FormField label="套餐" required>
                  <Select
                    value={editPackageId || undefined}
                    onValueChange={setEditPackageId}
                    disabled={editSaving || packageOptionsLoading}
                  >
                    <SelectTrigger aria-label="套餐">
                      <SelectValue placeholder={packageOptionsLoading ? '加载套餐列表…' : '选择套餐'} />
                    </SelectTrigger>
                    <SelectContent>
                      {editPackageSelectItems.map((pkg) => (
                        <SelectItem key={pkg.id} value={pkg.id}>
                          {pkg.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </FormField>

                <FormField label="权益状态" required>
                  <Select
                    value={editStatus}
                    onValueChange={(val) => setEditStatus(val as 'active' | 'frozen' | 'expired')}
                    disabled={editSaving}
                  >
                    <SelectTrigger aria-label="权益状态">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="active">有效</SelectItem>
                      <SelectItem value="frozen">冻结</SelectItem>
                      <SelectItem value="expired">过期</SelectItem>
                    </SelectContent>
                  </Select>
                </FormField>

                <FormField htmlFor="edit-up-created-at" label="激活时间（决定到期时间）">
                  <Input
                    id="edit-up-created-at"
                    type="datetime-local"
                    className="font-sans tabular-nums"
                    value={editCreatedAt}
                    onChange={(e) => setEditCreatedAt(e.target.value)}
                    disabled={editSaving}
                  />
                </FormField>

                <FormField
                  htmlFor="edit-up-remaining"
                  label="冻结剩余时长（分钟）"
                  hint="仅权益状态为「冻结」时有效"
                >
                  <Input
                    id="edit-up-remaining"
                    type="number"
                    min={0}
                    step={1}
                    placeholder="分钟数"
                    className="font-sans tabular-nums"
                    value={editRemainingDuration}
                    onChange={(e) => setEditRemainingDuration(e.target.value)}
                    disabled={editSaving || editStatus !== 'frozen'}
                  />
                </FormField>
              </div>

              <FormField htmlFor="edit-up-remarks" label="备注">
                <Input
                  id="edit-up-remarks"
                  value={editRemarks}
                  onChange={(e) => setEditRemarks(e.target.value)}
                  maxLength={255}
                  placeholder="请输入备注信息"
                  disabled={editSaving}
                />
              </FormField>
            </DialogBody>
            <DialogFooter>
              <Button variant="ghost" disabled={editSaving} onClick={() => setEditTarget(null)}>
                取消
              </Button>
              <Button
                type="submit"
                variant="primary"
                loading={editSaving}
                disabled={!editPackageId}
              >
                保存修改
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog request={confirmReq} onClose={() => setConfirmReq(null)} />
    </div>
  );
};

export default UserPackagesManagePage;
