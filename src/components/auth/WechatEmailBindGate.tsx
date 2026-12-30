import React, { Suspense, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { getCookie, clearAuthCookies } from '../../utils/cookies';
import { userInfoApi } from '../../services/userApi';
import { lazyWithRetry } from '../../utils/lazyWithRetry';

const WechatEmailBindModal = lazyWithRetry(
  () => import('./WechatEmailBindModal').then((m) => ({ default: m.WechatEmailBindModal })),
  'WechatEmailBindModal',
);

/** Global WeChat gate and the explicit bind-email link from a rejected chat. */
export const WechatEmailBindGate: React.FC = () => {
  const location = useLocation();
  const [required, setRequired] = useState(false);
  const [chatRequired, setChatRequired] = useState(false);
  const chatLink = location.pathname === '/user-center' && new URLSearchParams(location.search).get('action') === 'bind_email';

  useEffect(() => {
    const userCenter = location.pathname === '/user-center';
    const loginPage = location.pathname === '/login';
    const loginTarget = `/login?fromurl=${encodeURIComponent(location.pathname + location.search)}`;
    let cancelled = false;
    let checking = false;
    setRequired(false);
    setChatRequired(false);

    const onAuthFailure = (event: Event) => {
      const binding = Boolean((event as CustomEvent).detail?.binding);
      if (cancelled || (!binding && (loginPage || location.pathname === '/jumpns'))) return;
      cancelled = true;
      setRequired(false);
      setChatRequired(false);
      if (binding || userCenter) {
        window.location.replace(loginPage ? location.pathname + location.search : loginTarget);
      }
    };

    // Public endpoints can return 20022 even with stale cookies. Only the
    // authenticated profile can authorize showing the binding form.
    const checkBinding = async () => {
      if (cancelled || checking || loginPage || location.pathname === '/jumpns') return;
      if (!getCookie('xuserid') || !getCookie('xtoken')) {
        if (chatLink) window.location.replace(loginTarget);
        return;
      }
      checking = true;
      try {
        const response = await userInfoApi.getUserInfo();
        if (!cancelled && response.code === 20000) {
          setRequired(Boolean(response.data?.email_bind_required));
          setChatRequired(Boolean(chatLink && response.data?.chat_email_bind_required));
        }
      } catch {
        // Session failures are handled by onAuthFailure. Network errors are
        // not evidence that the user needs to bind an email.
      } finally {
        checking = false;
      }
    };
    window.addEventListener('authFailure', onAuthFailure);
    window.addEventListener('wechatEmailBindRequired', checkBinding);
    void checkBinding();
    return () => {
      cancelled = true;
      window.removeEventListener('authFailure', onAuthFailure);
      window.removeEventListener('wechatEmailBindRequired', checkBinding);
    };
  }, [chatLink, location.pathname, location.search]);

  const modalOpen = required || (chatLink && chatRequired);
  if (!modalOpen) return null;

  return (
    <Suspense fallback={null}>
      <WechatEmailBindModal
        isOpen={modalOpen}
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
    </Suspense>
  );
};

export default WechatEmailBindGate;
