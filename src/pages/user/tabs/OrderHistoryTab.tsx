/**
 * 订单记录Tab页面
 * 显示用户的历史订单记录
 */
import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import {
  FileText,
  Search,
  Calendar,
  RefreshCw,
  Filter,
  ChevronLeft,
  ChevronRight,
  X,
} from 'lucide-react';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  Input,
  RollingNumber,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  SimpleTooltip,
  type BadgeProps,
} from '../../../admin/ui';
import { ListSectionSkeleton } from '../components/UserLoadingSkeleton';
import { UserTabShell } from '../components/UserTabHeader';
import { readUserCache, writeUserCache } from '../stores/useUserCenterCache';
import { cn } from '../../../admin/lib/cn';
import { orderUserApi } from '../../../services/userApi';
import { useIsMobile } from '../../../hooks/useIsMobile';
import { MobileOrderHistory } from './MobileOrderHistory';
import {
  getInvoiceStatusConfig,
  getOrderStatusConfig,
  matchesOrder,
  type OrderInfo,
  type OrderStatus,
} from './orderHistory';
import { formatMoney } from '../../../i18n/format';

interface DesktopOrderHistoryProps {
  orders: OrderInfo[];
  loading: boolean;
  refreshing: boolean;
  error: string;
  fetchOrders: (manual?: boolean) => Promise<void>;
}

type HeroColor = 'default' | 'primary' | 'success' | 'warning' | 'danger';

const toBadgeTone = (color: HeroColor): BadgeProps['tone'] =>
  color === 'default' ? 'neutral' : color;

function buildPageNumbers(
  current: number,
  totalPages: number,
): Array<number | 'ellipsis-left' | 'ellipsis-right'> {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  const pages: Array<number | 'ellipsis-left' | 'ellipsis-right'> = [1];
  const start = Math.max(2, current - 1);
  const end = Math.min(totalPages - 1, current + 1);
  if (start > 2) pages.push('ellipsis-left');
  for (let i = start; i <= end; i += 1) pages.push(i);
  if (end < totalPages - 1) pages.push('ellipsis-right');
  pages.push(totalPages);
  return pages;
}

export const OrderHistoryTab: React.FC = () => {
  const { t } = useTranslation('user-orders');
  const isMobile = useIsMobile();
  const cachedOrders = readUserCache('orders');
  const [orders, setOrders] = useState<OrderInfo[]>(() => cachedOrders ?? []);
  const [loading, setLoading] = useState(() => !cachedOrders);
  const [refreshing, setRefreshing] = useState(false);
  const hasOrdersRef = React.useRef(Boolean(cachedOrders));
  const [error, setError] = useState<string>('');

  // 获取订单列表（有缓存时无感刷新，手动刷新只转按钮不白屏）
  const fetchOrders = useCallback(async (manual = false) => {
    try {
      if (manual) {
        setRefreshing(true);
      } else if (!hasOrdersRef.current) {
        setLoading(true);
      }
      setError('');
      const response = await orderUserApi.getOrders();

      if (response.code === 20000) {
        const ordersData = Array.isArray(response.data) ? response.data : [];
        hasOrdersRef.current = true;
        setOrders(ordersData);
        writeUserCache('orders', ordersData);
      } else if (!hasOrdersRef.current) {
        setError(response.msg || t('errors.fetchOrders'));
      }
    } catch (err) {
      if (!hasOrdersRef.current) {
        setError(err instanceof Error ? err.message : t('errors.network'));
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [t]);

  useEffect(() => {
    void fetchOrders(false);
  }, [fetchOrders]);

  return isMobile
    ? <MobileOrderHistory orders={orders} loading={loading} error={error} onRefresh={() => void fetchOrders(true)} />
    : <DesktopOrderHistory orders={orders} loading={loading} refreshing={refreshing} error={error} fetchOrders={fetchOrders} />;
};

function DesktopOrderHistory({ orders, loading, refreshing, error, fetchOrders }: DesktopOrderHistoryProps) {
  const { t } = useTranslation('user-orders');
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<OrderStatus>('all');
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 10;

  const invoiceStatusChip = (order: OrderInfo) => {
    const config = getInvoiceStatusConfig(order);
    const badge = <Badge tone={toBadgeTone(config.color)}>{config.label}</Badge>;
    return order.invoice_requested && order.invoice_status === 'issued' ? (
      <SimpleTooltip content={t('history.invoiceEmailTip')} side="top">
        <span className="inline-flex cursor-help">{badge}</span>
      </SimpleTooltip>
    ) : badge;
  };

  // 过滤和搜索订单
  const filteredOrders = useMemo(() => {
    let result = orders;

    // 文本搜索
    if (searchTerm.trim()) {
      const normalizedQuery = searchTerm.toLowerCase();
      result = result.filter(order => matchesOrder(order, normalizedQuery));
    }

    // 状态筛选
    if (statusFilter !== 'all') {
      result = result.filter(order => {
        const statusConfig = getOrderStatusConfig(order.status);
        return statusConfig.filterValue === statusFilter;
      });
    }

    return result;
  }, [orders, searchTerm, statusFilter]);

  // 分页数据
  const paginatedOrders = useMemo(() => {
    const startIndex = (currentPage - 1) * pageSize;
    const endIndex = startIndex + pageSize;
    return filteredOrders.slice(startIndex, endIndex);
  }, [filteredOrders, currentPage]);

  // 统计数据
  const orderStats = useMemo(() => {
    const total = orders.length;
    const completed = orders.filter(order => {
      const config = getOrderStatusConfig(order.status);
      return config.filterValue === 'completed';
    }).length;
    const pending = orders.filter(order => {
      const config = getOrderStatusConfig(order.status);
      return config.filterValue === 'pending';
    }).length;
    const failed = orders.filter(order => {
      const config = getOrderStatusConfig(order.status);
      return config.filterValue === 'failed';
    }).length;

    return { total, completed, pending, failed };
  }, [orders]);

  // 总页数
  const totalPages = Math.ceil(filteredOrders.length / pageSize);
  const pageNumbers = useMemo(
    () => buildPageNumbers(currentPage, Math.max(1, totalPages)),
    [currentPage, totalPages],
  );

  // 重置筛选
  const resetFilters = () => {
    setSearchTerm('');
    setStatusFilter('all');
    setCurrentPage(1);
  };

  // 状态筛选选项
  const statusOptions = [
    { key: 'all', label: t('status.allOrders') },
    { key: 'completed', label: t('status.completed') },
    { key: 'pending', label: t('status.pending') },
    { key: 'failed', label: t('status.cancelled') },
  ];

  // 当搜索或筛选条件改变时重置到第一页
  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, statusFilter]);

  return (
    <UserTabShell
      icon={<FileText />}
      title={t('history.title')}
      subtitle={t('history.subtitle')}
    >

      {/* 筛选工具栏 */}
      <Card>
        <CardContent className="p-5">
          <div className="flex flex-col gap-3.5">
            {/* 第一行：搜索和筛选 */}
            <div className="flex flex-col gap-3 sm:flex-row">
              <div className="flex-1">
                <Input
                  placeholder={t('history.searchPlaceholder')}
                  startIcon={<Search size={15} aria-hidden="true" />}
                  autoComplete="off"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                />
              </div>
              <div className="flex items-center gap-2">
                <Select
                  value={statusFilter}
                  onValueChange={(val) => setStatusFilter((val as OrderStatus) || 'all')}
                >
                  <SelectTrigger className="w-44" aria-label={t('history.filterStatusPlaceholder')}>
                    <span className="inline-flex items-center gap-1.5 truncate">
                      <Filter size={14} className="shrink-0 text-[var(--a-fg-subtle)]" aria-hidden="true" />
                      <SelectValue placeholder={t('history.filterStatusPlaceholder')} />
                    </span>
                  </SelectTrigger>
                  <SelectContent>
                    {statusOptions.map((option) => (
                      <SelectItem key={option.key} value={option.key}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button
                  variant="outline"
                  onClick={() => void fetchOrders(true)}
                  loading={loading || refreshing}
                >
                  {!(loading || refreshing) && <RefreshCw size={15} aria-hidden="true" />}
                  {t('actions.refresh')}
                </Button>
              </div>
            </div>

            {/* 第二行：快捷筛选和重置 */}
            {(searchTerm || statusFilter !== 'all') && (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="text-[var(--a-fg-muted)]">{t('history.currentFilters')}</span>
                {searchTerm && (
                  <span className="inline-flex items-center gap-1 rounded-md border border-[var(--a-border)] bg-[var(--a-surface-subtle)] px-2 py-0.5 text-xs font-medium text-[var(--a-fg)]">
                    <span>{t('history.searchChip', { query: searchTerm })}</span>
                    <button
                      type="button"
                      aria-label={t('actions.clearAll')}
                      onClick={() => setSearchTerm('')}
                      className="rounded p-0.5 text-[var(--a-fg-subtle)] transition-colors hover:bg-[var(--a-surface-hover)] hover:text-[var(--a-fg)]"
                    >
                      <X size={12} aria-hidden="true" />
                    </button>
                  </span>
                )}
                {statusFilter !== 'all' && (
                  <span className="inline-flex items-center gap-1 rounded-md border border-[var(--a-border)] bg-[var(--a-surface-subtle)] px-2 py-0.5 text-xs font-medium text-[var(--a-fg)]">
                    <span>
                      {t('history.statusChip', {
                        status: statusOptions.find(opt => opt.key === statusFilter)?.label,
                      })}
                    </span>
                    <button
                      type="button"
                      aria-label={t('actions.clearAll')}
                      onClick={() => setStatusFilter('all')}
                      className="rounded p-0.5 text-[var(--a-fg-subtle)] transition-colors hover:bg-[var(--a-surface-hover)] hover:text-[var(--a-fg)]"
                    >
                      <X size={12} aria-hidden="true" />
                    </button>
                  </span>
                )}
                <Button size="xs" variant="ghost" onClick={resetFilters}>
                  {t('actions.clearAll')}
                </Button>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* 订单统计 */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <button
          type="button"
          onClick={() => setStatusFilter('all')}
          className={cn(
            'rounded-xl border border-[var(--a-border)] bg-[var(--a-surface)] p-4 text-center transition-all hover:border-[var(--a-border-strong)] hover:bg-[var(--a-surface-subtle)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--a-primary)]',
            statusFilter === 'all' && 'border-[var(--a-primary)] ring-2 ring-[var(--a-primary-ring)]',
          )}
        >
          <div className="mb-1 text-2xl font-bold tabular-nums text-[var(--a-primary-text)]">
            <RollingNumber value={orderStats.total} syncKey="orders:total" />
          </div>
          <div className="text-sm text-[var(--a-fg-muted)]">{t('stats.total')}</div>
        </button>
        <button
          type="button"
          onClick={() => setStatusFilter('completed')}
          className={cn(
            'rounded-xl border border-[var(--a-border)] bg-[var(--a-surface)] p-4 text-center transition-all hover:border-[var(--a-border-strong)] hover:bg-[var(--a-surface-subtle)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--a-primary)]',
            statusFilter === 'completed' && 'border-[var(--a-success)] ring-2 ring-[var(--a-success-border)]',
          )}
        >
          <div className="mb-1 text-2xl font-bold tabular-nums text-[var(--a-success)]">
            <RollingNumber value={orderStats.completed} syncKey="orders:completed" />
          </div>
          <div className="text-sm text-[var(--a-fg-muted)]">{t('status.completed')}</div>
        </button>
        <button
          type="button"
          onClick={() => setStatusFilter('pending')}
          className={cn(
            'rounded-xl border border-[var(--a-border)] bg-[var(--a-surface)] p-4 text-center transition-all hover:border-[var(--a-border-strong)] hover:bg-[var(--a-surface-subtle)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--a-primary)]',
            statusFilter === 'pending' && 'border-[var(--a-warning)] ring-2 ring-[var(--a-warning-border)]',
          )}
        >
          <div className="mb-1 text-2xl font-bold tabular-nums text-[var(--a-warning)]">
            <RollingNumber value={orderStats.pending} syncKey="orders:pending" />
          </div>
          <div className="text-sm text-[var(--a-fg-muted)]">{t('status.pending')}</div>
        </button>
        <button
          type="button"
          onClick={() => setStatusFilter('failed')}
          className={cn(
            'rounded-xl border border-[var(--a-border)] bg-[var(--a-surface)] p-4 text-center transition-all hover:border-[var(--a-border-strong)] hover:bg-[var(--a-surface-subtle)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--a-primary)]',
            statusFilter === 'failed' && 'border-[var(--a-danger)] ring-2 ring-[var(--a-danger-border)]',
          )}
        >
          <div className="mb-1 text-2xl font-bold tabular-nums text-[var(--a-danger)]">
            <RollingNumber value={orderStats.failed} syncKey="orders:failed" />
          </div>
          <div className="text-sm text-[var(--a-fg-muted)]">{t('status.cancelled')}</div>
        </button>
      </div>

      {/* 加载状态 */}
      {loading && <ListSectionSkeleton rows={5} label={t('state.loading')} />}

      {/* 错误状态 */}
      {error && (
        <Alert tone="danger" title={t('state.loadFailed')}>
          <p className="text-sm text-[var(--a-fg-muted)]">{error}</p>
          <div className="mt-3">
            <Button size="sm" variant="primary" onClick={() => void fetchOrders(true)}>
              {t('actions.retry')}
            </Button>
          </div>
        </Alert>
      )}

      {/* 订单列表 */}
      {!loading && !error && (
        <>
          {/* 结果统计 */}
          {filteredOrders.length > 0 && (
            <div className="flex items-center justify-between text-sm text-[var(--a-fg-muted)]">
              <span>
                {t('history.resultCount', { count: filteredOrders.length })}
                {filteredOrders.length !== orders.length && t('history.resultFiltered', { total: orders.length })}
              </span>
              <span className="tabular-nums">
                {t('history.pageInfo', { page: currentPage, totalPages })}
              </span>
            </div>
          )}

          {paginatedOrders.length > 0 ? (
            <div className="space-y-3.5">
              {paginatedOrders.map((order) => {
                const statusConfig = getOrderStatusConfig(order.status);
                const StatusIcon = statusConfig.icon;

                return (
                  <div key={order.order_id}>
                    <Card className="transition-colors hover:border-[var(--a-border-strong)]">
                      <CardContent className="p-5">
                        <div className="flex flex-col items-start gap-4 lg:flex-row lg:items-center">
                          <div className="flex-1 space-y-2.5">
                            <div className="flex flex-wrap items-center gap-2.5">
                              <h3 className="break-all font-semibold text-[var(--a-fg)]">
                                {order.is_cdk ? t('order.cdkRedeem') : order.order_id}
                              </h3>
                              <Badge tone={toBadgeTone(statusConfig.color)}>
                                <StatusIcon size={13} aria-hidden="true" />
                                <span>{statusConfig.text}</span>
                              </Badge>
                            </div>

                            <div className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
                              <div className="flex items-center gap-2 text-[var(--a-fg-muted)]">
                                <Calendar size={15} className="shrink-0 text-[var(--a-fg-subtle)]" aria-hidden="true" />
                                <span className="tabular-nums">{order.created_at}</span>
                              </div>
                              <div className="font-medium text-[var(--a-fg)]">{order.package_name}</div>
                              {!order.is_cdk && order.paid_amount != null && (
                                <div className="font-medium tabular-nums text-[var(--a-success)]">
                                  {t('order.paidAmount', { amount: formatMoney(order.paid_amount) })}
                                </div>
                              )}
                            </div>
                            {!order.is_cdk && (
                              <div className="space-y-1.5">
                                <div className="flex flex-wrap items-center gap-2">{invoiceStatusChip(order)}</div>
                                {order.invoice_requested && order.invoice_status === 'on_hold' && (
                                  <p className="text-xs text-[var(--a-fg-muted)]">{t('invoiceNote.onHold')}</p>
                                )}
                                {(order.invoice_status === 'pending_issue' || order.invoice_status === 'processing') && (
                                  <p className="text-xs text-[var(--a-fg-muted)]">
                                    {t('invoiceNote.deliveryEstimate', { days: order.invoice_delivery_workdays || 7 })}
                                  </p>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  </div>
                );
              })}
            </div>
          ) : (
            <Card>
              <CardContent className="py-12 text-center text-[var(--a-fg-subtle)]">
                <FileText size={44} className="mx-auto mb-3 opacity-50" aria-hidden="true" />
                <p className="text-sm text-[var(--a-fg-muted)]">
                  {searchTerm || statusFilter !== 'all'
                    ? t('history.noMatch')
                    : t('history.empty')
                  }
                </p>
                {(searchTerm || statusFilter !== 'all') && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="mt-3"
                    onClick={resetFilters}
                  >
                    {t('actions.clearFilters')}
                  </Button>
                )}
              </CardContent>
            </Card>
          )}

          {/* 分页组件 */}
          {totalPages > 1 && (
            <nav
              aria-label="Pagination"
              className="flex items-center justify-center"
            >
              <div className="inline-flex items-center gap-1 rounded-xl border border-[var(--a-border)] bg-[var(--a-surface)] px-2 py-1.5">
                <button
                  type="button"
                  aria-label="上一页"
                  disabled={currentPage <= 1}
                  onClick={() => setCurrentPage((page) => Math.max(1, page - 1))}
                  className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[var(--a-fg-muted)] transition-colors hover:bg-[var(--a-surface-hover)] hover:text-[var(--a-fg)] disabled:pointer-events-none disabled:opacity-35"
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                </button>

                <span className="px-2 text-xs font-medium tabular-nums text-[var(--a-fg)] sm:hidden">
                  {currentPage} / {totalPages}
                </span>

                <div className="hidden items-center gap-1 sm:flex">
                  {pageNumbers.map((item) =>
                    typeof item === 'string' ? (
                      <span key={item} className="select-none px-1.5 text-xs text-[var(--a-fg-subtle)]">
                        …
                      </span>
                    ) : (
                      <button
                        key={item}
                        type="button"
                        aria-current={item === currentPage ? 'page' : undefined}
                        onClick={() => setCurrentPage(item)}
                        className={cn(
                          'inline-flex h-7 min-w-[28px] items-center justify-center rounded-md px-2 text-xs font-medium tabular-nums transition-colors',
                          item === currentPage
                            ? 'bg-[var(--a-primary)] text-[var(--a-primary-fg)]'
                            : 'text-[var(--a-fg-muted)] hover:bg-[var(--a-surface-hover)] hover:text-[var(--a-fg)]',
                        )}
                      >
                        {item}
                      </button>
                    ),
                  )}
                </div>

                <button
                  type="button"
                  aria-label="下一页"
                  disabled={currentPage >= totalPages}
                  onClick={() => setCurrentPage((page) => Math.min(totalPages, page + 1))}
                  className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[var(--a-fg-muted)] transition-colors hover:bg-[var(--a-surface-hover)] hover:text-[var(--a-fg)] disabled:pointer-events-none disabled:opacity-35"
                >
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </nav>
          )}
        </>
      )}
    </UserTabShell>
  );
}
