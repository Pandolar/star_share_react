import { useMemo, useState, type FormEvent } from 'react';
import { useTranslation, Trans } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, ChevronRight, FileText, Filter, RefreshCw } from 'lucide-react';
import {
  Badge,
  Button,
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  type BadgeProps,
} from '../../../admin/ui';
import { ListSectionSkeleton } from '../components/UserLoadingSkeleton';
import {
  getInvoiceStatusConfig,
  getOrderStatusConfig,
  matchesOrder,
  type OrderInfo,
  type OrderStatus,
  type OrderStatusConfig,
} from './orderHistory';
import { formatMoney } from '../../../i18n/format';
import { copyToClipboard } from '../../../utils/weChatUtils';

const PAGE_SIZE = 10;
const STATUSES = [
  { key: 'all', labelKey: 'status.all' },
  { key: 'pending', labelKey: 'status.pending' },
  { key: 'completed', labelKey: 'status.completed' },
  { key: 'failed', labelKey: 'status.cancelled' },
] as const;
const PAYMENT_PRIORITY: Record<OrderStatus, number> = { all: 0, failed: 1, pending: 2, completed: 3 };
const EMPTY_FILTERS = { query: '', startDate: '', endDate: '' };
const FIELD_CLASS =
  'h-11 min-w-0 w-full rounded-lg border border-[var(--a-input-border)] bg-[var(--a-input-bg)] px-2.5 text-base text-[var(--a-fg)] placeholder:text-[var(--a-fg-subtle)] focus:border-[var(--a-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--a-primary-ring)]';

type HeroColor = 'default' | 'primary' | 'success' | 'warning' | 'danger';
const toBadgeTone = (color: HeroColor): BadgeProps['tone'] =>
  color === 'default' ? 'neutral' : color;

type Filters = typeof EMPTY_FILTERS;
type OrderRow = { order: OrderInfo; status: OrderStatusConfig; alternateOrderIds?: string[] };

interface Props {
  orders: OrderInfo[];
  loading: boolean;
  error: string;
  onRefresh: () => void;
}

function getRecentOrders(orders: OrderInfo[]) {
  const rows: OrderRow[] = [];
  const checkouts = new Map<string, number>();
  for (const order of orders) {
    const status = getOrderStatusConfig(order.status);
    const row: OrderRow = { order, status };
    const checkoutId = order.is_cdk ? undefined : order.checkout_id;
    // Keep each real receipt visible even when another candidate won this checkout.
    if (!checkoutId || (order.paid_amount != null && status.filterValue !== 'completed')) {
      rows.push(row);
      continue;
    }

    // A checkout can create a candidate for each payment channel or invoice option.
    const index = checkouts.get(checkoutId);
    if (index === undefined) {
      checkouts.set(checkoutId, rows.length);
      rows.push(row);
      continue;
    }
    const previous = rows[index];
    const priority = PAYMENT_PRIORITY[status.filterValue];
    const previousPriority = PAYMENT_PRIORITY[previous.status.filterValue];
    const isNewer = (order.created_at ?? '') > (previous.order.created_at ?? '');
    if (priority > previousPriority || (priority === previousPriority && isNewer)) {
      row.alternateOrderIds = previous.alternateOrderIds ?? [];
      row.alternateOrderIds.push(previous.order.order_id);
      rows[index] = row;
    } else {
      (previous.alternateOrderIds ??= []).push(order.order_id);
    }
  }
  // The API returns Shanghai local times in YYYY-MM-DD HH:mm:ss format.
  return rows.sort((a, b) => (b.order.created_at ?? '').localeCompare(a.order.created_at ?? ''));
}

function getAmount({ order, status }: OrderRow) {
  if (order.is_cdk) return null;
  if (order.paid_amount != null) return { labelKey: 'order.amountPaid', value: order.paid_amount } as const;
  if (status.filterValue === 'pending' && order.payable_amount != null) return { labelKey: 'order.amountPayable', value: order.payable_amount } as const;
  return null;
}

function OrderStatusChip({ order, status }: OrderRow) {
  const { t } = useTranslation('user-orders');
  const current = getOrderStatusConfig(order.status);
  const label = order.is_cdk && status.filterValue === 'completed' ? t('status.redeemed') : current.text || t('status.unknown');
  return <Badge tone={toBadgeTone(status.color)} className="rounded-full px-2 py-1 text-xs leading-4">{label}</Badge>;
}

function OrderDetail({ row, onClose }: { row: OrderRow; onClose: () => void }) {
  const { t } = useTranslation('user-orders');
  const { order } = row;
  const amount = getAmount(row);
  const invoice = order.is_cdk ? null : getInvoiceStatusConfig(order);
  const [copyMessage, setCopyMessage] = useState<'success' | 'failed' | null>(null);

  const copyOrderId = async () => {
    const ok = await copyToClipboard(order.order_id);
    setCopyMessage(ok ? 'success' : 'failed');
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent size="full" hideClose className="bg-[var(--a-canvas)]">
        <DialogHeader className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 border-b border-[var(--a-border)] bg-[var(--a-surface)] px-4 pb-2 pt-[max(0.5rem,env(safe-area-inset-top))] sm:px-4">
          <Button
            variant="ghost"
            size="icon"
            aria-label={t('order.backToList')}
            className="h-11 w-11 min-w-11"
            onClick={onClose}
          >
            <ArrowLeft size={20} aria-hidden="true" />
          </Button>
          <DialogTitle className="text-center text-lg font-semibold text-[var(--a-fg)]">
            {t('order.detailTitle')}
          </DialogTitle>
        </DialogHeader>
        <DialogBody className="px-4 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <div className="mx-auto w-full max-w-lg space-y-3">
            <section className="space-y-3 rounded-2xl border border-[var(--a-border)] bg-[var(--a-surface)] p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <h3 className="min-w-0 break-words text-lg font-semibold text-[var(--a-fg)]">{order.package_name}</h3>
                <OrderStatusChip {...row} />
              </div>
              {amount && (
                <p className="break-words text-2xl font-bold tabular-nums text-[var(--a-fg)]">
                  <span className="mr-2 text-sm font-normal text-[var(--a-fg-muted)]">{t(amount.labelKey)}</span>
                  {formatMoney(amount.value)}
                </p>
              )}
              <dl className="space-y-3 border-t border-[var(--a-border)] pt-3 text-sm">
                <div className="flex flex-wrap justify-between gap-x-3 gap-y-1">
                  <dt className="text-[var(--a-fg-muted)]">{order.is_cdk ? t('order.redeemTime') : t('order.orderTime')}</dt>
                  <dd className="min-w-0 break-words tabular-nums text-[var(--a-fg)]">{order.created_at || t('order.unknownTime')}</dd>
                </div>
                {order.is_cdk ? (
                  <div className="flex flex-wrap justify-between gap-x-3 gap-y-1">
                    <dt className="text-[var(--a-fg-muted)]">{t('order.type')}</dt>
                    <dd className="text-[var(--a-fg)]">{t('order.cdkRedeem')}</dd>
                  </div>
                ) : (
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-1">
                      <dt className="text-[var(--a-fg-muted)]">{t('order.orderId')}</dt>
                      <dd className="select-text break-all tabular-nums text-[var(--a-fg)]">{order.order_id}</dd>
                    </div>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-11 shrink-0 text-[var(--a-primary-text)]"
                      aria-label={t('order.copyOrderIdAria')}
                      onClick={copyOrderId}
                    >
                      {t('actions.copy')}
                    </Button>
                  </div>
                )}
              </dl>
              {copyMessage && (
                <p role="status" className="text-sm text-[var(--a-fg-muted)]">
                  {copyMessage === 'success' ? t('order.copySuccess') : t('order.copyFailed')}
                </p>
              )}
            </section>
            {invoice && (
              <section className="space-y-2 rounded-2xl border border-[var(--a-border)] bg-[var(--a-surface)] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-base font-semibold text-[var(--a-fg)]">{t('invoice.title')}</h3>
                  <Badge tone={toBadgeTone(invoice.color)}>{invoice.label}</Badge>
                </div>
                {order.invoice_requested && order.invoice_status === 'issued' && (
                  <p className="text-sm text-[var(--a-fg-muted)]">{t('invoiceNote.issued')}</p>
                )}
                {order.invoice_requested && order.invoice_status === 'on_hold' && (
                  <p className="text-sm text-[var(--a-fg-muted)]">{t('invoiceNote.onHold')}</p>
                )}
                {order.invoice_requested && (order.invoice_status === 'pending_issue' || order.invoice_status === 'processing') && (
                  <p className="text-sm text-[var(--a-fg-muted)]">
                    {t('invoiceNote.deliveryEstimateShort', { days: order.invoice_delivery_workdays || 7 })}
                  </p>
                )}
              </section>
            )}
          </div>
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}

function OrderFilters({
  filters,
  rows,
  onApply,
  onClose,
}: {
  filters: Filters;
  rows: OrderRow[];
  onApply: (filters: Filters) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation('user-orders');
  const [draft, setDraft] = useState(filters);
  const stats = useMemo(() => {
    const counts = { pending: 0, completed: 0, failed: 0 };
    let paidCents = 0;
    let hasPaidAmount = false;
    for (const { order, status } of rows) {
      if (status.filterValue !== 'all') counts[status.filterValue] += 1;
      if (status.filterValue === 'completed' && !order.is_cdk && order.paid_amount != null) {
        paidCents += Math.round(order.paid_amount * 100);
        hasPaidAmount = true;
      }
    }
    return { counts, paidCents, hasPaidAmount };
  }, [rows]);

  const applyFilters = (event: FormEvent) => {
    event.preventDefault();
    onApply({ ...draft, query: draft.query.trim() });
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent
        hideClose
        className="left-0 right-0 bottom-0 top-auto max-h-[85dvh] w-full max-w-none translate-x-0 translate-y-0 rounded-b-none rounded-t-2xl border-x-0 border-b-0 sm:max-h-[85dvh] sm:w-full"
      >
        <form onSubmit={applyFilters} className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <DialogHeader className="flex-row items-center justify-between gap-2 px-4 py-2 sm:px-4 sm:py-2">
            <DialogTitle className="text-lg font-semibold">{t('filters.title')}</DialogTitle>
            <Button type="button" variant="ghost" className="h-11" onClick={onClose}>
              {t('actions.close')}
            </Button>
          </DialogHeader>
          <DialogBody className="space-y-3 px-4 pb-4">
            <label className="grid gap-1 text-sm font-medium text-[var(--a-fg)]">
              {t('filters.queryLabel')}
              <input
                type="search"
                value={draft.query}
                autoComplete="off"
                onChange={(event) => setDraft({ ...draft, query: event.target.value })}
                className={FIELD_CLASS}
              />
            </label>
            <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2">
              <label className="grid min-w-0 gap-1 text-sm font-medium text-[var(--a-fg)]">
                {t('filters.startDate')}
                <input
                  type="date"
                  value={draft.startDate}
                  max={draft.endDate || undefined}
                  onChange={(event) => setDraft({ ...draft, startDate: event.target.value })}
                  className={FIELD_CLASS}
                />
              </label>
              <label className="grid min-w-0 gap-1 text-sm font-medium text-[var(--a-fg)]">
                {t('filters.endDate')}
                <input
                  type="date"
                  value={draft.endDate}
                  min={draft.startDate || undefined}
                  onChange={(event) => setDraft({ ...draft, endDate: event.target.value })}
                  className={FIELD_CLASS}
                />
              </label>
            </div>
            <section className="space-y-2 rounded-xl border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-3">
              <h3 className="text-sm font-semibold text-[var(--a-fg)]">{t('filters.allStatsTitle')}</h3>
              <dl className="grid grid-cols-4 gap-x-1 text-center text-sm">
                {STATUSES.map(({ key, labelKey }) => (
                  <div key={key}>
                    <dt className="text-[var(--a-fg-muted)]">{t(labelKey)}</dt>
                    <dd className="font-semibold tabular-nums text-[var(--a-fg)]">
                      {key === 'all' ? rows.length : stats.counts[key]}
                    </dd>
                  </div>
                ))}
              </dl>
              {stats.hasPaidAmount && (
                <p className="border-t border-[var(--a-border)] pt-2 text-sm text-[var(--a-fg-muted)]">
                  <Trans
                    i18nKey="filters.paidTotal"
                    ns="user-orders"
                    values={{ amount: formatMoney(stats.paidCents / 100) }}
                    components={{ strong: <strong className="text-[var(--a-fg)]" /> }}
                  />
                </p>
              )}
            </section>
          </DialogBody>
          <DialogFooter className="border-t border-[var(--a-border)] bg-[var(--a-surface)] px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
            <Button
              type="button"
              variant="outline"
              className="h-12"
              onClick={() => setDraft(EMPTY_FILTERS)}
            >
              {t('actions.reset')}
            </Button>
            <Button type="submit" variant="primary" className="h-12 flex-1">
              {t('actions.applyFilters')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function MobileOrderHistory({ orders, loading, error, onRefresh }: Props) {
  const { t } = useTranslation('user-orders');
  const [status, setStatus] = useState<OrderStatus>('all');
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const location = useLocation();
  const navigate = useNavigate();
  const panel = location.state?.orderPanel;
  const [selected, setSelected] = useState<OrderRow | null>(null);
  const closePanel = () => navigate(-1);
  const rows = useMemo(() => getRecentOrders(orders), [orders]);
  const hasExtraFilters = Boolean(filters.query || filters.startDate || filters.endDate);
  const hasFilters = hasExtraFilters || status !== 'all';
  const filtered = useMemo(() => {
    if (!hasFilters) return rows;
    const query = filters.query.toLowerCase();
    return rows.filter((row) => {
      if (status !== 'all' && row.status.filterValue !== status) return false;
      if (query && !matchesOrder(row.order, query) && !row.alternateOrderIds?.some((id) => id.toLowerCase().includes(query))) return false;
      if (!filters.startDate && !filters.endDate) return true;
      const orderDate = row.order.created_at?.slice(0, 10);
      return Boolean(orderDate && (!filters.startDate || orderDate >= filters.startDate) && (!filters.endDate || orderDate <= filters.endDate));
    });
  }, [rows, filters, hasFilters, status]);

  const clearFilters = () => {
    setStatus('all');
    setFilters(EMPTY_FILTERS);
    setVisibleCount(PAGE_SIZE);
  };

  return (
    <div className="mx-auto w-full min-w-0 max-w-lg space-y-3">
      <header className="flex flex-wrap items-center justify-end gap-x-2">
        <div className="flex items-center">
          <Button
            variant="ghost"
            size="icon"
            aria-label={t('mobile.refreshAria')}
            loading={loading}
            className="h-11 w-11 min-w-11"
            onClick={onRefresh}
          >
            {!loading && <RefreshCw size={18} aria-hidden="true" />}
          </Button>
          <Button
            variant="ghost"
            className="h-11 gap-1 px-2 text-[var(--a-primary-text)]"
            onClick={() => navigate(location.search, { state: { orderPanel: 'filters' } })}
            disabled={loading || Boolean(error)}
          >
            <Filter size={16} aria-hidden="true" />
            {hasExtraFilters ? t('mobile.filtered') : t('mobile.filter')}
          </Button>
        </div>
      </header>
      <div
        role="group"
        aria-label={t('mobile.statusFilterAria')}
        className="grid grid-cols-4 rounded-xl border border-[var(--a-border)] bg-[var(--a-surface)] p-1"
      >
        {STATUSES.map(({ key, labelKey }) => (
          <button
            key={key}
            type="button"
            aria-pressed={status === key}
            className={`min-h-11 rounded-lg text-sm font-medium transition-colors ${
              status === key
                ? 'bg-[var(--a-primary-soft)] text-[var(--a-primary-text)]'
                : 'text-[var(--a-fg-muted)] hover:text-[var(--a-fg)]'
            }`}
            onClick={() => {
              if (key === status) return;
              setStatus(key);
              setVisibleCount(PAGE_SIZE);
            }}
          >
            {t(labelKey)}
          </button>
        ))}
      </div>
      {loading ? (
        <ListSectionSkeleton rows={4} compact label={t('mobile.loading')} />
      ) : error ? (
        <div className="space-y-2 rounded-2xl border border-[var(--a-danger-border)] bg-[var(--a-surface)] p-4 text-sm">
          <p role="alert" className="break-words text-[var(--a-danger)]">{error}</p>
          <Button variant="secondary" className="h-11 text-[var(--a-primary-text)]" onClick={onRefresh}>
            {t('actions.retry')}
          </Button>
        </div>
      ) : filtered.length ? (
        <>
          <h2 className="text-sm font-semibold text-[var(--a-fg-muted)]">{hasFilters ? t('mobile.filterResults') : t('mobile.recentOrders')}</h2>
          <ul className="space-y-2.5">
            {filtered.slice(0, visibleCount).map((row) => {
              const { order } = row;
              const amount = getAmount(row);
              return (
                <li key={order.order_id}>
                  <button
                    type="button"
                    onClick={() => {
                      setSelected(row);
                      navigate(location.search, { state: { orderPanel: 'detail' } });
                    }}
                    className="w-full space-y-2 rounded-2xl border border-[var(--a-border)] bg-[var(--a-surface)] p-3.5 text-left transition-colors active:bg-[var(--a-surface-subtle)]"
                  >
                    <span className="flex items-start justify-between gap-2">
                      <span className="min-w-0 break-words text-base font-semibold text-[var(--a-fg)]">{order.package_name}</span>
                      <span className="shrink-0"><OrderStatusChip {...row} /></span>
                    </span>
                    <span className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                      <span className="text-sm tabular-nums text-[var(--a-fg-muted)]">{order.created_at || t('order.unknownTime')}</span>
                      <span className="ml-auto flex min-w-0 items-center gap-1 text-right">
                        {amount ? (
                          <span className="min-w-0 break-all text-base font-semibold tabular-nums text-[var(--a-fg)]">
                            <span className="mr-1 text-xs font-normal text-[var(--a-fg-muted)]">{t(amount.labelKey)}</span>
                            {formatMoney(amount.value)}
                          </span>
                        ) : order.is_cdk && <span className="text-sm text-[var(--a-fg-muted)]">{t('order.cdkRedeem')}</span>}
                        <ChevronRight size={16} className="shrink-0 text-[var(--a-fg-subtle)]" aria-hidden="true" />
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          {visibleCount < filtered.length && (
            <Button
              variant="outline"
              className="h-11 w-full bg-[var(--a-surface)]"
              onClick={() => setVisibleCount((count) => count + PAGE_SIZE)}
            >
              {t('mobile.loadMore')}
            </Button>
          )}
        </>
      ) : (
        <div className="space-y-2 rounded-2xl border border-[var(--a-border)] bg-[var(--a-surface)] p-6 text-center text-sm text-[var(--a-fg-muted)]">
          <FileText size={24} className="mx-auto text-[var(--a-fg-subtle)]" aria-hidden="true" />
          <p>{hasFilters ? t('history.noMatch') : t('history.empty')}</p>
          {hasFilters && (
            <Button
              variant="ghost"
              className="h-11 text-[var(--a-primary-text)]"
              onClick={clearFilters}
            >
              {t('mobile.clearFilters')}
            </Button>
          )}
        </div>
      )}
      {panel === 'filters' && (
        <OrderFilters
          filters={filters}
          rows={rows}
          onApply={(nextFilters) => {
            setFilters(nextFilters);
            setVisibleCount(PAGE_SIZE);
            closePanel();
          }}
          onClose={closePanel}
        />
      )}
      {panel === 'detail' && selected && <OrderDetail row={selected} onClose={closePanel} />}
    </div>
  );
}
