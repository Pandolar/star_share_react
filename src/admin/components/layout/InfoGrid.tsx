import React from 'react';
import { cn } from '../../lib/cn';

export interface InfoItem {
  label: string;
  value: React.ReactNode;
  mono?: boolean;
  fullWidth?: boolean;
}

export const InfoGrid: React.FC<{
  items: InfoItem[];
  className?: string;
}> = ({ items, className }) => (
  <div
    className={cn(
      'grid grid-cols-1 gap-x-6 gap-y-3 rounded-xl border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-4 sm:grid-cols-2',
      className,
    )}
  >
    {items.map((item) => (
      <div key={item.label} className={cn('min-w-0', item.fullWidth && 'sm:col-span-2')}>
        <span className="text-[12px] text-[var(--a-fg-subtle)]">{item.label}</span>
        <div
          className={cn(
            'mt-0.5 break-all text-[13.5px] font-medium text-[var(--a-fg)]',
            item.mono && 'font-mono text-[13px] font-normal',
          )}
        >
          {item.value ?? '—'}
        </div>
      </div>
    ))}
  </div>
);
