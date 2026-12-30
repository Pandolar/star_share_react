import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import AuthLayout from '../../components/auth/AuthLayout';
import { Button, FieldLabel, Input } from '../../admin/ui';
import { Eye, EyeOff } from 'lucide-react';
import { sendEmailCode, resetPassword } from '../../services/authApi';
import { toast } from '../../utils/toast';
import { useAutoLogin } from '../../hooks/useAutoLogin';
import { useRedirect } from '../../hooks/useRedirect';

const ForgotPasswordPage: React.FC = () => {
    const { t } = useTranslation('auth');
    // 状态管理
    const [email, setEmail] = useState('');
    const [emailError, setEmailError] = useState('');
    const [code, setCode] = useState('');
    const [password, setPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [isSendingCode, setIsSendingCode] = useState(false);
    const [isResetting, setIsResetting] = useState(false);
    const [countdown, setCountdown] = useState(0);

      // Hooks
  const isLoggedIn = useAutoLogin();
  const redirect = useRedirect();
  const location = useLocation();
  const navigate = useNavigate();

  // 如果用户已登录，自动重定向
  React.useEffect(() => {
    if (isLoggedIn) {
      redirect();
    }
  }, [isLoggedIn, redirect]);

    /**
     * 邮箱格式验证
     * @param value 邮箱地址
     * @returns 是否有效
     */
    const validateEmail = (value: string) => {
        if (!value || /^[\w-.+]+@([\w-]+\.)+[\w-]{2,4}$/.test(value)) {
            setEmailError('');
            return true;
        } else {
            setEmailError(t('shared.invalidEmail'));
            return false;
        }
    };

    /**
     * 处理邮箱输入变化
     */
    const handleEmailChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const newEmail = e.target.value;
        setEmail(newEmail);
        validateEmail(newEmail);
    };

    /**
     * 发送邮箱验证码
     * 使用type_: 'back_password'参数
     */
    const handleSendCode = async () => {
        if (!validateEmail(email)) return;
        setIsSendingCode(true);
        try {
            await sendEmailCode(email, 'back_password');
            toast.success(t('forgot.codeSent'));
            setIsSendingCode(false);
            // 开始60秒倒计时
            setCountdown(60);
            const timer = setInterval(() => {
                setCountdown(prev => {
                    if (prev === 1) {
                        clearInterval(timer);
                        return 0;
                    }
                    return prev - 1;
                });
            }, 1000);
        } catch {
            // 错误已在拦截器中处理，此处无需额外提示
            setIsSendingCode(false);
        }
    };

    /**
     * 处理找回密码表单提交
     * 调用/u/back_password接口
     */
    const handleResetPassword = async (e: React.FormEvent) => {
        e.preventDefault();

        // 表单验证
        if (emailError || !email || !code || !password) {
            toast.warning(t('forgot.incomplete'));
            return;
        }

        setIsResetting(true);
        try {
            await resetPassword(email, code, password);
            toast.success(t('forgot.success'));
            // 跳转到登录页面，携带当前URL参数
            navigate(`/login${location.search}`);
        } catch {
            // 错误已在拦截器中处理，此处无需额外提示
        } finally {
            setIsResetting(false);
        }
    };

    return (
        <AuthLayout title={t('forgot.title')}>
            {isLoggedIn ? (
                <div className="text-center text-[var(--a-fg-muted)]">
                    <p>{t('shared.loggedInRedirect')}</p>
                </div>
            ) : (
                <form onSubmit={handleResetPassword} className="space-y-5">
                    {/* 邮箱输入 */}
                    <div>
                        <FieldLabel htmlFor="forgot-email" required className="text-[13px] font-medium text-[var(--a-fg)]">
                            {t('shared.emailLabel')}
                        </FieldLabel>
                        <Input
                            id="forgot-email"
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

                    {/* 邮箱验证码输入和发送按钮 */}
                    <div>
                        <FieldLabel htmlFor="forgot-code" required className="text-[13px] font-medium text-[var(--a-fg)]">
                            {t('shared.emailCodeLabel')}
                        </FieldLabel>
                        <div className="flex items-center gap-2">
                            <Input
                                id="forgot-code"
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

                    {/* 新密码输入 */}
                    <div>
                        <FieldLabel htmlFor="forgot-password" required className="text-[13px] font-medium text-[var(--a-fg)]">
                            {t('forgot.newPasswordLabel')}
                        </FieldLabel>
                        <Input
                            id="forgot-password"
                            type={showPassword ? 'text' : 'password'}
                            placeholder={t('forgot.newPasswordPlaceholder')}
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

                    {/* 提交按钮 */}
                    <Button
                        type="submit"
                        variant="primary"
                        loading={isResetting}
                        disabled={isResetting}
                        className="!mt-7 h-11 w-full text-[15px] font-medium tracking-wide"
                    >
                        {t('forgot.submit')}
                    </Button>

                    {/* 导航链接 */}
                    <div className="text-center mt-4 space-y-2">
                        <Link to={`/register${location.search}`} className="block text-sm font-medium text-[var(--a-primary-text)] hover:text-[var(--a-primary-hover)] hover:underline underline-offset-4">
                            {t('forgot.noAccountRegister')}
                        </Link>
                    </div>
                </form>
            )}
        </AuthLayout>
    );
};

export default ForgotPasswordPage; 