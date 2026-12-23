import { CheckCircle, Clock, RefreshCw, XCircle } from 'lucide-react';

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
      return { color: 'success', icon: CheckCircle, text: '已完成', filterValue: 'completed' };
    case '待支付':
    case 'pending':
      return { color: 'warning', icon: Clock, text: '待支付', filterValue: 'pending' };
    case '已到账，正在核对':
    case '待退款':
      return { color: 'warning', icon: Clock, text: status, filterValue: 'all' };
    case '已退款':
    case '已结束':
      return { color: 'default', icon: RefreshCw, text: status, filterValue: 'failed' };
    case '已取消':
    case '支付失败':
    case 'failed':
    case 'cancelled':
      return { color: 'danger', icon: XCircle, text: '已取消', filterValue: 'failed' };
    default:
      return { color: 'default', icon: RefreshCw, text: status, filterValue: 'all' };
  }
}

const INVOICE_STATUS: Record<string, { label: string; color: 'default' | 'warning' | 'primary' | 'success' | 'danger' }> = {
  awaiting_payment: { label: '开票待支付', color: 'warning' },
  pending_issue: { label: '待开票', color: 'warning' },
  processing: { label: '开票中', color: 'primary' },
  on_hold: { label: '暂缓开票', color: 'warning' },
  issued: { label: '已开票', color: 'success' },
  cancelled: { label: '开票已取消', color: 'default' },
  payment_exception: { label: '开票异常到账', color: 'danger' },
};

export function getInvoiceStatusConfig(order: OrderInfo) {
  if (!order.invoice_requested) return { label: '未选择开票，无法后补', color: 'default' } as const;
  return INVOICE_STATUS[order.invoice_status || 'awaiting_payment'] || { label: '开票状态未知', color: 'default' } as const;
}

export function matchesOrder(order: OrderInfo, normalizedQuery: string) {
  // Some historical redemption orders use the entire code as the order number.
  return order.package_name.toLowerCase().includes(normalizedQuery) ||
    (!order.is_cdk && order.order_id.toLowerCase().includes(normalizedQuery));
}
