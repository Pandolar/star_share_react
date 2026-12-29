import React from 'react';
import { Command as CommandPrimitive } from 'cmdk';
import { Dialog as RadixDialog } from 'radix-ui';
import { Search, X } from 'lucide-react';
import { cn } from '../lib/cn';

export const CommandDialog: React.FC<{
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title?: string;
  children: React.ReactNode;
}> = ({ open, onOpenChange, title = '命令搜索', children }) => (
  <RadixDialog.Root open={open} onOpenChange={onOpenChange}>
    <RadixDialog.Portal>
      <RadixDialog.Overlay
        data-admin-v2-portal=""
        className="a-anim-fade fixed inset-0 z-[1080] bg-[var(--a-backdrop)] backdrop-blur-[2px]"
      />
      <RadixDialog.Content
        data-admin-v2-portal=""
        aria-label={title}
        className="a-anim-dialog fixed left-1/2 top-[22%] z-[1090] w-[calc(100vw-2rem)] max-w-xl -translate-x-1/2 -translate-y-0 overflow-hidden rounded-2xl border border-[var(--a-border)] bg-[var(--a-surface)] text-[var(--a-fg)] shadow-[var(--a-shadow-float)] focus:outline-none"
      >
        <RadixDialog.Title className="sr-only">{title}</RadixDialog.Title>
        <CommandPrimitive className="flex flex-col overflow-hidden" shouldFilter={false}>
          {children}
        </CommandPrimitive>
      </RadixDialog.Content>
    </RadixDialog.Portal>
  </RadixDialog.Root>
);

export const CommandInput: React.FC<{
  value: string;
  onValueChange: (val: string) => void;
  placeholder?: string;
  onClose?: () => void;
}> = ({ value, onValueChange, placeholder = '搜索功能、用户或订单…', onClose }) => (
  <div className="flex items-center gap-2.5 border-b border-[var(--a-border)] px-4 py-3">
    <Search className="h-4 w-4 shrink-0 text-[var(--a-fg-subtle)]" />
    <CommandPrimitive.Input
      value={value}
      onValueChange={onValueChange}
      placeholder={placeholder}
      autoComplete="off"
      spellCheck={false}
      autoFocus
      className="w-full bg-transparent text-sm text-[var(--a-fg)] placeholder:text-[var(--a-fg-subtle)] focus:outline-none"
    />
    {onClose && (
      <button
        type="button"
        onClick={onClose}
        aria-label="关闭命令面板"
        className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--a-fg-muted)] hover:bg-[var(--a-surface-hover)] hover:text-[var(--a-fg)]"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    )}
  </div>
);

export const CommandList: React.FC<{ className?: string; children: React.ReactNode }> = ({
  className,
  children,
}) => (
  <CommandPrimitive.List className={cn('max-h-[340px] overflow-y-auto p-2', className)}>
    {children}
  </CommandPrimitive.List>
);

export const CommandEmpty: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="py-8 text-center text-[13px] text-[var(--a-fg-muted)]">{children}</div>
);

export const CommandGroup: React.FC<{ heading?: string; children: React.ReactNode }> = ({
  heading,
  children,
}) => (
  <CommandPrimitive.Group
    heading={heading}
    className="overflow-hidden py-1 [&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:text-[var(--a-fg-subtle)]"
  >
    {children}
  </CommandPrimitive.Group>
);

export const CommandItem: React.FC<{
  value: string;
  onSelect: () => void;
  className?: string;
  children: React.ReactNode;
}> = ({ value, onSelect, className, children }) => (
  <CommandPrimitive.Item
    value={value}
    onSelect={onSelect}
    className={cn(
      'flex cursor-pointer select-none items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] text-[var(--a-fg)] outline-none transition-colors data-[selected=true]:bg-[var(--a-primary-soft)] data-[selected=true]:text-[var(--a-primary-text)]',
      className,
    )}
  >
    {children}
  </CommandPrimitive.Item>
);
