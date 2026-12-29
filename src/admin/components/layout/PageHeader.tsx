import React from 'react';
import { cn } from '../../lib/cn';

export interface PageHeaderProps {
  title: string;
  count?: number | string;
  description?: string;
  actions?: React.ReactNode;
  className?: string;
}

export const PageHeader: React.FC<PageHeaderProps> = ({
  title,
  count,
  description,
  actions,
  className,
}) => (
  <div
    className={cn(
      'flex flex-col gap-2 px-3.5 pt-3 pb-2.5 sm:flex-row sm:items-start sm:justify-between md:gap-3 md:px-6 md:pt-5 md:pb-4',
      className,
    )}
  >
    <div className="min-w-0">
      <div className="flex flex-wrap items-baseline gap-2">
        <h1 className="text-[18px] font-bold tracking-[-0.015em] text-[var(--a-fg)] md:text-[21px]">
          {title}
        </h1>
        {count !== undefined && (
          <span className="text-[13px] font-medium tabular-nums text-[var(--a-fg-muted)]">
            {typeof count === 'number' ? new Intl.NumberFormat('zh-CN').format(count) : count}
          </span>
        )}
      </div>
      {description && (
        <p className="mt-1 text-[13px] leading-relaxed text-[var(--a-fg-muted)]">{description}</p>
      )}
    </div>
    {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
  </div>
);
