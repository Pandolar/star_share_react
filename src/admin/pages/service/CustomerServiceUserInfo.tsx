import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import { RefreshCw } from 'lucide-react';
import adminApiService from '../../../services/adminApi';
import type {
  AdminCsBillingSummary,
  AdminCsConversationDetail,
  AdminCsProductContext,
  AdminCsPurchaseOrder,
} from '../../../types/admin';
import {
  DataTable,
  ErrorState,
  InfoGrid,
  LoadingState,
  type AdminColumnMeta,
} from '../../components';
import {
  Alert,
  Badge,
  Button,
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Separator,
} from '../../ui';

const ORDER_PAGE_SIZE = 10;

const ORDER_TYPE_LABELS: Record<string, string> = {
  initial: '首次购买',
  renewal: '套餐续费',
  upgrade: '套餐升级',
  downgrade: '套餐降级',
  team_initial: '团队首次购买',
  team_change: '团队套餐调整',
  team_renewal: '团队续费',
  surcharge: '客服收款',
};

const formatDateTime = (value: string | null | undefined): string => {
  if (!value) return '-';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '-';
  return new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
};

const formatMoney = (value: string | number | null | undefined): string => {
  if (value === null || value === undefined || value === '') return '-';
  const amount = Number(value);
  return Number.isFinite(amount) ? `¥${amount.toFixed(2)}` : '-';
};

const profileStatus = (status: number): string => (status === 1 ? '正常' : '已禁用');

const BILLING_MODEL_LABELS: Record<string, string> = {
  subscription: '订阅制',
  credits: '积分制',
  one_time: '一次性购买',
  usage: '按量计费',
  seat: '席位制',
  mixed: '混合计费',
  custom: '自定义计费',
};

const BILLING_STATUS_LABELS: Record<string, string> = {
  active: '有效',
  trial: '试用',
  expired: '已过期',
  cancelled: '已取消',
  paid: '已支付',
  pending: '待支付',
  refunded: '已退款',
  failed: '支付失败',
};

const billingStatusTone = (status: string): 'success' | 'warning' | 'danger' | 'neutral' => {
  if (status === 'active' || status === 'paid') return 'success';
  if (status === 'trial' || status === 'pending') return 'warning';
  if (status === 'expired' || status === 'failed') return 'danger';
  return 'neutral';
};

const scalarEntries = (
  value: Record<string, string | number | boolean> | undefined | null,
): Array<[string, string]> =>
  Object.entries(value || {}).map(([key, item]) => [
    key,
    typeof item === 'boolean' ? (item ? '是' : '否') : String(item),
  ]);

type ExternalOrder = NonNullable<NonNullable<AdminCsProductContext['external']>['orders']>[number];
type EntitlementRow = AdminCsBillingSummary['entitlements'][number];

const ProductContextSection: React.FC<{
  data: AdminCsProductContext;
  onRefresh: () => Promise<void>;
}> = ({ data, onRefresh }) => {
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState('');
  const external = data.external;

  const refresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    setRefreshError('');
    try {
      await onRefresh();
    } catch (caught) {
      setRefreshError(caught instanceof Error ? caught.message : '刷新失败');
    } finally {
      setRefreshing(false);
    }
  };

  const externalOrders = useMemo(() => (external?.orders || []).slice(0, 10), [external?.orders]);

  const externalOrderColumns = useMemo<ColumnDef<ExternalOrder, unknown>[]>(
    () => [
      {
        id: 'id',
        header: '订单',
        size: 150,
        cell: ({ row }) => <span className="font-mono text-xs">{row.original.id || '-'}</span>,
      },
      {
        id: 'plan_name',
        header: '套餐',
        size: 160,
        cell: ({ row }) => <span className="text-[13px]">{row.original.plan_name}</span>,
      },
      {
        id: 'amount',
        header: '金额',
        size: 110,
        meta: { align: 'right' } as AdminColumnMeta,
        cell: ({ row }) => (
          <span className="tabular-nums font-medium">
            {row.original.amount} {row.original.currency}
          </span>
        ),
      },
      {
        id: 'status',
        header: '状态',
        size: 96,
        cell: ({ row }) => (
          <Badge tone={billingStatusTone(row.original.status)}>
            {BILLING_STATUS_LABELS[row.original.status] || row.original.status}
          </Badge>
        ),
      },
      {
        id: 'paid_at',
        header: '支付时间',
        size: 150,
        cell: ({ row }) => (
          <span className="text-xs tabular-nums text-[var(--a-fg-muted)]">
            {formatDateTime(row.original.paid_at || row.original.created_at)}
          </span>
        ),
      },
    ],
    [],
  );

  const extraItems = useMemo(
    () =>
      [...scalarEntries(external?.account), ...scalarEntries(external?.extra)].map(
        ([label, value]) => ({ label, value }),
      ),
    [external?.account, external?.extra],
  );

  return (
    <details open className="space-y-3">
      <summary className="cursor-pointer text-sm font-semibold text-[var(--a-fg)]">
        <h3 className="inline">产品侧计费信息</h3>
      </summary>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="neutral">{data.product?.name || '产品'}</Badge>
          {external ? (
            <Badge tone={data.stale ? 'warning' : 'success'}>
              {data.stale ? '数据可能已过期' : '数据正常'}
            </Badge>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {external?.as_of ? (
            <span className="text-xs text-[var(--a-fg-muted)]">
              截至 {formatDateTime(external.as_of)}
            </span>
          ) : null}
          {external?.links?.billing ? (
            <a
              className="text-xs text-[var(--a-primary-text)] underline"
              href={external.links.billing}
              target="_blank"
              rel="noreferrer"
            >
              产品账单
            </a>
          ) : null}
          {external?.links?.orders ? (
            <a
              className="text-xs text-[var(--a-primary-text)] underline"
              href={external.links.orders}
              target="_blank"
              rel="noreferrer"
            >
              产品订单
            </a>
          ) : null}
          {data.can_refresh ? (
            <Button
              size="xs"
              variant="secondary"
              loading={refreshing}
              disabled={refreshing}
              onClick={() => void refresh()}
            >
              {!refreshing && <RefreshCw className="h-3.5 w-3.5" />}
              刷新产品计费信息
            </Button>
          ) : null}
        </div>
      </div>

      {refreshError ? (
        <Alert tone="danger" title="产品计费信息刷新失败">
          {refreshError}
        </Alert>
      ) : null}

      {!external ? (
        !refreshError &&
        (data.error ? (
          <Alert tone="warning" title="产品计费信息未能同步">
            {data.error}
          </Alert>
        ) : (
          <p className="text-sm text-[var(--a-fg-muted)]">该产品暂无订阅或订单数据。</p>
        ))
      ) : (
        <>
          {external.billing ? (
            <div className="flex flex-wrap items-center gap-2 text-sm text-[var(--a-fg-muted)]">
              <Badge tone="neutral">
                {BILLING_MODEL_LABELS[external.billing.model] || external.billing.model}
              </Badge>
              {external.billing.summary ? <span>{external.billing.summary}</span> : null}
            </div>
          ) : null}

          {external.balances?.length ? (
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {external.balances.map((item) => (
                <div
                  key={item.key}
                  className="rounded-xl border border-[var(--a-border)] bg-[var(--a-surface-subtle)] px-3 py-2.5"
                >
                  <div className="text-xs text-[var(--a-fg-muted)]">{item.label}</div>
                  <div className="mt-0.5 text-sm font-semibold tabular-nums text-[var(--a-fg)]">
                    {item.remaining}
                    {item.unit || ''}
                    {typeof item.total === 'number' ? ` / ${item.total}${item.unit || ''}` : ''}
                  </div>
                  {item.reset_at ? (
                    <div className="mt-0.5 text-[11px] text-[var(--a-fg-subtle)]">
                      重置：{formatDateTime(item.reset_at)}
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          ) : null}

          {external.subscriptions?.length ? (
            <div className="divide-y divide-[var(--a-border)] rounded-xl border border-[var(--a-border)] bg-[var(--a-surface-subtle)]">
              {external.subscriptions.map((item, index) => (
                <div
                  key={`${item.id || item.plan_name}-${index}`}
                  className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="text-[13px] font-semibold text-[var(--a-fg)]">
                      {item.plan_name}
                    </div>
                    <div className="text-xs text-[var(--a-fg-muted)]">
                      {[
                        item.expires_at ? `到期：${formatDateTime(item.expires_at)}` : '',
                        typeof item.seats === 'number' ? `席位：${item.seats}` : '',
                        item.auto_renew ? '自动续费' : '',
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </div>
                    {item.features?.length ? (
                      <div className="text-[11px] text-[var(--a-fg-subtle)]">
                        {item.features.join('、')}
                      </div>
                    ) : null}
                  </div>
                  <Badge tone={billingStatusTone(item.status)}>
                    {BILLING_STATUS_LABELS[item.status] || item.status}
                  </Badge>
                </div>
              ))}
            </div>
          ) : null}

          {externalOrders.length > 0 ? (
            <DataTable
              columns={externalOrderColumns}
              data={externalOrders}
              heightMode="auto"
              maxHeight="320px"
              storageKey="cs_user_info_external_orders"
              getRowId={(row, index) => `${row.id || row.plan_name}-${index}`}
            />
          ) : null}

          {extraItems.length > 0 ? <InfoGrid items={extraItems} /> : null}

          {data.error ? (
            <Alert tone="warning" title="最近一次同步失败">
              {data.error}
            </Alert>
          ) : null}
        </>
      )}
    </details>
  );
};

export interface Props {
  conversationId: number | null;
  onClose: () => void;
}

export default function CustomerServiceUserInfo({
  conversationId,
  onClose,
}: Props): React.ReactElement {
  const [loadedDetail, setDetail] = useState<AdminCsConversationDetail | null>(null);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const activeConversationId = useRef<number | null>(null);
  const detail = loadedDetail?.id === conversationId ? loadedDetail : null;

  useEffect(() => {
    if (conversationId === null) {
      activeConversationId.current = null;
      setDetail(null);
      setLoading(false);
      setError(null);
      setPage(1);
      return;
    }

    const isConversationChange = activeConversationId.current !== conversationId;
    activeConversationId.current = conversationId;
    if (isConversationChange && page !== 1) {
      setDetail(null);
      setError(null);
      setPage(1);
      return;
    }

    let cancelled = false;
    if (isConversationChange) setDetail(null);
    setLoading(true);
    setError(null);

    void adminApiService
      .getCsConversation(conversationId, { orders_page: page, orders_page_size: ORDER_PAGE_SIZE })
      .then((result) => {
        if (cancelled || activeConversationId.current !== conversationId) return;
        setDetail(result);
      })
      .catch((requestError: unknown) => {
        if (cancelled || activeConversationId.current !== conversationId) return;
        setError(requestError instanceof Error ? requestError.message : '获取用户资料失败');
      })
      .finally(() => {
        if (!cancelled && activeConversationId.current === conversationId) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [conversationId, page, retry]);

  const purchaseHistory = detail?.purchase_history;
  const totalOrders = purchaseHistory?.total ?? 0;
  const entitlements = useMemo(
    () => detail?.user.billing.entitlements ?? [],
    [detail?.user.billing.entitlements],
  );
  const currentPageOrders = useMemo(
    () => (purchaseHistory?.current_page === page ? purchaseHistory.orders : []),
    [purchaseHistory, page],
  );

  const entitlementColumns = useMemo<ColumnDef<EntitlementRow, unknown>[]>(
    () => [
      {
        id: 'name',
        header: '套餐名称',
        size: 200,
        cell: ({ row }) => <span className="font-medium text-[var(--a-fg)]">{row.original.name}</span>,
      },
      {
        id: 'level',
        header: '级别',
        size: 110,
        cell: ({ row }) => (
          <span className="text-xs text-[var(--a-fg-muted)]">{row.original.level || '-'}</span>
        ),
      },
      {
        id: 'expires_at',
        header: '到期时间',
        size: 160,
        cell: ({ row }) => (
          <span className="text-xs tabular-nums text-[var(--a-fg-muted)]">
            {formatDateTime(row.original.expires_at)}
          </span>
        ),
      },
      {
        id: 'source',
        header: '来源',
        size: 110,
        meta: { align: 'right' } as AdminColumnMeta,
        cell: ({ row }) => (
          <Badge tone="primary">
            {row.original.source === 'team' ? '团队套餐' : '个人套餐'}
          </Badge>
        ),
      },
    ],
    [],
  );

  const orderColumns = useMemo<ColumnDef<AdminCsPurchaseOrder, unknown>[]>(
    () => [
      {
        id: 'order_id',
        header: '订单',
        size: 185,
        cell: ({ row }) => <span className="font-mono text-xs">{row.original.order_id}</span>,
      },
      {
        id: 'package',
        header: '套餐 / 类型',
        size: 200,
        cell: ({ row }) => (
          <div className="space-y-0.5">
            <p className="text-[13px] font-medium text-[var(--a-fg)]">
              {row.original.package_name || '未关联套餐'}
            </p>
            <p className="text-xs text-[var(--a-fg-muted)]">
              {ORDER_TYPE_LABELS[row.original.order_type] || '套餐购买'}
            </p>
          </div>
        ),
      },
      {
        id: 'paid_amount',
        header: '现金实付',
        size: 110,
        meta: { align: 'right' } as AdminColumnMeta,
        cell: ({ row }) => (
          <span className="tabular-nums font-medium">{formatMoney(row.original.paid_amount)}</span>
        ),
      },
      {
        id: 'cashback_credit_amount',
        header: '返利抵扣',
        size: 110,
        meta: { align: 'right' } as AdminColumnMeta,
        cell: ({ row }) => (
          <span className="tabular-nums text-[var(--a-fg-muted)]">
            {formatMoney(row.original.cashback_credit_amount)}
          </span>
        ),
      },
      {
        id: 'paid_at',
        header: '支付时间',
        size: 180,
        cell: ({ row }) => (
          <div className="text-xs tabular-nums">
            <p className="text-[var(--a-fg)]">支付：{formatDateTime(row.original.paid_at)}</p>
            <p className="text-[var(--a-fg-muted)]">
              创建：{formatDateTime(row.original.created_at)}
            </p>
          </div>
        ),
      },
    ],
    [],
  );

  return (
    <Dialog open={conversationId !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent size="xl" className="max-h-[92vh] sm:max-h-[94vh]">
        <DialogHeader>
          <DialogTitle>用户资料与购买记录</DialogTitle>
        </DialogHeader>

        <DialogBody className="space-y-5">
          {loading && !detail ? (
            <LoadingState label="正在加载用户资料…" />
          ) : error && !detail ? (
            <ErrorState message={error} onRetry={() => setRetry((value) => value + 1)} />
          ) : detail ? (
            <>
              {error && (
                <ErrorState
                  message={`购买记录刷新失败：${error}`}
                  onRetry={() => setRetry((value) => value + 1)}
                />
              )}

              <details open className="space-y-3">
                <summary className="cursor-pointer text-sm font-semibold text-[var(--a-fg)]">
                  <h3 className="inline">账号资料</h3>
                </summary>
                <InfoGrid
                  items={[
                    { label: '用户名', value: detail.user.profile.username || '-' },
                    { label: '邮箱', value: detail.user.profile.email || '-' },
                    {
                      label: '账号状态',
                      value: (
                        <Badge tone={detail.user.profile.status === 1 ? 'success' : 'danger'}>
                          {profileStatus(detail.user.profile.status)}
                        </Badge>
                      ),
                    },
                    { label: '注册时间', value: formatDateTime(detail.user.profile.created_at) },
                    {
                      label: '累计购买',
                      value: `${detail.user.billing.paid_orders} 笔 / ${formatMoney(detail.user.billing.paid_amount)}`,
                    },
                    {
                      label: '用户备注（内部可见）',
                      value: (
                        <span className="whitespace-pre-wrap break-words">
                          {detail.user.profile.remarks || '未填写'}
                        </span>
                      ),
                    },
                  ]}
                />
              </details>

              <Separator />

              <details open className="space-y-3">
                <summary className="cursor-pointer text-sm font-semibold text-[var(--a-fg)]">
                  <h3 className="inline">当前套餐</h3>
                </summary>
                <DataTable
                  columns={entitlementColumns}
                  data={entitlements}
                  heightMode="auto"
                  maxHeight="320px"
                  emptyTitle="暂无有效套餐"
                  storageKey="cs_user_info_entitlements"
                  getRowId={(row, index) =>
                    `${row.name}-${row.source}-${row.expires_at ?? 'none'}-${index}`
                  }
                />
              </details>

              {detail.product_context &&
              (detail.product_context.product?.id !== 0 || detail.product_context.external) ? (
                <>
                  <Separator />
                  <ProductContextSection
                    data={detail.product_context}
                    onRefresh={async () => {
                      await adminApiService.refreshCsProductContext(conversationId as number);
                      setRetry((value) => value + 1);
                    }}
                  />
                </>
              ) : null}

              <Separator />

              <details open className="space-y-3">
                <summary className="cursor-pointer text-sm font-semibold text-[var(--a-fg)]">
                  <h3 className="inline">
                    历史购买订单
                    <span className="ml-2 font-normal text-[var(--a-fg-muted)]">
                      共 {totalOrders} 笔
                    </span>
                  </h3>
                </summary>
                <DataTable
                  columns={orderColumns}
                  data={currentPageOrders}
                  loading={loading}
                  heightMode="auto"
                  maxHeight="320px"
                  emptyTitle={error ? '本页订单加载失败，请重试' : '暂无历史购买订单'}
                  page={page}
                  pageSize={ORDER_PAGE_SIZE}
                  total={totalOrders}
                  onPageChange={setPage}
                  storageKey="cs_user_info_orders"
                  getRowId={(row) => String(row.id)}
                />
              </details>
            </>
          ) : null}
        </DialogBody>

        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            关闭
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
