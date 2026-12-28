import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Modal,
  ModalContent,
  ModalHeader,
  ModalBody,
  ModalFooter,
  Button,
  Input,
} from '@heroui/react';
import { motion } from 'framer-motion';
import { CheckCircle, AlertCircle } from 'lucide-react';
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
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size="md"
      scrollBehavior="inside"
      classNames={{
        base: 'max-h-[80vh]',
        body: 'py-6',
        footer: 'sticky bottom-0 bg-background border-t border-divider',
      }}
    >
      <ModalContent>
        <ModalHeader>
          <div>
            <h2 className="text-xl font-bold">{t('cdk.title')}</h2>
            <p className="text-sm text-default-500 mt-1">{t('cdk.subtitle')}</p>
          </div>
        </ModalHeader>
        <ModalBody>
          {status === 'success' ? (
            <div className="text-center space-y-4 py-4">
              <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring', duration: 0.6 }}>
                <CheckCircle className="w-16 h-16 mx-auto text-success" />
              </motion.div>
              <p className="text-success font-semibold">{message || t('cdk.success')}</p>
            </div>
          ) : (
            <div className="space-y-4">
              <Input
                label={t('cdk.label')}
                placeholder={t('cdk.placeholder')}
                value={cdkValue}
                onValueChange={setCdkValue}
                isDisabled={loading}
                isRequired
              />
              <UserAgreementConsent isSelected={agreementAccepted} onValueChange={setAgreementAccepted} />
              {status === 'failed' && (
                <div className="flex items-center gap-2 text-danger text-sm">
                  <AlertCircle className="w-4 h-4" />
                  <span>{message}</span>
                </div>
              )}
              <div className="flex md:hidden justify-end">
                <Button variant="light" size="sm" onPress={handleRedeem} isLoading={loading} isDisabled={isAgreementRequired && !agreementAccepted}>
                  {t('cdk.confirm')}
                </Button>
              </div>
            </div>
          )}
        </ModalBody>
        <ModalFooter>
          {status !== 'success' ? (
            <>
              <Button variant="light" onPress={onClose} isDisabled={loading}>
                {t('cdk.cancel')}
              </Button>
              <Button variant="light" onPress={handleRedeem} isLoading={loading} isDisabled={isAgreementRequired && !agreementAccepted}>
                {t('cdk.confirm')}
              </Button>
            </>
          ) : (
            <Button color="primary" onPress={onClose}>
              {t('cdk.close')}
            </Button>
          )}
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
};
