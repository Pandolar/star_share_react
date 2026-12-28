import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation, Trans } from 'react-i18next';
import {
  Alert,
  Button,
  Checkbox,
  Input,
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader,
} from '@heroui/react';
import { AlertCircle, Eye, EyeOff, Mail, Shield } from 'lucide-react';
import { toast } from '../../utils/toast';
import { userInfoApi } from '../../services/userApi';
import { getCookie } from '../../utils/cookies';

interface PrecheckBlocker {
  code: string;
  message: string;
}

interface PrecheckData {
  exists: boolean;
  can_takeover: boolean;
  email: string;
  ticket: string | null;
  target_masked?: string;
  blockers?: PrecheckBlocker[];
  target_summary?: {
    has_active_membership?: boolean;
    has_team?: boolean;
    historical_orders?: number;
  };
}

interface WechatEmailBindModalProps {
  isOpen: boolean;
  onSuccess: () => void;
  onUseEmailLogin?: () => void;
  onCancel?: () => void;
}

const EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
const MIN_PASSWORD_LENGTH = 8;

const useCountdown = () => {
  const [value, setValue] = useState(0);
  useEffect(() => {
    if (value <= 0) return undefined;
    const timer = window.setTimeout(() => setValue(value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [value]);
  return [value, setValue] as const;
};

export const WechatEmailBindModal: React.FC<WechatEmailBindModalProps> = ({
  isOpen,
  onSuccess,
  onUseEmailLogin,
  onCancel,
}) => {
  const { t } = useTranslation('auth');
  const [email, setEmail] = useState('');
  const [emailCode, setEmailCode] = useState('');
  const [password, setPassword] = useState('');
  const [passwordConfirm, setPasswordConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showPasswordConfirm, setShowPasswordConfirm] = useState(false);
  const [showCode, setShowCode] = useState(false);
  const [codeSent, setCodeSent] = useState(false);
  const [sendingCode, setSendingCode] = useState(false);
  const [countdown, setCountdown] = useCountdown();
  const [prechecking, setPrechecking] = useState(false);
  const [binding, setBinding] = useState(false);
  const [error, setError] = useState('');
  const [emailError, setEmailError] = useState('');
  const [precheck, setPrecheck] = useState<PrecheckData | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [confirmEmail, setConfirmEmail] = useState('');

  const blocked = Boolean(precheck && !precheck.can_takeover);
  const needsTakeoverConfirm = Boolean(precheck?.exists && precheck?.can_takeover);
  const readyForBind = Boolean(precheck?.can_takeover && precheck?.ticket);

  const canSubmit = useMemo(() => {
    if (!readyForBind || binding || prechecking) return false;
    if (!password.trim() || password.length < MIN_PASSWORD_LENGTH) return false;
    if (password !== passwordConfirm) return false;
    if (needsTakeoverConfirm) {
      if (!confirmed) return false;
      if (confirmEmail.trim().toLowerCase() !== precheck?.email?.toLowerCase()) return false;
    }
    return true;
  }, [binding, confirmEmail, confirmed, needsTakeoverConfirm, password, passwordConfirm, precheck?.email, prechecking, readyForBind]);

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    setEmailError('');
  }, [isOpen]);

  const resetPrecheck = () => {
    setPrecheck(null);
    setConfirmed(false);
    setConfirmEmail('');
    setError('');
  };

  const validateEmail = (): boolean => {
    const value = email.trim();
    if (!value) {
      setEmailError(t('bindModal.emailRequired'));
      return false;
    }
    if (!EMAIL_REGEX.test(value)) {
      setEmailError(t('bindModal.emailInvalid'));
      return false;
    }
    setEmailError('');
    return true;
  };

  const sendCode = async () => {
    if (!getCookie('xuserid') || !getCookie('xtoken')) {
      window.dispatchEvent(new CustomEvent('authFailure', { detail: { binding: true, message: t('bindModal.sessionExpired') } }));
      return;
    }
    if (!validateEmail() || sendingCode || countdown > 0) return;
    setSendingCode(true);
    setError('');
    resetPrecheck();
    try {
      const response = await userInfoApi.sendWechatBindEmailCode(email.trim().toLowerCase());
      if (response.code !== 20000) {
        setError(response.msg || t('bindModal.sendCodeFailed'));
        return;
      }
      setCodeSent(true);
      setCountdown(60);
      toast.success(t('bindModal.codeSent'));
    } catch (err) {
      setError(err instanceof Error ? err.message : t('bindModal.sendCodeNetworkError'));
    } finally {
      setSendingCode(false);
    }
  };

  const doPrecheck = async () => {
    if (!validateEmail()) return;
    if (!emailCode.trim()) {
      setError(t('bindModal.codeRequired'));
      return;
    }
    if (!/^\d+$/.test(emailCode.trim())) {
      setError(t('bindModal.codeDigitsOnly'));
      return;
    }
    setPrechecking(true);
    setError('');
    resetPrecheck();
    try {
      const response = await userInfoApi.precheckWechatBindEmail(email.trim().toLowerCase(), emailCode.trim());
      if (response.code !== 20000 || !response.data) {
        setError(response.msg || t('bindModal.precheckFailed'));
        return;
      }
      setPrecheck(response.data as PrecheckData);
      if (!response.data.can_takeover) {
        setError('');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('bindModal.precheckNetworkError'));
    } finally {
      setPrechecking(false);
    }
  };

  const bind = async () => {
    if (!precheck?.ticket || !canSubmit) return;
    setBinding(true);
    setError('');
    try {
      const response = await userInfoApi.bindWechatEmail({
        ticket: precheck.ticket,
        password: btoa(password.trim()),
        confirm_takeover: needsTakeoverConfirm,
        confirm_email: needsTakeoverConfirm ? confirmEmail.trim().toLowerCase() : undefined,
      });
      if (response.code !== 20000) {
        setError(response.msg || t('bindModal.bindFailed'));
        return;
      }
      toast.success(needsTakeoverConfirm ? t('bindModal.bindSuccessTakeover') : t('bindModal.bindSuccess'));
      onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('bindModal.bindNetworkError'));
    } finally {
      setBinding(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => undefined}
      isDismissable={false}
      hideCloseButton
      placement="center"
      size="lg"
      scrollBehavior="inside"
    >
      <ModalContent>
        <ModalHeader className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <Shield size={20} className="text-primary" />
            <span>{t('bindModal.title')}</span>
          </div>
          <p className="text-sm font-normal text-default-500">
            {onCancel ? t('bindModal.subtitleChat') : t('bindModal.subtitleAccount')}
          </p>
        </ModalHeader>
        <ModalBody>
          <div className="space-y-4">
            <div className="rounded-lg border border-primary/20 bg-primary/10 p-3">
              <div className="flex items-start gap-2">
                <AlertCircle size={16} className="mt-0.5 flex-shrink-0 text-primary" />
                <p className="text-sm text-primary">
                  {t('bindModal.securityNotice')}
                </p>
              </div>
            </div>

            <div>
              <label className="mb-2 block text-sm font-medium text-default-700">
                {t('bindModal.emailLabel')} <span className="text-danger">*</span>
              </label>
              <div className="flex gap-2">
                <Input
                  value={email}
                  onChange={(event) => {
                    setEmail(event.target.value);
                    setEmailError('');
                    setError('');
                    setCodeSent(false);
                    resetPrecheck();
                  }}
                  placeholder={t('shared.emailPlaceholder')}
                  variant="bordered"
                  isInvalid={Boolean(emailError)}
                  errorMessage={emailError || undefined}
                  type="email"
                  startContent={<Mail size={16} className="text-default-400" />}
                />
                <Button
                  color="primary"
                  variant="flat"
                  isLoading={sendingCode}
                  isDisabled={sendingCode || countdown > 0 || !email.trim()}
                  onPress={sendCode}
                  className="min-w-[104px]"
                >
                  {countdown > 0 ? t('shared.countdownSeconds', { count: countdown }) : t('shared.sendCode')}
                </Button>
              </div>
              {codeSent && <p className="mt-1 text-xs text-success">{t('bindModal.codeSent')}</p>}
            </div>

            <div>
              <label className="mb-2 block text-sm font-medium text-default-700">
                {t('shared.emailCodeLabel')} <span className="text-danger">*</span>
              </label>
              <Input
                value={emailCode}
                onChange={(event) => {
                  const value = event.target.value;
                  if (value === '' || /^\d+$/.test(value)) {
                    setEmailCode(value);
                    resetPrecheck();
                  }
                }}
                placeholder={t('bindModal.codePlaceholder')}
                variant="bordered"
                type={showCode ? 'text' : 'password'}
                endContent={
                  <button type="button" className="focus:outline-none" onClick={() => setShowCode((value) => !value)}>
                    {showCode ? <EyeOff size={16} className="text-default-400" /> : <Eye size={16} className="text-default-400" />}
                  </button>
                }
              />
            </div>

            {!precheck && (
              <Button
                color="primary"
                variant="flat"
                fullWidth
                isLoading={prechecking}
                isDisabled={prechecking || !emailCode.trim() || !email.trim()}
                onPress={doPrecheck}
              >
                {t('bindModal.precheck')}
              </Button>
            )}

            {precheck?.exists && precheck.can_takeover && (
              <div className="rounded-lg border border-danger/30 bg-danger/5 p-4 text-sm text-danger-700">
                <p className="mb-2 font-semibold">{t('bindModal.takeoverTitle')}</p>
                <p className="leading-6">
                  {t('bindModal.takeoverDesc')}
                </p>
                <ul className="mt-2 list-disc space-y-1 pl-5 leading-5">
                  <li>{t('bindModal.takeoverPoint1')}</li>
                  <li>{t('bindModal.takeoverPoint2')}</li>
                  <li>{t('bindModal.takeoverPoint3')}</li>
                  <li>{t('bindModal.takeoverPoint4')}</li>
                </ul>
              </div>
            )}

            {blocked && (
              <Alert
                color="danger"
                variant="flat"
                title={t('bindModal.blockedTitle')}
                description={
                  precheck?.blockers?.map((item) => item.message).join(t('bindModal.blockerSeparator'))
                  || t('bindModal.blockedDesc')
                }
              />
            )}

            {readyForBind && (
              <>
                <div>
                  <label className="mb-2 block text-sm font-medium text-default-700">
                    {t('bindModal.newPasswordLabel')} <span className="text-danger">*</span>
                  </label>
                  <Input
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    placeholder={t('bindModal.passwordPlaceholder')}
                    variant="bordered"
                    type={showPassword ? 'text' : 'password'}
                    endContent={
                      <button type="button" className="focus:outline-none" onClick={() => setShowPassword((value) => !value)}>
                        {showPassword ? <EyeOff size={16} className="text-default-400" /> : <Eye size={16} className="text-default-400" />}
                      </button>
                    }
                  />
                  <p className="mt-1 text-xs text-default-400">{t('bindModal.passwordHint')}</p>
                </div>
                <div>
                  <label className="mb-2 block text-sm font-medium text-default-700">
                    {t('bindModal.confirmPasswordLabel')} <span className="text-danger">*</span>
                  </label>
                  <Input
                    value={passwordConfirm}
                    onChange={(event) => setPasswordConfirm(event.target.value)}
                    placeholder={t('bindModal.confirmPasswordPlaceholder')}
                    variant="bordered"
                    type={showPasswordConfirm ? 'text' : 'password'}
                    endContent={
                      <button type="button" className="focus:outline-none" onClick={() => setShowPasswordConfirm((value) => !value)}>
                        {showPasswordConfirm ? <EyeOff size={16} className="text-default-400" /> : <Eye size={16} className="text-default-400" />}
                      </button>
                    }
                  />
                </div>
              </>
            )}

            {needsTakeoverConfirm && (
              <div className="space-y-3 rounded-lg border border-warning/30 bg-warning/5 p-4">
                <Checkbox isSelected={confirmed} onValueChange={setConfirmed} size="sm">
                  <span className="text-sm text-default-700">{t('bindModal.confirmTakeover')}</span>
                </Checkbox>
                <div>
                  <label className="mb-1 block text-xs font-medium text-default-600">
                    {t('bindModal.confirmEmailLabel')}
                  </label>
                  <Input
                    value={confirmEmail}
                    onChange={(event) => setConfirmEmail(event.target.value)}
                    placeholder={precheck?.email || ''}
                    variant="bordered"
                    size="sm"
                  />
                </div>
              </div>
            )}

            {error && (
              <div className="rounded-lg border border-danger/20 bg-danger/10 p-3">
                <div className="flex items-start gap-2">
                  <AlertCircle size={16} className="mt-0.5 flex-shrink-0 text-danger" />
                  <p className="text-sm text-danger">{error}</p>
                </div>
              </div>
            )}
          </div>
        </ModalBody>
        <ModalFooter className="flex-col items-stretch gap-2 sm:flex-row">
          {onCancel && <Button variant="light" isDisabled={binding} onPress={onCancel}>{t('bindModal.cancel')}</Button>}
          {blocked && onUseEmailLogin && (
            <Button variant="flat" color="primary" onPress={onUseEmailLogin}>
              {t('bindModal.useEmailLogin')}
            </Button>
          )}
          {readyForBind && (
            <Button color="primary" fullWidth isLoading={binding} isDisabled={!canSubmit} onPress={bind}>
              {needsTakeoverConfirm ? t('bindModal.confirmBind') : t('bindModal.bind')}
            </Button>
          )}
          <p className="text-center text-xs text-default-400">
            <Trans i18nKey="bindModal.contact" ns="auth" components={{ a: <a className="text-primary hover:underline" href="mailto:admin@nice188.com">admin@nice188.com</a> }} />
          </p>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
};

export default WechatEmailBindModal;
