import React, { useMemo, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { ColumnDef, SortingState } from '@tanstack/react-table';
import {
  Activity,
  AlertTriangle,
  Check,
  ChevronRight,
  Clock3,
  Gauge,
  RefreshCw,
  Search,
  ShieldCheck,
} from 'lucide-react';
import adminApiService from '../../../services/adminApi';
import type {
  PerformanceEndpoint,
  PerformanceSummaryData,
  PerformanceTrendItem,
} from '../../../types/performance';
import {
  CardsSkeleton,
  ChartSkeleton,
  DataTable,
  EmptyState,
  ErrorState,
  SegmentedControl,
  type AdminColumnMeta,
} from '../../components';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '../../ui';
import {
  dateTime,
  fmt,
  formatExtra,
  formatUptime,
  KpiCard,
  loginLabel,
  MethodBadge,
  ms,
  OverviewAreaChart,
  pct,
  rangeSeconds,
} from './overviewPrimitives';

interface TimeWindowProps {
  periodKey: string;
  start: string;
  end: string;
}

export const SummaryPanel: React.FC<
  TimeWindowProps & {
    canDiagnosis: boolean;
    onOpenTab: (tab: string) => void;
  }
> = ({ periodKey, start, end, canDiagnosis, onOpenTab }) => {
  const [chart, setChart] = useState<'requests' | 'p95_ms' | 'failure'>('requests');

  const {
    data: summary,
    isLoading: summaryLoading,
    error: summaryError,
    refetch: refetchSummary,
  } = useQuery<PerformanceSummaryData>({
    queryKey: ['admin', 'performance', 'summary', periodKey],
    placeholderData: keepPreviousData,
    queryFn: () => adminApiService.getPerformanceSummary({ start, end }),
  });

  const {
    data: trend,
    isLoading: trendLoading,
    isFetching: trendFetching,
  } = useQuery<{ group: string; series: PerformanceTrendItem[] }>({
    queryKey: ['admin', 'performance', 'trend', periodKey],
    placeholderData: keepPreviousData,
    queryFn: () => adminApiService.getPerformanceTrends({ group: 'api', start, end }),
  });

  const { data: endpoints } = useQuery({
    queryKey: ['admin', 'performance', 'top-endpoints', periodKey],
    placeholderData: keepPreviousData,
    queryFn: () =>
      adminApiService.getPerformanceEndpoints({
        start,
        end,
        sort: 'failure_rate',
        page_size: 8,
        page: 1,
      }),
  });

  const topEndpointColumns = useMemo<ColumnDef<PerformanceEndpoint, unknown>[]>(
    () => [
      {
        accessorKey: 'route',
        header: '接口',
        cell: ({ row }) => (
          <div className="flex min-w-0 items-center gap-2.5">
            <MethodBadge method={row.original.method} />
            <code className="truncate font-mono text-[12.5px] font-medium text-[var(--a-fg)]">
              {row.original.route}
            </code>
          </div>
        ),
      },
      {
        accessorKey: 'requests',
        header: '请求',
        meta: { align: 'right', headerClassName: 'w-[96px]', cellClassName: 'w-[96px]' } as AdminColumnMeta,
        cell: ({ row }) => (
          <span className="font-medium text-[var(--a-fg)]">{fmt(row.original.requests)}</span>
        ),
      },
      {
        accessorKey: 'failure_rate',
        header: '技术失败率',
        meta: { align: 'right', headerClassName: 'w-[104px]', cellClassName: 'w-[104px]' } as AdminColumnMeta,
        cell: ({ row }) => (
          <span
            className={
              (row.original.failure_rate || 0) > 0.01
                ? 'font-semibold text-[var(--a-danger)]'
                : 'text-[var(--a-success)]'
            }
          >
            {pct(row.original.failure_rate)}
          </span>
        ),
      },
      {
        accessorKey: 'rejection_rate',
        header: '业务拒绝',
        meta: { align: 'right', headerClassName: 'w-[96px]', cellClassName: 'w-[96px]' } as AdminColumnMeta,
        cell: ({ row }) => (
          <span
            className={
              (row.original.rejection_rate || 0) > 0.05
                ? 'font-semibold text-[var(--a-warning)]'
                : 'text-[var(--a-fg-muted)]'
            }
          >
            {pct(row.original.rejection_rate)}
          </span>
        ),
      },
      {
        accessorKey: 'p95_ms',
        header: 'P95',
        meta: { align: 'right', headerClassName: 'w-[92px]', cellClassName: 'w-[92px]' } as AdminColumnMeta,
        cell: ({ row }) => {
          const val = row.original.p95_ms ?? 0;
          return (
            <span
              className={
                val >= 2000
                  ? 'font-semibold text-[var(--a-danger)]'
                  : val >= 1000
                    ? 'font-semibold text-[var(--a-warning)]'
                    : 'text-[var(--a-fg)]'
              }
            >
              {ms(row.original.p95_ms)}
            </span>
          );
        },
      },
    ],
    [],
  );

  if (summaryError) {
    return (
      <ErrorState
        message={summaryError instanceof Error ? summaryError.message : '加载性能总览失败'}
        onRetry={() => void refetchSummary()}
      />
    );
  }
  if (summaryLoading && !summary) return <CardsSkeleton rows={5} />;
  if (!summary) return null;

  const api = summary.metrics.api;
  const login = summary.metrics.login;
  const limits = summary.metrics.limits;
  const conv = summary.metrics.conversation;
  const series = trend?.series || [];
  const alerts = summary.alerts || [];
  const loginSuccessRate = login.requests ? login.success / login.requests : null;

  const chartSeriesMeta = {
    requests: { name: '请求量', color: 'var(--a-primary)', format: (v: number) => fmt(v, 0) },
    p95_ms: { name: 'P95 延迟', color: 'var(--a-primary)', format: (v: number) => ms(v) },
    failure: { name: '技术失败', color: 'var(--a-warning)', format: (v: number) => fmt(v, 0) },
  }[chart];

  return (
    <div className="space-y-5">
      {alerts.length > 0 && (
        <Alert tone="warning" title="存在触发中的性能告警">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
              {alerts.slice(0, 3).map((al) => (
                <span key={al.key}>
                  <strong className="text-[var(--a-fg)]">{al.title}</strong>：{al.detail}
                </span>
              ))}
            </div>
            <Button variant="outline" size="xs" onClick={() => onOpenTab('alerts')}>
              查看全部 →
            </Button>
          </div>
        </Alert>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <KpiCard
          label="请求 / 秒"
          value={fmt(api.requests / rangeSeconds(summary.period), 2)}
          detail={`窗口请求 ${fmt(api.requests)} · 在途 ${fmt(Number(summary.runtime?.inflight || 0))}`}
          icon={<Activity className="h-4 w-4" />}
        />
        <KpiCard
          label="技术成功率"
          value={pct(api.success_rate)}
          tone={(api.failure_rate || 0) > (alerts.length ? 0.02 : 0.01) ? 'warning' : 'good'}
          detail={`技术失败 ${fmt(api.failure)} · 业务拒绝 ${fmt(api.rejected)} · 未分类 ${fmt(api.unknown)}`}
          icon={<ShieldCheck className="h-4 w-4" />}
        />
        <KpiCard
          label="用户登录成功率"
          value={pct(loginSuccessRate)}
          tone={(loginSuccessRate ?? 1) < 0.9 ? 'warning' : 'good'}
          detail={`窗口登录 ${fmt(login.requests)} 次 · 拒绝 ${fmt(login.rejected)}`}
          icon={<Check className="h-4 w-4" />}
        />
        <KpiCard
          label="限速前置 P95"
          value={ms(limits.front?.p95_ms)}
          tone={(limits.front?.p95_ms || 0) > 100 ? 'warning' : 'neutral'}
          detail={`均值 ${ms(limits.front?.avg_ms)} · 后置 P95 ${ms(limits.back?.p95_ms)}`}
          icon={<Gauge className="h-4 w-4" />}
        />
        <KpiCard
          label="平均对话区间耗时"
          value={ms(conv.avg_ms)}
          detail={`P95 ${ms(conv.p95_ms)} · 可信配对覆盖率 ${pct(conv.coverage, 1)}`}
          tone={conv.coverage == null ? 'warning' : 'accent'}
          icon={<Clock3 className="h-4 w-4" />}
        />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader>
            <div>
              <CardTitle>请求性能趋势</CardTitle>
              <CardDescription>5 分钟聚合 · 图表展示全站 API 请求</CardDescription>
            </div>
            <SegmentedControl
              ariaLabel="趋势指标切换"
              value={chart}
              onChange={(k) => setChart(k as typeof chart)}
              items={[
                { key: 'requests', label: '请求量' },
                { key: 'p95_ms', label: 'P95 延迟' },
                { key: 'failure', label: '技术失败' },
              ]}
            />
          </CardHeader>
          <CardContent className="space-y-2.5">
            <OverviewAreaChart
              points={series.map((p) => ({
                label: dateTime(p.time).slice(6, 11) || dateTime(p.time),
                tooltipLabel: dateTime(p.time),
                value: p[chart],
              }))}
              loading={trendLoading || trendFetching}
              seriesName={chartSeriesMeta.name}
              color={chartSeriesMeta.color}
              valueFormatter={chartSeriesMeta.format}
              axisValueFormatter={chartSeriesMeta.format}
              emptyText="窗口内暂无聚合数据，可能刚刚启用采集或首页尚未到刷新周期"
            />
            <p className="text-xs text-[var(--a-fg-subtle)]">
              生成于 {dateTime(summary.generated_at)}。粒度与耗时均来自受控聚合桶，不保存原始请求。
            </p>
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader>
            <div>
              <CardTitle>系统运行概况</CardTitle>
              <CardDescription>应用当前进程与采集质量</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid grid-cols-2 gap-2.5">
              {[
                { label: '运行版本', value: String(summary.runtime?.version || 'unknown') },
                {
                  label: '进程已运行',
                  value:
                    summary.runtime?.uptime_seconds != null
                      ? formatUptime(Number(summary.runtime.uptime_seconds))
                      : '—',
                },
                { label: '采集丢弃', value: fmt(Number(summary.runtime?.dropped || 0)) },
                { label: '落库失败次数', value: fmt(Number(summary.runtime?.flush_failures || 0)) },
                { label: '最近落库', value: dateTime(summary.runtime?.last_flush as string) },
                { label: '未落库批次', value: fmt(Number(summary.runtime?.pending_batches || 0)) },
              ].map((item) => (
                <div
                  key={item.label}
                  className="rounded-lg border border-[var(--a-border)] bg-[var(--a-surface-subtle)] px-3 py-2.5"
                >
                  <div className="text-[11px] text-[var(--a-fg-muted)]">{item.label}</div>
                  <div className="mt-1 truncate text-[13.5px] font-semibold tabular-nums text-[var(--a-fg)]">
                    {item.value}
                  </div>
                </div>
              ))}
            </div>
            <p className="text-xs text-[var(--a-fg-subtle)]">
              只展示应用可见容器资源、MySQL 连接池和 Redis 调用；不接入宿主机采集。
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <Card className="overflow-hidden lg:col-span-7">
          <CardHeader>
            <div>
              <CardTitle>最需要关注的接口</CardTitle>
              <CardDescription>按技术失败率排序，样本不足时请结合请求量判断</CardDescription>
            </div>
            <Button variant="ghost" size="xs" onClick={() => onOpenTab('endpoints')}>
              全部接口 →
            </Button>
          </CardHeader>
          <DataTable
            columns={topEndpointColumns}
            data={endpoints?.items || []}
            heightMode="auto"
            hideToolbar
            enableSorting
            emptyTitle="还没有接口性能样本"
            getRowId={(r) => `${r.method}-${r.route}`}
            onRowClick={canDiagnosis ? () => onOpenTab('endpoints') : undefined}
          />
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader>
            <div>
              <CardTitle>登录渠道</CardTitle>
              <CardDescription>密码、微信、扫码与实际登录分别观察</CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            {summary.metrics.logins.length === 0 ? (
              <div className="py-8">
                <EmptyState title="窗口内暂无登录记录" />
              </div>
            ) : (
              <div className="divide-y divide-[var(--a-border)]">
                {summary.metrics.logins.map((l) => (
                  <div key={l.provider} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="h-2 w-2 shrink-0 rounded-full bg-[var(--a-primary)]" />
                      <div className="min-w-0">
                        <div className="truncate text-[13.5px] font-medium text-[var(--a-fg)]">
                          {loginLabel(l.provider)}
                        </div>
                        <div className="text-xs tabular-nums text-[var(--a-fg-muted)]">
                          {fmt(l.requests)} 次 · 失败/拒绝 {fmt(l.rejected + l.failure)}
                        </div>
                      </div>
                    </div>
                    <div className="shrink-0 text-right tabular-nums">
                      <div className="text-[13.5px] font-semibold text-[var(--a-fg)]">
                        {pct(l.success_rate)}
                      </div>
                      <div className="text-xs text-[var(--a-fg-muted)]">{ms(l.avg_ms)}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <div>
            <CardTitle>限速与对话摘要</CardTitle>
            <CardDescription>按阶段观察限速检查与后端可确认样本的对话区间</CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <KpiCard
              label="前置限速 P95"
              value={ms(limits.front?.p95_ms)}
              detail={`请求 ${fmt(limits.front?.requests)} · 拒绝 ${fmt(limits.front?.rejected)}`}
            />
            <KpiCard
              label="后置计费 P95"
              value={ms(limits.back?.p95_ms)}
              detail={`请求 ${fmt(limits.back?.requests)} · 缺前置 ${fmt(limits.back?.extra?.missing_pre)}`}
            />
            <KpiCard
              label="可信对话平均"
              value={ms(conv.avg_ms)}
              detail={`样本 ${fmt(conv.paired_count)} · 歧义 ${fmt(conv.ambiguous_count)} · 缺失 ${fmt(conv.missing_count)}`}
            />
            <KpiCard
              label="链路覆盖率"
              value={pct(conv.coverage, 1)}
              tone={(conv.coverage || 0) >= 0.9 ? 'good' : 'warning'}
              detail="仅无并发歧义的单轮配对进入均值"
            />
          </div>
        </CardContent>
      </Card>
    </div>
  );
};

export const EndpointsPanel: React.FC<TimeWindowProps & { canDiagnosis: boolean }> = ({
  periodKey,
  start,
  end,
  canDiagnosis,
}) => {
  const [sort, setSort] = useState('failure_rate');
  const [order, setOrder] = useState<'asc' | 'desc'>('desc');
  const [only, setOnly] = useState('');
  const [q, setQ] = useState('');
  const [method, setMethod] = useState('ALL');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<PerformanceEndpoint | null>(null);

  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: ['admin', 'performance', 'endpoints', periodKey, sort, order, only, q, page],
    placeholderData: keepPreviousData,
    queryFn: () =>
      adminApiService.getPerformanceEndpoints({
        start,
        end,
        sort,
        order,
        only: only || undefined,
        q: q || undefined,
        page,
        page_size: 30,
      }),
  });

  const rows = useMemo(
    () => (data?.items || []).filter((r) => method === 'ALL' || r.method === method),
    [data?.items, method],
  );

  const sorting: SortingState = useMemo(
    () => (sort ? [{ id: sort, desc: order === 'desc' }] : []),
    [sort, order],
  );

  const handleSortingChange = (
    updater: SortingState | ((prev: SortingState) => SortingState),
  ) => {
    const next = typeof updater === 'function' ? updater(sorting) : updater;
    const first = next[0];
    if (first) {
      setSort(first.id);
      setOrder(first.desc ? 'desc' : 'asc');
    } else {
      setSort('failure_rate');
      setOrder('desc');
    }
    setPage(1);
  };

  const columns = useMemo<ColumnDef<PerformanceEndpoint, unknown>[]>(
    () => [
      {
        id: 'route',
        accessorKey: 'route',
        header: '接口',
        enableSorting: false,
        cell: ({ row }) => (
          <div className="flex min-w-0 items-center gap-2">
            <MethodBadge method={row.original.method} />
            <code className="truncate font-mono text-[12.5px] text-[var(--a-fg)]">
              {row.original.route}
            </code>
          </div>
        ),
      },
      {
        id: 'requests',
        accessorKey: 'requests',
        header: '请求',
        meta: { align: 'right' } as AdminColumnMeta,
        cell: ({ row }) => fmt(row.original.requests),
      },
      {
        id: 'failure',
        accessorKey: 'failure',
        header: '技术失败',
        meta: { align: 'right' } as AdminColumnMeta,
        cell: ({ row }) => fmt(row.original.failure),
      },
      {
        id: 'failure_rate',
        accessorKey: 'failure_rate',
        header: '失败率',
        meta: { align: 'right' } as AdminColumnMeta,
        cell: ({ row }) => (
          <span
            className={
              (row.original.failure_rate || 0) > 0.01
                ? 'font-medium text-[var(--a-danger)]'
                : 'text-[var(--a-success)]'
            }
          >
            {pct(row.original.failure_rate)}
          </span>
        ),
      },
      {
        id: 'rejected',
        accessorKey: 'rejected',
        header: '业务拒绝数',
        meta: { align: 'right' } as AdminColumnMeta,
        cell: ({ row }) => fmt(row.original.rejected),
      },
      {
        id: 'avg_ms',
        accessorKey: 'avg_ms',
        header: '平均',
        meta: { align: 'right' } as AdminColumnMeta,
        cell: ({ row }) => ms(row.original.avg_ms),
      },
      {
        id: 'p95_ms',
        accessorKey: 'p95_ms',
        header: 'P95',
        meta: { align: 'right' } as AdminColumnMeta,
        cell: ({ row }) => {
          const val = row.original.p95_ms ?? 0;
          return (
            <span
              className={
                val >= 2000
                  ? 'font-semibold text-[var(--a-danger)]'
                  : val >= 1000
                    ? 'font-semibold text-[var(--a-warning)]'
                    : 'text-[var(--a-fg)]'
              }
            >
              {ms(row.original.p95_ms)}
            </span>
          );
        },
      },
      {
        id: 'p99_ms',
        accessorKey: 'p99_ms',
        header: 'P99',
        meta: { align: 'right' } as AdminColumnMeta,
        cell: ({ row }) => {
          const val = row.original.p99_ms ?? 0;
          return (
            <span
              className={
                val >= 3000
                  ? 'font-semibold text-[var(--a-danger)]'
                  : val >= 1500
                    ? 'font-semibold text-[var(--a-warning)]'
                    : 'text-[var(--a-fg-muted)]'
              }
            >
              {ms(row.original.p99_ms)}
            </span>
          );
        },
      },
      {
        id: 'max_ms',
        accessorKey: 'max_ms',
        header: '最大',
        meta: { align: 'right' } as AdminColumnMeta,
        cell: ({ row }) => ms(row.original.max_ms),
      },
      {
        id: 'diag',
        header: '',
        size: 36,
        enableSorting: false,
        meta: { align: 'right' } as AdminColumnMeta,
        cell: () => <ChevronRight className="ml-auto h-4 w-4 text-[var(--a-fg-subtle)]" />,
      },
    ],
    [],
  );

  return (
    <>
      <Card className="overflow-hidden">
        <CardHeader>
          <div>
            <CardTitle>接口性能排行</CardTitle>
            <CardDescription>
              点击表头即可排序，支持按路由名称搜索和查看单接口诊断；比例指标需结合样本量阅读。
            </CardDescription>
          </div>
          <Button variant="outline" size="xs" loading={isFetching} onClick={() => void refetch()}>
            <RefreshCw className="h-3.5 w-3.5" />
            刷新
          </Button>
        </CardHeader>

        <div className="flex flex-wrap items-center gap-2.5 px-5 py-3">
          <Input
            aria-label="搜索接口"
            placeholder="搜索路由，例如 /u/login 或 /star/cs"
            startIcon={<Search className="h-3.5 w-3.5" />}
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
            className="w-full sm:max-w-xs"
          />
          <Select
            value={only || 'all'}
            onValueChange={(v) => {
              setOnly(v === 'all' ? '' : v);
              setPage(1);
            }}
          >
            <SelectTrigger aria-label="快捷视角" className="w-36">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">全部接口</SelectItem>
              <SelectItem value="impact">影响最大</SelectItem>
              <SelectItem value="slow">最慢接口</SelectItem>
            </SelectContent>
          </Select>
          <Select value={method} onValueChange={setMethod}>
            <SelectTrigger aria-label="请求方法" className="w-32">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {['ALL', 'GET', 'POST', 'PUT', 'DELETE', 'PATCH'].map((v) => (
                <SelectItem key={v} value={v}>
                  {v === 'ALL' ? '全部方法' : v}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <span className="text-xs text-[var(--a-fg-subtle)]">点击表头切换升序 / 降序</span>
        </div>

        <DataTable
          columns={columns}
          data={rows}
          loading={isLoading && !data}
          error={error instanceof Error ? error.message : undefined}
          onRetry={() => void refetch()}
          heightMode="auto"
          hideToolbar
          enableSorting
          manualSorting
          sorting={sorting}
          onSortingChange={handleSortingChange}
          page={page}
          pageSize={30}
          total={data?.total ?? rows.length}
          onPageChange={setPage}
          emptyTitle="没有匹配的接口数据"
          emptyDescription="可切换更长时间范围或调整筛选条件。"
          getRowId={(r) => `${r.method}-${r.route}`}
          onRowClick={(r) => {
            if (canDiagnosis) setSelected(r);
          }}
        />
      </Card>

      <EndpointDetailSheet
        endpoint={selected}
        start={start}
        end={end}
        onClose={() => setSelected(null)}
      />
    </>
  );
};

const EndpointDetailSheet: React.FC<{
  endpoint: PerformanceEndpoint | null;
  start: string;
  end: string;
  onClose: () => void;
}> = ({ endpoint, start, end, onClose }) => {
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['admin', 'performance', 'endpoint-detail', endpoint?.route, endpoint?.method, start, end],
    enabled: Boolean(endpoint),
    queryFn: () =>
      adminApiService.getPerformanceEndpoint({
        route: endpoint!.route,
        method: endpoint!.method,
        start,
        end,
      }),
  });

  return (
    <Sheet open={Boolean(endpoint)} onOpenChange={(open) => !open && onClose()}>
      <SheetContent side="right" widthClassName="w-full sm:max-w-[640px]">
        <SheetHeader>
          <div className="flex flex-wrap items-center gap-2">
            {endpoint && <MethodBadge method={endpoint.method} />}
            <SheetTitle className="font-mono text-[15px]">{endpoint?.route || '接口性能诊断'}</SheetTitle>
          </div>
          <SheetDescription>单接口聚合趋势与受控拒绝/异常原因分布</SheetDescription>
        </SheetHeader>

        <SheetBody className="space-y-4">
          {error ? (
            <ErrorState
              message={error instanceof Error ? error.message : '加载接口诊断失败'}
              onRetry={() => void refetch()}
            />
          ) : isLoading && !data ? (
            <ChartSkeleton />
          ) : data ? (
            <>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <KpiCard label="请求数" value={fmt(data.requests)} />
                <KpiCard
                  label="技术失败率"
                  value={pct(data.failure_rate)}
                  tone={(data.failure_rate || 0) > 0.01 ? 'bad' : 'good'}
                />
                <KpiCard label="P95" value={ms(data.p95_ms)} />
                <KpiCard label="P99" value={ms(data.p99_ms)} />
              </div>

              <Card>
                <CardHeader>
                  <div>
                    <CardTitle>趋势</CardTitle>
                    <CardDescription>请求量随窗口变化</CardDescription>
                  </div>
                </CardHeader>
                <CardContent>
                  <OverviewAreaChart
                    points={data.series.map((p) => ({
                      label: dateTime(p.time).slice(6, 11) || dateTime(p.time),
                      tooltipLabel: dateTime(p.time),
                      value: p.requests,
                    }))}
                    seriesName="请求量"
                    height={190}
                    valueFormatter={(v) => fmt(v, 0)}
                    axisValueFormatter={(v) => fmt(v, 0)}
                  />
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <div>
                    <CardTitle>拒绝 / 异常分类</CardTitle>
                    <CardDescription>仅统计受控原因标签，不展示参数或正文</CardDescription>
                  </div>
                </CardHeader>
                <CardContent>
                  {data.errors.length === 0 ? (
                    <div className="py-6">
                      <EmptyState title="窗口内没有可分类异常" />
                    </div>
                  ) : (
                    <div className="divide-y divide-[var(--a-border)]">
                      {data.errors.map((e) => (
                        <div key={e.reason} className="flex items-center justify-between gap-3 py-2 text-[13px]">
                          <code className="truncate font-mono text-[var(--a-fg)]">{e.reason}</code>
                          <Badge tone="warning">{fmt(e.count)}</Badge>
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>

              <p className="text-xs text-[var(--a-fg-subtle)]">
                诊断仅展示该接口的聚合趋势与分类，低样本比例可能波动，不显示用户身份或请求内容。
              </p>
            </>
          ) : null}
        </SheetBody>

        <SheetFooter>
          <Button variant="ghost" onClick={onClose}>
            关闭
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
};

type LoginRow = PerformanceEndpoint & { provider: string };

export const LoginPanel: React.FC<TimeWindowProps> = ({ periodKey, start, end }) => {
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['admin', 'performance', 'login', periodKey],
    placeholderData: keepPreviousData,
    queryFn: () => adminApiService.getPerformanceLogin({ start, end }),
  });

  const columns = useMemo<ColumnDef<LoginRow, unknown>[]>(
    () => [
      {
        accessorKey: 'provider',
        header: '登录方式',
        cell: ({ row }) => (
          <span className="font-medium text-[var(--a-fg)]">{loginLabel(row.original.provider)}</span>
        ),
      },
      {
        accessorKey: 'requests',
        header: '请求',
        meta: { align: 'right' } as AdminColumnMeta,
        cell: ({ row }) => fmt(row.original.requests),
      },
      {
        accessorKey: 'success_rate',
        header: '成功率',
        meta: { align: 'right' } as AdminColumnMeta,
        cell: ({ row }) => pct(row.original.success_rate),
      },
      {
        accessorKey: 'rejected',
        header: '拒绝',
        meta: { align: 'right' } as AdminColumnMeta,
        cell: ({ row }) => fmt(row.original.rejected),
      },
      {
        accessorKey: 'failure',
        header: '技术失败',
        meta: { align: 'right' } as AdminColumnMeta,
        cell: ({ row }) => fmt(row.original.failure),
      },
      {
        accessorKey: 'avg_ms',
        header: '平均耗时',
        meta: { align: 'right' } as AdminColumnMeta,
        cell: ({ row }) => ms(row.original.avg_ms),
      },
      {
        accessorKey: 'p95_ms',
        header: 'P95',
        meta: { align: 'right' } as AdminColumnMeta,
        cell: ({ row }) => ms(row.original.p95_ms),
      },
      {
        id: 'extra',
        header: '失败分类',
        enableSorting: false,
        cell: ({ row }) => (
          <span className="text-xs text-[var(--a-fg-muted)]">
            {formatExtra(row.original.extra) || '—'}
          </span>
        ),
      },
    ],
    [],
  );

  if (error) {
    return (
      <ErrorState
        message={error instanceof Error ? error.message : '加载登录质量失败'}
        onRetry={() => void refetch()}
      />
    );
  }
  if (isLoading && !data) return <CardsSkeleton rows={4} />;
  if (!data) return null;

  const cards = data.items.length ? data.items : [{ provider: 'all', ...data.total }];

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((p) => (
          <KpiCard
            key={p.provider}
            label={p.provider === 'all' ? '全部登录' : loginLabel(p.provider)}
            value={pct(p.success_rate)}
            tone={(p.success_rate ?? 1) >= 0.9 ? 'good' : 'warning'}
            detail={`尝试 ${fmt(p.requests)} · 业务拒绝 ${fmt(p.rejected)} · 技术失败 ${fmt(p.failure)}`}
            icon={<Check className="h-4 w-4" />}
          />
        ))}
      </div>

      <Card className="overflow-hidden">
        <CardHeader>
          <div>
            <CardTitle>登录结果明细</CardTitle>
            <CardDescription>
              登录成功只统计最终完成的请求；扫码状态轮询不单独计作一次登录。
            </CardDescription>
          </div>
        </CardHeader>
        <DataTable
          columns={columns}
          data={data.items}
          heightMode="auto"
          maxHeight="420px"
          enableSorting
          emptyTitle="窗口内暂无登录统计"
          emptyDescription="请确认登录路由正在被访问，或切换到更长的时间范围。"
          getRowId={(r) => r.provider}
        />
        <div className="border-t border-[var(--a-border)] px-5 py-3 text-xs text-[var(--a-fg-subtle)]">
          密码错误等用户输入问题属于业务拒绝，不会把系统健康状态误判为技术故障；异常增加可在原因分布中定位。
        </div>
      </Card>
    </div>
  );
};

type LimitModelRow = PerformanceEndpoint & { phase: string; model: string };
type LimitStageRow = PerformanceEndpoint & { stage: string };

export const LimitsPanel: React.FC<TimeWindowProps> = ({ periodKey, start, end }) => {
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['admin', 'performance', 'limits', periodKey],
    placeholderData: keepPreviousData,
    queryFn: () => adminApiService.getPerformanceLimits({ start, end }),
  });

  const modelColumns = useMemo<ColumnDef<LimitModelRow, unknown>[]>(
    () => [
      {
        accessorKey: 'phase',
        header: '阶段',
        cell: ({ row }) => (
          <Badge tone={row.original.phase === 'front' ? 'primary' : 'neutral'}>
            {row.original.phase === 'front' ? '前置' : '后置'}
          </Badge>
        ),
      },
      {
        accessorKey: 'model',
        header: '模型',
        cell: ({ row }) => <code className="font-mono text-[12.5px]">{row.original.model}</code>,
      },
      {
        accessorKey: 'requests',
        header: '请求',
        meta: { align: 'right' } as AdminColumnMeta,
        cell: ({ row }) => fmt(row.original.requests),
      },
      {
        accessorKey: 'success',
        header: '成功',
        meta: { align: 'right' } as AdminColumnMeta,
        cell: ({ row }) => fmt(row.original.success),
      },
      {
        accessorKey: 'rejected',
        header: '拒绝',
        meta: { align: 'right' } as AdminColumnMeta,
        cell: ({ row }) => fmt(row.original.rejected),
      },
      {
        accessorKey: 'avg_ms',
        header: '平均',
        meta: { align: 'right' } as AdminColumnMeta,
        cell: ({ row }) => ms(row.original.avg_ms),
      },
      {
        accessorKey: 'p95_ms',
        header: 'P95',
        meta: { align: 'right' } as AdminColumnMeta,
        cell: ({ row }) => ms(row.original.p95_ms),
      },
      {
        accessorKey: 'p99_ms',
        header: 'P99',
        meta: { align: 'right' } as AdminColumnMeta,
        cell: ({ row }) => ms(row.original.p99_ms),
      },
      {
        id: 'extra',
        header: '原因分类',
        enableSorting: false,
        cell: ({ row }) => (
          <span className="text-xs text-[var(--a-fg-muted)]">
            {formatExtra(row.original.extra) || '—'}
          </span>
        ),
      },
    ],
    [],
  );

  const stageColumns = useMemo<ColumnDef<LimitStageRow, unknown>[]>(
    () => [
      {
        accessorKey: 'stage',
        header: '阶段',
        cell: ({ row }) => <code className="font-mono text-[12.5px]">{row.original.stage}</code>,
      },
      {
        accessorKey: 'requests',
        header: '次数',
        meta: { align: 'right' } as AdminColumnMeta,
        cell: ({ row }) => fmt(row.original.requests),
      },
      {
        accessorKey: 'avg_ms',
        header: '平均耗时',
        meta: { align: 'right' } as AdminColumnMeta,
        cell: ({ row }) => ms(row.original.avg_ms),
      },
      {
        accessorKey: 'p95_ms',
        header: 'P95',
        meta: { align: 'right' } as AdminColumnMeta,
        cell: ({ row }) => ms(row.original.p95_ms),
      },
    ],
    [],
  );

  if (error) {
    return (
      <ErrorState
        message={error instanceof Error ? error.message : '加载限速与计费数据失败'}
        onRetry={() => void refetch()}
      />
    );
  }
  if (isLoading && !data) return <CardsSkeleton rows={4} />;
  if (!data) return null;

  const front = data.phases.front;
  const back = data.phases.back;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          label="前置限速平均 / P95"
          value={ms(front?.avg_ms)}
          detail={`P95 ${ms(front?.p95_ms)} · ${fmt(front?.requests)} 次 · 放行 ${pct(front?.success_rate)}`}
          icon={<Gauge className="h-4 w-4" />}
        />
        <KpiCard
          label="后置计费平均 / P95"
          value={ms(back?.avg_ms)}
          detail={`P95 ${ms(back?.p95_ms)} · ${fmt(back?.requests)} 次 · 成功 ${pct(back?.success_rate)}`}
          icon={<Clock3 className="h-4 w-4" />}
        />
        <KpiCard
          label="有效提问确认"
          value={fmt(back?.value_sum)}
          detail="仅后置成功计费累计额度消耗"
          icon={<Check className="h-4 w-4" />}
        />
        <KpiCard
          label="缺失前置记录"
          value={fmt(back?.extra?.missing_pre)}
          tone={(back?.extra?.missing_pre || 0) > 0 ? 'warning' : 'neutral'}
          detail="缺失会显示为未确认，不计入有效提问"
          icon={<AlertTriangle className="h-4 w-4" />}
        />
      </div>

      <Card className="overflow-hidden">
        <CardHeader>
          <div>
            <CardTitle>按模型耗时</CardTitle>
            <CardDescription>每个模型独立观察前置检查与后置处理的耗时和拒绝</CardDescription>
          </div>
        </CardHeader>
        <DataTable
          columns={modelColumns}
          data={data.models}
          heightMode="auto"
          maxHeight="420px"
          enableSorting
          emptyTitle="窗口内暂无模型限速记录"
          getRowId={(r) => `${r.phase}-${r.model}`}
        />
      </Card>

      <Card className="overflow-hidden">
        <CardHeader>
          <div>
            <CardTitle>阶段耗时拆分</CardTitle>
            <CardDescription>当前按前后置整体统计，分阶段细分由子记录按模型粒度汇总</CardDescription>
          </div>
        </CardHeader>
        <DataTable
          columns={stageColumns}
          data={data.stages}
          heightMode="auto"
          maxHeight="420px"
          enableSorting
          emptyTitle="暂无阶段细项，主要耗时指标仍可在上方查看"
          getRowId={(r) => r.stage}
        />
        <div className="border-t border-[var(--a-border)] px-5 py-3 text-xs text-[var(--a-fg-subtle)]">
          平均与 P95 使用微秒级计时和可合并分桶；配置读取、黑名单或模型规则拦截属于业务结果，会与程序异常分开统计。
        </div>
      </Card>
    </div>
  );
};

type ConversationModelRow = PerformanceEndpoint & {
  model: string;
  paired_count: number;
  coverage: number | null;
};

export const ConversationsPanel: React.FC<TimeWindowProps> = ({ periodKey, start, end }) => {
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['admin', 'performance', 'conversations', periodKey],
    placeholderData: keepPreviousData,
    queryFn: () => adminApiService.getPerformanceConversations({ start, end }),
  });

  const columns = useMemo<ColumnDef<ConversationModelRow, unknown>[]>(
    () => [
      {
        accessorKey: 'model',
        header: '模型',
        cell: ({ row }) => <code className="font-mono text-[12.5px]">{row.original.model}</code>,
      },
      {
        accessorKey: 'paired_count',
        header: '配对样本',
        meta: { align: 'right' } as AdminColumnMeta,
        cell: ({ row }) => fmt(row.original.paired_count),
      },
      {
        accessorKey: 'avg_ms',
        header: '平均区间',
        meta: { align: 'right' } as AdminColumnMeta,
        cell: ({ row }) => ms(row.original.avg_ms),
      },
      {
        accessorKey: 'p50_ms',
        header: 'P50',
        meta: { align: 'right' } as AdminColumnMeta,
        cell: ({ row }) => ms(row.original.p50_ms),
      },
      {
        accessorKey: 'p95_ms',
        header: 'P95',
        meta: { align: 'right' } as AdminColumnMeta,
        cell: ({ row }) => ms(row.original.p95_ms),
      },
      {
        accessorKey: 'p99_ms',
        header: 'P99',
        meta: { align: 'right' } as AdminColumnMeta,
        cell: ({ row }) => ms(row.original.p99_ms),
      },
      {
        accessorKey: 'coverage',
        header: '覆盖率',
        meta: { align: 'right' } as AdminColumnMeta,
        cell: ({ row }) => pct(row.original.coverage, 1),
      },
      {
        id: 'extra',
        header: '未纳入分类',
        enableSorting: false,
        cell: ({ row }) => (
          <span className="text-xs text-[var(--a-fg-muted)]">
            {formatExtra(row.original.extra) || '—'}
          </span>
        ),
      },
    ],
    [],
  );

  if (error) {
    return (
      <ErrorState
        message={error instanceof Error ? error.message : '加载对话耗时失败'}
        onRetry={() => void refetch()}
      />
    );
  }
  if (isLoading && !data) return <CardsSkeleton rows={4} />;
  if (!data) return null;

  const t = data.total;
  const paired = t.paired_count || 0;
  const gap = (t.ambiguous_count || 0) + (t.missing_count || 0);

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          label="平均对话区间耗时"
          value={ms(t.avg_ms)}
          detail="后置进入时间 − 前置放行时间"
          tone={paired ? 'accent' : 'warning'}
        />
        <KpiCard
          label="P95 / P99"
          value={`${ms(t.p95_ms)} / ${ms(t.p99_ms)}`}
          detail={`可信样本 ${fmt(paired)}`}
        />
        <KpiCard
          label="配对覆盖率"
          value={pct(t.coverage, 1)}
          tone={(t.coverage || 0) >= 0.9 ? 'good' : 'warning'}
          detail={`歧义 ${fmt(t.ambiguous_count)} · 缺失 ${fmt(t.missing_count)}`}
        />
        <KpiCard
          label="观察请求 / 缺口"
          value={fmt(t.requests)}
          detail={`已配对 ${fmt(paired)} · 未纳入可信均值 ${fmt(gap)}`}
        />
      </div>

      <Card className="overflow-hidden">
        <CardHeader>
          <div>
            <CardTitle>模型对话耗时排行</CardTitle>
            <CardDescription>
              不修改对话网关，仅采用 Star 后端可确认的无歧义单轮配对；并发无法确认的样本不计入均值。
            </CardDescription>
          </div>
        </CardHeader>
        <DataTable
          columns={columns}
          data={data.items}
          heightMode="auto"
          maxHeight="420px"
          enableSorting
          emptyTitle="尚未形成可确认的对话前后置配对"
          emptyDescription="需要对话实际调用前置检查与后置计费；缺失和并发歧义会在记录后显示。"
          getRowId={(r) => r.model}
        />
      </Card>

      <Alert tone="info" title="口径说明">
        对话区间 = 后置进入耗时 − 前置放行耗时；包含模型请求及网关、网络区间。由于不修改网关且没有稳定单轮标识，同一用户/模型/会话并行时标记为歧义，不猜测配对。该数字是可确认样本的估算值，不代表全部模型推理时间，也不包含首字时间。
      </Alert>
    </div>
  );
};
