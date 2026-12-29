import React from 'react';
import { Loader2 } from 'lucide-react';
import { cn } from '../lib/cn';
import './veynode-loading.css';

/**
 * Veynode-exact blooming 6-frame geometric star (packages/ui/src/primitives/trace.tsx).
 * Rendered as a single horizontal 600% sprite strip stepped purely via GPU transform: translateX
 * so Chromium/Safari never repaint SVG paths frame-by-frame.
 */
const STARS = [
  [1, 0, 3, 0],
  [4, 3.2, 1.8, 0],
  [8, 4.8, 1.5, 0],
  [6, 5.8, 1.8, 0],
  [6, 6.6, 1.9, 30],
  [6, 6.4, 2.7, 30],
] as const;
const STAR_SIZE = 16;

export interface VeynodeSparkProps extends React.HTMLAttributes<HTMLSpanElement> {
  /** Pixel size of the star frame (default 16). */
  size?: number;
  running?: boolean;
}

export const VeynodeSpark: React.FC<VeynodeSparkProps> = ({
  size = 16,
  running = true,
  className,
  style,
  ...props
}) => (
  <span
    data-slot="trace-spark"
    data-running={running ? 'true' : undefined}
    aria-hidden="true"
    style={{ width: size, height: size, ...style }}
    className={cn('inline-block shrink-0 overflow-hidden text-[var(--a-primary-text)]', className)}
    ref={(el) => {
      if (!running || !el) return;
      try {
        el.parentElement?.getAnimations?.({ subtree: true }).forEach((anim) => {
          if (
            typeof CSSAnimation !== 'undefined' &&
            anim instanceof CSSAnimation &&
            /^(veynode-spark|veynode-shimmer)$/.test(anim.animationName) &&
            anim.playState !== 'paused'
          ) {
            anim.startTime = 0;
          }
        });
      } catch {
        /* ignore browsers without getAnimations */
      }
    }}
    {...props}
  >
    <span className="veynode-spark-strip">
      <svg
        viewBox={`0 0 ${STARS.length * STAR_SIZE} ${STAR_SIZE}`}
        stroke="currentColor"
        strokeLinecap="round"
        fill="none"
        className="block w-full"
      >
        {STARS.map(([rays, reach, width, turn], i) => (
          <path
            key={i}
            strokeWidth={width}
            d={Array.from({ length: rays }, (_, ray) => {
              const angle = ((ray / rays) * 360 + turn - 90) * (Math.PI / 180);
              const to = [Math.cos(angle) * reach, Math.sin(angle) * reach].map((n) => n.toFixed(2));
              return `M${(i + 0.5) * STAR_SIZE} ${STAR_SIZE / 2}l${to.join(' ')}`;
            }).join('')}
          />
        ))}
      </svg>
    </span>
  </span>
);

/**
 * Veynode-exact GPU-friendly spinner (packages/ui/src/primitives/spinner.tsx).
 * Rotates the outer box rather than the SVG element itself to avoid per-frame SVG rasterization.
 */
export const VeynodeSpinner: React.FC<React.HTMLAttributes<HTMLSpanElement>> = ({
  className,
  ...props
}) => (
  <span
    data-slot="spinner"
    role="status"
    aria-label="加载中"
    className={cn('inline-block size-4 shrink-0 animate-spin', className)}
    {...props}
  >
    <Loader2 className="size-full" aria-hidden="true" />
  </span>
);

export interface VeynodeLoadingLineProps extends React.HTMLAttributes<HTMLSpanElement> {
  label?: string;
  sparkSize?: number;
}

/**
 * Veynode-exact running trace line: blooming TraceSpark + GPU-composited "slide-to-unlock" shimmer sweep.
 */
export const VeynodeLoadingLine: React.FC<VeynodeLoadingLineProps> = ({
  label = '正在加载…',
  sparkSize = 16,
  className,
  ...props
}) => (
  <span
    data-slot="trace-line"
    data-status="running"
    role="status"
    aria-live="polite"
    className={cn('inline-flex items-center gap-2 text-[13px] font-medium', className)}
    {...props}
  >
    <VeynodeSpark size={sparkSize} />
    <span data-slot="trace-title">{label}</span>
  </span>
);
