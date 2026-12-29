import React from 'react';
import { Popover as RadixPopover } from 'radix-ui';
import { cn } from '../lib/cn';

export const Popover = RadixPopover.Root;
export const PopoverTrigger = RadixPopover.Trigger;
export const PopoverClose = RadixPopover.Close;

export const PopoverContent = React.forwardRef<
  React.ElementRef<typeof RadixPopover.Content>,
  React.ComponentPropsWithoutRef<typeof RadixPopover.Content>
>(({ className, align = 'end', sideOffset = 6, ...props }, ref) => (
  <RadixPopover.Portal>
    <RadixPopover.Content
      ref={ref}
      align={align}
      sideOffset={sideOffset}
      data-slot="popover-content"
      data-admin-v2-portal=""
      className={cn(
        'z-[1050] w-80 rounded-xl border border-[var(--a-border)] bg-[var(--a-surface)] p-4 text-[var(--a-fg)] shadow-[var(--a-shadow-float)] outline-none',
        className,
      )}
      {...props}
    />
  </RadixPopover.Portal>
));
PopoverContent.displayName = 'PopoverContent';
