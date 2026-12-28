import React, { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Button,
  Divider,
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader,
  Pagination,
  Spinner,
  Table,
  TableBody,
  TableCell,
  TableColumn,
  TableHeader,
  TableRow,
} from '@heroui/react';
import { RefreshCw } from 'lucide-react';
import adminApiService from '../../services/adminApi';
import type { AdminCsConversationDetail, AdminCsProductContext } from '../../types/admin';
import { ErrorBlock, LoadingBlock, StatusChip } from '../../admin/ui';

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
  subscription: '订阅制', credits: '积分制', one_time: '一次性购买', usage: '按量计费', seat: '席位制', mixed: '混合计费', custom: '自定义计费',
};
const BILLING_STATUS_LABELS: Record<string, string> = {
  active: '有效', trial: '试用', expired: '已过期', cancelled: '已取消', paid: '已支付', pending: '待支付', refunded: '已退款', failed: '支付失败',
};
const billingStatusTone = (status: string): 'success' | 'warning' | 'danger' | 'neutral' => {
  if (status === 'active' || status === 'paid') return 'success';
  if (status === 'trial' || status === 'pending') return 'warning';
  if (status === 'expired' || status === 'failed') return 'danger';
  return 'neutral';
};
const scalarEntries = (value: Record<string, string | number | boolean> | undefined | null): Array<[string, string]> =>
  Object.entries(value || {}).map(([key, item]) => [key, typeof item === 'boolean' ? (item ? '是' : '否') : String(item)]);

const ProductContextSection: React.FC<{ data: AdminCsProductContext; onRefresh: () => Promise<void> }> = ({ data, onRefresh }) => {
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState('');
  const external = data.external;
  const refresh = async () => {
    if (refreshing) return;
    setRefreshing(true); setRefreshError('');
    try { await onRefresh(); }
    catch (caught) { setRefreshError(caught instanceof Error ? caught.message : '刷新失败'); }
    finally { setRefreshing(false); }
  };
  return (
    <details open className="space-y-3">
      <summary className="cursor-pointer text-sm font-semibold"><h3 className="inline">产品侧计费信息</h3></summary>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <StatusChip>{data.product?.name || '产品'}</StatusChip>
          {external ? <StatusChip tone={data.stale ? 'warning' : 'success'}>{data.stale ? '数据可能已过期' : '数据正常'}</StatusChip> : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {external?.as_of ? <span className="text-xs text-default-500">截至 {formatDateTime(external.as_of)}</span> : null}
          {external?.links?.billing ? <a className="text-xs text-primary underline" href={external.links.billing} target="_blank" rel="noreferrer">产品账单</a> : null}
          {external?.links?.orders ? <a className="text-xs text-primary underline" href={external.links.orders} target="_blank" rel="noreferrer">产品订单</a> : null}
          {data.can_refresh ? <Button size="sm" variant="flat" isLoading={refreshing} isDisabled={refreshing} startContent={<RefreshCw className="h-4 w-4" />} onPress={() => void refresh()}>刷新产品计费信息</Button> : null}
        </div>
      </div>
      {refreshError ? <Alert color="danger" title="产品计费信息刷新失败" description={refreshError} /> : null}
      {!external ? (!refreshError && (data.error ? <Alert color="warning" title="产品计费信息未能同步" description={data.error} /> : <p className="text-sm text-default-500">该产品暂无订阅或订单数据。</p>)) : <>
        {external.billing ? (
          <p className="text-sm text-default-600">
            <StatusChip>{BILLING_MODEL_LABELS[external.billing.model] || external.billing.model}</StatusChip>
            {external.billing.summary ? <span className="ml-2">{external.billing.summary}</span> : null}
          </p>
        ) : null}
        {external.balances?.length ? (
          <div className="admin-resource-list">
            {external.balances.map((item) => (
              <div key={item.key}>
                <span>{item.label}</span>
                <strong>{item.remaining}{item.unit || ''}{typeof item.total === 'number' ? ` / ${item.total}${item.unit || ''}` : ''}</strong>
                {item.reset_at ? <small>重置：{formatDateTime(item.reset_at)}</small> : null}
              </div>
            ))}
          </div>
        ) : null}
        {external.subscriptions?.length ? (
          <div className="admin-list-rows">
            {external.subscriptions.map((item, index) => (
              <div key={`${item.id || item.plan_name}-${index}`} className="admin-list-row">
                <div>
                  <strong>{item.plan_name}</strong>
                  <small>
                    {[
                      item.expires_at ? `到期：${formatDateTime(item.expires_at)}` : '',
                      typeof item.seats === 'number' ? `席位：${item.seats}` : '',
                      item.auto_renew ? '自动续费' : '',
                    ].filter(Boolean).join(' · ')}
                  </small>
                  {item.features?.length ? <small>{item.features.join('、')}</small> : null}
                </div>
                <div><StatusChip tone={billingStatusTone(item.status)}>{BILLING_STATUS_LABELS[item.status] || item.status}</StatusChip></div>
              </div>
            ))}
          </div>
        ) : null}
        {external.orders?.length ? (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead><tr><th>订单</th><th>套餐</th><th className="num">金额</th><th>状态</th><th>支付时间</th></tr></thead>
              <tbody>
                {external.orders.slice(0, 10).map((item, index) => (
                  <tr key={`${item.id || item.plan_name}-${index}`}>
                    <td className="font-mono text-xs">{item.id || '-'}</td>
                    <td>{item.plan_name}</td>
                    <td className="num">{item.amount} {item.currency}</td>
                    <td><StatusChip tone={billingStatusTone(item.status)}>{BILLING_STATUS_LABELS[item.status] || item.status}</StatusChip></td>
                    <td className="text-xs text-default-500">{formatDateTime(item.paid_at || item.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
        {scalarEntries(external.account).length || scalarEntries(external.extra).length ? (
          <div className="admin-kv-grid">
            {[...scalarEntries(external.account), ...scalarEntries(external.extra)].map(([key, value]) => (
              <div key={key}><span>{key}</span><strong>{value}</strong></div>
            ))}
          </div>
        ) : null}
        {data.error ? <Alert color="warning" variant="flat" title="最近一次同步失败" description={data.error} /> : null}
      </>}
    </details>
  );
};

export interface Props {
  conversationId: number | null;
  onClose: () => void;
}

export default function CustomerServiceUserInfo({ conversationId, onClose }: Props): React.ReactElement {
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

    void adminApiService.getCsConversation(conversationId, { orders_page: page, orders_page_size: ORDER_PAGE_SIZE })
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
  const totalPages = Math.max(1, Math.ceil(totalOrders / ORDER_PAGE_SIZE));
  const entitlements = detail?.user.billing.entitlements ?? [];

  return (
    <Modal
      isOpen={conversationId !== null}
      onClose={onClose}
      size="4xl"
      scrollBehavior="inside"
      classNames={{ base: 'max-h-[92vh] sm:max-h-[94vh]' }}
    >
      <ModalContent>
        <ModalHeader>用户资料与购买记录</ModalHeader>
        <ModalBody className="gap-5">
          {loading && !detail ? (
            <LoadingBlock label="正在加载用户资料…" />
          ) : error && !detail ? (
            <ErrorBlock error={error} onRetry={() => setRetry((value) => value + 1)} />
          ) : detail ? <>
            {error && <Alert color="danger" title="购买记录刷新失败" description={error} endContent={<Button size="sm" variant="flat" onPress={() => setRetry((value) => value + 1)}>重试</Button>} />}
            <details open className="space-y-3">
              <summary className="cursor-pointer text-sm font-semibold"><h3 className="inline">账号资料</h3></summary>
              <div className="admin-kv-grid">
                <div><span>用户名</span><strong className="break-all">{detail.user.profile.username || '-'}</strong></div>
                <div><span>邮箱</span><strong className="break-all">{detail.user.profile.email || '-'}</strong></div>
                <div><span>账号状态</span><strong>{profileStatus(detail.user.profile.status)}</strong></div>
                <div><span>注册时间</span><strong>{formatDateTime(detail.user.profile.created_at)}</strong></div>
                <div><span>累计购买</span><strong>{detail.user.billing.paid_orders} 笔 / {formatMoney(detail.user.billing.paid_amount)}</strong></div>
                <div><span>用户备注（内部可见）</span><strong className="whitespace-pre-wrap break-words">{detail.user.profile.remarks || '未填写'}</strong></div>
              </div>
            </details>

            <Divider />

            <details open className="space-y-3">
              <summary className="cursor-pointer text-sm font-semibold"><h3 className="inline">当前套餐</h3></summary>
              {entitlements.length === 0 ? <p className="text-sm text-default-500">暂无有效套餐</p> : (
                <div className="admin-list-rows">
                  {entitlements.map((item, index) => (
                    <div key={`${item.name}-${item.source}-${item.expires_at}-${index}`} className="admin-list-row">
                      <div>
                        <strong>{item.name}</strong>
                        <small>级别：{item.level || '-'} · 到期：{formatDateTime(item.expires_at)}</small>
                      </div>
                      <div><StatusChip tone="accent">{item.source === 'team' ? '团队套餐' : '个人套餐'}</StatusChip></div>
                    </div>
                  ))}
                </div>
              )}
            </details>

            {detail.product_context && (detail.product_context.product?.id !== 0 || detail.product_context.external) ? <>
              <Divider />
              <ProductContextSection data={detail.product_context} onRefresh={async () => {
                await adminApiService.refreshCsProductContext(conversationId as number);
                setRetry((value) => value + 1);
              }} />
            </> : null}

            <Divider />

            <details open className="space-y-3">
              <summary className="cursor-pointer text-sm font-semibold"><h3 className="inline">历史购买订单<span className="ml-2 font-normal text-default-500">共 {totalOrders} 笔</span></h3></summary>
              <Table aria-label="历史购买订单" classNames={{ wrapper: 'overflow-x-auto', table: 'min-w-[760px]' }}>
                <TableHeader><TableColumn>订单</TableColumn><TableColumn>套餐 / 类型</TableColumn><TableColumn>现金实付</TableColumn><TableColumn>返利抵扣</TableColumn><TableColumn>支付时间</TableColumn></TableHeader>
                <TableBody isLoading={loading} loadingContent={<Spinner label="正在加载本页订单…" />} emptyContent={<div className="admin-empty-hint">{error ? '本页订单加载失败，请重试' : '暂无历史购买订单'}</div>}>
                  {(purchaseHistory?.current_page === page ? purchaseHistory.orders : []).map((order) => (
                    <TableRow key={order.id}>
                      <TableCell><span className="font-mono text-xs">{order.order_id}</span></TableCell>
                      <TableCell><div className="space-y-1"><p className="text-sm">{order.package_name || '未关联套餐'}</p><p className="text-xs text-default-500">{ORDER_TYPE_LABELS[order.order_type] || '套餐购买'}</p></div></TableCell>
                      <TableCell>{formatMoney(order.paid_amount)}</TableCell>
                      <TableCell>{formatMoney(order.cashback_credit_amount)}</TableCell>
                      <TableCell><div className="text-xs"><p>支付：{formatDateTime(order.paid_at)}</p><p className="text-default-500">创建：{formatDateTime(order.created_at)}</p></div></TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              {totalPages > 1 && <div className="admin-pager"><span>第 {page} / {totalPages} 页</span><Pagination page={page} total={totalPages} showControls onChange={setPage} /></div>}
            </details>
          </> : null}
        </ModalBody>
        <ModalFooter><Button variant="light" onPress={onClose}>关闭</Button></ModalFooter>
      </ModalContent>
    </Modal>
  );
}
