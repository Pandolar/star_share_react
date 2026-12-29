import React from 'react';
import { cn } from '../../lib/cn';
import { Skeleton } from '../../ui/skeleton';
import { VeynodeSpinner } from '../../ui/spinner';

/** Full-page route suspense skeleton (header + toolbar + table/rows). */
export const PageSkeleton: React.FC<{ className?: string }> = ({ className }) => (
  <div
    role="status"
    aria-busy="true"
    aria-label="页面加载中"
    className={cn('flex w-full flex-1 flex-col', className)}
  >
    {/* PageHeader skeleton */}
    <div className="flex items-center justify-between gap-4 border-b border-[var(--a-border)] px-4 py-4 md:px-6">
      <div className="space-y-2">
        <div className="flex items-center gap-2.5">
          <Skeleton className="h-5 w-28 rounded-md" />
          <Skeleton className="h-4 w-12 rounded-full" />
        </div>
        <Skeleton className="h-3 w-56 rounded" />
      </div>
      <div className="flex items-center gap-2">
        <Skeleton className="h-8 w-20 rounded-lg" />
        <Skeleton className="h-8 w-24 rounded-lg" />
      </div>
    </div>

    {/* FilterBar skeleton */}
    <div className="flex flex-wrap items-center gap-2 px-4 py-3 md:px-6">
      <Skeleton className="h-8 w-60 rounded-lg" />
      <Skeleton className="h-8 w-24 rounded-lg" />
      <Skeleton className="h-8 w-20 rounded-lg" />
      <Skeleton className="ml-auto h-8 w-8 rounded-lg" />
    </div>

    {/* Table rows skeleton */}
    <div className="flex-1 border-t border-[var(--a-border)] px-4 py-2 md:px-6">
      <div className="divide-y divide-[var(--a-border)]">
        {Array.from({ length: 8 }).map((_, idx) => (
          <div key={idx} className="flex items-center gap-4 py-3">
            <div className="min-w-0 flex-[2] space-y-1.5">
              <Skeleton className={cn('h-3 rounded', idx % 2 === 0 ? 'w-44' : 'w-36')} />
              <Skeleton className="h-2.5 w-28 rounded" />
            </div>
            <Skeleton className="hidden h-3 w-28 rounded sm:block" />
            <Skeleton className="hidden h-3 w-16 rounded md:block" />
            <Skeleton className="h-4 w-12 rounded-full" />
            <Skeleton className="h-6 w-14 rounded-md" />
          </div>
        ))}
      </div>
    </div>
  </div>
);

/**
 * Balanced Dashboard & Section Skeleton (NiceClaw-proportioned).
 * Used for LoadingBlock across PerformanceCenter, UsageAnalytics, Products, Settings, etc.
 * Uses pure hairline `--a-border` dividers (zero broken CSS-var opacity modifiers).
 */
export const CardsSkeleton: React.FC<{
  rows?: number;
  compact?: boolean;
  label?: string;
  className?: string;
}> = ({ rows = 4, compact = false, label = '正在加载数据…', className }) => (
  <div
    role="status"
    aria-busy="true"
    aria-label={label}
    className={cn('w-full space-y-4', className)}
  >
    {!compact && (
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            key={i}
            className="rounded-xl border border-[var(--a-border,var(--admin-border))] bg-[var(--a-surface,var(--admin-surface))] px-4 py-3.5"
          >
            <div className="flex items-center justify-between gap-2">
              <Skeleton className="h-2.5 w-16 rounded" />
              <Skeleton className="h-3.5 w-3.5 rounded" />
            </div>
            <Skeleton className="mt-3 h-5 w-20 rounded-md" />
            <Skeleton className="mt-2 h-2.5 w-24 rounded" />
          </div>
        ))}
      </div>
    )}

    {!compact ? (
      <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-12">
        {/* Left chart / primary panel */}
        <div className="rounded-xl border border-[var(--a-border,var(--admin-border))] bg-[var(--a-surface,var(--admin-surface))] p-4 lg:col-span-7">
          <div className="flex items-center justify-between gap-2">
            <Skeleton className="h-3.5 w-28 rounded" />
            <Skeleton className="h-5 w-16 rounded-full" />
          </div>
          <div className="mt-5 flex h-36 items-end gap-2.5 px-1">
            {[36, 62, 48, 82, 56, 74, 44, 68, 52].map((pct, i) => (
              <div key={i} className="flex flex-1 flex-col items-center gap-1.5">
                <Skeleton className="w-full rounded-t" style={{ height: `${pct}%` }} />
                <Skeleton className="h-2 w-6 rounded" />
              </div>
            ))}
          </div>
        </div>

        {/* Right compact list panel */}
        <div className="rounded-xl border border-[var(--a-border,var(--admin-border))] bg-[var(--a-surface,var(--admin-surface))] p-4 lg:col-span-5">
          <Skeleton className="mb-3 h-3.5 w-24 rounded" />
          <div className="divide-y divide-[var(--a-border,var(--admin-border))]">
            {Array.from({ length: rows }).map((_, idx) => (
              <div key={idx} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                <Skeleton className="h-6 w-6 shrink-0 rounded-md" />
                <div className="min-w-0 flex-1 space-y-1.5">
                  <Skeleton className={cn('h-2.5 rounded', idx % 2 === 0 ? 'w-3/5' : 'w-2/5')} />
                  <Skeleton className="h-2 w-1/3 rounded" />
                </div>
                <Skeleton className="h-4 w-11 shrink-0 rounded-full" />
              </div>
            ))}
          </div>
        </div>
      </div>
    ) : (
      <div className="rounded-xl border border-[var(--a-border,var(--admin-border))] bg-[var(--a-surface,var(--admin-surface))] px-4 py-1">
        <div className="divide-y divide-[var(--a-border,var(--admin-border))]">
          {Array.from({ length: rows }).map((_, idx) => (
            <div key={idx} className="flex items-center gap-3 py-3">
              <Skeleton className="h-7 w-7 shrink-0 rounded-md" />
              <div className="min-w-0 flex-1 space-y-1.5">
                <Skeleton className={cn('h-3 rounded', idx % 2 === 0 ? 'w-48 max-w-[65%]' : 'w-36 max-w-[50%]')} />
                <Skeleton className="h-2 w-28 max-w-[40%] rounded" />
              </div>
              <Skeleton className="h-4 w-12 shrink-0 rounded-full" />
            </div>
          ))}
        </div>
      </div>
    )}
  </div>
);

/** Compact table/list skeleton for Drawers & Detail Sheet tabs. */
export const DetailListSkeleton: React.FC<{ rows?: number; className?: string }> = ({
  rows = 5,
  className,
}) => (
  <div
    role="status"
    aria-busy="true"
    aria-label="加载详情数据"
    className={cn(
      'overflow-hidden rounded-xl border border-[var(--a-border)] bg-[var(--a-surface)]',
      className,
    )}
  >
    <div className="flex items-center gap-4 border-b border-[var(--a-border)] bg-[var(--a-surface-subtle)] px-3.5 py-2.5">
      <Skeleton className="h-2.5 w-20 rounded" />
      <Skeleton className="h-2.5 w-14 rounded" />
      <Skeleton className="ml-auto h-2.5 w-16 rounded" />
    </div>
    <div className="divide-y divide-[var(--a-border)]">
      {Array.from({ length: rows }).map((_, idx) => (
        <div key={idx} className="flex items-center gap-4 px-3.5 py-3">
          <div className="min-w-0 flex-1 space-y-1.5">
            <Skeleton className={cn('h-3 rounded', idx % 2 === 0 ? 'w-40' : 'w-32')} />
            <Skeleton className="h-2 w-24 rounded" />
          </div>
          <Skeleton className="h-4 w-12 rounded-full" />
          <Skeleton className="h-3 w-16 rounded" />
        </div>
      ))}
    </div>
  </div>
);

/** Chart + KPI summary skeleton (e.g. 7-day usage tab in UserDetailSheet). */
export const ChartSkeleton: React.FC<{ className?: string }> = ({ className }) => (
  <div
    role="status"
    aria-busy="true"
    aria-label="加载图表数据"
    className={cn('space-y-4', className)}
  >
    <div className="grid grid-cols-3 gap-2.5">
      {Array.from({ length: 3 }).map((_, i) => (
        <div key={i} className="rounded-xl border border-[var(--a-border)] p-3">
          <Skeleton className="h-2.5 w-14 rounded" />
          <Skeleton className="mt-2 h-5 w-16 rounded-md" />
        </div>
      ))}
    </div>
    <div className="relative rounded-xl border border-[var(--a-border)] p-4">
      <Skeleton className="h-3 w-28 rounded" />
      <div className="mt-5 flex h-36 items-end gap-3 px-2 opacity-80">
        {[42, 74, 58, 90, 64, 80, 48].map((pct, i) => (
          <div key={i} className="flex flex-1 flex-col items-center gap-2">
            <Skeleton className="w-full rounded-t-md" style={{ height: `${pct}%` }} />
            <Skeleton className="h-2 w-7 rounded-full" />
          </div>
        ))}
      </div>
      <div className="a-pending-enter pointer-events-none absolute inset-0 flex items-center justify-center">
        <div className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--a-border-strong)] bg-[var(--a-surface-elevated)] text-[var(--a-fg-muted)] shadow-sm">
          <VeynodeSpinner className="size-4" aria-hidden="true" />
        </div>
      </div>
    </div>
  </div>
);

/** Customer service conversation rail skeleton. */
export const ChatListSkeleton: React.FC<{ rows?: number }> = ({ rows = 8 }) => (
  <div role="status" aria-busy="true" aria-label="加载会话列表" className="space-y-1 py-1">
    {Array.from({ length: rows }).map((_, idx) => (
      <div key={idx} className="flex items-start gap-2.5 rounded-xl px-2 py-2">
        <Skeleton className="h-8 w-8 shrink-0 rounded-full" />
        <div className="min-w-0 flex-1 space-y-1.5 pt-0.5">
          <div className="flex items-center justify-between gap-2">
            <Skeleton className={cn('h-3 rounded', idx % 2 === 0 ? 'w-24' : 'w-20')} />
            <Skeleton className="h-2 w-9 rounded" />
          </div>
          <Skeleton className={cn('h-2.5 rounded', idx % 3 === 0 ? 'w-3/4' : 'w-3/5')} />
          <Skeleton className="h-2 w-16 rounded" />
        </div>
      </div>
    ))}
  </div>
);

/** Veynode TalkSkeleton-inspired chat message loading skeleton. */
const VEYNODE_TALK_GROUPS = [
  { asked: 40, lines: [88, 76, 52] },
  { asked: 28, lines: [84, 92, 68, 42] },
];

export const ChatMessagesSkeleton: React.FC = () => (
  <div role="status" aria-busy="true" aria-label="加载聊天记录" className="mx-auto flex w-full max-w-[48rem] flex-col gap-6 py-4">
    {VEYNODE_TALK_GROUPS.map(({ asked, lines }) => (
      <div key={asked} className="flex flex-col gap-2.5">
        <Skeleton className="mb-2 h-10 self-end rounded-2xl" style={{ width: `${asked}%` }} />
        {lines.map((width) => (
          <Skeleton key={width} className="h-3.5 rounded-full" style={{ width: `${width}%` }} />
        ))}
      </div>
    ))}
  </div>
);

/** Right customer inspector purchase history skeleton. */
export const InspectorOrdersSkeleton: React.FC<{ rows?: number }> = ({ rows = 4 }) => (
  <div role="status" aria-busy="true" aria-label="加载购买记录" className="mt-2.5 divide-y divide-[var(--a-border)]">
    {Array.from({ length: rows }).map((_, idx) => (
      <div key={idx} className="space-y-1.5 py-2.5 first:pt-0 last:pb-0">
        <div className="flex items-center justify-between gap-2">
          <Skeleton className={cn('h-3 rounded', idx % 2 === 0 ? 'w-24' : 'w-20')} />
          <Skeleton className="h-3 w-10 rounded" />
        </div>
        <div className="flex items-center justify-between gap-2">
          <Skeleton className="h-2 w-14 rounded" />
          <Skeleton className="h-2 w-20 rounded" />
        </div>
      </div>
    ))}
  </div>
);
