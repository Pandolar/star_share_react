import React, { useState } from 'react';
import { AlertDialog as RadixAlertDialog } from 'radix-ui';
import { AlertTriangle } from 'lucide-react';
import { Button } from './button';

export interface ConfirmRequest {
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  onConfirm: () => void | Promise<void>;
}

export const ConfirmDialog: React.FC<{
  request: ConfirmRequest | null;
  onClose: () => void;
}> = ({ request, onClose }) => {
  const [busy, setBusy] = useState(false);

  const handleOpenChange = (open: boolean) => {
    if (!open && !busy) onClose();
  };

  const handleConfirm = async () => {
    if (!request || busy) return;
    setBusy(true);
    try {
      await request.onConfirm();
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <RadixAlertDialog.Root open={Boolean(request)} onOpenChange={handleOpenChange}>
      <RadixAlertDialog.Portal>
        <RadixAlertDialog.Overlay
          data-slot="alert-dialog-overlay"
          data-admin-v2-portal=""
          className="fixed inset-0 z-[1100] bg-[var(--a-backdrop)] backdrop-blur-[2px]"
        />
        <RadixAlertDialog.Content
          data-slot="alert-dialog-content"
          data-admin-v2-portal=""
          className="fixed left-1/2 top-1/2 z-[1110] w-[calc(100vw-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-xl border border-[var(--a-border)] bg-[var(--a-surface)] text-[var(--a-fg)] shadow-[var(--a-shadow-float)] focus:outline-none"
        >
          <div className="px-5 py-4">
            <div className="flex items-start gap-3">
              <span
                className={`mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                  request?.danger
                    ? 'bg-[var(--a-danger-soft)] text-[var(--a-danger)]'
                    : 'bg-[var(--a-warning-soft)] text-[var(--a-warning)]'
                }`}
              >
                <AlertTriangle className="h-4 w-4" />
              </span>
              <div className="min-w-0 flex-1">
                <RadixAlertDialog.Title className="text-[15px] font-semibold text-[var(--a-fg)]">
                  {request?.title || '确认操作'}
                </RadixAlertDialog.Title>
                <RadixAlertDialog.Description className="mt-1.5 whitespace-pre-wrap text-[13px] leading-relaxed text-[var(--a-fg-muted)]">
                  {request?.description}
                </RadixAlertDialog.Description>
              </div>
            </div>
          </div>
          <div className="flex items-center justify-end gap-2 border-t border-[var(--a-border)] bg-[var(--a-surface-subtle)] px-5 py-3">
            <Button variant="ghost" disabled={busy} onClick={() => !busy && onClose()}>
              {request?.cancelLabel || '取消'}
            </Button>
            <Button
              variant={request?.danger ? 'danger' : 'primary'}
              loading={busy}
              onClick={() => void handleConfirm()}
            >
              {request?.confirmLabel || '确认'}
            </Button>
          </div>
        </RadixAlertDialog.Content>
      </RadixAlertDialog.Portal>
    </RadixAlertDialog.Root>
  );
};
