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

const ACTIVE_POLL_MS = 3_000;
const UNFOCUSED_POLL_MS = 5_000;
const IDLE_POLL_MS = 8_000;
const IDLE_THRESHOLD_MS = 120_000;
const POST_SEND_BURST_MS = 1_200;

const mergeChatMessages = (
  previous: ChatMessage[],
  incoming: ChatMessage[],
  mode: 'replace' | 'after' | 'before',
): ChatMessage[] => {
  if (mode === 'replace') {
    const byId = new Map<number, ChatMessage>();
    // Preserve any newer messages already delivered/sent while the full snapshot was in flight.
    const latestIncomingId = incoming.length ? incoming[incoming.length - 1].id : 0;
    for (const item of incoming) byId.set(item.id, item);
    for (const item of previous) {
      if (item.id > latestIncomingId && !byId.has(item.id)) byId.set(item.id, item);
    }
    return Array.from(byId.values()).sort((a, b) => a.id - b.id);
  }
  const byId = new Map<number, ChatMessage>();
  const ordered = mode === 'before' ? [...incoming, ...previous] : [...previous, ...incoming];
  for (const item of ordered) byId.set(item.id, item);
  return Array.from(byId.values()).sort((a, b) => a.id - b.id);
};

const broadcastCsSync = (kind: 'sent' | 'read', conversationId?: number) => {
  if (typeof BroadcastChannel === 'undefined') return;
  try {
    const channel = new BroadcastChannel('star-cs-sync');
    channel.postMessage({ kind, conversationId, at: Date.now() });
    channel.close();
  } catch {
    // Ignore storage/channel restrictions in restricted iframes.
  }
};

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
  const lastMessageId = useRef<number | null>(
    cachedSupport?.messages?.length ? cachedSupport.messages[cachedSupport.messages.length - 1].id : null,
  );
  const unreadByConversationRef = useRef(unreadByConversation);
  unreadByConversationRef.current = unreadByConversation;
  const hasMoreRef = useRef(hasMore);
  hasMoreRef.current = hasMore;
  const lastActivityAtRef = useRef(Date.now());
  const fullLoadSeqRef = useRef(0);
  const inflightIncrementalRef = useRef<Promise<ChatMessagesPage> | null>(null);
  const triggerSoonPollRef = useRef<((delayMs: number) => void) | null>(null);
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
        ? { ...conversation, unread: Number(unreadByConversationRef.current[String(conversation.id)] ?? conversation.unread) || 0 }
        : null;
      setSelected((current) => (next && current?.id === next.id ? { ...current, ...next } : next));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : i18n.t('user-misc:customerService.error.loadConversation'));
    }
  }, []);

  const loadMessages = useCallback(async (conversationId: number, params: { after_id?: number; before_id?: number; silent?: boolean } = {}): Promise<ChatMessagesPage> => {
    const isIncremental = Boolean(params.after_id);
    if (isIncremental && inflightIncrementalRef.current) {
      return inflightIncrementalRef.current;
    }
    const initialLoad = !params.after_id && !params.before_id && !params.silent && !hasMessagesRef.current;
    const seq = !params.after_id && !params.before_id ? ++fullLoadSeqRef.current : fullLoadSeqRef.current;
    if (initialLoad) setLoadingMessages(true);
    if (params.before_id) setLoadingMore(true);

    const run = (async (): Promise<ChatMessagesPage> => {
      try {
        const response = await customerServiceApi.getMessages({
          conversation_id: conversationId,
          limit: 30,
          after_id: params.after_id,
          before_id: params.before_id,
        });
        // Discard stale full-snapshot response if a newer full load started.
        if (!params.after_id && !params.before_id && seq !== fullLoadSeqRef.current) {
          return response;
        }
        // 系统消息（如卡片到账通知）意味着既有消息状态可能变化：整页静默重拉一次以刷新卡片状态。
        if (params.after_id && response.messages.some((item) => item.role === 'system')) {
          return loadMessages(conversationId, { silent: true });
        }
        if (params.after_id && response.messages.length > 0) {
          lastActivityAtRef.current = Date.now();
        }
        const readConversation = { ...response.conversation, unread: 0, user_unread: 0 };
        setSelected((current) => (current?.id === conversationId ? readConversation : current));
        const nextHasMore = params.after_id ? hasMoreRef.current : response.has_more;
        if (!params.after_id) {
          hasMoreRef.current = response.has_more;
          setHasMore(response.has_more);
        }
        setMessages((previous) => {
          const mode = params.after_id ? 'after' : params.before_id ? 'before' : 'replace';
          const nextMessages = mergeChatMessages(previous, response.messages, mode);
          hasMessagesRef.current = nextMessages.length > 0;
          lastMessageId.current = nextMessages.length ? nextMessages[nextMessages.length - 1].id : null;
          writeUserCache('support', {
            conversation: readConversation,
            messages: nextMessages,
            hasMore: nextHasMore,
          });
          return nextMessages;
        });
        if (!params.before_id) applyConversationRead(conversationId, response.unread);
        return { ...response, conversation: readConversation };
      } catch (error) {
        if (!params.silent) toast.error(error instanceof Error ? error.message : i18n.t('user-misc:customerService.error.loadMessages'));
        throw error;
      } finally {
        if (initialLoad) setLoadingMessages(false);
        if (params.before_id) setLoadingMore(false);
        if (isIncremental) inflightIncrementalRef.current = null;
      }
    })();

    if (isIncremental) inflightIncrementalRef.current = run;
    return run;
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
  // Whenever unread count for the open conversation becomes > 0 (e.g. from CustomerServiceContext poll), immediately fetch new messages.
  const currentConversationUnread = selectedId ? Number(unreadByConversation[String(selectedId)] || 0) : 0;
  useEffect(() => {
    if (!selectedId || config?.provider !== 'builtin' || currentConversationUnread <= 0 || document.hidden) return;
    lastActivityAtRef.current = Date.now();
    void loadMessages(selectedId, { after_id: lastMessageId.current ?? undefined, silent: true }).catch(() => {});
  }, [config?.provider, currentConversationUnread, loadMessages, selectedId]);

  // If the user has no conversation yet, still watch for server-created or cross-tab conversations gently while visible.
  useEffect(() => {
    if (selectedId || config?.provider !== 'builtin') return;
    const check = () => {
      if (!document.hidden) void loadConversation();
    };
    const timer = window.setInterval(check, 10_000);
    document.addEventListener('visibilitychange', check);
    window.addEventListener('focus', check);
    window.addEventListener('online', check);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('focus', check);
      window.removeEventListener('online', check);
    };
  }, [config?.provider, loadConversation, selectedId]);

  useEffect(() => {
    if (!selectedId || config?.provider !== 'builtin') return;
    const conversationId = selectedId;
    let cancelled = false;
    let timeout: number | undefined;
    let errorBackoffMs = 0;

    const computeNextDelay = (): number => {
      if (errorBackoffMs > 0) return errorBackoffMs;
      if (!document.hasFocus()) return UNFOCUSED_POLL_MS;
      const idleFor = Date.now() - lastActivityAtRef.current;
      return idleFor > IDLE_THRESHOLD_MS ? IDLE_POLL_MS : ACTIVE_POLL_MS;
    };

    const schedule = (overrideMs?: number) => {
      window.clearTimeout(timeout);
      if (cancelled || document.hidden) return;
      timeout = window.setTimeout(() => {
        void tick();
      }, overrideMs ?? computeNextDelay());
    };

    const tick = async () => {
      if (cancelled || document.hidden) return;
      try {
        await loadMessages(conversationId, { after_id: lastMessageId.current ?? undefined, silent: true });
        errorBackoffMs = 0;
      } catch {
        errorBackoffMs = errorBackoffMs ? Math.min(errorBackoffMs * 2, 30_000) : 6_000;
      }
      schedule();
    };

    const refreshActivePage = () => {
      window.clearTimeout(timeout);
      if (cancelled || document.hidden) return;
      lastActivityAtRef.current = Date.now();
      errorBackoffMs = 0;
      void refreshUnread(true);
      void tick();
    };

    const onBlur = () => {
      // Do NOT stop polling on blur (split-screen / multi-monitor should stay live); just reschedule at gentle visible-unfocused cadence.
      if (!cancelled && !document.hidden) schedule(UNFOCUSED_POLL_MS);
    };

    triggerSoonPollRef.current = (delayMs: number) => {
      lastActivityAtRef.current = Date.now();
      errorBackoffMs = 0;
      schedule(delayMs);
    };

    schedule();
    document.addEventListener('visibilitychange', refreshActivePage);
    window.addEventListener('focus', refreshActivePage);
    window.addEventListener('online', refreshActivePage);
    window.addEventListener('blur', onBlur);

    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        channel = new BroadcastChannel('star-cs-sync');
        channel.onmessage = () => {
          if (!cancelled && !document.hidden) {
            lastActivityAtRef.current = Date.now();
            void tick();
          }
        };
      } catch {
        channel = null;
      }
    }

    return () => {
      cancelled = true;
      triggerSoonPollRef.current = null;
      window.clearTimeout(timeout);
      document.removeEventListener('visibilitychange', refreshActivePage);
      window.removeEventListener('focus', refreshActivePage);
      window.removeEventListener('online', refreshActivePage);
      window.removeEventListener('blur', onBlur);
      channel?.close();
    };
  }, [config?.provider, loadMessages, refreshUnread, selectedId]);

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
        const nextConversation: ChatConversation = {
          ...selected,
          status: 'open',
          closed_at: null,
          closed_by: null,
          last_message_at: message.created_at,
          last_message_preview: message.content || t('attachmentPreview'),
          last_message_role: message.role,
        };
        setMessages((previous) => {
          const nextMessages = mergeChatMessages(previous, [message], 'after');
          hasMessagesRef.current = nextMessages.length > 0;
          lastMessageId.current = nextMessages.length ? nextMessages[nextMessages.length - 1].id : null;
          writeUserCache('support', {
            conversation: nextConversation,
            messages: nextMessages,
            hasMore: hasMoreRef.current,
          });
          return nextMessages;
        });
        updateConversationAfterSend(selected, message);
        // Trigger a quick burst poll so fast AI/agent replies arrive almost immediately.
        triggerSoonPollRef.current?.(POST_SEND_BURST_MS);
        broadcastCsSync('sent', selected.id);
      } else {
        const conversation = await customerServiceApi.createConversation({
          content: finalContent,
          attachment_ids: attachments.map((attachment) => attachment.id),
          client_msg_id: newClientMessageId(),
          client_context: { page: window.location.pathname, user_agent: navigator.userAgent },
        });
        const initialMessages = conversation.messages || [];
        setSelected(conversation);
        setMessages(initialMessages);
        hasMessagesRef.current = initialMessages.length > 0;
        lastMessageId.current = initialMessages.length ? initialMessages[initialMessages.length - 1].id : null;
        writeUserCache('support', {
          conversation,
          messages: initialMessages,
          hasMore: false,
        });
        lastActivityAtRef.current = Date.now();
        broadcastCsSync('sent', conversation.id);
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
