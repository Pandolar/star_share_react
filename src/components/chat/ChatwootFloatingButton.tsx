/**
 * Chatwoot 浮动客服按钮（零 HeroUI）
 */
import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { MessageCircle, X } from 'lucide-react';
import { ChatwootWidget, toggleChatwoot } from './ChatwootWidget';
import { useWhiteLabel } from '../../contexts/WhiteLabelContext';

type ChatwootMode = 'auto' | 'guest' | 'user';

interface ChatwootFloatingButtonProps {
  mode?: ChatwootMode;
}

export const ChatwootFloatingButton: React.FC<ChatwootFloatingButtonProps> = ({
  mode = 'auto',
}) => {
  const { t } = useTranslation('user-misc', { keyPrefix: 'chat.entry' });
  const { features } = useWhiteLabel();
  const [isOpen, setIsOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    const handleChatwootOpen = () => {
      setIsOpen(true);
      setUnreadCount(0);
    };
    const handleChatwootClose = () => setIsOpen(false);

    window.addEventListener('chatwoot:open', handleChatwootOpen);
    window.addEventListener('chatwoot:close', handleChatwootClose);
    return () => {
      window.removeEventListener('chatwoot:open', handleChatwootOpen);
      window.removeEventListener('chatwoot:close', handleChatwootClose);
    };
  }, []);
  if (!features.customer_service) return null;

  return (
    <>
      <ChatwootWidget mode={mode} hideMessageBubble />
      <div data-admin-v2-portal="" className="fixed bottom-5 right-5 z-50">
        <button
          type="button"
          onClick={() => toggleChatwoot(isOpen ? 'close' : 'open')}
          className={`relative inline-flex h-12 w-12 items-center justify-center rounded-xl border border-white/20 text-white shadow-md transition-colors duration-200 ${
            isOpen
              ? 'bg-zinc-800 hover:bg-zinc-700'
              : 'bg-[var(--a-primary)] hover:bg-[var(--a-primary-hover)]'
          }`}
          aria-label={isOpen ? t('closeSupport') : t('openSupport')}
          title={isOpen ? t('closeSupport') : t('contactSupport')}
        >
          {isOpen ? <X size={21} strokeWidth={2.25} /> : <MessageCircle size={22} strokeWidth={2.25} />}
          {!isOpen && unreadCount > 0 && (
            <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full border-2 border-white bg-[var(--a-danger)] px-1 text-[10px] font-bold leading-none text-white">
              {unreadCount > 99 ? '99+' : unreadCount}
            </span>
          )}
        </button>
      </div>
    </>
  );
};
