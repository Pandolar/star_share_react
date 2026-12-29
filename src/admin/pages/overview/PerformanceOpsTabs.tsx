import React, { useEffect, useMemo, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { AlertTriangle, Save } from 'lucide-react';
import adminApiService from '../../../services/adminApi';
import type {
  PerformanceAlert,
  PerformanceAlertEvent,
  PerformanceEndpoint,
  PerformanceSettings,
} from '../../../types/performance';
import {
  CardsSkeleton,
  DataTable,
  EmptyState,
  ErrorState,
  FormField,
  type AdminColumnMeta,
} from '../../components';
import {
  adminToast,
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Switch,
} from '../../ui';
import { bytes, dateTime, fmt, KpiCard, ms, pct } from './overviewPrimitives';

interface TimeWindowProps {
  periodKey: string;
  start: string;
  end: string;
}

const RESOURCE_META: Record<string, { label: string; unit?: string }> = {
  'app.cpu_percent_x100': { label: '应用进程 CPU', unit: 'percent' },
  'app.memory_bytes': { label: '应用进程内存', unit: 'bytes' },
  'app.load1_x100': { label: '应用可见负载', unit: 'plain' },
  'app.disk_used_percent_x100': { label: '应用可见磁盘使用率', unit: 'percent' },
  'container.cpu_percent_x100': { label: '当前容器 CPU', unit: 'percent' },
  'container.memory_bytes': { label: '容器内存使用', unit: 'bytes' },
  'container.memory_limit_bytes': { label: '容器内存上限', unit: 'bytes' },
  'mysql.pool.used': { label: 'MySQL 连接池已用', unit: 'plain' },
  'mysql.pool.idle': { label: 'MySQL 连接池空闲', unit: 'plain' },
  'mysql.pool.size': { label: 'MySQL 连接池大小', unit: 'plain' },
  'mysql.pool.overflow': { label: 'MySQL 连接池溢出', unit: 'plain' },
  'redis.ping_us': { label: 'Redis ping', unit: 'us' },
  'redis.memory_bytes': { label: 'Redis 已用内存', unit: 'bytes' },
  'redis.keyspace_hits_delta': { label: 'Redis 采样区间命中', unit: 'plain' },
  'redis.keyspace_misses_delta': { label: 'Redis 采样区间未命中', unit: 'plain' },
};

interface DependencyRow {
  name: string;
  operation: string;
  requests: number;
  failure: number;
  failure_rate: number | null;
  avg_ms: number | null;
  p95_ms: number | null;
}

export const ResourcesPanel: React.FC<TimeWindowProps> = ({ periodKey, start, end }) => {
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['admin', 'performance', 'resources', periodKey],
    placeholderData: keepPreviousData,
    queryFn: () => adminApiService.getPerformanceResources({ start, end }),
  });

  const depColumns = useMemo<ColumnDef<DependencyRow, unknown>[]>(
    () => [
      {
        accessorKey: 'name',
        header: '依赖',
        cell: ({ row }) => {
          const name = row.original.name;
          return name === 'mysql' ? 'MySQL' : name === 'redis' ? 'Redis' : name;
        },
      },
      {
        accessorKey: 'operation',
        header: '操作',
        cell: ({ row }) => <code className="font-mono text-[12.5px]">{row.original.operation}</code>,
      },
      {
        accessorKey: 'requests',
        header: '请求',
        meta: { align: 'right' } as AdminColumnMeta,
        cell: ({ row }) => fmt(row.original.requests),
      },
      {
        accessorKey: 'failure',
        header: '技术失败',
        meta: { align: 'right' } as AdminColumnMeta,
        cell: ({ row }) => fmt(row.original.failure),
      },
      {
        accessorKey: 'failure_rate',
        header: '失败率',
        meta: { align: 'right' } as AdminColumnMeta,
        cell: ({ row }) => pct(row.original.failure_rate),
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
    ],
    [],
  );

  if (error) {
    return (
      <ErrorState
        message={error instanceof Error ? error.message : '加载系统资源失败'}
        onRetry={() => void refetch()}
      />
    );
  }
  if (isLoading && !data) return <CardsSkeleton rows={4} />;
  if (!data) return null;

  const metrics = Object.entries(data.metrics).filter(([key]) => key !== 'dependencies');
  const deps = (data.metrics.dependencies as unknown as DependencyRow[] | undefined) || [];

  const formatMetricVal = (key: string, m?: { value: number; unit: string }) => {
    if (!m || m.value == null || Number.isNaN(m.value)) return '—';
    const meta = RESOURCE_META[key];
    const unit = meta?.unit || m.unit;
    if (unit === 'bytes' || key.endsWith('_bytes')) return bytes(m.value);
    if (unit === 'percent' || unit === 'percent100') return `${Number(m.value).toFixed(2)}%`;
    if (unit === 'us') return ms(m.value / 1000);
    if (key === 'app.load1_x100') return Number(m.value).toFixed(2);
    return fmt(m.value, 2);
  };

  const featuredKeys = new Set([
    'app.cpu_percent_x100',
    'app.memory_bytes',
    'container.memory_bytes',
    'redis.memory_bytes',
    'mysql.pool.used',
  ]);
  const extraMetrics = metrics.filter(([k]) => !featuredKeys.has(k));

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader>
          <div>
            <CardTitle>应用与当前容器</CardTitle>
            <CardDescription>
              仅使用当前应用可见的进程、cgroup、连接池和 Redis 信息，不部署宿主机采集服务。
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {metrics.length === 0 ? (
            <div className="py-8">
              <EmptyState
                title="尚未收集到资源样本"
                description="资源采样每 15 秒执行一次，首次落库后可能稍晚可见。"
              />
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
                <KpiCard
                  label="应用进程 CPU"
                  value={formatMetricVal('app.cpu_percent_x100', data.metrics['app.cpu_percent_x100'])}
                  detail={
                    data.metrics['app.cpu_percent_x100']
                      ? dateTime(data.metrics['app.cpu_percent_x100'].at)
                      : '暂不可用'
                  }
                />
                <KpiCard
                  label="应用内存"
                  value={formatMetricVal('app.memory_bytes', data.metrics['app.memory_bytes'])}
                  detail={
                    data.metrics['app.memory_bytes']
                      ? dateTime(data.metrics['app.memory_bytes'].at)
                      : '读取不可用'
                  }
                />
                <KpiCard
                  label="容器内存使用"
                  value={formatMetricVal(
                    'container.memory_bytes',
                    data.metrics['container.memory_bytes'],
                  )}
                  detail={
                    data.metrics['container.memory_limit_bytes']
                      ? `上限 ${bytes(data.metrics['container.memory_limit_bytes'].value)}`
                      : '未暴露上限'
                  }
                />
                <KpiCard
                  label="Redis 内存"
                  value={formatMetricVal('redis.memory_bytes', data.metrics['redis.memory_bytes'])}
                  detail="来自现有 Redis connection info"
                />
                <KpiCard
                  label="MySQL 连接池"
                  value={
                    data.metrics['mysql.pool.used']
                      ? fmt(data.metrics['mysql.pool.used'].value)
                      : '—'
                  }
                  detail={
                    data.metrics['mysql.pool.size']
                      ? `池上限 ${fmt(data.metrics['mysql.pool.size'].value)} · 溢出 ${fmt(data.metrics['mysql.pool.overflow']?.value || 0)}`
                      : ''
                  }
                />
              </div>

              {extraMetrics.length > 0 && (
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                  {extraMetrics.map(([k, m]) => (
                    <div
                      key={k}
                      className="flex items-center justify-between gap-3 rounded-lg border border-[var(--a-border)] bg-[var(--a-surface-subtle)] px-3.5 py-2.5"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-xs text-[var(--a-fg-muted)]">
                          {RESOURCE_META[k]?.label || k}
                        </div>
                        <div className="text-[11px] text-[var(--a-fg-subtle)]">{dateTime(m.at)}</div>
                      </div>
                      <strong className="shrink-0 text-sm font-semibold tabular-nums text-[var(--a-fg)]">
                        {formatMetricVal(k, m)}
                      </strong>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
          <p className="text-xs text-[var(--a-fg-subtle)]">
            容器指标来自当前运行容器的 cgroup。未部署的宿主机采集、网络 IO 等数据不会伪造显示。
          </p>
        </CardContent>
      </Card>

      <Card className="overflow-hidden">
        <CardHeader>
          <div>
            <CardTitle>依赖调用</CardTitle>
            <CardDescription>数据库 SQL 与 Redis 命令的延迟和失败统计</CardDescription>
          </div>
        </CardHeader>
        <DataTable
          columns={depColumns}
          data={deps}
          heightMode="auto"
          maxHeight="420px"
          enableSorting
          emptyTitle="暂无依赖调用聚合"
          getRowId={(r) => `${r.name}-${r.operation}`}
        />
      </Card>
    </div>
  );
};

interface JobRow {
  job_id: string;
  count: number;
  success: number;
  failure: number;
  skipped: number;
  avg_ms: number | null;
  p95_ms: number | null;
  last_at: string | null;
}

export const JobsPanel: React.FC<TimeWindowProps> = ({ periodKey, start, end }) => {
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['admin', 'performance', 'jobs', periodKey],
    placeholderData: keepPreviousData,
    queryFn: () => adminApiService.getPerformanceJobs({ start, end }),
  });

  const columns = useMemo<ColumnDef<JobRow, unknown>[]>(
    () => [
      {
        accessorKey: 'job_id',
        header: '任务标识',
        cell: ({ row }) => <code className="font-mono text-[12.5px]">{row.original.job_id}</code>,
      },
      {
        accessorKey: 'count',
        header: '执行',
        meta: { align: 'right' } as AdminColumnMeta,
        cell: ({ row }) => fmt(row.original.count),
      },
      {
        accessorKey: 'success',
        header: '成功',
        meta: { align: 'right' } as AdminColumnMeta,
        cell: ({ row }) => fmt(row.original.success),
      },
      {
        accessorKey: 'failure',
        header: '失败',
        meta: { align: 'right' } as AdminColumnMeta,
        cell: ({ row }) => (
          <span className={row.original.failure ? 'font-medium text-[var(--a-danger)]' : ''}>
            {fmt(row.original.failure)}
          </span>
        ),
      },
      {
        accessorKey: 'skipped',
        header: '错过 / 跳过',
        meta: { align: 'right' } as AdminColumnMeta,
        cell: ({ row }) => fmt(row.original.skipped),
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
        accessorKey: 'last_at',
        header: '最近更新',
        cell: ({ row }) => (
          <span className="whitespace-nowrap text-[var(--a-fg-muted)]">
            {dateTime(row.original.last_at)}
          </span>
        ),
      },
    ],
    [],
  );

  if (error) {
    return (
      <ErrorState
        message={error instanceof Error ? error.message : '加载定时任务数据失败'}
        onRetry={() => void refetch()}
      />
    );
  }
  if (isLoading && !data) return <CardsSkeleton rows={5} />;
  if (!data) return null;

  return (
    <Card className="overflow-hidden">
      <CardHeader>
        <div>
          <CardTitle>定时任务健康</CardTitle>
          <CardDescription>每项任务的实际执行次数、失败、错过及并发跳过；点击表头排序</CardDescription>
        </div>
      </CardHeader>
      <DataTable
        columns={columns}
        data={data.items}
        heightMode="auto"
        maxHeight="420px"
        enableSorting
        emptyTitle="暂无任务执行样本"
        getRowId={(r) => r.job_id}
      />
      <div className="border-t border-[var(--a-border)] px-5 py-3 text-xs text-[var(--a-fg-subtle)]">
        任务指标每 5 秒随批量汇总落库；错过执行说明调度延迟或任务阻塞，请结合运行日志与应用资源排查。
      </div>
    </Card>
  );
};

type BusinessChainRow = PerformanceEndpoint & { name: string };

export const BusinessPanel: React.FC<TimeWindowProps> = ({ periodKey, start, end }) => {
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['admin', 'performance', 'business', periodKey],
    placeholderData: keepPreviousData,
    queryFn: () => adminApiService.getPerformanceBusiness({ start, end }),
  });

  const columns = useMemo<ColumnDef<BusinessChainRow, unknown>[]>(
    () => [
      {
        accessorKey: 'name',
        header: '链路',
        cell: ({ row }) => <span className="font-medium text-[var(--a-fg)]">{row.original.name}</span>,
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
        header: '业务拒绝',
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
        accessorKey: 'success_rate',
        header: '成功率',
        meta: { align: 'right' } as AdminColumnMeta,
        cell: ({ row }) => pct(row.original.success_rate),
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
    ],
    [],
  );

  if (error) {
    return (
      <ErrorState
        message={error instanceof Error ? error.message : '加载业务链路失败'}
        onRetry={() => void refetch()}
      />
    );
  }
  if (isLoading && !data) return <CardsSkeleton rows={4} />;
  if (!data) return null;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {data.chains.map((c) => (
          <KpiCard
            key={c.name}
            label={`${c.name}链路请求`}
            value={fmt(c.requests)}
            detail={`成功率 ${pct(c.success_rate)} · 技术失败 ${fmt(c.failure)} · P95 ${ms(c.p95_ms)}`}
            tone={(c.failure_rate || 0) > 0.01 ? 'warning' : 'neutral'}
          />
        ))}
      </div>

      <Card className="overflow-hidden">
        <CardHeader>
          <div>
            <CardTitle>业务链路可用性</CardTitle>
            <CardDescription>
              按主要用户请求前缀归类，支付与兑换的具体业务结果仍以订单中心作为最终依据。
            </CardDescription>
          </div>
        </CardHeader>
        <DataTable
          columns={columns}
          data={data.chains}
          heightMode="auto"
          maxHeight="420px"
          enableSorting
          emptyTitle="暂无业务链路样本"
          getRowId={(r) => r.name}
        />
        <div className="border-t border-[var(--a-border)] px-5 py-3 text-xs text-[var(--a-fg-subtle)]">
          AI 客服任务在现有后台也有独立数据；本页主要观察 HTTP 层成功率。支付到账金额、退款和客服正文不会写入性能聚合。
        </div>
      </Card>
    </div>
  );
};

export const AlertsPanel: React.FC<{
  periodKey: string;
  onOpenTab: (tab: string) => void;
}> = ({ periodKey, onOpenTab }) => {
  const { data, isLoading, error, refetch } = useQuery<{
    alerts: PerformanceAlert[];
    history?: PerformanceAlertEvent[];
  }>({
    queryKey: ['admin', 'performance', 'alerts', periodKey],
    placeholderData: keepPreviousData,
    queryFn: () => adminApiService.getPerformanceAlerts(),
  });

  const [busyKey, setBusyKey] = useState('');

  const handleAction = async (alert: PerformanceAlert, action: 'ack' | 'silence') => {
    setBusyKey(alert.key);
    try {
      await adminApiService.alertAction({
        key: alert.key,
        action,
        seconds: action === 'silence' ? 900 : undefined,
      });
      adminToast.success(action === 'ack' ? '已确认该告警' : '已静默该告警 15 分钟');
      await refetch();
    } catch (e) {
      adminToast.error(e instanceof Error ? e.message : '操作失败');
    } finally {
      setBusyKey('');
    }
  };

  const historyColumns = useMemo<ColumnDef<PerformanceAlertEvent, unknown>[]>(
    () => [
      {
        accessorKey: 'at',
        header: '时间',
        cell: ({ row }) => (
          <span className="whitespace-nowrap text-[var(--a-fg-muted)]">
            {dateTime(row.original.at)}
          </span>
        ),
      },
      {
        accessorKey: 'action',
        header: '状态',
        cell: ({ row }) => (
          <Badge tone={row.original.action === 'recovered' ? 'success' : 'warning'}>
            {row.original.action === 'recovered' ? '已恢复' : '已触发'}
          </Badge>
        ),
      },
      {
        accessorKey: 'title',
        header: '告警',
        cell: ({ row }) => <span className="font-medium text-[var(--a-fg)]">{row.original.title}</span>,
      },
      {
        accessorKey: 'detail',
        header: '说明',
        cell: ({ row }) => (
          <span className="text-[var(--a-fg-muted)]">{row.original.detail}</span>
        ),
      },
    ],
    [],
  );

  if (error) {
    return (
      <ErrorState
        message={error instanceof Error ? error.message : '加载性能告警失败'}
        onRetry={() => void refetch()}
      />
    );
  }
  if (isLoading && !data) return <CardsSkeleton rows={4} />;
  if (!data) return null;

  const historyRows = (data.history || []).slice(0, 12);

  return (
    <div className="space-y-4">
      <Alert tone="info" title="确认与静默仅用于协同值班">
        告警来自最近 1 小时的聚合指标；确认和静默写入 Redis 临时状态，不会更改业务数据或关闭采集。
      </Alert>

      {data.alerts.length === 0 ? (
        <Card>
          <CardContent className="py-10">
            <EmptyState
              title="目前没有触发中的性能告警"
              description="请继续保持观察；临时阈值可在采集设置中调整。"
            />
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {data.alerts.map((a) => {
            const isDanger = a.level === 'error' || a.level === 'critical';
            const target = a.key.startsWith('limit')
              ? 'limits'
              : a.key === 'conversation_missing'
                ? 'conversations'
                : a.key.startsWith('login')
                  ? 'login'
                  : 'endpoints';

            return (
              <div
                key={a.key}
                className={
                  isDanger
                    ? 'flex flex-col justify-between gap-3 rounded-xl border border-[var(--a-danger-border)] bg-[var(--a-danger-soft)] p-4 sm:flex-row sm:items-center'
                    : 'flex flex-col justify-between gap-3 rounded-xl border border-[var(--a-warning-border)] bg-[var(--a-warning-soft)] p-4 sm:flex-row sm:items-center'
                }
              >
                <div className="flex min-w-0 items-start gap-3">
                  <AlertTriangle
                    className={
                      isDanger
                        ? 'mt-0.5 h-5 w-5 shrink-0 text-[var(--a-danger)]'
                        : 'mt-0.5 h-5 w-5 shrink-0 text-[var(--a-warning)]'
                    }
                  />
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-[14px] font-semibold text-[var(--a-fg)]">{a.title}</h3>
                      <button
                        type="button"
                        onClick={() => onOpenTab(target)}
                        className="text-xs font-medium text-[var(--a-primary-text)] hover:underline"
                      >
                        查看分析 →
                      </button>
                    </div>
                    <p className="text-[13px] text-[var(--a-fg-muted)]">{a.detail}</p>
                    <div className="text-xs text-[var(--a-fg-subtle)]">
                      {a.acknowledged
                        ? `${a.ack_by || '管理员'} 已确认 · ${dateTime(a.ack_at)}`
                        : '尚未确认'}
                    </div>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Button
                    size="xs"
                    variant="outline"
                    loading={busyKey === a.key}
                    disabled={Boolean(a.acknowledged)}
                    onClick={() => void handleAction(a, 'ack')}
                  >
                    确认
                  </Button>
                  <Button
                    size="xs"
                    variant="ghost"
                    loading={busyKey === a.key}
                    disabled={Boolean(a.acknowledged)}
                    onClick={() => void handleAction(a, 'silence')}
                  >
                    静默 15 分钟
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {historyRows.length > 0 && (
        <Card className="overflow-hidden">
          <CardHeader>
            <div>
              <CardTitle>最近告警事件</CardTitle>
              <CardDescription>仅记录状态变化，不在每次评估时重复刷通知</CardDescription>
            </div>
          </CardHeader>
          <DataTable
            columns={historyColumns}
            data={historyRows}
            heightMode="auto"
            maxHeight="420px"
            enableSorting
            getRowId={(r, i) => `${r.key}-${r.at}-${i}`}
          />
        </Card>
      )}
    </div>
  );
};

export const SettingsPanel: React.FC = () => {
  const { data, isLoading, error, refetch } = useQuery<{ config: PerformanceSettings }>({
    queryKey: ['admin', 'performance', 'settings'],
    queryFn: () => adminApiService.getPerformanceSettings(),
  });

  const [form, setForm] = useState<PerformanceSettings | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (data?.config) setForm(data.config);
  }, [data]);

  if (error) {
    return (
      <ErrorState
        message={error instanceof Error ? error.message : '加载采集设置失败'}
        onRetry={() => void refetch()}
      />
    );
  }
  if (isLoading && !form) return <CardsSkeleton compact rows={5} />;
  if (!form) return null;

  const updateNumber = (
    key:
      | 'api_seconds'
      | 'resource_seconds'
      | 'flush_seconds'
      | 'cooldown_seconds'
      | 'limit_p95_ms'
      | 'failure_rate_threshold'
      | 'ai_failure_rate',
    raw: string,
  ) => {
    const n = Number(raw);
    if (Number.isFinite(n)) {
      setForm((prev) => (prev ? { ...prev, [key]: n } : prev));
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await adminApiService.savePerformanceSettings(form);
      setForm(res.config);
      adminToast.success('采集与告警设置已保存，将在后续业务周期生效。');
    } catch (e) {
      adminToast.error(e instanceof Error ? e.message : '保存失败');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>采集、留存与告警阈值</CardTitle>
          <CardDescription>
            只影响性能统计系统，不改变业务请求行为；保存需具备独立配置权限。
          </CardDescription>
        </div>
        <Button variant="primary" size="sm" loading={saving} onClick={() => void handleSave()}>
          <Save className="h-3.5 w-3.5" />
          保存设置
        </Button>
      </CardHeader>

      <CardContent className="space-y-5">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <FormField htmlFor="perf-api-sec" label="API 指标刷新秒数 (2-60)">
            <Input
              id="perf-api-sec"
              type="number"
              min={2}
              max={60}
              value={String(form.api_seconds)}
              onChange={(e) => updateNumber('api_seconds', e.target.value)}
            />
          </FormField>

          <FormField htmlFor="perf-res-sec" label="资源采样间隔秒数 (5-300)">
            <Input
              id="perf-res-sec"
              type="number"
              min={5}
              max={300}
              value={String(form.resource_seconds)}
              onChange={(e) => updateNumber('resource_seconds', e.target.value)}
            />
          </FormField>

          <FormField htmlFor="perf-flush-sec" label="聚合落库间隔秒数 (2-60)">
            <Input
              id="perf-flush-sec"
              type="number"
              min={2}
              max={60}
              value={String(form.flush_seconds)}
              onChange={(e) => updateNumber('flush_seconds', e.target.value)}
            />
          </FormField>

          <FormField htmlFor="perf-cooldown-sec" label="告警冷却秒数 (30-3600)">
            <Input
              id="perf-cooldown-sec"
              type="number"
              min={30}
              max={3600}
              value={String(form.cooldown_seconds)}
              onChange={(e) => updateNumber('cooldown_seconds', e.target.value)}
            />
          </FormField>

          <FormField htmlFor="perf-fail-rate" label="技术失败率告警阈值 (0-1)">
            <Input
              id="perf-fail-rate"
              type="number"
              step="any"
              min={0}
              max={100}
              value={String(form.failure_rate_threshold)}
              onChange={(e) => updateNumber('failure_rate_threshold', e.target.value)}
            />
          </FormField>

          <FormField htmlFor="perf-ai-fail-rate" label="AI 失败率告警阈值 (0-1)">
            <Input
              id="perf-ai-fail-rate"
              type="number"
              step="any"
              min={0}
              max={100}
              value={String(form.ai_failure_rate)}
              onChange={(e) => updateNumber('ai_failure_rate', e.target.value)}
            />
          </FormField>

          <FormField htmlFor="perf-limit-p95" label="前置限速 P95 阈值 ms (5-10000)">
            <Input
              id="perf-limit-p95"
              type="number"
              min={5}
              max={10000}
              value={String(form.limit_p95_ms)}
              onChange={(e) => updateNumber('limit_p95_ms', e.target.value)}
            />
          </FormField>
        </div>

        <div className="flex flex-wrap items-center gap-6 rounded-xl border border-[var(--a-border)] bg-[var(--a-surface-subtle)] px-4 py-3">
          <label className="flex cursor-pointer items-center gap-2.5 text-[13px] text-[var(--a-fg)]">
            <Switch
              checked={form.alert_enabled}
              onCheckedChange={(checked) => setForm({ ...form, alert_enabled: checked })}
              aria-label="启用站内告警"
            />
            <span>启用站内告警</span>
          </label>
          <label className="flex cursor-pointer items-center gap-2.5 text-[13px] text-[var(--a-fg)]">
            <Switch
              checked={form.external_alert}
              onCheckedChange={(checked) => setForm({ ...form, external_alert: checked })}
              aria-label="严重告警外发"
            />
            <span>严重告警外发（可选，默认关闭）</span>
          </label>
        </div>

        <Alert tone="info" title="留存量">
          1 分钟聚合保留 1 天，5 分钟聚合保留 7 天，小时聚合保留 90 天，日聚合保留 365 天。原始请求不保存，不在普通业务请求中同步写数据库。
        </Alert>
      </CardContent>
    </Card>
  );
};
