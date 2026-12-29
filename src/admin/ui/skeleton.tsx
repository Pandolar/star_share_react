import React from 'react';
import { cn } from '../lib/cn';

/**
 * NiceClaw-inspired directional shimmer skeleton block.
 * Smooth horizontal highlight sweep (1.5s ease-in-out) with prefers-reduced-motion support.
 */
export const Skeleton: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({
  className,
  ...props
}) => <div aria-hidden="true" className={cn('a-skeleton', className)} {...props} />;
