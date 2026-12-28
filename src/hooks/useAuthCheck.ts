/**
 * 用户认证状态检查Hook
 * 检查cookie中的xuserid和xtoken，以及接口返回的code
 */
import { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from '../utils/toast';
import { getCookie } from '../utils/cookies';
import i18n from '../i18n';

interface AuthCheckOptions {
    // 是否在组件挂载时立即检查
    checkOnMount?: boolean;
    // 检查失败时是否显示倒计时
    showCountdown?: boolean;
    // 倒计时秒数
    countdownSeconds?: number;
}

export const useAuthCheck = (options: AuthCheckOptions = {}) => {
    const {
        checkOnMount = true,
        showCountdown = true,
        countdownSeconds = 3
    } = options;

    const navigate = useNavigate();
    const [isChecking, setIsChecking] = useState(false);
    const [isAuthenticated, setIsAuthenticated] = useState(true);
    const [countdown, setCountdown] = useState(0);

    // 检查cookie中的认证信息
    // 后端只校验 xuserid + xtoken（app/tools/check_tools.py: verify_token 查 redis xtoken_{xuserid}），
    // xy_uuid_token 仅用于 Casdoor code 流程与节点回跳 ticket，不是登录态的必要条件。
    // 若把它纳入判定，只缺这一件的已登录用户会被误判为过期并 3 秒后强制回首页。
    const checkCookieAuth = useCallback((): boolean => {
        // 统一用工具函数读取；当 Cookie 以 Host-Only 形式写入时，只会在当前域名可见
        const xuserid = getCookie('xuserid');
        const xtoken = getCookie('xtoken');
        return !!(xuserid && xtoken);
    }, []);

    // 处理认证失败
    const handleAuthFailure = useCallback((message: string = i18n.t('utils:auth.sessionExpired')) => {
        setIsAuthenticated(false);

        if (showCountdown) {
            let timeLeft = countdownSeconds;
            setCountdown(timeLeft);

            // 显示初始提示，持续时间设为倒计时时长，确保用户能看到完整提示
            toast.warning(i18n.t('utils:auth.expiredCountdown', { message, seconds: timeLeft }));

            const timer = setInterval(() => {
                timeLeft -= 1;
                setCountdown(timeLeft);

                if (timeLeft <= 0) {
                    clearInterval(timer);
                    navigate('/', { replace: true });
                }
                // 移除每秒的重复提示，只在页面上显示倒计时
            }, 1000);

            return () => clearInterval(timer);
        } else {
            toast.error(message);
            navigate('/', { replace: true });
        }
    }, [navigate, showCountdown, countdownSeconds]);

    // 检查接口响应的code（仅20009代表登录过期）
    const checkApiResponse = useCallback((response: any): boolean => {
        if (response && response.code !== undefined && Number(response.code) === 20009) {
            handleAuthFailure(i18n.t('utils:auth.sessionExpired'));
            return false;
        }
        return true;
    }, [handleAuthFailure]);

    // 执行完整的认证检查
    const performAuthCheck = useCallback(async (): Promise<boolean> => {
        setIsChecking(true);

        try {
            // 检查cookie
            if (!checkCookieAuth()) {
                handleAuthFailure(i18n.t('utils:auth.missingCredentials'));
                return false;
            }

            setIsAuthenticated(true);
            return true;
        } catch (error) {
            handleAuthFailure(i18n.t('utils:auth.checkFailed'));
            return false;
        } finally {
            setIsChecking(false);
        }
    }, [checkCookieAuth, handleAuthFailure]);

    // 组件挂载时检查认证状态
    useEffect(() => {
        if (checkOnMount) {
            performAuthCheck();
        }
    }, [checkOnMount, performAuthCheck]);

    return {
        isAuthenticated,
        isChecking,
        countdown,
        checkCookieAuth,
        checkApiResponse,
        performAuthCheck,
        handleAuthFailure
    };
}; 
