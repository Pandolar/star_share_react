import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MessageCircle } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import {
  Button,
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../admin/ui';
import '../../admin/styles/admin.css';
import { useCustomerService } from '../../contexts/CustomerServiceContext';
import { ChatwootFloatingButton } from './ChatwootFloatingButton';
import { useWhiteLabel } from '../../contexts/WhiteLabelContext';

export default function CustomerServiceEntry({ mode }: { mode: 'user' | 'guest' }): React.ReactElement | null {
  const { t } = useTranslation('user-misc', { keyPrefix: 'chat.entry' });
  const { config, provider, unread } = useCustomerService();
  const { customer_service_url: customerServiceUrl, features } = useWhiteLabel();
  const navigate = useNavigate();
  const [guestHintOpen, setGuestHintOpen] = useState(false);

  // 只有内置客服才会上报未读数：Chatwoot 入口与关闭状态都走不到这里。
  const builtin = config?.provider === 'builtin' ? config : null;

  if (!features.customer_service) return null;
  if (customerServiceUrl) {
    return (
      <button
        type="button"
        data-admin-v2-portal=""
        aria-label={t('contactSupport')}
        title={t('contactSupport')}
        onClick={() => window.open(customerServiceUrl, '_blank', 'noopener,noreferrer')}
        className="fixed bottom-5 right-5 z-50 inline-flex h-12 w-12 items-center justify-center rounded-xl bg-[var(--a-primary)] text-white shadow-md transition-colors hover:bg-[var(--a-primary-hover)]"
      >
        <MessageCircle size={22} strokeWidth={2.25} />
      </button>
    );
  }
  if (provider === 'chatwoot') return <ChatwootFloatingButton mode={mode} />;
  if (!builtin || !builtin.entry.floating_enabled) return null;
  if (mode === 'guest' && !builtin.entry.guest_enabled) return null;

  const isLeft = builtin.entry.floating_position === 'left';
  const displayedUnread = unread > builtin.badge.max_display ? `${builtin.badge.max_display}+` : unread;
  const showBadge = mode === 'user' && builtin.badge.enabled && builtin.badge.show_on_floating && unread > 0;

  const handleClick = () => {
    if (mode === 'guest') {
      setGuestHintOpen(true);
      return;
    }
    navigate('/user-center?tab=support');
  };

  return (
    <>
      <div
        data-admin-v2-portal=""
        className={`fixed bottom-5 ${isLeft ? 'left-5' : 'right-5'} z-50 flex items-center gap-2.5`}
      >
        {builtin.entry.floating_bubble && (
          <div className="pointer-events-none rounded-xl border border-[var(--a-border)] bg-[var(--a-surface)] px-3 py-2 text-[13.5px] font-medium text-[var(--a-fg)] shadow-sm">
            {builtin.entry.floating_bubble}
          </div>
        )}
        <div className="relative">
          <button
            type="button"
            aria-label={t('contactSupport')}
            title={t('contactSupport')}
            onClick={handleClick}
            className="inline-flex h-12 w-12 items-center justify-center rounded-xl border border-white/20 bg-[var(--a-primary)] text-white shadow-md transition-colors hover:bg-[var(--a-primary-hover)]"
          >
            <MessageCircle size={22} strokeWidth={2.25} />
          </button>
          {showBadge && (
            <span className="pointer-events-none absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full border-2 border-[var(--a-surface)] bg-[var(--a-danger)] px-1 text-[10px] font-bold leading-none text-white tabular-nums">
              {displayedUnread}
            </span>
          )}
        </div>
      </div>

      <Dialog open={guestHintOpen} onOpenChange={setGuestHintOpen}>
        <DialogContent size="sm">
          <DialogHeader>
            <DialogTitle>{t('modalTitle')}</DialogTitle>
          </DialogHeader>
          <DialogBody className="text-[14px] leading-relaxed text-[var(--a-fg-muted)]">
            {builtin.entry.guest_login_hint}
          </DialogBody>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setGuestHintOpen(false)}>
              {t('cancel')}
            </Button>
            <Button variant="primary" onClick={() => navigate('/login')}>
              {t('goLogin')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
