import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Smile } from 'lucide-react';

const CATEGORIES: { key: string; label: string; emojis: string[] }[] = [
  {
    key: 'smileys',
    label: '笑脸',
    emojis: [
      '😀', '😃', '😄', '😁', '😆', '😅', '🤣', '😂', '🙂', '🙃',
      '😉', '😊', '😇', '🥰', '😍', '🤩', '😘', '😗', '😚', '😙',
      '🥲', '😋', '😛', '😜', '🤪', '😝', '🤗', '🤭', '🫢', '🤫',
      '🤔', '🫡', '🤐', '🤨', '😐', '😑', '😶', '🫥', '😏', '😒',
      '🙄', '😬', '😮', '😯', '😴', '🤤', '😪', '😵', '🤯', '🥱',
      '😎', '🥳', '🤠', '🥺', '😢', '😭', '😤', '😠', '😡', '🤬',
      '😱', '😨', '😰', '😥', '😓', '🫣', '🫨', '🤝',
    ],
  },
  {
    key: 'gestures',
    label: '手势',
    emojis: [
      '👍', '👎', '👌', '🤌', '🤏', '✌️', '🤞', '🫰', '🤟', '🤘',
      '🤙', '👈', '👉', '👆', '👇', '☝️', '✋', '🤚', '🖐️', '🖖',
      '👋', '🤝', '🙏', '✍️', '💪', '👏', '🙌', '🫶', '👐', '👊',
    ],
  },
  {
    key: 'hearts',
    label: '爱心',
    emojis: [
      '❤️', '🧡', '💛', '💚', '💙', '💜', '🖤', '🤍', '🤎', '💔',
      '❣️', '💕', '💞', '💓', '💗', '💖', '💘', '💝', '💯', '💬',
    ],
  },
  {
    key: 'symbols',
    label: '常用',
    emojis: [
      '✅', '❌', '❓', '❗', '⭕', '🚫', '⚠️', '♻️', '🔥', '✨',
      '⚡', '⭐', '🌟', '🎉', '🎊', '🎁', '💡', '📌', '📋', '🔒',
      '🔑', '🛠️', '📱', '💻', '☕', '🍵', '🌸', '🌞', '🌈', '🚀',
    ],
  },
].map((cat) => ({ ...cat, emojis: Array.from(new Set(cat.emojis)) }));

const RECENT_KEY = 'cs-emoji-recent';
const RECENT_LIMIT = 24;

const loadRecent = (): string[] => {
  try {
    const raw = window.localStorage.getItem(RECENT_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === 'string').slice(0, RECENT_LIMIT)
      : [];
  } catch {
    return [];
  }
};

export interface VeynodeEmojiPopoverProps {
  disabled?: boolean;
  onPick: (emoji: string) => void;
}

export const VeynodeEmojiPopover: React.FC<VeynodeEmojiPopoverProps> = ({ disabled, onPick }) => {
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState('smileys');
  const [recent, setRecent] = useState<string[]>(() => loadRecent());
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const active = useMemo(() => CATEGORIES.find((item) => item.key === category) ?? CATEGORIES[0], [category]);

  const pick = (emoji: string) => {
    const next = [emoji, ...recent.filter((item) => item !== emoji)].slice(0, RECENT_LIMIT);
    setRecent(next);
    try {
      window.localStorage.setItem(RECENT_KEY, JSON.stringify(next));
    } catch {
      /* ignore */
    }
    onPick(emoji);
  };

  return (
    <div className="relative" ref={rootRef}>
      <button
        type="button"
        aria-label="选择表情"
        title="选择表情"
        disabled={disabled}
        onClick={() => setOpen((prev) => !prev)}
        className={`inline-flex h-8 w-8 items-center justify-center rounded-lg transition-colors disabled:pointer-events-none disabled:opacity-40 ${
          open
            ? 'bg-[var(--a-surface-hover)] text-[var(--a-fg)]'
            : 'text-[var(--a-fg-muted)] hover:bg-[var(--a-surface-hover)] hover:text-[var(--a-fg)]'
        }`}
      >
        <Smile className="h-4 w-4" />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="表情选择"
          className="absolute bottom-full left-0 z-40 mb-2 w-72 rounded-2xl border border-[var(--a-border-strong)] bg-[var(--a-surface-elevated)] p-2.5 shadow-xl"
        >
          <div className="mb-2 flex flex-wrap gap-1">
            {recent.length > 0 && (
              <button
                type="button"
                onClick={() => setCategory('recent')}
                className={`rounded-full px-2 py-0.5 text-[11px] font-medium transition-colors ${
                  category === 'recent'
                    ? 'bg-[var(--a-primary)] text-[var(--a-primary-fg)]'
                    : 'bg-[var(--a-surface-subtle)] text-[var(--a-fg-muted)] hover:bg-[var(--a-surface-hover)]'
                }`}
              >
                最近
              </button>
            )}
            {CATEGORIES.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => setCategory(item.key)}
                className={`rounded-full px-2 py-0.5 text-[11px] font-medium transition-colors ${
                  category === item.key
                    ? 'bg-[var(--a-primary)] text-[var(--a-primary-fg)]'
                    : 'bg-[var(--a-surface-subtle)] text-[var(--a-fg-muted)] hover:bg-[var(--a-surface-hover)]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
          <div className="grid max-h-48 grid-cols-8 gap-0.5 overflow-y-auto">
            {(category === 'recent' ? recent : active.emojis).map((emoji, index) => (
              <button
                key={`${emoji}-${index}`}
                type="button"
                onClick={() => pick(emoji)}
                aria-label={`插入表情 ${emoji}`}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-lg transition-colors hover:bg-[var(--a-surface-hover)]"
              >
                {emoji}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
