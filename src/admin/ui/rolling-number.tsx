import React, { useEffect, useMemo, useRef, useState } from 'react';
import { cn } from '../lib/cn';

const DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9] as const;

const prefersReducedMotion = (): boolean =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

interface ParsedNumericText {
  prefix: string;
  integerPart: string;
  decimalPart: string; // includes leading "."
  suffix: string;
  hasDigits: boolean;
}

/**
 * Parses formatted financial/KPI strings such as:
 *   "¥9,025.08", "$141.02", "64", "45.7%", "250 ms", "62.74 s", "-12.5%"
 * into prefix, integer digits (with commas), optional decimal segment, and suffix.
 */
function parseNumericText(raw: string): ParsedNumericText {
  const match = raw.match(/^([^0-9+-]*[+-]?)(\d[\d,]*)(\.\d+)?(.*)$/);
  if (!match) {
    return { prefix: '', integerPart: raw, decimalPart: '', suffix: '', hasDigits: false };
  }
  return {
    prefix: match[1] || '',
    integerPart: match[2] || '',
    decimalPart: match[3] || '',
    suffix: match[4] || '',
    hasDigits: true,
  };
}

interface DigitReelProps {
  digit: number;
  animate: boolean;
  animateOnMount: boolean;
  delayMs?: number;
}

const DigitReel: React.FC<DigitReelProps> = ({ digit, animate, animateOnMount, delayMs = 0 }) => {
  const [shown, setShown] = useState<number>(() => (animate && animateOnMount ? 0 : digit));
  const mountedRef = useRef(false);

  useEffect(() => {
    if (!animate) {
      setShown(digit);
      mountedRef.current = true;
      return undefined;
    }
    if (!mountedRef.current) {
      mountedRef.current = true;
      if (animateOnMount) {
        const frame = window.requestAnimationFrame(() => setShown(digit));
        return () => window.cancelAnimationFrame(frame);
      }
      setShown(digit);
      return undefined;
    }
    setShown(digit);
    return undefined;
  }, [digit, animate, animateOnMount]);

  return (
    <span className="a-digit-reel" aria-hidden="true">
      <span
        className="a-digit-track"
        style={{
          transform: `translate3d(0, -${shown * 10}%, 0)`,
          transitionDelay: `${delayMs}ms`,
        }}
      >
        {DIGITS.map((d) => (
          <span key={d} className="a-digit-cell">
            {d}
          </span>
        ))}
      </span>
    </span>
  );
};

export interface RollingNumberProps {
  /** Pre-formatted numeric string (e.g. "¥9,025.08", "64", "45.7%", "250 ms") or number. */
  value: string | number;
  /** Subtle financial styling on currency symbol, decimals, and units (default true). */
  styledParts?: boolean;
  /** Whether to roll from 0 on initial mount (default false: only animate when value changes). */
  animateOnMount?: boolean;
  className?: string;
}

/**
 * CrychicUI `typography.Money` / `kit.Numeric` inspired rolling-digit numeric component:
 * - Only rolls vertically when digits actually change (zero animation when unchanged)
 * - Anchors digit keys from the right so growing/shrinking integer places stay smooth
 * - Styled currency symbol ("¥"), softened decimals (".08"), and crisp unit suffix
 * - Tabular numerals & reduced-motion support
 */
export const RollingNumber: React.FC<RollingNumberProps> = ({
  value,
  styledParts = true,
  animateOnMount = false,
  className,
}) => {
  const raw = typeof value === 'number' ? value.toLocaleString('zh-CN') : String(value);
  const parsed = useMemo(() => parseNumericText(raw), [raw]);
  const animate = !prefersReducedMotion();

  if (!parsed.hasDigits) {
    return <span className={cn('tabular-nums', className)}>{raw}</span>;
  }

  const isCurrencyPrefix = /^[¥$€£]/.test(parsed.prefix.trim());
  const intChars = parsed.integerPart.split('');
  const decChars = parsed.decimalPart.split('');
  const totalIntDigits = intChars.filter((c) => c >= '0' && c <= '9').length;

  // Build stable right-anchored keys for integer characters so adding a digit smoothly prepends
  let intDigitIndexFromRight = totalIntDigits;
  const intNodes = intChars.map((ch, idx) => {
    if (ch >= '0' && ch <= '9') {
      const place = intDigitIndexFromRight;
      intDigitIndexFromRight -= 1;
      const delay = Math.min(place - 1, 5) * 18;
      return <DigitReel key={`int-d-${place}`} digit={Number(ch)} animate={animate} animateOnMount={animateOnMount} delayMs={delay} />;
    }
    return (
      <span key={`int-sep-${intChars.length - idx}`} className="a-num-sep" aria-hidden="true">
        {ch}
      </span>
    );
  });

  const decNodes = decChars.map((ch, idx) => {
    if (ch >= '0' && ch <= '9') {
      return <DigitReel key={`dec-d-${idx}`} digit={Number(ch)} animate={animate} animateOnMount={animateOnMount} delayMs={idx * 14} />;
    }
    return (
      <span key={`dec-sep-${idx}`} className="a-num-sep" aria-hidden="true">
        {ch}
      </span>
    );
  });

  return (
    <span
      className={cn('a-rolling-num inline-flex items-baseline tabular-nums', className)}
      aria-label={raw}
    >
      <span className="sr-only">{raw}</span>
      {parsed.prefix && (
        <span
          aria-hidden="true"
          className={cn(
            styledParts && isCurrencyPrefix && 'mr-[0.1em] text-[0.76em] font-semibold opacity-80',
          )}
        >
          {parsed.prefix}
        </span>
      )}
      <span className="inline-flex items-baseline" aria-hidden="true">
        {intNodes}
      </span>
      {decNodes.length > 0 && (
        <span
          aria-hidden="true"
          className={cn(
            'inline-flex items-baseline',
            styledParts && (isCurrencyPrefix ? 'text-[0.78em] font-semibold opacity-75' : 'text-[0.88em] opacity-85'),
          )}
        >
          {decNodes}
        </span>
      )}
      {parsed.suffix && (
        <span
          aria-hidden="true"
          className={cn(
            styledParts &&
              (parsed.suffix.trimStart().startsWith('%')
                ? 'ml-[0.04em] text-[0.76em] font-semibold opacity-78'
                : 'ml-[0.22em] text-[0.74em] font-semibold opacity-78'),
          )}
        >
          {parsed.suffix.trimStart()}
        </span>
      )}
    </span>
  );
};
