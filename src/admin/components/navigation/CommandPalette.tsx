import React, { useEffect, useMemo, useState } from 'react';
import { Activity, ShoppingCart, Users } from 'lucide-react';
import { flatAdminNavigation, isNavAllowed } from '../../lib/navigation';
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '../../ui';
import { NavIcon } from './NavIcon';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  can: (p?: string) => boolean;
  canAny: (...p: string[]) => boolean;
  onNavigate: (path: string) => void;
}

export const CommandPalette: React.FC<Props> = ({
  open,
  onOpenChange,
  can,
  canAny,
  onNavigate,
}) => {
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!open) setQuery('');
  }, [open]);

  const matches = useMemo(() => {
    const term = query.trim().toLowerCase();
    return flatAdminNavigation
      .filter(
        (i) =>
          !i.hidden &&
          isNavAllowed(can, canAny, i) &&
          (!term ||
            [i.label, i.groupLabel, ...(i.keywords || [])].join(' ').toLowerCase().includes(term)),
      )
      .slice(0, 12);
  }, [query, can, canAny]);

  const trimmed = query.trim();

  return (
    <CommandDialog open={open} onOpenChange={onOpenChange} title="全局命令搜索">
      <CommandInput
        value={query}
        onValueChange={setQuery}
        placeholder="输入功能名称、关键词，或直接输入邮箱 / 订单号…"
        onClose={() => onOpenChange(false)}
      />
      <CommandList>
        {matches.length === 0 && !trimmed && <CommandEmpty>暂无可用功能</CommandEmpty>}
        {matches.length > 0 && (
          <CommandGroup heading="页面导航">
            {matches.map((item) => (
              <CommandItem
                key={item.key}
                value={`${item.label} ${item.groupLabel}`}
                onSelect={() => onNavigate(item.path)}
              >
                <NavIcon name={item.icon} className="h-4 w-4 shrink-0 text-[var(--a-fg-muted)]" />
                <span className="flex-1 truncate font-medium">{item.label}</span>
                <span className="text-xs text-[var(--a-fg-subtle)]">{item.groupLabel}</span>
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        {trimmed && (can('user.read') || can('order.read')) && (
          <CommandGroup heading="快捷检索">
            {can('user.read') && (
              <CommandItem
                value={`quick-user-${trimmed}`}
                onSelect={() => onNavigate(`/star-admin/users?query=${encodeURIComponent(trimmed)}`)}
              >
                <Users className="h-4 w-4 shrink-0 text-[var(--a-primary-text)]" />
                <span>搜索用户：{trimmed}</span>
              </CommandItem>
            )}
            {can('order.read') && (
              <CommandItem
                value={`quick-order-${trimmed}`}
                onSelect={() => onNavigate(`/star-admin/orders?query=${encodeURIComponent(trimmed)}`)}
              >
                <ShoppingCart className="h-4 w-4 shrink-0 text-[var(--a-primary-text)]" />
                <span>搜索订单：{trimmed}</span>
              </CommandItem>
            )}
          </CommandGroup>
        )}
      </CommandList>
      <div className="flex items-center justify-between border-t border-[var(--a-border)] bg-[var(--a-surface-subtle)] px-4 py-2 text-[11px] text-[var(--a-fg-subtle)]">
        <div className="flex items-center gap-3">
          <span>↑↓ 选择</span>
          <span>Enter 跳转</span>
          <span>⌘B 切换侧边栏</span>
          <span>Esc 关闭</span>
        </div>
        <span className="inline-flex items-center gap-1">
          <Activity className="h-3 w-3" /> Star Share Admin
        </span>
      </div>
    </CommandDialog>
  );
};
