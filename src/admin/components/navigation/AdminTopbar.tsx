import React from 'react';
import {
  ArrowUpRight,
  ChevronRight,
  Menu,
  Moon,
  Rows3,
  Search,
  Sun,
} from 'lucide-react';
import { cn } from '../../lib/cn';
import type { AdminNavGroup, AdminNavItem } from '../../lib/navigation';
import { SimpleTooltip } from '../../ui';
import { AccountMenu } from './AccountMenu';
import {
  NotificationCenter,
  type AdminAlertItem,
  type AdminTaskItem,
} from './NotificationCenter';
import { useSidebar } from './SidebarContext';

interface Props {
  activeGroup?: AdminNavGroup;
  activeItemLabel?: string;
  isItemActive: (item: AdminNavItem) => boolean;
  dark: boolean;
  density: 'standard' | 'compact';
  displayName: string;
  roleLabel: string;
  alerts: AdminAlertItem[];
  tasks: AdminTaskItem[];
  onNavigate: (path: string) => void;
  onOpenSearch: () => void;
  onToggleTheme: () => void;
  onToggleDensity: () => void;
  onSecurity: () => void;
  onLogout: () => void;
}

/**
 * Context-aware Topbar eliminating dual navigation:
 * - Desktop Expanded Sidebar: crisp Breadcrumb ("用户与权益 / 用户管理") + global right utilities
 * - Collapsed Rail / Tablet: horizontal sibling sub-tabs for 1-click switching + global right utilities
 * - Mobile (<768px): Hamburger menu + page title + search + account avatar
 */
export const AdminTopbar: React.FC<Props> = ({
  activeGroup,
  activeItemLabel,
  isItemActive,
  dark,
  density,
  displayName,
  roleLabel,
  alerts,
  tasks,
  onNavigate,
  onOpenSearch,
  onToggleTheme,
  onToggleDensity,
  onSecurity,
  onLogout,
}) => {
  const { tier, isRail, setMobileOpen } = useSidebar();
  const visibleItems = (activeGroup?.items || []).filter((i) => !i.hidden);

  return (
    <header className="sticky top-0 z-30 flex h-12 shrink-0 items-center justify-between gap-3 border-b border-[var(--a-border)] bg-[var(--a-topbar-bg)] px-3.5 backdrop-blur-md md:bg-[var(--a-surface)] md:px-6 md:backdrop-blur-none">
      {/* Left context area */}
      <div className="flex min-w-0 flex-1 items-center gap-2.5 overflow-x-auto">
        {tier === 'mobile' ? (
          <>
            <button
              type="button"
              aria-label="打开导航菜单"
              onClick={() => setMobileOpen(true)}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--a-fg)] hover:bg-[var(--a-surface-hover)]"
            >
              <Menu className="h-4 w-4" />
            </button>
            <span className="truncate text-[14px] font-semibold text-[var(--a-fg)]">
              {activeItemLabel || activeGroup?.label || '管理后台'}
            </span>
          </>
        ) : isRail ? (
          <>
            {activeGroup && (
              <span className="shrink-0 text-[13.5px] font-medium text-[var(--a-fg-muted)]">
                {activeGroup.label}
              </span>
            )}
            <span className="h-3.5 w-px shrink-0 bg-[var(--a-border)]" aria-hidden="true" />
            <nav aria-label="当前分组子导航" className="flex h-12 min-w-0 items-center gap-4 md:gap-5">
              {visibleItems.map((item) => {
                const active = isItemActive(item);
                return (
                  <button
                    key={item.key}
                    type="button"
                    aria-current={active ? 'page' : undefined}
                    onClick={() => onNavigate(item.path)}
                    className={cn(
                      'relative flex h-full shrink-0 items-center whitespace-nowrap text-[13.5px] transition-colors focus-visible:outline-none',
                      active
                        ? 'font-medium text-[var(--a-primary-text)] after:absolute after:inset-x-0 after:bottom-0 after:h-[2px] after:rounded-full after:bg-[var(--a-primary)]'
                        : 'text-[var(--a-fg-muted)] hover:text-[var(--a-fg)]',
                    )}
                  >
                    {item.label}
                  </button>
                );
              })}
            </nav>
          </>
        ) : (
          <nav aria-label="面包屑导航" className="flex items-center gap-1.5 text-[13.5px]">
            {activeGroup && (
              <>
                <span className="text-[var(--a-fg-muted)]">{activeGroup.label}</span>
                <ChevronRight className="h-3.5 w-3.5 text-[var(--a-fg-subtle)]" aria-hidden="true" />
              </>
            )}
            <span className="font-medium text-[var(--a-fg)]">
              {activeItemLabel || '概览'}
            </span>
          </nav>
        )}
      </div>

      {/* Right global utility cluster (Search, Notifications, Density, Theme, Storefront) */}
      <div className="flex shrink-0 items-center gap-1">
        <button
          type="button"
          onClick={onOpenSearch}
          aria-label="打开全局命令搜索"
          className="inline-flex h-8 items-center gap-2 rounded-lg border border-[var(--a-border)] bg-[var(--a-surface-subtle)] px-2.5 text-[12.5px] text-[var(--a-fg-muted)] transition-colors hover:border-[var(--a-border-strong)] hover:text-[var(--a-fg)]"
        >
          <Search className="h-3.5 w-3.5 shrink-0" />
          <span className="hidden sm:inline">搜索功能…</span>
          <kbd className="hidden sm:inline-flex items-center rounded border border-[var(--a-border)] bg-[var(--a-surface)] px-1 py-0.5 font-sans text-[10px] font-medium text-[var(--a-fg-muted)]">
            ⌘K
          </kbd>
        </button>

        {tier !== 'mobile' && (
          <>
            <NotificationCenter alerts={alerts} tasks={tasks} onNavigate={onNavigate} side="bottom" />

            <SimpleTooltip content={density === 'compact' ? '切换标准密度' : '切换紧凑密度'} side="bottom">
              <button
                type="button"
                aria-label="切换列表密度"
                onClick={onToggleDensity}
                className={cn(
                  'inline-flex h-8 w-8 items-center justify-center rounded-lg transition-colors',
                  density === 'compact'
                    ? 'bg-[var(--a-primary-soft)] text-[var(--a-primary-text)]'
                    : 'text-[var(--a-fg-muted)] hover:bg-[var(--a-surface-hover)] hover:text-[var(--a-fg)]',
                )}
              >
                <Rows3 className="h-4 w-4" />
              </button>
            </SimpleTooltip>

            <SimpleTooltip content={dark ? '切换浅色模式' : '切换深色模式'} side="bottom">
              <button
                type="button"
                aria-label="切换明暗主题"
                onClick={onToggleTheme}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--a-fg-muted)] transition-colors hover:bg-[var(--a-surface-hover)] hover:text-[var(--a-fg)]"
              >
                {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </button>
            </SimpleTooltip>

            <span className="mx-1 h-4 w-px bg-[var(--a-border)]" aria-hidden="true" />

            <a
              href="/"
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-8 items-center gap-1 rounded-lg px-2 text-[13px] font-medium text-[var(--a-fg-muted)] transition-colors hover:bg-[var(--a-surface-hover)] hover:text-[var(--a-fg)]"
            >
              <span>前台</span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </a>
          </>
        )}

        {tier === 'mobile' && (
          <>
            <NotificationCenter alerts={alerts} tasks={tasks} onNavigate={onNavigate} side="bottom" />
            <AccountMenu
              displayName={displayName}
              roleLabel={roleLabel}
              compact
              side="bottom"
              onSecurity={onSecurity}
              onLogout={onLogout}
            />
          </>
        )}
      </div>
    </header>
  );
};
