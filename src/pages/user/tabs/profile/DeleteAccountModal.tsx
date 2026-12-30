import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, Send } from 'lucide-react';
import {
  Alert,
  Button,
  Checkbox,
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  FieldLabel,
  Input,
} from '../../../../admin/ui';
import { ListSectionSkeleton } from '../../components/UserLoadingSkeleton';
import { deleteAccountApi, type DeleteAccountPreview } from '../../../../services/userApi';
import { clearAuthCookies } from '../../../../utils/cookies';
import { toast } from '../../../../utils/toast';

interface DeleteAccountModalProps {
  isOpen: boolean;
  onClose: () => void;
  onDeleted: () => void;
}

type VerificationMethod = 'password' | 'email' | 'wechat';

export const DeleteAccountModal: React.FC<DeleteAccountModalProps> = ({ isOpen, onClose, onDeleted }) => {
  const { t } = useTranslation('user-profile');
  const [preview, setPreview] = useState<DeleteAccountPreview | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [method, setMethod] = useState<VerificationMethod | null>(null);
  const [credential, setCredential] = useState('');
  const [codeSending, setCodeSending] = useState(false);
  const [countdown, setCountdown] = useState(0);
  const [qrUrl, setQrUrl] = useState('');
  const [riskAccepted, setRiskAccepted] = useState(false);
  const [confirmation, setConfirmation] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const pollTimer = useRef<number | null>(null);
  const qrGeneration = useRef(0);
  const modalGeneration = useRef(0);

  const stopPolling = () => {
    qrGeneration.current += 1;
    if (pollTimer.current !== null) window.clearInterval(pollTimer.current);
    pollTimer.current = null;
  };

  const loadPreview = useCallback(async (generation: number) => {
    setLoading(true);
    setError('');
    try {
      const response = await deleteAccountApi.preview();
      if (response.code !== 20000) throw new Error(response.msg || t('delete.loadFailed'));
      if (generation !== modalGeneration.current) return;
      setPreview(response.data);
      setMethod(response.data.verification_methods[0] || null);
    } catch (err) {
      if (generation === modalGeneration.current) {
        setError(err instanceof Error ? err.message : t('delete.loadFailed'));
      }
    } finally {
      if (generation === modalGeneration.current) setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    const generation = ++modalGeneration.current;
    stopPolling();
    if (!isOpen) return;
    setPreview(null);
    setError('');
    setCredential('');
    setQrUrl('');
    setRiskAccepted(false);
    setConfirmation('');
    setCountdown(0);
    void loadPreview(generation);
    return () => {
      if (modalGeneration.current === generation) modalGeneration.current += 1;
      stopPolling();
    };
  }, [isOpen, loadPreview]);

  useEffect(() => {
    if (countdown <= 0) return;
    const timer = window.setTimeout(() => setCountdown((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [countdown]);

  const sendCode = async () => {
    setCodeSending(true);
    setError('');
    try {
      const response = await deleteAccountApi.sendCode();
      if (response.code !== 20000) throw new Error(response.msg || t('delete.sendCodeFailed'));
      setCountdown(60);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('delete.sendCodeFailed'));
    } finally {
      setCodeSending(false);
    }
  };

  const startWechatVerification = async () => {
    stopPolling();
    const requestGeneration = qrGeneration.current;
    const modalRequest = modalGeneration.current;
    setError('');
    setCredential('');
    try {
      const response = await deleteAccountApi.wechatQr();
      if (requestGeneration !== qrGeneration.current || modalRequest !== modalGeneration.current) return;
      if (response.code !== 20000) throw new Error(response.msg || t('delete.fetchQrFailed'));
      setQrUrl(response.data.qr_code_url);
      pollTimer.current = window.setInterval(async () => {
        try {
          const statusResponse = await deleteAccountApi.wechatQrStatus(response.data.ticket);
          if (requestGeneration !== qrGeneration.current || modalRequest !== modalGeneration.current) return;
          if (statusResponse.code !== 20000) {
            stopPolling();
            setError(statusResponse.msg || t('delete.wechatInvalid'));
            return;
          }
          if (statusResponse.data.status === 'verified' && statusResponse.data.credential) {
            setCredential(statusResponse.data.credential);
            stopPolling();
          }
        } catch (err) {
          if (requestGeneration !== qrGeneration.current || modalRequest !== modalGeneration.current) return;
          stopPolling();
          setError(err instanceof Error ? err.message : t('delete.wechatFailed'));
        }
      }, 2000);
    } catch (err) {
      if (requestGeneration === qrGeneration.current && modalRequest === modalGeneration.current) {
        setError(err instanceof Error ? err.message : t('delete.fetchQrFailed'));
      }
    }
  };

  useEffect(() => {
    if (!isOpen) {
      stopPolling();
      return;
    }
    if (method === 'wechat' && preview && !qrUrl) void startWechatVerification();
    if (method !== 'wechat') stopPolling();
    // qrUrl 不应触发重启轮询；手动刷新按钮负责创建新二维码。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, method, preview]);

  const submit = async () => {
    if (!method || !credential || !riskAccepted || confirmation !== '永久注销') return;
    setSubmitting(true);
    setError('');
    try {
      const response = await deleteAccountApi.submit({
        method,
        credential: method === 'password' ? btoa(credential) : credential,
        confirmation,
      });
      if (response.code !== 20000 || !response.data.deleted) throw new Error(response.msg || t('delete.submitFailed'));
      clearAuthCookies();
      toast.success(t('account.deleted'));
      onDeleted();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('delete.submitFailed'));
    } finally {
      setSubmitting(false);
    }
  };

  const blocked = !preview?.can_delete || Boolean(preview?.blockers.length);
  const canSubmit = Boolean(preview && !blocked && method && credential && riskAccepted && confirmation === '永久注销' && !submitting);

  return (
    <Dialog open={isOpen} onOpenChange={(open) => { if (!open && !submitting) onClose(); }}>
      <DialogContent
        size="lg"
        hideClose={submitting}
        onInteractOutside={(event) => {
          if (submitting) event.preventDefault();
        }}
        onEscapeKeyDown={(event) => {
          if (submitting) event.preventDefault();
        }}
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-[var(--a-danger)]">
            <AlertTriangle size={18} aria-hidden="true" />
            <span>{t('delete.title')}</span>
          </DialogTitle>
        </DialogHeader>
        <DialogBody className="space-y-4">
          {loading && <ListSectionSkeleton rows={3} compact label={t('delete.loading')} />}
          {error && <Alert tone="danger" title={error} />}
          {preview && (
            <div className="space-y-5">
              <Alert tone="danger" title={t('delete.irreversibleTitle')}>
                {t('delete.irreversibleDesc')}
              </Alert>

              <div className="rounded-xl border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-4 text-sm">
                <p className="mb-2 font-medium text-[var(--a-fg)]">{t('delete.impactTitle')}</p>
                <div className="grid grid-cols-2 gap-2 text-[var(--a-fg-muted)]">
                  <span>{t('delete.impactPackages', { value: preview.consequences.packages })}</span>
                  <span>{t('delete.impactTeamMemberships', { value: preview.consequences.team_memberships })}</span>
                  <span>{t('delete.impactOwnedTeams', { value: preview.consequences.owned_teams })}</span>
                  <span>{t('delete.impactPendingOrders', { value: preview.consequences.pending_orders })}</span>
                  <span className="col-span-2">{t('delete.impactCashback', { value: preview.consequences.cashback_available })}</span>
                </div>
              </div>

              {blocked ? (
                <Alert tone="warning" title={t('delete.blockedTitle')}>
                  <ul className="list-disc pl-4">
                    {preview.blockers.map((item) => (
                      <li key={item.code}>{item.message}</li>
                    ))}
                  </ul>
                </Alert>
              ) : (
                <>
                  <fieldset className="space-y-2">
                    <legend className="mb-2 text-xs font-medium text-[var(--a-fg-muted)]">
                      {t('delete.verifyTitle')}
                    </legend>
                    <div className="space-y-2" role="radiogroup">
                      {preview.verification_methods.map((item) => {
                        const selected = method === item;
                        const label =
                          item === 'password'
                            ? t('delete.methodPassword')
                            : item === 'email'
                              ? preview.email
                                ? t('delete.methodEmailWith', { email: preview.email })
                                : t('delete.methodEmail')
                              : t('delete.methodWechat');
                        return (
                          <label
                            key={item}
                            className={`flex cursor-pointer items-center gap-3 rounded-xl border px-3.5 py-2.5 text-sm transition-colors ${
                              selected
                                ? 'border-[var(--a-primary)] bg-[var(--a-primary-soft)] text-[var(--a-fg)]'
                                : 'border-[var(--a-border)] bg-[var(--a-surface)] text-[var(--a-fg)] hover:bg-[var(--a-surface-subtle)]'
                            }`}
                          >
                            <input
                              type="radio"
                              name="delete-account-verification-method"
                              value={item}
                              checked={selected}
                              onChange={() => {
                                setMethod(item as VerificationMethod);
                                setCredential('');
                                setQrUrl('');
                              }}
                              className="h-4 w-4 shrink-0 accent-[var(--a-primary)]"
                            />
                            <span className="font-medium">{label}</span>
                          </label>
                        );
                      })}
                    </div>
                  </fieldset>

                  {method === 'password' && (
                    <div>
                      <FieldLabel htmlFor="delete-account-password">{t('delete.currentPassword')}</FieldLabel>
                      <Input
                        id="delete-account-password"
                        type="password"
                        autoComplete="current-password"
                        value={credential}
                        onChange={(e) => setCredential(e.target.value)}
                      />
                    </div>
                  )}

                  {method === 'email' && (
                    <div>
                      <FieldLabel htmlFor="delete-account-email-code">{t('delete.emailCode')}</FieldLabel>
                      <div className="flex items-center gap-2">
                        <Input
                          id="delete-account-email-code"
                          autoComplete="one-time-code"
                          inputMode="numeric"
                          value={credential}
                          onChange={(e) => setCredential(e.target.value)}
                          className="flex-1"
                        />
                        <Button
                          variant="secondary"
                          size="sm"
                          loading={codeSending}
                          disabled={codeSending || countdown > 0}
                          onClick={sendCode}
                        >
                          {!countdown && !codeSending && <Send size={14} aria-hidden="true" />}
                          {countdown > 0 ? t('countdown', { seconds: countdown }) : t('actions.sendCode')}
                        </Button>
                      </div>
                    </div>
                  )}

                  {method === 'wechat' && (
                    <div className="space-y-3">
                      <p className="text-sm text-[var(--a-fg-muted)]">{t('delete.wechatScanHint')}</p>
                      {qrUrl && (
                        <img
                          src={qrUrl}
                          alt={t('delete.wechatQrAlt')}
                          className="mx-auto h-44 w-44 rounded-xl border border-[var(--a-border)] bg-white p-1"
                        />
                      )}
                      {credential && <Alert tone="success" title={t('delete.wechatVerified')} />}
                      {!credential && (
                        <Button variant="secondary" size="sm" onClick={() => void startWechatVerification()}>
                          {t('wechat.refreshQr')}
                        </Button>
                      )}
                    </div>
                  )}

                  <label className="flex cursor-pointer select-none items-start gap-2.5 text-sm text-[var(--a-fg)]">
                    <Checkbox
                      checked={riskAccepted}
                      onCheckedChange={(v) => setRiskAccepted(v === true)}
                      className="mt-0.5"
                    />
                    <span className="leading-snug">{t('delete.riskCheckbox')}</span>
                  </label>

                  <div>
                    <FieldLabel htmlFor="delete-account-confirmation">{t('delete.confirmLabel')}</FieldLabel>
                    <Input
                      id="delete-account-confirmation"
                      autoComplete="off"
                      value={confirmation}
                      onChange={(e) => setConfirmation(e.target.value)}
                    />
                  </div>
                </>
              )}
            </div>
          )}
        </DialogBody>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose} disabled={submitting}>
            {t('actions.cancel')}
          </Button>
          <Button variant="danger" onClick={submit} disabled={!canSubmit} loading={submitting}>
            {t('delete.submit')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
