import React from 'react';
import { cn } from '../../lib/cn';
import { FieldLabel } from '../../ui';

export const FormField: React.FC<{
  htmlFor?: string;
  label: string;
  required?: boolean;
  hint?: string;
  error?: string;
  className?: string;
  children: React.ReactNode;
}> = ({ htmlFor, label, required, hint, error, className, children }) => (
  <div className={cn('min-w-0', className)}>
    <FieldLabel htmlFor={htmlFor} required={required}>
      {label}
    </FieldLabel>
    {children}
    {error ? (
      <p role="alert" className="mt-1 text-[11px] text-[var(--a-danger)]">
        {error}
      </p>
    ) : hint ? (
      <p className="mt-1 text-[11px] text-[var(--a-fg-subtle)]">{hint}</p>
    ) : null}
  </div>
);
