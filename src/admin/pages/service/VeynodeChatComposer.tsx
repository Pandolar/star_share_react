import React, { useEffect, useRef, useState } from 'react';
import { ArrowUp, FileText, Paperclip, X, Zap } from 'lucide-react';
import { compressImageFile } from '../../../components/chat/imageCompression';
import { buildAttachmentUrl, fetchAttachmentBlob, formatBytes } from '../../../components/chat/attachmentCache';
import {
  getCachedAdminAttachmentUrl,
  loadAdminAttachmentUrlViaWorker,
} from './workers/csWorkerClient';
import type { ChatAttachment, ChatAttachmentConfig, ChatAttachmentKind } from '../../../components/chat/types';
import { openAdminImageViewer } from '../../lib/imageViewer';
import { adminToast, VeynodeSpinner } from '../../ui';
import { VeynodeEmojiPopover } from './VeynodeEmojiPopover';
import { VeynodeQuickReplyPalette, type VeynodeQuickReplyItem } from './VeynodeQuickReplyPopover';

export interface VeynodeChatComposerProps {
  value: string;
  onValueChange: (value: string) => void;
  onSend: () => void;
  sending?: boolean;
  disabled?: boolean;
  disabledHint?: string;
  placeholder?: string;
  maxLength: number;
  attachmentConfig: ChatAttachmentConfig;
  attachments: ChatAttachment[];
  onAttachmentsChange: (next: ChatAttachment[]) => void;
  uploadAttachment: (file: File) => Promise<ChatAttachment>;
  quickReplies?: VeynodeQuickReplyItem[];
  onPickQuickReply?: (id: string, content: string) => void;
  onDeleteQuickReply?: (id: string) => void;
  attachmentScope?: 'user' | 'admin';
  extraActions?: React.ReactNode;
  rightActions?: React.ReactNode;
  footerNote?: React.ReactNode;
  inputRef?: React.RefObject<HTMLTextAreaElement | null>;
}

const kindFor = (file: File, config: ChatAttachmentConfig): ChatAttachmentKind | null => {
  const extension = `.${file.name.split('.').pop()?.toLowerCase() || ''}`;
  return (
    (Object.keys(config.types) as ChatAttachmentKind[]).find(
      (kind) => config.types[kind].enabled && config.types[kind].extensions.includes(extension),
    ) || null
  );
};

/**
 * Veynode-inspired floating capsule chat composer for Admin Customer Service:
 * - Pure --a-* theme tokens (no HeroUI mismatch)
 * - 56x56 pending image thumbnail cards with click-to-preview
 * - Searchable `/` slash-command Quick Reply palette + keyboard navigation
 * - Soft scroll fade mask when multiline content scrolls
 */
export const VeynodeChatComposer: React.FC<VeynodeChatComposerProps> = ({
  value,
  onValueChange,
  onSend,
  sending = false,
  disabled = false,
  disabledHint,
  placeholder = '输入回复内容…',
  maxLength,
  attachmentConfig,
  attachments,
  onAttachmentsChange,
  uploadAttachment,
  quickReplies,
  onPickQuickReply,
  onDeleteQuickReply,
  attachmentScope = 'admin',
  extraActions,
  rightActions,
  footerNote,
  inputRef,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const internalTextareaRef = useRef<HTMLTextAreaElement>(null);
  const textareaRef = inputRef || internalTextareaRef;
  const [uploading, setUploading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [isOverflowing, setIsOverflowing] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  const [slashDismissed, setSlashDismissed] = useState(false);
  const [localPreviews, setLocalPreviews] = useState<Record<string, string>>({});
  const previewsRef = useRef<Record<string, string>>({});
  previewsRef.current = localPreviews;

  const hasQuickReplies = Boolean(quickReplies?.length && onPickQuickReply && !disabled);
  const slashMatch = hasQuickReplies && !slashDismissed && value.startsWith('/') && !value.includes('\n');
  const slashQuery = slashMatch ? value.slice(1) : null;
  const paletteOpen = quickOpen || slashMatch;

  useEffect(() => {
    if (!value.startsWith('/')) setSlashDismissed(false);
  }, [value]);

  const accept = (Object.keys(attachmentConfig.types) as ChatAttachmentKind[])
    .filter((kind) => attachmentConfig.types[kind].enabled)
    .flatMap((kind) => attachmentConfig.types[kind].extensions)
    .join(',');

  // Auto-grow textarea cleanly up to 180px & detect scroll overflow for Veynode edge fade
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const nextHeight = Math.min(180, Math.max(44, el.scrollHeight));
    el.style.height = `${nextHeight}px`;
    setIsOverflowing(el.scrollHeight > 180);
  }, [value, textareaRef]);

  // Ensure every pending image attachment has a thumbnail preview URL (even if restored from draft)
  useEffect(() => {
    let cancelled = false;
    attachments.forEach((attachment) => {
      if (attachment.kind !== 'image' || previewsRef.current[attachment.id]) return;
      if (attachmentScope === 'admin') {
        const cached = getCachedAdminAttachmentUrl(attachment.id);
        if (cached) {
          setLocalPreviews((prev) => (prev[attachment.id] ? prev : { ...prev, [attachment.id]: cached }));
          return;
        }
        loadAdminAttachmentUrlViaWorker(attachment.id)
          .then((url) => {
            if (!cancelled) {
              setLocalPreviews((prev) => (prev[attachment.id] ? prev : { ...prev, [attachment.id]: url }));
            }
          })
          .catch(() => undefined);
        return;
      }
      fetchAttachmentBlob(buildAttachmentUrl(attachmentScope, attachment.id))
        .then((blob) => {
          if (cancelled) return;
          const url = URL.createObjectURL(blob);
          setLocalPreviews((prev) => (prev[attachment.id] ? prev : { ...prev, [attachment.id]: url }));
        })
        .catch(() => undefined);
    });
    return () => {
      cancelled = true;
    };
  }, [attachments, attachmentScope]);

  // Revoke component-owned preview URLs when attachments are removed (skip Worker LRU-managed URLs)
  useEffect(() => {
    const activeIds = new Set(attachments.map((a) => a.id));
    setLocalPreviews((prev) => {
      let changed = false;
      const next: Record<string, string> = {};
      for (const [id, url] of Object.entries(prev)) {
        if (activeIds.has(id)) next[id] = url;
        else {
          if (attachmentScope !== 'admin' || getCachedAdminAttachmentUrl(id) !== url) {
            URL.revokeObjectURL(url);
          }
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [attachments, attachmentScope]);

  useEffect(() => {
    return () => {
      Object.entries(previewsRef.current).forEach(([id, url]) => {
        if (attachmentScope !== 'admin' || getCachedAdminAttachmentUrl(id) !== url) {
          URL.revokeObjectURL(url);
        }
      });
    };
  }, [attachmentScope]);

  const uploadFiles = async (files: FileList | File[]) => {
    const selected = Array.from(files);
    if (!attachmentConfig.enabled) {
      adminToast.error('附件功能未开启');
      return;
    }
    if (attachments.length + selected.length > attachmentConfig.max_count_per_message) {
      adminToast.error(`每条消息最多 ${attachmentConfig.max_count_per_message} 个附件`);
      return;
    }
    const totalBytes =
      attachments.reduce((sum, item) => sum + item.bytes, 0) +
      selected.reduce((sum, file) => sum + file.size, 0);
    if (totalBytes > attachmentConfig.max_total_mb_per_message * 1024 * 1024) {
      adminToast.error(`附件总大小最多 ${attachmentConfig.max_total_mb_per_message} MB`);
      return;
    }
    setUploading(true);
    try {
      const uploaded: ChatAttachment[] = [];
      const newPreviews: Record<string, string> = {};
      for (let index = 0; index < selected.length; index += 1) {
        const file = selected[index];
        const kind = kindFor(file, attachmentConfig);
        if (!kind) {
          adminToast.error(`不支持的文件类型：${file.name}`);
          continue;
        }
        const type = attachmentConfig.types[kind];
        if (file.size > type.max_upload_mb * 1024 * 1024) {
          adminToast.error(`${file.name} 超过 ${type.max_upload_mb} MB 限制`);
          continue;
        }
        const prepared =
          kind === 'image' && type.compress && type.max_edge && type.quality && type.max_compressed_mb
            ? await compressImageFile(file, {
                max_edge: type.max_edge,
                quality: type.quality,
                max_compressed_mb: type.max_compressed_mb,
              })
            : file;
        const uploadFile =
          kind === 'image'
            ? new File(
                [prepared],
                `图片${attachments.length + uploaded.length + 1}.${prepared.name.split('.').pop() || 'webp'}`,
                { type: prepared.type },
              )
            : prepared;
        const saved = await uploadAttachment(uploadFile);
        if (kind === 'image') {
          newPreviews[saved.id] = URL.createObjectURL(prepared);
        }
        uploaded.push(saved);
      }
      if (Object.keys(newPreviews).length) {
        setLocalPreviews((prev) => ({ ...prev, ...newPreviews }));
      }
      if (uploaded.length) onAttachmentsChange([...attachments, ...uploaded]);
    } catch (error) {
      adminToast.error(error instanceof Error ? error.message : '附件上传失败');
    } finally {
      setUploading(false);
    }
  };

  const canSendNow = !disabled && !sending && Boolean(value.trim() || attachments.length);
  const triggerSend = () => {
    if (canSendNow) onSend();
  };

  const previewPendingImage = (clickedId: string) => {
    const gallery = attachments
      .filter((a) => a.kind === 'image' && Boolean(localPreviews[a.id]))
      .map((a, idx) => ({ id: a.id, url: localPreviews[a.id], alt: a.name || `待发图片 ${idx + 1}` }));
    const idx = gallery.findIndex((item) => item.id === clickedId);
    if (idx < 0) return;
    openAdminImageViewer(gallery[idx].url, gallery[idx].alt, gallery, idx);
  };

  return (
    <div
      className={`cs-veynode-composer px-3.5 pb-2.5 pt-2.5 ${dragging ? 'is-dragging' : ''} ${
        isOverflowing ? 'is-overflowing' : ''
      }`}
      onDragOver={(event) => {
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        void uploadFiles(event.dataTransfer.files);
      }}
    >
      {hasQuickReplies && (
        <VeynodeQuickReplyPalette
          items={quickReplies!}
          open={paletteOpen}
          slashQuery={slashQuery}
          disabled={disabled}
          onOpenChange={(next) => {
            if (!next) {
              setQuickOpen(false);
              if (slashMatch) setSlashDismissed(true);
            } else {
              setQuickOpen(true);
            }
          }}
          onSend={(id, content) => {
            if (slashMatch) onValueChange('');
            onPickQuickReply?.(id, content);
          }}
          onInsert={(content) => {
            const next = slashMatch ? content : value ? `${value}\n${content}` : content;
            onValueChange(next.slice(0, maxLength));
            window.requestAnimationFrame(() => textareaRef.current?.focus());
          }}
          onDelete={onDeleteQuickReply}
        />
      )}

      {dragging && (
        <div className="mb-2 rounded-xl border border-[var(--a-primary-soft-border)] bg-[var(--a-primary-soft)] px-3 py-1.5 text-xs font-medium text-[var(--a-primary-text)]">
          松开即可上传附件
        </div>
      )}

      {disabled && disabledHint && (
        <div className="mb-2 rounded-xl border border-[var(--a-warning-border)] bg-[var(--a-warning-soft)] px-3 py-1.5 text-xs text-[var(--a-warning)]">
          {disabledHint}
        </div>
      )}

      {/* Pending Attachments: 56x56 image thumbnails + file cards */}
      {attachments.length > 0 && (
        <div className="mb-2 flex flex-wrap items-center gap-2">
          {attachments.map((attachment, index) =>
            attachment.kind === 'image' ? (
              <div
                key={attachment.id}
                className="group relative h-14 w-14 overflow-hidden rounded-xl border border-[var(--a-border)] bg-[var(--a-surface-subtle)]"
              >
                {localPreviews[attachment.id] ? (
                  <button
                    type="button"
                    onClick={() => previewPendingImage(attachment.id)}
                    className="block h-full w-full cursor-zoom-in"
                    title="点击预览待发图片"
                  >
                    <img
                      src={localPreviews[attachment.id]}
                      alt={attachment.name || `图片${index + 1}`}
                      className="h-full w-full object-cover"
                    />
                  </button>
                ) : (
                  <div className="h-full w-full animate-pulse bg-[var(--a-surface-hover)]" />
                )}
                <button
                  type="button"
                  aria-label="移除图片"
                  onClick={() => onAttachmentsChange(attachments.filter((item) => item.id !== attachment.id))}
                  className="absolute right-0.5 top-0.5 inline-flex h-5 w-5 items-center justify-center rounded-full bg-black/65 text-white transition-transform hover:scale-105 hover:bg-black/85"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            ) : (
              <span
                key={attachment.id}
                className="inline-flex max-w-[220px] items-center gap-1.5 rounded-xl border border-[var(--a-border)] bg-[var(--a-surface-subtle)] px-2.5 py-1.5 text-xs text-[var(--a-fg)]"
              >
                <FileText className="h-3.5 w-3.5 shrink-0 text-[var(--a-primary-text)]" />
                <span className="truncate font-medium">{attachment.name}</span>
                <span className="shrink-0 text-[10.5px] text-[var(--a-fg-subtle)]">{formatBytes(attachment.bytes)}</span>
                <button
                  type="button"
                  aria-label="移除附件"
                  onClick={() => onAttachmentsChange(attachments.filter((item) => item.id !== attachment.id))}
                  className="rounded-full p-0.5 text-[var(--a-fg-muted)] transition-colors hover:bg-[var(--a-surface-hover)] hover:text-[var(--a-fg)]"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ),
          )}
        </div>
      )}

      {uploading && (
        <div className="mb-2 flex items-center gap-1.5 text-xs text-[var(--a-fg-muted)]">
          <VeynodeSpinner className="size-3.5" aria-hidden="true" />
          <span>附件上传中…</span>
        </div>
      )}

      <textarea
        ref={textareaRef}
        value={value}
        onChange={(event) => onValueChange(event.target.value.slice(0, maxLength))}
        placeholder={`${placeholder}（Enter 发送，Shift/Ctrl/⌘ + Enter 换行${hasQuickReplies ? '，输入 / 唤起快捷回复' : ''}）`}
        maxLength={maxLength}
        disabled={disabled}
        rows={1}
        className="cs-veynode-textarea"
        onKeyDown={(event) => {
          if (paletteOpen && ['ArrowUp', 'ArrowDown', 'Enter', 'Tab', 'Escape'].includes(event.key)) {
            return;
          }
          if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
            if (event.ctrlKey || event.metaKey || event.shiftKey) return;
            event.preventDefault();
            triggerSend();
          }
        }}
        onPaste={(event) => {
          if (event.clipboardData.files.length) void uploadFiles(event.clipboardData.files);
        }}
      />

      <div className="mt-1.5 flex flex-wrap items-center gap-1 border-t border-[var(--a-border)] pt-2">
        <input
          ref={fileInputRef}
          type="file"
          className="hidden"
          multiple
          accept={accept}
          onChange={(event) => {
            if (event.target.files) void uploadFiles(event.target.files);
            event.target.value = '';
          }}
        />
        <button
          type="button"
          aria-label="添加附件"
          title="添加附件"
          disabled={disabled || uploading || !attachmentConfig.enabled}
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--a-fg-muted)] transition-colors hover:bg-[var(--a-surface-hover)] hover:text-[var(--a-fg)] disabled:pointer-events-none disabled:opacity-40"
        >
          <Paperclip className="h-4 w-4" />
        </button>

        <VeynodeEmojiPopover
          disabled={disabled}
          onPick={(emoji) => onValueChange(value.length + emoji.length > maxLength ? value : value + emoji)}
        />

        {hasQuickReplies && (
          <button
            type="button"
            data-quick-reply-trigger="true"
            disabled={disabled}
            onClick={() => setQuickOpen((prev) => !prev)}
            className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-xs font-medium transition-colors disabled:pointer-events-none disabled:opacity-40 ${
              paletteOpen
                ? 'border-[var(--a-primary)] bg-[var(--a-primary-soft)] text-[var(--a-primary-text)]'
                : 'border-[var(--a-border)] bg-[var(--a-surface-subtle)] text-[var(--a-fg-muted)] hover:border-[var(--a-border-strong)] hover:text-[var(--a-fg)]'
            }`}
            title="快捷回复（输入框输入 / 也可快速唤起）"
          >
            <Zap className="h-3.5 w-3.5" />
            <span>快捷回复</span>
          </button>
        )}

        {extraActions}

        <div className="ml-auto flex items-center gap-2">
          {rightActions}
          <span className="text-[11.5px] tabular-nums text-[var(--a-fg-subtle)]">
            {value.length}/{maxLength}
          </span>
          <button
            type="button"
            aria-label="发送消息"
            title="发送消息 (Enter)"
            disabled={!canSendNow}
            onClick={triggerSend}
            className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[var(--a-primary)] text-[var(--a-primary-fg)] transition-all hover:bg-[var(--a-primary-hover)] active:scale-95 disabled:pointer-events-none disabled:bg-[var(--a-surface-hover)] disabled:text-[var(--a-fg-subtle)]"
          >
            {sending ? <VeynodeSpinner className="h-4 w-4" /> : <ArrowUp className="h-4 w-4" strokeWidth={2.4} />}
          </button>
        </div>
      </div>

      {footerNote && <div className="mt-1.5 text-xs text-[var(--a-fg-subtle)]">{footerNote}</div>}
    </div>
  );
};
