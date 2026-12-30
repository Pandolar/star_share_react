/**
 * 退出登录确认弹窗组件（Radix Dialog + Veynode UI，零 HeroUI）
 */
import React from 'react';
import { useTranslation } from 'react-i18next';
import { LogOut, AlertTriangle } from 'lucide-react';
import {
  Button,
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../admin/ui';

interface LogoutConfirmModalProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
}

export const LogoutConfirmModal: React.FC<LogoutConfirmModalProps> = ({
  isOpen,
  onOpenChange,
  onConfirm,
}) => {
  const { t } = useTranslation('common', { keyPrefix: 'logoutModal' });

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent size="sm" hideClose={false}>
        <DialogHeader className="flex-col items-center border-b border-[var(--a-border)] px-11 pb-4 text-center sm:px-12">
          <div className="mb-2 flex h-11 w-11 items-center justify-center rounded-full bg-[var(--a-warning-soft)] text-[var(--a-warning)]">
            <AlertTriangle className="h-5 w-5" />
          </div>
          <DialogTitle className="text-[16px] font-semibold text-[var(--a-fg)]">
            {t('title')}
          </DialogTitle>
        </DialogHeader>

        <DialogBody className="space-y-2 text-center">
          <p className="text-[14px] font-medium text-[var(--a-fg)]">{t('confirm')}</p>
          <p className="text-[13px] leading-relaxed text-[var(--a-fg-muted)]">{t('description')}</p>
        </DialogBody>

        <DialogFooter className="justify-center gap-2.5">
          <Button
            variant="secondary"
            size="md"
            className="min-w-[100px]"
            onClick={() => onOpenChange(false)}
          >
            {t('cancel')}
          </Button>
          <Button
            variant="danger"
            size="md"
            className="min-w-[104px]"
            onClick={() => {
              onConfirm();
              onOpenChange(false);
            }}
          >
            <LogOut className="h-4 w-4" />
            {t('logout')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}; 