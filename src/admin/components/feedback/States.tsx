import React from 'react';
import { AlertTriangle, Inbox, RefreshCw } from 'lucide-react';
import { Button } from '../../ui/button';
import { VeynodeSpinner } from '../../ui/spinner';

/**
 * Veynode-style page/panel loading indicator (apps/web/src/shell/later.tsx & Pending.tsx):
 * clean centered box-rotated Spinner in muted ink, no text, with 300ms anti-flash fade-in.
 */
export const LoadingState: React.FC<{ label?: string; delayed?: boolean }> = ({
  label = '正在加载…',
  delayed = true,
}) => (
  <div
    className={`grid flex-1 place-items-center py-14 text-[var(--a-fg-muted)] ${delayed ? 'a-pending-enter' : ''}`}
    role="status"
    aria-label={label}
  >
    <VeynodeSpinner className="size-5" aria-hidden="true" />
  </div>
);

export const EmptyState: React.FC<{ title?: string; description?: string }> = ({
  title = '暂无数据',
  description,
}) => (
  <div className="flex flex-col items-center justify-center gap-1.5 text-center">
    <span className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-[var(--a-surface-subtle)] text-[var(--a-fg-subtle)]">
      <Inbox className="h-5 w-5" />
    </span>
    <p className="mt-1 text-[13px] font-medium text-[var(--a-fg)]">{title}</p>
    {description && <p className="max-w-sm text-xs text-[var(--a-fg-muted)]">{description}</p>}
  </div>
);

export const ErrorState: React.FC<{ message: string; onRetry?: () => void }> = ({
  message,
  onRetry,
}) => (
  <div
    role="alert"
    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--a-danger-border)] bg-[var(--a-danger-soft)] px-4 py-3 text-[13px] text-[var(--a-danger)]"
  >
    <div className="flex items-center gap-2.5">
      <AlertTriangle className="h-4 w-4 shrink-0" />
      <span>{message}</span>
    </div>
    {onRetry && (
      <Button variant="outline" size="xs" onClick={onRetry}>
        <RefreshCw className="h-3.5 w-3.5" />
        重试
      </Button>
    )}
  </div>
);
