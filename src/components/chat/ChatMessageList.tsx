import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Button, Card, Image, Modal, ModalBody, ModalContent, ModalHeader, ScrollShadow, Spinner, Tooltip } from '@heroui/react';
import { IdentityAvatar } from '../identity/IdentityAvatar';
import { CornerUpLeft, Download, FileText, Undo2 } from 'lucide-react';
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
}

const relativeTime = (value: string): string => {
  const seconds = Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 1000));
  if (seconds < 60) return '刚刚';
  if (seconds < 3600) return `${Math.floor(seconds / 60)} 分钟前`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)} 小时前`;
  return `${Math.floor(seconds / 86400)} 天前`;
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
  const [failed, setFailed] = useState(false);
  return <div className="mt-2">
    {!failed && <button type="button" aria-label="放大截图" className="cursor-zoom-in" onClick={() => onPreview(url)}>
      <img src={url} alt="截图" loading="lazy" referrerPolicy="no-referrer" className="max-h-40 max-w-[220px] rounded-lg object-contain" onError={() => setFailed(true)} />
    </button>}
    <a href={url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer" className="mt-1 block break-all text-xs underline underline-offset-2">{failed ? '打开原始截图' : '原始截图链接'}</a>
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
  return message.sender_name || '用户';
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
      <Image src={url} alt={attachment.name} className="max-h-40 max-w-[220px] cursor-zoom-in" onClick={() => onPreview(url)} />
    ) : failed ? (
      <Button size="sm" variant="light" onPress={() => { setFailed(false); setRetryNonce((value) => value + 1); }}>图片加载失败，重试</Button>
    ) : (
      <Spinner size="sm" />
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
    <Card className="mt-2 max-w-xs border border-default-200" shadow="none">
      <div className="flex items-center gap-2 p-3">
        <FileText size={20} className="text-default-500" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm">{attachment.name}</p>
          <p className="text-xs text-default-500">{formatBytes(attachment.bytes)}</p>
        </div>
        <Button
          isIconOnly
          size="sm"
          variant="light"
          aria-label="下载附件"
          isLoading={loading}
          onPress={() => {
            void download();
          }}
        >
          <Download size={16} />
        </Button>
      </div>
    </Card>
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
  emptyText = '暂无消息',
  scope,
  recallWindowMinutes,
  onRecall,
  userLastReadMessageId,
  onPayCard,
  payingCardId,
  onInspectKnowledge,
  onPreviewImage,
}: ChatMessageListProps): React.ReactElement {
  const bottomRef = useRef<HTMLDivElement>(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const resolvedAttachmentUrlsRef = useRef<Map<string, string>>(new Map());
  const handleAttachmentUrlResolved = useCallback((attachmentId: string, resolvedUrl: string | null) => {
    if (resolvedUrl) {
      resolvedAttachmentUrlsRef.current.set(attachmentId, resolvedUrl);
    } else {
      resolvedAttachmentUrlsRef.current.delete(attachmentId);
    }
  }, []);
  const newestMessageId = messages[messages.length - 1]?.id;
  useEffect(() => {
    if (loading) return undefined;
    const frame = window.requestAnimationFrame(() => {
      bottomRef.current?.scrollIntoView({ behavior: 'auto', block: 'end' });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [conversationKey, loading, newestMessageId]);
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
      if (!onPreviewImage) {
        setPreviewUrl(url);
        return;
      }
      const gallery: ChatImageGalleryItem[] = [];
      let initialIndex = -1;
      for (const message of visible) {
        const isRecalled = message.is_recalled === true || recallNotices.has(message.id);
        if (isRecalled || message.role === 'system') continue;
        for (const legacyUrl of extractLegacyScreenshotUrls(message.content || '', message.legacy_image_urls)) {
          const itemKey = `legacy:${message.id}:${legacyUrl}`;
          if (itemKey === clickedKey) initialIndex = gallery.length;
          gallery.push({ url: legacyUrl, alt: '截图预览' });
        }
        const attachments = message.attachments || [];
        for (let attachmentIndex = 0; attachmentIndex < attachments.length; attachmentIndex += 1) {
          const attachment = attachments[attachmentIndex];
          if (attachment.kind !== 'image') continue;
          const itemKey = `att:${attachment.id}`;
          const itemUrl = itemKey === clickedKey ? url : resolvedAttachmentUrlsRef.current.get(attachment.id);
          if (!itemUrl) continue;
          if (itemKey === clickedKey) initialIndex = gallery.length;
          gallery.push({ url: itemUrl, alt: attachment.name || `图片${attachmentIndex + 1}` });
        }
      }
      if (initialIndex < 0) {
        initialIndex = gallery.length;
        gallery.push({ url, alt });
      }
      onPreviewImage(url, alt, gallery, initialIndex);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [onPreviewImage, messages],
  );
  if (loading)
    return (
      <div className="flex min-h-48 items-center justify-center">
        <Spinner label="加载消息中" />
      </div>
    );
  return (
    <>
      <ScrollShadow className="h-full min-h-0 overflow-y-auto space-y-3 px-1" hideScrollBar>
        {hasMore && (
          <div className="text-center">
            <Button size="sm" variant="light" isLoading={loadingMore} onPress={onLoadMore}>
              加载更早消息
            </Button>
          </div>
        )}
        {visible.length === 0 && <p className="py-10 text-center text-sm text-default-500">{emptyText}</p>}
        {visible.map((message, index) => {
          const recalled = message.is_recalled === true || recallNotices.has(message.id);
          if (message.role === 'system')
            return (
              <p key={message.id} className="py-1 text-center text-xs text-default-400">
                {renderTextWithLinks(message.content || '', `s${message.id}`)}
              </p>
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
            <div key={message.id} className={`flex gap-2 ${mine ? 'justify-end' : 'justify-start'} ${grouped ? '-mt-1' : 'mt-3'}`}>
              {!mine && (
                <IdentityAvatar userId={scope === 'admin' ? messageSenderUserId(message) : CUSTOMER_SERVICE_AVATAR_ID} name={senderName(message)} size={28} className="mt-4" />
              )}
              <div className={`max-w-[80%] ${mine ? 'items-end' : 'items-start'} flex flex-col`}>
                {!grouped && <span className="mb-1 text-xs text-default-500">{senderName(message)}</span>}
                {message.card && !recalled ? (
                  <ChatCardView message={message} card={message.card} scope={scope} onPayCard={onPayCard} paying={payingCardId === message.id} />
                ) : (
                  <div className={`flex flex-col gap-1 ${mine ? 'items-end' : 'items-start'}`}>
                    {(() => {
                      const { leadingQuote, body } = recalled
                        ? { leadingQuote: null, body: '' }
                        : splitClientQuote(message.content || '');
                      return (
                        <>
                          {leadingQuote && (
                            <div
                              className={`inline-flex max-w-[320px] items-start gap-1.5 rounded-xl border border-default-200 bg-default-50 px-2.5 py-1 text-xs leading-5 text-default-500 ${
                                mine ? 'rounded-br-sm' : 'rounded-bl-sm'
                              }`}
                            >
                              <CornerUpLeft className="mt-1 h-3 w-3 shrink-0 opacity-65" />
                              <span className="line-clamp-2">{renderTextWithLinks(leadingQuote, `cq-${message.id}`)}</span>
                            </div>
                          )}
                          <div
                            className={`rounded-2xl px-3 py-2 text-sm ${mine ? 'bg-primary text-primary-foreground' : 'bg-default-100 text-default-800'}`}
                          >
                            {recalled ? (
                              <p className="whitespace-pre-wrap break-words text-xs italic opacity-70">{recallNotices.get(message.id) ?? CHAT_RECALL_NOTICE}</p>
                            ) : (
                              <>
                                <ChatText
                                  content={body}
                                  legacyImages={message.legacy_image_urls}
                                  onPreview={(url) => handlePreviewImage(`legacy:${message.id}:${url}`, url, '截图预览')}
                                />
                                {message.attachments?.map((attachment, attachmentIndex) => (
                                  <div key={attachment.id}>
                                    {attachment.kind === 'image' && <p className="mb-1 text-xs opacity-70">图片{attachmentIndex + 1}</p>}
                                    <AttachmentView
                                      attachment={attachment}
                                      scope={scope}
                                      onUrlResolved={handleAttachmentUrlResolved}
                                      onPreview={(url) => handlePreviewImage(`att:${attachment.id}`, url, attachment.name || `图片${attachmentIndex + 1}`)}
                                    />
                                  </div>
                                ))}
                              </>
                            )}
                          </div>
                        </>
                      );
                    })()}
                  </div>
                )}
                <div className="mt-1 flex items-center gap-1">
                  {scope === 'admin' && message.ai_meta?.source && <span className="text-xs text-secondary">{message.ai_meta.source === 'human_reviewed' ? '人工确认建议' : message.ai_meta.source === 'incident' ? '事故话术' : '自动回复'}</span>}
                  {scope === 'admin' && message.role === 'admin' && message.ai_meta?.source && onInspectKnowledge && <Button size="sm" variant="light" className="h-6 min-w-0 px-1 text-xs" onPress={() => onInspectKnowledge(message.id)}>查看知识来源</Button>}
                  <Tooltip content={new Date(message.created_at).toLocaleString()}>
                    <span className="text-xs text-default-400">{relativeTime(message.created_at)}</span>
                  </Tooltip>
                  {scope === 'admin' && message.role === 'admin' && !recalled && (
                    <span className={`text-xs ${message.id <= (userLastReadMessageId ?? 0) ? 'text-success' : 'text-default-500'}`}>
                      {message.id <= (userLastReadMessageId ?? 0) ? '客户已读' : '客户未读'}
                    </span>
                  )}
                  {canRecall && (
                    <Tooltip content={`撤回这条消息（${recallWindowMinutes} 分钟内可撤回）`}>
                      <Button isIconOnly size="sm" variant="light" aria-label="撤回消息" onPress={() => onRecall?.(message)}>
                        <Undo2 className="h-3.5 w-3.5" />
                      </Button>
                    </Tooltip>
                  )}
                </div>
              </div>
              {mine && (
                <IdentityAvatar userId={scope === 'admin' ? CUSTOMER_SERVICE_AVATAR_ID : messageSenderUserId(message)} name={senderName(message)} size={28} className="mt-4" />
              )}
            </div>
          );
        })}
        <div ref={bottomRef} />
      </ScrollShadow>
      <Modal
        isOpen={Boolean(previewUrl)}
        onOpenChange={(open) => {
          if (!open) setPreviewUrl('');
        }}
        size="3xl"
      >
        <ModalContent>
          <ModalHeader>图片预览</ModalHeader>
          <ModalBody className="pb-6">
            <Image src={previewUrl} alt="附件预览" referrerPolicy="no-referrer" className="max-h-[70vh] object-contain" />
          </ModalBody>
        </ModalContent>
      </Modal>
    </>
  );
}
