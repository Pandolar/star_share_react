import React, { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '../../../lib/cn';

export interface CollapsibleCardProps {
  title: React.ReactNode;
  description?: React.ReactNode;
  badge?: React.ReactNode;
  defaultOpen?: boolean;
  className?: string;
  contentClassName?: string;
  children: React.ReactNode;
}

/**
 * Veynode-styled collapsible section card with smooth ChevronDown indicator
 * (replaces native browser <details> black triangles).
 */
export const CollapsibleCard: React.FC<CollapsibleCardProps> = ({
  title,
  description,
  badge,
  defaultOpen = false,
  className,
  contentClassName,
  children,
}) => {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <section
      className={cn(
        'overflow-hidden rounded-xl border border-[var(--a-border)] bg-[var(--a-surface)] text-[var(--a-fg)]',
        className,
      )}
    >
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className="flex w-full cursor-pointer items-center justify-between gap-3 px-5 py-3.5 text-left transition-colors hover:bg-[var(--a-surface-subtle)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--a-primary)]"
      >
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[14px] font-semibold leading-snug text-[var(--a-fg)]">
              {title}
            </span>
            {badge}
          </div>
          {description && (
            <p className="mt-0.5 text-xs text-[var(--a-fg-muted)]">{description}</p>
          )}
        </div>
        <ChevronDown
          className={cn(
            'h-4 w-4 shrink-0 text-[var(--a-fg-muted)] transition-transform duration-150',
            open ? 'rotate-0' : '-rotate-90',
          )}
          aria-hidden="true"
        />
      </button>
      {open && (
        <div
          className={cn(
            'border-t border-[var(--a-border)] px-5 py-4',
            contentClassName,
          )}
        >
          {children}
        </div>
      )}
    </section>
  );
};
