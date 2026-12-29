import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  BadgeCheck,
  ChevronDown,
  ChevronUp,
  CircleDollarSign,
  Clock3,
  Copy,
  CornerUpLeft,
  Download,
  FileText,
  MessageSquareQuote,
  Search,
  Sparkles,
  Undo2,
  X,
} from 'lucide-react';
import { IdentityAvatar } from '../../../components/identity/IdentityAvatar';
import { paymentMethodLabel } from '../../../components/PaymentMethodSelector';
import { formatBytes } from '../../../components/chat/attachmentCache';
import { CHAT_RECALL_CONTENT_TYPE, CHAT_RECALL_NOTICE, type ChatAttachment, type ChatCard, type ChatMessage } from '../../../components/chat/types';
import { SimpleTooltip } from '../../ui';
import type { AdminImageViewerItem } from '../../lib/imageViewer';
import {
  fetchAdminAttachmentBlobViaWorker,
  getCachedAdminAttachmentUrl,
  indexConversationMessagesViaWorker,
  loadAdminAttachmentUrlViaWorker,
  searchConversationMessagesViaWorker,
} from './workers/csWorkerClient';

export interface VeynodeMessageListProps {
  messages: ChatMessage[];
  conversationKey?: string | number | null;
  loading?: boolean;
  hasMore?: boolean;
  loadingMore?: boolean;
  onLoadMore?: () => void;
  emptyText?: string;
  recallWindowMinutes?: number;
  onRecall?: (message: ChatMessage) => void;
  userLastReadMessageId?: number | null;
  onInspectKnowledge?: (messageId: number) => void;
  onPreviewImage?: (url: string, alt?: string, gallery?: AdminImageViewerItem[], initialIndex?: number) => void;
  onCopyText?: (text: string) => void;
  onQuoteText?: (text: string) => void;
  onAskAiText?: (text: string) => void;
  findOpen?: boolean;
  onFindOpenChange?: (open: boolean) => void;
}

const CUSTOMER_SERVICE_AVATAR_ID = 9999999999;
const GROUP_WINDOW_MS = 5 * 60_000;
const TIME_MARK_GAP_MS = 10 * 60_000;
const AT_END_THRESHOLD = 72;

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
  while (
    (href.endsWith(')') && (href.match(/\(/g)?.length || 0) < (href.match(/\)/g)?.length || 0)) ||
    (href.endsWith('）') && (href.match(/（/g)?.length || 0) < (href.match(/）/g)?.length || 0))
  ) {
    href = href.slice(0, -1);
  }
  return href;
};

const legacyScreenshotUrl = (line: string, approved: Set<string>): string | null => {
  const matched = line.match(/^截图[:：]\s*(https:\/\/\S+)\s*$/);
  if (!matched || !approved.has(matched[1])) return null;
  return safeHttpUrl(matched[1]) ? matched[1] : null;
};

const extractLegacyScreenshots = (content: string, legacyImages: string[] = []) => {
  const approved = new Set(legacyImages);
  const screenshots: string[] = [];
  const seen = new Set<string>();
  const keptLines: string[] = [];
  for (const line of content.split('\n')) {
    const url = legacyScreenshotUrl(line, approved);
    if (url) {
      if (!seen.has(url)) {
        seen.add(url);
        screenshots.push(url);
      }
    } else {
      keptLines.push(line);
    }
  }
  return { text: keptLines.join('\n'), screenshots };
};

const formatTimeMark = (iso: string): string => {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const isYesterday =
    date.getFullYear() === yesterday.getFullYear() &&
    date.getMonth() === yesterday.getMonth() &&
    date.getDate() === yesterday.getDate();
  const hhmm = date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false });
  if (sameDay) return `今天 ${hhmm}`;
  if (isYesterday) return `昨天 ${hhmm}`;
  if (date.getFullYear() === now.getFullYear()) {
    return `${date.getMonth() + 1}月${date.getDate()}日 ${hhmm}`;
  }
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日 ${hhmm}`;
};

const formatBubbleTime = (iso: string): string => {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false });
};

const withinRecallWindow = (createdAt: string, minutes: number): boolean =>
  Date.now() - new Date(createdAt).getTime() <= minutes * 60_000;

const senderName = (message: ChatMessage): string => (message.role === 'admin' ? 'Nice' : message.sender_name || '用户');

const messageSenderUserId = (message: ChatMessage): number | null => {
  const id = Number((message as ChatMessage & { sender_id?: string | number }).sender_id);
  return Number.isFinite(id) && id > 0 ? id : null;
};

const renderHighlightedSegment = (
  segment: string,
  needle: string,
  activeMessage: boolean,
  keyPrefix: string,
): React.ReactNode => {
  if (!needle) return segment;
  const lower = segment.toLowerCase();
  const lowerNeedle = needle.toLowerCase();
  if (!lower.includes(lowerNeedle)) return segment;
  const parts: React.ReactNode[] = [];
  let cursor = 0;
  let matchIdx = lower.indexOf(lowerNeedle, cursor);
  while (matchIdx !== -1) {
    if (matchIdx > cursor) parts.push(segment.slice(cursor, matchIdx));
    parts.push(
      <mark
        key={`${keyPrefix}-m-${matchIdx}`}
        className={`cs-find-mark ${activeMessage ? 'is-active' : ''}`}
      >
        {segment.slice(matchIdx, matchIdx + needle.length)}
      </mark>,
    );
    cursor = matchIdx + needle.length;
    matchIdx = lower.indexOf(lowerNeedle, cursor);
  }
  if (cursor < segment.length) parts.push(segment.slice(cursor));
  return parts;
};

const renderRichText = (
  text: string,
  keyPrefix: string,
  highlightNeedle: string,
  isActiveMatch: boolean,
): React.ReactNode[] => {
  const nodes: React.ReactNode[] = [];
  let end = 0;
  for (const match of Array.from(text.matchAll(URL_PATTERN))) {
    const start = match.index ?? 0;
    const candidate = match[0];
    const href = trimUrl(candidate);
    if (start > end) {
      nodes.push(
        <React.Fragment key={`${keyPrefix}-t-${end}`}>
          {renderHighlightedSegment(text.slice(end, start), highlightNeedle, isActiveMatch, `${keyPrefix}-t-${end}`)}
        </React.Fragment>,
      );
    }
    const safe = safeHttpUrl(href);
    if (safe) {
      nodes.push(
        <a
          key={`${keyPrefix}-a-${start}`}
          href={safe}
          target="_blank"
          rel="noopener noreferrer"
          className="break-all font-medium underline underline-offset-2 hover:opacity-80"
        >
          {renderHighlightedSegment(href, highlightNeedle, isActiveMatch, `${keyPrefix}-a-${start}`)}
        </a>,
      );
      end = start + href.length;
    } else {
      nodes.push(candidate);
      end = start + candidate.length;
    }
  }
  if (end < text.length) {
    nodes.push(
      <React.Fragment key={`${keyPrefix}-tail`}>
        {renderHighlightedSegment(text.slice(end), highlightNeedle, isActiveMatch, `${keyPrefix}-tail`)}
      </React.Fragment>,
    );
  }
  return nodes;
};

type TextBlock =
  | { kind: 'quote'; text: string }
  | { kind: 'text'; text: string };

/** Splits Markdown-style `> ...` quoted lines into structured quote blocks + plain paragraphs. */
const splitQuoteBlocks = (raw: string): TextBlock[] => {
  const lines = raw.split('\n');
  const blocks: TextBlock[] = [];
  let i = 0;
  while (i < lines.length) {
    if (/^\s*>\s?/.test(lines[i])) {
      const quoteLines: string[] = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
        quoteLines.push(lines[i].replace(/^\s*>\s?/, ''));
        i += 1;
      }
      const quoteText = quoteLines.join('\n').trim();
      if (quoteText) blocks.push({ kind: 'quote', text: quoteText });
      // Skip blank separator lines immediately following a quote block
      while (i < lines.length && lines[i].trim() === '') i += 1;
    } else {
      const textLines: string[] = [];
      while (i < lines.length && !/^\s*>\s?/.test(lines[i])) {
        textLines.push(lines[i]);
        i += 1;
      }
      const body = textLines.join('\n').replace(/^\n+|\n+$/g, '');
      if (body) blocks.push({ kind: 'text', text: body });
    }
  }
  return blocks;
};

/**
 * Extracts a leading reply-quote block (`> quoted...\n\nbody...`) so it can render
 * as a clean detached WeChat/iMessage-style quote chip above the reply bubble.
 */
const extractLeadingReplyQuote = (raw: string): { leadingQuote: string | null; body: string } => {
  const blocks = splitQuoteBlocks(raw);
  if (blocks.length >= 2 && blocks[0].kind === 'quote') {
    const remaining = blocks
      .slice(1)
      .map((b) => (b.kind === 'quote' ? `> ${b.text}` : b.text))
      .join('\n\n');
    return { leadingQuote: blocks[0].text, body: remaining };
  }
  return { leadingQuote: null, body: raw };
};

const renderFormattedMessageBody = (
  text: string,
  keyPrefix: string,
  highlightNeedle: string,
  isActiveMatch: boolean,
): React.ReactNode => {
  const blocks = splitQuoteBlocks(text);
  if (blocks.length === 0) return null;
  if (blocks.length === 1 && blocks[0].kind === 'text') {
    return (
      <p className="whitespace-pre-wrap break-words">
        {renderRichText(blocks[0].text, keyPrefix, highlightNeedle, isActiveMatch)}
      </p>
    );
  }
  return (
    <div className="space-y-1.5">
      {blocks.map((block, idx) =>
        block.kind === 'quote' ? (
          <blockquote key={`${keyPrefix}-q-${idx}`} className="cs-quote-block">
            <p className="whitespace-pre-wrap break-words">
              {renderRichText(block.text, `${keyPrefix}-q-${idx}`, highlightNeedle, isActiveMatch)}
            </p>
          </blockquote>
        ) : (
          <p key={`${keyPrefix}-p-${idx}`} className="whitespace-pre-wrap break-words">
            {renderRichText(block.text, `${keyPrefix}-p-${idx}`, highlightNeedle, isActiveMatch)}
          </p>
        ),
      )}
    </div>
  );
};

const PAYMENT_STATUS: Record<string, { label: string; tone: 'warning' | 'success' | 'neutral' }> = {
  unpaid: { label: '待支付', tone: 'warning' },
  pending: { label: '支付中', tone: 'warning' },
  paid: { label: '已支付', tone: 'success' },
  failed: { label: '已超时', tone: 'neutral' },
  received: { label: '已到账', tone: 'success' },
  review: { label: '到账待核对', tone: 'warning' },
  refund_pending: { label: '待退款', tone: 'warning' },
  refunded: { label: '已退款', tone: 'neutral' },
};

const VeynodePaymentCard: React.FC<{ card: ChatCard }> = ({ card }) => {
  if (card.kind !== 'surcharge') return null;
  const status = PAYMENT_STATUS[card.status] || PAYMENT_STATUS.unpaid;
  const paid = card.status === 'paid';
  const badgeClass =
    status.tone === 'success'
      ? 'bg-[var(--a-success-soft)] text-[var(--a-success)]'
      : status.tone === 'warning'
        ? 'bg-[var(--a-warning-soft)] text-[var(--a-warning)]'
        : 'bg-[var(--a-surface-hover)] text-[var(--a-fg-muted)]';

  return (
    <div className="w-[272px] max-w-full overflow-hidden rounded-2xl border border-[var(--a-border)] bg-[var(--a-surface-elevated)] text-left shadow-sm">
      <div className="flex items-center gap-2 border-b border-[var(--a-border)] bg-[var(--a-warning-soft)] px-3 py-2">
        <CircleDollarSign className="h-4 w-4 shrink-0 text-[var(--a-warning)]" />
        <span className="truncate text-[13px] font-semibold text-[var(--a-fg)]">{card.title || '补差价'}</span>
        <span className={`ml-auto shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${badgeClass}`}>
          {status.label}
        </span>
      </div>
      <div className="space-y-1.5 px-3 py-2.5">
        <p className="text-[22px] font-bold leading-tight tabular-nums text-[var(--a-danger)]">¥{card.amount}</p>
        {card.note && <p className="text-xs leading-5 text-[var(--a-fg-muted)]">{card.note}</p>}
        <p className="text-[11.5px] text-[var(--a-fg-subtle)]">
          指定支付方式：{paymentMethodLabel(card.payment_method)}
          {paid && card.paid_at ? ` · ${new Date(card.paid_at).toLocaleString('zh-CN', { hour12: false })}` : ''}
        </p>
        {paid && (
          <p className="flex items-center gap-1 text-xs font-medium text-[var(--a-success)]">
            <BadgeCheck className="h-3.5 w-3.5" /> 已收到款项
          </p>
        )}
        {!paid && card.status === 'pending' && (
          <p className="flex items-center gap-1 text-[11.5px] text-[var(--a-fg-subtle)]">
            <Clock3 className="h-3.5 w-3.5" /> 等待客户付款中
          </p>
        )}
      </div>
    </div>
  );
};

const VeynodeImageTile: React.FC<{
  attachment: ChatAttachment;
  tileClassName: string;
  onPreview: (url: string) => void;
  onUrlResolved: (attachmentId: string, url: string | null) => void;
}> = ({ attachment, tileClassName, onPreview, onUrlResolved }) => {
  const [url, setUrl] = useState(() => getCachedAdminAttachmentUrl(attachment.id) || '');
  const [failed, setFailed] = useState(false);
  const [retryNonce, setRetryNonce] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const cached = getCachedAdminAttachmentUrl(attachment.id);
    if (cached) {
      setUrl(cached);
      onUrlResolved(attachment.id, cached);
      return () => {
        onUrlResolved(attachment.id, null);
      };
    }
    loadAdminAttachmentUrlViaWorker(attachment.id)
      .then((next) => {
        if (!cancelled) {
          setUrl(next);
          onUrlResolved(attachment.id, next);
        }
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
      onUrlResolved(attachment.id, null);
    };
  }, [attachment.id, onUrlResolved, retryNonce]);

  if (url) {
    return (
      <button
        type="button"
        onClick={() => onPreview(url)}
        className={`cs-picture-tile group relative block overflow-hidden rounded-xl border border-[var(--a-border)] bg-[var(--a-surface-subtle)] ${tileClassName}`}
        aria-label={`查看图片 ${attachment.name}`}
      >
        <img
          src={url}
          alt={attachment.name}
          loading="lazy"
          className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
        />
      </button>
    );
  }

  if (failed) {
    return (
      <button
        type="button"
        onClick={() => {
          setFailed(false);
          setRetryNonce((v) => v + 1);
        }}
        className="flex h-24 w-36 items-center justify-center rounded-xl border border-dashed border-[var(--a-border-strong)] bg-[var(--a-surface-subtle)] px-3 text-xs text-[var(--a-fg-muted)] hover:border-[var(--a-primary)] hover:text-[var(--a-fg)]"
      >
        图片加载失败，点击重试
      </button>
    );
  }

  return <div className="h-28 w-40 animate-pulse rounded-xl bg-[var(--a-surface-hover)]" />;
};

const VeynodeAttachedFile: React.FC<{ attachment: ChatAttachment }> = ({ attachment }) => {
  const [downloading, setDownloading] = useState(false);
  const extMatch = /\.([^.]{1,8})$/.exec(attachment.name);
  const ext = extMatch ? extMatch[1].toUpperCase() : 'FILE';

  const download = async () => {
    if (downloading) return;
    setDownloading(true);
    try {
      const blob = await fetchAdminAttachmentBlobViaWorker(attachment.id);
      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = objectUrl;
      anchor.download = attachment.name;
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="flex max-w-[280px] min-w-[200px] items-center gap-2.5 rounded-2xl border border-[var(--a-border)] bg-[var(--a-surface-elevated)] px-3 py-2 text-left text-[var(--a-fg)]">
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--a-surface-subtle)] text-[var(--a-primary-text)] ring-1 ring-inset ring-[var(--a-border)]">
        <FileText className="h-4 w-4" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[13px] font-medium leading-tight" title={attachment.name}>
          {attachment.name}
        </p>
        <p className="mt-0.5 truncate text-[11.5px] text-[var(--a-fg-subtle)]">
          {ext} · {formatBytes(attachment.bytes)}
        </p>
      </div>
      <button
        type="button"
        disabled={downloading}
        onClick={() => void download()}
        aria-label={`下载 ${attachment.name}`}
        className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[var(--a-fg-muted)] transition-colors hover:bg-[var(--a-surface-hover)] hover:text-[var(--a-fg)] disabled:opacity-45"
      >
        <Download className="h-3.5 w-3.5" />
      </button>
    </div>
  );
};

interface ReadingSnapshot {
  scrollTop: number;
  atEnd: boolean;
}

interface SelectionToolbarState {
  text: string;
  left: number;
  top: number;
}

type BubbleJoin = 'none' | 'above' | 'below' | 'both';

interface ComputedRow {
  message: ChatMessage;
  recalled: boolean;
  timeMark: string | null;
  groupHead: boolean;
  groupTail: boolean;
  join: BubbleJoin;
}

export const VeynodeMessageList: React.FC<VeynodeMessageListProps> = ({
  messages,
  conversationKey,
  loading = false,
  hasMore = false,
  loadingMore = false,
  onLoadMore,
  emptyText = '暂无消息',
  recallWindowMinutes,
  onRecall,
  userLastReadMessageId,
  onInspectKnowledge,
  onPreviewImage,
  onCopyText,
  onQuoteText,
  onAskAiText,
  findOpen = false,
  onFindOpenChange,
}) => {
  const stageRef = useRef<HTMLDivElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const findInputRef = useRef<HTMLInputElement>(null);
  const resolvedAttachmentUrlsRef = useRef<Map<string, string>>(new Map());
  const readingMemoryRef = useRef<Map<string | number, ReadingSnapshot>>(new Map());
  const prevConvKeyRef = useRef<string | number | null | undefined>(undefined);
  const prevLastMsgIdRef = useRef<number | undefined>(undefined);
  const prevFirstMsgIdRef = useRef<number | undefined>(undefined);
  const prevScrollHeightRef = useRef<number>(0);
  const atEndRef = useRef<boolean>(true);

  const [atEnd, setAtEnd] = useState(true);
  const [unreadBelow, setUnreadBelow] = useState(0);
  const [findQuery, setFindQuery] = useState('');
  const [activeMatchIdx, setActiveMatchIdx] = useState(0);
  const [jumpedMsgId, setJumpedMsgId] = useState<number | null>(null);
  const jumpTimerRef = useRef<number | null>(null);
  const [selectionBar, setSelectionBar] = useState<SelectionToolbarState | null>(null);

  useEffect(() => {
    return () => {
      if (jumpTimerRef.current) window.clearTimeout(jumpTimerRef.current);
    };
  }, []);

  const handleAttachmentUrlResolved = useCallback((attachmentId: string, resolvedUrl: string | null) => {
    if (resolvedUrl) resolvedAttachmentUrlsRef.current.set(attachmentId, resolvedUrl);
    else resolvedAttachmentUrlsRef.current.delete(attachmentId);
  }, []);

  // Merge recall events & compute Veynode-style grouping + TimeMark separators
  const { visible, recallNotices, rows } = useMemo(() => {
    const notices = new Map<number, string>();
    const list: ChatMessage[] = [];
    for (const message of messages) {
      if (message.content_type === CHAT_RECALL_CONTENT_TYPE) {
        if (message.related_message_id) {
          notices.set(message.related_message_id, message.content || CHAT_RECALL_NOTICE);
        }
        continue;
      }
      list.push(message);
    }

    const computed: ComputedRow[] = list.map((message, index) => {
      const recalled = message.is_recalled === true || notices.has(message.id);
      const prev = index > 0 ? list[index - 1] : null;
      const curMs = Date.parse(message.created_at);
      const prevMs = prev ? Date.parse(prev.created_at) : NaN;
      const crossedDay =
        prev && Number.isFinite(curMs) && Number.isFinite(prevMs)
          ? new Date(curMs).toDateString() !== new Date(prevMs).toDateString()
          : false;
      const showTimeMark =
        index === 0 ||
        crossedDay ||
        (Number.isFinite(curMs) && Number.isFinite(prevMs) && curMs - prevMs >= TIME_MARK_GAP_MS);

      return {
        message,
        recalled,
        timeMark: showTimeMark ? formatTimeMark(message.created_at) : null,
        groupHead: true,
        groupTail: true,
        join: 'none',
      };
    });

    for (let i = 0; i < computed.length; i += 1) {
      const cur = computed[i];
      if (cur.message.role === 'system' || cur.recalled || cur.message.card) continue;
      if (i > 0) {
        const prev = computed[i - 1];
        const prevMs = Date.parse(prev.message.created_at);
        const curMs = Date.parse(cur.message.created_at);
        const canJoinPrev =
          !cur.timeMark &&
          !prev.recalled &&
          !prev.message.card &&
          prev.message.role === cur.message.role &&
          senderName(prev.message) === senderName(cur.message) &&
          Number.isFinite(prevMs) &&
          Number.isFinite(curMs) &&
          curMs - prevMs <= GROUP_WINDOW_MS;
        if (canJoinPrev) {
          cur.groupHead = false;
          prev.groupTail = false;
          cur.join = 'above';
          prev.join = prev.join === 'above' ? 'both' : 'below';
        }
      }
    }

    return { visible: list, recallNotices: notices, rows: computed };
  }, [messages]);

  const jumpToQuotedMessage = useCallback(
    (quoteText: string, currentMessageId: number) => {
      const cleanQuote = quoteText.replace(/…$/, '').replace(/\s+/g, ' ').trim().toLowerCase();
      if (!cleanQuote || !scrollerRef.current) return;
      const target = [...visible]
        .reverse()
        .find((m) => {
          if (m.id >= currentMessageId || m.is_recalled || m.role === 'system') return false;
          const norm = (m.content || '').replace(/\s+/g, ' ').trim().toLowerCase();
          return norm.includes(cleanQuote.slice(0, 60));
        });
      if (!target) return;
      const el = scrollerRef.current.querySelector<HTMLElement>(`[data-msg-id="${target.id}"]`);
      if (!el) return;
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setJumpedMsgId(target.id);
      if (jumpTimerRef.current) window.clearTimeout(jumpTimerRef.current);
      jumpTimerRef.current = window.setTimeout(() => setJumpedMsgId(null), 1600);
    },
    [visible],
  );

  // Keep per-conversation search index synced inside the Web Worker
  const workerConvKey = String(conversationKey ?? '__default__');
  useEffect(() => {
    indexConversationMessagesViaWorker(
      workerConvKey,
      rows
        .filter((row) => !row.recalled)
        .map((row) => ({
          id: row.message.id,
          content: row.message.content || '',
          cardTitle: row.message.card?.title,
          cardNote: row.message.card?.note,
          attachmentNames: (row.message.attachments || []).map((att) => att.name),
        })),
    );
  }, [workerConvKey, rows]);

  // In-talk search matches: offloaded to Web Worker (with instant sync fallback)
  const trimmedFind = findOpen ? findQuery.trim() : '';
  const [workerMatchIds, setWorkerMatchIds] = useState<number[] | null>(null);
  useEffect(() => {
    if (!trimmedFind) {
      setWorkerMatchIds(null);
      return;
    }
    let cancelled = false;
    void searchConversationMessagesViaWorker(workerConvKey, trimmedFind).then((ids) => {
      if (!cancelled) setWorkerMatchIds(ids);
    });
    return () => {
      cancelled = true;
    };
  }, [workerConvKey, trimmedFind, rows]);

  const syncFallbackMatchIds = useMemo(() => {
    if (!trimmedFind || workerMatchIds !== null) return [] as number[];
    const lower = trimmedFind.toLowerCase();
    const ids: number[] = [];
    for (const row of rows) {
      if (row.recalled) continue;
      const m = row.message;
      const textHit = (m.content || '').toLowerCase().includes(lower);
      const cardHit =
        Boolean(m.card?.title?.toLowerCase().includes(lower)) ||
        Boolean(m.card?.note?.toLowerCase().includes(lower));
      const attHit = (m.attachments || []).some((att) => att.name.toLowerCase().includes(lower));
      if (textHit || cardHit || attHit) ids.push(m.id);
    }
    return ids;
  }, [rows, trimmedFind, workerMatchIds]);

  const matchIds = workerMatchIds ?? syncFallbackMatchIds;

  const safeMatchIdx = matchIds.length > 0 ? Math.min(activeMatchIdx, matchIds.length - 1) : 0;
  const activeMatchMessageId = matchIds.length > 0 ? matchIds[safeMatchIdx] : null;

  useEffect(() => {
    if (findOpen) {
      window.requestAnimationFrame(() => findInputRef.current?.focus());
    } else {
      setFindQuery('');
      setActiveMatchIdx(0);
    }
  }, [findOpen]);

  useEffect(() => {
    setActiveMatchIdx(matchIds.length > 0 ? matchIds.length - 1 : 0);
  }, [trimmedFind, matchIds.length]);

  useEffect(() => {
    if (!activeMatchMessageId || !scrollerRef.current) return;
    const el = scrollerRef.current.querySelector<HTMLElement>(`[data-msg-id="${activeMatchMessageId}"]`);
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [activeMatchMessageId, safeMatchIdx]);

  const scrollToBottom = useCallback((behavior: ScrollBehavior = 'smooth') => {
    const el = scrollerRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior });
    atEndRef.current = true;
    setAtEnd(true);
    setUnreadBelow(0);
    if (conversationKey !== undefined && conversationKey !== null) {
      readingMemoryRef.current.set(conversationKey, { scrollTop: el.scrollHeight, atEnd: true });
    }
  }, [conversationKey]);

  const handleScroll = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
    const nextAtEnd = distance <= AT_END_THRESHOLD;
    atEndRef.current = nextAtEnd;
    setAtEnd(nextAtEnd);
    if (nextAtEnd) setUnreadBelow(0);
    if (conversationKey !== undefined && conversationKey !== null) {
      readingMemoryRef.current.set(conversationKey, { scrollTop: el.scrollTop, atEnd: nextAtEnd });
    }
    setSelectionBar(null);
  }, [conversationKey]);

  // Smart scroll: restore reading position per conversation, preserve anchor on loadMore,
  // and never hijack scroll when reading history unless we sent the newest message.
  useLayoutEffect(() => {
    if (loading) return;
    const el = scrollerRef.current;
    if (!el) return;

    const firstId = visible[0]?.id;
    const lastMsg = visible[visible.length - 1];
    const lastId = lastMsg?.id;
    const switchedConversation = prevConvKeyRef.current !== conversationKey;

    if (switchedConversation) {
      prevConvKeyRef.current = conversationKey;
      prevFirstMsgIdRef.current = firstId;
      prevLastMsgIdRef.current = lastId;
      setUnreadBelow(0);
      setSelectionBar(null);
      const saved = conversationKey !== undefined && conversationKey !== null
        ? readingMemoryRef.current.get(conversationKey)
        : undefined;
      if (saved && !saved.atEnd) {
        el.scrollTop = saved.scrollTop;
        atEndRef.current = false;
        setAtEnd(false);
      } else {
        el.scrollTop = el.scrollHeight;
        atEndRef.current = true;
        setAtEnd(true);
      }
      prevScrollHeightRef.current = el.scrollHeight;
      return;
    }

    // Older messages prepended at top -> keep viewport anchored on the same message!
    if (prevFirstMsgIdRef.current !== undefined && firstId !== prevFirstMsgIdRef.current && prevLastMsgIdRef.current === lastId) {
      const delta = el.scrollHeight - prevScrollHeightRef.current;
      if (delta > 0) el.scrollTop += delta;
      prevFirstMsgIdRef.current = firstId;
      prevScrollHeightRef.current = el.scrollHeight;
      return;
    }

    // New message(s) appended at bottom
    if (lastId !== undefined && lastId !== prevLastMsgIdRef.current) {
      const prevIdx = prevLastMsgIdRef.current !== undefined
        ? visible.findIndex((m) => m.id === prevLastMsgIdRef.current)
        : -1;
      const added = prevIdx >= 0 ? visible.slice(prevIdx + 1) : lastMsg ? [lastMsg] : [];
      const selfSent = added.some((m) => m.role === 'admin');
      const incomingCount = added.filter((m) => m.role !== 'admin' && m.role !== 'system').length;

      if (atEndRef.current || selfSent || prevLastMsgIdRef.current === undefined) {
        el.scrollTo({ top: el.scrollHeight, behavior: prevLastMsgIdRef.current === undefined ? 'auto' : 'smooth' });
        atEndRef.current = true;
        setAtEnd(true);
        setUnreadBelow(0);
      } else if (incomingCount > 0) {
        setUnreadBelow((prev) => prev + incomingCount);
      }
    }

    prevFirstMsgIdRef.current = firstId;
    prevLastMsgIdRef.current = lastId;
    prevScrollHeightRef.current = el.scrollHeight;
  }, [conversationKey, loading, visible]);

  // Text selection floating toolbar (Veynode SelectionBar)
  const updateSelectionBar = useCallback(() => {
    const stageEl = stageRef.current;
    const sel = window.getSelection();
    if (!stageEl || !sel || sel.isCollapsed || sel.rangeCount === 0) {
      setSelectionBar(null);
      return;
    }
    const text = sel.toString().trim();
    if (!text) {
      setSelectionBar(null);
      return;
    }
    const anchorNode = sel.anchorNode;
    const focusNode = sel.focusNode;
    if (!anchorNode || !focusNode || !stageEl.contains(anchorNode) || !stageEl.contains(focusNode)) {
      setSelectionBar(null);
      return;
    }
    // Ignore selection inside find bar
    const anchorEl = anchorNode.nodeType === Node.ELEMENT_NODE ? (anchorNode as HTMLElement) : anchorNode.parentElement;
    if (anchorEl?.closest('[data-slot="find-in-talk"]')) {
      setSelectionBar(null);
      return;
    }
    const rangeRect = sel.getRangeAt(0).getBoundingClientRect();
    const stageRect = stageEl.getBoundingClientRect();
    if (rangeRect.width === 0 && rangeRect.height === 0) {
      setSelectionBar(null);
      return;
    }
    const toolbarHalf = 110;
    const rawLeft = rangeRect.left - stageRect.left + rangeRect.width / 2;
    const left = Math.min(Math.max(toolbarHalf, rawLeft), Math.max(toolbarHalf, stageRect.width - toolbarHalf));
    const preferAbove = rangeRect.top - stageRect.top > 52;
    const top = preferAbove
      ? rangeRect.top - stageRect.top - 42
      : Math.min(stageRect.height - 44, rangeRect.bottom - stageRect.top + 8);
    setSelectionBar({ text, left, top });
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSelectionBar(null);
    };
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target?.closest('[data-slot="selection-bar"]')) {
        setSelectionBar(null);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onPointerDown);
    };
  }, []);

  // Build full chronological gallery for current conversation & open Viewer.js
  const handlePreviewImage = useCallback(
    (clickedKey: string, url: string, alt?: string) => {
      if (!onPreviewImage) return;
      const gallery: AdminImageViewerItem[] = [];
      let initialIndex = -1;
      for (const message of visible) {
        const isRecalled = message.is_recalled === true || recallNotices.has(message.id);
        if (isRecalled || message.role === 'system') continue;
        const { screenshots } = extractLegacyScreenshots(message.content || '', message.legacy_image_urls);
        for (const legacyUrl of screenshots) {
          const itemKey = `legacy:${message.id}:${legacyUrl}`;
          if (itemKey === clickedKey) initialIndex = gallery.length;
          gallery.push({ url: legacyUrl, alt: '截图预览' });
        }
        const attachments = message.attachments || [];
        for (let idx = 0; idx < attachments.length; idx += 1) {
          const attachment = attachments[idx];
          if (attachment.kind !== 'image') continue;
          const itemKey = `att:${attachment.id}`;
          const itemUrl = itemKey === clickedKey ? url : resolvedAttachmentUrlsRef.current.get(attachment.id);
          if (!itemUrl) continue;
          if (itemKey === clickedKey) initialIndex = gallery.length;
          gallery.push({ url: itemUrl, alt: attachment.name || `图片${idx + 1}` });
        }
      }
      if (initialIndex < 0) {
        initialIndex = gallery.length;
        gallery.push({ url, alt });
      }
      onPreviewImage(url, alt, gallery, initialIndex);
    },
    [onPreviewImage, recallNotices, visible],
  );

  const stepMatch = (delta: number) => {
    if (!matchIds.length) return;
    setActiveMatchIdx((prev) => (prev + delta + matchIds.length) % matchIds.length);
  };

  return (
    <div ref={stageRef} className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
      {/* In-Talk Search Bar (Veynode FindInTalk) */}
      {findOpen && (
        <div
          data-slot="find-in-talk"
          className="cs-find-bar absolute right-4 top-3 z-20 flex w-[min(340px,calc(100%-32px))] items-center gap-1.5 rounded-xl border border-[var(--a-border-strong)] bg-[var(--a-surface-elevated)] px-2.5 py-1.5 shadow-lg"
        >
          <Search className="h-3.5 w-3.5 shrink-0 text-[var(--a-fg-subtle)]" />
          <input
            ref={findInputRef}
            type="text"
            autoComplete="off"
            spellCheck={false}
            value={findQuery}
            onChange={(e) => setFindQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                stepMatch(e.shiftKey ? -1 : 1);
              } else if (e.key === 'Escape') {
                onFindOpenChange?.(false);
              }
            }}
            placeholder="搜索当前对话消息…"
            className="min-w-0 flex-1 bg-transparent text-xs text-[var(--a-fg)] outline-none placeholder:text-[var(--a-fg-subtle)]"
          />
          {trimmedFind && (
            <span className="shrink-0 text-[11px] tabular-nums text-[var(--a-fg-muted)]">
              {matchIds.length ? `${safeMatchIdx + 1} / ${matchIds.length}` : '0 / 0'}
            </span>
          )}
          <button
            type="button"
            disabled={!matchIds.length}
            onClick={() => stepMatch(-1)}
            aria-label="上一条匹配"
            className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--a-fg-muted)] hover:bg-[var(--a-surface-hover)] hover:text-[var(--a-fg)] disabled:opacity-35"
          >
            <ChevronUp className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={!matchIds.length}
            onClick={() => stepMatch(1)}
            aria-label="下一条匹配"
            className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--a-fg-muted)] hover:bg-[var(--a-surface-hover)] hover:text-[var(--a-fg)] disabled:opacity-35"
          >
            <ChevronDown className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onFindOpenChange?.(false)}
            aria-label="关闭搜索"
            className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--a-fg-muted)] hover:bg-[var(--a-surface-hover)] hover:text-[var(--a-fg)]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Floating Selection Bar (Veynode SelectionBar) */}
      {selectionBar && (
        <div
          data-slot="selection-bar"
          role="toolbar"
          aria-label="划词快捷操作"
          style={{ left: selectionBar.left, top: selectionBar.top }}
          onMouseDown={(e) => e.preventDefault()}
          className="cs-selection-bar absolute z-20 flex -translate-x-1/2 items-center gap-0.5 rounded-xl border border-[var(--a-border-strong)] bg-[var(--a-surface-elevated)] p-1 shadow-lg"
        >
          <button
            type="button"
            onClick={() => {
              onCopyText?.(selectionBar.text);
              setSelectionBar(null);
              window.getSelection()?.removeAllRanges();
            }}
            className="inline-flex h-7 items-center gap-1 rounded-lg px-2 text-xs font-medium text-[var(--a-fg)] hover:bg-[var(--a-surface-hover)]"
          >
            <Copy className="h-3.5 w-3.5 text-[var(--a-fg-muted)]" />
            <span>复制</span>
          </button>
          {onQuoteText && (
            <button
              type="button"
              onClick={() => {
                onQuoteText(selectionBar.text);
                setSelectionBar(null);
                window.getSelection()?.removeAllRanges();
              }}
              className="inline-flex h-7 items-center gap-1 rounded-lg px-2 text-xs font-medium text-[var(--a-fg)] hover:bg-[var(--a-surface-hover)]"
            >
              <MessageSquareQuote className="h-3.5 w-3.5 text-[var(--a-fg-muted)]" />
              <span>引用</span>
            </button>
          )}
          {onAskAiText && (
            <button
              type="button"
              onClick={() => {
                onAskAiText(selectionBar.text);
                setSelectionBar(null);
                window.getSelection()?.removeAllRanges();
              }}
              className="inline-flex h-7 items-center gap-1 rounded-lg px-2 text-xs font-medium text-[var(--a-primary-text)] hover:bg-[var(--a-primary-soft)]"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>问 AI</span>
            </button>
          )}
        </div>
      )}

      {/* Scrollable Transcript Stream — extends beneath floating composer via --composer-inset */}
      <div
        ref={scrollerRef}
        onScroll={handleScroll}
        onMouseUp={updateSelectionBar}
        className="cs-transcript-scroller min-h-0 flex-1 overflow-y-auto px-4 pt-3"
      >
        {hasMore && (
          <div className="mb-3 flex justify-center">
            <button
              type="button"
              disabled={loadingMore}
              onClick={onLoadMore}
              className="inline-flex h-7 items-center gap-1.5 rounded-full border border-[var(--a-border)] bg-[var(--a-surface-subtle)] px-3 text-xs font-medium text-[var(--a-fg-muted)] transition-colors hover:border-[var(--a-border-strong)] hover:text-[var(--a-fg)] disabled:opacity-50"
            >
              {loadingMore ? '加载中…' : '加载更早消息'}
            </button>
          </div>
        )}

        {rows.length === 0 && (
          <p className="py-12 text-center text-sm text-[var(--a-fg-subtle)]">{emptyText}</p>
        )}

        {rows.map((row) => {
          const { message, recalled, timeMark, groupHead, groupTail, join } = row;
          if (message.role === 'system') {
            return (
              <div key={message.id} data-msg-id={message.id} className="my-2.5 flex flex-col items-center gap-1">
                {timeMark && (
                  <div className="cs-time-mark">
                    <span>{timeMark}</span>
                  </div>
                )}
                <p className="max-w-[85%] rounded-full bg-[var(--a-surface-subtle)] px-3 py-0.5 text-center text-[11.5px] text-[var(--a-fg-subtle)]">
                  {renderRichText(message.content || '', `s${message.id}`, trimmedFind, activeMatchMessageId === message.id)}
                </p>
              </div>
            );
          }

          const mine = message.role === 'admin';
          const isMatchActive = activeMatchMessageId === message.id || jumpedMsgId === message.id;
          const canRecall =
            !recalled &&
            mine &&
            Boolean(onRecall) &&
            recallWindowMinutes !== undefined &&
            withinRecallWindow(message.created_at, recallWindowMinutes);

          const { text: cleanText, screenshots } = recalled
            ? { text: '', screenshots: [] as string[] }
            : extractLegacyScreenshots(message.content || '', message.legacy_image_urls);
          const { leadingQuote, body: displayBody } = recalled
            ? { leadingQuote: null, body: '' }
            : extractLeadingReplyQuote(cleanText);
          const imageAttachments = recalled ? [] : (message.attachments || []).filter((a) => a.kind === 'image');
          const fileAttachments = recalled ? [] : (message.attachments || []).filter((a) => a.kind !== 'image');
          const totalImages = screenshots.length + imageAttachments.length;
          const gridClass =
            totalImages === 1
              ? 'flex'
              : totalImages === 2
                ? 'grid grid-cols-2 gap-1.5 max-w-[340px]'
                : totalImages === 4
                  ? 'grid grid-cols-2 gap-1.5 max-w-[300px]'
                  : 'grid grid-cols-3 gap-1.5 max-w-[360px]';
          const tileSizeClass =
            totalImages === 1 ? 'max-h-[240px] max-w-[300px]' : 'aspect-square w-full';

          return (
            <React.Fragment key={message.id}>
              {timeMark && (
                <div className="cs-time-mark">
                  <span>{timeMark}</span>
                </div>
              )}

              <div
                data-msg-id={message.id}
                className={`group/msg flex gap-2 ${mine ? 'justify-end' : 'justify-start'} ${
                  groupHead ? 'mt-3.5' : 'mt-1'
                } ${isMatchActive ? 'cs-msg-highlight' : ''}`}
              >
                {!mine && (
                  <div className="w-7 shrink-0 pt-0.5">
                    {groupHead && (
                      <IdentityAvatar
                        userId={messageSenderUserId(message)}
                        name={senderName(message)}
                        size={28}
                      />
                    )}
                  </div>
                )}

                <div className={`flex max-w-[78%] min-w-0 flex-col ${mine ? 'items-end' : 'items-start'}`}>
                  {groupHead && (
                    <span className="mb-1 px-1 text-[11.5px] font-medium text-[var(--a-fg-subtle)]">
                      {senderName(message)}
                    </span>
                  )}

                  <div className={`flex max-w-full items-center gap-1.5 ${mine ? 'flex-row-reverse' : 'flex-row'}`}>
                    <div className={`flex max-w-full flex-col gap-1 ${mine ? 'items-end' : 'items-start'}`}>
                      {message.card && !recalled ? (
                        <VeynodePaymentCard card={message.card} />
                      ) : recalled ? (
                        <div className="rounded-2xl border border-dashed border-[var(--a-border)] bg-[var(--a-surface-subtle)] px-3 py-1.5 text-xs italic text-[var(--a-fg-subtle)]">
                          {recallNotices.get(message.id) ?? CHAT_RECALL_NOTICE}
                        </div>
                      ) : (
                        <>
                          {leadingQuote && (
                            <button
                              type="button"
                              onClick={() => jumpToQuotedMessage(leadingQuote, message.id)}
                              title="点击定位原消息"
                              className={`cs-reply-quote ${mine ? 'is-mine' : 'is-peer'}`}
                            >
                              <CornerUpLeft className="mt-0.5 h-3 w-3 shrink-0 opacity-65" />
                              <span className="line-clamp-2 text-left">
                                {renderRichText(leadingQuote, `mq${message.id}`, trimmedFind, isMatchActive)}
                              </span>
                            </button>
                          )}

                          {displayBody.trim() !== '' && (
                            <div
                              data-join={join}
                              data-mine={mine ? 'true' : 'false'}
                              className={`cs-bubble ${mine ? 'is-mine' : 'is-peer'}`}
                            >
                              {renderFormattedMessageBody(displayBody, `m${message.id}`, trimmedFind, isMatchActive)}
                            </div>
                          )}

                          {totalImages > 0 && (
                            <div className={gridClass}>
                              {screenshots.map((url) => (
                                <button
                                  key={url}
                                  type="button"
                                  onClick={() => handlePreviewImage(`legacy:${message.id}:${url}`, url, '截图预览')}
                                  className={`cs-picture-tile group relative block overflow-hidden rounded-xl border border-[var(--a-border)] bg-[var(--a-surface-subtle)] ${tileSizeClass}`}
                                  aria-label="放大截图"
                                >
                                  <img
                                    src={url}
                                    alt="截图"
                                    loading="lazy"
                                    referrerPolicy="no-referrer"
                                    className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
                                  />
                                </button>
                              ))}
                              {imageAttachments.map((attachment, idx) => (
                                <VeynodeImageTile
                                  key={attachment.id}
                                  attachment={attachment}
                                  tileClassName={tileSizeClass}
                                  onUrlResolved={handleAttachmentUrlResolved}
                                  onPreview={(url) =>
                                    handlePreviewImage(`att:${attachment.id}`, url, attachment.name || `图片${idx + 1}`)
                                  }
                                />
                              ))}
                            </div>
                          )}

                          {fileAttachments.map((attachment) => (
                            <VeynodeAttachedFile key={attachment.id} attachment={attachment} />
                          ))}
                        </>
                      )}
                    </div>

                    {/* Subtle hover micro-actions beside each bubble (Copy / Quote / Recall) */}
                    {!recalled && (cleanText.trim() !== '' || canRecall) && (
                      <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity duration-150 group-hover/msg:opacity-100">
                        {cleanText.trim() !== '' && onCopyText && (
                          <SimpleTooltip side="top" content="复制消息">
                            <button
                              type="button"
                              aria-label="复制消息"
                              onClick={() => onCopyText(cleanText)}
                              className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--a-fg-subtle)] hover:bg-[var(--a-surface-hover)] hover:text-[var(--a-fg)]"
                            >
                              <Copy className="h-3.5 w-3.5" />
                            </button>
                          </SimpleTooltip>
                        )}
                        {cleanText.trim() !== '' && onQuoteText && (
                          <SimpleTooltip side="top" content="引用回复">
                            <button
                              type="button"
                              aria-label="引用回复"
                              onClick={() => onQuoteText(cleanText)}
                              className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--a-fg-subtle)] hover:bg-[var(--a-surface-hover)] hover:text-[var(--a-fg)]"
                            >
                              <MessageSquareQuote className="h-3.5 w-3.5" />
                            </button>
                          </SimpleTooltip>
                        )}
                        {canRecall && (
                          <SimpleTooltip side="top" content={`撤回（${recallWindowMinutes} 分钟内）`}>
                            <button
                              type="button"
                              aria-label="撤回消息"
                              onClick={() => onRecall?.(message)}
                              className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--a-fg-subtle)] hover:bg-[var(--a-danger-soft)] hover:text-[var(--a-danger)]"
                            >
                              <Undo2 className="h-3.5 w-3.5" />
                            </button>
                          </SimpleTooltip>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Compact footer meta only on group tail (or when AI metadata exists) */}
                  {(groupTail || Boolean(message.ai_meta?.source)) && (
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 px-1 text-[11px] text-[var(--a-fg-subtle)]">
                      {message.ai_meta?.source && (
                        <span className="font-medium text-[var(--a-primary-text)]">
                          {message.ai_meta.source === 'human_reviewed'
                            ? '人工确认建议'
                            : message.ai_meta.source === 'incident'
                              ? '事故话术'
                              : '自动回复'}
                        </span>
                      )}
                      {mine && message.ai_meta?.source && onInspectKnowledge && (
                        <button
                          type="button"
                          onClick={() => onInspectKnowledge(message.id)}
                          className="text-[11px] text-[var(--a-primary-text)] underline-offset-2 hover:underline"
                        >
                          知识来源
                        </button>
                      )}
                      {groupTail && (
                        <SimpleTooltip side="top" content={new Date(message.created_at).toLocaleString('zh-CN', { hour12: false })}>
                          <span className="tabular-nums">{formatBubbleTime(message.created_at)}</span>
                        </SimpleTooltip>
                      )}
                      {groupTail && mine && !recalled && (
                        <span
                          className={
                            message.id <= (userLastReadMessageId ?? 0)
                              ? 'text-[var(--a-success)]'
                              : 'text-[var(--a-fg-subtle)]'
                          }
                        >
                          {message.id <= (userLastReadMessageId ?? 0) ? '客户已读' : '客户未读'}
                        </span>
                      )}
                    </div>
                  )}
                </div>

                {mine && (
                  <div className="w-7 shrink-0 pt-0.5">
                    {groupHead && (
                      <IdentityAvatar userId={CUSTOMER_SERVICE_AVATAR_ID} name="Nice" size={28} />
                    )}
                  </div>
                )}
              </div>
            </React.Fragment>
          );
        })}
      </div>

      {/* Veynode ScrollToEnd floating glass circle / capsule */}
      <button
        type="button"
        data-shown={!atEnd ? 'true' : 'false'}
        data-news={unreadBelow > 0 ? 'count' : undefined}
        disabled={atEnd}
        tabIndex={atEnd ? -1 : 0}
        onClick={() => scrollToBottom('smooth')}
        className="cs-scroll-to-end"
        aria-label={unreadBelow > 0 ? `${unreadBelow} 条新消息，回到底部` : '回到底部'}
      >
        <span className="cs-scroll-to-end-icon" aria-hidden="true">
          <ArrowDown className="h-4 w-4" strokeWidth={2.3} />
        </span>
        {unreadBelow > 0 && (
          <span className="cs-scroll-to-end-label">
            {unreadBelow > 99 ? '99+' : unreadBelow} 条新消息
          </span>
        )}
      </button>
    </div>
  );
};
