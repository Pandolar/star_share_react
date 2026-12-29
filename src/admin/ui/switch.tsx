import React from 'react';
import { Switch as RadixSwitch } from 'radix-ui';
import { cn } from '../lib/cn';

export const Switch = React.forwardRef<
  React.ElementRef<typeof RadixSwitch.Root>,
  React.ComponentPropsWithoutRef<typeof RadixSwitch.Root>
>(({ className, ...props }, ref) => (
  <RadixSwitch.Root
    ref={ref}
    data-slot="switch"
    className={cn(
      'peer inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border border-transparent bg-[var(--a-border-strong)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--a-primary)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--a-surface)] disabled:cursor-not-allowed disabled:opacity-50 data-[state=checked]:bg-[var(--a-primary)]',
      className,
    )}
    {...props}
  >
    <RadixSwitch.Thumb
      data-slot="switch-thumb"
      className="pointer-events-none block h-4 w-4 translate-x-0.5 rounded-full bg-white shadow-xs data-[state=checked]:translate-x-[18px]"
    />
  </RadixSwitch.Root>
));
Switch.displayName = 'Switch';
