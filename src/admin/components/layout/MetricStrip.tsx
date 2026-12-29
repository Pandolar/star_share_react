import React from 'react';
import { cn } from '../../lib/cn';
import { RollingNumber } from '../../ui';

export interface MetricItem {
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  tone?: 'default' | 'success' | 'warning' | 'danger' | 'primary';
}

export const MetricStrip: React.FC<{
  items: MetricItem[];
  columns?: 2 | 3 | 4;
  className?: string;
}> = ({ items, columns = 4, className }) => {
  const colClass =
    columns === 2
      ? 'grid-cols-1 sm:grid-cols-2'
      : columns === 3
        ? 'grid-cols-1 sm:grid-cols-3'
        : 'grid-cols-2 sm:grid-cols-4';

  return (
    <div className={cn('grid gap-2.5 sm:gap-3', colClass, className)}>
      {items.map((item) => (
        <div
          key={item.label}
          className="min-w-0 rounded-xl border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-3.5 sm:px-4 sm:py-3.5"
        >
          <div className="text-[12.5px] font-medium text-[var(--a-fg-muted)]">{item.label}</div>
          <div
            className={cn(
              'mt-1.5 truncate text-[19px] font-semibold leading-tight tracking-[-0.015em] tabular-nums sm:text-[22px]',
              item.tone === 'success'
                ? 'text-[var(--a-success)]'
                : item.tone === 'warning'
                  ? 'text-[var(--a-warning)]'
                  : item.tone === 'danger'
                    ? 'text-[var(--a-danger)]'
                    : item.tone === 'primary'
                      ? 'text-[var(--a-primary-text)]'
                      : 'text-[var(--a-fg)]',
            )}
          >
            {typeof item.value === 'string' || typeof item.value === 'number' ? (
              <RollingNumber value={item.value} />
            ) : (
              item.value
            )}
          </div>
          {item.hint && (
            <div className="mt-1 truncate text-[12px] text-[var(--a-fg-subtle)]">{item.hint}</div>
          )}
        </div>
      ))}
    </div>
  );
};
