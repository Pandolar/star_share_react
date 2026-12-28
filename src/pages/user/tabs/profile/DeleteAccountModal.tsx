import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Button, Checkbox, Input, Modal, ModalBody, ModalContent, ModalFooter, ModalHeader, Radio, RadioGroup, Spinner } from '@heroui/react';
import { AlertTriangle, Send } from 'lucide-react';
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

  const loadPreview = async (generation: number) => {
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
  };

  useEffect(() => {
    const generation = ++modalGeneration.current;
    stopPolling();
    if (!isOpen) return;
    setPreview(null); setError(''); setCredential(''); setQrUrl(''); setRiskAccepted(false); setConfirmation(''); setCountdown(0);
    void loadPreview(generation);
    return () => {
      if (modalGeneration.current === generation) modalGeneration.current += 1;
      stopPolling();
    };
  }, [isOpen]);

  useEffect(() => {
    if (countdown <= 0) return;
    const timer = window.setTimeout(() => setCountdown((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [countdown]);

  const sendCode = async () => {
    setCodeSending(true); setError('');
    try {
      const response = await deleteAccountApi.sendCode();
      if (response.code !== 20000) throw new Error(response.msg || t('delete.sendCodeFailed'));
      setCountdown(60);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('delete.sendCodeFailed'));
    } finally { setCodeSending(false); }
  };

  const startWechatVerification = async () => {
    stopPolling();
    const requestGeneration = qrGeneration.current;
    const modalRequest = modalGeneration.current;
    setError(''); setCredential('');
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
            stopPolling(); setError(statusResponse.msg || t('delete.wechatInvalid')); return;
          }
          if (statusResponse.data.status === 'verified' && statusResponse.data.credential) {
            setCredential(statusResponse.data.credential); stopPolling();
          }
        } catch (err) {
          if (requestGeneration !== qrGeneration.current || modalRequest !== modalGeneration.current) return;
          stopPolling(); setError(err instanceof Error ? err.message : t('delete.wechatFailed'));
        }
      }, 2000);
    } catch (err) {
      if (requestGeneration === qrGeneration.current && modalRequest === modalGeneration.current) {
        setError(err instanceof Error ? err.message : t('delete.fetchQrFailed'));
      }
    }
  };

  useEffect(() => {
    if (!isOpen) { stopPolling(); return; }
    if (method === 'wechat' && preview && !qrUrl) void startWechatVerification();
    if (method !== 'wechat') stopPolling();
    // qrUrl 不应触发重启轮询；手动刷新按钮负责创建新二维码。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, method, preview]);

  const submit = async () => {
    if (!method || !credential || !riskAccepted || confirmation !== '永久注销') return;
    setSubmitting(true); setError('');
    try {
      const response = await deleteAccountApi.submit({ method, credential: method === 'password' ? btoa(credential) : credential, confirmation });
      if (response.code !== 20000 || !response.data.deleted) throw new Error(response.msg || t('delete.submitFailed'));
      clearAuthCookies();
      toast.success(t('account.deleted'));
      onDeleted();
    } catch (err) { setError(err instanceof Error ? err.message : t('delete.submitFailed')); }
    finally { setSubmitting(false); }
  };

  const blocked = !preview?.can_delete || Boolean(preview?.blockers.length);
  const canSubmit = Boolean(preview && !blocked && method && credential && riskAccepted && confirmation === '永久注销' && !submitting);

  return <Modal
    isOpen={isOpen}
    onClose={onClose}
    size="2xl"
    scrollBehavior="inside"
    isDismissable={!submitting}
    isKeyboardDismissDisabled={submitting}
    hideCloseButton={submitting}
  >
    <ModalContent>
      <ModalHeader className="flex items-center gap-2 text-danger"><AlertTriangle size={20} />{t('delete.title')}</ModalHeader>
      <ModalBody>
        {loading && <div className="flex justify-center py-12"><Spinner label={t('delete.loading')} /></div>}
        {error && <Alert color="danger" title={error} />}
        {preview && <div className="space-y-5">
          <Alert color="danger" variant="flat" title={t('delete.irreversibleTitle')} description={t('delete.irreversibleDesc')} />
          <div className="rounded-lg border border-default-200 p-4 text-sm"><p className="mb-2 font-medium">{t('delete.impactTitle')}</p><div className="grid grid-cols-2 gap-2 text-default-600"><span>{t('delete.impactPackages', { value: preview.consequences.packages })}</span><span>{t('delete.impactTeamMemberships', { value: preview.consequences.team_memberships })}</span><span>{t('delete.impactOwnedTeams', { value: preview.consequences.owned_teams })}</span><span>{t('delete.impactPendingOrders', { value: preview.consequences.pending_orders })}</span><span className="col-span-2">{t('delete.impactCashback', { value: preview.consequences.cashback_available })}</span></div></div>
          {blocked ? <Alert color="warning" title={t('delete.blockedTitle')} description={<ul className="list-disc pl-4">{preview.blockers.map((item) => <li key={item.code}>{item.message}</li>)}</ul>} /> : <>
            <RadioGroup label={t('delete.verifyTitle')} value={method || undefined} onValueChange={(value) => { setMethod(value as VerificationMethod); setCredential(''); setQrUrl(''); }}>
              {preview.verification_methods.map((item) => <Radio key={item} value={item}>{item === 'password' ? t('delete.methodPassword') : item === 'email' ? (preview.email ? t('delete.methodEmailWith', { email: preview.email }) : t('delete.methodEmail')) : t('delete.methodWechat')}</Radio>)}
            </RadioGroup>
            {method === 'password' && <Input label={t('delete.currentPassword')} type="password" value={credential} onValueChange={setCredential} />}
            {method === 'email' && <div className="flex gap-2"><Input label={t('delete.emailCode')} value={credential} onValueChange={setCredential} /><Button color="primary" variant="flat" isLoading={codeSending} isDisabled={codeSending || countdown > 0} onPress={sendCode} startContent={countdown ? undefined : <Send size={14} />}>{countdown > 0 ? t('countdown', { seconds: countdown }) : t('actions.sendCode')}</Button></div>}
            {method === 'wechat' && <div className="space-y-3"><p className="text-sm text-default-600">{t('delete.wechatScanHint')}</p>{qrUrl && <img src={qrUrl} alt={t('delete.wechatQrAlt')} className="mx-auto h-44 w-44" />}{credential && <Alert color="success" title={t('delete.wechatVerified')} />}{!credential && <Button variant="flat" onPress={() => void startWechatVerification()}>{t('wechat.refreshQr')}</Button>}</div>}
            <Checkbox isSelected={riskAccepted} onValueChange={setRiskAccepted}>{t('delete.riskCheckbox')}</Checkbox>
            <Input label={t('delete.confirmLabel')} value={confirmation} onValueChange={setConfirmation} />
          </>}
        </div>}
      </ModalBody>
      <ModalFooter><Button variant="light" onPress={onClose} isDisabled={submitting}>{t('actions.cancel')}</Button><Button color="danger" onPress={submit} isDisabled={!canSubmit} isLoading={submitting}>{t('delete.submit')}</Button></ModalFooter>
    </ModalContent>
  </Modal>;
};
