import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import { ArrowLeft, Filter, RefreshCw, Search, X } from 'lucide-react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useAdminAuth } from '../../../contexts/AdminAuthContext';
import {
  adminDistributorCustomerApi,
  type Customer,
  type SalesListQuery,
  type SalesSite,
  type SellerOrder,
} from '../../../services/distributorCustomerApi';
import {
  DataTable,
  FilterBar,
  FormField,
  InfoGrid,
  MetricStrip,
  PageHeader,
  UserIdentityCell,
  type AdminColumnMeta,
} from '../../components';
import {
  Alert,
  Badge,
  Button,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Sheet,
  SheetBody,
  SheetContent,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '../../ui';

const PAGE_SIZE = 20;

const CUSTOMER_STATUSES: Array<[string, string]> = [
  ['paid', '已付费'],
  ['unpaid', '未付费'],
  ['redeemed', '已兑换'],
  ['active', '有效权益'],
  ['expired', '已过期'],
];

const ORDER_STATUSES: Array<[string, string]> = [
  ['paid', '已支付'],
  ['pending', '待支付'],
  ['failed', '失败'],
];

const ORDER_KINDS: Array<[string, string]> = [
  ['cash', '现金购买'],
  ['cdk', 'CDK 兑换'],
];

const FILTER_KEYS = [
  'site',
  'from_date',
  'to_date',
  'customer_id',
  'kind',
  'status',
  'paid',
  'scope',
] as const;

type FilterKey = (typeof FILTER_KEYS)[number];
type Patch = Partial<Record<FilterKey | 'search' | 'page' | 'detail', string>>;

interface AdminSalesView {
  params: URLSearchParams;
  query: SalesListQuery;
  page: number;
  status: string;
  from: string;
  to: string;
  orders: boolean;
  update: (patch: Patch, replace?: boolean) => void;
}

interface SalesReturn {
  to: string;
  y: number;
}

let previousCustomerList: { key: string; y: number } | undefined;

function useSalesReturn(ready: boolean) {
  const { key, state } = useLocation();
  const restored = useRef(false);

  useEffect(() => {
    const y =
      (state as { restoreSalesScroll?: number } | null)?.restoreSalesScroll ??
      (previousCustomerList?.key === key ? previousCustomerList.y : undefined);
    if (!ready || restored.current || typeof y !== 'number') return;
    const frame = requestAnimationFrame(() => {
      restored.current = true;
      window.scrollTo(0, y);
      previousCustomerList = undefined;
    });
    return () => cancelAnimationFrame(frame);
  }, [key, ready, state]);

  return (to: string): SalesReturn => {
    const y = window.scrollY;
    previousCustomerList = { key, y };
    return { to, y };
  };
}

const shanghaiCalendar = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Shanghai',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const DATE_PRESETS = [
  ['today', '今日'],
  ['yesterday', '昨日'],
  ['week', '近 7 天'],
  ['month', '本月'],
] as const;

function presetRange(preset: (typeof DATE_PRESETS)[number][0]): [string, string] {
  const parts = Object.fromEntries(
    shanghaiCalendar.formatToParts().map(({ type, value }) => [type, value]),
  );
  const today = `${parts.year}-${parts.month}-${parts.day}`;
  const shift = (days: number) =>
    new Date(Date.parse(`${today}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10);
  if (preset === 'yesterday') return [shift(-1), shift(-1)];
  return [
    preset === 'week' ? shift(-6) : preset === 'month' ? `${today.slice(0, 7)}-01` : today,
    today,
  ];
}

function dateParam(value: string | null) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return '';
  const time = Date.parse(`${value}T00:00:00Z`);
  return Number.isNaN(time) || new Date(time).toISOString().slice(0, 10) !== value ? '' : value;
}

function positiveId(value: string | null) {
  const id = value && /^\d+$/.test(value) ? Number(value) : 0;
  return id > 0 && id <= 2147483647 ? id : undefined;
}

function useAdminSalesView(orders = false): AdminSalesView {
  const [params, setParams] = useSearchParams();
  const { state } = useLocation();
  const search = params.get('search')?.trim() || '';
  const site = positiveId(params.get('site'));
  const distributor = positiveId(params.get('distributor_id'));
  const customer = positiveId(params.get('customer_id'));
  const page = positiveId(params.get('page')) || 1;
  const from = dateParam(params.get('from_date'));
  const to = dateParam(params.get('to_date'));
  const rawStatus = orders ? params.get('status') || params.get('paid') : params.get('paid');
  const status = (orders ? ORDER_STATUSES : CUSTOMER_STATUSES).find(([key]) => key === rawStatus)?.[0] || '';
  const rawKind = orders && params.get('kind');
  const kind = rawKind === 'cash' || rawKind === 'cdk' ? rawKind : undefined;

  const query = useMemo<SalesListQuery>(
    () => ({
      current_page: page,
      page_size: PAGE_SIZE,
      search: search || undefined,
      site_id: site,
      distributor_id: distributor,
      customer_id: customer,
      from_date: from || undefined,
      to_date: to || undefined,
      ...(orders ? { status: status || undefined, kind } : { paid: status || undefined }),
      include_sites: 1,
    }),
    [page, search, site, distributor, customer, from, to, orders, status, kind],
  );

  const update = useCallback(
    (patch: Patch, replace = false) => {
      const next = new URLSearchParams(params);
      Object.entries(patch).forEach(([key, value]) => {
        if (value) next.set(key, value);
        else next.delete(key);
      });
      if (next.toString() !== params.toString()) {
        setParams(next, { replace, state, preventScrollReset: true });
      }
    },
    [params, setParams, state],
  );

  return { params, query, page, status, from, to, orders, update };
}

function useAdminSalesList<T>(
  view: AdminSalesView,
  load: (query: SalesListQuery, signal: AbortSignal) => Promise<T>,
) {
  const { query, from, to } = view;
  const enabled = Boolean(query.distributor_id) && !(from && to && from > to);
  const owner = `admin:${query.distributor_id}`;
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<{
    owner: string;
    query: SalesListQuery;
    revision: number;
    data?: T;
    error?: string;
  }>();

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    queueMicrotask(async () => {
      if (controller.signal.aborted) return;
      try {
        const data = await load(query, controller.signal);
        if (!controller.signal.aborted) setResult({ owner, query, revision, data });
      } catch (error) {
        if (!controller.signal.aborted) {
          setResult((previous) => ({
            owner,
            query,
            revision,
            data: previous?.owner === owner ? previous.data : undefined,
            error: error instanceof Error ? error.message : '加载失败',
          }));
        }
      }
    });
    return () => controller.abort();
  }, [enabled, load, owner, query, revision]);

  const current = result?.owner === owner && result.query === query && result.revision === revision;

  return {
    data: enabled && result?.owner === owner ? result.data : undefined,
    loading: enabled && !current,
    error: !query.distributor_id
      ? '请从分销商管理选择分销商。'
      : !enabled
        ? '结束日期不能早于开始日期。'
        : current
          ? result?.error
          : undefined,
    refresh: () => setRevision((value) => value + 1),
  };
}

const AdminSalesFilterBar: React.FC<{
  view: AdminSalesView;
  sites: SalesSite[];
  loading: boolean;
  refresh: () => void;
}> = ({ view, sites, loading, refresh }) => {
  const { params, query, orders, status, from, to, update } = view;
  const search = query.search || '';
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState(search);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    clearTimeout(timer.current);
    setInput(search);
    return () => clearTimeout(timer.current);
  }, [params, search]);

  const commit = (value: string) => {
    clearTimeout(timer.current);
    const normalized = value.trim();
    if (normalized !== search) update({ search: normalized, page: '', detail: '' }, true);
  };

  const change = (patch: Patch) => {
    clearTimeout(timer.current);
    update({ search: input.trim(), ...patch, page: '', detail: '' });
  };

  const reset = () => {
    setInput('');
    change({ ...Object.fromEntries(FILTER_KEYS.map((key) => [key, ''])), search: '' });
  };

  const selectedSite = sites.find((site) => site.id === query.site_id);
  const siteOptions: Array<[string, string]> = sites.map((site) => [
    String(site.id),
    site.name || `站点 #${site.id}`,
  ]);
  if (query.site_id && !selectedSite) {
    siteOptions.push([String(query.site_id), `站点 #${query.site_id}`]);
  }
  const hasFilters = Boolean(
    query.site_id || status || query.kind || from || to || query.customer_id,
  );
  const statusLabel = (orders ? ORDER_STATUSES : CUSTOMER_STATUSES).find(
    ([key]) => key === status,
  )?.[1];

  return (
    <div className="space-y-2.5">
      <FilterBar className="pb-0">
        <form
          role="search"
          className="min-w-[220px] flex-1 max-w-md"
          onSubmit={(event) => {
            event.preventDefault();
            commit(input);
          }}
        >
          <Input
            aria-label="搜索"
            placeholder={orders ? '订单号、客户 ID 或完整邮箱' : '客户 ID、用户名或完整邮箱'}
            startIcon={<Search className="h-3.5 w-3.5" />}
            endIcon={
              input ? (
                <button
                  type="button"
                  aria-label="清空搜索"
                  onClick={() => {
                    setInput('');
                    commit('');
                  }}
                  className="rounded p-0.5 text-[var(--a-fg-subtle)] hover:text-[var(--a-fg)]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              ) : undefined
            }
            value={input}
            onChange={(e) => {
              const value = e.target.value;
              setInput(value);
              clearTimeout(timer.current);
              timer.current = setTimeout(() => commit(value), 300);
            }}
          />
        </form>

        <div className="flex flex-wrap items-center gap-1" aria-label="快捷日期">
          {DATE_PRESETS.map(([key, label]) => {
            const [start, end] = presetRange(key);
            const active = from === start && to === end;
            return (
              <Button
                key={key}
                size="xs"
                variant={active ? 'primary' : 'outline'}
                onClick={() => change({ from_date: start, to_date: end })}
              >
                {label}
              </Button>
            );
          })}
        </div>

        <div className="flex items-center gap-2 ml-auto">
          <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
            <Filter className="h-3.5 w-3.5" />
            筛选
          </Button>
          <Button
            variant="outline"
            size="icon"
            aria-label="刷新"
            disabled={loading}
            onClick={() => (input.trim() === search ? refresh() : commit(input))}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          </Button>
        </div>
      </FilterBar>

      {hasFilters && (
        <div
          className="flex flex-wrap items-center gap-2 px-4 text-xs text-[var(--a-fg-muted)] md:px-6"
          aria-label="生效筛选"
        >
          {query.site_id && (
            <Badge tone="neutral">{selectedSite?.name || `站点 #${query.site_id}`}</Badge>
          )}
          {(from || to) && (
            <Badge tone="neutral">
              {from || '不限'} 至 {to || '不限'}
            </Badge>
          )}
          {statusLabel && <Badge tone="primary">{statusLabel}</Badge>}
          {query.kind && (
            <Badge tone="neutral">
              {ORDER_KINDS.find(([key]) => key === query.kind)?.[1]}
            </Badge>
          )}
          {query.customer_id && <Badge tone="primary">客户 #{query.customer_id}</Badge>}
          <Button size="xs" variant="ghost" onClick={reset}>
            清除筛选
          </Button>
        </div>
      )}

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent widthClassName="w-full max-w-md">
          <SheetHeader>
            <SheetTitle>筛选条件</SheetTitle>
          </SheetHeader>
          <SheetBody className="space-y-4">
            {(sites.length > 1 || (query.site_id && !selectedSite)) && (
              <FormField label="站点">
                <Select
                  value={String(query.site_id || 'all')}
                  onValueChange={(value) => change({ site: value === 'all' ? '' : value })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">全部站点</SelectItem>
                    {siteOptions.map(([key, title]) => (
                      <SelectItem key={key} value={key}>
                        {title}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FormField>
            )}

            <FormField label="状态">
              <Select
                value={status || 'all'}
                onValueChange={(value) => {
                  const next = value === 'all' ? '' : value;
                  change(orders ? { status: next, paid: '' } : { paid: next });
                }}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">全部状态</SelectItem>
                  {(orders ? ORDER_STATUSES : CUSTOMER_STATUSES).map(([key, title]) => (
                    <SelectItem key={key} value={key}>
                      {title}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>

            {orders && (
              <FormField label="来源">
                <Select
                  value={query.kind || 'all'}
                  onValueChange={(value) => change({ kind: value === 'all' ? '' : value })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">全部来源</SelectItem>
                    {ORDER_KINDS.map(([key, title]) => (
                      <SelectItem key={key} value={key}>
                        {title}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FormField>
            )}

            <FormField label="开始日期">
              <Input
                type="date"
                value={from}
                onChange={(e) => change({ from_date: e.target.value })}
              />
            </FormField>

            <FormField label="结束日期">
              <Input
                type="date"
                value={to}
                onChange={(e) => change({ to_date: e.target.value })}
              />
            </FormField>

            {query.customer_id && (
              <Button
                variant="outline"
                size="sm"
                className="w-full"
                onClick={() => change({ customer_id: '' })}
              >
                移除客户 #{query.customer_id} 筛选
              </Button>
            )}
          </SheetBody>
          <SheetFooter>
            <Button variant="ghost" onClick={reset}>
              重置筛选
            </Button>
            <Button variant="primary" onClick={() => setOpen(false)}>
              完成
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/*                     AdminDistributorCustomersPage                          */
/* -------------------------------------------------------------------------- */

const customerName = (customer: Customer) => customer.username || `客户 #${customer.id}`;
const customerSiteName = (customer: Customer) =>
  customer.site_name || (customer.registration_site_id ? `站点 #${customer.registration_site_id}` : '—');
const customerAmount = (customer: Customer) => `¥${customer.paid_total || '0.00'}`;
const activePackages = (customer: Customer) =>
  customer.packages
    .filter((item) => item.status === 'active')
    .map(
      (item) =>
        `${item.package_name || '套餐'}${item.expires_at ? `（至 ${item.expires_at.slice(0, 10)}）` : ''}`,
    )
    .join('、') || '—';

export const AdminDistributorCustomersPage: React.FC = () => {
  const view = useAdminSalesView(false);
  const { data, loading, error, refresh } = useAdminSalesList(
    view,
    adminDistributorCustomerApi.list,
  );
  const { can } = useAdminAuth();
  const detailId = positiveId(view.params.get('detail'));
  const selected = data?.items.find((customer) => customer.id === detailId);
  const navigate = useNavigate();
  const location = useLocation();
  const rememberReturn = useSalesReturn(Boolean(data && !loading));

  const openOrders = (id: number) => {
    const next = new URLSearchParams({ customer_id: String(id) });
    if (view.query.site_id) next.set('site', String(view.query.site_id));
    if (view.query.distributor_id) next.set('distributor_id', String(view.query.distributor_id));
    const salesReturn = rememberReturn(location.pathname + location.search);
    navigate(`/star-admin/distributor-orders?${next}`, { state: { salesReturn } });
  };

  const columns = useMemo<ColumnDef<Customer, unknown>[]>(
    () => [
      {
        id: 'customer',
        header: '客户',
        size: 210,
        enableHiding: false,
        cell: ({ row }) => (
          <UserIdentityCell
            userId={row.original.id}
            username={customerName(row.original)}
          />
        ),
      },
      {
        id: 'site',
        header: '站点',
        size: 150,
        meta: { label: '站点' } as AdminColumnMeta,
        cell: ({ row }) => (
          <span className="text-[13px] text-[var(--a-fg)]">{customerSiteName(row.original)}</span>
        ),
      },
      {
        id: 'amount',
        header: '付费金额',
        size: 120,
        meta: { align: 'right', label: '付费金额' } as AdminColumnMeta,
        cell: ({ row }) => (
          <span className="font-medium tabular-nums text-[var(--a-fg)]">
            {customerAmount(row.original)}
          </span>
        ),
      },
      {
        id: 'counts',
        header: '现金 / CDK',
        size: 115,
        meta: { align: 'center', label: '现金 / CDK' } as AdminColumnMeta,
        cell: ({ row }) => (
          <span className="tabular-nums text-xs text-[var(--a-fg-muted)]">
            {row.original.paid_count ?? 0} / {row.original.redeemed_count ?? 0}
          </span>
        ),
      },
      {
        id: 'created_at',
        header: '注册时间',
        size: 125,
        meta: { label: '注册时间' } as AdminColumnMeta,
        cell: ({ row }) => (
          <span className="whitespace-nowrap text-xs tabular-nums text-[var(--a-fg-muted)]">
            {row.original.created_at?.slice(0, 10) || '—'}
          </span>
        ),
      },
      {
        id: 'packages',
        header: '有效权益',
        size: 240,
        meta: { label: '有效权益' } as AdminColumnMeta,
        cell: ({ row }) => (
          <span className="block max-w-xs truncate text-xs text-[var(--a-fg)]" title={activePackages(row.original)}>
            {activePackages(row.original)}
          </span>
        ),
      },
      {
        id: 'actions',
        header: '操作',
        size: 90,
        enableHiding: false,
        meta: { align: 'right', stickyRight: true, label: '操作' } as AdminColumnMeta,
        cell: ({ row }) => (
          <Button
            size="xs"
            variant="secondary"
            disabled={loading}
            onClick={() => view.update({ detail: String(row.original.id) }, true)}
          >
            详情
          </Button>
        ),
      },
    ],
    [loading, view],
  );

  const summary = data?.summary;
  const missingDistributor = !view.query.distributor_id;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        title="分销商注册客户"
        count={data?.total}
        description={
          view.query.distributor_id
            ? `代理 #${view.query.distributor_id} 名下的专属注册客户，联系方式已脱敏。`
            : '仅显示当前代理名下的专属注册客户，联系方式已脱敏。'
        }
        actions={
          <Button asChild variant="outline" size="sm">
            <Link to="/star-admin/distributors">
              <ArrowLeft className="h-3.5 w-3.5" />
              返回分销商管理
            </Link>
          </Button>
        }
      />

      {missingDistributor ? (
        <div className="px-4 md:px-6">
          <Alert tone="warning" title="请从分销商管理选择分销商">
            当前链接缺少分销商参数，请前往「分销商管理」并点击对应代理详情中的「注册客户」。
          </Alert>
        </div>
      ) : (
        <>
          <div className="space-y-3 pb-3.5">
            <AdminSalesFilterBar
              view={view}
              sites={data?.sites || []}
              loading={loading}
              refresh={refresh}
            />
            {summary && (
              <div className="px-4 md:px-6">
                <MetricStrip
                  columns={4}
                  items={[
                    { label: '客户总数', value: summary.customers },
                    { label: '今日新增', value: summary.today ?? 0 },
                    { label: '付费客户', value: summary.paid_customers ?? 0 },
                    { label: '有效权益', value: summary.active, tone: 'success' },
                  ]}
                />
              </div>
            )}
          </div>

          <DataTable
            columns={columns}
            data={data?.items || []}
            highlightQuery={view.query.search}
            loading={loading}
            error={error}
            onRetry={refresh}
            emptyTitle="暂无客户"
            heightMode="viewport"
            enableColumnVisibility
            columnVisibilityStorageKey="star_admin_dist_customers_columns_v1"
            getRowId={(row) => String(row.id)}
            page={view.page}
            pageSize={PAGE_SIZE}
            total={data?.total ?? 0}
            onPageChange={(nextPage) =>
              view.update({ page: nextPage === 1 ? '' : String(nextPage), detail: '' })
            }
          />
        </>
      )}

      <Sheet
        open={Boolean(selected)}
        onOpenChange={(open) => {
          if (!open) view.update({ detail: '' }, true);
        }}
      >
        <SheetContent widthClassName="w-full max-w-lg">
          <SheetHeader>
            <SheetTitle>客户详情</SheetTitle>
          </SheetHeader>
          <SheetBody className="space-y-5">
            {selected && (
              <>
                <div className="space-y-3">
                  <h2 className="text-base font-semibold text-[var(--a-fg)]">
                    {customerName(selected)}
                  </h2>
                  <InfoGrid
                    items={[
                      { label: '客户 ID', value: selected.id, mono: true },
                      { label: '邮箱', value: selected.email || '—', mono: true },
                      { label: '注册站点', value: customerSiteName(selected) },
                      { label: '付费金额', value: customerAmount(selected) },
                      { label: '现金订单', value: selected.paid_count ?? 0 },
                      { label: 'CDK 兑换', value: selected.redeemed_count ?? 0 },
                    ]}
                  />
                </div>

                <div className="space-y-2.5 border-t border-[var(--a-border)] pt-4">
                  <h3 className="text-sm font-semibold text-[var(--a-fg)]">权益记录</h3>
                  {selected.packages.length > 0 ? (
                    <ul className="divide-y divide-[var(--a-border)] rounded-xl border border-[var(--a-border)] bg-[var(--a-surface-subtle)] px-3.5 text-xs">
                      {selected.packages.map((item) => (
                        <li key={item.id} className="py-2.5 text-[var(--a-fg)]">
                          <span className="font-medium">{item.package_name || '套餐'}</span>
                          <span className="text-[var(--a-fg-muted)]">
                            {' · '}
                            {item.way === 'exchange' ? 'CDK 兑换' : '在线购买'} · {item.status}
                            {item.expires_at ? ` · 到期 ${item.expires_at.slice(0, 10)}` : ''}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-xs text-[var(--a-fg-muted)]">暂无权益记录</p>
                  )}
                </div>
              </>
            )}
          </SheetBody>
          {selected && can('commission.read') && (
            <SheetFooter>
              <Button variant="primary" onClick={() => openOrders(selected.id)}>
                查看该客户订单
              </Button>
            </SheetFooter>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/*                      AdminDistributorOrdersPage                            */
/* -------------------------------------------------------------------------- */

const ORDER_STATUS_LABELS = Object.fromEntries(ORDER_STATUSES);
const ORDER_KIND_LABELS: Record<'cash' | 'cdk', string> = {
  cash: '现金购买',
  cdk: 'CDK 兑换',
};

const orderStatusTone = (status: string): 'success' | 'warning' | 'danger' | 'neutral' => {
  if (status === 'paid') return 'success';
  if (status === 'failed') return 'danger';
  if (status === 'pending') return 'warning';
  return 'neutral';
};

export const AdminDistributorOrdersPage: React.FC = () => {
  const view = useAdminSalesView(true);
  const { data, loading, error, refresh } = useAdminSalesList(
    view,
    adminDistributorCustomerApi.orders,
  );
  const detailId = positiveId(view.params.get('detail'));
  const selected = data?.items.find((order) => order.id === detailId);
  const navigate = useNavigate();
  const location = useLocation();
  const salesReturn = (location.state as { salesReturn?: SalesReturn } | null)?.salesReturn;

  const columns = useMemo<ColumnDef<SellerOrder, unknown>[]>(
    () => [
      {
        id: 'order_id',
        header: '订单号',
        size: 200,
        enableHiding: false,
        cell: ({ row }) => (
          <span className="break-all font-mono text-xs text-[var(--a-fg)]">
            {row.original.order_id}
          </span>
        ),
      },
      {
        id: 'customer',
        header: '客户',
        size: 185,
        meta: { label: '客户' } as AdminColumnMeta,
        cell: ({ row }) =>
          row.original.user_id ? (
            <UserIdentityCell
              size="sm"
              userId={row.original.user_id}
              username={row.original.username}
            />
          ) : (
            <span className="text-[13px] text-[var(--a-fg-subtle)]">未关联客户</span>
          ),
      },
      {
        id: 'site',
        header: '站点',
        size: 140,
        meta: { label: '站点' } as AdminColumnMeta,
        cell: ({ row }) => (
          <span className="text-xs text-[var(--a-fg)]">
            {row.original.site_name || row.original.site_id || '—'}
          </span>
        ),
      },
      {
        id: 'package',
        header: '套餐',
        size: 150,
        meta: { label: '套餐' } as AdminColumnMeta,
        cell: ({ row }) => (
          <span className="text-xs text-[var(--a-fg)]">{row.original.package_name || '—'}</span>
        ),
      },
      {
        id: 'kind',
        header: '来源',
        size: 100,
        meta: { label: '来源' } as AdminColumnMeta,
        cell: ({ row }) => (
          <Badge tone={row.original.kind === 'cash' ? 'primary' : 'neutral'}>
            {ORDER_KIND_LABELS[row.original.kind]}
          </Badge>
        ),
      },
      {
        id: 'amount',
        header: '金额',
        size: 105,
        meta: { align: 'right', label: '金额' } as AdminColumnMeta,
        cell: ({ row }) => (
          <span className="tabular-nums text-[var(--a-fg)]">
            {row.original.kind === 'cash' ? `¥${row.original.amount}` : '—'}
          </span>
        ),
      },
      {
        id: 'income',
        header: '分销收益',
        size: 105,
        meta: { align: 'right', label: '分销收益' } as AdminColumnMeta,
        cell: ({ row }) => (
          <span className="font-medium tabular-nums text-[var(--a-success)]">
            {row.original.income ? `¥${row.original.income}` : '—'}
          </span>
        ),
      },
      {
        id: 'status',
        header: '状态',
        size: 95,
        meta: { label: '状态' } as AdminColumnMeta,
        cell: ({ row }) => (
          <Badge tone={orderStatusTone(row.original.status)}>
            {ORDER_STATUS_LABELS[row.original.status] || row.original.status}
          </Badge>
        ),
      },
      {
        id: 'time',
        header: '时间',
        size: 145,
        meta: { label: '时间' } as AdminColumnMeta,
        cell: ({ row }) => (
          <span className="whitespace-nowrap text-xs tabular-nums text-[var(--a-fg-muted)]">
            {(row.original.paid_at || row.original.created_at)?.slice(0, 16).replace('T', ' ') ||
              '—'}
          </span>
        ),
      },
      {
        id: 'actions',
        header: '操作',
        size: 90,
        enableHiding: false,
        meta: { align: 'right', stickyRight: true, label: '操作' } as AdminColumnMeta,
        cell: ({ row }) => (
          <Button
            size="xs"
            variant="secondary"
            disabled={loading}
            onClick={() => view.update({ detail: String(row.original.id) }, true)}
          >
            详情
          </Button>
        ),
      },
    ],
    [loading, view],
  );

  const missingDistributor = !view.query.distributor_id;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        title="分销商销售订单"
        count={data?.total}
        description={
          view.query.distributor_id
            ? `代理 #${view.query.distributor_id} 销售的订单明细，CDK 订单不展示兑换码。`
            : '明细仅显示当前代理销售的订单，CDK 订单不展示兑换码。'
        }
        actions={
          <>
            {salesReturn && (
              <Button
                variant="outline"
                size="sm"
                onClick={() =>
                  navigate(salesReturn.to, {
                    state: { restoreSalesScroll: salesReturn.y },
                    replace: true,
                  })
                }
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                返回客户列表
              </Button>
            )}
            <Button asChild variant="outline" size="sm">
              <Link to="/star-admin/distributors">
                <ArrowLeft className="h-3.5 w-3.5" />
                返回分销商管理
              </Link>
            </Button>
          </>
        }
      />

      {missingDistributor ? (
        <div className="px-4 md:px-6">
          <Alert tone="warning" title="请从分销商管理选择分销商">
            当前链接缺少分销商参数，请前往「分销商管理」并点击对应代理详情中的「销售订单」。
          </Alert>
        </div>
      ) : (
        <>
          <div className="space-y-3 pb-3.5">
            <AdminSalesFilterBar
              view={view}
              sites={data?.sites || []}
              loading={loading}
              refresh={refresh}
            />
            {data && (
              <div className="space-y-2 px-4 md:px-6">
                {data.scope === 'team' && (
                  <p className="text-xs text-[var(--a-fg-muted)]">
                    以下统计包含本人及直属二级代理；订单明细仅显示本人销售。
                  </p>
                )}
                <MetricStrip
                  columns={4}
                  items={[
                    { label: '订单总数', value: data.summary.orders },
                    { label: '已支付现金订单', value: data.summary.cash },
                    {
                      label: '现金销售额',
                      value: `¥${data.summary.cash_amount ?? '0.00'}`,
                      tone: 'primary',
                    },
                    { label: 'CDK 订单', value: data.summary.cdk },
                  ]}
                />
              </div>
            )}
          </div>

          <DataTable
            columns={columns}
            data={data?.items || []}
            highlightQuery={view.query.search}
            loading={loading}
            error={error}
            onRetry={refresh}
            emptyTitle="暂无本人销售订单"
            heightMode="viewport"
            enableColumnVisibility
            columnVisibilityStorageKey="star_admin_dist_orders_columns_v1"
            getRowId={(row) => String(row.id)}
            page={view.page}
            pageSize={PAGE_SIZE}
            total={data?.total ?? 0}
            onPageChange={(nextPage) =>
              view.update({ page: nextPage === 1 ? '' : String(nextPage), detail: '' })
            }
          />
        </>
      )}

      <Sheet
        open={Boolean(selected)}
        onOpenChange={(open) => {
          if (!open) view.update({ detail: '' }, true);
        }}
      >
        <SheetContent widthClassName="w-full max-w-lg">
          <SheetHeader>
            <SheetTitle>订单详情</SheetTitle>
          </SheetHeader>
          <SheetBody className="space-y-5">
            {selected && (
              <>
                <p className="break-all font-mono text-sm font-medium text-[var(--a-fg)]">
                  {selected.order_id}
                </p>

                <InfoGrid
                  items={[
                    {
                      label: '客户',
                      value: selected.user_id
                        ? `${selected.username || '客户'} #${selected.user_id}`
                        : '未关联客户',
                    },
                    { label: '站点', value: selected.site_name || selected.site_id || '—' },
                    { label: '套餐', value: selected.package_name || '—' },
                    { label: '来源', value: ORDER_KIND_LABELS[selected.kind] },
                    {
                      label: '金额',
                      value: selected.kind === 'cash' ? `¥${selected.amount}` : '—',
                    },
                    {
                      label: '状态',
                      value: ORDER_STATUS_LABELS[selected.status] || selected.status,
                    },
                    {
                      label: '创建时间',
                      value: selected.created_at?.slice(0, 16).replace('T', ' ') || '—',
                    },
                    {
                      label: '支付时间',
                      value: selected.paid_at?.slice(0, 16).replace('T', ' ') || '—',
                    },
                  ]}
                />

                <div className="space-y-2 border-t border-[var(--a-border)] pt-4 text-sm">
                  <h3 className="font-semibold text-[var(--a-fg)]">分销收益</h3>
                  <p className="text-lg font-semibold tabular-nums text-[var(--a-success)]">
                    {selected.income ? `¥${selected.income}` : '—'}
                  </p>
                  {selected.income && selected.quote && (
                    <div className="space-y-1 rounded-xl border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-3.5 text-xs leading-5 text-[var(--a-fg)]">
                      <p>
                        成交价 ¥{selected.quote.price} · 参考价 ¥{selected.quote.main_price}
                      </p>
                      <p>结算价 ¥{selected.quote.floor}</p>
                      {Number(selected.quote.premium_fee) > 0 && (
                        <p>
                          超额服务费 ¥{selected.quote.premium_fee}（¥
                          {selected.quote.premium_amount} ×{' '}
                          {Number((Number(selected.quote.premium_fee_rate) * 100).toFixed(4))}%）
                        </p>
                      )}
                      <p>
                        平台收入 ¥{selected.quote.platform} · 分销收益 ¥{selected.quote.commission}
                      </p>
                      {Number(selected.sub_income) > 0 && <p>含二级收益 ¥{selected.sub_income}</p>}
                      <p className="pt-1 text-[var(--a-fg-muted)]">
                        按下单时的规则计算，后续调价不影响本单。
                      </p>
                    </div>
                  )}
                </div>
              </>
            )}
          </SheetBody>
        </SheetContent>
      </Sheet>
    </div>
  );
};
