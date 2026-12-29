import React, { useEffect, useState } from 'react';
import {
  ChevronDown,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react';
import { cn } from '../../lib/cn';
import type { AdminNavGroup, AdminNavItem } from '../../lib/navigation';
import { SimpleTooltip } from '../../ui';
import { AccountMenu } from './AccountMenu';
import { BrandLogo } from './BrandLogo';
import { NavIcon } from './NavIcon';
import { useSidebar } from './SidebarContext';
import { SidebarRailFlyout } from './SidebarRailFlyout';

interface Props {
  groups: AdminNavGroup[];
  activeGroupKey?: string;
  isItemActive: (item: AdminNavItem) => boolean;
  displayName: string;
  roleLabel: string;
  onNavigate: (path: string) => void;
  onHome: () => void;
  onSecurity: () => void;
  onLogout: () => void;
}

/**
 * Veynode-calibrated collapsible transparent sidebar:
 * - High-contrast text (--a-fg: #09090b light / #f5f5f7 dark) at 14px for effortless scanning
 * - Desktop (>=1280px): 220px expanded <-> 56px icon rail (toggle button or Cmd/Ctrl+B)
 * - Tablet (768-1279px): auto 56px icon rail with click-to-open Radix flyout popovers
 * - Mobile (<768px): unmounted (handled by MobileNavDrawer)
 */
export const AdminSidebar: React.FC<Props> = ({
  groups,
  activeGroupKey,
  isItemActive,
  displayName,
  roleLabel,
  onNavigate,
  onHome,
  onSecurity,
  onLogout,
}) => {
  const { tier, isRail, toggleCollapsed } = useSidebar();
  // Default all navigation groups to expanded; only track groups explicitly collapsed by the user.
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    if (!activeGroupKey) return;
    setCollapsedGroups((prev) => {
      if (!prev.has(activeGroupKey)) return prev;
      const next = new Set(prev);
      next.delete(activeGroupKey);
      return next;
    });
  }, [activeGroupKey]);

  if (tier === 'mobile') return null;

  const toggleGroup = (key: string) => {
    setCollapsedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  if (isRail) {
    return (
      <aside
        aria-label="管理后台导航栏"
        className="sticky top-0 flex h-dvh w-14 shrink-0 flex-col items-center justify-between py-2.5 select-none"
      >
        <div className="flex flex-col items-center gap-3">
          <SimpleTooltip content="Star Share 管理后台" side="right">
            <button
              type="button"
              aria-label="Star Share 管理后台首页"
              onClick={onHome}
              className="inline-flex h-9 w-9 items-center justify-center rounded-full transition-transform hover:scale-[1.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--a-primary)]"
            >
              <BrandLogo size={32} />
            </button>
          </SimpleTooltip>

          {tier === 'desktop' && (
            <SimpleTooltip content="展开侧边栏 (⌘B)" side="right">
              <button
                type="button"
                aria-label="展开侧边栏"
                onClick={toggleCollapsed}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--a-fg-muted)] transition-colors hover:bg-[var(--a-surface-hover)] hover:text-[var(--a-fg)]"
              >
                <PanelLeftOpen className="h-4 w-4" />
              </button>
            </SimpleTooltip>
          )}

          <nav aria-label="业务域导航" className="mt-1 flex flex-col items-center gap-1.5">
            {groups.map((group) => (
              <SidebarRailFlyout
                key={group.key}
                group={group}
                isActiveGroup={activeGroupKey === group.key}
                isItemActive={isItemActive}
                onNavigate={onNavigate}
              />
            ))}
          </nav>
        </div>

        <AccountMenu
          displayName={displayName}
          roleLabel={roleLabel}
          compact
          side="right"
          onSecurity={onSecurity}
          onLogout={onLogout}
        />
      </aside>
    );
  }

  return (
    <aside
      aria-label="管理后台侧边菜单"
      className="sticky top-0 flex h-dvh w-[220px] shrink-0 flex-col px-3 py-2.5 select-none"
    >
      {/* Brand Row */}
      <div className="flex items-center justify-between gap-2 px-1.5 pb-3.5">
        <button
          type="button"
          onClick={onHome}
          className="flex min-w-0 items-center gap-2.5 rounded-lg py-0.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--a-primary)]"
        >
          <span data-sticker="">
            <BrandLogo size={28} />
          </span>
          <span className="a-sidebar-engrave truncate text-[15.5px] font-bold tracking-[-0.015em] text-[var(--a-fg)]">
            Star Share
          </span>
        </button>

        <SimpleTooltip content="收起为图标轨 (⌘B)" side="right">
          <button
            type="button"
            aria-label="收起侧边栏"
            onClick={toggleCollapsed}
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[var(--a-fg-muted)] transition-colors hover:bg-[var(--a-surface-hover)] hover:text-[var(--a-fg)]"
          >
            <PanelLeftClose className="h-4 w-4" />
          </button>
        </SimpleTooltip>
      </div>

      {/* High-contrast Veynode-style Grouped Menu on Dotted Paper */}
      <nav aria-label="功能分组" className="a-scrollbar-subtle a-sidebar-nav-fade min-h-0 flex-1 space-y-3 overflow-y-auto pr-0.5">
        {groups.map((group) => {
          const visibleItems = group.items.filter((i) => !i.hidden);
          if (visibleItems.length === 0) return null;
          const isOpen = !collapsedGroups.has(group.key);

          return (
            <section key={group.key}>
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => toggleGroup(group.key)}
                className="a-sidebar-engrave flex w-full items-center justify-between rounded-lg px-2 py-1 text-[12px] font-semibold tracking-wide text-[var(--a-fg-subtle)] transition-colors hover:text-[var(--a-fg)]"
              >
                <span className="truncate">{group.label}</span>
                <ChevronDown
                  data-chevron=""
                  className={cn(
                    'h-3.5 w-3.5 shrink-0 text-[var(--a-fg-subtle)]',
                    !isOpen && '-rotate-90',
                  )}
                />
              </button>

              {isOpen && (
                <div className="mt-1 space-y-0.5">
                  {visibleItems.map((item) => {
                    const active = isItemActive(item);
                    return (
                      <button
                        key={item.key}
                        type="button"
                        data-slot="sidebar-menu-button"
                        aria-current={active ? 'page' : undefined}
                        onClick={() => onNavigate(item.path)}
                        className={cn(
                          'a-sidebar-item flex w-full items-center gap-2.5 rounded-[10px] px-2.5 py-[7px] text-[14px] leading-5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--a-primary)]',
                          active
                            ? 'font-semibold text-[var(--a-fg)]'
                            : 'font-medium text-[var(--a-fg)]',
                        )}
                      >
                        <NavIcon
                          name={item.icon}
                          className={cn(
                            'h-4 w-4 shrink-0',
                            active ? 'text-[var(--a-primary-text)]' : 'text-[var(--a-fg-muted)]',
                          )}
                        />
                        <span className="truncate">{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          );
        })}
      </nav>

      {/* Veynode raised paper footer card */}
      <div className="a-sidebar-footer-card mt-1 p-0.5">
        <AccountMenu
          displayName={displayName}
          roleLabel={roleLabel}
          compact={false}
          side="right"
          onSecurity={onSecurity}
          onLogout={onLogout}
        />
      </div>
    </aside>
  );
};
