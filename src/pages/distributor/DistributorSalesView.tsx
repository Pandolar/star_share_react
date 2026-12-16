import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Alert, Button, Card, CardBody, Drawer, DrawerBody, DrawerContent, DrawerFooter, DrawerHeader, Input, Pagination, Select, SelectItem, Spinner, Table, TableBody, TableCell, TableColumn, TableHeader, TableRow } from '@heroui/react';
import { useLocation, useSearchParams } from 'react-router-dom';
import type { SalesListQuery, SalesSite } from '../../services/distributorCustomerApi';

const pageSize = 20;
const customerStatuses = [
  ['paid', '已付费'], ['unpaid', '未付费'], ['redeemed', '已兑换'], ['active', '有效权益'], ['expired', '已过期'],
];
export const orderStatuses = [['paid', '已支付'], ['pending', '待支付'], ['failed', '失败']];
const orderKinds = [['cash', '现金购买'], ['cdk', 'CDK 兑换']];
const filterKeys = ['site', 'from_date', 'to_date', 'customer_id', 'kind', 'status', 'paid', 'scope'] as const;
type FilterKey = typeof filterKeys[number];
type Patch = Partial<Record<FilterKey | 'search' | 'page' | 'detail', string>>;
interface SalesView {
  params: URLSearchParams;
  query: SalesListQuery;
  page: number;
  status: string;
  from: string;
  to: string;
  team: boolean;
  orders: boolean;
  admin: boolean;
  update: (patch: Patch, replace?: boolean) => void;
}

export interface SalesReturn { to: string; y: number }
let previousCustomerList: { key: string; y: number } | undefined;

export function useSalesReturn(ready: boolean) {
  const { key, state } = useLocation();
  const restored = useRef(false);
  useEffect(() => {
    const y = state?.restoreSalesScroll ?? (previousCustomerList?.key === key ? previousCustomerList.y : undefined);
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
const calendar = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' });
const presets = [['today', '今日'], ['yesterday', '昨日'], ['week', '近 7 天'], ['month', '本月']] as const;

function presetRange(preset: typeof presets[number][0]) {
  const parts = Object.fromEntries(calendar.formatToParts().map(({ type, value }) => [type, value]));
  const today = `${parts.year}-${parts.month}-${parts.day}`;
  const shift = (days: number) => new Date(Date.parse(`${today}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10);
  if (preset === 'yesterday') return [shift(-1), shift(-1)];
  return [preset === 'week' ? shift(-6) : preset === 'month' ? `${today.slice(0, 7)}-01` : today, today];
}

function dateParam(value: string | null) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return '';
  const time = Date.parse(`${value}T00:00:00Z`);
  return Number.isNaN(time) || new Date(time).toISOString().slice(0, 10) !== value ? '' : value;
}

export function positiveId(value: string | null) {
  const id = value && /^\d+$/.test(value) ? Number(value) : 0;
  return id > 0 && id <= 2147483647 ? id : undefined;
}

export function useSalesView(admin: boolean, orders = false): SalesView {
  const [params, setParams] = useSearchParams();
  const { state } = useLocation();
  const search = params.get('search')?.trim() || '';
  const site = positiveId(params.get('site'));
  const distributor = admin ? positiveId(params.get('distributor_id')) : undefined;
  const customer = positiveId(params.get('customer_id'));
  const page = positiveId(params.get('page')) || 1;
  const from = dateParam(params.get('from_date'));
  const to = dateParam(params.get('to_date'));
  const rawStatus = orders ? (params.get('status') || params.get('paid')) : params.get('paid');
  const status = (orders ? orderStatuses : customerStatuses).find(([key]) => key === rawStatus)?.[0] || '';
  const rawKind = orders && params.get('kind');
  const kind = rawKind === 'cash' || rawKind === 'cdk' ? rawKind : undefined;
  const team = orders && !admin && params.get('scope') === 'team';
  const scope = team && !search && !customer ? 'team' : undefined;
  const query = useMemo<SalesListQuery>(() => ({
    current_page: page, page_size: pageSize, search: search || undefined, site_id: site,
    distributor_id: distributor, customer_id: customer, from_date: from || undefined, to_date: to || undefined,
    ...(orders ? { status: status || undefined, kind, scope } : { paid: status || undefined }),
    include_sites: 1,
  }), [page, search, site, distributor, customer, from, to, orders, status, kind, scope]);
  const update = useCallback((patch: Patch, replace = false) => {
    const next = new URLSearchParams(params);
    Object.entries(patch).forEach(([key, value]) => {
      if (value) next.set(key, value);
      else next.delete(key);
    });
    if (next.toString() !== params.toString()) setParams(next, { replace, state, preventScrollReset: true });
  }, [params, setParams, state]);
  return { params, query, page, status, from, to, team, orders, admin, update };
}

export function useSalesList<T>(view: SalesView, load: (query: SalesListQuery, signal: AbortSignal) => Promise<T>) {
  const { admin, query, from, to } = view;
  const enabled = (!admin || Boolean(query.distributor_id)) && !(from && to && from > to);
  const owner = admin ? `admin:${query.distributor_id}` : 'self';
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<{ owner: string; query: SalesListQuery; revision: number; data?: T; error?: string }>();
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    // Avoid dispatching a request for an effect replayed before it can paint.
    queueMicrotask(async () => {
      if (controller.signal.aborted) return;
      try {
        const data = await load(query, controller.signal);
        if (!controller.signal.aborted) setResult({ owner, query, revision, data });
      } catch (error) {
        if (!controller.signal.aborted) setResult(previous => ({
          owner, query, revision, data: previous?.owner === owner ? previous.data : undefined,
          error: error instanceof Error ? error.message : '加载失败',
        }));
      }
    });
    return () => controller.abort();
  }, [enabled, load, owner, query, revision]);
  const current = result?.owner === owner && result.query === query && result.revision === revision;
  return {
    data: enabled && result?.owner === owner ? result.data : undefined,
    loading: enabled && !current,
    error: admin && !query.distributor_id ? '请从分销商管理选择分销商。'
      : !enabled ? '结束日期不能早于开始日期。' : current ? result?.error : undefined,
    refresh: () => setRevision(value => value + 1),
  };
}

export function SalesDrawer({ title, open, onClose, children, footer }: {
  title: string; open: boolean; onClose: () => void; children: ReactNode; footer?: ReactNode;
}) {
  return <Drawer isOpen={open} onOpenChange={value => { if (!value) onClose(); }} placement="right" scrollBehavior="inside">
    <DrawerContent>
      <DrawerHeader>{title}</DrawerHeader>
      <DrawerBody>{children}</DrawerBody>
      {footer && <DrawerFooter>{footer}</DrawerFooter>}
    </DrawerContent>
  </Drawer>;
}

function FilterSelect({ label, value, options, change }: {
  label: string; value: string; options: string[][]; change: (value: string) => void;
}) {
  return <Select label={label} selectedKeys={[value || 'all']} disallowEmptySelection onSelectionChange={keys => {
    const key = Array.from(keys)[0];
    if (key != null) change(key === 'all' ? '' : String(key));
  }}>
    {[['all', `全部${label}`], ...options].map(([key, title]) => <SelectItem key={key}>{title}</SelectItem>)}
  </Select>;
}

export function SalesFilters({ view, sites, loading, refresh }: {
  view: SalesView; sites: SalesSite[]; loading: boolean; refresh: () => void;
}) {
  const { params, query, admin, orders, status, team, from, to, update } = view;
  const search = query.search || '';
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState(search);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // Changing history entries cancels a draft search, even if both entries share the same text.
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
    change({ ...Object.fromEntries(filterKeys.map(key => [key, ''])), search: '' });
  };
  const selectedSite = sites.find(site => site.id === query.site_id);
  const siteOptions = sites.map(site => [String(site.id), site.name || `站点 #${site.id}`]);
  if (query.site_id && !selectedSite) siteOptions.push([String(query.site_id), `站点 #${query.site_id}`]);
  const hasFilters = Boolean(query.site_id || status || query.kind || team || from || to || query.customer_id);
  const statusLabel = (orders ? orderStatuses : customerStatuses).find(([key]) => key === status)?.[1];
  const individualSearch = Boolean(search || query.customer_id);
  return <Card shadow="sm"><CardBody className="gap-3">
    <div className="flex flex-wrap items-center gap-2">
      <form role="search" className="min-w-52 flex-1" onSubmit={event => { event.preventDefault(); commit(input); }}>
        <Input aria-label="搜索" placeholder={orders ? '订单号、客户 ID 或完整邮箱' : '客户 ID、用户名或完整邮箱'}
          value={input} onValueChange={value => {
            setInput(value);
            clearTimeout(timer.current);
            timer.current = setTimeout(() => commit(value), 300);
          }} />
      </form>
      <Button variant="flat" onPress={() => setOpen(true)}>筛选</Button>
      <Button variant="light" isDisabled={loading} onPress={() => input.trim() === search ? refresh() : commit(input)}>刷新</Button>
    </div>
    <div className="flex flex-wrap items-center gap-1" aria-label="快捷日期">
      {presets.map(([key, label]) => {
        const [start, end] = presetRange(key);
        return <Button key={key} size="sm" color={from === start && to === end ? 'primary' : 'default'} variant="flat"
          onPress={() => change({ from_date: start, to_date: end })}>{label}</Button>;
      })}
    </div>
    {hasFilters && <div className="flex flex-wrap items-center gap-x-3 text-sm text-default-600" aria-label="生效筛选">
      {query.site_id && <span>{selectedSite?.name || `站点 #${query.site_id}`}</span>}
      {(from || to) && <span>{from || '不限'} 至 {to || '不限'}</span>}
      {statusLabel && <span>{statusLabel}</span>}
      {query.kind && <span>{orderKinds.find(([key]) => key === query.kind)?.[1]}</span>}
      {query.customer_id && <span>客户 #{query.customer_id}</span>}
      {team && !search && !query.customer_id && <span>团队经营统计</span>}
      <Button size="sm" variant="light" onPress={reset}>清除筛选</Button>
    </div>}
    <SalesDrawer title="筛选" open={open} onClose={() => setOpen(false)} footer={<>
      <Button variant="light" onPress={reset}>重置筛选</Button>
      <Button color="primary" onPress={() => setOpen(false)}>完成</Button>
    </>}>
      {(sites.length > 1 || (query.site_id && !selectedSite)) && <FilterSelect label="站点" value={String(query.site_id || '')}
        options={siteOptions} change={value => change({ site: value })} />}
      <FilterSelect label="状态" value={status} options={orders ? orderStatuses : customerStatuses}
        change={value => change(orders ? { status: value, paid: '' } : { paid: value })} />
      {orders && <FilterSelect label="来源" value={query.kind || ''} options={orderKinds} change={value => change({ kind: value })} />}
      {orders && !admin && <Select label="经营统计范围" selectedKeys={[team && !individualSearch ? 'team' : 'self']} disallowEmptySelection
        isDisabled={individualSearch} description={individualSearch ? '按订单或客户查询时仅统计本人销售。' : undefined}
        onSelectionChange={keys => change({ scope: Array.from(keys)[0] === 'team' ? 'team' : '' })}>
        <SelectItem key="self">仅本人</SelectItem>
        <SelectItem key="team">本人及直属二级</SelectItem>
      </Select>}
      <Input label="开始日期" type="date" value={from} onValueChange={value => change({ from_date: value })} />
      <Input label="结束日期" type="date" value={to} onValueChange={value => change({ to_date: value })} />
      {query.customer_id && <Button variant="flat" onPress={() => change({ customer_id: '' })}>移除客户 #{query.customer_id} 筛选</Button>}
    </SalesDrawer>
  </CardBody></Card>;
}

export function SalesStats({ values }: { values: [string, ReactNode][] }) {
  return <div className="grid grid-cols-2 gap-3 md:grid-cols-4">{values.map(([label, value]) => (
    <Card key={label} shadow="sm"><CardBody>
      <span className="text-sm text-default-500">{label}</span><strong className="text-2xl tabular-nums">{value}</strong>
    </CardBody></Card>
  ))}</div>;
}

type SalesColumn<T> = { label: string; cell: (row: T) => ReactNode };
export function SalesRows<T extends { id: number }>({ view, loading, error, items, total, caption, empty, columns }: {
  view: SalesView; loading: boolean; error?: string; items?: T[]; total: number;
  caption: string; empty: string; columns: SalesColumn<T>[];
}) {
  const pages = Math.ceil(total / pageSize);
  return <section aria-label={caption} aria-busy={loading} className="space-y-3">
    {error && <Alert color="danger" title={error} />}
    {loading && <div className="flex min-h-7 items-center gap-2 text-sm text-default-500" role="status">
      <Spinner size="sm" />{items ? '正在更新…' : '加载中…'}
    </div>}
    {items && <>
      <div className="space-y-3 md:hidden">
        {items.length === 0 && <p className="py-4 text-center text-sm text-default-500">{empty}</p>}
        {items.map(item => <Card key={item.id} shadow="sm"><CardBody className="gap-2">
          <div className="break-all font-medium">{columns[0].cell(item)}</div>
          <dl className="grid grid-cols-2 gap-2 text-sm">
            {columns.slice(1, -1).map(column => <div key={column.label} className="min-w-0">
              <dt className="text-xs text-default-500">{column.label}</dt><dd className="break-words">{column.cell(item)}</dd>
            </div>)}
          </dl>
          <div>{columns[columns.length - 1].cell(item)}</div>
        </CardBody></Card>)}
      </div>
      <div className="hidden md:block">
        <Table aria-label={caption}>
          <TableHeader>{columns.map(column => <TableColumn key={column.label}>{column.label}</TableColumn>)}</TableHeader>
          <TableBody emptyContent={empty}>
            {items.map(item => <TableRow key={item.id}>{columns.map(column => <TableCell key={column.label}>{column.cell(item)}</TableCell>)}</TableRow>)}
          </TableBody>
        </Table>
      </div>
      {(pages > 1 || view.page > 1) && <div className="flex justify-center">
        <Pagination showControls page={Math.min(view.page, Math.max(1, pages))} total={Math.max(1, pages)} isDisabled={loading}
          onChange={page => view.update({ page: page === 1 ? '' : String(page), detail: '' })} />
        {!loading && view.page > pages && <Button size="sm" variant="light" onPress={() => view.update({ page: '', detail: '' })}>返回第 1 页</Button>}
      </div>}
    </>}
  </section>;
}
