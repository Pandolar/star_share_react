import React from 'react';
import { ArrowUpRight, LogOut, Moon, Sun } from 'lucide-react';
import { cn } from '../../lib/cn';
import type { AdminNavGroup, AdminNavItem } from '../../lib/navigation';
import { Sheet, SheetBody, SheetContent, SheetHeader, SheetTitle } from '../../ui';
import { BrandLogo } from './BrandLogo';
import { NavIcon } from './NavIcon';
import { useSidebar } from './SidebarContext';

interface Props {
  groups: AdminNavGroup[];
  isItemActive: (item: AdminNavItem) => boolean;
  dark: boolean;
  displayName: string;
  roleLabel: string;
  onNavigate: (path: string) => void;
  onToggleTheme: () => void;
  onLogout: () => void;
}

export const MobileNavDrawer: React.FC<Props> = ({
  groups,
  isItemActive,
  dark,
  displayName,
  roleLabel,
  onNavigate,
  onToggleTheme,
  onLogout,
}) => {
  const { mobileOpen, setMobileOpen } = useSidebar();

  return (
    <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
      <SheetContent side="left" widthClassName="w-[min(86vw,300px)]">
        <SheetHeader className="flex-row items-center gap-2.5 py-3.5">
          <BrandLogo size={28} />
          <div className="min-w-0">
            <SheetTitle className="text-sm leading-tight">Star Share 管理后台</SheetTitle>
            <p className="truncate text-[11px] text-[var(--a-fg-muted)]">
              {displayName} · {roleLabel}
            </p>
          </div>
        </SheetHeader>

        <SheetBody className="space-y-4 px-3 py-3">
          {groups.map((group) => {
            const visibleItems = group.items.filter((i) => !i.hidden);
            if (visibleItems.length === 0) return null;
            return (
              <div key={group.key}>
                <div className="px-2.5 pb-1.5 text-[11px] font-semibold tracking-wide text-[var(--a-fg-subtle)]">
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
                          setMobileOpen(false);
                          onNavigate(item.path);
                        }}
                        className={cn(
                          'flex w-full items-center gap-2.5 rounded-[10px] px-3 py-2.5 text-[14px] transition-colors',
                          active
                            ? 'bg-[var(--a-primary-soft)] font-medium text-[var(--a-primary-text)]'
                            : 'text-[var(--a-fg)] hover:bg-[var(--a-surface-hover)]',
                        )}
                      >
                        <NavIcon name={item.icon} className="h-4 w-4 shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}

          <div className="flex items-center justify-between gap-2 border-t border-[var(--a-border)] pt-3 px-1">
            <button
              type="button"
              onClick={onToggleTheme}
              className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-medium text-[var(--a-fg-muted)] hover:bg-[var(--a-surface-hover)] hover:text-[var(--a-fg)]"
            >
              {dark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
              {dark ? '浅色' : '深色'}
            </button>
            <a
              href="/"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 rounded-lg px-2.5 py-2 text-xs font-medium text-[var(--a-fg-muted)] hover:bg-[var(--a-surface-hover)] hover:text-[var(--a-fg)]"
            >
              前台 <ArrowUpRight className="h-3.5 w-3.5" />
            </a>
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-medium text-[var(--a-danger)] hover:bg-[var(--a-danger-soft)]"
            >
              <LogOut className="h-3.5 w-3.5" />
              退出
            </button>
          </div>
        </SheetBody>
      </SheetContent>
    </Sheet>
  );
};
