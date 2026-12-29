import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import { ChevronLeft, ChevronRight, Clipboard, Download, RefreshCw } from 'lucide-react';
import siteApi, { siteData } from '../../../services/siteApi';
import type { CommissionLedger, CommissionSummary, PageQuery, SiteOrder } from '../../../types/site';
import { DataTable, FormField, MetricStrip, type AdminColumnMeta } from '../../components';
import {
  adminToast,
  Alert,
  Badge,
  Button,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Tabs,
  TabsList,
  TabsTrigger,
} from '../../ui';
import { AdminDistributorSelect, useDebouncedValue } from '../sites/adminSiteHelpers';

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

const adminSummaryLabels: Array<[keyof CommissionSummary, string]> = [
  ['sales_amount', '本期现金销售额'],
  ['transferred_total', '累计已划转至余额'],
  ['available_to_transfer', '可划转净佣金'],
  ['opening_net_commission', '期初累计净佣金'],
  ['period_commission', '本期新增佣金'],
  ['period_net_commission', '本期净佣金'],
  ['closing_net_commission', '期末累计净佣金'],
  ['lifetime_net_commission', '截至统计时间累计净佣金'],
];

const adminStatuses: Record<string, string> = {
  pending: '待处理',
  paid: '已支付',
  failed: '失败',
  cancelled: '已取消',
  accrual: '计提',
  sub_accrual: '二级佣金计提',
  transfer_out: '划转至进货余额',
  withdrawal_paid: '提现已打款',
};

type Section = 'orders' | 'ledger';

export interface AdminCommissionWorkspaceProps {
  fixedSiteId?: number;
  initialSiteId?: number | null;
  embedded?: boolean;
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

const shortTime = (value?: string | null) => (value ? value.replace('T', ' ').slice(0, 16) : '—');

const orderCsvColumns: Array<[string, string]> = [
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

const ledgerCsvColumns: Array<[string, string]> = [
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
  let text = typeof value === 'object' && value !== null ? JSON.stringify(value) : String(value ?? '');
  if (/^[=+@\-\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
};

const readableCsvValue = (key: string, value: unknown) => {
  if (key === 'status' || key === 'kind') return adminStatuses[String(value)] || value;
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
) {
  const keys = columns
    ? columns.map(([key]) => key).filter((key) => rows.some((row) => key in row))
    : Object.keys(rows[0]);
  const header = columns ? keys.map((key) => columns.find(([name]) => name === key)?.[1] || key) : keys;
  const body = rows.map((row) =>
    keys.map((key) => csvCell(columns ? readableCsvValue(key, row[key]) : row[key])).join(','),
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

const orderStatusTone = (status: string): 'success' | 'warning' | 'danger' | 'neutral' => {
  if (status === 'paid') return 'success';
  if (status === 'failed' || status === 'cancelled') return 'danger';
  if (status === 'pending') return 'warning';
  return 'neutral';
};

export const AdminCommissionWorkspace: React.FC<AdminCommissionWorkspaceProps> = ({
  fixedSiteId,
  initialSiteId = null,
  embedded = false,
}) => {
  const [tab, setTab] = useState<Section>('orders');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [total, setTotal] = useState(0);
  const [owner, setOwner] = useState<number | null>(null);
  const [siteId, setSiteId] = useState(initialSiteId ? String(initialSiteId) : '');
  const [siteIdInput, setSiteIdInput] = useState(siteId);
  const debouncedSiteId = useDebouncedValue(siteIdInput);
  const [status, setStatus] = useState('');
  const [month, setMonth] = useState(shanghaiMonth);
  const [customRange, setCustomRange] = useState(false);
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [summary, setSummary] = useState<CommissionSummary>(emptySummary);
  const [orders, setOrders] = useState<SiteOrder[]>([]);
  const [ledger, setLedger] = useState<CommissionLedger[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [loadedScope, setLoadedScope] = useState('');
  const requestSequence = useRef(0);

  const rangeActive = customRange && Boolean(fromDate && toDate);

  useEffect(() => {
    if (fixedSiteId || debouncedSiteId !== siteIdInput || debouncedSiteId === siteId) return;
    setSiteId(debouncedSiteId);
    setPage(1);
  }, [fixedSiteId, debouncedSiteId, siteIdInput, siteId]);

  const range = useMemo(
    () => (rangeActive ? { from_date: fromDate, to_date: toDate } : { month }),
    [rangeActive, month, fromDate, toDate],
  );

  const buildFilter = useCallback(
    (): PageQuery => ({
      ...range,
      distributor_id: owner || undefined,
      site_id: fixedSiteId ?? (siteId ? Number(siteId) : undefined),
    }),
    [range, owner, fixedSiteId, siteId],
  );

  const scope = JSON.stringify(buildFilter());

  const load = useCallback(async () => {
    const sequence = ++requestSequence.current;
    setLoading(true);
    setError('');
    setLoadedScope('');
    setSummary(emptySummary);
    try {
      const filter = buildFilter();
      const params = {
        ...filter,
        current_page: page,
        page_size: pageSize,
        status: status || undefined,
      };
      const [summaryResponse, listResponse] = await Promise.all([
        siteApi.summary(filter, false),
        tab === 'orders' ? siteApi.orders(params, false) : siteApi.ledger(params, false),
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
  }, [buildFilter, page, pageSize, status, tab]);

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
      const filter = { ...buildFilter(), status: status || undefined };
      let current = 1;
      let count = Infinity;
      while (result.length < count) {
        const params = { ...filter, current_page: current, page_size: 100 };
        const response =
          tab === 'orders'
            ? await siteApi.orders(params, false)
            : await siteApi.ledger(params, false);
        if (response.code !== 20000 || !Array.isArray(response.data)) {
          throw new Error(response.msg || '导出失败');
        }
        for (const row of response.data) result.push({ ...row });
        count = response.total ?? result.length;
        if (!response.data.length) break;
        current += 1;
      }
      if (!result.length) {
        adminToast.warning('当前筛选没有数据');
        return;
      }
      const period = rangeActive ? `${fromDate}_${toDate}` : month;
      const label = tab === 'orders' ? '订单明细' : '佣金流水';
      downloadCsv(
        result,
        raw ? `${tab}-${period}.csv` : `${label}-${period}.csv`,
        raw ? null : tab === 'orders' ? orderCsvColumns : ledgerCsvColumns,
      );
    } catch (caught) {
      adminToast.error(caught instanceof Error ? caught.message : '导出失败');
    } finally {
      setBusy(false);
    }
  };

  const copySummary = async () => {
    if (loading || error || loadedScope !== scope || !summary.reconciliation_text) return;
    try {
      await navigator.clipboard.writeText(summary.reconciliation_text);
      adminToast.success('对账摘要已复制');
    } catch {
      adminToast.error('无法访问剪贴板，请在安全浏览器环境重试');
    }
  };

  const statusOptions = tab === 'orders' ? ['pending', 'paid', 'failed'] : ['accrual'];
  const ready = !loading && !error && loadedScope === scope;
  const resetPage = () => setPage(1);

  const metricItems = useMemo(
    () => [
      ...adminSummaryLabels.map(([key, label]) => ({
        label,
        value:
          summary[key] == null ? '—' : `¥${String(summary[key])}`,
        tone:
          key === 'available_to_transfer' && Number(summary[key] || 0) > 0
            ? ('primary' as const)
            : ('default' as const),
      })),
      {
        label: '销售订单数',
        value: summary.sales_order_count,
      },
    ],
    [summary],
  );

  const orderColumns = useMemo<ColumnDef<SiteOrder, unknown>[]>(
    () => [
      {
        id: 'order',
        header: '订单',
        size: 220,
        enableHiding: false,
        cell: ({ row }) => {
          const order = row.original;
          return (
            <div>
              <p className="font-mono text-xs font-medium text-[var(--a-fg)] break-all">
                {order.order_id}
              </p>
              <p className="mt-0.5 text-xs text-[var(--a-fg-muted)]">
                {order.seller_is_sub_distributor ? '二级站点' : '站点'} #{order.site_id ?? '—'}
              </p>
            </div>
          );
        },
      },
      {
        id: 'seller',
        header: '销售代理',
        size: 160,
        meta: { label: '销售代理' } as AdminColumnMeta,
        cell: ({ row }) => {
          const order = row.original;
          return (
            <div>
              <p className="text-[13px] font-medium text-[var(--a-fg)]">
                {order.seller_distributor_username ||
                  (order.seller_distributor_id ? `代理 #${order.seller_distributor_id}` : '未关联代理')}
              </p>
              {order.seller_distributor_id && (
                <p className="mt-0.5 text-xs text-[var(--a-fg-muted)]">
                  {order.seller_is_sub_distributor ? '二级代理' : '一级代理'}
                </p>
              )}
            </div>
          );
        },
      },
      {
        id: 'domain',
        header: '成交域名',
        size: 190,
        meta: { label: '成交域名' } as AdminColumnMeta,
        cell: ({ row }) => (
          <code className="break-all font-mono text-xs text-[var(--a-fg-muted)]">
            {row.original.source_domain || '历史记录 / 未知来源'}
          </code>
        ),
      },
      {
        id: 'paid_amount',
        header: '实付',
        size: 110,
        meta: { align: 'right', label: '实付' } as AdminColumnMeta,
        cell: ({ row }) => (
          <span className="font-medium tabular-nums text-[var(--a-fg)]">
            ¥{row.original.paid_amount}
          </span>
        ),
      },
      {
        id: 'commission',
        header: '佣金',
        size: 270,
        meta: { label: '佣金' } as AdminColumnMeta,
        cell: ({ row }) => {
          const order = row.original;
          return (
            <div className="space-y-0.5 tabular-nums">
              <p className="font-semibold text-[var(--a-fg)]">¥{order.commission_amount}</p>
              {order.commission_mode === 'spread' && order.quote && (
                <div className="space-y-0.5 text-[11.5px] leading-4 text-[var(--a-fg-muted)]">
                  <p>
                    基础结算价 ¥{order.quote.floor} · 溢价 ¥{order.quote.premium_amount}
                  </p>
                  <p>
                    溢价服务费 ¥{order.quote.premium_fee} · 平台 ¥{order.quote.platform}
                  </p>
                  <p>佣金 ¥{order.quote.commission}</p>
                </div>
              )}
              {order.commission_mode && (
                <p className="text-[11.5px] text-[var(--a-fg-muted)]">
                  {order.commission_mode === 'margin'
                    ? '差价归代理（等效比例仅供参考）'
                    : order.commission_mode === 'spread'
                      ? `新版分摊 ${(Number(order.commission_rate || 0) * 100)
                          .toFixed(2)
                          .replace(/\.?0+$/, '')}%`
                      : `分成比例 ${(Number(order.commission_rate || 0) * 100)
                          .toFixed(2)
                          .replace(/\.?0+$/, '')}%`}
                </p>
              )}
              {Number(order.sub_commission_amount || 0) > 0 && (
                <p className="text-[11.5px] text-[var(--a-fg-muted)]">
                  其中二级 ¥{order.sub_commission_amount}
                </p>
              )}
            </div>
          );
        },
      },
      {
        id: 'status',
        header: '状态',
        size: 100,
        meta: { label: '状态' } as AdminColumnMeta,
        cell: ({ row }) => (
          <Badge tone={orderStatusTone(row.original.status)}>
            {adminStatuses[row.original.status] || row.original.status}
          </Badge>
        ),
      },
      {
        id: 'paid_at',
        header: '支付时间',
        size: 150,
        meta: { label: '支付时间' } as AdminColumnMeta,
        cell: ({ row }) => (
          <span className="whitespace-nowrap text-xs tabular-nums text-[var(--a-fg-muted)]">
            {shortTime(row.original.paid_at)}
          </span>
        ),
      },
    ],
    [],
  );

  const ledgerColumns = useMemo<ColumnDef<CommissionLedger, unknown>[]>(
    () => [
      {
        id: 'id',
        header: '流水 / 订单',
        size: 200,
        enableHiding: false,
        cell: ({ row }) => (
          <span className="font-mono text-xs text-[var(--a-fg)]">
            #{row.original.id}
            {row.original.order_id ? ` / 订单记录 #${row.original.order_id}` : ''}
          </span>
        ),
      },
      {
        id: 'kind',
        header: '类型',
        size: 150,
        meta: { label: '类型' } as AdminColumnMeta,
        cell: ({ row }) => (
          <Badge tone={Number(row.original.amount) < 0 ? 'warning' : 'neutral'}>
            {adminStatuses[row.original.kind] || '历史调整'}
          </Badge>
        ),
      },
      {
        id: 'amount',
        header: '佣金变动',
        size: 130,
        meta: { align: 'right', label: '佣金变动' } as AdminColumnMeta,
        cell: ({ row }) => (
          <span
            className={`font-semibold tabular-nums ${
              Number(row.original.amount) < 0
                ? 'text-[var(--a-warning)]'
                : 'text-[var(--a-fg)]'
            }`}
          >
            ¥{row.original.amount}
          </span>
        ),
      },
      {
        id: 'time',
        header: '时间 / 备注',
        size: 320,
        meta: { label: '时间 / 备注' } as AdminColumnMeta,
        cell: ({ row }) => (
          <div>
            <p className="text-xs tabular-nums text-[var(--a-fg)]">
              {shortTime(row.original.created_at)}
            </p>
            {row.original.remark && (
              <p className="mt-0.5 text-xs text-[var(--a-fg-muted)]">{row.original.remark}</p>
            )}
          </div>
        ),
      },
    ],
    [],
  );

  return (
    <div className={embedded ? 'space-y-4' : 'flex min-h-0 flex-1 flex-col'}>
      <div className={embedded ? 'space-y-4' : 'space-y-4 px-4 pb-4 md:px-6'}>
        {/* Period Picker */}
        <div className="flex flex-wrap items-end gap-3">
          {!customRange ? (
            <div className="inline-flex items-center gap-1 rounded-lg border border-[var(--a-border)] bg-[var(--a-surface)] p-1">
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
              <FormField label="开始日期" className="w-40">
                <Input
                  type="date"
                  aria-label="开始日期"
                  value={fromDate}
                  onChange={(e) => {
                    setFromDate(e.target.value);
                    resetPage();
                  }}
                />
              </FormField>
              <FormField label="结束日期" className="w-40">
                <Input
                  type="date"
                  aria-label="结束日期"
                  value={toDate}
                  onChange={(e) => {
                    setToDate(e.target.value);
                    resetPage();
                  }}
                />
              </FormField>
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

        <Alert tone="info" title="累计佣金不因打款或转入进货余额而清零">
          {summary.as_of
            ? `北京时间区间：${summary.period_start} 至 ${summary.period_end}（不含终点）；统计时间：${summary.as_of}`
            : undefined}
        </Alert>

        <MetricStrip items={metricItems} columns={4} />

        {/* Filters & Actions */}
        <div className="space-y-3 rounded-xl border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-3.5">
          <div className="flex flex-wrap items-end gap-3">
            <div className="w-64">
              <AdminDistributorSelect
                value={owner}
                label="代理"
                emptyLabel="全部代理"
                description=""
                onChange={(value) => {
                  setOwner(value);
                  resetPage();
                }}
              />
            </div>

            {!fixedSiteId && (
              <FormField label="站点 ID" className="w-36">
                <Input
                  type="number"
                  placeholder="站点 ID"
                  value={siteIdInput}
                  onChange={(e) => setSiteIdInput(e.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                      setSiteId(siteIdInput);
                      resetPage();
                    }
                  }}
                />
              </FormField>
            )}

            <FormField label="明细状态" className="w-40">
              <Select
                value={status || 'all'}
                onValueChange={(value) => {
                  setStatus(value === 'all' ? '' : value);
                  resetPage();
                }}
              >
                <SelectTrigger aria-label="明细状态">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">全部</SelectItem>
                  {statusOptions.map((value) => (
                    <SelectItem key={value} value={value}>
                      {adminStatuses[value]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>

            <div className="flex flex-wrap items-center gap-2 ml-auto">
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
          </div>

          <p className="text-xs text-[var(--a-fg-muted)]">
            汇总不受明细状态筛选影响；选择某个站点时，摘要只代表该站点。
          </p>
        </div>

        <Tabs
          value={tab}
          onValueChange={(value) => {
            setTab(value as Section);
            setStatus('');
            resetPage();
          }}
        >
          <TabsList aria-label="账务明细分类">
            <TabsTrigger value="orders">订单明细</TabsTrigger>
            <TabsTrigger value="ledger">佣金流水</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      {/* Unified DataTable for Orders or Ledger */}
      <div
        className={
          embedded
            ? 'overflow-hidden rounded-xl border border-[var(--a-border)]'
            : 'flex min-h-0 flex-1 flex-col'
        }
      >
        {tab === 'orders' ? (
          <DataTable
            columns={orderColumns}
            data={orders}
            loading={loading}
            error={error}
            onRetry={() => void load()}
            emptyTitle="当前筛选暂无订单明细"
            heightMode={embedded ? 'auto' : 'viewport'}
            maxHeight={embedded ? '520px' : undefined}
            enableColumnVisibility
            columnVisibilityStorageKey="star_admin_commission_orders_columns_v1"
            getRowId={(row) => String(row.id)}
            page={page}
            pageSize={pageSize}
            total={total}
            onPageChange={setPage}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setPage(1);
            }}
          />
        ) : (
          <DataTable
            columns={ledgerColumns}
            data={ledger}
            loading={loading}
            error={error}
            onRetry={() => void load()}
            emptyTitle="当前筛选暂无佣金流水"
            heightMode={embedded ? 'auto' : 'viewport'}
            maxHeight={embedded ? '520px' : undefined}
            enableColumnVisibility
            columnVisibilityStorageKey="star_admin_commission_ledger_columns_v1"
            getRowId={(row) => String(row.id)}
            page={page}
            pageSize={pageSize}
            total={total}
            onPageChange={setPage}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setPage(1);
            }}
          />
        )}
      </div>
    </div>
  );
};
