import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import AuthLayout from '../../components/auth/AuthLayout';
import { Input, Button, Spinner } from '@heroui/react';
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
    } catch (error) {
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
    } catch (error) {
    } finally {
      setIsRegistering(false);
    }
  };

  return (
    <AuthLayout title={t('register.title')}>
      {isLoggedIn ? (
        <div className="text-center text-default-600">
          <p>{t('shared.loggedInRedirect')}</p>
        </div>
      ) : (
        <form onSubmit={handleRegister} className="space-y-6">
          <div>
            <Input
              label={t('shared.emailLabel')}
              type="email"
              placeholder={t('shared.emailPlaceholder')}
              value={email}
              onChange={handleEmailChange}
              onBlur={() => validateEmail(email)}
              errorMessage={emailError}
              isInvalid={!!emailError}
              fullWidth
              required
            />
          </div>
          <div className="flex items-start space-x-2">
            <div className="flex-grow">
              <Input
                label={t('shared.emailCodeLabel')}
                placeholder={t('shared.codePlaceholder')}
                value={code}
                onChange={(e) => setCode(e.target.value)}
                fullWidth
                required
              />
            </div>
            <div className="h-14 flex items-center">
              <Button
                type="button"
                color="primary"
                onClick={handleSendCode}
                disabled={!!emailError || !email || isSendingCode || countdown > 0}
                className="h-10 shrink-0"
              >
                {isSendingCode ? <Spinner size="sm" /> : (countdown > 0 ? t('shared.countdownSeconds', { count: countdown }) : t('shared.sendCode'))}
              </Button>
            </div>
          </div>
          <div>
            <Input
              label={t('shared.passwordLabel')}
              type={showPassword ? 'text' : 'password'}
              placeholder={t('shared.passwordPlaceholder')}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              fullWidth
              required
              endContent={
                <button type="button" onClick={() => setShowPassword(!showPassword)} className="focus:outline-none">
                  {showPassword ? <EyeOff className="h-5 w-5 text-default-400" /> : <Eye className="h-5 w-5 text-default-400" />}
                </button>
              }
            />
          </div>

          {features.invite && (
          <div className="rounded-xl border border-default-200 bg-default-50/70 p-4 space-y-3">
            <button
              type="button"
              onClick={() => setShowInviteField((prev) => !prev)}
              className="w-full flex items-center justify-between text-left"
            >
              <div className="flex items-center gap-2">
                <Gift className="w-4 h-4 text-primary" />
                <span className="text-sm font-medium text-default-800">{t('register.inviteToggle')}</span>
              </div>
              <ChevronDown className={`w-4 h-4 text-default-500 transition-transform ${showInviteField ? 'rotate-180' : ''}`} />
            </button>
            {showInviteField && (
              <div className="space-y-2">
                <Input
                  label={t('register.affLabel')}
                  placeholder={t('register.affPlaceholder')}
                  value={aff}
                  onChange={(e) => {
                    setAff(e.target.value.toLowerCase());
                    setAffError('');
                  }}
                  onBlur={() => handleValidateAff(aff)}
                  errorMessage={affError}
                  isInvalid={!!affError}
                  description={affHelper || (initialAff ? t('register.affAutoDetected') : t('register.affHelper'))}
                  endContent={validatingAff ? <Spinner size="sm" /> : undefined}
                  fullWidth
                />
              </div>
            )}
          </div>
          )}

          <UserAgreementConsent isSelected={hasAgreedUserAgreement} onValueChange={setHasAgreedUserAgreement} />
          <Button
            type="submit"
            color="primary"
            fullWidth
            disabled={isRegistering || (isAgreementRequired && !hasAgreedUserAgreement)}
            className="!mt-8"
          >
            {isRegistering ? <Spinner size="sm" color="white" /> : t('register.submit')}
          </Button>
          <div className="text-center mt-4 space-y-2">
            <Link to={`/login${location.search}`} className="block text-sm text-primary-600 hover:text-primary-500">
              {t('register.haveAccountLogin')}
            </Link>
          </div>
        </form>
      )}
    </AuthLayout>
  );
};

export default RegisterPage;
