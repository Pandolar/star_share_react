import { useMemo, useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Button, Chip, Modal, ModalBody, ModalContent, ModalFooter, ModalHeader, Spinner } from '@heroui/react';
import { ArrowLeft, ChevronRight, FileText, Filter, RefreshCw } from 'lucide-react';
import { getInvoiceStatusConfig, getOrderStatusConfig, matchesOrder, type OrderInfo, type OrderStatus, type OrderStatusConfig } from './orderHistory';

const PAGE_SIZE = 10;
const STATUSES = [
  { key: 'all', label: '全部' },
  { key: 'pending', label: '待支付' },
  { key: 'completed', label: '已完成' },
  { key: 'failed', label: '已取消' },
] as const;
const PAYMENT_PRIORITY: Record<OrderStatus, number> = { all: 0, failed: 1, pending: 2, completed: 3 };
const STATUS_COLORS: Record<OrderStatusConfig['color'], string> = {
  default: 'bg-default-100 text-default-800',
  success: 'bg-success/15 text-success-700',
  warning: 'bg-warning/15 text-warning-800',
  danger: 'bg-danger/10 text-danger-700',
};
const EMPTY_FILTERS = { query: '', startDate: '', endDate: '' };
const FIELD_CLASS = 'h-11 min-w-0 w-full rounded-lg border border-default-300 bg-content1 px-2.5 text-base';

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
  if (order.paid_amount != null) return { label: '实付', value: order.paid_amount };
  if (status.filterValue === 'pending' && order.payable_amount != null) return { label: '应付', value: order.payable_amount };
  return null;
}

function OrderStatusChip({ order, status }: OrderRow) {
  const label = order.is_cdk && status.filterValue === 'completed' ? '已兑换' : status.text || '未知状态';
  return <span className={`inline-block rounded-full px-2 py-1 text-xs leading-4 ${STATUS_COLORS[status.color]}`}>{label}</span>;
}

function OrderDetail({ row, onClose }: { row: OrderRow; onClose: () => void }) {
  const { order } = row;
  const amount = getAmount(row);
  const invoice = order.is_cdk ? null : getInvoiceStatusConfig(order);
  const [copyMessage, setCopyMessage] = useState('');

  const copyOrderId = async () => {
    try {
      await navigator.clipboard.writeText(order.order_id);
      setCopyMessage('订单号已复制');
    } catch {
      setCopyMessage('复制失败，请长按订单号手动复制');
    }
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      size="full"
      hideCloseButton
      scrollBehavior="inside"
      classNames={{
        base: 'bg-default-50',
        header: 'bg-content1 px-4 pb-2 pt-[max(0.5rem,env(safe-area-inset-top))]',
        body: 'px-4 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))]',
      }}
    >
      <ModalContent>
        <ModalHeader className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 border-b border-default-200">
          <Button variant="light" isIconOnly aria-label="返回订单列表" className="h-11 w-11 min-w-11" onPress={onClose}>
            <ArrowLeft size={20} aria-hidden="true" />
          </Button>
          <h2 className="text-lg font-semibold text-default-900">订单详情</h2>
        </ModalHeader>
        <ModalBody>
          <div className="mx-auto w-full max-w-lg space-y-3">
            <section className="space-y-3 rounded-2xl border border-default-200 bg-content1 p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <h3 className="min-w-0 break-words text-lg font-semibold text-default-900">{order.package_name}</h3>
                <OrderStatusChip {...row} />
              </div>
              {amount && <p className="break-words text-2xl font-bold tabular-nums text-default-900"><span className="mr-2 text-sm font-normal text-default-600">{amount.label}</span>¥{amount.value.toFixed(2)}</p>}
              <dl className="space-y-3 border-t border-default-200 pt-3 text-sm">
                <div className="flex flex-wrap justify-between gap-x-3 gap-y-1">
                  <dt className="text-default-600">{order.is_cdk ? '兑换时间' : '下单时间'}</dt>
                  <dd className="min-w-0 break-words tabular-nums text-default-900">{order.created_at || '时间未知'}</dd>
                </div>
                {order.is_cdk ? (
                  <div className="flex flex-wrap justify-between gap-x-3 gap-y-1">
                    <dt className="text-default-600">订单类型</dt>
                    <dd>激活码兑换</dd>
                  </div>
                ) : (
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-1">
                      <dt className="text-default-600">订单号</dt>
                      <dd className="select-text break-all tabular-nums text-default-900">{order.order_id}</dd>
                    </div>
                    <Button size="sm" variant="light" color="primary" className="h-11 shrink-0" aria-label="复制订单号" onPress={copyOrderId}>复制</Button>
                  </div>
                )}
              </dl>
              {copyMessage && <p role="status" className="text-sm text-default-600">{copyMessage}</p>}
            </section>
            {invoice && (
              <section className="space-y-2 rounded-2xl border border-default-200 bg-content1 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-base font-semibold text-default-900">发票状态</h3>
                  <Chip size="sm" color={invoice.color} variant="flat">{invoice.label}</Chip>
                </div>
                {order.invoice_requested && order.invoice_status === 'issued' && <p className="text-sm text-default-600">发票已发送至开票邮箱，请注意查收。</p>}
                {order.invoice_requested && order.invoice_status === 'on_hold' && (
                  <p className="text-sm text-default-600">开票申请已保留，如需恢复开票请联系客服。</p>
                )}
                {order.invoice_requested && (order.invoice_status === 'pending_issue' || order.invoice_status === 'processing') && (
                  <p className="text-sm text-default-600">预计 {order.invoice_delivery_workdays || 7} 个工作日内开出，并发送至开票邮箱。</p>
                )}
              </section>
            )}
          </div>
        </ModalBody>
      </ModalContent>
    </Modal>
  );
}

function OrderFilters({ filters, rows, onApply, onClose }: { filters: Filters; rows: OrderRow[]; onApply: (filters: Filters) => void; onClose: () => void }) {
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
    <Modal
      isOpen
      onClose={onClose}
      placement="bottom"
      hideCloseButton
      scrollBehavior="inside"
      classNames={{ base: 'mx-0 my-0 max-h-[85dvh] rounded-b-none rounded-t-2xl', footer: 'pb-[max(1rem,env(safe-area-inset-bottom))]' }}
    >
      <ModalContent>
        <form onSubmit={applyFilters} className="flex min-h-0 flex-col">
          <ModalHeader className="items-center justify-between gap-2 px-4 py-2">
            <h2 className="text-lg font-semibold">筛选订单</h2>
            <Button type="button" variant="light" className="h-11" onPress={onClose}>关闭</Button>
          </ModalHeader>
          <ModalBody className="space-y-2 px-4 pb-4">
            <label className="grid gap-1 text-sm font-medium">
              订单号或订单名称
              <input type="search" value={draft.query} autoComplete="off" onChange={(event) => setDraft({ ...draft, query: event.target.value })} className={FIELD_CLASS} />
            </label>
            <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2">
              <label className="grid min-w-0 gap-1 text-sm font-medium">
                开始日期
                <input type="date" value={draft.startDate} max={draft.endDate || undefined} onChange={(event) => setDraft({ ...draft, startDate: event.target.value })} className={FIELD_CLASS} />
              </label>
              <label className="grid min-w-0 gap-1 text-sm font-medium">
                结束日期
                <input type="date" value={draft.endDate} min={draft.startDate || undefined} onChange={(event) => setDraft({ ...draft, endDate: event.target.value })} className={FIELD_CLASS} />
              </label>
            </div>
            <section className="space-y-2 rounded-xl bg-default-100 p-3">
              <h3 className="text-sm font-semibold text-default-800">全部订单统计</h3>
              <dl className="grid grid-cols-4 gap-x-1 text-center text-sm">
                {STATUSES.map(({ key, label }) => (
                  <div key={key}>
                    <dt className="text-default-600">{label}</dt>
                    <dd className="font-semibold tabular-nums text-default-900">{key === 'all' ? rows.length : stats.counts[key]}</dd>
                  </div>
                ))}
              </dl>
              {stats.hasPaidAmount && <p className="border-t border-default-200 pt-2 text-sm text-default-700">已记录实付合计 <strong>¥{(stats.paidCents / 100).toFixed(2)}</strong></p>}
            </section>
          </ModalBody>
          <ModalFooter className="border-t border-default-200 px-4 pt-3">
            <Button type="button" variant="bordered" className="h-12" onPress={() => setDraft(EMPTY_FILTERS)}>重置</Button>
            <Button type="submit" color="primary" className="h-12 flex-1">应用筛选</Button>
          </ModalFooter>
        </form>
      </ModalContent>
    </Modal>
  );
}

export function MobileOrderHistory({ orders, loading, error, onRefresh }: Props) {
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
          <Button variant="light" isIconOnly aria-label="刷新订单" isLoading={loading} className="h-11 w-11 min-w-11" onPress={onRefresh}>
            <RefreshCw size={18} aria-hidden="true" />
          </Button>
          <Button variant="light" color="primary" className="h-11 gap-1 px-2" onPress={() => navigate(location.search, { state: { orderPanel: 'filters' } })} isDisabled={loading || Boolean(error)}>
            <Filter size={16} aria-hidden="true" />{hasExtraFilters ? '已筛选' : '筛选'}
          </Button>
        </div>
      </header>
      <div role="group" aria-label="订单状态筛选" className="grid grid-cols-4 rounded-xl border border-default-200 bg-content1 p-1">
        {STATUSES.map(({ key, label }) => (
          <button
            key={key}
            type="button"
            aria-pressed={status === key}
            className={`min-h-11 rounded-lg text-sm font-medium ${status === key ? 'bg-primary/10 text-primary' : 'text-default-700'}`}
            onClick={() => {
              if (key === status) return;
              setStatus(key);
              setVisibleCount(PAGE_SIZE);
            }}
          >
            {label}
          </button>
        ))}
      </div>
      {loading ? (
        <div role="status" className="flex items-center justify-center gap-2 rounded-2xl bg-content1 p-6 text-sm text-default-600">
          <Spinner size="sm" /> 正在加载订单…
        </div>
      ) : error ? (
        <div className="space-y-2 rounded-2xl border border-default-200 bg-content1 p-4 text-sm">
          <p role="alert" className="break-words text-danger">{error}</p>
          <Button color="primary" variant="flat" className="h-11" onPress={onRefresh}>重试</Button>
        </div>
      ) : filtered.length ? (
        <>
          <h2 className="text-sm font-semibold text-default-700">{hasFilters ? '筛选结果' : '最近订单'}</h2>
          <ul className="space-y-2.5">
            {filtered.slice(0, visibleCount).map((row) => {
              const { order } = row;
              const amount = getAmount(row);
              return (
                <li key={order.order_id}>
                  <button type="button" onClick={() => { setSelected(row); navigate(location.search, { state: { orderPanel: 'detail' } }); }} className="w-full space-y-2 rounded-2xl border border-default-200 bg-content1 p-3.5 text-left active:bg-default-100">
                    <span className="flex items-start justify-between gap-2">
                      <span className="min-w-0 break-words text-base font-semibold text-default-900">{order.package_name}</span>
                      <span className="shrink-0"><OrderStatusChip {...row} /></span>
                    </span>
                    <span className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                      <span className="text-sm tabular-nums text-default-600">{order.created_at || '时间未知'}</span>
                      <span className="ml-auto flex min-w-0 items-center gap-1 text-right">
                        {amount ? (
                          <span className="min-w-0 break-all text-base font-semibold tabular-nums text-default-900">
                            <span className="mr-1 text-xs font-normal text-default-600">{amount.label}</span>¥{amount.value.toFixed(2)}
                          </span>
                        ) : order.is_cdk && <span className="text-sm text-default-600">激活码兑换</span>}
                        <ChevronRight size={16} className="shrink-0 text-default-500" aria-hidden="true" />
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          {visibleCount < filtered.length && <Button variant="bordered" className="h-11 w-full bg-content1" onPress={() => setVisibleCount((count) => count + PAGE_SIZE)}>加载更多</Button>}
        </>
      ) : (
        <div className="space-y-2 rounded-2xl border border-default-200 bg-content1 p-6 text-center text-sm text-default-600">
          <FileText size={24} className="mx-auto text-default-500" aria-hidden="true" />
          <p>{hasFilters ? '没有找到匹配的订单' : '暂无订单记录'}</p>
          {hasFilters && <Button variant="light" color="primary" className="h-11" onPress={clearFilters}>清除筛选</Button>}
        </div>
      )}
      {panel === 'filters' && <OrderFilters filters={filters} rows={rows} onApply={(nextFilters) => {
        setFilters(nextFilters);
        setVisibleCount(PAGE_SIZE);
        closePanel();
      }} onClose={closePanel} />}
      {panel === 'detail' && selected && <OrderDetail row={selected} onClose={closePanel} />}
    </div>
  );
}
