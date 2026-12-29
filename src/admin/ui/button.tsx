import React from 'react';
import { Slot as RadixSlot } from 'radix-ui';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../lib/cn';
import { VeynodeSpinner } from './spinner';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg text-[13.5px] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--a-primary)] focus-visible:ring-offset-1 focus-visible:ring-offset-[var(--a-surface)] disabled:pointer-events-none disabled:opacity-50 select-none cursor-pointer',
  {
    variants: {
      variant: {
        primary:
          'bg-[var(--a-primary)] text-[var(--a-primary-fg)] hover:bg-[var(--a-primary-hover)] shadow-xs',
        secondary:
          'bg-[var(--a-surface-subtle)] text-[var(--a-fg)] border border-[var(--a-border)] hover:bg-[var(--a-surface-hover)] hover:border-[var(--a-border-strong)]',
        outline:
          'bg-[var(--a-surface)] text-[var(--a-fg)] border border-[var(--a-border)] hover:bg-[var(--a-surface-subtle)] hover:border-[var(--a-border-strong)]',
        ghost:
          'bg-transparent text-[var(--a-fg-muted)] hover:bg-[var(--a-surface-hover)] hover:text-[var(--a-fg)]',
        danger:
          'bg-[var(--a-danger-solid)] text-[var(--a-danger-fg)] hover:bg-[var(--a-danger-hover)]',
        dangerSoft:
          'bg-[var(--a-danger-soft)] text-[var(--a-danger)] border border-[var(--a-danger-border)] hover:opacity-90',
        warningSoft:
          'bg-[var(--a-warning-soft)] text-[var(--a-warning)] border border-[var(--a-warning-border)] hover:opacity-90',
      },
      size: {
        xs: 'h-7 px-2.5 text-xs rounded-md',
        sm: 'h-[var(--a-control-h,34px)] px-3 text-[13.5px]',
        md: 'h-9 px-3.5 text-sm',
        icon: 'h-[var(--a-control-h,34px)] w-[var(--a-control-h,34px)] p-0',
        iconSm: 'h-7 w-7 p-0 rounded-md',
      },
    },
    defaultVariants: {
      variant: 'outline',
      size: 'sm',
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  loading?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, loading = false, disabled, children, type = 'button', ...props }, ref) => {
    const mergedClass = cn(buttonVariants({ variant, size }), className);
    if (asChild) {
      return (
        <RadixSlot.Root ref={ref} data-slot="button" className={mergedClass} {...props}>
          {children}
        </RadixSlot.Root>
      );
    }
    return (
      <button
        ref={ref}
        data-slot="button"
        type={type}
        disabled={disabled || loading}
        className={mergedClass}
        {...props}
      >
        {loading && <VeynodeSpinner className="h-3.5 w-3.5" aria-hidden="true" />}
        {children}
      </button>
    );
  },
);
Button.displayName = 'Button';

export { buttonVariants };
