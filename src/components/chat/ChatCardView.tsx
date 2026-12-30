import React from 'react';
import { useTranslation } from 'react-i18next';
import { BadgeCheck, CircleDollarSign, Clock3 } from 'lucide-react';
import { Badge, Button, type BadgeProps } from '../../admin/ui';
import type { ChatCard, ChatMessage } from './types';
import { paymentMethodLabel } from '../PaymentMethodSelector';
import { formatDateTime } from '../../i18n/format';

export interface ChatCardViewProps {
  message: ChatMessage;
  card: ChatCard;
  scope: 'user' | 'admin';
  /** 用户侧点击支付；管理端不传则只展示状态。 */
  onPayCard?: (message: ChatMessage, card: ChatCard) => void;
  paying?: boolean;
}

const STATUS_VIEW: Record<string, { labelKey: string; tone: BadgeProps['tone'] }> = {
  unpaid: { labelKey: 'status.unpaid', tone: 'warning' },
  pending: { labelKey: 'status.pending', tone: 'warning' },
  paid: { labelKey: 'status.paid', tone: 'success' },
  failed: { labelKey: 'status.failed', tone: 'neutral' },
  received: { labelKey: 'status.received', tone: 'success' },
  review: { labelKey: 'status.review', tone: 'warning' },
  refund_pending: { labelKey: 'status.refund_pending', tone: 'warning' },
  refunded: { labelKey: 'status.refunded', tone: 'neutral' },
};

const ChatCardView: React.FC<ChatCardViewProps> = ({ message, card, scope, onPayCard, paying = false }) => {
  const { t } = useTranslation('user-misc', { keyPrefix: 'chat.card' });

  if (card.kind === 'surcharge') {
    const status = STATUS_VIEW[card.status] || STATUS_VIEW.unpaid;
    const paid = card.status === 'paid';
    return (
      <div
        data-admin-v2-portal=""
        className="w-64 max-w-full overflow-hidden rounded-xl border border-[var(--a-border)] bg-[var(--a-surface)] text-left shadow-sm"
      >
        <div className="flex items-center gap-2 border-b border-[var(--a-warning-border)] bg-[var(--a-warning-soft)] px-3 py-2">
          <CircleDollarSign className="h-4 w-4 shrink-0 text-[var(--a-warning)]" />
          <span className="truncate text-[13.5px] font-semibold text-[var(--a-fg)]">
            {card.title || t('defaultTitle')}
          </span>
          <Badge tone={status.tone} className="ml-auto shrink-0">
            {t(status.labelKey)}
          </Badge>
        </div>
        <div className="space-y-2 px-3 py-2.5">
          <p className="text-2xl font-bold tabular-nums text-[var(--a-danger)]">¥{card.amount}</p>
          {card.note && <p className="text-xs leading-5 text-[var(--a-fg-muted)]">{card.note}</p>}
          <p className="text-[11.5px] text-[var(--a-fg-subtle)]">
            {t('paymentMethod', { method: paymentMethodLabel(card.payment_method) })}
            {paid && card.paid_at ? ` · ${formatDateTime(card.paid_at)}` : ''}
          </p>
          {scope === 'user' && ['unpaid', 'pending', 'failed'].includes(card.status) && (
            <Button
              size="sm"
              variant="primary"
              className="mt-1 w-full"
              loading={paying}
              disabled={!onPayCard}
              onClick={() => onPayCard?.(message, card)}
            >
              {t('payNow')}
            </Button>
          )}
          {paid && (
            <p className="flex items-center gap-1 text-xs text-[var(--a-success)]">
              <BadgeCheck className="h-3.5 w-3.5" /> {t('paidNotice')}
            </p>
          )}
          {!paid && card.status === 'pending' && (
            <p className="flex items-center gap-1 text-xs text-[var(--a-fg-subtle)]">
              <Clock3 className="h-3.5 w-3.5" /> {t('pendingNotice')}
            </p>
          )}
        </div>
      </div>
    );
  }
  return null;
};

export default ChatCardView;
