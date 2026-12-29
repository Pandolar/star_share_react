import React, { useMemo, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import dayjs from 'dayjs';
import {
  Activity,
  BadgeDollarSign,
  CircleDollarSign,
  CreditCard,
  Gift,
  PackageCheck,
  RefreshCw,
  RotateCcw,
  ShoppingCart,
  Target,
  UserPlus,
  Users,
} from 'lucide-react';
import adminApiService from '../../../services/adminApi';
import type {
  DashboardData,
  DashboardPackagePerformance,
  DashboardQueryParams,
  DashboardSummary,
  DashboardTrendPoint,
} from '../../../types/admin';
import {
  CardsSkeleton,
  DataTable,
  ErrorState,
  FormField,
  SegmentedControl,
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  SimpleTooltip,
} from '../../ui';
import {
  currencyFmt,
  fmt,
  KpiCard,
  OverviewAreaChart,
  OverviewDonutChart,
} from './overviewPrimitives';

type MetricKey = keyof Pick<
  DashboardTrendPoint,
  | 'new_users'
  | 'paid_orders'
  | 'revenue'
  | 'paid_users'
  | 'first_paid_users'
  | 'package_grants'
  | 'cdk_redemptions'
  | 'average_order_value'
>;

interface ChartMetric {
  key: MetricKey;
  label: string;
  shortLabel: string;
  color: string;
  format: 'integer' | 'currency';
}

const CHART_METRICS: ChartMetric[] = [
  { key: 'revenue', label: '现金收入', shortLabel: '收入', color: '#10b981', format: 'currency' },
  { key: 'paid_orders', label: '支付订单', shortLabel: '订单', color: '#f59e0b', format: 'integer' },
  { key: 'new_users', label: '新增用户', shortLabel: '新增', color: '#2563eb', format: 'integer' },
  { key: 'paid_users', label: '付费用户', shortLabel: '付费用户', color: '#8b5cf6', format: 'integer' },
  { key: 'first_paid_users', label: '首次付费用户', shortLabel: '首购', color: '#f43f5e', format: 'integer' },
  { key: 'package_grants', label: '套餐发放', shortLabel: '套餐', color: '#6366f1', format: 'integer' },
  { key: 'cdk_redemptions', label: 'CDK兑换', shortLabel: '兑换', color: '#0ea5e9', format: 'integer' },
  { key: 'average_order_value', label: '客单价', shortLabel: '客单价', color: '#14b8a6', format: 'currency' },
];

const ORDER_STATUS_ORDER: Record<string, number> = {
  paid: 0,
  pending: 1,
  failed: 2,
};

const ORDER_STATUS_COLORS: Record<string, string> = {
  paid: '#10b981',
  pending: '#f59e0b',
  failed: '#ef4444',
};

const ACQUISITION_SOURCE_COLORS: Record<string, string> = {
  purchase: '#2563eb',
  exchange: '#8b5cf6',
  other: '#14b8a6',
};

const SUMMARY_METRICS: Array<{
  key: keyof DashboardSummary;
  label: string;
  icon: React.ReactNode;
  format: 'integer' | 'currency' | 'percent';
  description: string;
}> = [
  { key: 'revenue', label: '现金收入', icon: <CircleDollarSign className="h-4 w-4" />, format: 'currency', description: '排除CDK兑换等非现金订单' },
  { key: 'paid_orders', label: '支付订单', icon: <ShoppingCart className="h-4 w-4" />, format: 'integer', description: '筛选周期内成功现金支付' },
  { key: 'new_users', label: '新增用户', icon: <UserPlus className="h-4 w-4" />, format: 'integer', description: '筛选周期内注册用户' },
  { key: 'paid_users', label: '付费用户', icon: <Users className="h-4 w-4" />, format: 'integer', description: '成功现金支付去重用户' },
  { key: 'first_paid_users', label: '首次付费用户', icon: <Target className="h-4 w-4" />, format: 'integer', description: '首次现金支付发生在周期内' },
  { key: 'average_order_value', label: '客单价', icon: <BadgeDollarSign className="h-4 w-4" />, format: 'currency', description: '现金收入 / 支付订单' },
  { key: 'payment_success_rate', label: '支付成功率', icon: <CreditCard className="h-4 w-4" />, format: 'percent', description: '成功订单 / 周期内创建订单' },
  { key: 'new_user_paid_conversion', label: '新增付费转化', icon: <Activity className="h-4 w-4" />, format: 'percent', description: '周期新增用户中截至期末已付费比例' },
  { key: 'arppu', label: '付费用户贡献', icon: <CircleDollarSign className="h-4 w-4" />, format: 'currency', description: '现金收入 / 付费用户' },
  { key: 'repeat_purchase_rate', label: '复购用户率', icon: <RotateCcw className="h-4 w-4" />, format: 'percent', description: '周期内支付两次及以上用户占比' },
  { key: 'package_grants', label: '套餐发放', icon: <PackageCheck className="h-4 w-4" />, format: 'integer', description: '购买、兑换与其他来源合计' },
  { key: 'cdk_redemptions', label: 'CDK兑换', icon: <Gift className="h-4 w-4" />, format: 'integer', description: '周期内成功兑换数量' },
];

const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

const formatMetric = (value: number | undefined, format: 'integer' | 'currency' | 'percent') => {
  if (format === 'currency') return currencyFmt(value);
  if (format === 'percent') return `${(Number(value || 0) * 100).toFixed(1)}%`;
  return fmt(Number(value || 0));
};

const compareChange = (current: number, previous: number) => {
  if (!previous) {
    return current
      ? { label: '上期为 0', className: 'text-[var(--a-primary-text)]' }
      : { label: '与上期持平', className: 'text-[var(--a-fg-subtle)]' };
  }
  const rate = (current - previous) / Math.abs(previous);
  const prefix = rate > 0 ? '+' : '';
  return {
    label: `较上期 ${prefix}${(rate * 100).toFixed(1)}%`,
    className:
      rate > 0
        ? 'text-[var(--a-success)]'
        : rate < 0
          ? 'text-[var(--a-danger)]'
          : 'text-[var(--a-fg-subtle)]',
  };
};

export const BusinessOverviewTab: React.FC = () => {
  const defaultDate = useMemo(() => dayjs().format('YYYY-MM-DD'), []);
  const [filters, setFilters] = useState<DashboardQueryParams>({
    start_date: defaultDate,
    end_date: defaultDate,
    granularity: 'auto',
    user_status: 'all',
  });
  const [appliedFilters, setAppliedFilters] = useState<DashboardQueryParams>(filters);
  const [metricKey, setMetricKey] = useState<MetricKey>('revenue');

  const { data, isLoading, isFetching, error, refetch } = useQuery<DashboardData>({
    queryKey: ['admin', 'overview', 'business-dashboard', appliedFilters],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const response = await adminApiService.getDashboard(appliedFilters);
      if (response.code !== 20000 || !response.data) {
        throw new Error(response.msg || '获取运营总览失败');
      }
      return response.data;
    },
  });

  const activeMetric = CHART_METRICS.find((m) => m.key === metricKey) || CHART_METRICS[0];
  const periodLabel = data
    ? `${data.period.start_date} 至 ${data.period.end_date}`
    : `${appliedFilters.start_date} 至 ${appliedFilters.end_date}`;
  const previousLabel = data
    ? `${data.period.previous_start_date} 至 ${data.period.previous_end_date}`
    : '—';

  const applyFilters = () => {
    const start = dayjs(filters.start_date);
    const end = dayjs(filters.end_date);
    if (!start.isValid() || !end.isValid()) {
      adminToast.warning('请选择有效的开始和结束日期');
      return;
    }
    if (start.isAfter(end)) {
      adminToast.warning('开始日期不能晚于结束日期');
      return;
    }
    const days = end.diff(start, 'day') + 1;
    if (days > 366) {
      adminToast.warning('单次统计范围不能超过 366 天');
      return;
    }
    if (filters.granularity === 'hour' && days > 14) {
      adminToast.warning('按小时统计最多选择 14 天');
      return;
    }
    setAppliedFilters({ ...filters });
  };

  const setPreset = (days: number) => {
    const now = dayjs();
    const next: DashboardQueryParams = {
      ...filters,
      start_date: now.subtract(days - 1, 'day').format('YYYY-MM-DD'),
      end_date: now.format('YYYY-MM-DD'),
      granularity: days === 1 ? 'hour' : 'day',
    };
    setFilters(next);
    setAppliedFilters(next);
  };

  const resetFilters = () => {
    const now = dayjs().format('YYYY-MM-DD');
    const next: DashboardQueryParams = {
      start_date: now,
      end_date: now,
      granularity: 'auto',
      user_status: 'all',
      package_id: undefined,
    };
    setFilters(next);
    setAppliedFilters(next);
  };

  const packageColumns = useMemo<ColumnDef<DashboardPackagePerformance, unknown>[]>(
    () => [
      {
        accessorKey: 'package_name',
        header: '套餐',
        cell: ({ row }) => {
          const item = row.original;
          return (
            <div>
              <div className="font-medium text-[var(--a-fg)]">{item.package_name}</div>
              <div className="text-xs text-[var(--a-fg-muted)]">
                {item.category} · {item.level} · ID #{item.package_id}
              </div>
            </div>
          );
        },
      },
      {
        accessorKey: 'paid_orders',
        header: '支付订单',
        meta: { align: 'right' } as AdminColumnMeta,
        cell: ({ row }) => fmt(row.original.paid_orders),
      },
      {
        accessorKey: 'revenue',
        header: '现金收入',
        meta: { align: 'right' } as AdminColumnMeta,
        cell: ({ row }) => (
          <span className="font-medium text-[var(--a-success)]">
            {currencyFmt(row.original.revenue)}
          </span>
        ),
      },
      {
        accessorKey: 'average_order_value',
        header: '客单价',
        meta: { align: 'right' } as AdminColumnMeta,
        cell: ({ row }) => currencyFmt(row.original.average_order_value),
      },
    ],
    [],
  );

  const inventoryItems = useMemo(
    () =>
      data
        ? [
            {
              label: '总用户',
              value: data.inventory.total_users,
              detail: `正常 ${fmt(data.inventory.active_users)} · 禁用 ${fmt(data.inventory.disabled_users)}`,
            },
            {
              label: '有效套餐用户',
              value: data.inventory.active_package_users,
              detail: `有效记录 ${fmt(data.inventory.active_package_records)}`,
            },
            {
              label: '冻结套餐记录',
              value: data.inventory.frozen_package_records,
              detail: '需关注即将恢复或人工处理',
            },
            {
              label: '待支付订单',
              value: data.inventory.pending_orders,
              detail: '当前未完成现金订单',
            },
            {
              label: '未使用 CDK',
              value: data.inventory.unused_cdks,
              detail: `停用 ${fmt(data.inventory.disabled_cdks)}`,
            },
            {
              label: '在售套餐',
              value: data.inventory.packages_on_sale,
              detail: '当前可购买套餐',
            },
          ]
        : [],
    [data],
  );

  const granularity = data?.period.granularity || 'day';
  const trendPoints = useMemo(
    () =>
      (data?.trend || []).map((pt) => {
        const d = dayjs(pt.bucket);
        const wd = WEEKDAYS[d.day()] || '';
        return {
          label: granularity === 'hour' ? d.format('MM-DD HH:mm') : d.format('MM-DD'),
          tooltipLabel:
            granularity === 'hour'
              ? d.format('YYYY-MM-DD HH:mm')
              : `${d.format('YYYY-MM-DD')} ${wd}`,
          value: Number(pt[activeMetric.key] || 0),
        };
      }),
    [data?.trend, activeMetric.key, granularity],
  );

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader>
          <div>
            <CardTitle>运营筛选器</CardTitle>
            <CardDescription>默认展示今天；支持最长 366 天，小时粒度最多 14 天。</CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {data?.meta.generated_at && (
              <Badge tone="neutral">
                更新于 {dayjs(data.meta.generated_at).format('MM-DD HH:mm:ss')}
              </Badge>
            )}
            <Button variant="outline" size="xs" loading={isFetching} onClick={() => void refetch()}>
              <RefreshCw className="h-3.5 w-3.5" />
              刷新
            </Button>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <Button size="xs" variant="secondary" onClick={() => setPreset(1)}>
              今天
            </Button>
            <Button size="xs" variant="secondary" onClick={() => setPreset(7)}>
              近 7 天
            </Button>
            <Button size="xs" variant="secondary" onClick={() => setPreset(30)}>
              近 30 天
            </Button>
            <Button size="xs" variant="secondary" onClick={() => setPreset(90)}>
              近 90 天
            </Button>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
            <FormField htmlFor="biz-start-date" label="开始日期">
              <Input
                id="biz-start-date"
                type="date"
                value={filters.start_date || ''}
                onChange={(e) =>
                  setFilters((curr) => ({ ...curr, start_date: e.target.value }))
                }
              />
            </FormField>

            <FormField htmlFor="biz-end-date" label="结束日期">
              <Input
                id="biz-end-date"
                type="date"
                value={filters.end_date || ''}
                onChange={(e) =>
                  setFilters((curr) => ({ ...curr, end_date: e.target.value }))
                }
              />
            </FormField>

            <FormField label="时间粒度">
              <Select
                value={filters.granularity || 'auto'}
                onValueChange={(v) =>
                  setFilters((curr) => ({
                    ...curr,
                    granularity: v as DashboardQueryParams['granularity'],
                  }))
                }
              >
                <SelectTrigger aria-label="时间粒度">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="auto">自动</SelectItem>
                  <SelectItem value="hour">按小时</SelectItem>
                  <SelectItem value="day">按天</SelectItem>
                </SelectContent>
              </Select>
            </FormField>

            <FormField label="新增用户状态">
              <Select
                value={filters.user_status || 'all'}
                onValueChange={(v) =>
                  setFilters((curr) => ({
                    ...curr,
                    user_status: v as DashboardQueryParams['user_status'],
                  }))
                }
              >
                <SelectTrigger aria-label="新增用户状态">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">全部用户</SelectItem>
                  <SelectItem value="active">仅正常账号</SelectItem>
                  <SelectItem value="disabled">仅禁用账号</SelectItem>
                </SelectContent>
              </Select>
            </FormField>

            <FormField label="套餐范围">
              <Select
                value={filters.package_id ? String(filters.package_id) : 'all'}
                onValueChange={(v) =>
                  setFilters((curr) => ({
                    ...curr,
                    package_id: v === 'all' ? undefined : Number(v),
                  }))
                }
              >
                <SelectTrigger aria-label="套餐范围">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">全部套餐</SelectItem>
                  {(data?.package_options || []).map((item) => (
                    <SelectItem key={item.id} value={String(item.id)}>
                      {item.package_name} · {item.category}/{item.level}
                      {item.status === 0 ? '（已下架）' : ''}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>

            <div className="flex items-end gap-2">
              <Button variant="primary" size="sm" className="flex-1" onClick={applyFilters}>
                应用
              </Button>
              <SimpleTooltip content="恢复今天默认筛选">
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="重置运营筛选"
                  onClick={resetFilters}
                >
                  <RotateCcw className="h-4 w-4" />
                </Button>
              </SimpleTooltip>
            </div>
          </div>

          {data?.period.package_id && (
            <Alert tone="info" title="套餐筛选说明">
              {data.meta.package_filter_note}
            </Alert>
          )}
        </CardContent>
      </Card>

      {error ? (
        <ErrorState
          message={error instanceof Error ? error.message : '获取运营总览失败'}
          onRetry={() => void refetch()}
        />
      ) : isLoading && !data ? (
        <CardsSkeleton rows={5} />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-sm font-semibold text-[var(--a-fg)]">本期：{periodLabel}</p>
              <p className="text-xs text-[var(--a-fg-muted)]">自动对比上期：{previousLabel}</p>
            </div>
            <Badge tone="primary">{granularity === 'hour' ? '小时粒度' : '日粒度'}</Badge>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {SUMMARY_METRICS.map((metric) => {
              const current = Number(data?.summary[metric.key] || 0);
              const previous = Number(data?.previous_summary[metric.key] || 0);
              const change = compareChange(current, previous);
              return (
                <KpiCard
                  key={metric.key}
                  label={metric.label}
                  value={formatMetric(current, metric.format)}
                  icon={metric.icon}
                  detail={
                    <>
                      <span>{metric.description}</span>
                      {' · '}
                      <span className={change.className}>{change.label}</span>
                    </>
                  }
                />
              );
            })}
          </div>

          <Card>
            <CardHeader>
              <div>
                <CardTitle>运营趋势</CardTitle>
                <CardDescription>
                  横轴为时间（Asia/Shanghai），纵轴随指标显示数量或金额；鼠标悬停查看精确值。
                </CardDescription>
              </div>
              <SegmentedControl
                ariaLabel="趋势指标切换"
                value={metricKey}
                onChange={(k) => setMetricKey(k as MetricKey)}
                items={CHART_METRICS.map((m) => ({ key: m.key, label: m.shortLabel }))}
              />
            </CardHeader>
            <CardContent>
              <OverviewAreaChart
                points={trendPoints}
                loading={isLoading || isFetching}
                seriesName={activeMetric.label}
                color={activeMetric.color}
                height={280}
                emptyText="当前筛选暂无趋势数据"
                valueFormatter={(v) =>
                  activeMetric.format === 'currency' ? currencyFmt(v) : fmt(v, 0)
                }
                axisValueFormatter={(v) =>
                  activeMetric.format === 'currency'
                    ? `¥${v >= 10000 ? `${(v / 10000).toFixed(1)}万` : Math.round(v).toLocaleString('zh-CN')}`
                    : Math.round(v).toLocaleString('zh-CN')
                }
              />
            </CardContent>
          </Card>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {(() => {
              const orderStatusItems = [...(data?.dimensions.order_status || [])]
                .sort(
                  (a, b) =>
                    (ORDER_STATUS_ORDER[a.key] ?? 99) - (ORDER_STATUS_ORDER[b.key] ?? 99),
                )
                .map((item) => ({
                  key: item.key,
                  label: item.label,
                  value: item.count,
                  color: ORDER_STATUS_COLORS[item.key],
                }));
              const orderTotal = orderStatusItems.reduce((sum, i) => sum + i.value, 0);
              const paidCount =
                orderStatusItems.find((i) => i.key === 'paid')?.value ?? 0;
              const paidRate = orderTotal > 0 ? paidCount / orderTotal : null;

              const sourceItems = (data?.dimensions.acquisition_sources || []).map((item) => ({
                key: item.key,
                label: item.label,
                value: item.count,
                color: ACQUISITION_SOURCE_COLORS[item.key],
              }));
              const sourceTotal = sourceItems.reduce((sum, i) => sum + i.value, 0);
              const topSource = [...sourceItems].sort((a, b) => b.value - a.value)[0];

              return (
                <>
                  <Card>
                    <CardHeader className="flex flex-row items-start justify-between gap-3">
                      <div>
                        <CardTitle>订单状态结构</CardTitle>
                        <CardDescription>周期内创建订单的支付结果构成</CardDescription>
                      </div>
                      {paidRate !== null && (
                        <Badge
                          tone={
                            paidRate >= 0.6
                              ? 'success'
                              : paidRate >= 0.35
                                ? 'warning'
                                : 'danger'
                          }
                          className="shrink-0 tabular-nums"
                        >
                          成功率 {(paidRate * 100).toFixed(1)}%
                        </Badge>
                      )}
                    </CardHeader>
                    <CardContent>
                      <OverviewDonutChart
                        items={orderStatusItems}
                        totalLabel="订单总数"
                        loading={isLoading || isFetching}
                        valueFormatter={(v) => `${fmt(v, 0)} 单`}
                        emptyText="当前筛选暂无数据"
                      />
                    </CardContent>
                  </Card>

                  <Card>
                    <CardHeader className="flex flex-row items-start justify-between gap-3">
                      <div>
                        <CardTitle>套餐获取来源</CardTitle>
                        <CardDescription>周期内套餐发放渠道分布</CardDescription>
                      </div>
                      {topSource && sourceTotal > 0 && (
                        <Badge tone="primary" className="shrink-0 tabular-nums">
                          {topSource.label} {((topSource.value / sourceTotal) * 100).toFixed(1)}%
                        </Badge>
                      )}
                    </CardHeader>
                    <CardContent>
                      <OverviewDonutChart
                        items={sourceItems}
                        totalLabel="获取总计"
                        loading={isLoading || isFetching}
                        valueFormatter={(v) => `${fmt(v, 0)} 次`}
                        emptyText="当前筛选暂无数据"
                      />
                    </CardContent>
                  </Card>
                </>
              );
            })()}
          </div>

          <Card className="overflow-hidden">
            <CardHeader>
              <div>
                <CardTitle>套餐经营表现</CardTitle>
                <CardDescription>周期内产生现金支付的套餐排行，点击表头可排序</CardDescription>
              </div>
            </CardHeader>
            <DataTable
              columns={packageColumns}
              data={data?.dimensions.top_packages || []}
              heightMode="auto"
              hideToolbar
              enableSorting
              emptyTitle="当前筛选没有现金支付套餐数据"
              getRowId={(r) => String(r.package_id)}
            />
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>当前存量与待办</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {inventoryItems.map((item) => (
                  <KpiCard
                    key={item.label}
                    label={item.label}
                    value={fmt(item.value)}
                    detail={item.detail}
                  />
                ))}
              </div>
            </CardContent>
          </Card>

          <Alert
            tone="info"
            title={`历史现金收入 ${currencyFmt(data?.inventory.lifetime_revenue)} · 历史支付订单 ${fmt(data?.inventory.lifetime_paid_orders)} · 历史付费用户 ${fmt(data?.inventory.lifetime_paid_users)}`}
          >
            {data?.meta.revenue_definition || '收入按现金支付口径统计。'}
          </Alert>
        </>
      )}
    </div>
  );
};
