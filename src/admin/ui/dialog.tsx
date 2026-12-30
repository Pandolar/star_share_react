import React from 'react';
import { Dialog as RadixDialog } from 'radix-ui';
import { X } from 'lucide-react';
import i18n from '../../i18n';
import { cn } from '../lib/cn';

export const Dialog = RadixDialog.Root;
export const DialogTrigger = RadixDialog.Trigger;
export const DialogClose = RadixDialog.Close;

const sizeClasses = {
  sm: 'max-w-md',
  md: 'max-w-lg',
  lg: 'max-w-2xl',
  xl: 'max-w-4xl',
  wide: 'h-[92dvh] max-h-[92dvh] w-[calc(100vw-2rem)] max-w-[1520px]',
  full: 'inset-0 h-dvh max-h-dvh w-screen max-w-none rounded-none border-0',
} as const;

export interface DialogContentProps extends React.ComponentPropsWithoutRef<typeof RadixDialog.Content> {
  size?: keyof typeof sizeClasses;
  hideClose?: boolean;
}

export const DialogContent = React.forwardRef<
  React.ElementRef<typeof RadixDialog.Content>,
  DialogContentProps
>(({ className, children, size = 'md', hideClose = false, ...props }, ref) => (
  <RadixDialog.Portal>
    <RadixDialog.Overlay
      data-slot="dialog-overlay"
      data-admin-v2-portal=""
      className="fixed inset-0 z-[1000] bg-[var(--a-backdrop)] backdrop-blur-[2px]"
    />
    <RadixDialog.Content
      ref={ref}
      data-slot="dialog-content"
      data-admin-v2-portal=""
      className={cn(
        'fixed z-[1010] flex flex-col overflow-hidden bg-[var(--a-surface)] text-[var(--a-fg)] focus:outline-none',
        size === 'full'
          ? 'inset-0 h-dvh max-h-dvh w-screen max-w-none rounded-none border-0'
          : 'left-1/2 top-1/2 max-h-[90dvh] w-[calc(100vw-1rem)] -translate-x-1/2 -translate-y-1/2 rounded-xl border border-[var(--a-border)] shadow-[var(--a-shadow-float)] sm:max-h-[86vh] sm:w-[calc(100vw-2rem)]',
        size !== 'full' && sizeClasses[size],
        className,
      )}
      {...props}
    >
      {children}
      {!hideClose && (
        <RadixDialog.Close
          aria-label={i18n.language?.startsWith('zh') ? '关闭弹窗' : 'Close dialog'}
          className="absolute right-3.5 top-3.5 inline-flex h-7 w-7 items-center justify-center rounded-md text-[var(--a-fg-muted)] transition-colors hover:bg-[var(--a-surface-hover)] hover:text-[var(--a-fg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--a-primary)]"
        >
          <X className="h-4 w-4" />
        </RadixDialog.Close>
      )}
    </RadixDialog.Content>
  </RadixDialog.Portal>
));
DialogContent.displayName = 'DialogContent';

export const DialogHeader: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({ className, ...props }) => (
  <div
    className={cn('flex flex-col gap-1 border-b border-[var(--a-border)] py-3.5 pl-4 pr-12 sm:py-4 sm:pl-5 sm:pr-12', className)}
    {...props}
  />
);

export const DialogTitle = React.forwardRef<
  React.ElementRef<typeof RadixDialog.Title>,
  React.ComponentPropsWithoutRef<typeof RadixDialog.Title>
>(({ className, ...props }, ref) => (
  <RadixDialog.Title
    ref={ref}
    className={cn('text-[16px] font-bold leading-6 tracking-[-0.01em] text-[var(--a-fg)]', className)}
    {...props}
  />
));
DialogTitle.displayName = 'DialogTitle';

export const DialogDescription = React.forwardRef<
  React.ElementRef<typeof RadixDialog.Description>,
  React.ComponentPropsWithoutRef<typeof RadixDialog.Description>
>(({ className, ...props }, ref) => (
  <RadixDialog.Description
    ref={ref}
    className={cn('text-xs leading-5 text-[var(--a-fg-muted)]', className)}
    {...props}
  />
));
DialogDescription.displayName = 'DialogDescription';

export const DialogBody: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({ className, ...props }) => (
  <div className={cn('flex-1 overflow-y-auto px-4 py-3.5 sm:px-5 sm:py-4', className)} {...props} />
);

export const DialogFooter: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({ className, ...props }) => (
  <div
    className={cn(
      'flex flex-wrap items-center justify-end gap-2 border-t border-[var(--a-border)] bg-[var(--a-surface-subtle)] px-4 py-3 sm:px-5',
      className,
    )}
    {...props}
  />
);
