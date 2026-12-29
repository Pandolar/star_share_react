import React from 'react';
import { ArrowUpRight, ChevronsUpDown, KeyRound, LogOut } from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  SimpleTooltip,
} from '../../ui';

interface Props {
  displayName: string;
  roleLabel: string;
  compact?: boolean;
  side?: 'right' | 'bottom';
  onSecurity: () => void;
  onLogout: () => void;
}

export const AccountMenu: React.FC<Props> = ({
  displayName,
  roleLabel,
  compact = true,
  side = 'right',
  onSecurity,
  onLogout,
}) => {
  const initial = displayName.trim().slice(0, 1) || '管';
  const showSubtitle = Boolean(roleLabel && roleLabel.trim() !== displayName.trim());

  const trigger = compact ? (
    <button
      type="button"
      aria-label="管理员账号菜单"
      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--a-primary)] text-xs font-semibold leading-none text-[var(--a-primary-fg)] transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--a-primary)]"
    >
      {initial}
    </button>
  ) : (
    <button
      type="button"
      aria-label="管理员账号菜单"
      className="flex w-full min-w-0 items-center gap-2.5 rounded-[10px] px-2 py-2 text-left transition-colors hover:bg-[var(--a-surface-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--a-primary)]"
    >
      <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--a-primary)] text-xs font-semibold leading-none text-[var(--a-primary-fg)]">
        {initial}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13.5px] font-medium leading-tight text-[var(--a-fg)]">
          {displayName}
        </span>
        {showSubtitle && (
          <span className="mt-0.5 block truncate text-[11.5px] leading-tight text-[var(--a-fg-muted)]">
            {roleLabel}
          </span>
        )}
      </span>
      <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 text-[var(--a-fg-muted)]" />
    </button>
  );

  return (
    <DropdownMenu>
      {compact ? (
        <SimpleTooltip content={showSubtitle ? `${displayName} · ${roleLabel}` : displayName} side={side}>
          <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
        </SimpleTooltip>
      ) : (
        <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
      )}
      <DropdownMenuContent side={side} align="end" className="w-52">
        <DropdownMenuLabel>
          <div className="text-[13.5px] font-semibold text-[var(--a-fg)]">{displayName}</div>
          {showSubtitle && (
            <div className="text-xs font-normal text-[var(--a-fg-muted)]">{roleLabel}</div>
          )}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={onSecurity}>
          <KeyRound className="h-4 w-4 text-[var(--a-fg-muted)]" />
          账号安全
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => window.open('/', '_blank')}>
          <ArrowUpRight className="h-4 w-4 text-[var(--a-fg-muted)]" />
          打开前台首页
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem danger onSelect={onLogout}>
          <LogOut className="h-4 w-4" />
          退出登录
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};
