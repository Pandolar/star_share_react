import React, { useState } from 'react';
import { cn } from '../../lib/cn';
import type { AdminNavGroup, AdminNavItem } from '../../lib/navigation';
import { Popover, PopoverContent, PopoverTrigger, SimpleTooltip } from '../../ui';
import { NavIcon } from './NavIcon';

interface Props {
  group: AdminNavGroup;
  isActiveGroup: boolean;
  isItemActive: (item: AdminNavItem) => boolean;
  onNavigate: (path: string) => void;
}

/**
 * In 56px rail mode (tablet or collapsed desktop), clicking a domain icon opens
 * a crisp floating popover listing every page in that domain for 1-click navigation.
 */
export const SidebarRailFlyout: React.FC<Props> = ({
  group,
  isActiveGroup,
  isItemActive,
  onNavigate,
}) => {
  const [open, setOpen] = useState(false);
  const visibleItems = group.items.filter((i) => !i.hidden);
  if (visibleItems.length === 0) return null;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <SimpleTooltip content={group.label} side="right">
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label={group.label}
            aria-expanded={open}
            className={cn(
              'inline-flex h-9 w-9 items-center justify-center rounded-[10px] border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--a-primary)]',
              isActiveGroup
                ? 'border-[var(--a-primary-soft-border)] bg-[var(--a-primary-soft)] text-[var(--a-primary-text)]'
                : 'border-transparent text-[var(--a-fg-muted)] hover:bg-[var(--a-surface-hover)] hover:text-[var(--a-fg)]',
            )}
          >
            <NavIcon name={group.icon} className="h-[18px] w-[18px]" />
          </button>
        </PopoverTrigger>
      </SimpleTooltip>
      <PopoverContent side="right" align="start" sideOffset={10} className="w-52 p-1.5">
        <div className="px-2.5 py-1.5 text-[11px] font-semibold text-[var(--a-fg-subtle)]">
          {group.label}
        </div>
        <div className="space-y-0.5">
          {visibleItems.map((item) => {
            const active = isItemActive(item);
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => {
                  setOpen(false);
                  onNavigate(item.path);
                }}
                className={cn(
                  'flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[13px] transition-colors',
                  active
                    ? 'bg-[var(--a-primary-soft)] font-medium text-[var(--a-primary-text)]'
                    : 'text-[var(--a-fg)] hover:bg-[var(--a-surface-hover)]',
                )}
              >
                <NavIcon name={item.icon} className="h-3.5 w-3.5 shrink-0 opacity-80" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
};
