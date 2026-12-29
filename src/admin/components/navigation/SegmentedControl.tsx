import React from 'react';
import { cn } from '../../lib/cn';

export interface SegmentedItem {
  key: string;
  label: string;
  count?: number;
}

export interface SegmentedControlProps {
  items: SegmentedItem[];
  value: string;
  onChange: (key: string) => void;
  ariaLabel?: string;
  className?: string;
}

/**
 * Reusable high-contrast segmented pill switcher (zero clipping, Veynode calibrated light/dark).
 */
export const SegmentedControl: React.FC<SegmentedControlProps> = ({
  items,
  value,
  onChange,
  ariaLabel = '切换视图',
  className,
}) => (
  <div
    role="tablist"
    aria-label={ariaLabel}
    className={cn(
      'inline-flex max-w-full flex-nowrap items-center gap-0.5 overflow-x-auto rounded-[11px] bg-[var(--a-surface-subtle)] p-[3px] ring-1 ring-inset ring-[var(--a-border)]',
      className,
    )}
  >
    {items.map((item) => {
      const active = item.key === value;
      return (
        <button
          key={item.key}
          type="button"
          role="tab"
          data-slot="tabs-trigger"
          aria-selected={active}
          onClick={() => onChange(item.key)}
          className={cn(
            'inline-flex h-7 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[8px] px-3 text-[13px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--a-primary)]',
            active
              ? 'bg-[var(--a-surface-elevated)] font-semibold text-[var(--a-fg)] shadow-[var(--a-shadow-inset)]'
              : 'font-medium text-[var(--a-fg-muted)] hover:text-[var(--a-fg)]',
          )}
        >
          <span>{item.label}</span>
          {item.count != null && (
            <span
              className={cn(
                'inline-flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 text-[10.5px] font-semibold tabular-nums',
                active
                  ? 'bg-[var(--a-surface-active)] text-[var(--a-fg)]'
                  : 'bg-[var(--a-surface-hover)] text-[var(--a-fg-muted)]',
              )}
            >
              {item.count}
            </span>
          )}
        </button>
      );
    })}
  </div>
);
