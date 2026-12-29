import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  CircleDollarSign,
  Mail,
  Pencil,
  ReceiptText,
  RefreshCw,
  ShieldCheck,
  StickyNote,
  UserRound,
} from 'lucide-react';
import { IdentityAvatar } from '../../../components/identity/IdentityAvatar';
import { useAdminAuth } from '../../../contexts/AdminAuthContext';
import adminApiService from '../../../services/adminApi';
import type { AdminCsConversation, AdminCsConversationDetail } from '../../../types/admin';
import { ErrorState, InspectorOrdersSkeleton } from '../../components';
import {
  adminToast,
  Badge,
  Button,
  Checkbox,
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  SimpleTooltip,
  StatusDot,
  Textarea,
} from '../../ui';

const ORDER_PAGE_SIZE = 8;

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

const INVOICE_STATUS_LABELS: Record<string, string> = {
  awaiting_payment: '待支付',
  pending_issue: '待开票',
  processing: '开票中',
  on_hold: '暂缓开票',
  issued: '已开票',
  cancelled: '已取消',
  payment_exception: '支付异常',
};

const invoiceStatusTone = (status?: string | null): 'success' | 'warning' | 'danger' | 'neutral' => {
  if (status === 'issued') return 'success';
  if (status === 'cancelled' || status === 'payment_exception') return 'danger';
  if (['awaiting_payment', 'pending_issue', 'processing', 'on_hold'].includes(status || '')) return 'warning';
  return 'neutral';
};

const formatDateTime = (value: string | null | undefined): string => {
  if (!value) return '-';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '-' : date.toLocaleString('zh-CN', { hour12: false });
};

export interface PaymentCardPrefill {
  title?: string;
  amount?: string;
  note?: string;
}

export interface CustomerServiceContextPanelProps {
  conversation: AdminCsConversation;
  onOpenPaymentCard: (prefill?: PaymentCardPrefill) => void;
  onUpdateUserRemark: (remark: string) => Promise<void>;
  onRefreshMessages?: () => void;
  className?: string;
}

/**
 * Veynode-styled right inspector panel for Customer Service:
 * User Profile & Internal Remarks, Active Entitlements & Quick Actions, Purchase History.
 */
const CustomerServiceContextPanel: React.FC<CustomerServiceContextPanelProps> = ({
  conversation,
  onOpenPaymentCard,
  onUpdateUserRemark,
  onRefreshMessages,
  className,
}) => {
  const { can } = useAdminAuth();
  const canCreateInvoice = can('invoice.create');
  const canEditRemark = can('customer_service.conversation.manage');
  const [detail, setDetail] = useState<AdminCsConversationDetail | null>(null);
  const [ordersPage, setOrdersPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [remarkEditing, setRemarkEditing] = useState(false);
  const [remarkDraft, setRemarkDraft] = useState('');
  const [remarkSaving, setRemarkSaving] = useState(false);
  const [invoiceOpen, setInvoiceOpen] = useState(false);
  const [invoiceAmount, setInvoiceAmount] = useState('');
  const [invoiceEmail, setInvoiceEmail] = useState('');
  const [invoiceNotice, setInvoiceNotice] = useState(true);
  const [invoiceSaving, setInvoiceSaving] = useState(false);
  const [guideSending, setGuideSending] = useState(false);
  const requestId = useRef(0);

  const load = useCallback(
    async (page: number) => {
      const current = ++requestId.current;
      setLoading(true);
      setLoadError('');
      try {
        const data = await adminApiService.getCsConversation(conversation.id, {
          orders_page: page,
          orders_page_size: ORDER_PAGE_SIZE,
        });
        if (current !== requestId.current) return;
        setDetail(data);
      } catch (error) {
        if (current === requestId.current) {
          setLoadError(error instanceof Error ? error.message : '请稍后重试。');
        }
      } finally {
        if (current === requestId.current) setLoading(false);
      }
    },
    [conversation.id],
  );

  useEffect(() => {
    setDetail(null);
    setOrdersPage(1);
    setRemarkEditing(false);
    void load(1);
  }, [load]);

  const user = conversation.user;
  const billing = user.billing;
  const orders = detail?.purchase_history.orders || [];
  const orderPages = Math.max(1, Math.ceil((detail?.purchase_history.total || 0) / ORDER_PAGE_SIZE));

  const startRemarkEdit = () => {
    setRemarkDraft(user.profile.remarks || '');
    setRemarkEditing(true);
  };

  const saveRemark = async () => {
    if (remarkSaving) return;
    setRemarkSaving(true);
    try {
      await onUpdateUserRemark(remarkDraft.trim());
      setRemarkEditing(false);
    } finally {
      setRemarkSaving(false);
    }
  };

  const openInvoice = () => {
    setInvoiceAmount('');
    setInvoiceEmail(user.profile.email || '');
    setInvoiceNotice(true);
    setInvoiceOpen(true);
  };

  const sendInvoiceGuide = async () => {
    if (guideSending) return;
    setGuideSending(true);
    try {
      const rawHost = (conversation as { source_domain?: string | null }).source_domain || '';
      const host = rawHost.replace(/^https?:\/\//i, '').split('/')[0];
      const origin = host ? `https://${host}` : window.location.origin;
      const link = `${origin}/user-center?tab=profile&openEdit=billing_profile`;
      await adminApiService.sendCsMessage({
        conversation_id: conversation.id,
        content: `您好，开具发票需要您先填写开票信息（发票抬头和税号）。\n请点击链接直接填写：${link}\n也可以在「个人主页 → 账号管理 → 开票主体」里填写。填好后回复我，我马上为您补开发票。`,
        attachment_ids: [],
      });
      adminToast.success('已把开票资料填写指引发送给用户');
      onRefreshMessages?.();
    } catch (error) {
      adminToast.error(error instanceof Error ? error.message : '发送指引失败');
    } finally {
      setGuideSending(false);
    }
  };

  const submitInvoice = async () => {
    if (invoiceSaving) return;
    setInvoiceSaving(true);
    try {
      const result = await adminApiService.createManualInvoice({
        user_id: user.id,
        amount: invoiceAmount.trim(),
        email: invoiceEmail.trim() || undefined,
        send_notice: invoiceNotice,
      });
      adminToast.success(
        result.notice_sent ? '开票信息已补录，并已提示用户' : '开票信息已补录，进入待开票队列',
      );
      setInvoiceOpen(false);
    } catch (error) {
      adminToast.error(error instanceof Error ? error.message : '补录开票失败');
    } finally {
      setInvoiceSaving(false);
    }
  };

  return (
    <div className={`flex min-h-0 flex-col overflow-y-auto ${className || ''}`}>
      <div className="divide-y divide-[var(--a-border)]">
        {loadError && (
          <div className="p-4">
            <ErrorState message={`购买记录加载失败：${loadError}`} onRetry={() => void load(ordersPage)} />
          </div>
        )}

        {/* Section 1: User Profile & Remark */}
        <section className="p-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[var(--a-fg)]">
              <UserRound className="h-3.5 w-3.5 text-[var(--a-fg-muted)]" />
              用户资料
            </h3>
            <SimpleTooltip content="刷新用户信息和购买记录">
              <button
                type="button"
                aria-label="刷新用户信息和购买记录"
                disabled={loading}
                onClick={() => void load(ordersPage)}
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-[var(--a-fg-muted)] transition-colors hover:bg-[var(--a-surface-hover)] hover:text-[var(--a-fg)] disabled:opacity-40"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              </button>
            </SimpleTooltip>
          </div>

          <div className="mt-3 flex items-start gap-2.5">
            <IdentityAvatar
              userId={user.id}
              name={user.profile.username || user.profile.email || undefined}
              size={38}
            />
            <div className="min-w-0 flex-1 space-y-1 text-xs">
              <p className="truncate font-medium text-[var(--a-fg)]" title={user.profile.email || '-'}>
                {user.profile.email || '-'}
              </p>
              <div className="flex flex-wrap items-center gap-2 text-[var(--a-fg-muted)] tabular-nums">
                <span>ID #{user.id}</span>
                <span>·</span>
                <StatusDot tone={user.profile.status === 1 ? 'success' : 'danger'} className="text-xs">
                  {user.profile.status === 1 ? '正常' : '已禁用'}
                </StatusDot>
              </div>
              <p className="text-[11.5px] tabular-nums text-[var(--a-fg-subtle)]">
                注册：{formatDateTime(user.profile.created_at)}
              </p>
            </div>
          </div>

          {/* Internal Remark */}
          <div className="mt-3.5 rounded-xl border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1 text-[11.5px] font-medium text-[var(--a-fg-muted)]">
                <StickyNote className="h-3.5 w-3.5" />
                内部备注
              </span>
              {canEditRemark && !remarkEditing && (
                <button
                  type="button"
                  aria-label="编辑用户备注"
                  onClick={startRemarkEdit}
                  className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--a-fg-muted)] transition-colors hover:bg-[var(--a-surface-hover)] hover:text-[var(--a-fg)]"
                >
                  <Pencil className="h-3 w-3" />
                </button>
              )}
            </div>

            {remarkEditing ? (
              <div className="mt-2 space-y-2">
                <Textarea
                  value={remarkDraft}
                  onChange={(e) => setRemarkDraft(e.target.value.slice(0, 255))}
                  disabled={remarkSaving}
                  rows={3}
                  placeholder="输入仅内部可见的备注…"
                  className="min-h-[68px] text-xs"
                />
                <div className="flex justify-end gap-1.5">
                  <Button
                    size="xs"
                    variant="ghost"
                    disabled={remarkSaving}
                    onClick={() => setRemarkEditing(false)}
                  >
                    取消
                  </Button>
                  <Button
                    size="xs"
                    variant="primary"
                    loading={remarkSaving}
                    onClick={() => void saveRemark()}
                  >
                    保存
                  </Button>
                </div>
              </div>
            ) : (
              <p
                title={canEditRemark ? '双击编辑备注' : undefined}
                onDoubleClick={() => {
                  if (canEditRemark && !remarkEditing && !remarkSaving) startRemarkEdit();
                }}
                className={`mt-1.5 whitespace-pre-wrap break-words text-xs leading-relaxed ${
                  canEditRemark ? 'cursor-text' : ''
                } ${user.profile.remarks ? 'text-[var(--a-warning)]' : 'text-[var(--a-fg-subtle)]'}`}
              >
                {user.profile.remarks || (canEditRemark ? '暂无备注（双击添加）' : '暂无备注')}
              </p>
            )}
          </div>
        </section>

        {/* Section 2: Entitlements & Quick Billing Actions */}
        <section className="p-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[var(--a-fg)]">
              <ShieldCheck className="h-3.5 w-3.5 text-[var(--a-fg-muted)]" />
              当前权益
            </h3>
            <span className="text-[11.5px] tabular-nums text-[var(--a-fg-muted)]">
              {billing.paid_orders} 单 · ¥{billing.paid_amount.toFixed(2)}
            </span>
          </div>

          <div className="mt-2.5 space-y-2">
            {billing.has_entitlement ? (
              billing.entitlements.map((item) => (
                <div
                  key={`${item.name}-${item.expires_at}`}
                  className="rounded-xl border border-[var(--a-border)] bg-[var(--a-surface-subtle)] px-3 py-2 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-medium text-[var(--a-fg)]">{item.name}</span>
                    <Badge tone={item.source === 'team' ? 'primary' : 'neutral'}>
                      {item.source === 'team' ? '团队' : '个人'}
                    </Badge>
                  </div>
                  <p className="mt-1 text-[11.5px] tabular-nums text-[var(--a-fg-muted)]">
                    到期：{formatDateTime(item.expires_at)}
                  </p>
                </div>
              ))
            ) : (
              <p className="rounded-xl border border-dashed border-[var(--a-border)] px-3 py-2.5 text-center text-xs text-[var(--a-fg-subtle)]">
                暂无有效权益
              </p>
            )}
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2">
            <Button
              size="sm"
              variant="outline"
              className="w-full justify-center"
              onClick={() => onOpenPaymentCard()}
            >
              <CircleDollarSign className="h-3.5 w-3.5 text-[var(--a-warning)]" />
              收款卡片
            </Button>

            {canCreateInvoice &&
              (billing.billing_profile?.title ? (
                <Button
                  size="sm"
                  variant="secondary"
                  className="w-full justify-center"
                  onClick={openInvoice}
                >
                  <ReceiptText className="h-3.5 w-3.5 text-[var(--a-primary-text)]" />
                  补开发票
                </Button>
              ) : (
                <SimpleTooltip content="发送开票资料填写指引给用户，附直达填写链接">
                  <Button
                    size="sm"
                    variant="secondary"
                    className="w-full justify-center"
                    loading={guideSending}
                    onClick={() => void sendInvoiceGuide()}
                  >
                    <ReceiptText className="h-3.5 w-3.5 text-[var(--a-primary-text)]" />
                    提示填开票
                  </Button>
                </SimpleTooltip>
              ))}
          </div>
        </section>

        {/* Section 3: Purchase History */}
        <section className="p-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[var(--a-fg)]">
              <ReceiptText className="h-3.5 w-3.5 text-[var(--a-fg-muted)]" />
              购买记录
            </h3>
            {detail?.purchase_history.total ? (
              <span className="text-[11.5px] tabular-nums text-[var(--a-fg-subtle)]">
                共 {detail.purchase_history.total} 笔
              </span>
            ) : null}
          </div>

          {loading ? (
            <InspectorOrdersSkeleton rows={4} />
          ) : loadError ? null : orders.length ? (
            <div className="mt-2.5 divide-y divide-[var(--a-border)]">
              {orders.map((order) => (
                <div key={order.id} className="py-2.5 first:pt-0 last:pb-0">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="truncate font-medium text-[var(--a-fg)]">
                      {order.package_name || `订单 ${order.order_id}`}
                    </span>
                    <span className="shrink-0 font-semibold tabular-nums text-[var(--a-fg)]">
                      ¥{order.paid_amount || '--'}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center justify-between gap-2 text-[11.5px] text-[var(--a-fg-muted)]">
                    <span>{ORDER_TYPE_LABELS[order.order_type] || order.order_type}</span>
                    <span className="tabular-nums">{formatDateTime(order.paid_at || order.created_at)}</span>
                  </div>
                  {order.invoice_requested && (
                    <div className="mt-1.5">
                      <Badge tone={invoiceStatusTone(order.invoice_status)}>
                        {INVOICE_STATUS_LABELS[order.invoice_status || ''] || '已申请开票'}
                      </Badge>
                    </div>
                  )}
                </div>
              ))}

              {orderPages > 1 && (
                <div className="flex items-center justify-between pt-3 text-xs text-[var(--a-fg-muted)]">
                  <button
                    type="button"
                    disabled={ordersPage <= 1 || loading}
                    onClick={() => {
                      const next = ordersPage - 1;
                      setOrdersPage(next);
                      void load(next);
                    }}
                    className="inline-flex h-7 items-center gap-1 rounded-md px-2 hover:bg-[var(--a-surface-hover)] hover:text-[var(--a-fg)] disabled:pointer-events-none disabled:opacity-40"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                    上一页
                  </button>
                  <span className="tabular-nums">
                    {ordersPage} / {orderPages}
                  </span>
                  <button
                    type="button"
                    disabled={ordersPage >= orderPages || loading}
                    onClick={() => {
                      const next = ordersPage + 1;
                      setOrdersPage(next);
                      void load(next);
                    }}
                    className="inline-flex h-7 items-center gap-1 rounded-md px-2 hover:bg-[var(--a-surface-hover)] hover:text-[var(--a-fg)] disabled:pointer-events-none disabled:opacity-40"
                  >
                    下一页
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </div>
          ) : (
            <p className="mt-2.5 rounded-xl border border-dashed border-[var(--a-border)] px-3 py-4 text-center text-xs text-[var(--a-fg-subtle)]">
              暂无购买记录
            </p>
          )}
        </section>
      </div>

      {/* Manual Invoice Dialog */}
      <Dialog
        open={invoiceOpen}
        onOpenChange={(open) => {
          if (!invoiceSaving) setInvoiceOpen(open);
        }}
      >
        <DialogContent size="md">
          <DialogHeader>
            <DialogTitle>补开发票</DialogTitle>
            <DialogDescription>不绑定具体套餐订单，按实际收款金额补录至待开票队列。</DialogDescription>
          </DialogHeader>
          <DialogBody className="space-y-3.5">
            <div className="rounded-xl border border-[var(--a-primary-soft-border)] bg-[var(--a-primary-soft)] p-3 text-xs">
              <p className="font-semibold text-[var(--a-fg)]">用户开票资料（本人填写，不可代改）</p>
              <p className="mt-1 text-[var(--a-fg-muted)]">
                抬头：<span className="text-[var(--a-fg)]">{billing.billing_profile?.title || '-'}</span>
              </p>
              <p className="text-[var(--a-fg-muted)]">
                税号：<span className="text-[var(--a-fg)]">{billing.billing_profile?.tax_number || '（未填写）'}</span>
              </p>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="cs-invoice-amount" className="block text-xs font-medium text-[var(--a-fg-muted)]">
                开票金额（元）<span className="ml-0.5 text-[var(--a-danger)]">*</span>
              </label>
              <Input
                id="cs-invoice-amount"
                type="number"
                min={0.01}
                step={0.01}
                autoFocus
                disabled={invoiceSaving}
                placeholder="手动输入开票金额"
                value={invoiceAmount}
                onChange={(e) => setInvoiceAmount(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="cs-invoice-email" className="block text-xs font-medium text-[var(--a-fg-muted)]">
                接收邮箱（可选）
              </label>
              <Input
                id="cs-invoice-email"
                type="email"
                disabled={invoiceSaving}
                value={invoiceEmail}
                onChange={(e) => setInvoiceEmail(e.target.value)}
                startIcon={<Mail className="h-3.5 w-3.5" />}
              />
            </div>

            <label className="flex cursor-pointer items-center gap-2 text-xs text-[var(--a-fg)]">
              <Checkbox
                checked={invoiceNotice}
                disabled={invoiceSaving}
                onCheckedChange={(v) => setInvoiceNotice(v === true)}
              />
              <span>
                在会话中提示用户「{invoiceAmount.trim() || 'xxx'}元发票正在补录流程中」
              </span>
            </label>
          </DialogBody>
          <DialogFooter>
            <Button variant="ghost" disabled={invoiceSaving} onClick={() => setInvoiceOpen(false)}>
              取消
            </Button>
            <Button
              variant="primary"
              loading={invoiceSaving}
              disabled={!invoiceAmount.trim() || Number(invoiceAmount) <= 0}
              onClick={() => void submitInvoice()}
            >
              确认补录
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default CustomerServiceContextPanel;
