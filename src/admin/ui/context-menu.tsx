import React from 'react';
import { ContextMenu as RadixContextMenu } from 'radix-ui';
import { cn } from '../lib/cn';

export const ContextMenu = RadixContextMenu.Root;
export const ContextMenuTrigger = RadixContextMenu.Trigger;
export const ContextMenuGroup = RadixContextMenu.Group;

export const ContextMenuContent = React.forwardRef<
  React.ElementRef<typeof RadixContextMenu.Content>,
  React.ComponentPropsWithoutRef<typeof RadixContextMenu.Content>
>(({ className, ...props }, ref) => (
  <RadixContextMenu.Portal>
    <RadixContextMenu.Content
      ref={ref}
      data-slot="context-menu-content"
      data-admin-v2-portal=""
      className={cn(
        'a-anim-pop z-[1120] min-w-[172px] overflow-hidden rounded-xl border border-[var(--a-border)] bg-[var(--a-surface-elevated)] p-1 text-[var(--a-fg)] shadow-[var(--a-shadow-float)]',
        className,
      )}
      {...props}
    />
  </RadixContextMenu.Portal>
));
ContextMenuContent.displayName = 'ContextMenuContent';

export interface ContextMenuItemProps
  extends React.ComponentPropsWithoutRef<typeof RadixContextMenu.Item> {
  danger?: boolean;
}

export const ContextMenuItem = React.forwardRef<
  React.ElementRef<typeof RadixContextMenu.Item>,
  ContextMenuItemProps
>(({ className, danger, ...props }, ref) => (
  <RadixContextMenu.Item
    ref={ref}
    className={cn(
      'relative flex cursor-pointer select-none items-center gap-2 rounded-lg px-2.5 py-1.5 text-[13px] outline-none transition-colors data-[disabled]:pointer-events-none data-[disabled]:opacity-40',
      danger
        ? 'text-[var(--a-danger)] data-[highlighted]:bg-[var(--a-danger-soft)]'
        : 'text-[var(--a-fg)] data-[highlighted]:bg-[var(--a-surface-hover)]',
      className,
    )}
    {...props}
  />
));
ContextMenuItem.displayName = 'ContextMenuItem';

export const ContextMenuSeparator = React.forwardRef<
  React.ElementRef<typeof RadixContextMenu.Separator>,
  React.ComponentPropsWithoutRef<typeof RadixContextMenu.Separator>
>(({ className, ...props }, ref) => (
  <RadixContextMenu.Separator
    ref={ref}
    className={cn('-mx-1 my-1 h-px bg-[var(--a-border)]', className)}
    {...props}
  />
));
ContextMenuSeparator.displayName = 'ContextMenuSeparator';

export const ContextMenuLabel = React.forwardRef<
  React.ElementRef<typeof RadixContextMenu.Label>,
  React.ComponentPropsWithoutRef<typeof RadixContextMenu.Label>
>(({ className, ...props }, ref) => (
  <RadixContextMenu.Label
    ref={ref}
    className={cn(
      'px-2.5 py-1 text-[11px] font-medium uppercase tracking-wider text-[var(--a-fg-subtle)]',
      className,
    )}
    {...props}
  />
));
ContextMenuLabel.displayName = 'ContextMenuLabel';
