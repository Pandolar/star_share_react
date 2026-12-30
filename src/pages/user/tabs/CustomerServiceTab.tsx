import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Headphones } from 'lucide-react';
import {
  Button,
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Skeleton,
} from '../../../admin/ui';
import i18n from '../../../i18n';
import { formatMoney } from '../../../i18n/format';
import { customerServiceApi } from '../../../services/userApi';
import { useCustomerService } from '../../../contexts/CustomerServiceContext';
import ChatComposer from '../../../components/chat/ChatComposer';
import ChatMessageList from '../../../components/chat/ChatMessageList';
import type { ChatAttachment, ChatCard, ChatCardPayment, ChatConversation, ChatMessage, ChatMessagesPage } from '../../../components/chat/types';
import { newClientMessageId } from '../../../components/chat/types';
import { toast } from '../../../utils/toast';
import { copyToClipboard } from '../../../utils/weChatUtils';
import { useIsMobile } from '../../../hooks/useIsMobile';
import { generateQRCodeDataUrl } from './subscription/qrCode';
import { paymentMethodLabel } from '../../../components/PaymentMethodSelector';
import { getCheckoutRemainingMs } from './subscription/checkoutExpiry';
import { ChatThreadSkeleton } from '../components/UserLoadingSkeleton';
import { UserTabShell } from '../components/UserTabHeader';
import { readUserCache, writeUserCache } from '../stores/useUserCenterCache';
import './communityMobile.css';


const fileData = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error(i18n.t('user-misc:customerService.error.readAttachment')));
    reader.readAsDataURL(file);
  });

export default function CustomerServiceTab(): React.ReactElement {
  const { t } = useTranslation('user-misc', { keyPrefix: 'customerService' });
  const { config, loading, unreadByConversation, applyConversationRead, refreshUnread } = useCustomerService();
  const cachedSupport = readUserCache('support');
  const [selected, setSelected] = useState<ChatConversation | null>(() => cachedSupport?.conversation ?? null);
  const [messages, setMessages] = useState<ChatMessage[]>(() => cachedSupport?.messages ?? []);
  const [hasMore, setHasMore] = useState(() => cachedSupport?.hasMore ?? false);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const hasMessagesRef = useRef(Boolean(cachedSupport?.messages?.length));
  const [loadingMore, setLoadingMore] = useState(false);
  const [composerValue, setComposerValue] = useState('');
  const [quotedReply, setQuotedReply] = useState<{ sender: string; text: string } | null>(null);
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const [sending, setSending] = useState(false);
  const [payingCardId, setPayingCardId] = useState<number | null>(null);
  const [cardPayment, setCardPayment] = useState<ChatCardPayment | null>(null);
  const isMobileDevice = useIsMobile();
  const lastMessageId = useRef<number | null>(null);
  const chatSection = useRef<HTMLElement>(null);
  const composerInputRef = useRef<HTMLTextAreaElement>(null);
  const builtinChatReady = !loading && config?.provider === 'builtin';
  const selectedId = selected?.id;
  useEffect(() => {
    if (!cardPayment) return;
    const remaining = getCheckoutRemainingMs({ expires_at: cardPayment.expires_at, expires_in_seconds: cardPayment.expires_in_seconds ?? undefined });
    const timer = window.setTimeout(() => {
      setCardPayment(null);
      toast.warning(i18n.t('user-misc:customerService.toast.paymentExpired'));
    }, remaining);
    return () => window.clearTimeout(timer);
  }, [cardPayment]);

  useEffect(() => {
    if (cardPayment && messages.some(({ card }) => card?.order_id === cardPayment.order_id && card.status === 'paid')) {
      setCardPayment(null);
    }
  }, [cardPayment, messages]);

  const loadConversation = useCallback(async () => {
    try {
      const conversation = (await customerServiceApi.getConversations())[0] || null;
      const next = conversation
        ? { ...conversation, unread: Number(unreadByConversation[String(conversation.id)] ?? conversation.unread) || 0 }
        : null;
      setSelected((current) => (next && current?.id === next.id ? { ...current, ...next } : next));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : i18n.t('user-misc:customerService.error.loadConversation'));
    }
  }, [unreadByConversation]);

  const loadMessages = useCallback(async (conversationId: number, params: { after_id?: number; before_id?: number; silent?: boolean } = {}): Promise<ChatMessagesPage> => {
    const initialLoad = !params.after_id && !params.before_id && !params.silent && !hasMessagesRef.current;
    setLoadingMessages(initialLoad);
    if (params.before_id) setLoadingMore(true);
    try {
      const response = await customerServiceApi.getMessages({ conversation_id: conversationId, limit: 30, after_id: params.after_id, before_id: params.before_id });
      // 系统消息（如卡片到账通知）意味着既有消息状态可能变化：整页静默重拉一次以刷新卡片状态。
      if (params.after_id && response.messages.some((item) => item.role === 'system')) {
        return loadMessages(conversationId, { silent: true });
      }
      const readConversation = { ...response.conversation, unread: 0, user_unread: 0 };
      setSelected((current) => (current?.id === conversationId ? readConversation : current));
      setMessages((previous) => {
        const nextMessages = params.after_id
          ? [...previous, ...response.messages.filter((item) => !previous.some((known) => known.id === item.id))]
          : params.before_id
            ? [...response.messages, ...previous]
            : response.messages;
        hasMessagesRef.current = nextMessages.length > 0;
        writeUserCache('support', {
          conversation: readConversation,
          messages: nextMessages,
          hasMore: response.has_more,
        });
        return nextMessages;
      });
      setHasMore(response.has_more);
      if (!params.before_id) applyConversationRead(conversationId, response.unread);
      return { ...response, conversation: readConversation };
    } catch (error) {
      if (!params.silent) toast.error(error instanceof Error ? error.message : i18n.t('user-misc:customerService.error.loadMessages'));
      throw error;
    } finally {
      if (initialLoad) setLoadingMessages(false);
      if (params.before_id) setLoadingMore(false);
    }
  }, [applyConversationRead]);

  useEffect(() => {
    lastMessageId.current = messages.length ? messages[messages.length - 1].id : null;
  }, [messages]);
  useEffect(() => {
    if (config?.provider === 'builtin') void loadConversation();
  }, [config?.provider, loadConversation]);
  useEffect(() => {
    if (!selectedId) return;
    void loadMessages(selectedId).catch(() => {});
  }, [loadMessages, selectedId]);
  useEffect(() => {
    if (!selectedId || config?.provider !== 'builtin') return;
    const conversationId = selectedId;
    let cancelled = false;
    let timeout: number | undefined;
    let delay = 15_000;
    const schedule = () => {
      window.clearTimeout(timeout);
      if (!cancelled && !document.hidden && document.hasFocus()) timeout = window.setTimeout(tick, delay);
    };
    const tick = async () => {
      if (cancelled || document.hidden || !document.hasFocus()) return;
      try {
        await loadMessages(conversationId, { after_id: lastMessageId.current ?? undefined, silent: true });
        delay = 15_000;
      } catch {
        delay = Math.min(delay * 2, 60_000);
      }
      schedule();
    };
    const refreshActivePage = () => {
      window.clearTimeout(timeout);
      if (!cancelled && !document.hidden && document.hasFocus()) {
        delay = 15_000;
        void refreshUnread(true);
        void loadConversation();
        void tick();
      }
    };
    const pause = () => {
      window.clearTimeout(timeout);
    };
    schedule();
    document.addEventListener('visibilitychange', refreshActivePage);
    window.addEventListener('focus', refreshActivePage);
    window.addEventListener('blur', pause);
    return () => {
      cancelled = true;
      window.clearTimeout(timeout);
      document.removeEventListener('visibilitychange', refreshActivePage);
      window.removeEventListener('focus', refreshActivePage);
      window.removeEventListener('blur', pause);
    };
  }, [config?.provider, loadConversation, loadMessages, refreshUnread, selectedId]);

  const uploadAttachment = async (file: File) =>
    customerServiceApi.uploadAttachment({ data_base64: await fileData(file), filename: file.name, mime_type: file.type, conversation_id: selected?.id });

  const updateConversationAfterSend = (conversation: ChatConversation, message: ChatMessage) => {
    const next = {
      ...conversation,
      status: 'open' as const,
      closed_at: null,
      closed_by: null,
      last_message_at: message.created_at,
      last_message_preview: message.content || t('attachmentPreview'),
      last_message_role: message.role,
    };
    setSelected((current) => (current?.id === next.id ? next : current));
  };


  const handleCopyMessage = useCallback((text: string) => {
    void copyToClipboard(text).then((ok) => {
      if (ok) toast.success(i18n.t('user-misc:chat.messageList.copied'));
      else toast.error(i18n.t('user-misc:chat.messageList.copyFailed'));
    });
  }, []);

  const handleQuoteMessage = useCallback((quote: { sender: string; text: string }) => {
    setQuotedReply(quote);
    window.requestAnimationFrame(() => composerInputRef.current?.focus());
  }, []);

  const send = async () => {
    if (!composerValue.trim() && !attachments.length) return;
    const quotePrefix = quotedReply
      ? `> ${quotedReply.text.replace(/\s+/g, ' ').trim().slice(0, 140)}\n\n`
      : '';
    const finalContent = `${quotePrefix}${composerValue}`;
    setSending(true);
    try {
      if (selected) {
        const message = await customerServiceApi.sendMessage({
          conversation_id: selected.id,
          content: finalContent,
          attachment_ids: attachments.map((item) => item.id),
          client_msg_id: newClientMessageId(),
        });
        setMessages((previous) => [...previous, message]);
        updateConversationAfterSend(selected, message);
      } else {
        const conversation = await customerServiceApi.createConversation({
          content: finalContent,
          attachment_ids: attachments.map((attachment) => attachment.id),
          client_msg_id: newClientMessageId(),
          client_context: { page: window.location.pathname, user_agent: navigator.userAgent },
        });
        setSelected(conversation);
        setMessages(conversation.messages || []);
      }
      setComposerValue('');
      setQuotedReply(null);
      setAttachments([]);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('error.sendFailed'));
    } finally {
      setSending(false);
    }
  };

  const payCard = async (message: ChatMessage, _card: ChatCard) => {
    setPayingCardId(message.id);
    try {
      const payment = await customerServiceApi.payCard({ message_id: message.id, device: isMobileDevice ? 'mobile' : 'pc' });
      if (payment.status === 'paid') {
        toast.success(t('toast.alreadyPaid'));
        if (selected) await loadMessages(selected.id, { silent: true }).catch(() => {});
        return;
      }
      // 手机端先展示支付信息弹窗，再自动跳转；跳转失败时仍可在弹窗里手动打开。
      setCardPayment(payment);
      if (isMobileDevice && payment.payment_url) {
        toast.success(t('toast.openingPayment'));
        window.setTimeout(() => { window.location.href = payment.payment_url as string; }, 200);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('error.createPayment'));
    } finally {
      setPayingCardId(null);
    }
  };

  useEffect(() => {
    const section = chatSection.current;
    const viewport = window.visualViewport;
    if (!isMobileDevice || !builtinChatReady || !section || !viewport) return;

    // The on-screen keyboard can shrink the visual viewport without changing 100dvh.
    const fitVisibleViewport = () => {
      if (viewport.scale !== 1) {
        section.style.removeProperty('--support-visible-height');
        return;
      }
      const visibleHeight = viewport.height + viewport.offsetTop - section.getBoundingClientRect().top;
      section.style.setProperty('--support-visible-height', `${Math.max(0, visibleHeight)}px`);
    };
    fitVisibleViewport();
    viewport.addEventListener('resize', fitVisibleViewport);
    viewport.addEventListener('scroll', fitVisibleViewport);
    return () => {
      viewport.removeEventListener('resize', fitVisibleViewport);
      viewport.removeEventListener('scroll', fitVisibleViewport);
      section.style.removeProperty('--support-visible-height');
    };
  }, [builtinChatReady, isMobileDevice]);

  if (loading) {
    return (
      <UserTabShell
        icon={<Headphones />}
        title={t('title')}
        subtitle={t('subtitle')}
        bodyFlush
      >
        <div className="support-loading flex h-full min-h-[380px] flex-1 flex-col overflow-hidden bg-[var(--a-surface)]">
          <div className="min-h-0 flex-1 bg-[var(--a-surface-subtle)] px-4">
            <ChatThreadSkeleton label={t('title')} />
          </div>
          <div className="border-t border-[var(--a-border)] p-4">
            <Skeleton className="h-24 w-full rounded-xl" />
          </div>
        </div>
      </UserTabShell>
    );
  }
  if (!config || config.provider !== 'builtin') {
    return (
      <UserTabShell icon={<Headphones />} title={t('title')} subtitle={t('subtitle')}>
        <div className="py-16 text-center text-[14px] text-[var(--a-fg-muted)]">{t('disabled')}</div>
      </UserTabShell>
    );
  }

  return (
    <UserTabShell
      icon={<Headphones />}
      title={t('title')}
      subtitle={t('subtitle')}
      bodyFlush
    >
      <section
        ref={chatSection}
        className="support-chat flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-[var(--a-surface)]"
      >
      {typeof config.announcement === 'string' && config.announcement.trim() && (
        <div className="support-announcement border-b border-[var(--a-warning-border)] bg-[var(--a-warning-soft)] px-5 py-2.5 text-[13px] text-[var(--a-warning)]">
          {config.announcement}
        </div>
      )}
      {selected ? (
        <div className="support-messages min-h-0 flex-1 bg-[var(--a-surface-subtle)] px-4 py-3">
          <ChatMessageList
            messages={messages}
            conversationKey={selected.id}
            selfRole="user"
            loading={loadingMessages}
            hasMore={hasMore}
            loadingMore={loadingMore}
            onLoadMore={() => {
              if (messages[0]) void loadMessages(selected.id, { before_id: messages[0].id }).catch(() => {});
            }}
            scope="user"
            onPayCard={(message, card) => void payCard(message, card)}
            payingCardId={payingCardId}
            onCopyText={handleCopyMessage}
            onQuoteText={handleQuoteMessage}
          />
        </div>
      ) : (
        <div className="support-welcome flex flex-1 flex-col items-center justify-center bg-[var(--a-surface-subtle)] px-6 text-center">
          <span className="mb-3 inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--a-primary-soft)] text-[var(--a-primary-text)]">
            <Headphones size={24} />
          </span>
          <p className="text-[15px] font-semibold text-[var(--a-fg)]">{config.welcome.title}</p>
          <p className="mt-1.5 max-w-sm text-[13.5px] leading-relaxed text-[var(--a-fg-muted)]">
            {config.welcome.message}
          </p>
        </div>
      )}
      <div className="support-composer border-t border-[var(--a-border)] bg-[var(--a-surface)] p-3.5">
        <ChatComposer
          value={composerValue}
          onValueChange={setComposerValue}
          onSend={() => void send()}
          sending={sending}
          placeholder={selected ? t('placeholder.active') : t('placeholder.start')}
          maxLength={config.limits.max_content_length}
          attachmentConfig={config.attachments}
          attachments={attachments}
          onAttachmentsChange={setAttachments}
          uploadAttachment={uploadAttachment}
          quotedReply={quotedReply}
          onClearQuote={() => setQuotedReply(null)}
          inputRef={composerInputRef}
        />
      </div>
      <Dialog
        open={Boolean(cardPayment)}
        onOpenChange={(open) => {
          if (!open) setCardPayment(null);
        }}
      >
        <DialogContent size="sm">
          <DialogHeader>
            <DialogTitle>{t('payModal.title')}</DialogTitle>
          </DialogHeader>
          <DialogBody className="flex flex-col items-center gap-3 text-center">
            <p className="text-[13.5px] text-[var(--a-fg-muted)]">
              {t('payModal.prompt', {
                method: paymentMethodLabel(cardPayment?.pay_type || 'alipay'),
                amount: cardPayment?.payable_amount ? formatMoney(cardPayment.payable_amount) : '¥--',
              })}
            </p>
            {isMobileDevice && (
              <p className="text-xs text-[var(--a-fg-subtle)]">{t('payModal.mobileHint')}</p>
            )}
            {cardPayment && (
              <img
                src={generateQRCodeDataUrl(cardPayment.qr_code || cardPayment.payment_url || '')}
                alt={t('payModal.qrAlt')}
                className="h-52 w-52 rounded-xl border border-[var(--a-border)] bg-white p-2"
              />
            )}
            <p className="text-xs text-[var(--a-fg-subtle)]">{t('payModal.afterPayHint')}</p>
          </DialogBody>
          <DialogFooter className="flex-wrap gap-2">
            {cardPayment?.payment_url && (
              <>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => window.open(cardPayment.payment_url || '', '_blank')}
                >
                  {t('payModal.openPayment')}
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    void copyToClipboard(cardPayment.payment_url || '').then((ok) => {
                      if (ok) toast.success(t('toast.linkCopied'));
                      else toast.error(t('toast.copyFailed'));
                    });
                  }}
                >
                  <Copy size={14} />
                  {t('payModal.copyLink')}
                </Button>
              </>
            )}
            <Button variant="ghost" size="sm" onClick={() => setCardPayment(null)}>
              {t('payModal.close')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      </section>
    </UserTabShell>
  );
}
