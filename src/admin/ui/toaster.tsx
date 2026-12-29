import React, { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { VeynodeSpinner } from './spinner';
import './veynode-toast.css';

export type AdminToastTone = 'success' | 'error' | 'warning' | 'info' | 'loading';

export interface AdminToastAction {
  label: string;
  onClick: () => void;
}

export interface AdminToastOptions {
  description?: string;
  duration?: number;
  action?: AdminToastAction;
  id?: string;
}

type FlickDirection = 'down' | 'left' | 'right';

interface ToastRecord {
  id: string;
  tone: AdminToastTone;
  title: string;
  description?: string;
  duration: number;
  action?: AdminToastAction;
  closing?: boolean;
  flicked?: FlickDirection;
}

const MAX_VISIBLE = 4;
const CLOSE_ANIMATION_MS = 170;
const FLICK = { px: 16, speed: 0.3 };
const DRAG_DISMISS_PX = 44;

let seq = 0;
let records: ToastRecord[] = [];
const listeners = new Set<() => void>();
const timers = new Map<string, { timer: number; startedAt: number; remaining: number }>();

function emit() {
  listeners.forEach((listener) => listener());
}

function clearTimer(id: string) {
  const entry = timers.get(id);
  if (entry) {
    window.clearTimeout(entry.timer);
    timers.delete(id);
  }
}

function startTimer(id: string, ms: number) {
  clearTimer(id);
  if (ms <= 0 || !Number.isFinite(ms)) return;
  const startedAt = Date.now();
  const timer = window.setTimeout(() => {
    timers.delete(id);
    closeToast(id);
  }, ms);
  timers.set(id, { timer, startedAt, remaining: ms });
}

function pauseTimer(id: string) {
  const entry = timers.get(id);
  if (!entry) return;
  window.clearTimeout(entry.timer);
  const elapsed = Date.now() - entry.startedAt;
  entry.remaining = Math.max(400, entry.remaining - elapsed);
  timers.set(id, { ...entry, timer: 0 });
}

function resumeTimer(id: string) {
  const entry = timers.get(id);
  if (!entry || entry.timer !== 0) return;
  startTimer(id, entry.remaining);
}

function removeToast(id: string) {
  clearTimer(id);
  records = records.filter((item) => item.id !== id);
  emit();
}

function closeToast(id: string, flicked?: FlickDirection) {
  clearTimer(id);
  const target = records.find((item) => item.id === id);
  if (!target || target.closing) return;
  records = records.map((item) =>
    item.id === id ? { ...item, closing: true, flicked: flicked ?? item.flicked } : item,
  );
  emit();
  window.setTimeout(() => removeToast(id), CLOSE_ANIMATION_MS);
}

function pushToast(
  tone: AdminToastTone,
  title: string,
  descriptionOrOpts?: string | AdminToastOptions,
  defaultDuration = 3200,
): string {
  const opts: AdminToastOptions =
    typeof descriptionOrOpts === 'string'
      ? { description: descriptionOrOpts }
      : (descriptionOrOpts ?? {});
  const duration = opts.duration ?? defaultDuration;
  const id = opts.id || `vt_${++seq}`;

  const next: ToastRecord = {
    id,
    tone,
    title,
    description: opts.description,
    duration,
    action: opts.action,
    closing: false,
  };

  const exists = records.some((item) => item.id === id);
  records = exists
    ? records.map((item) => (item.id === id ? next : item))
    : [next, ...records].slice(0, MAX_VISIBLE + 2);
  emit();

  if (tone !== 'loading' && duration > 0) {
    startTimer(id, duration);
  } else {
    clearTimer(id);
  }
  return id;
}

function dismissToast(id?: string | number) {
  if (id == null) {
    const ids = records.map((item) => item.id);
    ids.forEach((itemId) => clearTimer(itemId));
    records = [];
    emit();
    return;
  }
  closeToast(String(id));
}

function promiseToast<T>(
  promise: Promise<T> | (() => Promise<T>),
  messages: {
    loading: string;
    success: string | ((data: T) => string);
    error: string | ((err: unknown) => string);
  },
): Promise<T> {
  const id = pushToast('loading', messages.loading, { duration: 0 }, 0);
  const run = typeof promise === 'function' ? promise() : promise;
  run.then(
    (data) => {
      const msg = typeof messages.success === 'function' ? messages.success(data) : messages.success;
      pushToast('success', msg, { id }, 3000);
    },
    (err) => {
      const msg = typeof messages.error === 'function' ? messages.error(err) : messages.error;
      pushToast('error', msg, { id }, 4500);
    },
  );
  return run;
}

/**
 * Veynode-style die-cut SVG sticker with crisp white border, soft shadow,
 * and diagonal glossy highlight strip.
 */
const VeynodeToastSticker: React.FC<{ tone: AdminToastTone }> = ({ tone }) => {
  const uid = useId().replace(/:/g, '');

  const palette: Record<
    AdminToastTone,
    { fill: string; fill2: string; icon: React.ReactNode }
  > = {
    success: {
      fill: '#10b981',
      fill2: '#059669',
      icon: (
        <path
          d="M21.5 33.2 L28.4 40 L43 24.5"
          fill="none"
          stroke="#ffffff"
          strokeWidth="5.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ),
    },
    error: {
      fill: '#ef4444',
      fill2: '#dc2626',
      icon: (
        <>
          <path
            d="M32 19.5 V35.2"
            fill="none"
            stroke="#ffffff"
            strokeWidth="5.4"
            strokeLinecap="round"
          />
          <circle cx="32" cy="43.5" r="3.1" fill="#ffffff" />
        </>
      ),
    },
    warning: {
      fill: '#f59e0b',
      fill2: '#d97706',
      icon: (
        <>
          <path
            d="M32 20 V34.8"
            fill="none"
            stroke="#ffffff"
            strokeWidth="5.2"
            strokeLinecap="round"
          />
          <circle cx="32" cy="43.2" r="3" fill="#ffffff" />
        </>
      ),
    },
    info: {
      fill: '#2563eb',
      fill2: '#1d4ed8',
      icon: (
        <>
          <circle cx="32" cy="21" r="3.1" fill="#ffffff" />
          <path
            d="M32 29.5 V44"
            fill="none"
            stroke="#ffffff"
            strokeWidth="5.2"
            strokeLinecap="round"
          />
        </>
      ),
    },
    loading: {
      fill: '#3b82f6',
      fill2: '#2563eb',
      icon: (
        <>
          <circle cx="22.5" cy="32" r="3.2" fill="#ffffff" opacity="0.95" />
          <circle cx="32" cy="32" r="3.2" fill="#ffffff" opacity="0.72" />
          <circle cx="41.5" cy="32" r="3.2" fill="#ffffff" opacity="0.48" />
        </>
      ),
    },
  };

  const { fill, fill2, icon } = palette[tone];

  return (
    <span className="a-vtoast-picture" aria-hidden="true">
      <svg
        viewBox="0 0 64 64"
        width={38}
        height={38}
        overflow="visible"
        focusable="false"
        className="shrink-0"
      >
        <defs>
          <filter id={`${uid}f`} x="-25%" y="-20%" width="150%" height="150%">
            <feDropShadow dx="0" dy="2" stdDeviation="2.2" floodColor="#0b0d12" floodOpacity="0.18" />
          </filter>
          <linearGradient id={`${uid}g`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={fill} />
            <stop offset="100%" stopColor={fill2} />
          </linearGradient>
          <clipPath id={`${uid}c`}>
            <rect x="6" y="6" width="52" height="52" rx="16" />
          </clipPath>
        </defs>
        <g transform="translate(4.5 4.5) scale(.86)">
          {/* White die-cut sticker rim */}
          <rect
            x="6"
            y="6"
            width="52"
            height="52"
            rx="16"
            fill="#ffffff"
            stroke="#ffffff"
            strokeWidth="7.5"
            strokeLinejoin="round"
            filter={`url(#${uid}f)`}
          />
          <g clipPath={`url(#${uid}c)`}>
            <rect x="6" y="6" width="52" height="52" rx="16" fill={`url(#${uid}g)`} />
            {icon}
            {/* Subtle Veynode diagonal gloss sheen */}
            <path d="M-6 34 L42 -4 h9 L-6 44 Z" fill="#ffffff" opacity="0.16" />
          </g>
        </g>
      </svg>
    </span>
  );
};

function detectFlick(dx: number, dy: number, dt: number): FlickDirection | undefined {
  const px = Math.max(Math.abs(dx), Math.abs(dy));
  if (px < FLICK.px || px / Math.max(1, dt) < FLICK.speed) return undefined;
  if (Math.abs(dx) > Math.abs(dy)) return dx < 0 ? 'left' : 'right';
  return dy > 0 ? 'down' : undefined;
}

const VeynodeToastCard: React.FC<{ item: ToastRecord }> = ({ item }) => {
  const dragOrigin = useRef<{ x: number; y: number; at: number; pointerId: number } | null>(null);
  const [drag, setDrag] = useState<{ x: number; y: number; active: boolean }>({
    x: 0,
    y: 0,
    active: false,
  });

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.target instanceof Element && event.target.closest('button')) return;
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    dragOrigin.current = {
      x: event.clientX,
      y: event.clientY,
      at: event.timeStamp,
      pointerId: event.pointerId,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    pauseTimer(item.id);
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const origin = dragOrigin.current;
    if (!origin || origin.pointerId !== event.pointerId) return;
    const dx = event.clientX - origin.x;
    const dy = Math.max(-10, event.clientY - origin.y);
    if (!drag.active && Math.hypot(dx, dy) < 4) return;
    setDrag({ x: dx, y: dy, active: true });
  };

  const finishDrag = (event: React.PointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const origin = dragOrigin.current;
    if (!origin || origin.pointerId !== event.pointerId) return;
    dragOrigin.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }

    const dx = event.clientX - origin.x;
    const dy = event.clientY - origin.y;
    const dt = event.timeStamp - origin.at;
    const flicked = cancelled ? undefined : detectFlick(dx, dy, dt);

    let dismissDir = flicked;
    if (!cancelled && !dismissDir) {
      if (Math.abs(dx) >= DRAG_DISMISS_PX) {
        dismissDir = dx < 0 ? 'left' : 'right';
      } else if (dy >= DRAG_DISMISS_PX) {
        dismissDir = 'down';
      }
    }

    setDrag({ x: 0, y: 0, active: false });
    if (dismissDir) {
      closeToast(item.id, dismissDir);
    } else {
      resumeTimer(item.id);
    }
  };

  return (
    <div
      role={item.tone === 'error' ? 'alert' : 'status'}
      aria-live={item.tone === 'error' ? 'assertive' : 'polite'}
      data-slot="toast"
      data-type={item.tone}
      data-swiping={drag.active ? 'true' : undefined}
      data-closing={item.closing ? 'true' : undefined}
      data-flicked={item.flicked}
      className="a-vtoast"
      style={
        drag.active
          ? ({
              '--vt-drag-x': `${drag.x}px`,
              '--vt-drag-y': `${drag.y}px`,
            } as React.CSSProperties)
          : undefined
      }
      onMouseEnter={() => pauseTimer(item.id)}
      onMouseLeave={() => {
        if (!dragOrigin.current) resumeTimer(item.id);
      }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={(event) => finishDrag(event, false)}
      onPointerCancel={(event) => finishDrag(event, true)}
    >
      <div className="a-vtoast-content" data-slot="toast-content">
        <VeynodeToastSticker tone={item.tone} />
        <div className="a-vtoast-words" data-slot="toast-words">
          <p className="a-vtoast-title" data-slot="toast-title">
            {item.title}
          </p>
          {item.description && (
            <p className="a-vtoast-detail" data-slot="toast-detail">
              {item.description}
            </p>
          )}
        </div>
        {item.tone === 'loading' && (
          <VeynodeSpinner className="mr-1 h-4 w-4 shrink-0 text-[var(--vt-fg-muted)]" />
        )}
        {item.action && (
          <button
            type="button"
            className="a-vtoast-action"
            data-slot="toast-action"
            onClick={() => {
              item.action?.onClick();
              closeToast(item.id);
            }}
          >
            {item.action.label}
          </button>
        )}
        <button
          type="button"
          className="a-vtoast-close"
          data-slot="toast-close"
          aria-label="关闭提示"
          onClick={() => closeToast(item.id)}
        >
          <X className="h-3 w-3" />
        </button>
      </div>
    </div>
  );
};

/**
 * Veynode-style Admin Toaster:
 * - Top-center floating paper cards (max-width 368px) with die-cut semantic stickers.
 * - Elevated charcoal (#303034) in dark mode so toasts float cleanly over modals.
 * - Supports pointer drag / quick flick (up, left, right), hover pause, and corner close pill.
 */
export const AdminToaster: React.FC<{ dark: boolean }> = ({ dark }) => {
  const [items, setItems] = useState<ToastRecord[]>(() => records);

  useEffect(() => {
    const sync = () => setItems([...records]);
    listeners.add(sync);
    sync();
    return () => {
      listeners.delete(sync);
    };
  }, []);

  if (typeof document === 'undefined' || items.length === 0) return null;

  const visible = items.slice(0, MAX_VISIBLE);

  return createPortal(
    <div
      data-slot="toaster"
      data-admin-v2-portal=""
      className={`a-vtoast-viewport${dark ? ' dark' : ''}`}
      aria-label="系统通知"
    >
      {visible.map((item) => (
        <VeynodeToastCard key={item.id} item={item} />
      ))}
    </div>,
    document.body,
  );
};

export const adminToast = {
  success: (msg: string, descriptionOrOpts?: string | AdminToastOptions) =>
    pushToast('success', msg, descriptionOrOpts, 3000),
  error: (msg: string, descriptionOrOpts?: string | AdminToastOptions) =>
    pushToast('error', msg, descriptionOrOpts, 4500),
  warning: (msg: string, descriptionOrOpts?: string | AdminToastOptions) =>
    pushToast('warning', msg, descriptionOrOpts, 4200),
  info: (msg: string, descriptionOrOpts?: string | AdminToastOptions) =>
    pushToast('info', msg, descriptionOrOpts, 3200),
  loading: (msg: string, descriptionOrOpts?: string | AdminToastOptions) =>
    pushToast('loading', msg, descriptionOrOpts, 0),
  promise: promiseToast,
  dismiss: dismissToast,
};
