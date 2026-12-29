import React from 'react';
import { Tooltip as RadixTooltip } from 'radix-ui';
import { cn } from '../lib/cn';

export const TooltipProvider = RadixTooltip.Provider;
export const Tooltip = RadixTooltip.Root;
export const TooltipTrigger = RadixTooltip.Trigger;

export const TooltipContent = React.forwardRef<
  React.ElementRef<typeof RadixTooltip.Content>,
  React.ComponentPropsWithoutRef<typeof RadixTooltip.Content>
>(({ className, sideOffset = 8, style, ...props }, ref) => (
  <RadixTooltip.Portal>
    <RadixTooltip.Content
      ref={ref}
      sideOffset={sideOffset}
      data-slot="tooltip-content"
      data-admin-v2-portal=""
      style={{
        backgroundColor: 'var(--a-tooltip-bg)',
        color: 'var(--a-tooltip-fg)',
        borderColor: 'var(--a-tooltip-border)',
        ...style,
      }}
      className={cn(
        'z-[1150] rounded-lg border px-2.5 py-1.5 text-xs font-semibold leading-none shadow-md select-none',
        className,
      )}
      {...props}
    />
  </RadixTooltip.Portal>
));
TooltipContent.displayName = 'TooltipContent';

export const SimpleTooltip: React.FC<{
  content: React.ReactNode;
  side?: 'top' | 'right' | 'bottom' | 'left';
  children: React.ReactNode;
}> = ({ content, side = 'right', children }) => (
  <Tooltip>
    <TooltipTrigger asChild>
      {React.isValidElement(children) ? children : <span>{children}</span>}
    </TooltipTrigger>
    <TooltipContent side={side}>{content}</TooltipContent>
  </Tooltip>
);
