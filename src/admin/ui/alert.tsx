import React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { AlertTriangle, CheckCircle2, Info, XCircle } from 'lucide-react';
import { cn } from '../lib/cn';

const alertVariants = cva(
  'flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-[13px] leading-relaxed',
  {
    variants: {
      tone: {
        info: 'border-[var(--a-primary-soft-border)] bg-[var(--a-primary-soft)] text-[var(--a-fg)]',
        success: 'border-[var(--a-success-border)] bg-[var(--a-success-soft)] text-[var(--a-fg)]',
        warning: 'border-[var(--a-warning-border)] bg-[var(--a-warning-soft)] text-[var(--a-fg)]',
        danger: 'border-[var(--a-danger-border)] bg-[var(--a-danger-soft)] text-[var(--a-fg)]',
      },
    },
    defaultVariants: {
      tone: 'info',
    },
  },
);

export interface AlertProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof alertVariants> {
  title?: string;
}

export const Alert: React.FC<AlertProps> = ({ tone = 'info', title, className, children, ...props }) => {
  const Icon =
    tone === 'success'
      ? CheckCircle2
      : tone === 'warning'
        ? AlertTriangle
        : tone === 'danger'
          ? XCircle
          : Info;

  const iconColor =
    tone === 'success'
      ? 'text-[var(--a-success)]'
      : tone === 'warning'
        ? 'text-[var(--a-warning)]'
        : tone === 'danger'
          ? 'text-[var(--a-danger)]'
          : 'text-[var(--a-primary-text)]';

  return (
    <div role="alert" className={cn(alertVariants({ tone }), className)} {...props}>
      <Icon className={cn('mt-0.5 h-4 w-4 shrink-0', iconColor)} aria-hidden="true" />
      <div className="min-w-0 flex-1">
        {title && <div className="font-semibold text-[var(--a-fg)]">{title}</div>}
        {children && <div className={cn('text-[var(--a-fg-muted)]', title && 'mt-0.5')}>{children}</div>}
      </div>
    </div>
  );
};
