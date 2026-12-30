import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Clipboard, Download, RefreshCw } from 'lucide-react';
import { EmptyState, ErrorState, LoadingState } from '../../admin/components';
import {
  Badge,
  Button,
  Card,
  CardContent,
  FieldLabel,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Tabs,
  TabsList,
  TabsTrigger,
} from '../../admin/ui';
import siteApi, { siteData } from '../../services/siteApi';
import type {
  CommissionLedger,
  CommissionSummary,
  DistributorSite,
  PageQuery,
  SiteOrder,
} from '../../types/site';
import { showToast } from '../Toast';

const emptySummary: CommissionSummary = {
  timezone: 'Asia/Shanghai',
  period_start: '',
  period_end: '',
  as_of: '',
  distributor_id: null,
  distributor_name: null,
  site_id: null,
  sales_order_count: 0,
  sales_amount: '0.00',
  sales_scope: null,
  opening_net_commission: '0.00',
  period_commission: '0.00',
  period_refund_commission: '0.00',
  period_refund_amount: '0.00',
  period_net_commission: '0.00',
  closing_net_commission: '0.00',
  lifetime_net_commission: '0.00',
  transferred_total: '0.00',
  available_to_transfer: '0.00',
  reconciliation_text: '',
};

/** 代理端折叠区里的口径说明 */
const distributorDetailLabels: Record<string, string> = {
  opening_net_commission: '期初累计净收益',
  transferred_total: '累计已划转至余额',
  closing_net_commission: '期末累计净收益',
  lifetime_net_commission: '截至现在累计净收益',
};

const statuses: Record<string, string> = {
  pending: '待支付',
  paid: '已支付',
  failed: '失败',
  cancelled: '已取消',
  accrual: '收益入账',
  sub_accrual: '二级收益入账',
  transfer_out: '划转至进货余额',
  withdrawal_paid: '提现已打款',
};

type Section = 'orders' | 'ledger';

interface Props {
  distributor?: boolean;
  fixedSiteId?: number;
  initialSiteId?: number | null;
}

const shanghaiMonth = () => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(new Date());
  const year = parts.find((part) => part.type === 'year')?.value || '1970';
  const month = parts.find((part) => part.type === 'month')?.value || '01';
  return `${year}-${month}`;
};

const shiftMonth = (month: string, delta: number) => {
  const [year, mon] = month.split('-').map(Number);
  const date = new Date(Date.UTC(year, mon - 1 + delta, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
};

const monthLabel = (month: string) => {
  const [year, mon] = month.split('-');
  return `${year}年${Number(mon)}月`;
};

const shortTime = (value?: string | null) => (value ? value.replace('T', ' ').slice(0, 16) : '-');

/** CSV 中文列名；未列出的字段按原字段名导出 */
const orderColumns: Array<[string, string]> = [
  ['order_id', '订单号'],
  ['id', '记录ID'],
  ['site_id', '站点ID'],
  ['seller_distributor_username', '销售代理'],
  ['seller_is_sub_distributor', '是否二级代理'],
  ['source_domain', '成交域名'],
  ['status', '状态'],
  ['paid_amount', '实付金额'],
  ['commission_amount', '总收益'],
  ['sub_commission_amount', '二级收益'],
  ['my_commission', '我的收益'],
  ['commission_mode', '分成方式'],
  ['commission_rate', '分成比例'],
  ['created_at', '下单时间'],
  ['paid_at', '支付时间'],
];

const ledgerColumns: Array<[string, string]> = [
  ['id', '流水ID'],
  ['order_id', '订单记录ID'],
  ['site_id', '站点ID'],
  ['distributor_id', '代理ID'],
  ['kind', '类型'],
  ['amount', '收益变动'],
  ['basis_amount', '计算基数'],
  ['created_at', '时间'],
  ['remark', '备注'],
];

const csvCell = (value: unknown) => {
  let text =
    typeof value === 'object' && value !== null ? JSON.stringify(value) : String(value ?? '');
  if (/^[=+@\-\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
};

const readable = (key: string, value: unknown, names: Record<string, string>) => {
  if (key === 'status' || key === 'kind') return names[String(value)] || value;
  if (key === 'seller_is_sub_distributor') return value ? '是' : '否';
  if (key === 'commission_mode') {
    return value === 'spread'
      ? '自主定价'
      : value === 'margin'
        ? '成本价模式'
        : value === 'rate'
          ? '比例分成'
          : value;
  }
  if (key === 'commission_rate') {
    return value === null || value === undefined || value === ''
      ? value
      : `${Number((Number(value) * 100).toFixed(2))}%`;
  }
  return value;
};

function downloadCsv(
  rows: Array<Record<string, unknown>>,
  filename: string,
  columns: Array<[string, string]> | null,
  names: Record<string, string>,
) {
  const keys = columns
    ? columns.map(([key]) => key).filter((key) => rows.some((row) => key in row))
    : Object.keys(rows[0]);
  const header = columns
    ? keys.map((key) => columns.find(([name]) => name === key)?.[1] || key)
    : keys;
  const body = rows.map((row) =>
    keys.map((key) => csvCell(columns ? readable(key, row[key], names) : row[key])).join(','),
  );
  const url = URL.createObjectURL(
    new Blob(['\uFEFF', [header.map(csvCell).join(','), ...body].join('\r\n')], {
      type: 'text/csv;charset=utf-8',
    }),
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

const orderStatusTone = (value: string): 'success' | 'warning' | 'danger' | 'neutral' => {
  if (value === 'paid') return 'success';
  if (value === 'failed' || value === 'cancelled') return 'danger';
  if (value === 'pending') return 'warning';
  return 'neutral';
};

export default function CommissionWorkspace({
  distributor = true,
  fixedSiteId,
  initialSiteId = null,
}: Props) {
  const [initial] = useState(() => new URLSearchParams(distributor ? window.location.search : ''));
  const start = initial.get('from_date') || '';
  const end = initial.get('to_date') || '';
  const [ownOnly, setOwnOnly] = useState(initial.get('scope') === 'self');
  const [tab, setTab] = useState<Section>(start && end ? 'ledger' : 'orders');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [siteId, setSiteId] = useState(initialSiteId ? String(initialSiteId) : '');
  const [status, setStatus] = useState('');
  const [month, setMonth] = useState(shanghaiMonth);
  const [customRange, setCustomRange] = useState(Boolean(start && end));
  const [fromDate, setFromDate] = useState(start);
  const [toDate, setToDate] = useState(end);
  const [summary, setSummary] = useState<CommissionSummary>(emptySummary);
  const [orders, setOrders] = useState<SiteOrder[]>([]);
  const [ledger, setLedger] = useState<CommissionLedger[]>([]);
  const [sites, setSites] = useState<DistributorSite[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const requestSequence = useRef(0);
  const [loadedScope, setLoadedScope] = useState('');
  const rangeActive = customRange && Boolean(fromDate && toDate);

  // 代理端用站点名称下拉代替手填站点 ID
  useEffect(() => {
    if (!distributor || fixedSiteId) return;
    let active = true;
    void siteApi
      .listDistributorSites({ current_page: 1, page_size: 100 })
      .then((response) => {
        if (active && response.code === 20000 && Array.isArray(response.data)) {
          setSites(response.data);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [distributor, fixedSiteId]);

  const range = useMemo(
    () => (rangeActive ? { from_date: fromDate, to_date: toDate } : { month }),
    [rangeActive, month, fromDate, toDate],
  );

  const query = useCallback(
    (): PageQuery => ({
      ...range,
      ...(distributor && ownOnly ? { scope: 'self' } : {}),
      site_id: fixedSiteId ?? (siteId ? Number(siteId) : undefined),
    }),
    [range, ownOnly, distributor, fixedSiteId, siteId],
  );

  const scope = JSON.stringify(query());

  const load = useCallback(async () => {
    const sequence = ++requestSequence.current;
    setLoading(true);
    setError('');
    setLoadedScope('');
    setSummary(emptySummary);
    try {
      const filter = query();
      const params = { ...filter, current_page: page, page_size: 20, status: status || undefined };
      const [summaryResponse, listResponse] = await Promise.all([
        siteApi.summary(filter, distributor),
        tab === 'orders'
          ? siteApi.orders(params, distributor)
          : siteApi.ledger(params, distributor),
      ]);
      const nextSummary = siteData(summaryResponse);
      if (listResponse.code !== 20000 || !Array.isArray(listResponse.data)) {
        throw new Error(listResponse.msg || '明细加载失败');
      }
      if (requestSequence.current !== sequence) return;
      setSummary(nextSummary);
      setLoadedScope(JSON.stringify(filter));
      if (tab === 'orders') setOrders(listResponse.data as SiteOrder[]);
      else setLedger(listResponse.data as CommissionLedger[]);
      setTotal(listResponse.total || 0);
    } catch (caught) {
      if (requestSequence.current !== sequence) return;
      setError(caught instanceof Error ? caught.message : '账务数据加载失败');
      setSummary(emptySummary);
      setOrders([]);
      setLedger([]);
      setTotal(0);
    } finally {
      if (requestSequence.current === sequence) setLoading(false);
    }
  }, [query, page, status, tab, distributor]);

  useEffect(() => {
    void load();
    return () => {
      requestSequence.current += 1;
    };
  }, [load]);

  const exportData = async (raw: boolean) => {
    setBusy(true);
    try {
      const result: Array<Record<string, unknown>> = [];
      const filter = { ...query(), status: status || undefined };
      let current = 1;
      let count = Infinity;
      while (result.length < count) {
        const params = { ...filter, current_page: current, page_size: 100 };
        const response =
          tab === 'orders'
            ? await siteApi.orders(params, distributor)
            : await siteApi.ledger(params, distributor);
        if (response.code !== 20000 || !Array.isArray(response.data)) {
          throw new Error(response.msg || '导出失败');
        }
        for (const row of response.data) result.push({ ...row });
        count = response.total ?? result.length;
        if (!response.data.length) break;
        current += 1;
      }
      if (!result.length) {
        showToast('当前筛选没有数据', 'warning');
        return;
      }
      const period = rangeActive ? `${fromDate}_${toDate}` : month;
      const label = tab === 'orders' ? '订单明细' : '收益流水';
      downloadCsv(
        result,
        raw ? `${tab}-${period}.csv` : `${label}-${period}.csv`,
        raw ? null : tab === 'orders' ? orderColumns : ledgerColumns,
        statuses,
      );
    } catch (caught) {
      showToast(caught instanceof Error ? caught.message : '导出失败', 'error');
    } finally {
      setBusy(false);
    }
  };

  const copySummary = async () => {
    if (loading || error || loadedScope !== scope || !summary.reconciliation_text) return;
    try {
      await navigator.clipboard.writeText(summary.reconciliation_text);
      showToast('对账摘要已复制', 'success');
    } catch {
      showToast('无法访问剪贴板，请在安全浏览器环境重试', 'error');
    }
  };

  const statusOptions = tab === 'orders' ? ['pending', 'paid', 'failed'] : ['accrual'];
  const ready = !loading && !error && loadedScope === scope;
  const provisional = summary.period_end && Date.parse(summary.period_end) > Date.parse(summary.as_of);
  const totalPages = Math.max(1, Math.ceil(total / 20));
  const resetPage = () => setPage(1);

  return (
    <div className="space-y-5">
      {/* Period Picker */}
      <div className="flex flex-wrap items-end gap-3">
        {!customRange ? (
          <div className="inline-flex items-center gap-1 rounded-xl border border-[var(--a-border)] bg-[var(--a-surface)] p-1">
            <Button
              size="iconSm"
              variant="ghost"
              aria-label="上个月"
              onClick={() => {
                setMonth((value) => shiftMonth(value, -1));
                resetPage();
              }}
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <span className="min-w-28 text-center text-sm font-medium tabular-nums text-[var(--a-fg)]">
              {monthLabel(month)}
            </span>
            <Button
              size="iconSm"
              variant="ghost"
              aria-label="下个月"
              disabled={month >= shanghaiMonth()}
              onClick={() => {
                setMonth((value) => shiftMonth(value, 1));
                resetPage();
              }}
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        ) : (
          <>
            <div className="w-40">
              <FieldLabel htmlFor="commission-from-date">开始日期</FieldLabel>
              <Input
                id="commission-from-date"
                type="date"
                aria-label="开始日期"
                value={fromDate}
                onChange={(event) => {
                  setFromDate(event.target.value);
                  resetPage();
                }}
              />
            </div>
            <div className="w-40">
              <FieldLabel htmlFor="commission-to-date">结束日期</FieldLabel>
              <Input
                id="commission-to-date"
                type="date"
                aria-label="结束日期"
                value={toDate}
                onChange={(event) => {
                  setToDate(event.target.value);
                  resetPage();
                }}
              />
            </div>
          </>
        )}
        <Button
          size="sm"
          variant="ghost"
          onClick={() => {
            setCustomRange((value) => !value);
            setFromDate('');
            setToDate('');
            resetPage();
          }}
        >
          {customRange ? '恢复按月' : '自定义区间'}
        </Button>
        {customRange && !rangeActive && (
          <span className="text-xs text-[var(--a-fg-muted)]">
            起止日期都填写后生效，当前仍显示 {monthLabel(month)}
          </span>
        )}
      </div>

      {/* Summary KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <CardContent className="space-y-1 p-5">
            <p className="text-sm text-[var(--a-fg-muted)]">本期在线实付</p>
            <p className="text-2xl font-semibold tabular-nums text-[var(--a-fg)]">
              ¥{summary.sales_amount}
            </p>
            <p className="text-xs text-[var(--a-fg-subtle)]">
              共 {summary.sales_order_count} 笔在线订单
            </p>
          </CardContent>
        </Card>
        <Card className="border-[var(--a-primary-soft-border)]">
          <CardContent className="space-y-1 p-5">
            <p className="text-sm text-[var(--a-fg-muted)]">本期净收益</p>
            <p className="text-2xl font-semibold tabular-nums text-[var(--a-primary-text)]">
              ¥{summary.period_net_commission}
            </p>
            <p className="text-xs text-[var(--a-fg-subtle)]">
              {summary.sales_order_count} 笔订单 · 销售额 ¥{summary.sales_amount}
              {summary.sales_scope === 'self_and_direct_children' ? '（含直属二级）' : ''}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Reconciliation Details */}
      <details className="rounded-xl border border-[var(--a-border)] bg-[var(--a-surface)] px-4 py-3 text-sm">
        <summary className="cursor-pointer text-[var(--a-fg-muted)]">
          对账口径说明（期初、期末、累计）
        </summary>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {Object.entries(distributorDetailLabels).map(([key, label]) => (
            <div key={key}>
              <p className="text-xs text-[var(--a-fg-muted)]">{label}</p>
              <p className="font-semibold tabular-nums text-[var(--a-fg)]">
                {summary[key as keyof CommissionSummary] == null
                  ? '—'
                  : `¥${summary[key as keyof CommissionSummary] as string}`}
              </p>
            </div>
          ))}
        </div>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-xs text-[var(--a-fg-muted)]">
          <li>本期净收益 = 期末累计净收益 − 期初累计净收益。</li>
          <li>
            收益只统计你本人入账的部分
            {summary.sales_scope === 'self_and_direct_children' ? '；销售额与订单数包含直属二级代理' : ''}
            。
          </li>
          <li>
            统计不代表已打款，线下打款不会清零累计值。
            {provisional ? '本期尚未结束，当前为截至现在的临时数据。' : ''}
          </li>
          {summary.as_of && (
            <li>
              统计区间：{shortTime(summary.period_start)} 至 {shortTime(summary.period_end)}
              （北京时间，不含终点）；统计时间 {shortTime(summary.as_of)}。
            </li>
          )}
        </ul>
      </details>

      {/* Filters & Actions */}
      <Card>
        <CardContent className="space-y-4 p-4">
          <div className="flex flex-wrap items-end gap-3">
            {(ownOnly || summary.sales_scope === 'self_and_direct_children') && (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  setOwnOnly(!ownOnly);
                  resetPage();
                }}
              >
                {ownOnly ? '仅本人 · 切换全部' : '含直属下级 · 仅看本人'}
              </Button>
            )}

            {!fixedSiteId && (
              <div className="w-full sm:w-56">
                <FieldLabel>站点</FieldLabel>
                <Select
                  value={siteId || '__all__'}
                  onValueChange={(value) => {
                    setSiteId(value === '__all__' ? '' : value);
                    resetPage();
                  }}
                >
                  <SelectTrigger aria-label="站点">
                    <SelectValue placeholder="全部站点" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__all__">全部站点</SelectItem>
                    {sites.map((site) => (
                      <SelectItem key={site.id} value={String(site.id)}>
                        {site.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="w-full sm:w-40">
              <FieldLabel>明细状态</FieldLabel>
              <Select
                value={status || '__all__'}
                onValueChange={(value) => {
                  setStatus(value === '__all__' ? '' : value);
                  resetPage();
                }}
              >
                <SelectTrigger aria-label="明细状态">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__all__">全部</SelectItem>
                  {statusOptions.map((value) => (
                    <SelectItem key={value} value={value}>
                      {statuses[value]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" loading={loading} onClick={() => void load()}>
              <RefreshCw className="h-3.5 w-3.5" />
              刷新
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={!ready || !summary.reconciliation_text}
              onClick={() => void copySummary()}
            >
              <Clipboard className="h-3.5 w-3.5" />
              复制对账摘要
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={busy || !ready}
              loading={busy}
              onClick={() => void exportData(false)}
            >
              <Download className="h-3.5 w-3.5" />
              导出表格
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={busy || !ready}
              onClick={() => void exportData(true)}
            >
              导出原始字段
            </Button>
          </div>

          <p className="text-xs text-[var(--a-fg-muted)]">
            汇总不受明细状态筛选影响；选择某个站点时，摘要只代表该站点。
          </p>
        </CardContent>
      </Card>

      {/* Tabs */}
      <Tabs
        value={tab}
        onValueChange={(key) => {
          setTab(key as Section);
          setStatus('');
          resetPage();
        }}
      >
        <TabsList aria-label="账务明细分类">
          <TabsTrigger value="orders">订单明细</TabsTrigger>
          <TabsTrigger value="ledger">收益流水</TabsTrigger>
        </TabsList>
      </Tabs>

      {/* Table / Loading / Error / Empty */}
      {loading ? (
        <LoadingState label="正在加载账务明细…" />
      ) : error ? (
        <ErrorState message={error} onRetry={() => void load()} />
      ) : !(tab === 'orders' ? orders.length : ledger.length) ? (
        <div className="rounded-xl border border-[var(--a-border)] bg-[var(--a-surface)] py-10">
          <EmptyState title="当前筛选暂无记录" />
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-[var(--a-border)] bg-[var(--a-surface)]">
          <table className="w-full min-w-[960px] text-left text-sm">
            {tab === 'orders' ? (
              <>
                <thead className="bg-[var(--a-surface-subtle)] text-[var(--a-fg-muted)]">
                  <tr>
                    <th className="p-3 font-medium">订单</th>
                    <th className="p-3 font-medium">销售代理</th>
                    <th className="p-3 font-medium">成交域名</th>
                    <th className="p-3 font-medium">实付</th>
                    <th className="p-3 font-medium">我的收益</th>
                    <th className="p-3 font-medium">二级收益</th>
                    <th className="p-3 font-medium">状态</th>
                    <th className="p-3 font-medium">支付时间</th>
                  </tr>
                </thead>
                <tbody>
                  {orders.map((order) => (
                    <tr
                      key={order.id}
                      className="border-t border-[var(--a-border)] align-top hover:bg-[var(--a-surface-hover)]"
                    >
                      <td className="p-3">
                        <p className="font-mono text-xs font-medium text-[var(--a-fg)]">
                          {order.order_id}
                        </p>
                        <p className="mt-0.5 text-xs text-[var(--a-fg-muted)]">
                          {sites.find((site) => site.id === order.site_id)?.name ||
                            `${order.seller_is_sub_distributor ? '二级站点' : '站点'} #${order.site_id ?? '-'}`}
                        </p>
                      </td>
                      <td className="p-3">
                        <p className="font-medium text-[var(--a-fg)]">
                          {order.seller_distributor_username ||
                            (order.seller_distributor_id
                              ? `代理 #${order.seller_distributor_id}`
                              : '未关联代理')}
                        </p>
                        {order.seller_distributor_id && (
                          <p className="text-xs text-[var(--a-fg-muted)]">
                            {order.seller_is_sub_distributor ? '二级代理' : '一级代理'}
                          </p>
                        )}
                      </td>
                      <td className="p-3">
                        <code className="break-all font-mono text-xs text-[var(--a-fg-muted)]">
                          {order.source_domain || '历史记录 / 未知来源'}
                        </code>
                      </td>
                      <td className="p-3 tabular-nums text-[var(--a-fg)]">¥{order.paid_amount}</td>
                      <td className="p-3 font-medium tabular-nums text-[var(--a-primary-text)]">
                        ¥{order.my_commission ?? order.commission_amount}
                        {order.status !== 'paid' && (
                          <p className="text-xs font-normal text-[var(--a-fg-subtle)]">支付后入账</p>
                        )}
                      </td>
                      <td className="p-3 tabular-nums text-[var(--a-fg-muted)]">
                        {Number(order.sub_commission_amount || 0) > 0
                          ? `¥${order.sub_commission_amount}`
                          : '—'}
                      </td>
                      <td className="p-3">
                        <Badge tone={orderStatusTone(order.status)}>
                          {statuses[order.status] || order.status}
                        </Badge>
                      </td>
                      <td className="p-3 tabular-nums text-[var(--a-fg-muted)]">
                        {shortTime(order.paid_at)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </>
            ) : (
              <>
                <thead className="bg-[var(--a-surface-subtle)] text-[var(--a-fg-muted)]">
                  <tr>
                    <th className="p-3 font-medium">流水 / 订单</th>
                    <th className="p-3 font-medium">类型</th>
                    <th className="p-3 font-medium">收益变动</th>
                    <th className="p-3 font-medium">时间 / 备注</th>
                  </tr>
                </thead>
                <tbody>
                  {ledger.map((entry) => (
                    <tr
                      key={entry.id}
                      className="border-t border-[var(--a-border)] hover:bg-[var(--a-surface-hover)]"
                    >
                      <td className="p-3 font-mono text-xs text-[var(--a-fg)]">
                        #{entry.id}
                        {entry.order_id ? ` / 订单记录 #${entry.order_id}` : ''}
                      </td>
                      <td className="p-3">
                        <Badge tone={Number(entry.amount) < 0 ? 'warning' : 'neutral'}>
                          {statuses[entry.kind] || '历史调整'}
                        </Badge>
                      </td>
                      <td
                        className={`p-3 font-medium tabular-nums ${
                          Number(entry.amount) < 0
                            ? 'text-[var(--a-warning)]'
                            : 'text-[var(--a-fg)]'
                        }`}
                      >
                        ¥{entry.amount}
                      </td>
                      <td className="p-3">
                        <span className="tabular-nums text-[var(--a-fg)]">
                          {shortTime(entry.created_at)}
                        </span>
                        {entry.remark && (
                          <p className="mt-0.5 text-xs text-[var(--a-fg-muted)]">{entry.remark}</p>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </>
            )}
          </table>
        </div>
      )}

      {/* Pagination */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--a-fg-muted)]">
        <span className="tabular-nums">
          共 {total} 条 · 第 {page} / {totalPages} 页
        </span>
        <div className="flex items-center gap-1.5">
          <Button
            size="xs"
            variant="outline"
            disabled={loading || page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            上一页
          </Button>
          <Button
            size="xs"
            variant="outline"
            disabled={loading || page >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
          >
            下一页
            <ChevronRight className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>
    </div>
  );
}
