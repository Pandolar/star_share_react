import React, { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { getCookie, clearAuthCookies } from '../../utils/cookies';
import { userInfoApi } from '../../services/userApi';
import { WechatEmailBindModal } from './WechatEmailBindModal';

/** Global WeChat gate and the explicit bind-email link from a rejected chat. */
export const WechatEmailBindGate: React.FC = () => {
  const location = useLocation();
  const [required, setRequired] = useState(false);
  const [chatRequired, setChatRequired] = useState(false);
  const chatLink = location.pathname === '/user-center' && new URLSearchParams(location.search).get('action') === 'bind_email';

  useEffect(() => {
    if (location.pathname === '/login' || location.pathname === '/jumpns') return undefined;
    const loginTarget = `/login?fromurl=${encodeURIComponent(location.pathname + location.search)}`;
    if (!getCookie('xuserid') || !getCookie('xtoken')) {
      if (chatLink) window.location.replace(loginTarget);
      return undefined;
    }
    const onAuthFailure = () => window.location.replace(loginTarget);
    if (chatLink) window.addEventListener('authFailure', onAuthFailure);
    let cancelled = false;
    void userInfoApi.getUserInfo().then((response) => {
      if (!cancelled && response.code === 20000) {
        setRequired(Boolean(response.data?.email_bind_required));
        setChatRequired(Boolean(chatLink && response.data?.chat_email_bind_required));
      }
    }).catch(() => undefined);
    return () => {
      cancelled = true;
      if (chatLink) window.removeEventListener('authFailure', onAuthFailure);
    };
  }, [chatLink, location.pathname, location.search]);

  useEffect(() => {
    const handler = () => setRequired(true);
    window.addEventListener('wechatEmailBindRequired', handler);
    return () => window.removeEventListener('wechatEmailBindRequired', handler);
  }, []);

  return (
    <WechatEmailBindModal
      isOpen={required || (chatLink && chatRequired)}
      onSuccess={() => {
        setRequired(false);
        setChatRequired(false);
        if (chatLink) {
          const referrer = document.referrer ? new URL(document.referrer) : null;
          const path = referrer?.origin === window.location.origin ? referrer.pathname : '';
          window.location.replace(/^\/c\/[\w-]+\/?$/.test(path) ? path : '/jumpns');
        } else {
          window.location.reload();
        }
      }}
      onCancel={chatLink && !required ? () => {
        window.location.replace('/user-center');
      } : undefined}
      onUseEmailLogin={() => {
        clearAuthCookies();
        window.location.href = '/login';
      }}
    />
  );
};

export default WechatEmailBindGate;
