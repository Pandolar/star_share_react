import React, { useEffect, useMemo, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import dayjs from 'dayjs';
import { RefreshCw } from 'lucide-react';
import { Controller, useForm } from 'react-hook-form';
import { Bar, BarChart, ResponsiveContainer, Tooltip as RechartsTooltip, XAxis, YAxis } from 'recharts';
import { z } from 'zod';
import adminApiService from '../../../services/adminApi';
import { IdentityAvatar } from '../../../components/identity/IdentityAvatar';
import type { Order, UpdateUserRequest, User, UserPackage } from '../../../types/admin';
import {
  ChartSkeleton,
  DataTable,
  DetailListSkeleton,
  EmptyState,
  ErrorState,
  FormField,
  InfoGrid,
  MetricStrip,
  type AdminColumnMeta,
} from '../../components';
import { formatCurrency, formatFullDateTime, formatNumber } from '../../lib/format';
import {
  adminToast,
  Badge,
  Button,
  CodeBlock,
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
  StatusDot,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea,
  type ConfirmRequest,
} from '../../ui';
import { ownershipLabel, ownershipShortTag, packageTierTone } from './helpers';

export type DetailTabKey = 'profile' | 'packages' | 'orders' | 'usage';

interface UsageDetailPayload {
  summary?: { questions?: number; quota_cost?: number; avg_dialogue_ms?: number | null };
  trend?: Array<{ date: string; questions: number; requests?: number; quota_cost?: number }>;
  models?: Array<{ model: string; questions: number; quota_cost?: number }>;
  last_used_at?: string | null;
}

const editUserSchema = z.object({
  email: z.string().trim().min(1, '邮箱不能为空').email('邮箱格式不正确'),
  username: z.string().trim(),
  status: z.union([z.literal('1'), z.literal('0')]),
  remarks: z.string(),
});

type EditUserFormValues = z.infer<typeof editUserSchema>;

interface Props {
  user: User | null;
  initialTab?: DetailTabKey;
  canUpdate: boolean;
  canChangeStatus: boolean;
  canRefreshPackages: boolean;
  refreshingPackages: boolean;
  onRefreshPackages: (user: User) => Promise<void>;
  onRequestConfirm: (req: ConfirmRequest) => void;
  onUpdated: () => Promise<void> | void;
  onClose: () => void;
}

export const UserDetailSheet: React.FC<Props> = ({
  user,
  initialTab = 'profile',
  canUpdate,
  canChangeStatus,
  canRefreshPackages,
  refreshingPackages,
  onRefreshPackages,
  onRequestConfirm,
  onUpdated,
  onClose,
}) => {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<DetailTabKey>(initialTab);

  const {
    register,
    control,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<EditUserFormValues>({
    resolver: zodResolver(editUserSchema),
    defaultValues: { email: '', username: '', status: '1', remarks: '' },
  });

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab, user?.id]);

  useEffect(() => {
    if (!user) return;
    reset({
      email: user.email || '',
      username: user.username || '',
      status: user.status === 1 ? '1' : '0',
      remarks: user.remarks || '',
    });
  }, [user, reset]);

  const { data: packages = [], isLoading: packagesLoading } = useQuery<UserPackage[]>({
    queryKey: ['admin', 'users', user?.id, 'packages'],
    enabled: Boolean(user),
    queryFn: async () => {
      const resp = await adminApiService.getUserPackages({ user_id: user!.id, page_size: 50 });
      return resp.code === 20000 && Array.isArray(resp.data) ? resp.data : [];
    },
  });

  const { data: orders = [], isLoading: ordersLoading } = useQuery<Order[]>({
    queryKey: ['admin', 'users', user?.id, 'orders'],
    enabled: Boolean(user),
    queryFn: async () => {
      const resp = await adminApiService.getOrders({ user_id: user!.id, page_size: 50 });
      return resp.code === 20000 && Array.isArray(resp.data) ? resp.data : [];
    },
  });

  const {
    data: usageData,
    isLoading: usageLoading,
    error: usageErr,
    refetch: refetchUsage,
  } = useQuery<UsageDetailPayload>({
    queryKey: ['admin', 'users', user?.id, 'usage-7d'],
    enabled: Boolean(user && tab === 'usage'),
    queryFn: async () => {
      const res = await adminApiService.getUsageUser(user!.id, {
        start_date: dayjs().subtract(6, 'day').format('YYYY-MM-DD'),
        end_date: dayjs().format('YYYY-MM-DD'),
      });
      return res as UsageDetailPayload;
    },
  });

  const onSaveSubmit = (values: EditUserFormValues) => {
    if (!user) return;
    const nextStatus = Number(values.status) as 0 | 1;
    const changes: string[] = [];
    if (values.email !== (user.email || '')) changes.push(`邮箱：${user.email || '空'} → ${values.email}`);
    if (values.username !== (user.username || '')) {
      changes.push(`用户名：${user.username || '空'} → ${values.username || '空'}`);
    }
    if (canChangeStatus && nextStatus !== user.status) {
      changes.push(`状态：${user.status === 1 ? '正常' : '禁用'} → ${nextStatus === 1 ? '正常' : '禁用'}`);
    }
    if (values.remarks !== (user.remarks || '')) changes.push('内部备注已修改');

    if (changes.length === 0) {
      adminToast.warning('资料没有实际变化');
      return;
    }

    onRequestConfirm({
      title: '确认保存用户修改',
      danger: true,
      confirmLabel: '确认写入修改',
      description: `将直接修改用户 #${user.id}（${user.username || user.email}）的线上资料：\n\n${changes.join('\n')}\n\n请再次核对，避免误操作。`,
      onConfirm: async () => {
        const payload: UpdateUserRequest = {
          id: user.id,
          email: values.email,
          username: values.username,
          remarks: values.remarks,
          ...(canChangeStatus ? { status: nextStatus } : {}),
        };
        const resp = await adminApiService.updateUser(payload);
        if (resp.code === 20000) {
          adminToast.success('更新用户成功');
          onClose();
          await onUpdated();
        } else {
          adminToast.error(resp.msg || '更新用户失败');
        }
      },
    });
  };

  const ownerTag = user ? ownershipShortTag(user) : null;
  const primaryTitle = user?.username?.trim() || user?.email || '用户档案';
  const chartData = (usageData?.trend || []).map((d) => ({
    date: d.date.slice(5),
    questions: d.questions || 0,
  }));

  const packageColumns = useMemo<ColumnDef<UserPackage, unknown>[]>(
    () => [
      {
        id: 'package',
        header: '套餐',
        cell: ({ row }) => {
          const pkg = row.original;
          return (
            <div>
              <div className="font-medium text-[var(--a-fg)]">
                {pkg.package?.package_name || `套餐 #${pkg.package_id}`}
              </div>
              <div className="text-xs text-[var(--a-fg-muted)]">
                {pkg.package ? `${pkg.package.category} · ${pkg.package.level}` : `ID ${pkg.package_id}`}
              </div>
            </div>
          );
        },
      },
      {
        id: 'status',
        header: '状态',
        cell: ({ row }) => {
          const pkg = row.original;
          return (
            <Badge
              tone={
                pkg.status === 'active'
                  ? 'success'
                  : pkg.status === 'frozen'
                    ? 'warning'
                    : pkg.status === 'expired'
                      ? 'danger'
                      : 'neutral'
              }
            >
              {pkg.status === 'active' ? '有效' : pkg.status === 'frozen' ? '冻结' : '过期'}
            </Badge>
          );
        },
      },
      {
        id: 'way',
        header: '来源',
        cell: ({ row }) => (
          <span className="text-[var(--a-fg-muted)]">
            {row.original.way === 'purchase'
              ? '现金购买'
              : row.original.way === 'exchange'
                ? '兑换码'
                : row.original.way || '—'}
          </span>
        ),
      },
      {
        id: 'createdAt',
        header: '开通时间',
        cell: ({ row }) => {
          const pkg = row.original;
          return (
            <div className="whitespace-nowrap text-[var(--a-fg-muted)]">
              <div>{dayjs(pkg.created_at).format('YYYY-MM-DD HH:mm')}</div>
              {pkg.remaining_duration != null && pkg.remaining_duration > 0 && (
                <div className="text-xs text-[var(--a-fg-muted)]">
                  剩余约 {Math.max(1, Math.ceil(pkg.remaining_duration / 1440))} 天
                </div>
              )}
            </div>
          );
        },
      },
    ],
    [],
  );

  const orderColumns = useMemo<ColumnDef<Order, unknown>[]>(
    () => [
      {
        id: 'order',
        header: '订单与套餐',
        cell: ({ row }) => {
          const order = row.original;
          return (
            <div>
              <div className="flex items-center gap-1.5 font-medium text-[var(--a-fg)]">
                <span>{order.package?.package_name || `套餐 #${order.package_id}`}</span>
                {order.promotion_code && <Badge tone="success">{order.promotion_code}</Badge>}
              </div>
              <div className="mt-0.5 font-mono text-[11.5px] text-[var(--a-fg-muted)]">
                {order.order_id}
              </div>
            </div>
          );
        },
      },
      {
        id: 'status',
        header: '状态',
        cell: ({ row }) => (
          <Badge
            tone={
              row.original.status === 'paid'
                ? 'success'
                : row.original.status === 'failed'
                  ? 'danger'
                  : 'warning'
            }
          >
            {row.original.status === 'paid'
              ? '已支付'
              : row.original.status === 'failed'
                ? '支付失败'
                : '待支付'}
          </Badge>
        ),
      },
      {
        id: 'amount',
        header: '实付金额',
        meta: { align: 'right' } as AdminColumnMeta,
        cell: ({ row }) => {
          const order = row.original;
          return (
            <div>
              <div className="font-medium text-[var(--a-fg)]">
                {formatCurrency(order.paid_amount ?? order.payable_amount ?? order.base_amount ?? 0)}
              </div>
              {Number(order.discount_amount || 0) > 0 && (
                <div className="text-xs text-[var(--a-success)]">
                  优惠 {formatCurrency(order.discount_amount)}
                </div>
              )}
            </div>
          );
        },
      },
      {
        id: 'createdAt',
        header: '创建时间',
        cell: ({ row }) => (
          <span className="whitespace-nowrap text-[var(--a-fg-muted)]">
            {dayjs(row.original.created_at).format('YYYY-MM-DD HH:mm')}
          </span>
        ),
      },
    ],
    [],
  );

  const usageTrendColumns = useMemo<
    ColumnDef<{ date: string; questions: number; requests?: number; quota_cost?: number }, unknown>[]
  >(
    () => [
      {
        id: 'date',
        header: '日期',
        cell: ({ row }) => <span className="text-[var(--a-fg-muted)]">{row.original.date}</span>,
      },
      {
        id: 'questions',
        header: '有效提问',
        meta: { align: 'right' } as AdminColumnMeta,
        cell: ({ row }) => (
          <span className="font-medium text-[var(--a-fg)]">
            {formatNumber(row.original.questions)}
          </span>
        ),
      },
      {
        id: 'quota_cost',
        header: '额度消耗',
        meta: { align: 'right' } as AdminColumnMeta,
        cell: ({ row }) => (
          <span className="text-[var(--a-fg-muted)]">{formatNumber(row.original.quota_cost)}</span>
        ),
      },
    ],
    [],
  );

  return (
    <Sheet open={Boolean(user)} onOpenChange={(open) => !open && onClose()}>
      <SheetContent side="right" widthClassName="w-full sm:max-w-[700px]">
        <SheetHeader>
          <div className="flex items-start gap-3">
            {user && (
              <IdentityAvatar
                userId={user.id}
                name={primaryTitle}
                size={40}
                className="mt-0.5 ring-1 ring-[var(--a-border)]"
              />
            )}
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <SheetTitle>{primaryTitle}</SheetTitle>
                {user && <span className="text-xs tabular-nums text-[var(--a-fg-muted)]">#{user.id}</span>}
                {ownerTag && (
                  <Badge tone={ownerTag.tone} title={ownerTag.title}>
                    {ownerTag.label}
                  </Badge>
                )}
                {user && (
                  <StatusDot tone={user.status === 1 ? 'success' : 'danger'} className="ml-1 text-xs">
                    {user.status === 1 ? '正常' : '禁用'}
                  </StatusDot>
                )}
              </div>
              {user?.username?.trim() && user.email && user.email !== user.username.trim() && (
                <SheetDescription className="mt-0.5 truncate">{user.email}</SheetDescription>
              )}
            </div>
          </div>
        </SheetHeader>

        {user && (
          <SheetBody className="space-y-5">
            <MetricStrip
              items={[
                {
                  label: '当前套餐',
                  value: (
                    <span className="inline-flex items-center gap-1.5">
                      <span className="truncate">
                        {user.membership && user.membership.status !== 'free'
                          ? user.membership.package_name || user.membership.level
                          : 'Free'}
                      </span>
                      {user.membership && user.membership.status !== 'free' && (
                        <Badge tone={packageTierTone(user.membership.level)}>{user.membership.level}</Badge>
                      )}
                    </span>
                  ),
                },
                {
                  label: '现金累充',
                  value: formatCurrency(user.cash_summary?.paid_amount),
                  hint: `${user.cash_summary?.paid_orders || 0} 笔订单`,
                  tone: 'success',
                },
                { label: '当前归属', value: ownershipLabel(user) },
                {
                  label: '邀请人',
                  value: user.inviter
                    ? `${user.inviter.username || user.inviter.email || '用户'} #${user.inviter.id}`
                    : '无',
                },
              ]}
            />

            <Tabs value={tab} onValueChange={(v) => setTab(v as DetailTabKey)}>
              <TabsList>
                <TabsTrigger value="profile">基本资料</TabsTrigger>
                <TabsTrigger value="packages">
                  持有套餐
                  {packages.length > 0 && (
                    <span className="rounded-full bg-[var(--a-surface-hover)] px-1.5 text-[11px] tabular-nums text-[var(--a-fg-muted)]">
                      {packages.length}
                    </span>
                  )}
                </TabsTrigger>
                <TabsTrigger value="orders">
                  订单记录
                  {orders.length > 0 && (
                    <span className="rounded-full bg-[var(--a-surface-hover)] px-1.5 text-[11px] tabular-nums text-[var(--a-fg-muted)]">
                      {orders.length}
                    </span>
                  )}
                </TabsTrigger>
                <TabsTrigger value="usage">近 7 天用量</TabsTrigger>
              </TabsList>

              <TabsContent value="profile" className="space-y-5">
                <form
                  id="edit-user-profile-form"
                  onSubmit={(e) => void handleSubmit(onSaveSubmit)(e)}
                  noValidate
                  className="space-y-3.5 rounded-xl border border-[var(--a-border)] p-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="text-[14px] font-semibold text-[var(--a-fg)]">编辑账号资料</h3>
                      <p className="text-xs text-[var(--a-fg-muted)]">
                        {canUpdate ? '修改将即时生效，点击保存后会再次核对变更项。' : '当前账号仅拥有查看权限。'}
                      </p>
                    </div>
                    {canUpdate && <Badge tone="warning">保存需二次确认</Badge>}
                  </div>

                  <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                    <FormField htmlFor="detail-email" label="邮箱" required error={errors.email?.message}>
                      <Input id="detail-email" disabled={!canUpdate} {...register('email')} />
                    </FormField>

                    <FormField htmlFor="detail-username" label="用户名" error={errors.username?.message}>
                      <Input id="detail-username" disabled={!canUpdate} {...register('username')} />
                    </FormField>

                    <FormField label="账号状态">
                      <Controller
                        control={control}
                        name="status"
                        render={({ field }) => (
                          <Select
                            value={field.value}
                            onValueChange={field.onChange}
                            disabled={!canChangeStatus}
                          >
                            <SelectTrigger aria-label="账号状态">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="1">正常</SelectItem>
                              <SelectItem value="0">禁用</SelectItem>
                            </SelectContent>
                          </Select>
                        )}
                      />
                    </FormField>

                    <FormField htmlFor="detail-remarks" label="内部备注" className="sm:col-span-2">
                      <Textarea id="detail-remarks" rows={2} disabled={!canUpdate} {...register('remarks')} />
                    </FormField>
                  </div>
                </form>

                <InfoGrid
                  items={[
                    { label: '注册时间', value: formatFullDateTime(user.created_at) },
                    { label: '联系电话', value: user.tel || '—' },
                    {
                      label: '邀请码 / 绑定时间',
                      value: `${user.inviter_code || '—'}${user.invite_bound_at ? ` · ${formatFullDateTime(user.invite_bound_at)}` : ''}`,
                    },
                    { label: '微信 OpenID', value: user.wechat_openid || '—', mono: true },
                    { label: 'XY UUID Token', value: user.xy_uuid_token || '—', mono: true, fullWidth: true },
                  ]}
                />

                {user.preferences && Object.keys(user.preferences).length > 0 && (
                  <FormField label="用户偏好（只读 JSON）">
                    <CodeBlock
                      code={JSON.stringify(user.preferences, null, 2)}
                      language="json"
                      title="preferences.json"
                      maxHeight="180px"
                    />
                  </FormField>
                )}
              </TabsContent>

              <TabsContent value="packages" className="space-y-3">
                {canRefreshPackages && (
                  <div className="flex justify-end">
                    <Button
                      variant="outline"
                      size="xs"
                      loading={refreshingPackages}
                      onClick={async () => {
                        await onRefreshPackages(user);
                        await queryClient.invalidateQueries({ queryKey: ['admin', 'users', user.id, 'packages'] });
                      }}
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      刷新 Redis 套餐缓存
                    </Button>
                  </div>
                )}
                {packagesLoading ? (
                  <DetailListSkeleton rows={4} />
                ) : packages.length === 0 ? (
                  <div className="py-10">
                    <EmptyState title="暂无套餐记录" />
                  </div>
                ) : (
                  <div className="overflow-hidden rounded-xl border border-[var(--a-border)]">
                    <DataTable
                      columns={packageColumns}
                      data={packages}
                      heightMode="auto"
                      maxHeight="340px"
                      getRowId={(row) => String(row.id)}
                    />
                  </div>
                )}
              </TabsContent>

              <TabsContent value="orders">
                {ordersLoading ? (
                  <DetailListSkeleton rows={5} />
                ) : orders.length === 0 ? (
                  <div className="py-10">
                    <EmptyState title="暂无订单记录" />
                  </div>
                ) : (
                  <div className="overflow-hidden rounded-xl border border-[var(--a-border)]">
                    <DataTable
                      columns={orderColumns}
                      data={orders}
                      heightMode="auto"
                      maxHeight="340px"
                      getRowId={(row) => String(row.id)}
                    />
                  </div>
                )}
              </TabsContent>

              <TabsContent value="usage">
                {usageLoading ? (
                  <ChartSkeleton />
                ) : usageErr ? (
                  <ErrorState
                    message={usageErr instanceof Error ? usageErr.message : '暂无权限或用量数据不可用'}
                    onRetry={() => void refetchUsage()}
                  />
                ) : !usageData ? (
                  <div className="py-10">
                    <EmptyState title="暂无近 7 天用量数据" />
                  </div>
                ) : (
                  <div className="space-y-4">
                    <MetricStrip
                      items={[
                        {
                          label: '今日提问',
                          value: formatNumber(usageData.trend?.[usageData.trend.length - 1]?.questions),
                        },
                        { label: '7 天提问', value: formatNumber(usageData.summary?.questions) },
                        { label: '配额消耗', value: formatNumber(usageData.summary?.quota_cost) },
                        {
                          label: '最后使用',
                          value: usageData.last_used_at
                            ? dayjs(usageData.last_used_at).format('MM-DD HH:mm')
                            : '—',
                        },
                      ]}
                    />

                    {chartData.length > 0 && (
                      <div className="rounded-xl border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-4">
                        <div className="mb-3 text-xs font-medium text-[var(--a-fg-muted)]">
                          每日有效提问趋势（Recharts）
                        </div>
                        <div className="h-44 w-full">
                          <ResponsiveContainer width="100%" height="100%">
                            <BarChart data={chartData} margin={{ top: 4, right: 8, left: -18, bottom: 0 }}>
                              <XAxis
                                dataKey="date"
                                tick={{ fontSize: 12, fill: 'var(--a-fg-muted)' }}
                                axisLine={false}
                                tickLine={false}
                              />
                              <YAxis
                                allowDecimals={false}
                                tick={{ fontSize: 12, fill: 'var(--a-fg-muted)' }}
                                axisLine={false}
                                tickLine={false}
                              />
                              <RechartsTooltip
                                cursor={{ fill: 'var(--a-surface-hover)' }}
                                contentStyle={{
                                  backgroundColor: 'var(--a-surface)',
                                  border: '1px solid var(--a-border)',
                                  borderRadius: '10px',
                                  fontSize: '12px',
                                  color: 'var(--a-fg)',
                                }}
                              />
                              <Bar
                                dataKey="questions"
                                name="有效提问"
                                fill="var(--a-primary)"
                                radius={[5, 5, 0, 0]}
                                maxBarSize={36}
                              />
                            </BarChart>
                          </ResponsiveContainer>
                        </div>
                      </div>
                    )}

                    {usageData.trend && usageData.trend.length > 0 && (
                      <div className="overflow-hidden rounded-xl border border-[var(--a-border)]">
                        <DataTable
                          columns={usageTrendColumns}
                          data={usageData.trend}
                          heightMode="auto"
                          maxHeight="280px"
                          getRowId={(row) => row.date}
                        />
                      </div>
                    )}
                  </div>
                )}
              </TabsContent>
            </Tabs>
          </SheetBody>
        )}

        <SheetFooter>
          <Button variant="ghost" onClick={onClose}>
            关闭
          </Button>
          {tab === 'profile' && canUpdate && (
            <Button type="submit" form="edit-user-profile-form" variant="primary">
              保存修改
            </Button>
          )}
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
};
