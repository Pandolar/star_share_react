import React from 'react';
import { AlertCircle, LogOut, MessageCircle } from 'lucide-react';
import { AdminToaster, Button, Card, CardContent, TooltipProvider } from '../../../admin/ui';
import LocaleSwitch from '../../../i18n/LocaleSwitch';

export interface UserCenterNavItem {
  key: string;
  label: string;
  icon: React.ReactNode;
  badge?: string;
  isUnread?: boolean;
}

export interface UserCenterLayoutProps {
  navTitle: string;
  items: UserCenterNavItem[];
  activeTab: string;
  onSelectTab: (key: string) => void;
  chatActionLabel: string;
  onOpenChat: () => void;
  logoutLabel: string;
  onOpenLogout: () => void;
  /** Optional email-unbound alert banner shown above the workspace. */
  emailBanner?: {
    notice: string;
    actionLabel: string;
    onAction: () => void;
  };
  /** Floating widgets / modals rendered inside the shell. */
  overlays?: React.ReactNode;
  children: React.ReactNode;
}

/**
 * Fixed-viewport Veynode Paper Shell for Desktop & Tablet /user-center.
 * Locks outer viewport to `100dvh` with an immutable main sheet frame whose child `UserTabShell`
 * owns a pixel-locked 76px header + `overflow-y-scroll` body, guaranteeing 0px horizontal/vertical
 * jitter across every tab transition.
 */
export const UserCenterLayout: React.FC<UserCenterLayoutProps> = ({
  navTitle,
  items,
  activeTab,
  onSelectTab,
  chatActionLabel,
  onOpenChat,
  logoutLabel,
  onOpenLogout,
  emailBanner,
  overlays,
  children,
}) => {
  return (
    <TooltipProvider delayDuration={180}>
      <div className="admin-v2 uc-desktop-layout flex h-dvh max-h-dvh flex-col overflow-hidden bg-[var(--a-canvas)] text-[var(--a-fg)]">
        {/* 平板窄屏（768–1023px）：固定两行顶部栏 */}
        <div className="shrink-0 border-b border-[var(--a-border)] bg-[var(--a-topbar-bg)] backdrop-blur-md lg:hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--a-border)] px-4 py-2">
            <span className="text-[14px] font-semibold text-[var(--a-fg)]">{navTitle}</span>
            <div className="flex items-center gap-2">
              <Button size="xs" variant="primary" className="shrink-0" onClick={onOpenChat}>
                <MessageCircle className="h-3.5 w-3.5" />
                <span>{chatActionLabel}</span>
              </Button>
              <LocaleSwitch />
              <Button
                size="xs"
                variant="ghost"
                className="shrink-0 text-[var(--a-danger)] hover:bg-[var(--a-danger-soft)] hover:text-[var(--a-danger)]"
                onClick={onOpenLogout}
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>{logoutLabel}</span>
              </Button>
            </div>
          </div>
          <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto px-4 py-2">
            {items.map((item) => {
              const isActive = activeTab === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => onSelectTab(item.key)}
                  className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border px-3 text-[13px] font-medium ${
                    isActive
                      ? 'border-[var(--a-primary)] bg-[var(--a-primary)] text-[var(--a-primary-fg)] shadow-sm'
                      : 'border-[var(--a-border)] bg-[var(--a-surface)] text-[#27272a] hover:border-[var(--a-border-strong)] hover:bg-[var(--a-surface-hover)] hover:text-[var(--a-fg)]'
                  }`}
                >
                  <span className="[&_svg]:h-4 [&_svg]:w-4">{item.icon}</span>
                  <span>{item.label}</span>
                  {item.badge && item.isUnread && (
                    <span className="min-w-[18px] rounded-full bg-[var(--a-danger)] px-1.5 py-0.5 text-center text-[10.5px] font-semibold leading-none text-white tabular-nums">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* 主工作区：对齐线上 920px 内容区宽度（1252px 总宽 = 264px 侧栏 + 20px 间距 + 920px 内容区 + 48px 边距） */}
        <div className="mx-auto flex min-h-0 w-full max-w-[1252px] flex-1 flex-col px-3 py-3 sm:px-4 sm:py-4 lg:px-6 lg:py-6">
          {emailBanner && (
            <div className="mb-4 flex shrink-0 flex-col gap-3 rounded-xl border border-[var(--a-danger-border)] bg-[var(--a-danger-soft)] px-4 py-3 sm:flex-row sm:items-center">
              <div className="flex flex-1 items-start gap-2.5">
                <AlertCircle size={18} className="mt-0.5 shrink-0 text-[var(--a-danger)]" />
                <p className="text-[13.5px] leading-5 text-[var(--a-danger)]">{emailBanner.notice}</p>
              </div>
              <Button
                size="sm"
                variant="danger"
                className="shrink-0 self-start sm:self-auto"
                onClick={emailBanner.onAction}
              >
                {emailBanner.actionLabel}
              </Button>
            </div>
          )}

          <div className="flex min-h-0 flex-1 gap-5">
            {/* 桌面端固定侧边导航栏 */}
            <aside className="hidden w-[264px] shrink-0 flex-col lg:flex">
              <Card className="a-scrollbar-subtle max-h-full overflow-y-auto">
                <CardContent className="p-4">
                  <h2 className="mb-3.5 px-2 text-[17px] font-semibold text-[var(--a-fg)]">
                    {navTitle}
                  </h2>
                  <nav className="space-y-1">
                    {items.map((item) => {
                      const isActive = activeTab === item.key;
                      return (
                        <button
                          key={item.key}
                          type="button"
                          onClick={() => onSelectTab(item.key)}
                          className={`group flex w-full items-center gap-3 rounded-[10px] px-3.5 py-3 text-left text-[15px] font-medium ${
                            isActive
                              ? 'bg-[var(--a-primary)] text-[var(--a-primary-fg)] shadow-sm'
                              : 'text-[#27272a] hover:bg-[var(--a-surface-hover)] hover:text-[var(--a-fg)]'
                          }`}
                        >
                          <span
                            className={`flex-shrink-0 ${
                              isActive
                                ? 'text-[var(--a-primary-fg)]'
                                : 'text-[#3f3f46] group-hover:text-[var(--a-fg)]'
                            }`}
                          >
                            {item.icon}
                          </span>
                          <span className="flex-1 truncate">{item.label}</span>
                          {item.badge && (
                            <span
                              className={
                                item.isUnread
                                  ? 'min-w-[20px] rounded-full bg-[var(--a-danger)] px-1.5 py-0.5 text-center text-[11px] font-semibold leading-none text-white tabular-nums'
                                  : 'text-base leading-none'
                              }
                            >
                              {item.badge}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </nav>

                  <div className="my-4 border-t border-[var(--a-border)]" />

                  <div className="space-y-1.5">
                    <button
                      type="button"
                      onClick={onOpenChat}
                      className="flex w-full items-center gap-3 rounded-[10px] bg-[var(--a-primary)] px-3.5 py-3 text-left text-[15px] font-semibold text-[var(--a-primary-fg)] shadow-sm transition-colors hover:bg-[var(--a-primary-hover)]"
                    >
                      <MessageCircle size={19} className="shrink-0" />
                      <span className="flex-1 truncate">{chatActionLabel}</span>
                    </button>

                    <button
                      type="button"
                      onClick={onOpenLogout}
                      className="flex w-full items-center gap-3 rounded-[10px] px-3.5 py-3 text-left text-[15px] font-medium text-[var(--a-danger)] transition-colors hover:bg-[var(--a-danger-soft)]"
                    >
                      <LogOut size={19} className="shrink-0" />
                      <span className="flex-1 truncate">{logoutLabel}</span>
                    </button>
                  </div>

                  <LocaleSwitch className="mt-3.5 w-full [&>button]:flex-1" />
                </CardContent>
              </Card>
            </aside>

            {/* 固定尺寸主内容卡片：所有 Tab 共用完全一致的外框与 76px 顶部栏 */}
            <main className="flex min-h-0 min-w-0 flex-1 flex-col">
              <Card className="flex h-full min-h-0 flex-col overflow-hidden">
                {children}
              </Card>
            </main>
          </div>
        </div>

        {overlays}
        <AdminToaster dark={false} />
      </div>
    </TooltipProvider>
  );
};
