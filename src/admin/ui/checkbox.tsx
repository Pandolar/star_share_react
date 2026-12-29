import React from 'react';
import { Checkbox as RadixCheckbox } from 'radix-ui';
import { Check } from 'lucide-react';
import { cn } from '../lib/cn';

export const Checkbox = React.forwardRef<
  React.ElementRef<typeof RadixCheckbox.Root>,
  React.ComponentPropsWithoutRef<typeof RadixCheckbox.Root>
>(({ className, ...props }, ref) => (
  <RadixCheckbox.Root
    ref={ref}
    data-slot="checkbox"
    className={cn(
      'peer inline-flex h-4 w-4 shrink-0 cursor-pointer items-center justify-center rounded-[5px] border border-[var(--a-border-strong)] bg-[var(--a-surface)] text-[var(--a-primary-fg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--a-primary)] focus-visible:ring-offset-1 focus-visible:ring-offset-[var(--a-surface)] disabled:cursor-not-allowed disabled:opacity-50 data-[state=checked]:border-[var(--a-primary)] data-[state=checked]:bg-[var(--a-primary)]',
      className,
    )}
    {...props}
  >
    <RadixCheckbox.Indicator data-slot="checkbox-indicator" className="flex items-center justify-center">
      <Check className="h-3 w-3 stroke-[2.75]" />
    </RadixCheckbox.Indicator>
  </RadixCheckbox.Root>
));
Checkbox.displayName = 'Checkbox';
