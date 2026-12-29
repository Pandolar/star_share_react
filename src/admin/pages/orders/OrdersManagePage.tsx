import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import dayjs from 'dayjs';
import {
  Edit,
  Eye,
  MoreHorizontal,
  PackageCheck,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import adminApiService from '../../../services/adminApi';
import type {
  AdminUserSummary,
  Order,
  OrderQueryParams,
  SourceDomainStats,
  UpdateOrderRequest,
} from '../../../types/admin';
import { useAdminAuth } from '../../../contexts/AdminAuthContext';
import {
  DataTable,
  ExactSearchPopover,
  FilterBar,
  InfoGrid,
  PackageIdentityCell,
  PageHeader,
  UserIdentityCell,
  type AdminColumnMeta,
  type InfoItem,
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
  FieldLabel,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
  type BadgeProps,
  type ConfirmRequest,
} from '../../ui';

const STATUS_OPTIONS = [
  { key: 'all', label: '全部状态' },
  { key: 'pending', label: '待支付' },
  { key: 'paid', label: '已支付' },
  { key: 'failed', label: '支付失败' },
] as const;

const PAYMENT_STATE_OPTIONS = [
  { key: 'all', label: '全部资金状态' },
  { key: 'received', label: '到账处理中' },
  { key: 'review', label: '待核对' },
  { key: 'refund_pending', label: '待退款' },
  { key: 'refunded', label: '已退款' },
] as const;

const PAYMENT_STATE_LABELS: Record<NonNullable<Order['payment_state']>, string> = {
  active: '待支付',
  superseded: '已替换',
  expired: '已超时',
  cancelled: '已取消',
  received: '已到账，处理中',
  fulfilled: '已完成',
  review: '到账待核对',
  refund_pending: '待退款',
  refunded: '已退款',
};

const INVOICE_STATUS_LABELS: Record<string, string> = {
  not_requested: '未申请',
  awaiting_payment: '待支付',
  pending_issue: '待开票',
  processing: '开票中',
  on_hold: '暂缓开票',
  issued: '已开票',
  cancelled: '已取消',
  payment_exception: '异常到账',
};

const formatMoney = (value?: number | null) => `¥${Number(value || 0).toFixed(2)}`;

function renderOrderStatus(order: Order) {
  const { status, payment_state: state } = order;
  if (state) {
    const tone: BadgeProps['tone'] =
      state === 'fulfilled'
        ? 'success'
        : state === 'expired'
          ? 'danger'
          : ['active', 'received', 'review', 'refund_pending'].includes(state)
            ? 'warning'
            : 'neutral';
    return <Badge tone={tone}>{PAYMENT_STATE_LABELS[state]}</Badge>;
  }

  const toneMap: Record<string, BadgeProps['tone']> = {
    pending: 'warning',
    paid: 'success',
    failed: 'danger',
  };
  const labelMap: Record<string, string> = {
    pending: '待支付',
    paid: '已支付',
    failed: '支付失败',
  };

  return (
    <Badge tone={toneMap[status] || 'neutral'}>
      {labelMap[status] || status}
    </Badge>
  );
}

function renderInvoiceStatus(order: Order) {
  if (!order.invoice_requested) {
    return <Badge tone="neutral">未申请</Badge>;
  }
  const key = order.invoice_status || 'awaiting_payment';
  const tone: BadgeProps['tone'] =
    key === 'issued'
      ? 'success'
      : key === 'payment_exception'
        ? 'danger'
        : ['awaiting_payment', 'pending_issue', 'processing', 'on_hold'].includes(key)
          ? 'warning'
          : 'neutral';
  return <Badge tone={tone}>{INVOICE_STATUS_LABELS[key] || key}</Badge>;
}

const LongTextCell: React.FC<{ value?: string | null; className?: string }> = ({
  value,
  className = '',
}) => {
  const text = String(value || '').trim();
  if (!text) return <span className="text-[var(--a-fg-subtle)]">-</span>;

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <p
          className={`line-clamp-2 min-w-0 cursor-help whitespace-pre-wrap break-all text-[13px] text-[var(--a-fg-muted)] ${className}`}
          title={text}
        >
          {text}
        </p>
      </TooltipTrigger>
      <TooltipContent
        side="top"
        className="max-h-64 max-w-sm overflow-y-auto whitespace-pre-wrap break-words p-2.5 text-xs font-normal leading-relaxed select-text"
      >
        {text}
      </TooltipContent>
    </Tooltip>
  );
};

const OrderUserSummary: React.FC<{
  user?: AdminUserSummary | null;
  userId: number;
  canSearch: boolean;
  onRequestJump: (email: string) => void;
}> = ({ user, userId, canSearch, onRequestJump }) => {
  const email = user?.email?.trim();
  const primary = user?.username || user?.email || `用户 #${userId}`;
  const statusLabel = user ? (user.status === 1 ? '正常' : '已禁用') : '信息缺失';

  const triggerSearch = () => {
    if (!canSearch) return;
    if (!email) {
      adminToast.warning('该用户未填写邮箱，无法按邮箱搜索');
      return;
    }
    onRequestJump(email);
  };

  return (
    <div
      className={`inline-flex min-w-0 max-w-[250px] rounded-lg px-1 py-0.5 ${
        canSearch ? 'cursor-pointer transition-colors hover:bg-[var(--a-surface-hover)]' : ''
      }`}
      role={canSearch ? 'button' : undefined}
      tabIndex={canSearch ? 0 : undefined}
      title={canSearch ? `双击前往用户管理搜索 ${email || primary}` : undefined}
      aria-label={canSearch ? `双击在用户管理中搜索 ${email || primary}` : undefined}
      onKeyDown={(event) => {
        if (canSearch && (event.key === 'Enter' || event.key === ' ')) {
          event.preventDefault();
          event.stopPropagation();
          triggerSearch();
        }
      }}
      onDoubleClick={(event) => {
        event.stopPropagation();
        triggerSearch();
      }}
    >
      <UserIdentityCell
        userId={userId}
        username={user?.username}
        email={user?.email}
        tel={user?.tel}
        extraMeta={
          <span className="inline-flex items-center gap-1">
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                user?.status === 0
                  ? 'bg-[var(--a-danger)]'
                  : user
                    ? 'bg-[var(--a-success)]'
                    : 'bg-[var(--a-fg-subtle)]'
              }`}
            />
            {statusLabel}
          </span>
        }
      />
    </div>
  );
};

/**
 * 订单管理页面
 * 提供订单的查看、编辑、删除、补单与退款登记功能
 */
const OrdersManagePage: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { can } = useAdminAuth();
  const canUpdate = can('order.update');
  const canDelete = can('order.delete');
  const canRefund = can('order.refund.manage');
  const canFulfill = can('order.exception.fulfill');
  const canReadUsers = can('user.read');

  const [urlSearchParams, setUrlSearchParams] = useSearchParams();
  const urlQuery = (urlSearchParams.get('query') || '').trim();

  const [searchInput, setSearchInput] = useState(urlQuery);
  const [searchQuery, setSearchQuery] = useState(urlQuery);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [paymentStateFilter, setPaymentStateFilter] = useState<string>('all');
  const [sourceDomainFilter, setSourceDomainFilter] = useState('');
  const [exactDraft, setExactDraft] = useState<Record<string, string>>({});
  const [exactFilters, setExactFilters] = useState<Record<string, string>>({});
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(20);

  // Dialog & Confirm states
  const [viewOrder, setViewOrder] = useState<Order | null>(null);
  const [editOrder, setEditOrder] = useState<Order | null>(null);
  const [formData, setFormData] = useState<Partial<UpdateOrderRequest>>({});
  const [editSubmitting, setEditSubmitting] = useState(false);

  const [fulfillmentOrder, setFulfillmentOrder] = useState<Order | null>(null);
  const [fulfillmentSubmitting, setFulfillmentSubmitting] = useState(false);

  const [refundOrder, setRefundOrder] = useState<Order | null>(null);
  const [refundRemark, setRefundRemark] = useState('');
  const [refundSubmitting, setRefundSubmitting] = useState(false);

  const [confirmReq, setConfirmReq] = useState<ConfirmRequest | null>(null);

  useEffect(() => {
    setSearchInput(urlQuery);
    setSearchQuery(urlQuery);
    setPage(1);
  }, [urlQuery]);

  const queryParams: OrderQueryParams = useMemo(() => {
    const params: OrderQueryParams = {
      current_page: page,
      page_size: pageSize,
    };
    if (searchQuery.trim()) {
      params.querystring = searchQuery.trim();
    }
    if (statusFilter !== 'all') {
      params.status = statusFilter as 'pending' | 'paid' | 'failed';
    }
    if (paymentStateFilter !== 'all') {
      params.payment_state = paymentStateFilter;
    }
    if (sourceDomainFilter.trim()) {
      params.source_domain = sourceDomainFilter.trim().toLowerCase();
    }
    if (exactFilters.id) params.id = Number(exactFilters.id);
    if (exactFilters.user_id) params.user_id = Number(exactFilters.user_id);
    if (exactFilters.email) params.email = exactFilters.email;
    if (exactFilters.package_id) params.package_id = Number(exactFilters.package_id);
    if (exactFilters.order_id) params.order_id = exactFilters.order_id;
    if (exactFilters.trade_no) params.trade_no = exactFilters.trade_no;
    return params;
  }, [
    page,
    pageSize,
    searchQuery,
    statusFilter,
    paymentStateFilter,
    sourceDomainFilter,
    exactFilters,
  ]);

  const {
    data: ordersResult,
    isLoading,
    isFetching,
    error: ordersError,
    refetch,
  } = useQuery({
    queryKey: ['admin', 'orders', 'list', queryParams],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const response = await adminApiService.getOrders(queryParams);
      if (response.code !== 20000) {
        throw new Error(response.msg || '获取订单列表失败');
      }
      return {
        rows: Array.isArray(response.data) ? response.data : [],
        total: Number(response.total) || 0,
      };
    },
  });

  const { data: sourceStats = null } = useQuery<SourceDomainStats | null>({
    queryKey: ['admin', 'orders', 'source-stats'],
    staleTime: 60_000,
    queryFn: async () => {
      try {
        const response = await adminApiService.getOrderSourceStats();
        return response.code === 20000 ? response.data : null;
      } catch {
        return null;
      }
    },
  });

  const orders = useMemo(() => ordersResult?.rows ?? [], [ordersResult]);
  const total = ordersResult?.total ?? 0;

  useEffect(() => {
    const maxPage = Math.max(1, Math.ceil(total / pageSize));
    if (total > 0 && page > maxPage) setPage(maxPage);
  }, [total, pageSize, page]);

  const invalidateOrders = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: ['admin', 'orders'] });
  }, [queryClient]);

  const handleSearch = () => {
    const nextQuery = searchInput.trim();
    setUrlSearchParams(nextQuery ? { query: nextQuery } : {}, { replace: true });
    if (page === 1 && searchQuery === nextQuery) {
      void refetch();
      return;
    }
    setPage(1);
    setSearchQuery(nextQuery);
  };

  const handleReset = () => {
    setSourceDomainFilter('');
    setSearchInput('');
    setSearchQuery('');
    setStatusFilter('all');
    setPaymentStateFilter('all');
    setExactDraft({});
    setExactFilters({});
    setPage(1);
    setUrlSearchParams({}, { replace: true });
  };

  const openEditModal = useCallback((order: Order) => {
    setEditOrder(order);
    setFormData({
      status: order.status,
      remarks: order.remarks || '',
    });
  }, []);

  const handleEdit = async () => {
    if (!editOrder || editSubmitting) return;
    setEditSubmitting(true);
    try {
      const updateData: UpdateOrderRequest = {
        id: editOrder.id,
        ...formData,
      };
      const response = await adminApiService.updateOrder(updateData);
      if (response.code === 20000) {
        adminToast.success('更新订单成功');
        setEditOrder(null);
        setFormData({});
        await invalidateOrders();
      } else {
        adminToast.error(response.msg || '更新订单失败');
      }
    } catch {
      adminToast.error('更新订单失败');
    } finally {
      setEditSubmitting(false);
    }
  };

  const handleFulfillment = async () => {
    if (!fulfillmentOrder || fulfillmentSubmitting) return;
    setFulfillmentSubmitting(true);
    try {
      const response = await adminApiService.fulfillOrder(fulfillmentOrder.id);
      if (response.code === 20000) {
        adminToast.success('补单成功，用户套餐已开通');
        setFulfillmentOrder(null);
        await invalidateOrders();
      } else {
        adminToast.error(response.msg || '补单失败');
      }
    } catch {
      adminToast.error('补单失败');
    } finally {
      setFulfillmentSubmitting(false);
    }
  };

  const openRefundModal = useCallback((order: Order) => {
    setRefundOrder(order);
    setRefundRemark('');
  }, []);

  const handleRefundAction = async () => {
    if (!refundOrder || refundSubmitting || !refundRemark.trim()) return;
    const action = refundOrder.refund_status === 'pending' ? 'refund_confirm' : 'refund_pending';
    setRefundSubmitting(true);
    try {
      const response = await adminApiService.updateOrderRefund({
        id: refundOrder.id,
        action,
        ...(action === 'refund_confirm'
          ? { remark: refundRemark.trim() }
          : { reason: refundRemark.trim() }),
      });
      if (response.code !== 20000) throw new Error(response.msg || '退款登记失败');
      adminToast.success(action === 'refund_confirm' ? '已登记渠道退款完成' : '已转为待退款');
      setRefundOrder(null);
      setRefundRemark('');
      await invalidateOrders();
    } catch (error) {
      adminToast.error(error instanceof Error ? error.message : '退款登记失败');
    } finally {
      setRefundSubmitting(false);
    }
  };

  const openDeleteConfirm = useCallback(
    (order: Order) => {
      setConfirmReq({
        title: '确认删除订单',
        danger: true,
        confirmLabel: '确认删除',
        description: `确定要删除订单 ${order.order_id} 吗？\n\n删除后将无法恢复，请谨慎操作。`,
        onConfirm: async () => {
          try {
            const response = await adminApiService.deleteOrder(order.id);
            if (response.code === 20000) {
              adminToast.success('删除订单成功');
              await invalidateOrders();
            } else {
              adminToast.error(response.msg || '删除订单失败');
            }
          } catch {
            adminToast.error('删除订单失败');
          }
        },
      });
    },
    [invalidateOrders],
  );

  const openUserJumpConfirm = useCallback(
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

  const columns = useMemo<ColumnDef<Order, unknown>[]>(
    () => [
      {
        id: 'order_info',
        header: '订单 / 交易号',
        size: 270,
        enableSorting: true,
        enableHiding: false,
        accessorFn: (row) => new Date(row.created_at).getTime() || 0,
        meta: { label: '订单 / 交易号' } as AdminColumnMeta,
        cell: ({ row }) => {
          const order = row.original;
          return (
            <div className="min-w-[220px] max-w-[280px] space-y-1">
              <p
                className="break-all font-mono text-[13px] font-medium text-[var(--a-fg)]"
                title={order.order_id}
              >
                {order.order_id}
              </p>
              <p
                className="break-all text-xs text-[var(--a-fg-muted)]"
                title={order.trade_no || ''}
              >
                交易号：
                {order.trade_no ? (
                  <span className="font-mono">{order.trade_no}</span>
                ) : (
                  '渠道未返回'
                )}
              </p>
              <p className="font-sans text-[11px] tabular-nums text-[var(--a-fg-subtle)]">
                订单 #{order.id} · {dayjs(order.created_at).format('YYYY-MM-DD HH:mm')}
              </p>
            </div>
          );
        },
      },
      {
        id: 'user',
        header: '用户',
        size: 245,
        enableSorting: false,
        meta: { label: '用户' } as AdminColumnMeta,
        cell: ({ row }) => (
          <OrderUserSummary
            user={row.original.user}
            userId={row.original.user_id}
            canSearch={canReadUsers}
            onRequestJump={openUserJumpConfirm}
          />
        ),
      },
      {
        id: 'package',
        header: '套餐',
        size: 265,
        enableSorting: false,
        meta: { label: '套餐' } as AdminColumnMeta,
        cell: ({ row }) => (
          <PackageIdentityCell
            className="max-w-[260px]"
            packageInfo={row.original.package}
            packageId={row.original.package_id}
          />
        ),
      },
      {
        id: 'source_domain',
        header: '来源域名',
        size: 175,
        enableSorting: false,
        meta: { label: '来源域名' } as AdminColumnMeta,
        cell: ({ row }) =>
          row.original.source_domain ? (
            <span className="break-all text-xs text-[var(--a-fg-muted)]">
              {row.original.source_domain}
            </span>
          ) : (
            <span className="text-xs text-[var(--a-fg-subtle)]">历史记录 / 未知来源</span>
          ),
      },
      {
        id: 'payment',
        header: '支付',
        size: 165,
        enableSorting: true,
        accessorFn: (row) => Number(row.paid_amount ?? row.payable_amount ?? 0),
        meta: { label: '支付' } as AdminColumnMeta,
        cell: ({ row }) => {
          const order = row.original;
          return (
            <div className="space-y-1.5 whitespace-nowrap">
              <div>{renderOrderStatus(order)}</div>
              <p className="font-sans text-xs tabular-nums text-[var(--a-fg-muted)]">
                {order.paid_amount != null
                  ? `实付 ${formatMoney(order.paid_amount)}`
                  : order.payable_amount != null
                    ? `应付 ${formatMoney(order.payable_amount)}`
                    : '金额未记录'}
              </p>
              {order.gateway_paid_at ? (
                <p className="font-sans text-[11px] tabular-nums text-[var(--a-fg-subtle)]">
                  渠道到账：{dayjs(order.gateway_paid_at).format('YYYY-MM-DD HH:mm')}
                </p>
              ) : null}
            </div>
          );
        },
      },
      {
        id: 'invoice',
        header: '开票',
        size: 115,
        enableSorting: false,
        meta: { label: '开票' } as AdminColumnMeta,
        cell: ({ row }) => renderInvoiceStatus(row.original),
      },
      {
        id: 'remarks',
        header: '备注',
        size: 220,
        enableSorting: false,
        meta: { label: '备注' } as AdminColumnMeta,
        cell: ({ row }) => <LongTextCell value={row.original.remarks} className="max-w-[220px]" />,
      },
      {
        id: 'actions',
        header: '操作',
        size: 112,
        enableSorting: false,
        enableHiding: false,
        meta: { align: 'right', stickyRight: true, label: '操作' } as AdminColumnMeta,
        cell: ({ row }) => {
          const order = row.original;
          const editDisabled = !canUpdate || Boolean(order.financial_order);
          const deleteDisabled = !canDelete || Boolean(order.financial_order);
          const showFulfill = Boolean(order.manual_fulfillment_allowed && canFulfill);
          const showRefund = Boolean(
            canRefund &&
              order.status === 'failed' &&
              order.paid_amount != null &&
              order.refund_status !== 'refunded',
          );

          return (
            <div
              className="inline-flex items-center justify-end gap-1.5 whitespace-nowrap"
              onClick={(event) => event.stopPropagation()}
            >
              <button
                type="button"
                onClick={() => setViewOrder(order)}
                className="inline-flex h-7 items-center rounded-md border border-[var(--a-border)] bg-[var(--a-surface)] px-2.5 text-xs font-medium text-[var(--a-fg)] transition-colors hover:border-[var(--a-border-strong)] hover:bg-[var(--a-surface-subtle)]"
              >
                详情
              </button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    aria-label={`订单 #${order.id} 更多操作`}
                    className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[var(--a-fg-muted)] transition-colors hover:bg-[var(--a-surface-hover)] hover:text-[var(--a-fg)]"
                  >
                    <MoreHorizontal className="h-4 w-4" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onSelect={() => setViewOrder(order)}>
                    <Eye className="h-3.5 w-3.5 text-[var(--a-fg-muted)]" />
                    查看详情
                  </DropdownMenuItem>
                  {showFulfill && (
                    <DropdownMenuItem
                      onSelect={() => setFulfillmentOrder(order)}
                      className="text-[var(--a-success)]"
                    >
                      <PackageCheck className="h-3.5 w-3.5" />
                      一键补单
                    </DropdownMenuItem>
                  )}
                  {showRefund && (
                    <DropdownMenuItem
                      onSelect={() => openRefundModal(order)}
                      className="text-[var(--a-warning)]"
                    >
                      <Undo2 className="h-3.5 w-3.5" />
                      {order.refund_status === 'pending' ? '确认渠道已退款' : '转为待退款'}
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem
                    disabled={editDisabled}
                    onSelect={() => openEditModal(order)}
                  >
                    <Edit className="h-3.5 w-3.5 text-[var(--a-fg-muted)]" />
                    编辑
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    danger
                    disabled={deleteDisabled}
                    onSelect={() => openDeleteConfirm(order)}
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
      canReadUsers,
      canUpdate,
      canDelete,
      canFulfill,
      canRefund,
      openUserJumpConfirm,
      openRefundModal,
      openEditModal,
      openDeleteConfirm,
    ],
  );

  const hasFilters = Boolean(
    searchInput.trim() ||
      searchQuery.trim() ||
      statusFilter !== 'all' ||
      paymentStateFilter !== 'all' ||
      sourceDomainFilter.trim() ||
      Object.values(exactFilters).some(Boolean),
  );

  const viewOrderInfoItems: InfoItem[] = useMemo(() => {
    if (!viewOrder) return [];
    const items: InfoItem[] = [
      { label: '订单号', value: viewOrder.order_id, mono: true, fullWidth: true },
      {
        label: '交易号',
        value: viewOrder.trade_no || '渠道未返回',
        mono: Boolean(viewOrder.trade_no),
        fullWidth: true,
      },
      { label: '订单状态', value: renderOrderStatus(viewOrder) },
      { label: '开票状态', value: renderInvoiceStatus(viewOrder) },
      {
        label: `套餐原价 / ${viewOrder.invoice_requested ? '开票价' : '应付'}`,
        value: (
          <span className="font-sans font-medium tabular-nums">
            {formatMoney(viewOrder.base_amount)} / {formatMoney(viewOrder.payable_amount)}
          </span>
        ),
      },
      {
        label: '实付金额',
        value: (
          <span className="font-sans font-medium tabular-nums">
            {viewOrder.paid_amount != null ? formatMoney(viewOrder.paid_amount) : '-'}
          </span>
        ),
      },
      {
        label: '创建时间',
        value: (
          <span className="font-sans tabular-nums">
            {dayjs(viewOrder.created_at).format('YYYY-MM-DD HH:mm:ss')}
          </span>
        ),
      },
    ];

    if (viewOrder.gateway_paid_at) {
      items.push({
        label: '渠道到账时间',
        value: (
          <span className="font-sans tabular-nums">
            {dayjs(viewOrder.gateway_paid_at).format('YYYY-MM-DD HH:mm:ss')}
          </span>
        ),
      });
    }

    if (viewOrder.way) {
      items.push({ label: '支付方式', value: viewOrder.way });
    }

    items.push({
      label: '来源域名',
      value: viewOrder.source_domain || '历史记录 / 未知来源',
    });

    return items;
  }, [viewOrder]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        title="订单管理"
        count={total}
        description="查看订单支付、来源与履约状态，支持精确筛选和审计。"
      />

      <FilterBar className="justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <div className="w-full sm:w-72">
            <Input
              id="orders-search-input"
              name="q"
              aria-label="搜索订单号、交易号、用户、邮箱或套餐"
              placeholder="搜索订单号、交易号、用户、邮箱或套餐…"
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
                      setUrlSearchParams({}, { replace: true });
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
              <SelectTrigger aria-label="按订单状态筛选">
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

          <div className="w-[calc(50%-0.25rem)] sm:w-36">
            <Select
              value={paymentStateFilter}
              onValueChange={(val) => {
                setPaymentStateFilter(val);
                setPage(1);
              }}
            >
              <SelectTrigger aria-label="按资金状态筛选">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PAYMENT_STATE_OPTIONS.map((option) => (
                  <SelectItem key={option.key} value={option.key}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="w-full sm:w-44">
            <Input
              aria-label="来源域名"
              placeholder="筛选完整来源域名"
              value={sourceDomainFilter}
              onChange={(e) => {
                setSourceDomainFilter(e.target.value);
                setPage(1);
              }}
              endIcon={
                sourceDomainFilter ? (
                  <button
                    type="button"
                    aria-label="清空来源域名"
                    onClick={() => {
                      setSourceDomainFilter('');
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

          <ExactSearchPopover
            fields={[
              { key: 'id', label: '记录 ID', type: 'number', placeholder: '精确记录 ID' },
              { key: 'user_id', label: '用户 ID', type: 'number', placeholder: '精确用户 ID' },
              { key: 'email', label: '用户邮箱', type: 'email', placeholder: '完整邮箱地址' },
              { key: 'package_id', label: '套餐 ID', type: 'number', placeholder: '精确套餐 ID' },
              { key: 'order_id', label: '订单号', placeholder: '完整订单号' },
              { key: 'trade_no', label: '交易号', placeholder: '完整交易号' },
            ]}
            values={exactDraft}
            onChange={(key, value) => setExactDraft((current) => ({ ...current, [key]: value }))}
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
          aria-label="刷新订单列表"
          title="刷新订单列表"
          onClick={() => void refetch()}
          disabled={isFetching}
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} />
        </Button>
      </FilterBar>

      <DataTable
        columns={columns}
        data={orders}
        highlightQuery={[searchQuery, ...Object.values(exactFilters)].filter(Boolean).join(' ')}
        loading={isLoading || isFetching}
        error={ordersError instanceof Error ? ordersError.message : ''}
        onRetry={() => void refetch()}
        emptyTitle="暂无订单数据"
        emptyDescription="可尝试调整筛选条件或清空搜索关键词。"
        heightMode="viewport"
        enableSorting
        enableColumnVisibility
        columnVisibilityStorageKey="star_admin_orders_columns_v1"
        getRowId={(row) => String(row.id)}
        onRowDoubleClick={(order) => {
          if (canUpdate && !order.financial_order) {
            openEditModal(order);
          }
        }}
        toolbarStart={
          <div className="flex flex-wrap items-center gap-2 font-sans text-xs tabular-nums text-[var(--a-fg-muted)]">
            <span>共 {new Intl.NumberFormat('zh-CN').format(total)} 个订单</span>
            {sourceStats?.domains.slice(0, 3).map((item) => {
              const domain = item.domain?.trim().toLowerCase() || '';
              const active = Boolean(domain && sourceDomainFilter.trim().toLowerCase() === domain);
              return domain ? (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => {
                    setSourceDomainFilter(active ? '' : domain);
                    setPage(1);
                  }}
                  className="cursor-pointer rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--a-primary)]"
                >
                  <Badge tone={active ? 'primary' : 'neutral'}>
                    {item.label} {item.count}
                  </Badge>
                </button>
              ) : (
                <Badge key={item.label} tone="neutral">
                  {item.label} {item.count}
                </Badge>
              );
            })}
          </div>
        }
        page={page}
        pageSize={pageSize}
        total={total}
        pageSizeOptions={[10, 20, 30, 100, 1000]}
        onPageChange={setPage}
        onPageSizeChange={(nextSize) => {
          setPageSize(nextSize);
          setPage(1);
        }}
      />

      {/* 编辑订单弹窗 */}
      <Dialog
        open={editOrder !== null}
        onOpenChange={(open) => {
          if (!open && !editSubmitting) {
            setEditOrder(null);
            setFormData({});
          }
        }}
      >
        <DialogContent size="md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Edit className="h-4 w-4 text-[var(--a-fg-muted)]" />
              编辑订单
            </DialogTitle>
            {editOrder && (
              <DialogDescription className="font-mono break-all">
                {editOrder.order_id}
              </DialogDescription>
            )}
          </DialogHeader>
          <DialogBody className="space-y-4">
            <div>
              <FieldLabel htmlFor="edit-order-status">订单状态</FieldLabel>
              <Select
                value={formData.status || 'pending'}
                onValueChange={(val) =>
                  setFormData((prev) => ({
                    ...prev,
                    status: val as 'pending' | 'paid' | 'failed',
                  }))
                }
              >
                <SelectTrigger id="edit-order-status" aria-label="订单状态">
                  <SelectValue placeholder="选择订单状态" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="pending">待支付</SelectItem>
                  <SelectItem value="paid">已支付</SelectItem>
                  <SelectItem value="failed">支付失败</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <FieldLabel htmlFor="edit-order-remarks">备注</FieldLabel>
              <Textarea
                id="edit-order-remarks"
                placeholder="请输入备注信息"
                rows={3}
                value={formData.remarks || ''}
                onChange={(e) => setFormData((prev) => ({ ...prev, remarks: e.target.value }))}
              />
            </div>
          </DialogBody>
          <DialogFooter>
            <Button
              variant="ghost"
              disabled={editSubmitting}
              onClick={() => {
                setEditOrder(null);
                setFormData({});
              }}
            >
              取消
            </Button>
            <Button variant="primary" loading={editSubmitting} onClick={() => void handleEdit()}>
              保存
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 查看订单详情弹窗 */}
      <Dialog open={viewOrder !== null} onOpenChange={(open) => !open && setViewOrder(null)}>
        <DialogContent size="lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Eye className="h-4 w-4 text-[var(--a-fg-muted)]" />
              订单详情
            </DialogTitle>
            {viewOrder && (
              <DialogDescription className="font-sans tabular-nums">
                订单 #{viewOrder.id} · 创建于{' '}
                {dayjs(viewOrder.created_at).format('YYYY-MM-DD HH:mm:ss')}
              </DialogDescription>
            )}
          </DialogHeader>
          <DialogBody className="space-y-4">
            {viewOrder && (
              <>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-xl border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-3">
                    <p className="mb-2 text-xs font-medium text-[var(--a-fg-subtle)]">用户</p>
                    <OrderUserSummary
                      user={viewOrder.user}
                      userId={viewOrder.user_id}
                      canSearch={canReadUsers}
                      onRequestJump={openUserJumpConfirm}
                    />
                  </div>
                  <div className="rounded-xl border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-3">
                    <p className="mb-2 text-xs font-medium text-[var(--a-fg-subtle)]">套餐</p>
                    <PackageIdentityCell
                      packageInfo={viewOrder.package}
                      packageId={viewOrder.package_id}
                    />
                  </div>
                </div>

                <InfoGrid items={viewOrderInfoItems} />

                {viewOrder.refund_remark && (
                  <Alert tone="warning" title="退款登记">
                    <span className="whitespace-pre-wrap break-words">
                      {viewOrder.refund_remark}
                    </span>
                  </Alert>
                )}
                {viewOrder.remarks && (
                  <Alert tone="info" title="备注">
                    <span className="whitespace-pre-wrap break-words">{viewOrder.remarks}</span>
                  </Alert>
                )}
              </>
            )}
          </DialogBody>
          <DialogFooter>
            <Button variant="primary" onClick={() => setViewOrder(null)}>
              关闭
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 人工补单确认弹窗 */}
      <Dialog
        open={fulfillmentOrder !== null}
        onOpenChange={(open) => {
          if (!open && !fulfillmentSubmitting) setFulfillmentOrder(null);
        }}
      >
        <DialogContent size="md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <PackageCheck className="h-4 w-4 text-[var(--a-success)]" />
              确认一键补单
            </DialogTitle>
          </DialogHeader>
          <DialogBody className="space-y-4">
            <Alert tone="warning" title="请先核对支付渠道确已到账">
              确认后会立即为该用户开通订单对应套餐，并将订单改为已支付；同一订单不可重复补单。
            </Alert>
            {fulfillmentOrder && (
              <div className="space-y-2 rounded-xl border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-3.5 text-[13px]">
                <p>
                  <span className="text-[var(--a-fg-muted)]">订单号：</span>
                  <strong className="break-all font-mono font-medium text-[var(--a-fg)]">
                    {fulfillmentOrder.order_id}
                  </strong>
                </p>
                <p>
                  <span className="text-[var(--a-fg-muted)]">用户：</span>
                  <strong className="font-medium text-[var(--a-fg)]">
                    {fulfillmentOrder.user?.email || `用户 #${fulfillmentOrder.user_id}`}
                  </strong>
                </p>
                <p>
                  <span className="text-[var(--a-fg-muted)]">套餐：</span>
                  <strong className="font-medium text-[var(--a-fg)]">
                    {fulfillmentOrder.package?.package_name ||
                      `套餐 #${fulfillmentOrder.package_id}`}
                  </strong>
                </p>
                <p className="font-sans tabular-nums">
                  <span className="text-[var(--a-fg-muted)]">实付金额：</span>
                  <strong className="font-medium text-[var(--a-fg)]">
                    {fulfillmentOrder.paid_amount != null
                      ? formatMoney(fulfillmentOrder.paid_amount)
                      : '-'}
                  </strong>
                </p>
              </div>
            )}
          </DialogBody>
          <DialogFooter>
            <Button
              variant="ghost"
              disabled={fulfillmentSubmitting}
              onClick={() => setFulfillmentOrder(null)}
            >
              取消
            </Button>
            <Button
              variant="primary"
              loading={fulfillmentSubmitting}
              onClick={() => void handleFulfillment()}
            >
              确认补单并开通套餐
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 退款登记弹窗 */}
      <Dialog
        open={refundOrder !== null}
        onOpenChange={(open) => {
          if (!open && !refundSubmitting) {
            setRefundOrder(null);
            setRefundRemark('');
          }
        }}
      >
        <DialogContent size="md">
          <DialogHeader>
            <DialogTitle>
              {refundOrder?.refund_status === 'pending' ? '登记渠道退款完成' : '转为待退款'}
            </DialogTitle>
          </DialogHeader>
          <DialogBody className="space-y-4">
            <Alert tone="warning" title="仅登记，不会自动退款">
              {refundOrder?.refund_status === 'pending'
                ? '请核对渠道实际退款结果，再填写凭证。'
                : '此操作将停止补单，转入人工退款队列。'}
            </Alert>
            {refundOrder && (
              <div className="space-y-1.5 rounded-xl border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-3 text-[13px]">
                <p className="break-all">
                  <span className="text-[var(--a-fg-muted)]">订单：</span>
                  <span className="font-mono text-[var(--a-fg)]">{refundOrder.order_id}</span>
                  <span className="mx-1.5 text-[var(--a-fg-subtle)]">·</span>
                  <span className="font-sans tabular-nums text-[var(--a-fg)]">
                    实付 {formatMoney(refundOrder.paid_amount)}
                  </span>
                </p>
                <p className="break-all">
                  <span className="text-[var(--a-fg-muted)]">交易号：</span>
                  <span className="font-mono text-[var(--a-fg)]">
                    {refundOrder.trade_no || '渠道未返回'}
                  </span>
                </p>
              </div>
            )}
            <div>
              <FieldLabel htmlFor="order-refund-remark" required>
                {refundOrder?.refund_status === 'pending' ? '退款凭证 / 备注' : '待退款原因'}
              </FieldLabel>
              <Textarea
                id="order-refund-remark"
                rows={3}
                value={refundRemark}
                onChange={(e) => setRefundRemark(e.target.value)}
                placeholder={
                  refundOrder?.refund_status === 'pending'
                    ? '请输入渠道退款流水号或凭证备注'
                    : '请输入转为待退款的原因'
                }
              />
            </div>
          </DialogBody>
          <DialogFooter>
            <Button
              variant="ghost"
              disabled={refundSubmitting}
              onClick={() => {
                setRefundOrder(null);
                setRefundRemark('');
              }}
            >
              取消
            </Button>
            <Button
              variant="warningSoft"
              loading={refundSubmitting}
              disabled={!refundRemark.trim()}
              onClick={() => void handleRefundAction()}
            >
              {refundOrder?.refund_status === 'pending' ? '确认已退款' : '登记待退款'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog request={confirmReq} onClose={() => setConfirmReq(null)} />
    </div>
  );
};

export default OrdersManagePage;
