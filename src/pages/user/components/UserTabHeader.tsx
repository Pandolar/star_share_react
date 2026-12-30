import React from 'react';
import { cn } from '../../../admin/lib/cn';
import { useIsMobile } from '../../../hooks/useIsMobile';

export interface UserTabHeaderProps {
  icon: React.ReactNode;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  badge?: React.ReactNode;
  actions?: React.ReactNode;
  tone?: 'primary' | 'warning';
  /** Hide on mobile where `MobileCenter` renders its own top bar. */
  hideOnMobile?: boolean;
  className?: string;
}

const iconToneClasses: Record<'primary' | 'warning', string> = {
  primary:
    'border-[var(--a-primary-soft-border)] bg-[var(--a-primary-soft)] text-[var(--a-primary-text)]',
  warning:
    'border-[var(--a-warning-border)] bg-[var(--a-warning-soft)] text-[var(--a-warning)]',
};

/**
 * Pixel-locked 76px pinned header bar for all /user-center desktop & tablet tabs.
 * Always keeps icon, title, subtitle, and bottom hairline divider at the exact same coordinates.
 */
export const UserTabHeader: React.FC<UserTabHeaderProps> = ({
  icon,
  title,
  subtitle,
  badge,
  actions,
  tone = 'primary',
  hideOnMobile = false,
  className,
}) => (
  <header
    className={cn(
      'flex h-[66px] shrink-0 items-center justify-between gap-3 border-b border-[var(--a-border)] bg-[var(--a-surface)] px-4 sm:px-5',
      hideOnMobile && 'community-desktop-heading',
      className,
    )}
  >
    <div className="flex min-w-0 items-center gap-2.5">
      <div
        className={cn(
          'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border [&_svg]:h-[17px] [&_svg]:w-[17px]',
          iconToneClasses[tone],
        )}
        aria-hidden="true"
      >
        {icon}
      </div>
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <h1 className="truncate text-[17px] font-bold leading-6 tracking-[-0.02em] text-[var(--a-fg)]">
            {title}
          </h1>
          {badge}
        </div>
        {subtitle && (
          <p className="mt-0.5 truncate text-[12.5px] leading-4 text-[var(--a-fg-muted)]">
            {subtitle}
          </p>
        )}
      </div>
    </div>
    {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
  </header>
);

export interface UserTabShellProps extends UserTabHeaderProps {
  /** Use when body should fill 100% height without outer padding/scroll (e.g. Online Support chat). */
  bodyFlush?: boolean;
  /** Extra classes for the scrollable body container on desktop/tablet. */
  bodyClassName?: string;
  /** Extra classes for the mobile wrapper when rendered inside MobileCenter. */
  mobileClassName?: string;
  /** Optional mobile-only header rendered above content when `isMobile` is true. */
  mobileHeader?: React.ReactNode;
  children: React.ReactNode;
}

/**
 * Unified desktop/tablet tab container inside `UserCenterLayout`:
 * - Pinned 76px `UserTabHeader` at the top (0px jump across every tab)
 * - Dedicated `overflow-y-scroll` body below (constant scrollbar gutter width = 0px horizontal shift)
 * - On mobile (<768px), falls back cleanly to MobileCenter's native stacked flow.
 */
export const UserTabShell: React.FC<UserTabShellProps> = ({
  icon,
  title,
  subtitle,
  badge,
  actions,
  tone = 'primary',
  bodyFlush = false,
  bodyClassName,
  mobileClassName,
  mobileHeader,
  children,
}) => {
  const isMobile = useIsMobile();

  if (isMobile) {
    if (bodyFlush) {
      return <>{children}</>;
    }
    return (
      <div className={cn('space-y-4', mobileClassName)}>
        {mobileHeader}
        {children}
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 w-full flex-col overflow-hidden bg-[var(--a-surface)] text-[var(--a-fg)]">
      <UserTabHeader
        icon={icon}
        title={title}
        subtitle={subtitle}
        badge={badge}
        actions={actions}
        tone={tone}
      />
      {bodyFlush ? (
        <div className={cn('flex min-h-0 flex-1 flex-col overflow-hidden', bodyClassName)}>
          {children}
        </div>
      ) : (
        <div
          className={cn(
            'min-h-0 flex-1 overflow-y-scroll overscroll-y-contain p-4 pb-16 sm:p-5 sm:pb-16 lg:pb-5',
            bodyClassName,
          )}
        >
          <div className="space-y-4">{children}</div>
        </div>
      )}
    </div>
  );
};
