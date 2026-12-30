import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MessageCircle, AlertCircle } from 'lucide-react';
import {
  Alert,
  Button,
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  VeynodeSpinner,
} from '../../../../admin/ui';
import { getWechatQRCode, checkWechatLoginStatus } from '../../../../services/authApi';
import { userInfoApi } from '../../../../services/userApi';
import { getCookie } from '../../../../utils/cookies';

interface WechatBindModalProps {
  isOpen: boolean;
  onClose: () => void;
  onBindSuccess: () => Promise<void> | void;
}

type QrStatus = 'loading' | 'active' | 'expired' | 'scanned' | 'registered';

export const WechatBindModal: React.FC<WechatBindModalProps> = ({ isOpen, onClose, onBindSuccess }) => {
  const { t } = useTranslation('user-profile');
  const [qrUrl, setQrUrl] = useState('');
  const [qrStatus, setQrStatus] = useState<QrStatus>('loading');
  const [binding, setBinding] = useState(false);
  const [error, setError] = useState('');

  const [showRegisteredConfirm, setShowRegisteredConfirm] = useState(false);
  const [pendingToken, setPendingToken] = useState('');

  const pollingRef = useRef<NodeJS.Timeout | null>(null);
  const timeoutRef = useRef<NodeJS.Timeout | null>(null);
  const bindingRef = useRef(false);

  const cleanupTimers = () => {
    if (pollingRef.current) {
      clearInterval(pollingRef.current);
      pollingRef.current = null;
    }
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
  };

  const doBind = async (wechatTempToken: string) => {
    setBinding(true);
    bindingRef.current = true;
    try {
      const xuserid = getCookie('xuserid');
      const xtoken = getCookie('xtoken');
      if (!xuserid || !xtoken) throw new Error(t('wechat.userInfoFailed'));

      const response = await userInfoApi.wechatBind({
        is_bind: true,
        wechat_temp_token: wechatTempToken,
        xuserid: parseInt(xuserid),
        xtoken,
      });
      if (response.code === 20000) {
        await onBindSuccess();
        onClose();
      } else {
        setError(response.msg || t('wechat.bindFailed'));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('wechat.bindFailed'));
    } finally {
      setBinding(false);
      bindingRef.current = false;
    }
  };

  const startPolling = (ticket: string) => {
    if (pollingRef.current) clearInterval(pollingRef.current);

    pollingRef.current = setInterval(async () => {
      if (bindingRef.current) return;
      try {
        const statusData = await checkWechatLoginStatus(ticket);
        if (statusData?.wechat_temp_token) {
          setQrStatus('scanned');
          cleanupTimers();
          if (statusData.registered) {
            setPendingToken(statusData.wechat_temp_token);
            setShowRegisteredConfirm(true);
          } else {
            await doBind(statusData.wechat_temp_token);
          }
        } else if (statusData?.xtoken && statusData?.xuserid && !statusData?.wechat_temp_token) {
          setQrStatus('registered');
          setError(t('wechat.alreadyRegisteredCannotBind'));
          cleanupTimers();
        }
      } catch (err: any) {
        if (err?.message?.includes('二维码已过期')) {
          setQrStatus('expired');
          cleanupTimers();
        }
      }
    }, 2000);
  };

  const fetchQR = async () => {
    setQrStatus('loading');
    setError('');
    cleanupTimers();
    try {
      const data = await getWechatQRCode('bind');
      setQrUrl(data.qr_code_url);
      setQrStatus('active');
      startPolling(data.ticket);

      timeoutRef.current = setTimeout(() => {
        setQrStatus('expired');
        if (pollingRef.current) {
          clearInterval(pollingRef.current);
          pollingRef.current = null;
        }
      }, 2 * 60 * 1000);
    } catch {
      setQrStatus('expired');
      setError(t('wechat.fetchQrFailed'));
    }
  };

  // 弹窗开启时启动；关闭时清理
  useEffect(() => {
    if (isOpen) {
      fetchQR();
    } else {
      cleanupTimers();
      setShowRegisteredConfirm(false);
      setPendingToken('');
      setError('');
    }
    return cleanupTimers;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const handleClose = () => {
    cleanupTimers();
    onClose();
  };

  return (
    <>
      <Dialog open={isOpen} onOpenChange={(open) => { if (!open) handleClose(); }}>
        <DialogContent size="sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <MessageCircle size={18} className="text-[var(--a-success)]" aria-hidden="true" />
              <span>{t('wechat.title')}</span>
            </DialogTitle>
          </DialogHeader>
          <DialogBody className="text-center">
            <div className="space-y-4">
              <p className="text-sm text-[var(--a-fg-muted)]">{t('wechat.scanHint')}</p>
              {error && (
                <Alert tone="danger" className="text-left">
                  <span className="text-xs text-[var(--a-danger)]">{error}</span>
                </Alert>
              )}

              <div className="flex justify-center">
                {qrStatus === 'loading' ? (
                  <div className="flex h-48 w-48 items-center justify-center rounded-xl border-2 border-dashed border-[var(--a-border-strong)] bg-[var(--a-surface-subtle)]">
                    <div className="text-center">
                      <VeynodeSpinner className="mx-auto h-6 w-6 text-[var(--a-primary)]" />
                      <p className="mt-2 text-sm text-[var(--a-fg-muted)]">{t('wechat.generating')}</p>
                    </div>
                  </div>
                ) : qrStatus === 'active' ? (
                  <div className="relative">
                    <img
                      src={qrUrl}
                      alt={t('wechat.qrAlt')}
                      className="h-48 w-48 rounded-xl border border-[var(--a-border)] bg-white p-1"
                    />
                    {binding && (
                      <div className="absolute inset-0 flex items-center justify-center rounded-xl bg-[rgba(0,0,0,0.55)]">
                        <div className="text-center text-white">
                          <VeynodeSpinner className="mx-auto h-6 w-6 text-white" />
                          <p className="mt-2 text-sm">{t('wechat.binding')}</p>
                        </div>
                      </div>
                    )}
                  </div>
                ) : qrStatus === 'scanned' ? (
                  <div className="flex h-48 w-48 items-center justify-center rounded-xl border-2 border-[var(--a-success-border)] bg-[var(--a-success-soft)] p-3">
                    <div className="text-center">
                      <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-[var(--a-success)] text-white">
                        <svg className="h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 13l4 4L19 7" />
                        </svg>
                      </div>
                      <p className="text-sm font-medium text-[var(--a-success)]">{t('wechat.scanned')}</p>
                      <p className="mt-1 text-xs text-[var(--a-fg-muted)]">
                        {showRegisteredConfirm ? t('wechat.waitingConfirm') : t('wechat.bindingProgress')}
                      </p>
                    </div>
                  </div>
                ) : qrStatus === 'registered' ? (
                  <div className="flex h-48 w-48 items-center justify-center rounded-xl border-2 border-[var(--a-warning-border)] bg-[var(--a-warning-soft)] p-3">
                    <div className="text-center">
                      <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-[var(--a-warning)] text-white">
                        <svg className="h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.732-.833-2.5 0L4.232 15.5c-.77.833.192 2.5 1.732 2.5z" />
                        </svg>
                      </div>
                      <p className="mb-1 text-sm font-medium text-[var(--a-warning)]">{t('wechat.registeredTitle')}</p>
                      <p className="mb-3 text-xs text-[var(--a-fg-muted)]">{t('wechat.registeredDesc')}</p>
                      <Button size="xs" variant="primary" onClick={fetchQR}>
                        {t('wechat.refetchQr')}
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="flex h-48 w-48 items-center justify-center rounded-xl border-2 border-dashed border-[var(--a-border-strong)] bg-[var(--a-surface-subtle)] p-3">
                    <div className="text-center">
                      <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-[var(--a-fg-subtle)] text-white">
                        <svg className="h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                        </svg>
                      </div>
                      <p className="mb-2 text-sm text-[var(--a-fg-muted)]">{t('wechat.expired')}</p>
                      <Button size="xs" variant="primary" onClick={fetchQR}>
                        {t('wechat.refreshQr')}
                      </Button>
                    </div>
                  </div>
                )}
              </div>

              <div className="space-y-1.5 text-center">
                <p className="text-xs text-[var(--a-fg-subtle)]">{t('wechat.footerHint')}</p>
                <p className="text-xs text-[var(--a-fg-subtle)]">{t('wechat.warning')}</p>
              </div>
            </div>
          </DialogBody>
          <DialogFooter>
            <Button variant="outline" onClick={handleClose}>
              {t('actions.cancel')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={showRegisteredConfirm} onOpenChange={setShowRegisteredConfirm}>
        <DialogContent size="sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertCircle size={18} className="text-[var(--a-warning)]" aria-hidden="true" />
              <span>{t('wechat.confirmTitle')}</span>
            </DialogTitle>
          </DialogHeader>
          <DialogBody>
            <div className="space-y-2 text-sm text-[var(--a-fg-muted)]">
              <p>{t('wechat.confirmDesc1')}</p>
              <p className="font-medium text-[var(--a-warning)]">{t('wechat.confirmDesc2')}</p>
              <ul className="list-disc space-y-1 pl-5">
                <li>{t('wechat.confirmLi1')}</li>
                <li>{t('wechat.confirmLi2')}</li>
              </ul>
              <p>{t('wechat.confirmDesc3')}</p>
            </div>
          </DialogBody>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowRegisteredConfirm(false)}>
              {t('actions.cancel')}
            </Button>
            <Button
              variant="warningSoft"
              onClick={async () => {
                const token = pendingToken;
                setShowRegisteredConfirm(false);
                if (token) await doBind(token);
              }}
            >
              {t('wechat.continueBind')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
};
