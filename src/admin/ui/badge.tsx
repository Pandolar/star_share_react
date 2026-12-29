import React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../lib/cn';

const badgeVariants = cva(
  'inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md px-2 py-0.5 text-[11.5px] font-semibold leading-4 border',
  {
    variants: {
      tone: {
        neutral: 'bg-[var(--a-surface-subtle)] text-[var(--a-fg-muted)] border-[var(--a-border)]',
        primary: 'bg-[var(--a-primary-soft)] text-[var(--a-primary-text)] border-[var(--a-primary-soft-border)]',
        success: 'bg-[var(--a-success-soft)] text-[var(--a-success)] border-[var(--a-success-border)]',
        warning: 'bg-[var(--a-warning-soft)] text-[var(--a-warning)] border-[var(--a-warning-border)]',
        danger: 'bg-[var(--a-danger-soft)] text-[var(--a-danger)] border-[var(--a-danger-border)]',
        indigo: 'bg-[var(--a-indigo-bg)] text-[var(--a-indigo-fg)] border-[var(--a-indigo-border)]',
        violet: 'bg-[var(--a-violet-soft)] text-[var(--a-violet-fg)] border-[var(--a-violet-border)]',
        gold: 'bg-[var(--a-gold-soft)] text-[var(--a-gold-fg)] border-[var(--a-gold-border)]',
      },
    },
    defaultVariants: {
      tone: 'neutral',
    },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {
  dot?: boolean;
}

export const Badge: React.FC<BadgeProps> = ({ className, tone, dot, children, ...props }) => (
  <span data-slot="badge" className={cn(badgeVariants({ tone }), className)} {...props}>
    {dot && <span className="h-1.5 w-1.5 rounded-full bg-current shrink-0" aria-hidden="true" />}
    {children}
  </span>
);

/**
 * Harmonious progressive package tier color ladder (soft-tinted pills across light & dark):
 * Free/基础 (neutral) → Plus/黄金 (primary blue) → Max/Pro/VIP (indigo)
 * → Ultra/终极 (violet) → Supreme/至尊 (champagne gold).
 */
export function getPackageTierTone(level?: string | null): BadgeProps['tone'] {
  const norm = (level || '').trim().toLowerCase();
  if (!norm || norm === 'free' || norm.includes('免费') || norm.includes('基础')) return 'neutral';
  if (norm.includes('supreme') || norm.includes('至尊')) return 'gold';
  if (norm.includes('ultra') || norm.includes('终极')) return 'violet';
  if (norm.includes('max') || norm.includes('pro') || norm.includes('vip') || norm.includes('钻石')) {
    return 'indigo';
  }
  if (norm.includes('plus') || norm.includes('黄金')) return 'primary';
  return 'neutral';
}

/** Minimalist dot + text status indicator (matches v3 design mockup: "• 正常" / "• 禁用") */
export const StatusDot: React.FC<{
  tone: 'success' | 'danger' | 'warning' | 'neutral';
  children: React.ReactNode;
  className?: string;
}> = ({ tone, children, className }) => {
  const dotColor =
    tone === 'success'
      ? 'bg-[var(--a-success)]'
      : tone === 'danger'
        ? 'bg-[var(--a-danger)]'
        : tone === 'warning'
          ? 'bg-[var(--a-warning)]'
          : 'bg-[var(--a-fg-subtle)]';
  return (
    <span className={cn('inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 text-[13px] text-[var(--a-fg)]', className)}>
      <span className={cn('h-1.5 w-1.5 rounded-full shrink-0', dotColor)} aria-hidden="true" />
      <span>{children}</span>
    </span>
  );
};
