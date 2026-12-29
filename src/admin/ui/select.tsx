import React from 'react';
import { Select as RadixSelect } from 'radix-ui';
import { Check, ChevronDown } from 'lucide-react';
import { cn } from '../lib/cn';

export const Select = RadixSelect.Root;
export const SelectValue = RadixSelect.Value;

export const SelectTrigger = React.forwardRef<
  React.ElementRef<typeof RadixSelect.Trigger>,
  React.ComponentPropsWithoutRef<typeof RadixSelect.Trigger>
>(({ className, children, ...props }, ref) => (
  <RadixSelect.Trigger
    ref={ref}
    data-slot="select-trigger"
    className={cn(
      'inline-flex h-[var(--a-control-h,34px)] w-full items-center justify-between gap-2 whitespace-nowrap rounded-lg border border-[var(--a-input-border)] bg-[var(--a-input-bg)] px-2.5 text-[13.5px] font-medium text-[var(--a-fg)] hover:border-[var(--a-input-border-hover)] focus:border-[var(--a-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--a-primary-ring)] disabled:cursor-not-allowed disabled:opacity-50 data-[placeholder]:text-[var(--a-fg-subtle)]',
      className,
    )}
    {...props}
  >
    <span className="truncate">{children}</span>
    <RadixSelect.Icon asChild>
      <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[var(--a-fg-muted)]" />
    </RadixSelect.Icon>
  </RadixSelect.Trigger>
));
SelectTrigger.displayName = 'SelectTrigger';

export const SelectContent = React.forwardRef<
  React.ElementRef<typeof RadixSelect.Content>,
  React.ComponentPropsWithoutRef<typeof RadixSelect.Content>
>(({ className, children, position = 'popper', sideOffset = 5, ...props }, ref) => (
  <RadixSelect.Portal>
    <RadixSelect.Content
      ref={ref}
      position={position}
      sideOffset={sideOffset}
      data-slot="select-content"
      data-admin-v2-portal=""
      className={cn(
        'z-[1060] max-h-72 min-w-[var(--radix-select-trigger-width)] overflow-hidden rounded-xl border border-[var(--a-border)] bg-[var(--a-surface)] p-1 text-[var(--a-fg)] shadow-[var(--a-shadow-float)]',
        className,
      )}
      {...props}
    >
      <RadixSelect.Viewport className="max-h-68 overflow-y-auto">{children}</RadixSelect.Viewport>
    </RadixSelect.Content>
  </RadixSelect.Portal>
));
SelectContent.displayName = 'SelectContent';

export const SelectItem = React.forwardRef<
  React.ElementRef<typeof RadixSelect.Item>,
  React.ComponentPropsWithoutRef<typeof RadixSelect.Item>
>(({ className, children, ...props }, ref) => (
  <RadixSelect.Item
    ref={ref}
    className={cn(
      'relative flex cursor-pointer select-none items-center rounded-lg py-1.5 pl-7 pr-2.5 text-[13.5px] font-medium text-[var(--a-fg)] outline-none transition-colors data-[disabled]:pointer-events-none data-[disabled]:opacity-40 data-[highlighted]:bg-[var(--a-surface-hover)]',
      className,
    )}
    {...props}
  >
    <span className="absolute left-2 flex h-3.5 w-3.5 items-center justify-center text-[var(--a-primary-text)]">
      <RadixSelect.ItemIndicator>
        <Check className="h-3.5 w-3.5" />
      </RadixSelect.ItemIndicator>
    </span>
    <RadixSelect.ItemText>{children}</RadixSelect.ItemText>
  </RadixSelect.Item>
));
SelectItem.displayName = 'SelectItem';
