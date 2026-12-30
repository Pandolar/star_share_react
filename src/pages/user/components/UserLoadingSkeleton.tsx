import React from 'react';
import { Card, CardContent, Skeleton } from '../../../admin/ui';

/**
 * Unified Veynode Shimmer Skeletons for /user-center & chat components.
 * All presets reuse the exact `--a-skeleton-*` shimmer primitive from `src/admin/ui/skeleton.tsx`
 * so desktop, tablet, and mobile loading states share one calm, consistent visual language.
 */

export const UserCenterShellSkeleton: React.FC<{ mobile?: boolean; label?: string }> = ({
  mobile = false,
  label,
}) => {
  if (mobile) {
    return (
      <div
        role="status"
        aria-busy="true"
        aria-label={label}
        className="mx-auto w-full max-w-2xl space-y-3 p-4"
      >
        <div className="flex items-center justify-between py-1">
          <Skeleton className="h-6 w-28 rounded-md" />
          <Skeleton className="h-4 w-16 rounded" />
        </div>
        <div className="rounded-2xl border border-[var(--a-border)] bg-[var(--a-surface)] p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <Skeleton className="h-5 w-32 rounded-md" />
            <Skeleton className="h-4 w-20 rounded-full" />
          </div>
          <Skeleton className="h-3.5 w-48 rounded" />
          <div className="flex gap-2 pt-1">
            <Skeleton className="h-11 flex-1 rounded-lg" />
            <Skeleton className="h-11 w-24 rounded-lg" />
          </div>
        </div>
        <div className="rounded-2xl border border-[var(--a-border)] bg-[var(--a-surface)] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <Skeleton className="h-4 w-20 rounded" />
            <Skeleton className="h-4 w-14 rounded" />
          </div>
          <Skeleton className="h-3 w-36 rounded" />
          <Skeleton className="h-2.5 w-full rounded-full" />
          <Skeleton className="h-3 w-28 rounded" />
        </div>
        <div className="grid grid-cols-3 gap-2 rounded-2xl border border-[var(--a-border)] bg-[var(--a-surface)] p-4">
          {Array.from({ length: 3 }).map((_, idx) => (
            <div key={idx} className="flex flex-col items-center gap-2 py-1">
              <Skeleton className="h-6 w-6 rounded-md" />
              <Skeleton className="h-3 w-14 rounded" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div
      role="status"
      aria-busy="true"
      aria-label={label}
      className="admin-v2 min-h-screen bg-[var(--a-canvas)] text-[var(--a-fg)]"
    >
      <div className="container mx-auto max-w-[1252px] px-3 py-4 sm:px-4 sm:py-6 lg:px-6">
        <div className="flex flex-col gap-5 lg:flex-row">
          <aside className="hidden w-[264px] shrink-0 lg:block">
            <Card>
              <CardContent className="space-y-3 p-4">
                <Skeleton className="mb-3 h-5 w-24 rounded-md" />
                {Array.from({ length: 7 }).map((_, idx) => (
                  <div key={idx} className="flex items-center gap-3 px-2 py-2">
                    <Skeleton className="h-4 w-4 shrink-0 rounded" />
                    <Skeleton className={`h-4 rounded ${idx % 2 === 0 ? 'w-24' : 'w-20'}`} />
                  </div>
                ))}
                <div className="my-3 border-t border-[var(--a-border)]" />
                <Skeleton className="h-11 w-full rounded-[10px]" />
                <Skeleton className="h-10 w-full rounded-[10px]" />
                <Skeleton className="h-9 w-full rounded-lg" />
              </CardContent>
            </Card>
          </aside>
          <main className="min-w-0 flex-1">
            <Card className="min-h-[calc(min(100vh,1400px)-6rem)]">
              <CardContent className="p-5 sm:p-6">
                <ProfileSkeleton label={label} />
              </CardContent>
            </Card>
          </main>
        </div>
      </div>
    </div>
  );
};

export const ArticleSkeleton: React.FC<{ label?: string }> = ({ label }) => (
  <div role="status" aria-busy="true" aria-label={label} className="space-y-5 py-2">
    <div className="space-y-2.5">
      <Skeleton className="h-4 w-4/5 rounded" />
      <Skeleton className="h-4 w-full rounded" />
      <Skeleton className="h-4 w-11/12 rounded" />
      <Skeleton className="h-4 w-2/3 rounded" />
    </div>
    <div className="rounded-xl border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-4 space-y-2.5">
      <Skeleton className="h-3.5 w-32 rounded" />
      <Skeleton className="h-3.5 w-full rounded" />
      <Skeleton className="h-3.5 w-5/6 rounded" />
    </div>
    <div className="space-y-2.5">
      <Skeleton className="h-4 w-full rounded" />
      <Skeleton className="h-4 w-10/12 rounded" />
      <Skeleton className="h-4 w-3/4 rounded" />
      <Skeleton className="h-4 w-5/6 rounded" />
    </div>
  </div>
);

export const ProfileSkeleton: React.FC<{ compact?: boolean; label?: string }> = ({
  compact = false,
  label,
}) => {
  if (compact) {
    return (
      <div
        role="status"
        aria-busy="true"
        aria-label={label}
        className="space-y-3"
      >
        <div className="rounded-2xl border border-[var(--a-border)] bg-[var(--a-surface)] divide-y divide-[var(--a-border)] px-3">
          {Array.from({ length: 5 }).map((_, idx) => (
            <div key={idx} className="flex items-center justify-between gap-3 py-3.5">
              <div className="flex items-center gap-2.5">
                <Skeleton className="h-4 w-4 rounded" />
                <Skeleton className="h-4 w-20 rounded" />
              </div>
              <Skeleton className="h-4 w-24 rounded" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div role="status" aria-busy="true" aria-label={label} className="space-y-5">
      {/* User Identity Card */}
      <Card>
        <CardContent className="space-y-4 p-5 sm:p-6">
          <div className="flex items-start gap-4">
            <Skeleton className="h-14 w-14 shrink-0 rounded-full" />
            <div className="min-w-0 flex-1 space-y-2.5">
              <div className="flex items-center gap-2">
                <Skeleton className="h-5 w-28 rounded-md" />
                <Skeleton className="h-5 w-12 rounded-full" />
              </div>
              <Skeleton className="h-3.5 w-48 rounded" />
              <Skeleton className="h-3.5 w-40 rounded" />
              <Skeleton className="h-3.5 w-32 rounded" />
            </div>
          </div>
          <Skeleton className="h-14 w-full rounded-xl" />
        </CardContent>
      </Card>

      {/* Active Plan Card */}
      <Card>
        <CardContent className="space-y-3 p-5 sm:p-6">
          <div className="flex items-center gap-3">
            <Skeleton className="h-9 w-9 shrink-0 rounded-full" />
            <div className="space-y-1.5">
              <Skeleton className="h-4 w-24 rounded" />
              <Skeleton className="h-5 w-36 rounded-md" />
            </div>
          </div>
          <div className="flex flex-wrap gap-6 pt-1">
            <Skeleton className="h-3.5 w-44 rounded" />
            <Skeleton className="h-3.5 w-48 rounded" />
          </div>
        </CardContent>
      </Card>

      {/* Quota Card */}
      <QuotaCardSkeleton rows={2} label={label} />
    </div>
  );
};

export const QuotaCardSkeleton: React.FC<{ rows?: number; compact?: boolean; label?: string }> = ({
  rows = 2,
  compact = false,
  label,
}) => (
  <div role="status" aria-busy="true" aria-label={label} className="space-y-3">
    {Array.from({ length: rows }).map((_, idx) => (
      <div
        key={idx}
        className={`rounded-xl border border-[var(--a-border)] bg-[var(--a-surface)] ${compact ? 'p-3.5' : 'p-5'}`}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="space-y-1.5">
            <Skeleton className="h-4 w-28 rounded" />
            <Skeleton className="h-3 w-20 rounded" />
          </div>
          <Skeleton className="h-5 w-16 rounded-full" />
        </div>
        <div className="mt-4 flex items-baseline justify-between gap-3">
          <Skeleton className="h-7 w-24 rounded-md" />
          <Skeleton className="h-3.5 w-24 rounded" />
        </div>
        <Skeleton className="mt-3 h-2 w-full rounded-full" />
      </div>
    ))}
  </div>
);

export const PricingSkeleton: React.FC<{ mobile?: boolean; label?: string }> = ({
  mobile = false,
  label,
}) => {
  if (mobile) {
    return (
      <div role="status" aria-busy="true" aria-label={label} className="space-y-3">
        <div className="flex gap-2">
          {Array.from({ length: 4 }).map((_, idx) => (
            <Skeleton key={idx} className="h-9 w-20 rounded-full" />
          ))}
        </div>
        {Array.from({ length: 3 }).map((_, idx) => (
          <div
            key={idx}
            className="rounded-2xl border border-[var(--a-border)] bg-[var(--a-surface)] p-4 space-y-3"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-2">
                <Skeleton className="h-5 w-28 rounded-md" />
                <div className="flex items-center gap-2">
                  <Skeleton className="h-5 w-12 rounded-full" />
                  <Skeleton className="h-3.5 w-14 rounded" />
                </div>
              </div>
              <div className="space-y-1.5 text-right">
                <Skeleton className="ml-auto h-6 w-20 rounded-md" />
                <Skeleton className="ml-auto h-3 w-24 rounded" />
              </div>
            </div>
            <Skeleton className="h-4 w-28 rounded" />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div role="status" aria-busy="true" aria-label={label} className="space-y-6">
      <div className="grid grid-cols-4 gap-2 rounded-xl border border-[var(--a-border)] bg-[var(--a-surface)] p-1.5">
        {Array.from({ length: 4 }).map((_, idx) => (
          <Skeleton key={idx} className="h-12 rounded-lg" />
        ))}
      </div>
      <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 3 }).map((_, idx) => (
          <div
            key={idx}
            className="flex flex-col items-center rounded-2xl border border-[var(--a-border)] bg-[var(--a-surface)] p-6 space-y-4"
          >
            <Skeleton className="h-6 w-32 rounded-md" />
            <div className="flex items-center gap-2">
              <Skeleton className="h-5 w-14 rounded-full" />
              <Skeleton className="h-5 w-16 rounded-full" />
            </div>
            <Skeleton className="h-20 w-full rounded-xl" />
            <Skeleton className="h-16 w-full rounded-xl" />
            <Skeleton className="h-11 w-full rounded-lg" />
          </div>
        ))}
      </div>
    </div>
  );
};

export const ListSectionSkeleton: React.FC<{
  rows?: number;
  showKpis?: boolean;
  compact?: boolean;
  label?: string;
}> = ({ rows = 4, showKpis = false, compact = false, label }) => (
  <div role="status" aria-busy="true" aria-label={label} className="space-y-4">
    {showKpis && (
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {Array.from({ length: 4 }).map((_, idx) => (
          <div
            key={idx}
            className="rounded-xl border border-[var(--a-border)] bg-[var(--a-surface)] p-4 space-y-2.5"
          >
            <Skeleton className="h-3.5 w-16 rounded" />
            <Skeleton className="h-6 w-20 rounded-md" />
          </div>
        ))}
      </div>
    )}
    <div className="rounded-xl border border-[var(--a-border)] bg-[var(--a-surface)] divide-y divide-[var(--a-border)] px-4">
      {Array.from({ length: rows }).map((_, idx) => (
        <div key={idx} className={`flex items-center justify-between gap-4 ${compact ? 'py-3' : 'py-4'}`}>
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex items-center gap-2">
              <Skeleton className={`h-4 rounded ${idx % 2 === 0 ? 'w-40 max-w-[65%]' : 'w-32 max-w-[50%]'}`} />
              <Skeleton className="h-4 w-14 rounded-full" />
            </div>
            <Skeleton className="h-3 w-52 max-w-[80%] rounded" />
          </div>
          <div className="shrink-0 space-y-1.5 text-right">
            <Skeleton className="ml-auto h-4 w-16 rounded" />
            {!compact && <Skeleton className="ml-auto h-3 w-12 rounded" />}
          </div>
        </div>
      ))}
    </div>
  </div>
);

export const ChatThreadSkeleton: React.FC<{ label?: string }> = ({ label }) => (
  <div
    role="status"
    aria-busy="true"
    aria-label={label}
    className="flex h-full flex-col gap-4 px-2 py-4"
  >
    <div className="flex items-start gap-2.5">
      <Skeleton className="h-8 w-8 shrink-0 rounded-full" />
      <div className="space-y-1.5">
        <Skeleton className="h-3 w-14 rounded" />
        <Skeleton className="h-11 w-56 max-w-[65vw] rounded-2xl rounded-tl-md" />
      </div>
    </div>
    <div className="flex items-start justify-end gap-2.5">
      <div className="flex flex-col items-end space-y-1.5">
        <Skeleton className="h-3 w-12 rounded" />
        <Skeleton className="h-10 w-44 max-w-[60vw] rounded-2xl rounded-tr-md" />
      </div>
      <Skeleton className="h-8 w-8 shrink-0 rounded-full" />
    </div>
    <div className="flex items-start gap-2.5">
      <Skeleton className="h-8 w-8 shrink-0 rounded-full" />
      <div className="space-y-1.5">
        <Skeleton className="h-3 w-14 rounded" />
        <Skeleton className="h-16 w-64 max-w-[70vw] rounded-2xl rounded-tl-md" />
      </div>
    </div>
    <div className="flex items-start justify-end gap-2.5">
      <div className="flex flex-col items-end space-y-1.5">
        <Skeleton className="h-3 w-12 rounded" />
        <Skeleton className="h-9 w-36 max-w-[55vw] rounded-2xl rounded-tr-md" />
      </div>
      <Skeleton className="h-8 w-8 shrink-0 rounded-full" />
    </div>
  </div>
);
