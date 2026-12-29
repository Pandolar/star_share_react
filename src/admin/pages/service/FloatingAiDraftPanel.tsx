import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Bot, ChevronDown, ChevronUp, GripHorizontal, LocateFixed, Sparkles } from 'lucide-react';

const POS_STORAGE_KEY = 'cs_ai_floating_pos_v1';
const WIDTH_STORAGE_KEY = 'cs_ai_floating_width_v1';
const VIEWPORT_MARGIN = 12;
const MIN_WIDTH = 360;
const MAX_WIDTH = 920;

export type FloatingAiTone = 'primary' | 'warning' | 'danger' | 'neutral';

export interface FloatingAiDraftPanelProps {
  visible: boolean;
  anchorRef: React.RefObject<HTMLElement | null>;
  /** Changes when a new assist task or new draft arrives to auto-expand the panel. */
  autoExpandKey?: string | number;
  tone?: FloatingAiTone;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}

type Pos = { x: number; y: number };

const readStoredPos = (): Pos | null => {
  try {
    const raw = localStorage.getItem(POS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<Pos>;
    if (typeof parsed.x === 'number' && typeof parsed.y === 'number' && Number.isFinite(parsed.x) && Number.isFinite(parsed.y)) {
      return { x: parsed.x, y: parsed.y };
    }
  } catch {
    /* ignore storage errors */
  }
  return null;
};

const readStoredWidth = (): number | null => {
  try {
    const raw = localStorage.getItem(WIDTH_STORAGE_KEY);
    if (!raw) return null;
    const parsed = Number(raw);
    if (Number.isFinite(parsed) && parsed >= MIN_WIDTH && parsed <= MAX_WIDTH) return parsed;
  } catch {
    /* ignore storage errors */
  }
  return null;
};

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), Math.max(min, max));

export const FloatingAiDraftPanel: React.FC<FloatingAiDraftPanelProps> = ({
  visible,
  anchorRef,
  autoExpandKey,
  tone = 'primary',
  title,
  subtitle,
  children,
}) => {
  const panelRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<Pos | null>(() => readStoredPos());
  const [customWidth, setCustomWidth] = useState<number | null>(() => readStoredWidth());
  const [collapsed, setCollapsed] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [resizing, setResizing] = useState(false);
  const [anchorRect, setAnchorRect] = useState<{ left: number; right: number; top: number; width: number } | null>(null);
  const lastAutoExpandRef = useRef<string | number | undefined>(autoExpandKey);

  // Auto-expand when a brand new draft or generation task arrives
  useEffect(() => {
    if (autoExpandKey !== undefined && autoExpandKey !== lastAutoExpandRef.current) {
      lastAutoExpandRef.current = autoExpandKey;
      if (visible) setCollapsed(false);
    }
  }, [autoExpandKey, visible]);

  // Measure the composer anchor so default docked position tracks layout changes & textarea growth
  const measureAnchor = useCallback(() => {
    const el = anchorRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    setAnchorRect((prev) => {
      if (
        prev &&
        Math.abs(prev.left - rect.left) < 1 &&
        Math.abs(prev.right - rect.right) < 1 &&
        Math.abs(prev.top - rect.top) < 1 &&
        Math.abs(prev.width - rect.width) < 1
      ) {
        return prev;
      }
      return { left: rect.left, right: rect.right, top: rect.top, width: rect.width };
    });
  }, [anchorRef]);

  useLayoutEffect(() => {
    if (!visible) return;
    measureAnchor();
    const el = anchorRef.current;
    const observer = typeof ResizeObserver !== 'undefined' && el ? new ResizeObserver(() => measureAnchor()) : null;
    if (observer && el) observer.observe(el);
    window.addEventListener('resize', measureAnchor);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measureAnchor);
    };
  }, [visible, anchorRef, measureAnchor]);

  // Keep user-dragged position clamped inside viewport whenever size or collapse state changes
  const clampPositionToViewport = useCallback(() => {
    setPosition((prev) => {
      if (!prev || !panelRef.current) return prev;
      const rect = panelRef.current.getBoundingClientRect();
      const maxX = window.innerWidth - rect.width - VIEWPORT_MARGIN;
      const maxY = window.innerHeight - rect.height - VIEWPORT_MARGIN;
      const nextX = clamp(prev.x, VIEWPORT_MARGIN, maxX);
      const nextY = clamp(prev.y, VIEWPORT_MARGIN, maxY);
      if (Math.abs(nextX - prev.x) < 1 && Math.abs(nextY - prev.y) < 1) return prev;
      return { x: nextX, y: nextY };
    });
  }, []);

  useLayoutEffect(() => {
    if (!visible || !position) return;
    clampPositionToViewport();
    const el = panelRef.current;
    const observer = typeof ResizeObserver !== 'undefined' && el ? new ResizeObserver(() => clampPositionToViewport()) : null;
    if (observer && el) observer.observe(el);
    window.addEventListener('resize', clampPositionToViewport);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', clampPositionToViewport);
    };
  }, [visible, position, collapsed, customWidth, clampPositionToViewport]);

  const resetPosition = useCallback(() => {
    setPosition(null);
    setCustomWidth(null);
    try {
      localStorage.removeItem(POS_STORAGE_KEY);
      localStorage.removeItem(WIDTH_STORAGE_KEY);
    } catch {
      /* ignore */
    }
    measureAnchor();
  }, [measureAnchor]);

  const startDrag = useCallback(
    (event: React.PointerEvent<HTMLElement>, options?: { toggleOnClick?: boolean }) => {
      if (event.button !== 0) return;
      const target = event.target as HTMLElement | null;
      if (!options?.toggleOnClick && target?.closest('button, a, input, textarea, select, [role="button"], summary')) {
        return;
      }
      if (options?.toggleOnClick && target?.closest('[data-no-drag="true"]')) {
        return;
      }
      const panelEl = panelRef.current;
      if (!panelEl) return;

      const startRect = panelEl.getBoundingClientRect();
      const startClientX = event.clientX;
      const startClientY = event.clientY;
      const originX = startRect.left;
      const originY = startRect.top;
      const panelWidth = startRect.width;
      const panelHeight = startRect.height;
      let moved = false;
      let latestPos: Pos | null = null;

      event.preventDefault();

      const onMove = (moveEvent: PointerEvent) => {
        const dx = moveEvent.clientX - startClientX;
        const dy = moveEvent.clientY - startClientY;
        if (!moved && Math.hypot(dx, dy) < 4) return;
        if (!moved) {
          moved = true;
          setDragging(true);
        }
        const nextX = clamp(originX + dx, VIEWPORT_MARGIN, window.innerWidth - panelWidth - VIEWPORT_MARGIN);
        const nextY = clamp(originY + dy, VIEWPORT_MARGIN, window.innerHeight - panelHeight - VIEWPORT_MARGIN);
        latestPos = { x: Math.round(nextX), y: Math.round(nextY) };
        setPosition(latestPos);
      };

      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        setDragging(false);
        if (moved && latestPos) {
          try {
            localStorage.setItem(POS_STORAGE_KEY, JSON.stringify(latestPos));
          } catch {
            /* ignore */
          }
        } else if (options?.toggleOnClick) {
          setCollapsed((prev) => !prev);
        }
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    },
    [],
  );

  const startResize = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || !panelRef.current) return;
    event.preventDefault();
    event.stopPropagation();

    const rect = panelRef.current.getBoundingClientRect();
    const startX = event.clientX;
    const startWidth = rect.width;
    const fixedLeft = rect.left;
    let latestWidth = startWidth;
    setResizing(true);

    const onMove = (moveEvent: PointerEvent) => {
      const dx = moveEvent.clientX - startX;
      const maxAllowed = Math.min(MAX_WIDTH, window.innerWidth - fixedLeft - VIEWPORT_MARGIN);
      latestWidth = Math.round(clamp(startWidth + dx, MIN_WIDTH, Math.max(MIN_WIDTH, maxAllowed)));
      setCustomWidth(latestWidth);
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      setResizing(false);
      try {
        localStorage.setItem(WIDTH_STORAGE_KEY, String(latestWidth));
      } catch {
        /* ignore */
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  }, []);

  if (!visible) return null;

  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  const defaultWidth = anchorRect
    ? clamp(anchorRect.width - 32, MIN_WIDTH, Math.min(MAX_WIDTH, vw - VIEWPORT_MARGIN * 2))
    : clamp(640, MIN_WIDTH, vw - VIEWPORT_MARGIN * 2);
  const resolvedWidth = customWidth
    ? clamp(customWidth, MIN_WIDTH, Math.min(MAX_WIDTH, vw - VIEWPORT_MARGIN * 2))
    : defaultWidth;

  const style: React.CSSProperties = position
    ? {
        position: 'fixed',
        left: position.x,
        top: position.y,
        width: collapsed ? undefined : resolvedWidth,
      }
    : collapsed
      ? {
          position: 'fixed',
          right: anchorRect ? clamp(vw - anchorRect.right + 16, VIEWPORT_MARGIN, vw - VIEWPORT_MARGIN) : 24,
          bottom: anchorRect ? clamp(vh - anchorRect.top + 8, VIEWPORT_MARGIN, vh - 80) : 132,
        }
      : {
          position: 'fixed',
          left: anchorRect
            ? clamp(anchorRect.left + 16, VIEWPORT_MARGIN, vw - resolvedWidth - VIEWPORT_MARGIN)
            : clamp((vw - resolvedWidth) / 2, VIEWPORT_MARGIN, vw - resolvedWidth - VIEWPORT_MARGIN),
          bottom: anchorRect ? clamp(vh - anchorRect.top + 8, VIEWPORT_MARGIN, vh - 120) : 132,
          width: resolvedWidth,
        };

  if (collapsed) {
    return (
      <div
        ref={panelRef}
        style={style}
        onPointerDown={(e) => startDrag(e, { toggleOnClick: true })}
        className={`cs-ai-floating-pill is-${tone} ${dragging ? 'is-dragging' : ''}`}
        role="region"
        aria-label="AI 草稿悬浮胶囊"
        title="点击展开，按住可自由拖动"
      >
        <GripHorizontal className="h-3.5 w-3.5 shrink-0 opacity-60" />
        <Sparkles className="h-3.5 w-3.5 shrink-0 cs-ai-floating-pill-icon" />
        <span className="max-w-[220px] truncate font-medium">{title}</span>
        {subtitle && <span className="shrink-0 text-[11px] opacity-75">{subtitle}</span>}
        {position && (
          <button
            type="button"
            data-no-drag="true"
            onClick={(e) => {
              e.stopPropagation();
              resetPosition();
            }}
            className="inline-flex h-5 w-5 items-center justify-center rounded-full opacity-70 transition-colors hover:bg-black/10 hover:opacity-100 dark:hover:bg-white/10"
            title="回到输入框上方"
            aria-label="回到输入框上方"
          >
            <LocateFixed className="h-3 w-3" />
          </button>
        )}
        <span className="inline-flex h-5 items-center gap-0.5 rounded-full bg-black/5 px-1.5 text-[11px] font-medium dark:bg-white/10">
          展开
          <ChevronUp className="h-3 w-3" />
        </span>
      </div>
    );
  }

  return (
    <div
      ref={panelRef}
      style={style}
      className={`cs-ai-floating-panel is-${tone} ${dragging ? 'is-dragging' : ''} ${resizing ? 'is-resizing' : ''}`}
      role="region"
      aria-label="AI 辅助浮窗"
    >
      <div
        className="cs-ai-floating-handle"
        onPointerDown={(e) => startDrag(e)}
        onDoubleClick={resetPosition}
        title="按住拖动到任意位置，双击复位"
      >
        <div className="flex min-w-0 items-center gap-1.5">
          <GripHorizontal className="h-3.5 w-3.5 shrink-0 text-[var(--a-fg-subtle)]" />
          <Bot className="h-3.5 w-3.5 shrink-0 cs-ai-floating-icon" />
          <span className="truncate text-xs font-semibold text-[var(--a-fg)]">{title}</span>
          {subtitle && <span className="shrink-0 text-[11px] text-[var(--a-fg-muted)]">{subtitle}</span>}
          <span className="hidden text-[11px] text-[var(--a-fg-subtle)] sm:inline">· 按住拖动</span>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {(position || customWidth) && (
            <button
              type="button"
              onClick={resetPosition}
              className="inline-flex h-6 items-center gap-1 rounded-md px-1.5 text-[11px] text-[var(--a-fg-muted)] transition-colors hover:bg-[var(--a-surface-hover)] hover:text-[var(--a-fg)]"
              title="回到输入框上方并恢复默认宽度"
              aria-label="复位浮窗"
            >
              <LocateFixed className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">复位</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setCollapsed(true)}
            className="inline-flex h-6 items-center gap-0.5 rounded-md px-1.5 text-[11px] text-[var(--a-fg-muted)] transition-colors hover:bg-[var(--a-surface-hover)] hover:text-[var(--a-fg)]"
            title="收起为悬浮胶囊"
            aria-label="收起 AI 浮窗"
          >
            <ChevronDown className="h-3.5 w-3.5" />
            <span>收起</span>
          </button>
        </div>
      </div>

      <div className="cs-ai-floating-body">{children}</div>

      <div
        className="cs-ai-floating-resize-handle"
        onPointerDown={startResize}
        title="拖动调整宽度"
        aria-hidden="true"
      />
    </div>
  );
};
