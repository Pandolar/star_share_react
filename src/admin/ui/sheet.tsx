import React from 'react';
import { Dialog as RadixDialog } from 'radix-ui';
import { X } from 'lucide-react';
import i18n from '../../i18n';
import { cn } from '../lib/cn';

export const Sheet = RadixDialog.Root;
export const SheetTrigger = RadixDialog.Trigger;
export const SheetClose = RadixDialog.Close;

export interface SheetContentProps extends React.ComponentPropsWithoutRef<typeof RadixDialog.Content> {
  side?: 'right' | 'left';
  widthClassName?: string;
}

export const SheetContent = React.forwardRef<
  React.ElementRef<typeof RadixDialog.Content>,
  SheetContentProps
>(({ className, children, side = 'right', widthClassName = 'w-full max-w-[680px]', ...props }, ref) => (
  <RadixDialog.Portal>
    <RadixDialog.Overlay
      data-slot="sheet-overlay"
      data-admin-v2-portal=""
      className="fixed inset-0 z-[1000] bg-[var(--a-backdrop)] backdrop-blur-[2px]"
    />
    <RadixDialog.Content
      ref={ref}
      data-slot="sheet-content"
      data-side={side}
      data-admin-v2-portal=""
      className={cn(
        'fixed inset-y-0 z-[1010] flex h-full flex-col border-[var(--a-border)] bg-[var(--a-surface)] text-[var(--a-fg)] shadow-[var(--a-shadow-float)] focus:outline-none',
        side === 'right' ? 'right-0 border-l' : 'left-0 border-r',
        widthClassName,
        className,
      )}
      {...props}
    >
      {children}
      <RadixDialog.Close
        aria-label={i18n.language?.startsWith('zh') ? '关闭抽屉' : 'Close drawer'}
        className="absolute right-4 top-3.5 inline-flex h-7 w-7 items-center justify-center rounded-md text-[var(--a-fg-muted)] transition-colors hover:bg-[var(--a-surface-hover)] hover:text-[var(--a-fg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--a-primary)]"
      >
        <X className="h-4 w-4" />
      </RadixDialog.Close>
    </RadixDialog.Content>
  </RadixDialog.Portal>
));
SheetContent.displayName = 'SheetContent';

export const SheetHeader: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({ className, ...props }) => (
  <div
    className={cn('flex flex-col gap-1 border-b border-[var(--a-border)] py-3.5 pl-4 pr-12 sm:py-4 sm:pl-6 sm:pr-12', className)}
    {...props}
  />
);

export const SheetTitle = React.forwardRef<
  React.ElementRef<typeof RadixDialog.Title>,
  React.ComponentPropsWithoutRef<typeof RadixDialog.Title>
>(({ className, ...props }, ref) => (
  <RadixDialog.Title
    ref={ref}
    className={cn('text-[16px] font-bold leading-6 tracking-[-0.01em] text-[var(--a-fg)]', className)}
    {...props}
  />
));
SheetTitle.displayName = 'SheetTitle';

export const SheetDescription = React.forwardRef<
  React.ElementRef<typeof RadixDialog.Description>,
  React.ComponentPropsWithoutRef<typeof RadixDialog.Description>
>(({ className, ...props }, ref) => (
  <RadixDialog.Description
    ref={ref}
    className={cn('text-xs leading-5 text-[var(--a-fg-muted)]', className)}
    {...props}
  />
));
SheetDescription.displayName = 'SheetDescription';

export const SheetBody: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({ className, ...props }) => (
  <div className={cn('flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5', className)} {...props} />
);

export const SheetFooter: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({ className, ...props }) => (
  <div
    className={cn(
      'flex flex-wrap items-center justify-end gap-2 border-t border-[var(--a-border)] bg-[var(--a-surface-subtle)] px-4 py-3 sm:px-6 sm:py-3.5',
      className,
    )}
    {...props}
  />
);
