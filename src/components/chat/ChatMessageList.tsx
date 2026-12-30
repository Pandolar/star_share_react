import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { IdentityAvatar } from '../identity/IdentityAvatar';
import { ArrowDown, Copy, CornerUpLeft, Download, FileText, MessageSquareQuote, Undo2 } from 'lucide-react';
import { Button, SimpleTooltip, Skeleton } from '../../admin/ui';
import { openAdminImageViewer } from '../../admin/lib/imageViewer';
import i18n from '../../i18n';
import { formatDateTime } from '../../i18n/format';
import type { ChatAttachment, ChatCard, ChatMessage } from './types';
import { CHAT_RECALL_CONTENT_TYPE, CHAT_RECALL_NOTICE } from './types';
import { buildAttachmentUrl, fetchAttachmentBlob, formatBytes } from './attachmentCache';
import ChatCardView from './ChatCardView';

export interface ChatImageGalleryItem {
  url: string;
  alt?: string;
}

export interface ChatMessageListProps {
  messages: ChatMessage[];
  conversationKey?: string | number | null;
  selfRole: 'user' | 'admin';
  loading?: boolean;
  hasMore?: boolean;
  loadingMore?: boolean;
  onLoadMore?: () => void;
  emptyText?: string;
  scope: 'user' | 'admin';
  /** 撤回时限（分钟）；提供后管理端可对窗口内的自己消息发起撤回。 */
  recallWindowMinutes?: number;
  onRecall?: (message: ChatMessage) => void;
  userLastReadMessageId?: number | null;
  onInspectKnowledge?: (messageId: number) => void;
  /** 用户侧点击卡片支付。 */
  onPayCard?: (message: ChatMessage, card: ChatCard) => void;
  payingCardId?: number | null;
  /** 可选自定义图片预览器（管理端客服工作台用于接入 Viewer.js 多图画廊）。 */
  onPreviewImage?: (url: string, alt?: string, gallery?: ChatImageGalleryItem[], initialIndex?: number) => void;
  /** 复制消息文本回调。 */
  onCopyText?: (text: string) => void;
  /** 引用回复回调。 */
  onQuoteText?: (quote: { sender: string; text: string }) => void;
}

const relativeTime = (value: string): string => {
  const seconds = Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 1000));
  if (seconds < 60) return i18n.t('user-misc:chat.messageList.justNow');
  if (seconds < 3600) return i18n.t('user-misc:chat.messageList.minutesAgo', { count: Math.floor(seconds / 60) });
  if (seconds < 86400) return i18n.t('user-misc:chat.messageList.hoursAgo', { count: Math.floor(seconds / 3600) });
  return i18n.t('user-misc:chat.messageList.daysAgo', { count: Math.floor(seconds / 86400) });
};

const URL_PATTERN = /https?:\/\/[^\s<>"'，。；：！？、\u3000-\u303f\u4e00-\u9fff\uff00-\uffef]+/g;
const URL_TERMINAL_PUNCTUATION = /[.,;:!?，。；：！？、】【]+$/;

const safeHttpUrl = (value: string): string | null => {
  try {
    const url = new URL(value);
    return (url.protocol === 'http:' || url.protocol === 'https:') && Boolean(url.hostname) ? url.href : null;
  } catch {
    return null;
  }
};

const trimUrl = (candidate: string): string => {
  let href = candidate.replace(URL_TERMINAL_PUNCTUATION, '');
  // A closing parenthesis belongs to a URL only when its opener is also inside it.
  while ((href.endsWith(')') && (href.match(/\(/g)?.length || 0) < (href.match(/\)/g)?.length || 0))
    || (href.endsWith('）') && (href.match(/（/g)?.length || 0) < (href.match(/）/g)?.length || 0))) href = href.slice(0, -1);
  return href;
};

/** Render only valid absolute HTTP(S) URLs; CJK prose and sentence punctuation stay outside links. */
const renderTextWithLinks = (text: string, keyPrefix: string): React.ReactNode[] => {
  const nodes: React.ReactNode[] = [];
  let end = 0;
  for (const match of Array.from(text.matchAll(URL_PATTERN))) {
    const start = match.index ?? 0;
    const candidate = match[0];
    const href = trimUrl(candidate);
    nodes.push(text.slice(end, start));
    const safe = safeHttpUrl(href);
    if (safe) {
      nodes.push(<a key={`${keyPrefix}-${start}`} href={safe} target="_blank" rel="noopener noreferrer" className="break-all font-medium underline underline-offset-2 hover:opacity-80">{href}</a>);
      end = start + href.length;
    } else {
      nodes.push(candidate);
      end = start + candidate.length;
    }
  }
  nodes.push(text.slice(end));
  return nodes;
};

const legacyScreenshotUrl = (line: string, approved: Set<string>): string | null => {
  const matched = line.match(/^截图[:：]\s*(https:\/\/\S+)\s*$/);
  if (!matched || !approved.has(matched[1])) return null;
  return safeHttpUrl(matched[1]) ? matched[1] : null;
};

const LegacyImage: React.FC<{ url: string; onPreview: (url: string) => void }> = ({ url, onPreview }) => {
  const { t } = useTranslation('user-misc', { keyPrefix: 'chat.messageList' });
  const [failed, setFailed] = useState(false);
  return <div className="mt-2">
    {!failed && <button type="button" aria-label={t('zoomScreenshot')} className="cursor-zoom-in" onClick={() => onPreview(url)}>
      <img src={url} alt={t('screenshotAlt')} loading="lazy" referrerPolicy="no-referrer" className="max-h-40 max-w-[220px] rounded-lg object-contain" onError={() => setFailed(true)} />
    </button>}
    <a href={url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer" className="mt-1 block break-all text-xs underline underline-offset-2">{failed ? t('openOriginalScreenshot') : t('originalScreenshotLink')}</a>
  </div>;
};

const splitClientQuote = (raw: string): { leadingQuote: string | null; body: string } => {
  const lines = raw.split('\n');
  let i = 0;
  if (!/^\s*>\s?/.test(lines[0] || '')) return { leadingQuote: null, body: raw };
  const q: string[] = [];
  while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
    q.push(lines[i].replace(/^\s*>\s?/, ''));
    i += 1;
  }
  while (i < lines.length && lines[i].trim() === '') i += 1;
  const quoteText = q.join('\n').trim();
  const body = lines.slice(i).join('\n').trim();
  if (quoteText && body) return { leadingQuote: quoteText, body };
  return { leadingQuote: null, body: raw };
};

export function ChatText({ content, legacyImages = [], onPreview }: { content: string; legacyImages?: string[]; onPreview: (url: string) => void }) {
  const approved = new Set(legacyImages);
  const screenshots = new Set<string>();
  const text = content.split('\n').filter((line) => {
    const url = legacyScreenshotUrl(line, approved);
    if (!url) return true;
    screenshots.add(url);
    return false;
  }).join('\n');

  const lines = text.split('\n');
  const blocks: Array<{ kind: 'quote' | 'text'; value: string }> = [];
  let i = 0;
  while (i < lines.length) {
    if (/^\s*>\s?/.test(lines[i])) {
      const q: string[] = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
        q.push(lines[i].replace(/^\s*>\s?/, ''));
        i += 1;
      }
      const val = q.join('\n').trim();
      if (val) blocks.push({ kind: 'quote', value: val });
      while (i < lines.length && lines[i].trim() === '') i += 1;
    } else {
      const p: string[] = [];
      while (i < lines.length && !/^\s*>\s?/.test(lines[i])) {
        p.push(lines[i]);
        i += 1;
      }
      const val = p.join('\n').replace(/^\n+|\n+$/g, '');
      if (val) blocks.push({ kind: 'text', value: val });
    }
  }

  return <>
    {blocks.length > 0 && (
      <div className="space-y-1.5">
        {blocks.map((block, idx) => (
          block.kind === 'quote' ? (
            <blockquote
              key={`q-${idx}`}
              className="rounded-lg border-l-[2.5px] border-current/45 bg-black/[0.06] px-2.5 py-1 text-xs leading-5 opacity-90 dark:bg-white/[0.1]"
            >
              <p className="whitespace-pre-wrap break-words">{renderTextWithLinks(block.value, `mq-${idx}`)}</p>
            </blockquote>
          ) : (
            <p key={`p-${idx}`} className="whitespace-pre-wrap break-words">{renderTextWithLinks(block.value, `mp-${idx}`)}</p>
          )
        ))}
      </div>
    )}
    {Array.from(screenshots, (url) => <LegacyImage key={url} url={url} onPreview={onPreview} />)}
  </>;
}

const senderName = (message: ChatMessage): string => {
  if (message.role === 'admin') return 'Nice';
  return message.sender_name || i18n.t('user-misc:chat.messageList.defaultUser');
};

const extractLegacyScreenshotUrls = (content: string, legacyImages: string[] = []): string[] => {
  if (!legacyImages.length) return [];
  const approved = new Set(legacyImages);
  const screenshots: string[] = [];
  const seen = new Set<string>();
  for (const line of content.split('\n')) {
    const url = legacyScreenshotUrl(line, approved);
    if (url && !seen.has(url)) {
      seen.add(url);
      screenshots.push(url);
    }
  }
  return screenshots;
};

const AttachmentView: React.FC<{
  attachment: ChatAttachment;
  scope: 'user' | 'admin';
  onPreview: (url: string) => void;
  onUrlResolved?: (attachmentId: string, url: string | null) => void;
}> = ({
  attachment,
  scope,
  onPreview,
  onUrlResolved,
}) => {
  const { t } = useTranslation('user-misc', { keyPrefix: 'chat.messageList' });
  const [failed, setFailed] = useState(false);
  const [retryNonce, setRetryNonce] = useState(0);
  const [url, setUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const load = useCallback(async () => {
    setLoading(true);
    try {
      return URL.createObjectURL(await fetchAttachmentBlob(buildAttachmentUrl(scope, attachment.id)));
    } finally {
      setLoading(false);
    }
  }, [attachment.id, scope]);
  useEffect(() => {
    if (attachment.kind !== 'image') return;
    let cancelled = false;
    let ownedUrl = '';
    load()
      .then((next) => {
        if (cancelled) URL.revokeObjectURL(next);
        else {
          ownedUrl = next;
          setUrl(next);
          onUrlResolved?.(attachment.id, next);
        }
      })
      .catch(() => { if (!cancelled) setFailed(true); });
    return () => {
      cancelled = true;
      onUrlResolved?.(attachment.id, null);
      if (ownedUrl) URL.revokeObjectURL(ownedUrl);
    };
  }, [attachment.id, attachment.kind, load, onUrlResolved, retryNonce]);
  if (attachment.kind === 'image')
    return url ? (
      <img
        src={url}
        alt={attachment.name}
        className="max-h-44 max-w-[240px] cursor-zoom-in rounded-lg border border-[var(--a-border)] object-contain transition-opacity hover:opacity-90"
        onClick={() => onPreview(url)}
      />
    ) : failed ? (
      <Button size="xs" variant="ghost" onClick={() => { setFailed(false); setRetryNonce((value) => value + 1); }}>{t('imageLoadFailed')}</Button>
    ) : (
      <Skeleton className="h-24 w-32 rounded-lg" />
    );
  const download = async () => {
    const next = await load();
    const anchor = document.createElement('a');
    anchor.href = next;
    anchor.download = attachment.name;
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(next), 0);
  };
  return (
    <div className="mt-2 max-w-xs rounded-xl border border-[var(--a-border)] bg-[var(--a-surface)]">
      <div className="flex items-center gap-2.5 p-2.5">
        <FileText size={18} className="shrink-0 text-[var(--a-primary-text)]" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-medium text-[var(--a-fg)]">{attachment.name}</p>
          <p className="text-[11.5px] tabular-nums text-[var(--a-fg-subtle)]">{formatBytes(attachment.bytes)}</p>
        </div>
        <Button
          size="icon"
          variant="ghost"
          aria-label={t('downloadAttachment')}
          loading={loading}
          onClick={() => {
            void download();
          }}
        >
          <Download size={15} />
        </Button>
      </div>
    </div>
  );
};

/** 撤回时限判定：仅用于隐藏失效按钮，真正的权限与时限由后端校验。 */
const withinRecallWindow = (createdAt: string, minutes: number): boolean =>
  Date.now() - new Date(createdAt).getTime() <= minutes * 60_000;

/** 客服头像固定种子：两侧系统显示同一只“客服小怪物”。 */
const CUSTOMER_SERVICE_AVATAR_ID = 9999999999;

const messageSenderUserId = (message: ChatMessage): number | null => {
  const id = Number((message as ChatMessage & { sender_id?: string | number }).sender_id);
  return Number.isFinite(id) && id > 0 ? id : null;
};

export default function ChatMessageList({
  messages,
  conversationKey,
  selfRole,
  loading = false,
  hasMore = false,
  loadingMore = false,
  onLoadMore,
  emptyText,
  scope,
  recallWindowMinutes,
  onRecall,
  userLastReadMessageId,
  onPayCard,
  payingCardId,
  onInspectKnowledge,
  onPreviewImage,
  onCopyText,
  onQuoteText,
}: ChatMessageListProps): React.ReactElement {
  const { t } = useTranslation('user-misc', { keyPrefix: 'chat.messageList' });
  const resolvedEmptyText = emptyText ?? t('empty');
  const scrollerRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const nearBottomRef = useRef(true);
  const prevConversationKeyRef = useRef(conversationKey);
  const prevNewestIdRef = useRef<number | undefined>(undefined);
  const [pendingNewCount, setPendingNewCount] = useState(0);
  const resolvedAttachmentUrlsRef = useRef<Map<string, string>>(new Map());
  const [longPressMenu, setLongPressMenu] = useState<{
    messageId: number;
    sender: string;
    text: string;
    mine: boolean;
  } | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressStartRef = useRef<{ x: number; y: number } | null>(null);

  const clearLongPressTimer = useCallback(() => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  }, []);

  useEffect(() => () => clearLongPressTimer(), [clearLongPressTimer]);

  useEffect(() => {
    if (!longPressMenu) return undefined;
    const dismiss = () => setLongPressMenu(null);
    window.addEventListener('pointerdown', dismiss, { passive: true });
    return () => window.removeEventListener('pointerdown', dismiss);
  }, [longPressMenu]);
  const handleAttachmentUrlResolved = useCallback((attachmentId: string, resolvedUrl: string | null) => {
    if (resolvedUrl) {
      resolvedAttachmentUrlsRef.current.set(attachmentId, resolvedUrl);
    } else {
      resolvedAttachmentUrlsRef.current.delete(attachmentId);
    }
  }, []);
  const newestMessage = messages[messages.length - 1];
  const newestMessageId = newestMessage?.id;
  const newestMessageRole = newestMessage?.role;

  const scrollToBottom = useCallback((behavior: ScrollBehavior = 'auto') => {
    bottomRef.current?.scrollIntoView({ behavior, block: 'end' });
    nearBottomRef.current = true;
    setPendingNewCount(0);
  }, []);

  useEffect(() => {
    if (loading) return undefined;
    const conversationChanged = prevConversationKeyRef.current !== conversationKey;
    const hadPrevious = prevNewestIdRef.current !== undefined;
    const hasNewer = newestMessageId !== undefined && newestMessageId !== prevNewestIdRef.current;
    prevConversationKeyRef.current = conversationKey;
    prevNewestIdRef.current = newestMessageId;

    const shouldSnap =
      conversationChanged ||
      !hadPrevious ||
      nearBottomRef.current ||
      newestMessageRole === selfRole;

    if (shouldSnap) {
      const frame = window.requestAnimationFrame(() => {
        scrollToBottom(conversationChanged || !hadPrevious ? 'auto' : 'smooth');
      });
      return () => window.cancelAnimationFrame(frame);
    }

    if (hasNewer) {
      setPendingNewCount((count) => count + 1);
    }
    return undefined;
  }, [conversationKey, loading, newestMessageId, newestMessageRole, scrollToBottom, selfRole]);
  // 撤回事件是独立消息（增量轮询的唯一感知途径）：按 related_message_id 归并到原消息，
  // 事件本身不渲染，这样首屏、after_id、before_id 三条路径都得到同一结果。
  const recallNotices = new Map<number, string>();
  const visible: ChatMessage[] = [];
  for (const message of messages) {
    if (message.content_type === CHAT_RECALL_CONTENT_TYPE) {
      if (message.related_message_id) recallNotices.set(message.related_message_id, message.content || CHAT_RECALL_NOTICE);
      continue;
    }
    visible.push(message);
  }
  const handlePreviewImage = useCallback(
    (clickedKey: string, url: string, alt?: string) => {
      const gallery: ChatImageGalleryItem[] = [];
      let initialIndex = -1;
      for (const message of visible) {
        const isRecalled = message.is_recalled === true || recallNotices.has(message.id);
        if (isRecalled || message.role === 'system') continue;
        for (const legacyUrl of extractLegacyScreenshotUrls(message.content || '', message.legacy_image_urls)) {
          const itemKey = `legacy:${message.id}:${legacyUrl}`;
          if (itemKey === clickedKey) initialIndex = gallery.length;
          gallery.push({ url: legacyUrl, alt: t('screenshotPreview') });
        }
        const attachments = message.attachments || [];
        for (let attachmentIndex = 0; attachmentIndex < attachments.length; attachmentIndex += 1) {
          const attachment = attachments[attachmentIndex];
          if (attachment.kind !== 'image') continue;
          const itemKey = `att:${attachment.id}`;
          const itemUrl = itemKey === clickedKey ? url : resolvedAttachmentUrlsRef.current.get(attachment.id);
          if (!itemUrl) continue;
          if (itemKey === clickedKey) initialIndex = gallery.length;
          gallery.push({ url: itemUrl, alt: attachment.name || t('imageIndex', { index: attachmentIndex + 1 }) });
        }
      }
      if (initialIndex < 0) {
        initialIndex = gallery.length;
        gallery.push({ url, alt });
      }
      if (onPreviewImage) {
        onPreviewImage(url, alt, gallery, initialIndex);
      } else {
        openAdminImageViewer(url, alt || t('previewTitle'), gallery, initialIndex);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [onPreviewImage, messages],
  );
  if (loading)
    return (
      <div role="status" aria-busy="true" aria-label={t('loading')} className="flex h-full flex-col gap-4 px-2 py-4">
        <div className="flex items-start gap-2.5">
          <Skeleton className="h-8 w-8 shrink-0 rounded-full" />
          <div className="space-y-1.5">
            <Skeleton className="h-3 w-14 rounded" />
            <Skeleton className="h-11 w-56 max-w-[65vw] rounded-2xl rounded-tl-md" />
          </div>
        </div>
        <div className="flex items-start justify-end gap-2.5">
          <div className="flex flex-col items-end space-y-1.5">
            <Skeleton className="h-3 w-12 rounded" />
            <Skeleton className="h-10 w-44 max-w-[60vw] rounded-2xl rounded-tr-md" />
          </div>
          <Skeleton className="h-8 w-8 shrink-0 rounded-full" />
        </div>
        <div className="flex items-start gap-2.5">
          <Skeleton className="h-8 w-8 shrink-0 rounded-full" />
          <div className="space-y-1.5">
            <Skeleton className="h-3 w-14 rounded" />
            <Skeleton className="h-16 w-64 max-w-[70vw] rounded-2xl rounded-tl-md" />
          </div>
        </div>
      </div>
    );
  return (
    <div className="relative h-full min-h-0">
    <div
      ref={scrollerRef}
      className="h-full min-h-0 space-y-3 overflow-y-auto px-2 py-1"
      onScroll={(event) => {
        if (longPressMenu) setLongPressMenu(null);
        const el = event.currentTarget;
        const distanceToBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
        const isNear = distanceToBottom <= 120;
        nearBottomRef.current = isNear;
        if (isNear && pendingNewCount > 0) setPendingNewCount(0);
      }}
    >
      {hasMore && (
        <div className="py-1 text-center">
          <Button size="xs" variant="secondary" loading={loadingMore} onClick={onLoadMore}>
            {t('loadEarlier')}
          </Button>
        </div>
      )}
      {visible.length === 0 && (
        <p className="py-12 text-center text-[13.5px] text-[var(--a-fg-muted)]">{resolvedEmptyText}</p>
      )}
      {visible.map((message, index) => {
        const recalled = message.is_recalled === true || recallNotices.has(message.id);
        if (message.role === 'system')
          return (
            <div key={message.id} className="my-1.5 flex justify-center">
              <span className="inline-block rounded-full bg-[var(--a-surface-active)] px-3 py-0.5 text-center text-[11.5px] text-[var(--a-fg-muted)]">
                {renderTextWithLinks(message.content || '', `s${message.id}`)}
              </span>
            </div>
          );
        const mine = message.role === selfRole;
        const grouped = index > 0 && visible[index - 1].role === message.role;
        const canRecall =
          !recalled
          && mine
          && Boolean(onRecall)
          && recallWindowMinutes !== undefined
          && withinRecallWindow(message.created_at, recallWindowMinutes);
        return (
          <div key={message.id} className={`group/msg flex items-start gap-2.5 ${mine ? 'justify-end' : 'justify-start'} ${grouped ? '-mt-1' : 'mt-2.5'}`}>
            {!mine && (
              <IdentityAvatar
                userId={scope === 'admin' ? messageSenderUserId(message) : CUSTOMER_SERVICE_AVATAR_ID}
                name={senderName(message)}
                size={30}
                className={grouped ? 'mt-0.5' : 'mt-5'}
              />
            )}
            <div className={`flex max-w-[78%] flex-col ${mine ? 'items-end' : 'items-start'}`}>
              {!grouped && (
                <span className="mb-1 px-0.5 text-[11.5px] font-medium text-[var(--a-fg-muted)]">
                  {senderName(message)}
                </span>
              )}
              {(() => {
                const { leadingQuote, body } = recalled
                  ? { leadingQuote: null, body: '' }
                  : splitClientQuote(message.content || '');
                const cleanText = body.trim();
                const showActions = !recalled && cleanText !== '' && Boolean(onCopyText || onQuoteText);
                const isLongPressOpen = longPressMenu?.messageId === message.id;
                const handleTouchStart = (event: React.TouchEvent) => {
                  if (!showActions || event.touches.length !== 1) return;
                  const touch = event.touches[0];
                  longPressStartRef.current = { x: touch.clientX, y: touch.clientY };
                  clearLongPressTimer();
                  longPressTimerRef.current = window.setTimeout(() => {
                    longPressTimerRef.current = null;
                    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
                      navigator.vibrate(10);
                    }
                    setLongPressMenu({
                      messageId: message.id,
                      sender: senderName(message),
                      text: cleanText,
                      mine,
                    });
                  }, 420);
                };
                const handleTouchMove = (event: React.TouchEvent) => {
                  if (!longPressStartRef.current || event.touches.length !== 1) return;
                  const touch = event.touches[0];
                  if (
                    Math.abs(touch.clientX - longPressStartRef.current.x) > 8 ||
                    Math.abs(touch.clientY - longPressStartRef.current.y) > 8
                  ) {
                    clearLongPressTimer();
                  }
                };
                return (
                  <div className={`relative flex max-w-full items-center gap-1.5 ${mine ? 'flex-row-reverse' : 'flex-row'}`}>
                    {isLongPressOpen && (
                      <div
                        role="menu"
                        onPointerDown={(event) => event.stopPropagation()}
                        className={`a-anim-pop absolute -top-11 z-30 flex items-center gap-1 rounded-xl border border-[var(--a-border)] bg-[#18181b] px-1.5 py-1 text-white shadow-lg sm:hidden ${
                          mine ? 'right-0' : 'left-0'
                        }`}
                      >
                        {onCopyText && (
                          <button
                            type="button"
                            onClick={() => {
                              onCopyText(cleanText);
                              setLongPressMenu(null);
                            }}
                            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-medium text-white active:bg-white/15"
                          >
                            <Copy className="h-3.5 w-3.5" />
                            <span>{t('copyMessage')}</span>
                          </button>
                        )}
                        {onCopyText && onQuoteText && <span className="h-3.5 w-px bg-white/20" aria-hidden="true" />}
                        {onQuoteText && (
                          <button
                            type="button"
                            onClick={() => {
                              onQuoteText({ sender: senderName(message), text: cleanText });
                              setLongPressMenu(null);
                            }}
                            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-medium text-white active:bg-white/15"
                          >
                            <MessageSquareQuote className="h-3.5 w-3.5" />
                            <span>{t('quoteReply')}</span>
                          </button>
                        )}
                      </div>
                    )}
                    {message.card && !recalled ? (
                      <ChatCardView message={message} card={message.card} scope={scope} onPayCard={onPayCard} paying={payingCardId === message.id} />
                    ) : (
                      <div
                        className={`flex max-w-full flex-col gap-1.5 ${mine ? 'items-end' : 'items-start'}`}
                        onTouchStart={handleTouchStart}
                        onTouchMove={handleTouchMove}
                        onTouchEnd={clearLongPressTimer}
                        onTouchCancel={clearLongPressTimer}
                        onContextMenu={(event) => {
                          if (showActions && window.matchMedia('(max-width: 639px)').matches) {
                            event.preventDefault();
                            setLongPressMenu({
                              messageId: message.id,
                              sender: senderName(message),
                              text: cleanText,
                              mine,
                            });
                          }
                        }}
                      >
                        {leadingQuote && (
                          <div
                            className={`inline-flex max-w-[320px] items-start gap-1.5 rounded-xl border border-[var(--a-border)] bg-[var(--a-surface)] px-2.5 py-1 text-xs leading-5 text-[var(--a-fg-muted)] ${
                              mine ? 'rounded-br-sm' : 'rounded-bl-sm'
                            }`}
                          >
                            <CornerUpLeft className="mt-1 h-3 w-3 shrink-0 opacity-65" />
                            <span className="line-clamp-2">{renderTextWithLinks(leadingQuote, `cq-${message.id}`)}</span>
                          </div>
                        )}
                        <div
                          className={`rounded-2xl px-3.5 py-2 text-[14px] leading-relaxed ${
                            recalled
                              ? 'border border-dashed border-[var(--a-border-strong)] bg-[var(--a-surface)] italic text-[var(--a-fg-subtle)]'
                              : mine
                                ? 'rounded-tr-md bg-[var(--a-primary)] text-[var(--a-primary-fg)] shadow-sm'
                                : 'rounded-tl-md border border-[var(--a-border)] bg-[var(--a-surface)] text-[var(--a-fg)] shadow-sm'
                          }`}
                        >
                          {recalled ? (
                            <p className="whitespace-pre-wrap break-words text-xs italic opacity-75">{recallNotices.get(message.id) ?? CHAT_RECALL_NOTICE}</p>
                          ) : (
                            <>
                              <ChatText
                                content={body}
                                legacyImages={message.legacy_image_urls}
                                onPreview={(url) => handlePreviewImage(`legacy:${message.id}:${url}`, url, t('screenshotPreview'))}
                              />
                              {message.attachments?.map((attachment, attachmentIndex) => (
                                <div key={attachment.id} className="mt-1.5">
                                  {attachment.kind === 'image' && <p className="mb-1 text-xs opacity-75">{t('imageIndex', { index: attachmentIndex + 1 })}</p>}
                                  <AttachmentView
                                    attachment={attachment}
                                    scope={scope}
                                    onUrlResolved={handleAttachmentUrlResolved}
                                    onPreview={(url) => handlePreviewImage(`att:${attachment.id}`, url, attachment.name || t('imageIndex', { index: attachmentIndex + 1 }))}
                                  />
                                </div>
                              ))}
                            </>
                          )}
                        </div>
                      </div>
                    )}
                    {showActions && (
                      <div className="hidden shrink-0 items-center gap-0.5 transition-opacity duration-150 sm:flex sm:opacity-0 sm:group-hover/msg:opacity-100 sm:focus-within:opacity-100">
                        {onCopyText && (
                          <SimpleTooltip side="top" content={t('copyMessage')}>
                            <button
                              type="button"
                              aria-label={t('copyMessage')}
                              onClick={() => onCopyText(cleanText)}
                              className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--a-fg-subtle)] transition-colors hover:bg-[var(--a-surface-hover)] hover:text-[var(--a-fg)]"
                            >
                              <Copy className="h-3.5 w-3.5" />
                            </button>
                          </SimpleTooltip>
                        )}
                        {onQuoteText && (
                          <SimpleTooltip side="top" content={t('quoteReply')}>
                            <button
                              type="button"
                              aria-label={t('quoteReply')}
                              onClick={() => onQuoteText({ sender: senderName(message), text: cleanText })}
                              className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--a-fg-subtle)] transition-colors hover:bg-[var(--a-surface-hover)] hover:text-[var(--a-fg)]"
                            >
                              <MessageSquareQuote className="h-3.5 w-3.5" />
                            </button>
                          </SimpleTooltip>
                        )}
                      </div>
                    )}
                  </div>
                );
              })()}
              <div className="mt-1 flex items-center gap-1.5 px-0.5">
                {scope === 'admin' && message.ai_meta?.source && (
                  <span className="text-[11px] font-medium text-[var(--a-violet-fg)]">
                    {message.ai_meta.source === 'human_reviewed' ? '人工确认建议' : message.ai_meta.source === 'incident' ? '事故话术' : '自动回复'}
                  </span>
                )}
                {scope === 'admin' && message.role === 'admin' && message.ai_meta?.source && onInspectKnowledge && (
                  <Button size="xs" variant="ghost" className="h-5 px-1.5 text-[11px]" onClick={() => onInspectKnowledge(message.id)}>
                    查看知识来源
                  </Button>
                )}
                <SimpleTooltip content={formatDateTime(message.created_at)}>
                  <span className="text-[11px] tabular-nums text-[var(--a-fg-subtle)]">{relativeTime(message.created_at)}</span>
                </SimpleTooltip>
                {scope === 'admin' && message.role === 'admin' && !recalled && (
                  <span className={`text-[11px] ${message.id <= (userLastReadMessageId ?? 0) ? 'text-[var(--a-success)]' : 'text-[var(--a-fg-muted)]'}`}>
                    {message.id <= (userLastReadMessageId ?? 0) ? '客户已读' : '客户未读'}
                  </span>
                )}
                {canRecall && (
                  <SimpleTooltip content={`撤回这条消息（${recallWindowMinutes} 分钟内可撤回）`}>
                    <button
                      type="button"
                      aria-label="撤回消息"
                      onClick={() => onRecall?.(message)}
                      className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--a-fg-muted)] transition-colors hover:bg-[var(--a-surface-hover)] hover:text-[var(--a-fg)]"
                    >
                      <Undo2 className="h-3.5 w-3.5" />
                    </button>
                  </SimpleTooltip>
                )}
              </div>
            </div>
            {mine && (
              <IdentityAvatar
                userId={scope === 'admin' ? CUSTOMER_SERVICE_AVATAR_ID : messageSenderUserId(message)}
                name={senderName(message)}
                size={30}
                className={grouped ? 'mt-0.5' : 'mt-5'}
              />
            )}
          </div>
        );
      })}
      <div ref={bottomRef} />
    </div>
    {pendingNewCount > 0 && (
      <button
        type="button"
        onClick={() => scrollToBottom('smooth')}
        className="absolute bottom-3 left-1/2 z-10 inline-flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-[var(--a-primary-soft-border)] bg-[var(--a-surface)] px-3 py-1.5 text-xs font-medium text-[var(--a-primary-text)] shadow-md transition-colors hover:bg-[var(--a-primary-soft)]"
      >
        <ArrowDown className="h-3.5 w-3.5" />
        <span>{pendingNewCount > 1 ? t('newMessagesCount', { count: pendingNewCount }) : t('newMessageSingle')}</span>
      </button>
    )}
    </div>
  );
}
