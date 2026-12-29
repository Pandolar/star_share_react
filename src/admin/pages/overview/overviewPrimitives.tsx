import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { cn } from '../../lib/cn';
import { SegmentedControl } from '../../components';
import { Badge, RollingNumber, Skeleton, VeynodeSpinner } from '../../ui';

export const fmt = (value: number | null | undefined, digits = 0): string =>
  value == null || Number.isNaN(value)
    ? '—'
    : new Intl.NumberFormat('zh-CN', {
        maximumFractionDigits: digits,
        minimumFractionDigits: 0,
      }).format(value);

export const pct = (value: number | null | undefined, digits = 2): string =>
  value == null || Number.isNaN(value) ? '—' : `${(value * 100).toFixed(digits)}%`;

export const ms = (value: number | null | undefined): string =>
  value == null || Number.isNaN(value)
    ? '—'
    : value >= 1000
      ? `${(value / 1000).toFixed(2)} s`
      : `${value.toFixed(value < 10 ? 1 : 0)} ms`;

export const bytes = (value: number | null | undefined): string => {
  if (value == null || Number.isNaN(value)) return '—';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let n = value;
  let i = 0;
  while (n >= 1024 && i < units.length - 1) {
    n /= 1024;
    i += 1;
  }
  return `${n.toFixed(i ? 1 : 0)} ${units[i]}`;
};

export const dateTime = (value?: string | null): string => {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return new Intl.DateTimeFormat('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
    timeZone: 'Asia/Shanghai',
  }).format(d);
};

export const currencyFmt = (value: number | null | undefined): string =>
  `¥${Number(value || 0).toLocaleString('zh-CN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

export function rangeSeconds(period: { start: string; end: string }): number {
  const diff = new Date(period.end).getTime() - new Date(period.start).getTime();
  return Math.max(1, diff / 1000);
}

export function formatUptime(seconds: number): string {
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  return d ? `${d} 天 ${h} 小时` : `${h} 小时 ${m} 分`;
}

export function loginLabel(provider: string): string {
  const labels: Record<string, string> = {
    password: '账号密码',
    wechat: '微信授权',
    qr: '扫码登录',
    admin: '管理员登录',
    distributor: '分销商登录',
    all: '全部',
  };
  return labels[provider] || provider;
}

export function formatExtra(extra?: Record<string, number>): string {
  if (!extra) return '';
  return Object.entries(extra)
    .filter(([k]) => !k.startsWith('_'))
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([k, v]) => (v > 0 ? `${k} ${fmt(v)}` : null))
    .filter(Boolean)
    .join(' · ');
}

export const OverviewCenterTabs: React.FC<{ active: 'performance' | 'operations' }> = ({
  active,
}) => {
  const navigate = useNavigate();
  return (
    <SegmentedControl
      ariaLabel="数据中心切换"
      value={active}
      items={[
        { key: 'performance', label: '性能数据中心' },
        { key: 'operations', label: '运营数据中心' },
      ]}
      onChange={(key) => {
        if (key === 'performance') navigate('/star-admin/overview/performance');
        if (key === 'operations') navigate('/star-admin/overview/operations');
      }}
    />
  );
};

export type KpiTone = 'neutral' | 'good' | 'warning' | 'bad' | 'accent';

export const KpiCard: React.FC<{
  label: string;
  value: React.ReactNode;
  detail?: React.ReactNode;
  tone?: KpiTone;
  icon?: React.ReactNode;
  className?: string;
}> = ({ label, value, detail, tone = 'neutral', icon, className }) => {
  const valueToneClass =
    tone === 'good'
      ? 'text-[var(--a-success)]'
      : tone === 'warning'
        ? 'text-[var(--a-warning)]'
        : tone === 'bad'
          ? 'text-[var(--a-danger)]'
          : tone === 'accent'
            ? 'text-[var(--a-primary-text)]'
            : 'text-[var(--a-fg)]';

  return (
    <div
      className={cn(
        'flex min-w-0 flex-col justify-between rounded-xl border border-[var(--a-border)] bg-[var(--a-surface)] px-4 py-3.5 transition-colors hover:border-[var(--a-border-strong)]',
        className,
      )}
    >
      <div className="flex items-center justify-between gap-2 text-xs font-medium text-[var(--a-fg-muted)]">
        <span className="truncate">{label}</span>
        {icon && <span className="shrink-0 text-[var(--a-fg-subtle)]">{icon}</span>}
      </div>
      <div className={cn('mt-2 truncate text-[23px] font-bold tracking-[-0.02em] tabular-nums', valueToneClass)}>
        {typeof value === 'string' || typeof value === 'number' ? (
          <RollingNumber value={value} />
        ) : (
          value
        )}
      </div>
      {detail && (
        <div className="mt-1.5 text-[12px] leading-snug text-[var(--a-fg-muted)]">{detail}</div>
      )}
    </div>
  );
};

export const MethodBadge: React.FC<{ method: string }> = ({ method }) => {
  const upper = (method || '').toUpperCase();
  const tone =
    upper === 'GET'
      ? 'primary'
      : upper === 'POST'
        ? 'success'
        : upper === 'PUT' || upper === 'PATCH'
          ? 'warning'
          : upper === 'DELETE'
            ? 'danger'
            : 'neutral';
  return (
    <Badge
      tone={tone}
      className="w-[46px] justify-center px-0 font-mono text-[10.5px] uppercase tracking-wide"
    >
      {upper || 'REQ'}
    </Badge>
  );
};

const prefersReducedMotion = (): boolean =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Veynode calibrated chart fills (vibrant & accessible on both light and dark surfaces). */
export const CHART_PALETTE = [
  '#2563eb', // Cobalt Blue
  '#10b981', // Crisp Emerald
  '#f59e0b', // Warm Amber
  '#8b5cf6', // Soft Violet
  '#06b6d4', // Clean Cyan
  '#f43f5e', // Modern Rose
  '#6366f1', // Indigo
  '#14b8a6', // Teal
];

const ChartRefreshingPill: React.FC = () => (
  <div
    role="status"
    aria-label="图表数据更新中"
    className="a-pending-enter pointer-events-none absolute right-2 top-2 z-20 flex h-7 w-7 items-center justify-center rounded-full border border-[var(--a-border-strong)] bg-[var(--a-surface-elevated)] text-[var(--a-fg-muted)] shadow-sm"
  >
    <VeynodeSpinner className="size-3.5" aria-hidden="true" />
  </div>
);

export interface AreaPoint {
  label: string;
  tooltipLabel?: string;
  value: number | null;
}

interface AreaTooltipProps {
  active?: boolean;
  payload?: Array<{
    value?: number;
    payload?: { tooltipLabel?: string; label?: string };
  }>;
  seriesName: string;
  color: string;
  avg: number | null;
  valueFormatter: (value: number) => string;
}

const VeynodeAreaTooltip: React.FC<AreaTooltipProps> = ({
  active,
  payload,
  seriesName,
  color,
  avg,
  valueFormatter,
}) => {
  if (!active || !payload?.length) return null;
  const entry = payload[0];
  const val = Number(entry.value ?? 0);
  const title = entry.payload?.tooltipLabel || entry.payload?.label || '';
  const deltaRatio = avg && avg > 0 ? (val - avg) / avg : null;

  return (
    <div
      className="min-w-[172px] rounded-xl border border-[var(--a-border-strong)] px-3.5 py-2.5 text-xs shadow-[var(--a-shadow-float)]"
      style={{ backgroundColor: 'var(--a-surface-elevated)' }}
    >
      <div className="mb-1.5 text-[12px] font-semibold tabular-nums text-[var(--a-fg)]">
        {title}
      </div>
      <div className="flex items-center justify-between gap-5 text-[12.5px]">
        <span className="inline-flex items-center gap-1.5 font-medium text-[var(--a-fg-muted)]">
          <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: color }} />
          <span>{seriesName}</span>
        </span>
        <span className="text-[14px] font-bold tabular-nums text-[var(--a-fg)]">
          {valueFormatter(val)}
        </span>
      </div>
      {deltaRatio !== null && Math.abs(deltaRatio) >= 0.005 && (
        <div className="mt-1.5 flex items-center justify-between gap-4 border-t border-[var(--a-border)] pt-1.5 text-[12px] tabular-nums">
          <span className="text-[var(--a-fg-muted)]">较均值</span>
          <span
            className={cn(
              'font-semibold',
              deltaRatio >= 0 ? 'text-[var(--a-primary-text)]' : 'text-[var(--a-fg-muted)]',
            )}
          >
            {deltaRatio >= 0 ? '+' : ''}
            {(deltaRatio * 100).toFixed(1)}%
          </span>
        </div>
      )}
    </div>
  );
};

export const OverviewAreaChart: React.FC<{
  points: AreaPoint[];
  seriesName?: string;
  color?: string;
  height?: number;
  loading?: boolean;
  showSummary?: boolean;
  emptyText?: string;
  valueFormatter?: (value: number) => string;
  axisValueFormatter?: (value: number) => string;
}> = ({
  points,
  seriesName = '数值',
  color = 'var(--a-primary)',
  height = 220,
  loading = false,
  showSummary = true,
  emptyText = '所选时段暂无采集数据',
  valueFormatter = (v) => fmt(v, 2),
  axisValueFormatter = (v) => fmt(v, 0),
}) => {
  const gradId = React.useId().replace(/:/g, '');
  const animate = !prefersReducedMotion();

  const validData = useMemo(
    () =>
      points
        .filter((p) => p.value != null && Number.isFinite(p.value))
        .map((p) => ({
          label: p.label,
          tooltipLabel: p.tooltipLabel || p.label,
          value: Number(p.value),
        })),
    [points],
  );

  const stats = useMemo(() => {
    if (validData.length === 0) return null;
    let peak = validData[0].value;
    let sum = 0;
    for (const pt of validData) {
      if (pt.value > peak) peak = pt.value;
      sum += pt.value;
    }
    return {
      peak,
      avg: sum / validData.length,
      latest: validData[validData.length - 1].value,
    };
  }, [validData]);

  // Initial loading state: animated chart skeleton + Veynode Spinner
  if (loading && validData.length === 0) {
    return (
      <div
        role="status"
        aria-label="图表加载中"
        style={{ height: showSummary ? height + 28 : height }}
        className="relative flex flex-col justify-end overflow-hidden rounded-xl border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-4"
      >
        <div className="flex h-full items-end gap-2.5 pt-6 opacity-75">
          {[32, 54, 46, 72, 60, 84, 58, 76, 66, 90, 64, 52].map((pctHeight, idx) => (
            <Skeleton key={idx} className="flex-1 rounded-t-md" style={{ height: `${pctHeight}%` }} />
          ))}
        </div>
        <div className="a-pending-enter pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--a-border-strong)] bg-[var(--a-surface-elevated)] text-[var(--a-fg-muted)] shadow-sm">
            <VeynodeSpinner className="size-4" aria-hidden="true" />
          </div>
        </div>
      </div>
    );
  }

  if (validData.length === 0) {
    return (
      <div
        style={{ height }}
        className="flex items-center justify-center rounded-xl border border-dashed border-[var(--a-border)] bg-[var(--a-surface-subtle)] px-4 text-center text-xs text-[var(--a-fg-muted)]"
      >
        {emptyText}
      </div>
    );
  }

  return (
    <div className="relative w-full min-w-0">
      {loading && <ChartRefreshingPill />}

      {showSummary && stats && (
        <div className="mb-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-[var(--a-fg-muted)]">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: color }} />
            <span>最新</span>
            <strong className="font-semibold tabular-nums text-[var(--a-fg)]">
              {valueFormatter(stats.latest)}
            </strong>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span>峰值</span>
            <strong className="font-semibold tabular-nums text-[var(--a-fg)]">
              {valueFormatter(stats.peak)}
            </strong>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block w-3 border-t border-dashed border-[var(--a-fg-subtle)]" />
            <span>均值</span>
            <strong className="font-semibold tabular-nums text-[var(--a-fg)]">
              {valueFormatter(stats.avg)}
            </strong>
          </span>
        </div>
      )}

      <div style={{ height }} className="w-full min-w-0">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={validData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
            <defs>
              <linearGradient id={`area-${gradId}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={color} stopOpacity={0.24} />
                <stop offset="65%" stopColor={color} stopOpacity={0.06} />
                <stop offset="100%" stopColor={color} stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--a-border)" vertical={false} />
            <XAxis
              dataKey="label"
              tick={{ fontSize: 11.5, fill: 'var(--a-fg-muted)' }}
              axisLine={{ stroke: 'var(--a-border)' }}
              tickLine={false}
              minTickGap={48}
              padding={{ left: 6, right: 6 }}
            />
            <YAxis
              tick={{ fontSize: 11.5, fill: 'var(--a-fg-muted)' }}
              axisLine={false}
              tickLine={false}
              width={56}
              tickFormatter={(v) => axisValueFormatter(Number(v))}
            />
            {stats && validData.length >= 2 && (
              <ReferenceLine
                y={stats.avg}
                stroke="var(--a-fg-muted)"
                strokeDasharray="4 4"
                strokeOpacity={0.5}
              />
            )}
            <RechartsTooltip
              wrapperStyle={{ zIndex: 40, pointerEvents: 'none', outline: 'none' }}
              cursor={{ stroke: 'var(--a-border-strong)', strokeWidth: 1.25, strokeDasharray: '3 3' }}
              content={
                <VeynodeAreaTooltip
                  seriesName={seriesName}
                  color={color}
                  avg={stats?.avg ?? null}
                  valueFormatter={valueFormatter}
                />
              }
            />
            <Area
              key={`${seriesName}-${color}`}
              type="monotone"
              dataKey="value"
              name={seriesName}
              stroke={color}
              strokeWidth={2.25}
              fill={`url(#area-${gradId})`}
              activeDot={{
                r: 5,
                strokeWidth: 2.5,
                stroke: 'var(--a-surface)',
                fill: color,
              }}
              isAnimationActive={animate}
              animationDuration={560}
              animationEasing="ease-out"
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
};

export interface DistributionItem {
  key?: string;
  label: string;
  value: number;
  color?: string;
}

/**
 * Mainstream Recharts Interactive Donut Chart with radial sweep animation,
 * live center total/hover percentage readout, and interactive synchronized legend.
 */
export const OverviewDonutChart: React.FC<{
  items: DistributionItem[];
  totalLabel?: string;
  valueFormatter?: (value: number) => string;
  emptyText?: string;
  loading?: boolean;
  height?: number;
}> = ({
  items,
  totalLabel = '总计',
  valueFormatter = (v) => fmt(v, 0),
  emptyText = '暂无分布数据',
  loading = false,
  height = 200,
}) => {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const animate = !prefersReducedMotion();

  const normalized = useMemo(
    () =>
      items
        .filter((item) => item.value > 0)
        .map((item, idx) => ({
          key: item.key || item.label,
          label: item.label,
          value: item.value,
          fill: item.color || CHART_PALETTE[idx % CHART_PALETTE.length],
        })),
    [items],
  );
  const total = useMemo(() => normalized.reduce((sum, item) => sum + item.value, 0), [normalized]);

  if (loading && normalized.length === 0) {
    return (
      <div
        role="status"
        aria-label="分布图表加载中"
        style={{ height }}
        className="relative flex items-center gap-6 px-2"
      >
        <div className="relative flex h-36 w-36 shrink-0 items-center justify-center">
          <Skeleton className="h-36 w-36 rounded-full" />
          <div className="absolute h-20 w-20 rounded-full bg-[var(--a-surface)]" />
          <VeynodeSpinner className="a-pending-enter absolute size-4 text-[var(--a-fg-muted)]" aria-hidden="true" />
        </div>
        <div className="flex-1 space-y-2.5">
          {[78, 62, 50, 40].map((w, i) => (
            <Skeleton key={i} className="h-3 rounded-full" style={{ width: `${w}%` }} />
          ))}
        </div>
      </div>
    );
  }

  if (!total) {
    return (
      <div
        style={{ height: Math.min(height, 140) }}
        className="flex items-center justify-center rounded-xl border border-dashed border-[var(--a-border)] bg-[var(--a-surface-subtle)] px-4 text-xs text-[var(--a-fg-muted)]"
      >
        {emptyText}
      </div>
    );
  }

  const hovered = activeIndex !== null ? normalized[activeIndex] : null;
  const centerPrimary = hovered ? pct(hovered.value / total, 1) : valueFormatter(total);
  const centerSecondary = hovered ? hovered.label : totalLabel;
  const centerHint = hovered ? valueFormatter(hovered.value) : null;
  const donutSize = Math.min(height, 176);

  return (
    <div className="relative grid grid-cols-1 items-center gap-5 sm:grid-cols-[176px_minmax(0,1fr)] sm:gap-7">
      {loading && <ChartRefreshingPill />}

      <div className="relative mx-auto w-[176px] shrink-0" style={{ height: donutSize }}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={normalized}
              dataKey="value"
              nameKey="label"
              cx="50%"
              cy="50%"
              startAngle={90}
              endAngle={-270}
              innerRadius="66%"
              outerRadius="90%"
              paddingAngle={normalized.length > 1 ? 2.5 : 0}
              cornerRadius={4}
              stroke="none"
              isAnimationActive={animate}
              animationDuration={620}
              animationEasing="ease-out"
              onMouseEnter={(_, idx) => setActiveIndex(idx)}
              onMouseLeave={() => setActiveIndex(null)}
            >
              {normalized.map((entry, idx) => (
                <Cell
                  key={entry.key}
                  fill={entry.fill}
                  opacity={activeIndex === null || activeIndex === idx ? 1 : 0.3}
                  style={{ transition: 'opacity 160ms ease', cursor: 'pointer' }}
                />
              ))}
            </Pie>
          </PieChart>
        </ResponsiveContainer>

        {/* Live Center Readout */}
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-6 text-center">
          <span className="max-w-full truncate text-[18px] font-bold leading-tight tracking-[-0.02em] tabular-nums text-[var(--a-fg)]">
            {centerPrimary}
          </span>
          <span className="mt-0.5 max-w-full truncate text-[11.5px] font-medium text-[var(--a-fg-muted)]">
            {centerSecondary}
          </span>
          {centerHint && (
            <span className="mt-0.5 max-w-full truncate text-[11px] tabular-nums text-[var(--a-fg-subtle)]">
              {centerHint}
            </span>
          )}
        </div>
      </div>

      {/* Synchronized Interactive Proportion Legend */}
      <div className="min-w-0 space-y-1.5">
        {normalized.map((entry, idx) => {
          const share = entry.value / total;
          const isActive = activeIndex === idx;
          const isDimmed = activeIndex !== null && !isActive;
          return (
            <div
              key={entry.key}
              onMouseEnter={() => setActiveIndex(idx)}
              onMouseLeave={() => setActiveIndex(null)}
              className={cn(
                'cursor-default rounded-lg px-2.5 py-2 transition-all duration-150',
                isActive ? 'bg-[var(--a-surface-subtle)]' : 'hover:bg-[var(--a-surface-subtle)]',
                isDimmed && 'opacity-45',
              )}
            >
              <div className="flex items-center justify-between gap-3 text-[13px]">
                <span className="flex min-w-0 items-center gap-2">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: entry.fill }}
                  />
                  <span className="truncate font-medium text-[var(--a-fg)]">{entry.label}</span>
                </span>
                <span className="flex shrink-0 items-baseline gap-2 tabular-nums">
                  <strong className="font-semibold text-[var(--a-fg)]">
                    {valueFormatter(entry.value)}
                  </strong>
                  <span className="w-[44px] text-right text-xs font-medium text-[var(--a-fg-muted)]">
                    {pct(share, 1)}
                  </span>
                </span>
              </div>
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--a-surface-active)]">
                <div
                  className="h-full rounded-full transition-all duration-300 ease-out"
                  style={{
                    width: `${Math.max(share * 100, 1.5)}%`,
                    backgroundColor: entry.fill,
                  }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

interface BarTooltipProps {
  active?: boolean;
  payload?: Array<{
    value?: number;
    payload?: { label: string; fill: string; share: number };
  }>;
  valueFormatter: (value: number) => string;
}

const VeynodeBarTooltip: React.FC<BarTooltipProps> = ({ active, payload, valueFormatter }) => {
  if (!active || !payload?.length) return null;
  const entry = payload[0];
  const row = entry.payload;
  if (!row) return null;
  return (
    <div
      className="min-w-[152px] rounded-xl border border-[var(--a-border-strong)] px-3.5 py-2.5 text-xs shadow-[var(--a-shadow-float)]"
      style={{ backgroundColor: 'var(--a-surface-elevated)' }}
    >
      <div className="flex items-center gap-2 text-[12.5px] font-semibold text-[var(--a-fg)]">
        <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: row.fill }} />
        <span>{row.label}</span>
      </div>
      <div className="mt-1.5 flex items-baseline justify-between gap-4 tabular-nums">
        <strong className="text-[14px] font-bold text-[var(--a-fg)]">
          {valueFormatter(Number(entry.value ?? 0))}
        </strong>
        <span className="text-[12px] font-medium text-[var(--a-fg-muted)]">
          占比 {pct(row.share, 1)}
        </span>
      </div>
    </div>
  );
};

/**
 * Mainstream Recharts Animated Horizontal Bar Chart for ranked distributions.
 */
export const OverviewBarChart: React.FC<{
  items: DistributionItem[];
  emptyText?: string;
  barColor?: string;
  loading?: boolean;
  valueFormatter?: (value: number) => string;
}> = ({
  items,
  emptyText = '暂无分布数据',
  barColor,
  loading = false,
  valueFormatter = (v) => fmt(v, 0),
}) => {
  const animate = !prefersReducedMotion();
  const total = useMemo(() => items.reduce((sum, item) => sum + item.value, 0), [items]);
  const chartData = useMemo(
    () =>
      items.map((item, idx) => ({
        key: item.key || item.label,
        label: item.label,
        value: item.value,
        share: total > 0 ? item.value / total : 0,
        fill: item.color || barColor || CHART_PALETTE[idx % CHART_PALETTE.length],
      })),
    [barColor, items, total],
  );

  if (loading && !total) {
    return (
      <div role="status" aria-label="分布图表加载中" className="relative space-y-3 py-2">
        {[86, 68, 52, 38].map((w, idx) => (
          <div key={idx} className="flex items-center gap-3">
            <Skeleton className="h-3 w-24 shrink-0 rounded-full" />
            <Skeleton className="h-5 rounded-md" style={{ width: `${w}%` }} />
          </div>
        ))}
      </div>
    );
  }

  if (!total) {
    return (
      <div className="flex h-28 items-center justify-center rounded-xl border border-dashed border-[var(--a-border)] bg-[var(--a-surface-subtle)] px-4 text-xs text-[var(--a-fg-muted)]">
        {emptyText}
      </div>
    );
  }

  const height = Math.max(140, chartData.length * 36 + 12);

  return (
    <div className="relative w-full min-w-0">
      {loading && <ChartRefreshingPill />}
      <div style={{ height }} className="w-full min-w-0">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={chartData}
            layout="vertical"
            margin={{ top: 4, right: 16, left: 4, bottom: 4 }}
            barCategoryGap="24%"
          >
            <CartesianGrid strokeDasharray="3 3" stroke="var(--a-border)" horizontal={false} />
            <XAxis
              type="number"
              hide
            />
            <YAxis
              type="category"
              dataKey="label"
              width={118}
              axisLine={false}
              tickLine={false}
              tick={{ fontSize: 12, fill: 'var(--a-fg)', fontWeight: 500 }}
              tickFormatter={(label: string) => (label.length > 14 ? `${label.slice(0, 14)}…` : label)}
            />
            <RechartsTooltip
              wrapperStyle={{ zIndex: 40, pointerEvents: 'none', outline: 'none' }}
              cursor={{ fill: 'var(--a-surface-hover)', radius: 6 }}
              content={<VeynodeBarTooltip valueFormatter={valueFormatter} />}
            />
            <Bar
              dataKey="value"
              radius={[0, 6, 6, 0]}
              barSize={16}
              background={{ fill: 'var(--a-surface-subtle)', radius: 6 }}
              isAnimationActive={animate}
              animationDuration={540}
              animationEasing="ease-out"
            >
              {chartData.map((entry) => (
                <Cell key={entry.key} fill={entry.fill} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
};

/** Backwards-compatible alias backed by Recharts OverviewBarChart. */
export const BarDistributionList = OverviewBarChart;

export const RetentionGrid: React.FC<{
  retention: Record<string, { rate: number | null; cohort: number }>;
  formatKey?: (key: string) => string;
}> = ({ retention, formatKey = (k) => k.toUpperCase() }) => (
  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
    {Object.entries(retention).map(([key, item]) => (
      <div
        key={key}
        className="rounded-xl border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-3.5"
      >
        <div className="text-xs font-medium text-[var(--a-fg-muted)]">{formatKey(key)}</div>
        <div className="mt-1.5 text-xl font-bold tabular-nums text-[var(--a-fg)]">
          {item.rate == null ? '—' : <RollingNumber value={pct(item.rate, 1)} />}
        </div>
        <div className="mt-1 text-xs tabular-nums text-[var(--a-fg-subtle)]">
          样本 {fmt(item.cohort)} 人
        </div>
      </div>
    ))}
  </div>
);
