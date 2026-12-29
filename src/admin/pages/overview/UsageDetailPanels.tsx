import React, { useMemo, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { ColumnDef, SortingState } from '@tanstack/react-table';
import dayjs from 'dayjs';
import {
  Activity,
  ChevronRight,
  ExternalLink,
  MessageCircle,
  RefreshCw,
  Search,
  Users,
  WalletCards,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import adminApiService from '../../../services/adminApi';
import type { UsageDay, UsageModel, UsageOverviewData, UsageUserRow } from '../../../types/usage';
import {
  CardsSkeleton,
  ChartSkeleton,
  DataTable,
  ErrorState,
  UserIdentityCell,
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
  KpiCard,
  ms,
  OverviewAreaChart,
  OverviewBarChart,
  OverviewDonutChart,
  pct,
  RetentionGrid,
} from './overviewPrimitives';

export interface DateRangeParams {
  start_date: string;
  end_date: string;
}

export const UsageOverviewPanel: React.FC<{ params: DateRangeParams; refreshTick: number }> = ({
  params,
  refreshTick,
}) => {
  const { data, isLoading, isFetching, error, refetch } = useQuery<UsageOverviewData>({
    queryKey: ['admin', 'usage', 'overview', params.start_date, params.end_date, refreshTick],
    placeholderData: keepPreviousData,
    queryFn: () => adminApiService.getUsageOverview({ ...params }),
  });

  const modelColumns = useMemo<ColumnDef<UsageModel, unknown>[]>(
    () => [
      {
        accessorKey: 'model',
        header: '模型',
        cell: ({ row }) => <code className="font-mono text-[12.5px]">{row.original.model}</code>,
      },
      {
        accessorKey: 'questions',
        header: '有效提问',
        meta: { align: 'right' } as AdminColumnMeta,
        cell: ({ row }) => fmt(row.original.questions),
      },
      {
        accessorKey: 'users',
        header: '使用人数',
        meta: { align: 'right' } as AdminColumnMeta,
        cell: ({ row }) => fmt(row.original.users),
      },
      {
        accessorKey: 'quota_cost',
        header: '消耗点数',
        meta: { align: 'right' } as AdminColumnMeta,
        cell: ({ row }) => fmt(row.original.quota_cost),
      },
      {
        accessorKey: 'share',
        header: '占比',
        meta: { align: 'right' } as AdminColumnMeta,
        cell: ({ row }) => pct(row.original.share, 1),
      },
    ],
    [],
  );

  if (error) {
    return (
      <ErrorState
        message={error instanceof Error ? error.message : '加载对话使用概览失败'}
        onRetry={() => void refetch()}
      />
    );
  }
  if (isLoading && !data) return <CardsSkeleton rows={5} />;
  if (!data) return null;

  const s = data.summary;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          label="有效提问"
          value={fmt(s.questions)}
          detail={`前置请求 ${fmt(s.requests)} · 通过 ${fmt(s.allowed)} · 限速/拒绝 ${fmt(s.rejected)}`}
          tone="accent"
          icon={<MessageCircle className="h-4 w-4" />}
        />
        <KpiCard
          label="额度消耗点数"
          value={fmt(s.quota_cost)}
          detail="后置成功计费的模型权重合计"
          icon={<WalletCards className="h-4 w-4" />}
        />
        <KpiCard
          label="活跃提问用户"
          value={fmt(s.active_users)}
          detail={`人均 ${fmt(s.avg_questions_per_active, 1)} 次 · 日均活跃约 ${fmt(s.avg_daily_active, 2)}`}
          icon={<Users className="h-4 w-4" />}
        />
        <KpiCard
          label="平均可信区间耗时"
          value={ms(s.avg_dialogue_ms)}
          detail={`配对样本 ${fmt(s.paired_samples)} · 只包含无歧义样本`}
          icon={<Activity className="h-4 w-4" />}
        />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader>
            <div>
              <CardTitle>每日有效提问趋势</CardTitle>
              <CardDescription>统计期内的有效计费成功次数</CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            <OverviewAreaChart
              points={data.trend.map((d) => ({
                label: d.date.slice(5),
                tooltipLabel: d.date,
                value: d.questions,
              }))}
              loading={isFetching}
              seriesName="有效提问"
              valueFormatter={(v) => `${fmt(v, 0)} 次`}
              axisValueFormatter={(v) => fmt(v, 0)}
            />
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader>
            <div>
              <CardTitle>模型使用占比</CardTitle>
              <CardDescription>按有效提问次数统计</CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            <OverviewDonutChart
              items={data.models.slice(0, 6).map((m) => ({
                key: m.model,
                label: m.model,
                value: m.questions,
              }))}
              totalLabel="有效提问"
              loading={isFetching}
              valueFormatter={(v) => `${fmt(v, 0)} 次`}
            />
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <Card className="overflow-hidden lg:col-span-7">
          <CardHeader>
            <div>
              <CardTitle>模型表现概览</CardTitle>
              <CardDescription>按提问量排序，查看使用人数与额度消耗</CardDescription>
            </div>
          </CardHeader>
          <DataTable
            columns={modelColumns}
            data={data.models.slice(0, 8)}
            heightMode="auto"
            hideToolbar
            enableSorting
            emptyTitle="本期还没有确认计费的提问"
            getRowId={(r) => r.model}
          />
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader>
            <div>
              <CardTitle>新用户使用留存</CardTitle>
              <CardDescription>
                按统计起始日/注册后次日、7 日、30 日观察，仅含完整观察期
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <RetentionGrid
              retention={data.retention}
              formatKey={(k) => k.replace('d', ' 日留存').toUpperCase()}
            />
            <Alert tone="info">
              当前持有套餐但统计期没有有效提问的账户：
              <strong className="font-semibold text-[var(--a-fg)]">
                {fmt(s.active_package_users_without_usage)}
              </strong>{' '}
              个。该数字用于运营提醒，不代表异常。
            </Alert>
          </CardContent>
        </Card>
      </div>

      <p className="text-xs text-[var(--a-fg-subtle)]">
        统计周期 {data.period.start} 至 {data.period.end} · {data.since_note} · 更新于{' '}
        {dateTime(data.generated_at)}
      </p>
    </div>
  );
};

export const UsageModelsPanel: React.FC<{ params: DateRangeParams; refreshTick: number }> = ({
  params,
  refreshTick,
}) => {
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['admin', 'usage', 'models', params.start_date, params.end_date, refreshTick],
    placeholderData: keepPreviousData,
    queryFn: () => adminApiService.getUsageModels({ ...params }),
  });

  const columns = useMemo<ColumnDef<UsageModel, unknown>[]>(
    () => [
      {
        accessorKey: 'model',
        header: '模型',
        cell: ({ row }) => <code className="font-mono text-[12.5px]">{row.original.model}</code>,
      },
      {
        accessorKey: 'questions',
        header: '有效提问',
        meta: { align: 'right' } as AdminColumnMeta,
        cell: ({ row }) => fmt(row.original.questions),
      },
      {
        accessorKey: 'question_share',
        header: '提问占比',
        meta: { align: 'right' } as AdminColumnMeta,
        cell: ({ row }) => pct(row.original.question_share, 1),
      },
      {
        accessorKey: 'users',
        header: '使用人数',
        meta: { align: 'right' } as AdminColumnMeta,
        cell: ({ row }) => fmt(row.original.users),
      },
      {
        accessorKey: 'quota_cost',
        header: '额度消耗',
        meta: { align: 'right' } as AdminColumnMeta,
        cell: ({ row }) => fmt(row.original.quota_cost),
      },
      {
        accessorKey: 'rejected',
        header: '限速 / 拒绝',
        meta: { align: 'right' } as AdminColumnMeta,
        cell: ({ row }) => fmt(row.original.rejected),
      },
      {
        accessorKey: 'paired_samples',
        header: '可信配对样本',
        meta: { align: 'right' } as AdminColumnMeta,
        cell: ({ row }) => fmt(row.original.paired_samples),
      },
      {
        accessorKey: 'avg_dialogue_ms',
        header: '平均区间',
        meta: { align: 'right' } as AdminColumnMeta,
        cell: ({ row }) => ms(row.original.avg_dialogue_ms),
      },
    ],
    [],
  );

  if (error) {
    return (
      <ErrorState
        message={error instanceof Error ? error.message : '加载模型分析失败'}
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
          <CardTitle>模型使用分布</CardTitle>
          <CardDescription>点击表头排序；使用次数、用户规模与额度消耗分开查看</CardDescription>
        </div>
      </CardHeader>
      {data.items.length > 0 && (
        <CardContent>
          <OverviewBarChart
            items={data.items.slice(0, 8).map((m) => ({
              key: m.model,
              label: m.model,
              value: m.questions,
            }))}
            valueFormatter={(v) => `${fmt(v, 0)} 次`}
          />
        </CardContent>
      )}
      <DataTable
        columns={columns}
        data={data.items}
        heightMode="auto"
        maxHeight="420px"
        enableSorting
        emptyTitle="本期暂无模型使用数据"
        getRowId={(r) => r.model}
      />
    </Card>
  );
};

export const UsageUsersPanel: React.FC<{ params: DateRangeParams; refreshTick: number }> = ({
  params,
  refreshTick,
}) => {
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState('questions');
  const [order, setOrder] = useState<'asc' | 'desc'>('desc');
  const [selected, setSelected] = useState<UsageUserRow | null>(null);

  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: [
      'admin',
      'usage',
      'users',
      params.start_date,
      params.end_date,
      search,
      page,
      sort,
      order,
      refreshTick,
    ],
    placeholderData: keepPreviousData,
    queryFn: () =>
      adminApiService.getUsageUsers({
        ...params,
        q: search || undefined,
        page,
        page_size: 30,
        sort,
        order,
      }),
  });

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
      setSort('questions');
      setOrder('desc');
    }
    setPage(1);
  };

  const columns = useMemo<ColumnDef<UsageUserRow, unknown>[]>(
    () => [
      {
        id: 'user_id',
        accessorKey: 'user_id',
        header: '用户',
        cell: ({ row }) => {
          const u = row.original;
          return (
            <UserIdentityCell
              size="sm"
              userId={u.user_id}
              username={u.username || '已注销或未知用户'}
              email={u.email}
            />
          );
        },
      },
      {
        id: 'questions',
        accessorKey: 'questions',
        header: '有效提问',
        meta: { align: 'right' } as AdminColumnMeta,
        cell: ({ row }) => fmt(row.original.questions),
      },
      {
        id: 'quota_cost',
        accessorKey: 'quota_cost',
        header: '额度消耗',
        meta: { align: 'right' } as AdminColumnMeta,
        cell: ({ row }) => fmt(row.original.quota_cost),
      },
      {
        id: 'requests',
        accessorKey: 'requests',
        header: '请求 / 拒绝',
        meta: { align: 'right' } as AdminColumnMeta,
        cell: ({ row }) => `${fmt(row.original.requests)} / ${fmt(row.original.rejected)}`,
      },
      {
        id: 'active_days',
        accessorKey: 'active_days',
        header: '活跃天数',
        meta: { align: 'right' } as AdminColumnMeta,
        cell: ({ row }) => fmt(row.original.active_days),
      },
      {
        id: 'last_ts',
        accessorKey: 'last_used_at',
        header: '最近有效使用',
        cell: ({ row }) => (
          <span className="whitespace-nowrap text-[var(--a-fg-muted)]">
            {dateTime(row.original.last_used_at)}
          </span>
        ),
      },
      {
        id: 'models',
        header: '使用模型',
        enableSorting: false,
        cell: ({ row }) => (
          <span className="text-xs text-[var(--a-fg-muted)]">
            {(row.original.models || [])
              .slice(0, 3)
              .map((m) => `${m.model} ${m.questions}`)
              .join(' · ') || '—'}
          </span>
        ),
      },
      {
        id: 'action',
        header: '',
        size: 84,
        enableSorting: false,
        meta: { align: 'right' } as AdminColumnMeta,
        cell: ({ row }) => (
          <Button
            size="xs"
            variant="ghost"
            onClick={(e) => {
              e.stopPropagation();
              setSelected(row.original);
            }}
          >
            详情
            <ChevronRight className="h-3.5 w-3.5" />
          </Button>
        ),
      },
    ],
    [],
  );

  const runSearch = () => {
    setPage(1);
    setSearch(q.trim());
  };

  return (
    <>
      <Card className="overflow-hidden">
        <CardHeader>
          <div>
            <CardTitle>用户对话使用明细</CardTitle>
            <CardDescription>不显示聊天内容；支持按用户名、邮箱或用户编号查找</CardDescription>
          </div>
          <Button variant="outline" size="xs" loading={isFetching} onClick={() => void refetch()}>
            <RefreshCw className="h-3.5 w-3.5" />
            刷新
          </Button>
        </CardHeader>

        <div className="flex flex-wrap items-center gap-2.5 px-5 py-3">
          <Input
            aria-label="搜索用户"
            placeholder="用户名、邮箱或用户 ID"
            startIcon={<Search className="h-3.5 w-3.5" />}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') runSearch();
            }}
            className="w-full sm:max-w-xs"
          />
          <Button variant="secondary" size="sm" onClick={runSearch}>
            搜索
          </Button>
          <Select
            value={sort}
            onValueChange={(v) => {
              setSort(v);
              setOrder('desc');
              setPage(1);
            }}
          >
            <SelectTrigger aria-label="排序方式" className="w-40">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="questions">按有效提问</SelectItem>
              <SelectItem value="quota_cost">按消耗点数</SelectItem>
              <SelectItem value="requests">按请求次数</SelectItem>
              <SelectItem value="active_days">按活跃天数</SelectItem>
              <SelectItem value="last_ts">按最近使用</SelectItem>
            </SelectContent>
          </Select>
          {data?.period && (
            <span className="ml-auto text-xs text-[var(--a-fg-subtle)]">
              {data.period.start} 至 {data.period.end}
            </span>
          )}
        </div>

        <DataTable
          columns={columns}
          data={data?.items || []}
          loading={isLoading && !data}
          error={error instanceof Error ? error.message : undefined}
          onRetry={() => void refetch()}
          heightMode="auto"
          maxHeight="420px"
          enableSorting
          manualSorting
          sorting={sorting}
          onSortingChange={handleSortingChange}
          page={page}
          pageSize={30}
          total={data?.total ?? 0}
          onPageChange={setPage}
          emptyTitle="没有匹配的用户用量"
          emptyDescription="只会列出所选区间内有请求聚合记录的用户。"
          getRowId={(r) => String(r.user_id)}
          onRowClick={setSelected}
        />
      </Card>

      <UsageUserSheet user={selected} params={params} onClose={() => setSelected(null)} />
    </>
  );
};

type UserTrendRow = UsageDay & { paired_samples: number; avg_dialogue_ms: number | null };

const UsageUserSheet: React.FC<{
  user: UsageUserRow | null;
  params: DateRangeParams;
  onClose: () => void;
}> = ({ user, params, onClose }) => {
  const navigate = useNavigate();

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['admin', 'usage', 'user-detail', user?.user_id, params.start_date, params.end_date],
    enabled: Boolean(user),
    queryFn: () => adminApiService.getUsageUser(user!.user_id, { ...params }),
  });

  const modelColumns = useMemo<ColumnDef<UsageModel, unknown>[]>(
    () => [
      {
        accessorKey: 'model',
        header: '模型',
        cell: ({ row }) => <code className="font-mono text-[12.5px]">{row.original.model}</code>,
      },
      {
        accessorKey: 'questions',
        header: '有效提问',
        meta: { align: 'right' } as AdminColumnMeta,
        cell: ({ row }) => fmt(row.original.questions),
      },
      {
        accessorKey: 'quota_cost',
        header: '额度消耗',
        meta: { align: 'right' } as AdminColumnMeta,
        cell: ({ row }) => fmt(row.original.quota_cost),
      },
      {
        accessorKey: 'requests',
        header: '请求 / 拒绝',
        meta: { align: 'right' } as AdminColumnMeta,
        cell: ({ row }) => `${fmt(row.original.requests)} / ${fmt(row.original.rejected)}`,
      },
    ],
    [],
  );

  const trendColumns = useMemo<ColumnDef<UserTrendRow, unknown>[]>(
    () => [
      {
        accessorKey: 'date',
        header: '日期',
        cell: ({ row }) => (
          <span className="whitespace-nowrap text-[var(--a-fg-muted)]">{row.original.date}</span>
        ),
      },
      {
        accessorKey: 'requests',
        header: '请求',
        meta: { align: 'right' } as AdminColumnMeta,
        cell: ({ row }) => fmt(row.original.requests),
      },
      {
        accessorKey: 'questions',
        header: '有效提问',
        meta: { align: 'right' } as AdminColumnMeta,
        cell: ({ row }) => fmt(row.original.questions),
      },
      {
        accessorKey: 'rejected',
        header: '拒绝',
        meta: { align: 'right' } as AdminColumnMeta,
        cell: ({ row }) => fmt(row.original.rejected),
      },
      {
        accessorKey: 'quota_cost',
        header: '消耗点数',
        meta: { align: 'right' } as AdminColumnMeta,
        cell: ({ row }) => fmt(row.original.quota_cost),
      },
      {
        accessorKey: 'avg_dialogue_ms',
        header: '平均区间',
        meta: { align: 'right' } as AdminColumnMeta,
        cell: ({ row }) => ms(row.original.avg_dialogue_ms),
      },
    ],
    [],
  );

  return (
    <Sheet open={Boolean(user)} onOpenChange={(open) => !open && onClose()}>
      <SheetContent side="right" widthClassName="w-full sm:max-w-[700px]">
        <SheetHeader>
          <div className="flex flex-wrap items-center gap-2">
            <SheetTitle>{data?.user.username || user?.username || '用户'}</SheetTitle>
            {user && (
              <span className="text-xs tabular-nums text-[var(--a-fg-muted)]">#{user.user_id}</span>
            )}
          </div>
          <SheetDescription>{data?.user.email || user?.email || '无邮箱'}</SheetDescription>
        </SheetHeader>

        <SheetBody className="space-y-4">
          {error ? (
            <ErrorState
              message={error instanceof Error ? error.message : '加载用户用量详情失败'}
              onRetry={() => void refetch()}
            />
          ) : isLoading && !data ? (
            <ChartSkeleton />
          ) : data && user ? (
            <>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <KpiCard label="有效提问" value={fmt(data.summary.questions)} />
                <KpiCard label="额度消耗" value={fmt(data.summary.quota_cost)} />
                <KpiCard label="活跃天数" value={fmt(user.active_days)} />
                <KpiCard label="平均可信耗时" value={ms(data.summary.avg_dialogue_ms)} />
              </div>

              <p className="text-xs text-[var(--a-fg-subtle)]">
                首次记录 {dateTime(data.first_used_at)} · 最近有效使用{' '}
                {dateTime(data.last_used_at)} · {data.period.start} 至 {data.period.end}
              </p>

              <Card>
                <CardHeader>
                  <div>
                    <CardTitle>每日趋势</CardTitle>
                    <CardDescription>有效提问和额度消耗</CardDescription>
                  </div>
                </CardHeader>
                <CardContent>
                  <OverviewAreaChart
                    points={data.trend.map((d) => ({
                      label: d.date.slice(5),
                      tooltipLabel: d.date,
                      value: d.questions,
                    }))}
                    seriesName="有效提问"
                    height={190}
                    valueFormatter={(v) => `${fmt(v, 0)} 次`}
                    axisValueFormatter={(v) => fmt(v, 0)}
                  />
                </CardContent>
              </Card>

              <Card className="overflow-hidden">
                <CardHeader>
                  <CardTitle>模型分布</CardTitle>
                </CardHeader>
                <DataTable
                  columns={modelColumns}
                  data={data.models}
                  heightMode="auto"
                  maxHeight="420px"
                  enableSorting
                  emptyTitle="区间内没有有效提问"
                  getRowId={(r) => r.model}
                />
              </Card>

              <Card className="overflow-hidden">
                <CardHeader>
                  <CardTitle>按日明细</CardTitle>
                </CardHeader>
                <DataTable
                  columns={trendColumns}
                  data={data.trend}
                  heightMode="auto"
                  maxHeight="420px"
                  enableSorting
                  emptyTitle="无可展示日期"
                  getRowId={(r) => r.date}
                />
              </Card>
            </>
          ) : null}
        </SheetBody>

        <SheetFooter>
          {user?.email && (
            <Button
              variant="outline"
              onClick={() => {
                onClose();
                navigate(`/star-admin/users?email=${encodeURIComponent(user.email || '')}`);
              }}
            >
              <ExternalLink className="h-3.5 w-3.5" />
              打开用户管理
            </Button>
          )}
          <Button variant="ghost" onClick={onClose}>
            关闭
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
};

export const UsageActivityPanel: React.FC<{ params: DateRangeParams; refreshTick: number }> = ({
  params,
  refreshTick,
}) => {
  const periodDays = dayjs(params.end_date).diff(dayjs(params.start_date), 'day') + 1;

  const { data, isLoading, error, refetch } = useQuery<UsageOverviewData>({
    queryKey: ['admin', 'usage', 'activity', params.start_date, params.end_date, refreshTick],
    placeholderData: keepPreviousData,
    queryFn: () => adminApiService.getUsageOverview({ ...params }),
  });

  const trendColumns = useMemo<ColumnDef<UsageDay, unknown>[]>(
    () => [
      {
        accessorKey: 'date',
        header: '日期',
        cell: ({ row }) => (
          <span className="whitespace-nowrap text-[var(--a-fg-muted)]">{row.original.date}</span>
        ),
      },
      {
        accessorKey: 'questions',
        header: '有效提问',
        meta: { align: 'right' } as AdminColumnMeta,
        cell: ({ row }) => fmt(row.original.questions),
      },
      {
        accessorKey: 'allowed',
        header: '放行请求',
        meta: { align: 'right' } as AdminColumnMeta,
        cell: ({ row }) => fmt(row.original.allowed),
      },
    ],
    [],
  );

  if (error) {
    return (
      <ErrorState
        message={error instanceof Error ? error.message : '加载活跃与留存失败'}
        onRetry={() => void refetch()}
      />
    );
  }
  if (isLoading && !data) return <CardsSkeleton rows={5} />;
  if (!data) return null;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          label="区间活跃用户"
          value={fmt(data.summary.active_users)}
          detail={`统计 ${periodDays} 天`}
        />
        <KpiCard
          label="日均活跃"
          value={fmt(data.summary.avg_daily_active, 2)}
          detail="活跃用户日出现次数 / 天数"
        />
        <KpiCard
          label="人均提问"
          value={fmt(data.summary.avg_questions_per_active, 1)}
          detail="有效提问 / 活跃用户"
        />
        <KpiCard
          label="套餐未使用账户"
          value={fmt(data.summary.active_package_users_without_usage)}
          detail="当前持有套餐但统计期未提问"
        />
      </div>

      <Card className="overflow-hidden">
        <CardHeader>
          <div>
            <CardTitle>活跃用户趋势</CardTitle>
            <CardDescription>每日至少一次确认计费提问的用户数与提问趋势</CardDescription>
          </div>
        </CardHeader>
        <DataTable
          columns={trendColumns}
          data={data.trend}
          heightMode="auto"
          maxHeight="420px"
          enableSorting
          emptyTitle="统计期暂无趋势数据"
          getRowId={(r) => r.date}
        />
      </Card>

      <Card>
        <CardHeader>
          <div>
            <CardTitle>次日 / 7 日 / 30 日留存</CardTitle>
            <CardDescription>仅显示观察期完整的新用户样本。</CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          <RetentionGrid retention={data.retention} />
        </CardContent>
      </Card>
    </div>
  );
};

interface SubscriptionTopUser {
  user_id: number;
  username?: string | null;
  questions: number;
  quota_cost: number;
  has_current_package: boolean;
}

interface SubscriptionsPayload {
  summary?: {
    used_users?: number;
    current_active_package_users?: number;
    current_package_without_usage?: number;
  };
  top_users?: SubscriptionTopUser[];
  note?: string;
}

export const UsageSubscriptionsPanel: React.FC<{
  params: DateRangeParams;
  refreshTick: number;
}> = ({ params, refreshTick }) => {
  const { data, isLoading, error, refetch } = useQuery<SubscriptionsPayload>({
    queryKey: ['admin', 'usage', 'subscriptions', params.start_date, params.end_date, refreshTick],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const res = await adminApiService.getUsageSubscriptions({ ...params });
      return res as unknown as SubscriptionsPayload;
    },
  });

  const columns = useMemo<ColumnDef<SubscriptionTopUser, unknown>[]>(
    () => [
      {
        accessorKey: 'username',
        header: '用户',
        cell: ({ row }) => (
          <UserIdentityCell
            size="sm"
            userId={row.original.user_id}
            username={row.original.username || '未知'}
          />
        ),
      },
      {
        accessorKey: 'questions',
        header: '有效提问',
        meta: { align: 'right' } as AdminColumnMeta,
        cell: ({ row }) => fmt(row.original.questions),
      },
      {
        accessorKey: 'quota_cost',
        header: '额度消耗',
        meta: { align: 'right' } as AdminColumnMeta,
        cell: ({ row }) => fmt(row.original.quota_cost),
      },
      {
        accessorKey: 'has_current_package',
        header: '当前套餐状态',
        cell: ({ row }) => (
          <Badge tone={row.original.has_current_package ? 'success' : 'neutral'}>
            {row.original.has_current_package ? '当前有有效套餐' : '未见有效套餐'}
          </Badge>
        ),
      },
    ],
    [],
  );

  if (error) {
    return (
      <ErrorState
        message={error instanceof Error ? error.message : '加载套餐使用覆盖失败'}
        onRetry={() => void refetch()}
      />
    );
  }
  if (isLoading && !data) return <CardsSkeleton rows={4} />;
  if (!data) return null;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <KpiCard label="统计期使用用户" value={fmt(data.summary?.used_users)} />
        <KpiCard
          label="当前持有套餐用户"
          value={fmt(data.summary?.current_active_package_users)}
        />
        <KpiCard
          label="当前套餐未提问"
          value={fmt(data.summary?.current_package_without_usage)}
          tone="warning"
        />
      </div>

      <Card className="overflow-hidden">
        <CardHeader>
          <div>
            <CardTitle>高活跃用户排行</CardTitle>
            <CardDescription>按有效提问排序；是否持有套餐按当前快照展示</CardDescription>
          </div>
        </CardHeader>
        <DataTable
          columns={columns}
          data={data.top_users || []}
          heightMode="auto"
          maxHeight="420px"
          enableSorting
          emptyTitle="统计期暂无使用记录"
          getRowId={(r) => String(r.user_id)}
        />
        {data.note && (
          <div className="border-t border-[var(--a-border)] px-5 py-3 text-xs text-[var(--a-fg-subtle)]">
            {data.note}
          </div>
        )}
      </Card>
    </div>
  );
};
