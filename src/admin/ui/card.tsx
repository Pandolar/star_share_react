import React from 'react';
import { cn } from '../lib/cn';

export const Card: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({ className, ...props }) => (
  <section
    className={cn(
      'rounded-xl border border-[var(--a-border)] bg-[var(--a-surface)] text-[var(--a-fg)]',
      className,
    )}
    {...props}
  />
);

export const CardHeader: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({ className, ...props }) => (
  <div
    className={cn('flex flex-wrap items-start justify-between gap-3 border-b border-[var(--a-border)] px-5 py-3.5', className)}
    {...props}
  />
);

export const CardTitle: React.FC<React.HTMLAttributes<HTMLHeadingElement>> = ({
  className,
  children,
  ...props
}) => (
  <h2 className={cn('text-[14.5px] font-semibold leading-snug text-[var(--a-fg)]', className)} {...props}>
    {children}
  </h2>
);

export const CardDescription: React.FC<React.HTMLAttributes<HTMLParagraphElement>> = ({ className, ...props }) => (
  <p className={cn('mt-0.5 text-xs text-[var(--a-fg-muted)]', className)} {...props} />
);

export const CardContent: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({ className, ...props }) => (
  <div className={cn('px-5 py-4', className)} {...props} />
);

export const CardFooter: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({ className, ...props }) => (
  <div
    className={cn('flex items-center justify-end gap-2 border-t border-[var(--a-border)] bg-[var(--a-surface-subtle)] px-5 py-3', className)}
    {...props}
  />
);
