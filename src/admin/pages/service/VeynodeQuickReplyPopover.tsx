import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CornerDownLeft, FileEdit, Image as ImageIcon, ImageOff, Search, Trash2, X, Zap } from 'lucide-react';
import type { ChatAttachment } from '../../../components/chat/types';
import { openAdminImageViewer } from '../../lib/imageViewer';
import {
  getCachedAdminAttachmentUrl,
  loadAdminAttachmentUrlViaWorker,
} from './workers/csWorkerClient';

export interface VeynodeQuickReplyItem {
  id: string;
  title: string;
  content: string;
  group?: string;
  attachments?: ChatAttachment[];
}

export interface VeynodeQuickReplyPaletteProps {
  items: VeynodeQuickReplyItem[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** When triggered by typing `/` in the composer, this holds the text after `/`. */
  slashQuery?: string | null;
  disabled?: boolean;
  onSend: (id: string, content: string) => void;
  onInsert?: (content: string) => void;
  onDelete?: (id: string) => void;
}

const isImageAttachment = (attachment: ChatAttachment) => !attachment.kind || attachment.kind === 'image';

const Keycap: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <kbd className="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded border border-[var(--a-border-strong)] bg-[var(--a-surface)] px-1 font-sans text-[10px] font-medium text-[var(--a-fg-muted)] shadow-[0_1px_0_var(--a-border)]">
    {children}
  </kbd>
);

export const VeynodeQuickReplyPalette: React.FC<VeynodeQuickReplyPaletteProps> = ({
  items,
  open,
  onOpenChange,
  slashQuery = null,
  disabled = false,
  onSend,
  onInsert,
  onDelete,
}) => {
  const panelRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const mountedRef = useRef(true);
  const [localQuery, setLocalQuery] = useState('');
  const [groupFilter, setGroupFilter] = useState<string>('all');
  const [activeIndex, setActiveIndex] = useState(0);
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const [failedThumbs, setFailedThumbs] = useState<Record<string, boolean>>({});
  const thumbsRef = useRef<Record<string, string>>({});
  const loadingThumbsRef = useRef<Set<string>>(new Set());
  thumbsRef.current = thumbs;

  const isSlashMode = slashQuery !== null;
  const query = isSlashMode ? slashQuery : localQuery;

  const groups = useMemo(() => {
    const names = new Set<string>();
    items.forEach((item) => {
      if (item.group) names.add(item.group);
    });
    return Array.from(names);
  }, [items]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return items.filter((item) => {
      if (!isSlashMode && groupFilter !== 'all') {
        if (groupFilter === '__ungrouped__' && item.group) return false;
        if (groupFilter !== '__ungrouped__' && item.group !== groupFilter) return false;
      }
      if (!needle) return true;
      return (
        item.title.toLowerCase().includes(needle) ||
        item.content.toLowerCase().includes(needle) ||
        (item.group || '').toLowerCase().includes(needle)
      );
    });
  }, [groupFilter, isSlashMode, items, query]);

  const safeIndex = filtered.length > 0 ? Math.min(activeIndex, filtered.length - 1) : 0;
  const activeItem = filtered[safeIndex] || null;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, groupFilter, open]);

  useEffect(() => {
    if (!open) {
      setLocalQuery('');
      setGroupFilter('all');
      return;
    }
    if (!isSlashMode) {
      window.requestAnimationFrame(() => searchRef.current?.focus());
    }
  }, [open, isSlashMode]);

  // Keep keyboard-selected row scrolled into view
  useEffect(() => {
    if (!open || !listRef.current) return;
    const rowEl = listRef.current.querySelector<HTMLElement>(`[data-qr-index="${safeIndex}"]`);
    rowEl?.scrollIntoView({ block: 'nearest' });
  }, [open, safeIndex]);

  // Close on outside click
  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (panelRef.current?.contains(target) || target?.closest('[data-quick-reply-trigger="true"]')) return;
      onOpenChange(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [open, onOpenChange]);

  // Keyboard navigation while open (both slash mode & button mode)
  useEffect(() => {
    if (!open || disabled) return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onOpenChange(false);
        return;
      }
      if (!filtered.length) return;
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        setActiveIndex((prev) => (prev + 1) % filtered.length);
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        setActiveIndex((prev) => (prev - 1 + filtered.length) % filtered.length);
      } else if (event.key === 'Tab' && activeItem && onInsert) {
        event.preventDefault();
        onInsert(activeItem.content);
        onOpenChange(false);
      } else if (event.key === 'Enter' && !event.shiftKey && !event.ctrlKey && !event.metaKey && activeItem) {
        event.preventDefault();
        event.stopPropagation();
        onSend(activeItem.id, activeItem.content);
        onOpenChange(false);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [activeItem, disabled, filtered.length, onInsert, onOpenChange, onSend, open]);

  // Lazy-load & reuse shared Worker LRU image thumbnails for the active quick reply (tolerates missing `kind` field)
  useEffect(() => {
    if (!open || !activeItem?.attachments?.length) return;
    activeItem.attachments.forEach((attachment) => {
      if (!isImageAttachment(attachment)) return;
      if (thumbsRef.current[attachment.id] || loadingThumbsRef.current.has(attachment.id)) return;
      const cached = getCachedAdminAttachmentUrl(attachment.id);
      if (cached) {
        setThumbs((prev) => (prev[attachment.id] ? prev : { ...prev, [attachment.id]: cached }));
        return;
      }
      loadingThumbsRef.current.add(attachment.id);
      loadAdminAttachmentUrlViaWorker(attachment.id)
        .then((objectUrl) => {
          if (!mountedRef.current) return;
          setThumbs((prev) => (prev[attachment.id] ? prev : { ...prev, [attachment.id]: objectUrl }));
        })
        .catch(() => {
          if (mountedRef.current) {
            setFailedThumbs((prev) => ({ ...prev, [attachment.id]: true }));
          }
        })
        .finally(() => {
          loadingThumbsRef.current.delete(attachment.id);
        });
    });
  }, [activeItem, open]);

  if (!open) return null;

  const activeImages = (activeItem?.attachments || []).filter(isImageAttachment);

  const previewImage = (clickedId: string) => {
    const gallery = activeImages
      .filter((att) => Boolean(thumbs[att.id]))
      .map((att, idx) => ({ id: att.id, url: thumbs[att.id], alt: att.name || `快捷回复图片 ${idx + 1}` }));
    const idx = gallery.findIndex((item) => item.id === clickedId);
    if (idx < 0) return;
    openAdminImageViewer(gallery[idx].url, gallery[idx].alt, gallery, idx);
  };

  return (
    <div
      ref={panelRef}
      role="listbox"
      aria-label="快捷回复面板"
      className="cs-quick-palette absolute bottom-full left-0 z-40 mb-2 flex w-[min(640px,calc(100vw-32px))] max-w-full flex-col overflow-hidden rounded-2xl border border-[var(--a-border-strong)] bg-[var(--a-surface-elevated)] shadow-[var(--a-shadow-float)]"
    >
      {/* Clean Top Search Bar */}
      <div className="flex h-10 shrink-0 items-center gap-2 border-b border-[var(--a-border)] bg-[var(--a-surface)] px-3">
        {isSlashMode ? (
          <>
            <Zap className="h-3.5 w-3.5 shrink-0 text-[var(--a-primary-text)]" />
            <span className="text-xs font-medium text-[var(--a-fg)]">
              快捷指令
              <code className="ml-1.5 rounded-md bg-[var(--a-primary-soft)] px-1.5 py-0.5 font-mono text-[11.5px] text-[var(--a-primary-text)]">
                /{slashQuery}
              </code>
            </span>
          </>
        ) : (
          <>
            <Search className="h-3.5 w-3.5 shrink-0 text-[var(--a-fg-subtle)]" />
            <input
              ref={searchRef}
              type="text"
              autoComplete="off"
              spellCheck={false}
              value={localQuery}
              onChange={(e) => setLocalQuery(e.target.value)}
              placeholder="搜索快捷回复标题、正文或分组…"
              className="min-w-0 flex-1 bg-transparent text-[13px] text-[var(--a-fg)] outline-none placeholder:text-[var(--a-fg-subtle)]"
            />
            {localQuery && (
              <button
                type="button"
                aria-label="清空搜索"
                onClick={() => setLocalQuery('')}
                className="inline-flex h-5 w-5 items-center justify-center rounded-md text-[var(--a-fg-subtle)] hover:bg-[var(--a-surface-hover)] hover:text-[var(--a-fg)]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </>
        )}
        <span className="ml-auto shrink-0 rounded-full bg-[var(--a-surface-subtle)] px-2 py-0.5 text-[11px] tabular-nums text-[var(--a-fg-subtle)]">
          {filtered.length} / {items.length}
        </span>
      </div>

      {/* Optional Group Filter Strip */}
      {!isSlashMode && groups.length > 0 && (
        <div className="flex shrink-0 flex-wrap items-center gap-1 border-b border-[var(--a-border)] bg-[var(--a-surface-subtle)] px-3 py-1.5">
          {[
            ['all', '全部'],
            ...(items.some((i) => !i.group) ? [['__ungrouped__', '未分组']] : []),
            ...groups.map((g) => [g, g]),
          ].map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setGroupFilter(key)}
              className={`rounded-full px-2.5 py-0.5 text-[11.5px] font-medium transition-colors ${
                groupFilter === key
                  ? 'bg-[var(--a-primary)] text-[var(--a-primary-fg)]'
                  : 'text-[var(--a-fg-muted)] hover:bg-[var(--a-surface-hover)] hover:text-[var(--a-fg)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {/* Split Body: Scrollable List + Fixed-Footer Preview */}
      <div className="grid h-[310px] min-h-0 grid-cols-1 divide-y divide-[var(--a-border)] sm:grid-cols-[minmax(0,1fr)_264px] sm:divide-x sm:divide-y-0">
        {/* Left List */}
        <div ref={listRef} className="min-h-0 space-y-0.5 overflow-y-auto p-2">
          {filtered.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center gap-1 text-center">
              <p className="text-xs font-medium text-[var(--a-fg-muted)]">没有匹配的快捷回复</p>
              <p className="text-[11px] text-[var(--a-fg-subtle)]">尝试换个关键词或清空筛选</p>
            </div>
          ) : (
            filtered.map((item, idx) => {
              const selected = idx === safeIndex;
              return (
                <div
                  key={item.id}
                  data-qr-index={idx}
                  role="option"
                  aria-selected={selected}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => {
                    onSend(item.id, item.content);
                    onOpenChange(false);
                  }}
                  className={`group relative flex cursor-pointer items-center gap-2 rounded-xl px-2.5 py-2 text-left transition-colors ${
                    selected
                      ? 'bg-[var(--a-primary-soft)] text-[var(--a-fg)]'
                      : 'text-[var(--a-fg)] hover:bg-[var(--a-surface-hover)]'
                  }`}
                >
                  {selected && (
                    <span
                      aria-hidden="true"
                      className="absolute bottom-2 left-0 top-2 w-[3px] rounded-r-full bg-[var(--a-primary)]"
                    />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className={`truncate text-[13px] ${selected ? 'font-semibold' : 'font-medium'}`}>
                        {item.title}
                      </span>
                      {item.group && (
                        <span className="shrink-0 rounded-md bg-[var(--a-surface)] px-1.5 py-0.5 text-[10px] text-[var(--a-fg-subtle)] ring-1 ring-inset ring-[var(--a-border)]">
                          {item.group}
                        </span>
                      )}
                      {item.attachments?.length ? (
                        <span className="inline-flex shrink-0 items-center gap-0.5 rounded-md bg-[var(--a-surface)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--a-fg-muted)] ring-1 ring-inset ring-[var(--a-border)]">
                          <ImageIcon className="h-2.5 w-2.5" />
                          {item.attachments.length}
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-0.5 truncate text-[11.5px] text-[var(--a-fg-muted)]">{item.content}</p>
                  </div>

                  <div
                    className={`flex shrink-0 items-center gap-0.5 transition-opacity ${
                      selected ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                    }`}
                  >
                    {onInsert && (
                      <button
                        type="button"
                        title="填入输入框编辑 (Tab)"
                        aria-label={`填入输入框 ${item.title}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onInsert(item.content);
                          onOpenChange(false);
                        }}
                        className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--a-fg-muted)] hover:bg-[var(--a-surface-elevated)] hover:text-[var(--a-fg)]"
                      >
                        <FileEdit className="h-3.5 w-3.5" />
                      </button>
                    )}
                    {onDelete && (
                      <button
                        type="button"
                        title="删除快捷短语"
                        aria-label={`删除快捷短语 ${item.title}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onDelete(item.id);
                        }}
                        className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--a-fg-muted)] hover:bg-[var(--a-danger-soft)] hover:text-[var(--a-danger)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Right Preview Pane: Sticky Header + Scrollable Content + Pinned Action Footer */}
        <div className="hidden min-h-0 flex-col bg-[var(--a-surface-subtle)] sm:flex">
          {activeItem ? (
            <>
              <div className="min-h-0 flex-1 overflow-y-auto p-3">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-[13px] font-semibold leading-snug text-[var(--a-fg)]">{activeItem.title}</p>
                  {activeItem.group && (
                    <span className="shrink-0 rounded-full bg-[var(--a-surface)] px-2 py-0.5 text-[10px] text-[var(--a-fg-subtle)] ring-1 ring-inset ring-[var(--a-border)]">
                      {activeItem.group}
                    </span>
                  )}
                </div>

                <p className="mt-2 whitespace-pre-wrap break-words text-[12.5px] leading-[1.65] text-[var(--a-fg-muted)]">
                  {activeItem.content}
                </p>

                {activeImages.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {activeImages.map((att, idx) =>
                      thumbs[att.id] ? (
                        <button
                          key={att.id}
                          type="button"
                          onClick={() => previewImage(att.id)}
                          title="点击放大查看图片"
                          className="group relative h-16 w-16 overflow-hidden rounded-xl border border-[var(--a-border)] bg-[var(--a-surface)]"
                        >
                          <img
                            src={thumbs[att.id]}
                            alt={att.name || `图片 ${idx + 1}`}
                            className="h-full w-full object-cover transition-transform duration-150 group-hover:scale-105"
                          />
                        </button>
                      ) : failedThumbs[att.id] ? (
                        <span
                          key={att.id}
                          title="图片预览加载失败"
                          className="inline-flex h-16 w-16 flex-col items-center justify-center gap-0.5 rounded-xl border border-dashed border-[var(--a-border-strong)] bg-[var(--a-surface)] text-[10px] text-[var(--a-fg-subtle)]"
                        >
                          <ImageOff className="h-4 w-4" />
                          <span>加载失败</span>
                        </span>
                      ) : (
                        <span key={att.id} className="a-skeleton h-16 w-16 rounded-xl" />
                      ),
                    )}
                  </div>
                )}
              </div>

              {/* Pinned Bottom Action Bar — always visible */}
              <div className="flex shrink-0 items-center gap-1.5 border-t border-[var(--a-border)] bg-[var(--a-surface)] px-3 py-2">
                <button
                  type="button"
                  onClick={() => {
                    onSend(activeItem.id, activeItem.content);
                    onOpenChange(false);
                  }}
                  className="inline-flex h-7 flex-1 items-center justify-center gap-1.5 rounded-lg bg-[var(--a-primary)] px-2.5 text-xs font-medium text-[var(--a-primary-fg)] transition-colors hover:bg-[var(--a-primary-hover)]"
                >
                  <CornerDownLeft className="h-3.5 w-3.5" />
                  <span>直接发送</span>
                </button>
                {onInsert && (
                  <button
                    type="button"
                    onClick={() => {
                      onInsert(activeItem.content);
                      onOpenChange(false);
                    }}
                    className="inline-flex h-7 items-center justify-center gap-1 rounded-lg border border-[var(--a-border)] bg-[var(--a-surface-subtle)] px-2.5 text-xs font-medium text-[var(--a-fg)] transition-colors hover:border-[var(--a-border-strong)] hover:bg-[var(--a-surface-hover)]"
                  >
                    <FileEdit className="h-3 w-3 text-[var(--a-fg-muted)]" />
                    <span>填入</span>
                  </button>
                )}
              </div>
            </>
          ) : (
            <p className="m-auto px-4 text-center text-xs text-[var(--a-fg-subtle)]">悬停或选择快捷回复预览全文</p>
          )}
        </div>
      </div>

      {/* Calm Veynode Keycap Footer Bar */}
      <div className="hidden shrink-0 items-center justify-between gap-2 border-t border-[var(--a-border)] bg-[var(--a-surface)] px-3 py-1.5 text-[11px] text-[var(--a-fg-subtle)] sm:flex">
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1">
            <Keycap>↑</Keycap>
            <Keycap>↓</Keycap>
            <span>选择</span>
          </span>
          <span className="inline-flex items-center gap-1">
            <Keycap>↵</Keycap>
            <span>发送</span>
          </span>
          {onInsert && (
            <span className="inline-flex items-center gap-1">
              <Keycap>Tab</Keycap>
              <span>填入编辑</span>
            </span>
          )}
          <span className="inline-flex items-center gap-1">
            <Keycap>Esc</Keycap>
            <span>关闭</span>
          </span>
        </div>
        {!isSlashMode && (
          <span className="inline-flex items-center gap-1">
            <span>输入</span>
            <Keycap>/</Keycap>
            <span>快速唤起</span>
          </span>
        )}
      </div>
    </div>
  );
};
