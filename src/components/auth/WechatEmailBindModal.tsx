import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation, Trans } from 'react-i18next';
import { AlertCircle, Eye, EyeOff, Mail, Shield } from 'lucide-react';
import '../../admin/styles/admin.css';
import {
  Alert,
  Button,
  Checkbox,
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  FieldLabel,
  Input,
} from '../../admin/ui';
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
    <Dialog open={isOpen} onOpenChange={() => undefined}>
      <DialogContent
        size="md"
        hideClose
        onEscapeKeyDown={(event) => event.preventDefault()}
        onPointerDownOutside={(event) => event.preventDefault()}
        onInteractOutside={(event) => event.preventDefault()}
      >
        <DialogHeader className="pr-5">
          <DialogTitle className="flex items-center gap-2">
            <Shield size={20} className="text-[var(--a-primary-text)]" />
            <span>{t('bindModal.title')}</span>
          </DialogTitle>
          <DialogDescription>
            {onCancel ? t('bindModal.subtitleChat') : t('bindModal.subtitleAccount')}
          </DialogDescription>
        </DialogHeader>
        <DialogBody>
          <div className="space-y-4">
            <div className="rounded-lg border border-[var(--a-primary-soft-border)] bg-[var(--a-primary-soft)] p-3">
              <div className="flex items-start gap-2">
                <AlertCircle size={16} className="mt-0.5 flex-shrink-0 text-[var(--a-primary-text)]" />
                <p className="text-sm text-[var(--a-primary-text)]">
                  {t('bindModal.securityNotice')}
                </p>
              </div>
            </div>

            <div>
              <FieldLabel htmlFor="wechat-bind-email" required className="text-sm text-[var(--a-fg)]">
                {t('bindModal.emailLabel')}
              </FieldLabel>
              <div className="flex items-center gap-2">
                <Input
                  id="wechat-bind-email"
                  value={email}
                  onChange={(event) => {
                    setEmail(event.target.value);
                    setEmailError('');
                    setError('');
                    setCodeSent(false);
                    resetPrecheck();
                  }}
                  placeholder={t('shared.emailPlaceholder')}
                  type="email"
                  autoComplete="email"
                  aria-invalid={Boolean(emailError)}
                  className={emailError ? 'h-10 border-[var(--a-danger)]' : 'h-10'}
                  startIcon={<Mail size={16} className="text-[var(--a-fg-subtle)]" />}
                />
                <Button
                  variant="secondary"
                  loading={sendingCode}
                  disabled={sendingCode || countdown > 0 || !email.trim()}
                  onClick={sendCode}
                  className="h-10 min-w-[104px] shrink-0 border-[var(--a-primary-soft-border)] bg-[var(--a-primary-soft)] text-[var(--a-primary-text)] hover:opacity-90"
                >
                  {countdown > 0 ? t('shared.countdownSeconds', { count: countdown }) : t('shared.sendCode')}
                </Button>
              </div>
              {emailError && <p className="mt-1 text-xs text-[var(--a-danger)]">{emailError}</p>}
              {codeSent && <p className="mt-1 text-xs text-[var(--a-success)]">{t('bindModal.codeSent')}</p>}
            </div>

            <div>
              <FieldLabel htmlFor="wechat-bind-code" required className="text-sm text-[var(--a-fg)]">
                {t('shared.emailCodeLabel')}
              </FieldLabel>
              <Input
                id="wechat-bind-code"
                value={emailCode}
                onChange={(event) => {
                  const value = event.target.value;
                  if (value === '' || /^\d+$/.test(value)) {
                    setEmailCode(value);
                    resetPrecheck();
                  }
                }}
                placeholder={t('bindModal.codePlaceholder')}
                type={showCode ? 'text' : 'password'}
                autoComplete="one-time-code"
                className="h-10"
                endIcon={
                  <button
                    type="button"
                    className="focus:outline-none text-[var(--a-fg-subtle)] hover:text-[var(--a-fg)]"
                    onClick={() => setShowCode((value) => !value)}
                  >
                    {showCode ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                }
              />
            </div>

            {!precheck && (
              <Button
                variant="secondary"
                className="h-10 w-full border-[var(--a-primary-soft-border)] bg-[var(--a-primary-soft)] text-[var(--a-primary-text)] hover:opacity-90"
                loading={prechecking}
                disabled={prechecking || !emailCode.trim() || !email.trim()}
                onClick={doPrecheck}
              >
                {t('bindModal.precheck')}
              </Button>
            )}

            {precheck?.exists && precheck.can_takeover && (
              <div className="rounded-lg border border-[var(--a-danger-border)] bg-[var(--a-danger-soft)] p-4 text-sm text-[var(--a-danger)]">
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
              <Alert tone="danger" title={t('bindModal.blockedTitle')}>
                {precheck?.blockers?.map((item) => item.message).join(t('bindModal.blockerSeparator'))
                  || t('bindModal.blockedDesc')}
              </Alert>
            )}

            {readyForBind && (
              <>
                <div>
                  <FieldLabel htmlFor="wechat-bind-password" required className="text-sm text-[var(--a-fg)]">
                    {t('bindModal.newPasswordLabel')}
                  </FieldLabel>
                  <Input
                    id="wechat-bind-password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    placeholder={t('bindModal.passwordPlaceholder')}
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    className="h-10"
                    endIcon={
                      <button
                        type="button"
                        className="focus:outline-none text-[var(--a-fg-subtle)] hover:text-[var(--a-fg)]"
                        onClick={() => setShowPassword((value) => !value)}
                      >
                        {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                      </button>
                    }
                  />
                  <p className="mt-1 text-xs text-[var(--a-fg-subtle)]">{t('bindModal.passwordHint')}</p>
                </div>
                <div>
                  <FieldLabel htmlFor="wechat-bind-password-confirm" required className="text-sm text-[var(--a-fg)]">
                    {t('bindModal.confirmPasswordLabel')}
                  </FieldLabel>
                  <Input
                    id="wechat-bind-password-confirm"
                    value={passwordConfirm}
                    onChange={(event) => setPasswordConfirm(event.target.value)}
                    placeholder={t('bindModal.confirmPasswordPlaceholder')}
                    type={showPasswordConfirm ? 'text' : 'password'}
                    autoComplete="new-password"
                    className="h-10"
                    endIcon={
                      <button
                        type="button"
                        className="focus:outline-none text-[var(--a-fg-subtle)] hover:text-[var(--a-fg)]"
                        onClick={() => setShowPasswordConfirm((value) => !value)}
                      >
                        {showPasswordConfirm ? <EyeOff size={16} /> : <Eye size={16} />}
                      </button>
                    }
                  />
                </div>
              </>
            )}

            {needsTakeoverConfirm && (
              <div className="space-y-3 rounded-lg border border-[var(--a-warning-border)] bg-[var(--a-warning-soft)] p-4">
                <label className="flex items-start gap-2 cursor-pointer">
                  <Checkbox
                    checked={confirmed}
                    onCheckedChange={(checked) => setConfirmed(checked === true)}
                    className="mt-0.5 shrink-0"
                  />
                  <span className="text-sm text-[var(--a-fg)]">{t('bindModal.confirmTakeover')}</span>
                </label>
                <div>
                  <FieldLabel htmlFor="wechat-bind-confirm-email" className="text-xs text-[var(--a-fg-muted)]">
                    {t('bindModal.confirmEmailLabel')}
                  </FieldLabel>
                  <Input
                    id="wechat-bind-confirm-email"
                    value={confirmEmail}
                    onChange={(event) => setConfirmEmail(event.target.value)}
                    placeholder={precheck?.email || ''}
                  />
                </div>
              </div>
            )}

            {error && (
              <div className="rounded-lg border border-[var(--a-danger-border)] bg-[var(--a-danger-soft)] p-3">
                <div className="flex items-start gap-2">
                  <AlertCircle size={16} className="mt-0.5 flex-shrink-0 text-[var(--a-danger)]" />
                  <p className="text-sm text-[var(--a-danger)]">{error}</p>
                </div>
              </div>
            )}
          </div>
        </DialogBody>
        <DialogFooter className="flex-col items-stretch gap-2 sm:flex-row sm:items-center">
          {onCancel && (
            <Button variant="ghost" disabled={binding} onClick={onCancel}>
              {t('bindModal.cancel')}
            </Button>
          )}
          {blocked && onUseEmailLogin && (
            <Button
              variant="secondary"
              className="border-[var(--a-primary-soft-border)] bg-[var(--a-primary-soft)] text-[var(--a-primary-text)] hover:opacity-90"
              onClick={onUseEmailLogin}
            >
              {t('bindModal.useEmailLogin')}
            </Button>
          )}
          {readyForBind && (
            <Button variant="primary" className="w-full sm:flex-1" loading={binding} disabled={!canSubmit} onClick={bind}>
              {needsTakeoverConfirm ? t('bindModal.confirmBind') : t('bindModal.bind')}
            </Button>
          )}
          <p className="w-full text-center text-xs text-[var(--a-fg-subtle)]">
            <Trans
              i18nKey="bindModal.contact"
              ns="auth"
              components={{
                a: <a className="text-[var(--a-primary-text)] hover:underline" href="mailto:admin@nice188.com">admin@nice188.com</a>,
              }}
            />
          </p>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default WechatEmailBindModal;
