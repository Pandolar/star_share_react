import React from 'react';
import { cn } from '../lib/cn';

const SUPPORTS_TEXT_SECURITY =
  typeof CSS !== 'undefined' &&
  typeof CSS.supports === 'function' &&
  CSS.supports('-webkit-text-security', 'disc');

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  startIcon?: React.ReactNode;
  endIcon?: React.ReactNode;
  /**
   * Visually mask non-authentication secrets (API keys, webhook tokens, or initial
   * passwords created for other accounts) without letting Chromium's Password Manager
   * classify the page as a login form and hijack nearby search/config inputs.
   */
  masked?: boolean;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  (
    {
      className,
      startIcon,
      endIcon,
      masked = false,
      type = 'text',
      autoComplete,
      autoCorrect,
      autoCapitalize,
      spellCheck,
      ...props
    },
    ref,
  ) => {
    const useCssMask = masked && SUPPORTS_TEXT_SECURITY;
    const resolvedType = masked ? (useCssMask ? 'text' : 'password') : type;
    const resolvedAutoComplete =
      autoComplete ?? (resolvedType === 'password' ? 'new-password' : 'off');
    const secretGuardProps = masked
      ? {
          autoCorrect: autoCorrect ?? 'off',
          autoCapitalize: autoCapitalize ?? 'off',
          spellCheck: spellCheck ?? false,
          'data-1p-ignore': 'true',
          'data-lpignore': 'true',
          'data-bwignore': 'true',
        }
      : {
          autoCorrect,
          autoCapitalize,
          spellCheck,
        };

    if (startIcon || endIcon) {
      return (
        <div
          className={cn(
            'relative flex h-[var(--a-control-h,34px)] w-full items-center rounded-lg border border-[var(--a-input-border)] bg-[var(--a-input-bg)] transition-colors focus-within:border-[var(--a-primary)] focus-within:ring-2 focus-within:ring-[var(--a-primary-ring)] hover:border-[var(--a-input-border-hover)]',
            props.disabled && 'opacity-50 pointer-events-none',
            className,
          )}
        >
          {startIcon && (
            <span className="pointer-events-none flex items-center pl-2.5 text-[var(--a-fg-subtle)]">
              {startIcon}
            </span>
          )}
          <input
            ref={ref}
            type={resolvedType}
            autoComplete={resolvedAutoComplete}
            className={cn(
              'h-full w-full min-w-0 bg-transparent px-2.5 text-[13px] text-[var(--a-fg)] placeholder:text-[var(--a-fg-subtle)] focus:outline-none',
              startIcon && 'pl-2',
              endIcon && 'pr-2',
              useCssMask && 'a-input-secret',
            )}
            {...secretGuardProps}
            {...props}
          />
          {endIcon && (
            <span className="flex items-center pr-2 text-[var(--a-fg-subtle)]">{endIcon}</span>
          )}
        </div>
      );
    }

    return (
      <input
        ref={ref}
        type={resolvedType}
        autoComplete={resolvedAutoComplete}
        className={cn(
          'flex h-[var(--a-control-h,34px)] w-full rounded-lg border border-[var(--a-input-border)] bg-[var(--a-input-bg)] px-2.5 text-[13.5px] text-[var(--a-fg)] placeholder:text-[var(--a-fg-subtle)] transition-colors hover:border-[var(--a-input-border-hover)] focus:border-[var(--a-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--a-primary-ring)] disabled:cursor-not-allowed disabled:opacity-50',
          useCssMask && 'a-input-secret',
          className,
        )}
        {...secretGuardProps}
        {...props}
      />
    );
  },
);
Input.displayName = 'Input';

export type TextareaProps = React.TextareaHTMLAttributes<HTMLTextAreaElement>;

export const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, ...props }, ref) => (
    <textarea
      ref={ref}
      className={cn(
        'flex w-full rounded-lg border border-[var(--a-input-border)] bg-[var(--a-input-bg)] px-3 py-2 text-[13px] leading-relaxed text-[var(--a-fg)] placeholder:text-[var(--a-fg-subtle)] transition-colors hover:border-[var(--a-input-border-hover)] focus:border-[var(--a-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--a-primary-ring)] disabled:cursor-not-allowed disabled:opacity-50',
        className,
      )}
      {...props}
    />
  ),
);
Textarea.displayName = 'Textarea';

export const FieldLabel: React.FC<{
  htmlFor?: string;
  required?: boolean;
  children: React.ReactNode;
  className?: string;
}> = ({ htmlFor, required, children, className }) => (
  <label
    htmlFor={htmlFor}
    className={cn('block text-xs font-medium text-[var(--a-fg-muted)] mb-1.5', className)}
  >
    {children}
    {required && <span className="ml-0.5 text-[var(--a-danger)]">*</span>}
  </label>
);
