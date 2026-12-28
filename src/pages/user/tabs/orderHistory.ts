import { CheckCircle, Clock, RefreshCw, XCircle } from 'lucide-react';
import i18n from '../../../i18n';

export interface OrderInfo {
  order_id: string;
  package_name: string;
  status: string;
  created_at: string | null;
  is_cdk: boolean;
  checkout_id?: string | null;
  invoice_requested?: boolean;
  invoice_status?: 'not_requested' | 'awaiting_payment' | 'pending_issue' | 'processing' | 'on_hold' | 'issued' | 'cancelled' | 'payment_exception' | null;
  invoice_delivery_workdays?: number | null;
  payable_amount?: number | null;
  paid_amount?: number | null;
}

export type OrderStatus = 'all' | 'completed' | 'pending' | 'failed';

export interface OrderStatusConfig {
  color: 'default' | 'success' | 'warning' | 'danger';
  icon: typeof CheckCircle;
  text: string;
  filterValue: OrderStatus;
}

export function getOrderStatusConfig(status: string): OrderStatusConfig {
  switch (status) {
    case '已支付':
    case '已完成':
    case 'paid':
    case 'completed':
      return { color: 'success', icon: CheckCircle, text: i18n.t('user-orders:status.completed'), filterValue: 'completed' };
    case '待支付':
    case 'pending':
      return { color: 'warning', icon: Clock, text: i18n.t('user-orders:status.pending'), filterValue: 'pending' };
    case '已到账，正在核对':
      return { color: 'warning', icon: Clock, text: i18n.t('user-orders:status.reconciling'), filterValue: 'all' };
    case '待退款':
      return { color: 'warning', icon: Clock, text: i18n.t('user-orders:status.refundPending'), filterValue: 'all' };
    case '已退款':
      return { color: 'default', icon: RefreshCw, text: i18n.t('user-orders:status.refunded'), filterValue: 'failed' };
    case '已结束':
      return { color: 'default', icon: RefreshCw, text: i18n.t('user-orders:status.ended'), filterValue: 'failed' };
    case '已取消':
    case '支付失败':
    case 'failed':
    case 'cancelled':
      return { color: 'danger', icon: XCircle, text: i18n.t('user-orders:status.cancelled'), filterValue: 'failed' };
    default:
      return { color: 'default', icon: RefreshCw, text: status, filterValue: 'all' };
  }
}

const INVOICE_STATUS: Record<string, { labelKey: string; color: 'default' | 'warning' | 'primary' | 'success' | 'danger' }> = {
  awaiting_payment: { labelKey: 'invoiceStatus.awaiting_payment', color: 'warning' },
  pending_issue: { labelKey: 'invoiceStatus.pending_issue', color: 'warning' },
  processing: { labelKey: 'invoiceStatus.processing', color: 'primary' },
  on_hold: { labelKey: 'invoiceStatus.on_hold', color: 'warning' },
  issued: { labelKey: 'invoiceStatus.issued', color: 'success' },
  cancelled: { labelKey: 'invoiceStatus.cancelled', color: 'default' },
  payment_exception: { labelKey: 'invoiceStatus.payment_exception', color: 'danger' },
};

export function getInvoiceStatusConfig(order: OrderInfo) {
  if (!order.invoice_requested) return { label: i18n.t('user-orders:invoiceStatus.notRequested'), color: 'default' } as const;
  const config = INVOICE_STATUS[order.invoice_status || 'awaiting_payment'];
  if (!config) return { label: i18n.t('user-orders:invoiceStatus.unknown'), color: 'default' } as const;
  return { label: i18n.t(`user-orders:${config.labelKey}`), color: config.color } as const;
}

export function matchesOrder(order: OrderInfo, normalizedQuery: string) {
  // Some historical redemption orders use the entire code as the order number.
  return order.package_name.toLowerCase().includes(normalizedQuery) ||
    (!order.is_cdk && order.order_id.toLowerCase().includes(normalizedQuery));
}
