import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Lock, LogIn, User } from 'lucide-react';
import '../../admin/styles/admin.css';
import { BrandLogo } from '../../admin/components';
import { Alert, Button, FieldLabel, Input } from '../../admin/ui';
import distributorApiService from '../../services/distributorApi';
import { showToast } from '../../components/Toast';

const DistributorLoginPage: React.FC = () => {
    const navigate = useNavigate();
    const [username, setUsername] = useState('');
    const [password, setPassword] = useState('');
    const [passwordVisible, setPasswordVisible] = useState(false);
    const [loading, setLoading] = useState(false);
    const [sessionNotice, setSessionNotice] = useState('');

    useEffect(() => {
        if (distributorApiService.isLoggedIn()) {
            navigate('/distributor/home', { replace: true });
            return;
        }
        const notice = sessionStorage.getItem('distributorLoginNotice') || '';
        if (notice) {
            sessionStorage.removeItem('distributorLoginNotice');
            setSessionNotice(notice);
        }
    }, [navigate]);

    const handleLogin = async (event: React.FormEvent) => {
        event.preventDefault();
        if (!username.trim() || !password) {
            showToast('请输入分销商账号和密码', 'warning');
            return;
        }

        setLoading(true);
        try {
            const response = await distributorApiService.login({
                username: username.trim(),
                password,
            });
            if (response.code === 20000 && response.data) {
                localStorage.setItem('dtoken', response.data.dtoken);
                localStorage.setItem('distributor', JSON.stringify(response.data));
                showToast('登录成功', 'success');
                navigate('/distributor/home', { replace: true });
            } else {
                showToast(response.msg || '登录失败', 'error');
            }
        } catch (error: unknown) {
            const axiosError = error as { response?: { data?: { msg?: string } }; message?: string };
            const message = axiosError.response?.data?.msg || axiosError.message || '';
            showToast(message === 'Network Error' ? '登录服务暂时不可用，请稍后重试' : (message || '登录失败，请稍后重试'), 'error');
        } finally {
            setLoading(false);
        }
    };

    return (
        <main className="admin-v2 relative flex min-h-dvh w-full flex-col items-center justify-center px-4 py-10">
            <div className="w-full max-w-[400px] space-y-4">
                {sessionNotice && (
                    <Alert tone="warning" title={sessionNotice}>
                        这不是账号或密码错误，请重新提交正确账密即可。
                    </Alert>
                )}

                <div className="rounded-2xl border border-[var(--a-border)] bg-[var(--a-surface)] p-6 shadow-[var(--a-shadow-inset)] sm:p-7">
                    <div className="flex flex-col items-center text-center">
                        <BrandLogo size={42} />
                        <h1 className="mt-4 text-[20px] font-semibold tracking-tight text-[var(--a-fg)]">
                            分销商登录
                        </h1>
                        <p className="mt-1 text-[13px] text-[var(--a-fg-muted)]">
                            进入你的业务控制台
                        </p>
                    </div>

                    <form className="mt-6 space-y-4" onSubmit={handleLogin}>
                        <div>
                            <FieldLabel htmlFor="distributor-username" required>
                                分销商账号
                            </FieldLabel>
                            <Input
                                id="distributor-username"
                                type="text"
                                value={username}
                                onKeyDown={() => setSessionNotice('')}
                                onChange={(e) => setUsername(e.target.value)}
                                startIcon={<User className="h-4 w-4" />}
                                placeholder="输入分销商账号"
                                className="h-10"
                                autoComplete="username"
                                autoFocus
                                required
                            />
                        </div>

                        <div>
                            <FieldLabel htmlFor="distributor-password" required>
                                登录密码
                            </FieldLabel>
                            <Input
                                id="distributor-password"
                                type={passwordVisible ? 'text' : 'password'}
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                                onKeyDown={() => setSessionNotice('')}
                                startIcon={<Lock className="h-4 w-4" />}
                                placeholder="输入登录密码"
                                className="h-10"
                                endIcon={(
                                    <button
                                        type="button"
                                        aria-label={passwordVisible ? '隐藏密码' : '显示密码'}
                                        onClick={() => setPasswordVisible((visible) => !visible)}
                                        className="rounded p-1 text-[var(--a-fg-muted)] transition-colors hover:text-[var(--a-fg)]"
                                    >
                                        {passwordVisible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                                    </button>
                                )}
                                autoComplete="current-password"
                                required
                            />
                        </div>

                        <div className="pt-1">
                            <Button
                                className="h-10 w-full text-[14px] font-medium"
                                type="submit"
                                variant="primary"
                                loading={loading}
                            >
                                {!loading && <LogIn className="h-4 w-4" />}
                                登录控制台
                            </Button>
                        </div>
                    </form>
                </div>

                <Alert tone="info" title="无法登录或忘记密码？">
                    请联系平台管理员协助处理。
                </Alert>
            </div>
        </main>
    );
};

export default DistributorLoginPage;
