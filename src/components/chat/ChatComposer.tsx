import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CornerUpLeft, FileText, Paperclip, Send, X } from 'lucide-react';
import { VeynodeSpinner } from '../../admin/ui';
import { openAdminImageViewer } from '../../admin/lib/imageViewer';
import EmojiPicker from './EmojiPicker';
import QuickReplyMenu from './QuickReplyMenu';
import type { ChatAttachment, ChatAttachmentConfig, ChatAttachmentKind } from './types';
import { compressImageFile } from './imageCompression';
import { formatBytes } from './attachmentCache';
import { toast } from '../../utils/toast';

export interface ChatComposerProps {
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
  quickReplies?: { id: string; title: string; content: string; group?: string; attachments?: ChatAttachment[] }[];
  onPickQuickReply?: (id: string, content: string) => void;
  onDeleteQuickReply?: (id: string) => void;
  attachmentScope?: 'user' | 'admin';
  extraActions?: React.ReactNode;
  footerNote?: React.ReactNode;
  quotedReply?: { sender: string; text: string } | null;
  onClearQuote?: () => void;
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

export default function ChatComposer({
  value,
  onValueChange,
  onSend,
  sending = false,
  disabled = false,
  disabledHint,
  placeholder,
  maxLength,
  attachmentConfig,
  attachments,
  onAttachmentsChange,
  uploadAttachment,
  quickReplies,
  onPickQuickReply,
  onDeleteQuickReply,
  attachmentScope = 'user',
  extraActions,
  footerNote,
  quotedReply = null,
  onClearQuote,
  inputRef: externalTextareaRef,
}: ChatComposerProps): React.ReactElement {
  const { t } = useTranslation('user-misc', { keyPrefix: 'chat.composer' });
  const inputRef = useRef<HTMLInputElement>(null);
  const internalTextareaRef = useRef<HTMLTextAreaElement>(null);
  const textareaRef = externalTextareaRef ?? internalTextareaRef;
  const [uploading, setUploading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [localPreviews, setLocalPreviews] = useState<Record<string, string>>({});
  const previewsRef = useRef<Record<string, string>>({});
  previewsRef.current = localPreviews;

  const resolvedPlaceholder = placeholder || t('defaultPlaceholder');

  // Auto-resize textarea smoothly (matches Admin VeynodeChatComposer)
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(Math.max(el.scrollHeight, 56), 160)}px`;
  }, [value, textareaRef]);

  // Revoke object URLs when removed or unmounted
  useEffect(() => {
    const activeIds = new Set(attachments.map((item) => item.id));
    const staleEntries = Object.entries(previewsRef.current).filter(([id]) => !activeIds.has(id));
    if (staleEntries.length === 0) return;
    staleEntries.forEach(([, url]) => URL.revokeObjectURL(url));
    setLocalPreviews((prev) => {
      const next = { ...prev };
      staleEntries.forEach(([id]) => { delete next[id]; });
      return next;
    });
  }, [attachments]);

  useEffect(() => () => {
    Object.values(previewsRef.current).forEach((url) => URL.revokeObjectURL(url));
  }, []);

  const accept = (Object.keys(attachmentConfig.types) as ChatAttachmentKind[])
    .filter((kind) => attachmentConfig.types[kind].enabled)
    .flatMap((kind) => attachmentConfig.types[kind].extensions)
    .join(',');

  const uploadFiles = async (files: FileList | File[]) => {
    const selected = Array.from(files);
    if (!attachmentConfig.enabled) {
      toast.error(t('error.attachmentsDisabled'));
      return;
    }
    if (attachments.length + selected.length > attachmentConfig.max_count_per_message) {
      toast.error(t('error.maxCount', { count: attachmentConfig.max_count_per_message }));
      return;
    }
    const totalBytes =
      attachments.reduce((sum, attachment) => sum + attachment.bytes, 0) +
      selected.reduce((sum, file) => sum + file.size, 0);
    if (totalBytes > attachmentConfig.max_total_mb_per_message * 1024 * 1024) {
      toast.error(t('error.maxTotalSize', { size: attachmentConfig.max_total_mb_per_message }));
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
          toast.error(t('error.unsupportedType', { name: file.name }));
          continue;
        }
        const type = attachmentConfig.types[kind];
        if (file.size > type.max_upload_mb * 1024 * 1024) {
          toast.error(t('error.fileTooLarge', { name: file.name, size: type.max_upload_mb }));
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
                `image-${attachments.length + uploaded.length + 1}.${prepared.name.split('.').pop() || 'webp'}`,
                { type: prepared.type },
              )
            : prepared;
        const item = await uploadAttachment(uploadFile);
        uploaded.push(item);
        if (kind === 'image') {
          newPreviews[item.id] = URL.createObjectURL(prepared);
        }
      }
      if (Object.keys(newPreviews).length > 0) {
        setLocalPreviews((prev) => ({ ...prev, ...newPreviews }));
      }
      if (uploaded.length) onAttachmentsChange([...attachments, ...uploaded]);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('error.uploadFailed'));
    } finally {
      setUploading(false);
    }
  };

  const previewPendingImage = (attachmentId: string) => {
    const gallery = attachments
      .filter((item) => item.kind === 'image' && localPreviews[item.id])
      .map((item, idx) => ({
        url: localPreviews[item.id],
        alt: item.name || t('imageIndex', { index: idx + 1 }),
      }));
    const idx = attachments
      .filter((item) => item.kind === 'image' && localPreviews[item.id])
      .findIndex((item) => item.id === attachmentId);
    if (gallery.length > 0) {
      openAdminImageViewer(gallery[Math.max(0, idx)].url, gallery[Math.max(0, idx)].alt, gallery, Math.max(0, idx));
    }
  };

  const canSend = !disabled && !sending && Boolean(value.trim() || attachments.length);
  const send = () => {
    if (canSend) onSend();
  };

  return (
    <div
      data-admin-v2-portal=""
      className={`rounded-xl border transition-all ${
        dragging
          ? 'border-[var(--a-primary)] bg-[var(--a-primary-soft)] ring-2 ring-[var(--a-primary-ring)]'
          : 'border-[var(--a-input-border)] bg-[var(--a-surface)] focus-within:border-[var(--a-primary)] focus-within:ring-2 focus-within:ring-[var(--a-primary-ring)] hover:border-[var(--a-input-border-hover)]'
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
      {dragging && (
        <div className="mx-3 mt-2.5 rounded-lg border border-[var(--a-primary-soft-border)] bg-[var(--a-primary-soft)] px-3 py-1.5 text-xs font-medium text-[var(--a-primary-text)]">
          {t('dropHint')}
        </div>
      )}

      {disabled && disabledHint && (
        <div className="mx-3 mt-2.5 rounded-lg border border-[var(--a-warning-border)] bg-[var(--a-warning-soft)] px-3 py-1.5 text-xs text-[var(--a-warning)]">
          {disabledHint}
        </div>
      )}

      {quotedReply && (
        <div className="mx-3 mt-2.5 flex items-start gap-2 rounded-lg border border-[var(--a-border)] bg-[var(--a-surface-subtle)] px-3 py-2 text-xs">
          <CornerUpLeft className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--a-primary-text)]" />
          <div className="min-w-0 flex-1">
            <p className="font-medium text-[var(--a-fg)]">
              {t('replyingTo', { sender: quotedReply.sender })}
            </p>
            <p className="mt-0.5 line-clamp-2 whitespace-pre-wrap break-words text-[var(--a-fg-muted)]">
              {quotedReply.text}
            </p>
          </div>
          {onClearQuote && (
            <button
              type="button"
              aria-label={t('cancelQuote')}
              onClick={onClearQuote}
              className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-[var(--a-fg-muted)] transition-colors hover:bg-[var(--a-surface-hover)] hover:text-[var(--a-fg)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      )}

      {attachments.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 px-3 pt-2.5">
          {attachments.map((attachment, index) =>
            attachment.kind === 'image' && localPreviews[attachment.id] ? (
              <div
                key={attachment.id}
                className="group relative h-14 w-14 overflow-hidden rounded-xl border border-[var(--a-border)] bg-[var(--a-surface-subtle)]"
              >
                <button
                  type="button"
                  onClick={() => previewPendingImage(attachment.id)}
                  className="block h-full w-full cursor-zoom-in"
                  title={t('previewImage')}
                >
                  <img
                    src={localPreviews[attachment.id]}
                    alt={attachment.name || t('imageIndex', { index: index + 1 })}
                    className="h-full w-full object-cover"
                  />
                </button>
                <button
                  type="button"
                  aria-label={t('removeAttachment')}
                  onClick={() => onAttachmentsChange(attachments.filter((item) => item.id !== attachment.id))}
                  className="absolute right-0.5 top-0.5 inline-flex h-5 w-5 items-center justify-center rounded-full bg-black/65 text-white transition-transform hover:scale-105 hover:bg-black/85"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            ) : (
              <span
                key={attachment.id}
                className="inline-flex max-w-[220px] items-center gap-1.5 rounded-lg border border-[var(--a-border)] bg-[var(--a-surface-subtle)] px-2.5 py-1 text-xs text-[var(--a-fg)]"
              >
                <FileText className="h-3.5 w-3.5 shrink-0 text-[var(--a-primary-text)]" />
                <span className="truncate font-medium">
                  {attachment.kind === 'image' ? t('imageIndex', { index: index + 1 }) : attachment.name}
                </span>
                <span className="shrink-0 text-[10.5px] tabular-nums text-[var(--a-fg-subtle)]">
                  {formatBytes(attachment.bytes)}
                </span>
                <button
                  type="button"
                  aria-label={t('removeAttachment')}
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
        <div className="flex items-center gap-1.5 px-3.5 pt-2 text-xs text-[var(--a-fg-muted)]">
          <VeynodeSpinner className="size-3.5" aria-hidden="true" />
          <span>{t('uploading')}</span>
        </div>
      )}

      <textarea
        ref={textareaRef}
        value={value}
        onChange={(event) => onValueChange(event.target.value.slice(0, maxLength))}
        placeholder={resolvedPlaceholder}
        maxLength={maxLength}
        disabled={disabled}
        rows={2}
        className="block w-full resize-none border-0 bg-transparent px-3.5 pb-1.5 pt-3 text-[14px] leading-relaxed text-[var(--a-fg)] placeholder:text-[var(--a-fg-subtle)] focus:outline-none disabled:cursor-not-allowed disabled:opacity-50"
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
            if (event.ctrlKey || event.metaKey || event.shiftKey) return;
            event.preventDefault();
            send();
          }
        }}
        onPaste={(event) => {
          if (event.clipboardData.files.length) void uploadFiles(event.clipboardData.files);
        }}
      />

      <div className="flex flex-wrap items-center gap-1 border-t border-[var(--a-border)] px-2.5 py-2">
        <input
          ref={inputRef}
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
          aria-label={t('addAttachment')}
          title={t('addAttachment')}
          disabled={disabled || uploading || !attachmentConfig.enabled}
          onClick={() => inputRef.current?.click()}
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--a-fg-muted)] transition-colors hover:bg-[var(--a-surface-hover)] hover:text-[var(--a-fg)] disabled:pointer-events-none disabled:opacity-40"
        >
          <Paperclip className="h-4 w-4" />
        </button>

        <EmojiPicker
          disabled={disabled}
          onPick={(emoji) => onValueChange(value.length + emoji.length > maxLength ? value : value + emoji)}
        />

        {quickReplies?.length && onPickQuickReply ? (
          <QuickReplyMenu
            items={quickReplies}
            scope={attachmentScope}
            disabled={disabled}
            onPick={onPickQuickReply}
            onDelete={onDeleteQuickReply}
          />
        ) : null}

        {extraActions}

        <div className="ml-auto flex items-center gap-2.5">
          <span className="hidden text-[11.5px] text-[var(--a-fg-subtle)] sm:inline">
            {t('keyHint')}
          </span>
          <span className="text-[11.5px] tabular-nums text-[var(--a-fg-subtle)]">
            {value.length}/{maxLength}
          </span>
          <button
            type="button"
            aria-label={t('sendMessage')}
            title={t('sendMessage')}
            disabled={!canSend}
            onClick={send}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--a-primary)] text-[var(--a-primary-fg)] shadow-sm transition-colors hover:bg-[var(--a-primary-hover)] disabled:cursor-not-allowed disabled:opacity-40"
          >
            {sending ? <VeynodeSpinner className="size-3.5" /> : <Send className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {footerNote && (
        <div className="border-t border-[var(--a-border)] px-3.5 py-2 text-xs text-[var(--a-fg-muted)]">
          {footerNote}
        </div>
      )}
    </div>
  );
}
