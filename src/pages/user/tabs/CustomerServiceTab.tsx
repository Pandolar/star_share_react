import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Modal, ModalBody, ModalContent, ModalFooter, ModalHeader, Skeleton } from '@heroui/react';
import { Copy, Headphones } from 'lucide-react';
import i18n from '../../../i18n';
import { formatMoney } from '../../../i18n/format';
import { customerServiceApi } from '../../../services/userApi';
import { useCustomerService } from '../../../contexts/CustomerServiceContext';
import ChatComposer from '../../../components/chat/ChatComposer';
import ChatMessageList from '../../../components/chat/ChatMessageList';
import type { ChatAttachment, ChatCard, ChatCardPayment, ChatConversation, ChatMessage, ChatMessagesPage } from '../../../components/chat/types';
import { newClientMessageId } from '../../../components/chat/types';
import { toast } from '../../../utils/toast';
import { useIsMobile } from '../../../hooks/useIsMobile';
import { generateQRCodeDataUrl } from './subscription/qrCode';
import { paymentMethodLabel } from '../../../components/PaymentMethodSelector';
import { getCheckoutRemainingMs } from './subscription/checkoutExpiry';
import './communityMobile.css';


const fileData = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error(i18n.t('user-misc:customerService.error.readAttachment')));
    reader.readAsDataURL(file);
  });

export default function CustomerServiceTab(): React.ReactElement {
  const { t } = useTranslation('user-misc');
  const { config, loading, unreadByConversation, applyConversationRead, refreshUnread } = useCustomerService();
  const [selected, setSelected] = useState<ChatConversation | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [composerValue, setComposerValue] = useState('');
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const [sending, setSending] = useState(false);
  const [payingCardId, setPayingCardId] = useState<number | null>(null);
  const [cardPayment, setCardPayment] = useState<ChatCardPayment | null>(null);
  const isMobileDevice = useIsMobile();
  const lastMessageId = useRef<number | null>(null);
  const chatSection = useRef<HTMLElement>(null);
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
    const initialLoad = !params.after_id && !params.before_id && !params.silent;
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
      setMessages((previous) =>
        params.after_id
          ? [...previous, ...response.messages.filter((item) => !previous.some((known) => known.id === item.id))]
          : params.before_id
            ? [...response.messages, ...previous]
            : response.messages
      );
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


  const send = async () => {
    if (!composerValue.trim() && !attachments.length) return;
    setSending(true);
    try {
      if (selected) {
        const message = await customerServiceApi.sendMessage({
          conversation_id: selected.id,
          content: composerValue,
          attachment_ids: attachments.map((item) => item.id),
          client_msg_id: newClientMessageId(),
        });
        setMessages((previous) => [...previous, message]);
        updateConversationAfterSend(selected, message);
      } else {
        const conversation = await customerServiceApi.createConversation({
          content: composerValue,
          attachment_ids: attachments.map((attachment) => attachment.id),
          client_msg_id: newClientMessageId(),
          client_context: { page: window.location.pathname, user_agent: navigator.userAgent },
        });
        setSelected(conversation);
        setMessages(conversation.messages || []);
      }
      setComposerValue('');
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

  if (loading) return <Skeleton className="support-loading h-96 rounded-xl" />;
  if (!config || config.provider !== 'builtin') return <div className="py-12 text-center text-default-500">{t('disabled')}</div>;

  return (
    <section ref={chatSection} className="support-chat flex h-[calc(100dvh-12rem)] min-h-[360px] max-h-[720px] flex-col overflow-hidden rounded-xl border border-default-200 bg-content1 sm:h-[min(70vh,720px)] sm:min-h-[520px]">
      <div className="community-desktop-heading border-b border-default-200 p-3">
        <p className="font-semibold">{t('title')}</p>
      </div>
      {typeof config.announcement === 'string' && config.announcement.trim() && <div className="support-announcement border-b border-warning-200 bg-warning-50 px-3 py-2 text-sm text-warning-800">{config.announcement}</div>}
      {selected ? (
        <div className="support-messages min-h-0 flex-1 p-3">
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
          />
        </div>
      ) : (
        <div className="support-welcome flex flex-1 flex-col items-center justify-center px-6 text-center">
          <Headphones size={36} className="mb-3 text-primary" />
          <p className="font-semibold">{config.welcome.title}</p>
          <p className="mt-2 max-w-sm text-sm text-default-500">{config.welcome.message}</p>
        </div>
      )}
      <div className="support-composer border-t border-default-200 p-3">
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
        />
      </div>
      <Modal isOpen={Boolean(cardPayment)} onOpenChange={(open) => { if (!open) setCardPayment(null); }} size="sm" placement="center">
        <ModalContent>
          <ModalHeader>{t('payModal.title')}</ModalHeader>
          <ModalBody className="items-center gap-3">
            <p className="text-sm text-default-500">
              {t('payModal.prompt', { method: paymentMethodLabel(cardPayment?.pay_type || 'alipay'), amount: cardPayment?.payable_amount ? formatMoney(cardPayment.payable_amount) : '¥--' })}
            </p>
            {isMobileDevice && <p className="text-center text-xs text-default-400">{t('payModal.mobileHint')}</p>}
            {cardPayment && (
              <img
                src={generateQRCodeDataUrl(cardPayment.qr_code || cardPayment.payment_url || '')}
                alt={t('payModal.qrAlt')}
                className="h-52 w-52 rounded-lg border border-default-200"
              />
            )}
            <p className="text-xs text-default-400">{t('payModal.afterPayHint')}</p>
          </ModalBody>
          <ModalFooter className="flex-wrap gap-2">
            {cardPayment?.payment_url && (
              <>
                <Button variant="flat" color="primary" onPress={() => window.open(cardPayment.payment_url || '', '_blank')}>
                  {t('payModal.openPayment')}
                </Button>
                <Button variant="flat" startContent={<Copy size={14} />} onPress={() => {
                  void navigator.clipboard.writeText(cardPayment.payment_url || '').then(() => toast.success(t('toast.linkCopied'))).catch(() => toast.error(t('toast.copyFailed')));
                }}>{t('payModal.copyLink')}</Button>
              </>
            )}
            <Button variant="light" onPress={() => setCardPayment(null)}>{t('payModal.close')}</Button>
          </ModalFooter>
        </ModalContent>
      </Modal>
    </section>
  );
}
