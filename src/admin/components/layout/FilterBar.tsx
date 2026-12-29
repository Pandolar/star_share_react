import React from 'react';
import { cn } from '../../lib/cn';

/**
 * Unified responsive filter bar for all list pages.
 * Automatically stacks gracefully on mobile and aligns on a clean single row on desktop.
 */
export const FilterBar: React.FC<{
  children: React.ReactNode;
  className?: string;
}> = ({ children, className }) => (
  <div
    className={cn(
      'a-filter-bar flex flex-wrap items-center gap-2 px-3.5 pb-2.5 md:gap-2.5 md:px-6 md:pb-4',
      className,
    )}
  >
    {children}
  </div>
);
