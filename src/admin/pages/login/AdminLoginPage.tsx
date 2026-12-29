import React, { useEffect, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowLeft, Eye, EyeOff, KeyRound, Lock, Moon, Sun, User } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { z } from 'zod';
import '../../styles/admin.css';
import { useAdminAuth } from '../../../contexts/AdminAuthContext';
import adminApiService from '../../../services/adminApi';
import { BrandLogo, FormField } from '../../components';
import { useAdminUIStore } from '../../stores/useAdminUIStore';
import { adminToast, Alert, Button, Input } from '../../ui';

const loginSchema = z.object({
  username: z.string().trim().min(1, '请输入管理员账号'),
  password: z.string().min(1, '请输入登录密码'),
});

type LoginFormValues = z.infer<typeof loginSchema>;

const AdminLoginPage: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { isAuthenticated, isLoading: authLoading, principal, refresh } = useAdminAuth();

  const dark = useAdminUIStore((s) => s.dark);
  const toggleTheme = useAdminUIStore((s) => s.toggleTheme);
  const syncSystemDark = useAdminUIStore((s) => s.syncSystemDark);
  const syncDocumentTheme = useAdminUIStore((s) => s.syncDocumentTheme);
  const [showPassword, setShowPassword] = useState(false);
  const [challengeToken, setChallengeToken] = useState<string | null>(null);
  const [mfaCode, setMfaCode] = useState('');
  const [mfaSubmitting, setMfaSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { username: '', password: '' },
  });

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const sync = () => syncSystemDark(media.matches);
    sync();
    syncDocumentTheme();
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, [syncSystemDark, syncDocumentTheme]);

  useEffect(() => {
    if (!authLoading && isAuthenticated) {
      navigate(
        principal?.must_change_password ? '/star-admin/security?forcePassword=1' : '/star-admin',
        { replace: true },
      );
    }
  }, [authLoading, isAuthenticated, navigate, principal?.must_change_password]);

  if (!authLoading && isAuthenticated) {
    return (
      <Navigate
        to={principal?.must_change_password ? '/star-admin/security?forcePassword=1' : '/star-admin'}
        replace
      />
    );
  }

  const finishLogin = async () => {
    const nextPrincipal = await refresh();
    if (!nextPrincipal) throw new Error('登录会话建立失败');
    // Dismiss any prior login error toasts before entering the dashboard.
    adminToast.dismiss();
    adminToast.success('登录成功');
    const requested = (location.state as { from?: string } | null)?.from;
    navigate(
      nextPrincipal.must_change_password
        ? '/star-admin/security?forcePassword=1'
        : requested || '/star-admin',
      { replace: true },
    );
  };

  const onSubmitPassword = handleSubmit(async (values) => {
    setErrorMessage('');
    try {
      const response = await adminApiService.login(values.username, values.password);
      if (response.code !== 20000) throw new Error(response.msg || '账号或密码错误');
      if (response.data.mfa_required) {
        setChallengeToken(response.data.challenge_token || null);
        setMfaCode('');
        return;
      }
      await finishLogin();
    } catch (error) {
      const message = error instanceof Error ? error.message : '登录失败，请检查网络连接';
      setErrorMessage(message);
      adminToast.error(message);
    }
  });

  const onSubmitMfa = async (event: React.FormEvent) => {
    event.preventDefault();
    setErrorMessage('');
    if (!challengeToken || !/^\d{6}$/.test(mfaCode)) {
      const message = '请输入 6 位动态验证码';
      setErrorMessage(message);
      adminToast.warning(message);
      return;
    }
    setMfaSubmitting(true);
    try {
      const response = await adminApiService.verifyMfa(challengeToken, mfaCode);
      if (response.code !== 20000) throw new Error(response.msg || '动态验证码错误');
      await finishLogin();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'MFA 验证失败';
      setErrorMessage(message);
      adminToast.error(message);
    } finally {
      setMfaSubmitting(false);
    }
  };

  return (
    <div
      className="admin-v2 relative flex min-h-dvh w-full flex-col items-center justify-center px-4 py-10"
      data-theme={dark ? 'dark' : 'light'}
    >
      {/* Top-right theme switcher */}
      <div className="fixed right-4 top-4 z-10">
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label={dark ? '切换到浅色模式' : '切换到深色模式'}
          title={dark ? '切换到浅色模式' : '切换到深色模式'}
          onClick={toggleTheme}
        >
          {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </Button>
      </div>

      <main className="w-full max-w-[400px]">
        <div className="rounded-2xl border border-[var(--a-border)] bg-[var(--a-surface)] p-6 shadow-[var(--a-shadow-inset)] sm:p-7">
          {/* Header */}
          <div className="flex flex-col items-center text-center">
            <BrandLogo size={42} />
            <h1 className="mt-4 text-[20px] font-semibold tracking-tight text-[var(--a-fg)]">
              管理员登录
            </h1>
            <p className="mt-1 text-[13px] text-[var(--a-fg-muted)]">
              Star Share 管理后台 · 独立权限与会话审计
            </p>
          </div>

          <div className="mt-6 space-y-4">
            {errorMessage && (
              <Alert tone="danger" title="登录失败" role="alert">
                {errorMessage}
              </Alert>
            )}

            {challengeToken ? (
              <form onSubmit={onSubmitMfa} className="space-y-4" noValidate>
                <Alert tone="info" title="需要双重验证">
                  请输入身份验证器中当前显示的 6 位动态验证码。
                </Alert>

                <FormField label="动态验证码" htmlFor="admin-mfa-code" required>
                  <Input
                    id="admin-mfa-code"
                    value={mfaCode}
                    onChange={(e) => {
                      if (errorMessage) setErrorMessage('');
                      setMfaCode(e.target.value.replace(/\D/g, '').slice(0, 6));
                    }}
                    placeholder="6 位数字验证码"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    autoFocus
                    className="h-10 tracking-[0.2em] tabular-nums"
                    startIcon={<KeyRound className="h-4 w-4" />}
                  />
                </FormField>

                <div className="flex items-center gap-2 pt-1">
                  <Button
                    type="button"
                    variant="outline"
                    className="h-10"
                    disabled={mfaSubmitting}
                    onClick={() => {
                      setChallengeToken(null);
                      setMfaCode('');
                      setErrorMessage('');
                    }}
                  >
                    <ArrowLeft className="h-4 w-4" />
                    返回
                  </Button>
                  <Button
                    type="submit"
                    variant="primary"
                    className="h-10 flex-1"
                    loading={mfaSubmitting}
                  >
                    验证并登录
                  </Button>
                </div>
              </form>
            ) : (
              <form onSubmit={onSubmitPassword} className="space-y-4" noValidate>
                <FormField
                  label="管理员账号"
                  htmlFor="admin-username"
                  required
                  error={errors.username?.message}
                >
                  <Input
                    id="admin-username"
                    type="text"
                    autoComplete="username"
                    autoFocus
                    placeholder="输入管理员账号"
                    className="h-10"
                    aria-invalid={Boolean(errors.username)}
                    startIcon={<User className="h-4 w-4" />}
                    {...register('username', {
                      onChange: () => {
                        if (errorMessage) setErrorMessage('');
                      },
                    })}
                  />
                </FormField>

                <FormField
                  label="登录密码"
                  htmlFor="admin-password"
                  required
                  error={errors.password?.message}
                >
                  <Input
                    id="admin-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    placeholder="输入登录密码"
                    className="h-10"
                    aria-invalid={Boolean(errors.password)}
                    startIcon={<Lock className="h-4 w-4" />}
                    endIcon={
                      <button
                        type="button"
                        aria-label={showPassword ? '隐藏密码' : '显示密码'}
                        onClick={() => setShowPassword((v) => !v)}
                        className="rounded p-1 text-[var(--a-fg-muted)] transition-colors hover:text-[var(--a-fg)]"
                      >
                        {showPassword ? (
                          <EyeOff className="h-4 w-4" />
                        ) : (
                          <Eye className="h-4 w-4" />
                        )}
                      </button>
                    }
                    {...register('password', {
                      onChange: () => {
                        if (errorMessage) setErrorMessage('');
                      },
                    })}
                  />
                </FormField>

                <div className="pt-1">
                  <Button
                    type="submit"
                    variant="primary"
                    className="h-10 w-full text-[14px] font-medium"
                    loading={isSubmitting}
                  >
                    登录后台
                  </Button>
                </div>
              </form>
            )}
          </div>
        </div>

        <p className="mt-4 text-center text-xs text-[var(--a-fg-subtle)]">
          仅限授权管理员访问 · 登录操作将记录安全审计日志
        </p>
      </main>
    </div>
  );
};

export default AdminLoginPage;
