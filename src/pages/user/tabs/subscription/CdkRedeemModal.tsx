import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { motion } from 'framer-motion';
import { CheckCircle, AlertCircle } from 'lucide-react';
import {
  Button,
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  FieldLabel,
  Input,
} from '../../../../admin/ui';
import { exchangeUserApi } from '../../../../services/userApi';
import { celebrateSuccess } from '../../../../utils/confetti';
import { UserAgreementConsent, useUserAgreementRequirement } from '../../../../components/UserAgreementConsent';

interface CdkRedeemModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialCdk?: string;
}

export const CdkRedeemModal: React.FC<CdkRedeemModalProps> = ({ isOpen, onClose, initialCdk }) => {
  const { t } = useTranslation('user-sub');
  const [cdkValue, setCdkValue] = useState('');
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState<'idle' | 'success' | 'failed'>('idle');
  const [message, setMessage] = useState('');
  const [agreementAccepted, setAgreementAccepted] = useState(true);
  const { isRequired: isAgreementRequired } = useUserAgreementRequirement();

  useEffect(() => {
    if (isOpen) {
      setCdkValue(initialCdk || '');
      setStatus('idle');
      setMessage('');
      setLoading(false);
      setAgreementAccepted(true);
    }
  }, [isOpen, initialCdk]);

  useEffect(() => {
    if (status === 'success') celebrateSuccess();
  }, [status]);

  const handleRedeem = async () => {
    if (isAgreementRequired && !agreementAccepted) {
      setStatus('failed');
      setMessage(t('cdk.agreementRequired'));
      return;
    }
    const cdk = cdkValue.trim();
    if (!cdk) {
      setStatus('failed');
      setMessage(t('cdk.invalid'));
      return;
    }
    try {
      setLoading(true);
      setStatus('idle');
      setMessage('');
      const res = await exchangeUserApi.exchangeCdk(cdk);
      if (res.code === 20000) {
        setStatus('success');
        setMessage(t('cdk.successRefreshing'));
        setTimeout(() => window.location.reload(), 2500);
      } else {
        setStatus('failed');
        setMessage(res.msg || t('cdk.failed'));
      }
    } catch (err) {
      setStatus('failed');
      setMessage(err instanceof Error ? err.message : t('cdk.failedRetry'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent size="md" className="max-h-[80vh]">
        <DialogHeader>
          <DialogTitle>{t('cdk.title')}</DialogTitle>
          <DialogDescription>{t('cdk.subtitle')}</DialogDescription>
        </DialogHeader>
        <DialogBody className="py-5">
          {status === 'success' ? (
            <div className="space-y-4 py-4 text-center">
              <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring', duration: 0.6 }}>
                <CheckCircle className="mx-auto h-16 w-16 text-[var(--a-success)]" />
              </motion.div>
              <p className="font-semibold text-[var(--a-success)]">{message || t('cdk.success')}</p>
            </div>
          ) : (
            <div className="space-y-4">
              <div>
                <FieldLabel htmlFor="cdk-redeem-input" required>
                  {t('cdk.label')}
                </FieldLabel>
                <Input
                  id="cdk-redeem-input"
                  placeholder={t('cdk.placeholder')}
                  value={cdkValue}
                  onChange={(e) => setCdkValue(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !loading && !(isAgreementRequired && !agreementAccepted)) {
                      void handleRedeem();
                    }
                  }}
                  disabled={loading}
                  required
                />
              </div>
              <UserAgreementConsent isSelected={agreementAccepted} onValueChange={setAgreementAccepted} />
              {status === 'failed' && (
                <div className="flex items-center gap-2 rounded-lg border border-[var(--a-danger-border)] bg-[var(--a-danger-soft)] px-3 py-2 text-sm text-[var(--a-danger)]">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{message}</span>
                </div>
              )}
              <div className="flex justify-end md:hidden">
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => void handleRedeem()}
                  loading={loading}
                  disabled={isAgreementRequired && !agreementAccepted}
                >
                  {t('cdk.confirm')}
                </Button>
              </div>
            </div>
          )}
        </DialogBody>
        <DialogFooter>
          {status !== 'success' ? (
            <>
              <Button variant="ghost" onClick={onClose} disabled={loading}>
                {t('cdk.cancel')}
              </Button>
              <Button
                variant="primary"
                onClick={() => void handleRedeem()}
                loading={loading}
                disabled={isAgreementRequired && !agreementAccepted}
              >
                {t('cdk.confirm')}
              </Button>
            </>
          ) : (
            <Button variant="primary" onClick={onClose}>
              {t('cdk.close')}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
