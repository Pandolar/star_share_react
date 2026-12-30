import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import AuthLayout from '../../components/auth/AuthLayout';
import { Button, FieldLabel, Input, VeynodeSpinner } from '../../admin/ui';
import { Eye, EyeOff, ChevronDown, Gift } from 'lucide-react';
import { sendEmailCode, registerUser, validateInviteAff } from '../../services/authApi';
import { toast } from '../../utils/toast';
import { setAuthCookies } from '../../utils/cookies';
import { useAutoLogin } from '../../hooks/useAutoLogin';
import { useRedirect } from '../../hooks/useRedirect';
import { useWhiteLabel } from '../../contexts/WhiteLabelContext';
import { UserAgreementConsent, useUserAgreementRequirement } from '../../components/UserAgreementConsent';

const AFF_STORAGE_KEY = 'register_aff';

const RegisterPage: React.FC = () => {
  const { t } = useTranslation('auth');
  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSendingCode, setIsSendingCode] = useState(false);
  const [isRegistering, setIsRegistering] = useState(false);
  const [countdown, setCountdown] = useState(0);
  const [hasAgreedUserAgreement, setHasAgreedUserAgreement] = useState(true);
  const [showInviteField, setShowInviteField] = useState(false);
  const [aff, setAff] = useState('');
  const [affHelper, setAffHelper] = useState('');
  const [affError, setAffError] = useState('');
  const [validatingAff, setValidatingAff] = useState(false);

  const isLoggedIn = useAutoLogin();
  const redirect = useRedirect();
  const location = useLocation();
  const navigate = useNavigate();
  const { enableRegister, loading: wlLoading, features } = useWhiteLabel();
  const { isRequired: isAgreementRequired } = useUserAgreementRequirement();

  // 注册功能关闭时，直接跳回登录页（防止直接访问 /register）
  useEffect(() => {
    if (!wlLoading && !enableRegister) {
      navigate(`/login${location.search}`, { replace: true });
    }
  }, [wlLoading, enableRegister, navigate, location.search]);

  const initialAff = useMemo(() => {
    const searchAff = new URLSearchParams(location.search).get('aff') || '';
    const storedAff = sessionStorage.getItem(AFF_STORAGE_KEY) || '';
    return (searchAff || storedAff).trim();
  }, [location.search]);

  useEffect(() => {
    if (!initialAff) {
      return;
    }
    setAff(initialAff);
    setShowInviteField(true);
    sessionStorage.setItem(AFF_STORAGE_KEY, initialAff);
  }, [initialAff]);

  const validateEmail = (value: string) => {
    if (!value || /^[\w-.+]+@([\w-]+\.)+[\w-]{2,4}$/.test(value)) {
      setEmailError('');
      return true;
    }
    setEmailError(t('shared.invalidEmail'));
    return false;
  };

  const handleEmailChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newEmail = e.target.value;
    setEmail(newEmail);
    validateEmail(newEmail);
  };

  const handleValidateAff = async (value: string) => {
    const trimmed = value.trim().toLowerCase();
    if (!trimmed) {
      setAffError('');
      setAffHelper(t('register.affHelperEmpty'));
      sessionStorage.removeItem(AFF_STORAGE_KEY);
      return true;
    }
    setValidatingAff(true);
    setAffError('');
    try {
      const result = await validateInviteAff(trimmed);
      setAffHelper(t('register.affValid', { masked: result.masked }));
      sessionStorage.setItem(AFF_STORAGE_KEY, trimmed);
      return true;
    } catch (error) {
      setAffError(error instanceof Error ? error.message : t('register.affInvalid'));
      setAffHelper('');
      return false;
    } finally {
      setValidatingAff(false);
    }
  };

  const handleSendCode = async () => {
    if (!validateEmail(email)) return;
    setIsSendingCode(true);
    try {
      await sendEmailCode(email, 'register');
      toast.success(t('register.codeSent'));
      setIsSendingCode(false);
      setCountdown(60);
      const timer = setInterval(() => {
        setCountdown((prev) => {
          if (prev === 1) {
            clearInterval(timer);
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    } catch {
      setIsSendingCode(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isAgreementRequired && !hasAgreedUserAgreement) {
      toast.warning(t('shared.agreeRequired'));
      return;
    }
    if (emailError || !code || !password) {
      toast.warning(t('register.incomplete'));
      return;
    }
    if (aff.trim()) {
      const isAffValid = await handleValidateAff(aff);
      if (!isAffValid) {
        return;
      }
    }
    setIsRegistering(true);
    try {
      const data = await registerUser(email, code, password, aff.trim() || undefined);
      if (data && data.xuserid && data.xtoken && data.xy_uuid_token) {
        setAuthCookies({ xuserid: data.xuserid, xtoken: data.xtoken, xy_uuid_token: data.xy_uuid_token });
        sessionStorage.removeItem(AFF_STORAGE_KEY);
        toast.success(t('register.success'));
        redirect();
      }
    } catch {
      // 错误已在拦截器中处理
    } finally {
      setIsRegistering(false);
    }
  };

  return (
    <AuthLayout title={t('register.title')}>
      {isLoggedIn ? (
        <div className="text-center text-[var(--a-fg-muted)]">
          <p>{t('shared.loggedInRedirect')}</p>
        </div>
      ) : (
        <form onSubmit={handleRegister} className="space-y-5">
          <div>
            <FieldLabel htmlFor="register-email" required className="text-[13px] font-medium text-[var(--a-fg)]">
              {t('shared.emailLabel')}
            </FieldLabel>
            <Input
              id="register-email"
              type="email"
              placeholder={t('shared.emailPlaceholder')}
              value={email}
              onChange={handleEmailChange}
              onBlur={() => validateEmail(email)}
              autoComplete="email"
              aria-invalid={Boolean(emailError)}
              className={emailError ? 'h-10 text-[14px] border-[var(--a-danger)]' : 'h-10 text-[14px]'}
              required
            />
            {emailError && <p className="mt-1 text-xs text-[var(--a-danger)]">{emailError}</p>}
          </div>
          <div>
            <FieldLabel htmlFor="register-code" required className="text-[13px] font-medium text-[var(--a-fg)]">
              {t('shared.emailCodeLabel')}
            </FieldLabel>
            <div className="flex items-center gap-2">
              <Input
                id="register-code"
                placeholder={t('shared.codePlaceholder')}
                value={code}
                onChange={(e) => setCode(e.target.value)}
                autoComplete="one-time-code"
                className="h-10 flex-1 text-[14px]"
                required
              />
              <Button
                type="button"
                variant="primary"
                onClick={handleSendCode}
                loading={isSendingCode}
                disabled={Boolean(emailError) || !email || isSendingCode || countdown > 0}
                className="h-10 shrink-0"
              >
                {countdown > 0 ? t('shared.countdownSeconds', { count: countdown }) : t('shared.sendCode')}
              </Button>
            </div>
          </div>
          <div>
            <FieldLabel htmlFor="register-password" required className="text-[13px] font-medium text-[var(--a-fg)]">
              {t('shared.passwordLabel')}
            </FieldLabel>
            <Input
              id="register-password"
              type={showPassword ? 'text' : 'password'}
              placeholder={t('shared.passwordPlaceholder')}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="new-password"
              className="h-10 text-[14px]"
              required
              endIcon={
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="focus:outline-none text-[var(--a-fg-subtle)] hover:text-[var(--a-fg)] transition-colors"
                >
                  {showPassword ? <EyeOff className="h-[18px] w-[18px]" /> : <Eye className="h-[18px] w-[18px]" />}
                </button>
              }
            />
          </div>

          {features.invite && (
          <div className="rounded-xl border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-4 space-y-3">
            <button
              type="button"
              onClick={() => setShowInviteField((prev) => !prev)}
              className="w-full flex items-center justify-between text-left"
            >
              <div className="flex items-center gap-2">
                <Gift className="w-4 h-4 text-[var(--a-primary-text)]" />
                <span className="text-sm font-medium text-[var(--a-fg)]">{t('register.inviteToggle')}</span>
              </div>
              <ChevronDown className={`w-4 h-4 text-[var(--a-fg-muted)] transition-transform ${showInviteField ? 'rotate-180' : ''}`} />
            </button>
            {showInviteField && (
              <div className="space-y-1.5">
                <FieldLabel htmlFor="register-aff" className="text-xs font-medium text-[var(--a-fg-muted)]">
                  {t('register.affLabel')}
                </FieldLabel>
                <Input
                  id="register-aff"
                  placeholder={t('register.affPlaceholder')}
                  value={aff}
                  onChange={(e) => {
                    setAff(e.target.value.toLowerCase());
                    setAffError('');
                  }}
                  onBlur={() => handleValidateAff(aff)}
                  aria-invalid={Boolean(affError)}
                  className={affError ? 'h-10 text-[14px] border-[var(--a-danger)]' : 'h-10 text-[14px]'}
                  endIcon={validatingAff ? <VeynodeSpinner className="size-4 text-[var(--a-primary)]" /> : undefined}
                />
                {affError ? (
                  <p className="text-xs text-[var(--a-danger)]">{affError}</p>
                ) : (
                  <p className="text-xs text-[var(--a-fg-subtle)]">
                    {affHelper || (initialAff ? t('register.affAutoDetected') : t('register.affHelper'))}
                  </p>
                )}
              </div>
            )}
          </div>
          )}

          <UserAgreementConsent isSelected={hasAgreedUserAgreement} onValueChange={setHasAgreedUserAgreement} />
          <Button
            type="submit"
            variant="primary"
            loading={isRegistering}
            disabled={isRegistering || (isAgreementRequired && !hasAgreedUserAgreement)}
            className="!mt-7 h-11 w-full text-[15px] font-medium tracking-wide"
          >
            {t('register.submit')}
          </Button>
          <div className="text-center mt-4 space-y-2">
            <Link to={`/login${location.search}`} className="block text-sm font-medium text-[var(--a-primary-text)] hover:text-[var(--a-primary-hover)] hover:underline underline-offset-4">
              {t('register.haveAccountLogin')}
            </Link>
          </div>
        </form>
      )}
    </AuthLayout>
  );
};

export default RegisterPage;
