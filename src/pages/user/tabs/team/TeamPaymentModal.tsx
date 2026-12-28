import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Card, CardBody, Chip, Modal, ModalBody, ModalContent, ModalFooter, ModalHeader, Progress, Spinner, Switch, Tooltip } from '@heroui/react';
import { motion } from 'framer-motion';
import { CheckCircle2, Clock3, ExternalLink, MessageCircle, QrCode, ReceiptText, RefreshCw, TriangleAlert, UserRoundCog } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { orderUserApi, teamUserApi, type InvoiceEligibility, type TeamCheckout, type PaymentMethod } from '../../../../services/userApi';
import { PaymentMethodSelector, paymentMethodLabel } from '../../../../components/PaymentMethodSelector';
import { toast } from '../../../../utils/toast';
import { celebrateSuccess } from '../../../../utils/confetti';
import { getCheckoutRemainingMs } from '../subscription/checkoutExpiry';
import { generateQRCodeDataUrl } from '../subscription/qrCode';
import { useIsMobile } from '../../../../hooks/useIsMobile';
import { formatDateTime, formatMoney, formatNumber } from '../../../../i18n/format';

interface TeamPaymentModalProps {
  isOpen: boolean;
  methods: readonly PaymentMethod[];
  checkout: TeamCheckout | null;
  onClose: () => void;
  onSuccess: () => void | Promise<void>;
  onExpired: () => void | Promise<void>;
  onCreateInvoiceOrder: () => Promise<TeamCheckout | null>;
  onCheckoutChange?: (checkout: TeamCheckout) => void;
}

type PaymentState = 'pending' | 'success' | 'expired' | 'failed' | 'review';

const ACTION_LABELS: Record<string, string> = {
  initial: 'payment.action.initial',
  change: 'payment.action.change',
  renewal: 'payment.action.renewal',
  expand: 'payment.action.expand',
};

const formatCountdown = (remainingMs: number) => {
  const seconds = Math.max(0, Math.ceil(remainingMs / 1000));
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
};
const INVOICE_REASON: Record<string, string> = {
  invoice_disabled: 'payment.invoiceReason.invoiceDisabled',
  below_threshold: 'payment.invoiceReason.belowThreshold',
  email_unbound: 'payment.invoiceReason.emailUnbound',
  email_not_allowed: 'payment.invoiceReason.emailNotAllowed',
  billing_profile_missing: 'payment.invoiceReason.billingProfileMissing',
  non_self_site: 'payment.invoiceReason.nonSelfSite',
};

export const TeamPaymentModal: React.FC<TeamPaymentModalProps> = ({
  isOpen,
  methods,
  checkout,
  onClose,
  onSuccess,
  onExpired,
  onCreateInvoiceOrder,
  onCheckoutChange,
}) => {
  const { t } = useTranslation('user-team');
  const navigate = useNavigate();
  const isMobileDevice = useIsMobile();
  const [paymentState, setPaymentState] = useState<PaymentState>('pending');
  const [remainingMs, setRemainingMs] = useState(0);
  const [manualChecking, setManualChecking] = useState(false);
  const [invoiceSelected, setInvoiceSelected] = useState(false);
  const [invoiceEligibility, setInvoiceEligibility] = useState<InvoiceEligibility | null>(null);
  const [invoiceEligibilityLoading, setInvoiceEligibilityLoading] = useState(false);
  const [invoiceCreationFailed, setInvoiceCreationFailed] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(checkout?.pay_type || 'wxpay');
  const [switchingMethod, setSwitchingMethod] = useState(false);
  const settledRef = useRef(false);
  const requestRef = useRef(0);
  const deadlineRef = useRef<{ checkoutId: string; deadline: number } | null>(null);
  const activeCheckoutRef = useRef<string | null>(null);
  const checkoutSnapshotRef = useRef(checkout);
  checkoutSnapshotRef.current = checkout;
  const onSuccessRef = useRef(onSuccess);
  const onExpiredRef = useRef(onExpired);
  useEffect(() => { onSuccessRef.current = onSuccess; }, [onSuccess]);
  useEffect(() => { onExpiredRef.current = onExpired; }, [onExpired]);

  useEffect(() => {
    activeCheckoutRef.current = isOpen ? checkout?.checkout_id || null : null;
    if (!isOpen) requestRef.current += 1;
  }, [checkout?.checkout_id, isOpen]);

  const finishSuccess = useCallback(async () => {
    if (settledRef.current) return;
    settledRef.current = true;
    setPaymentState('success');
    celebrateSuccess();
    await onSuccessRef.current();
  }, []);

  const finishExpired = useCallback(async () => {
    if (settledRef.current) return;
    settledRef.current = true;
    setPaymentState('expired');
    await onExpiredRef.current();
  }, []);

  const checkStatus = useCallback(async () => {
    const checkoutId = checkout?.checkout_id;
    if (!checkoutId || settledRef.current) return;
    try {
      const response = await orderUserApi.getCheckoutStatus(checkoutId);
      if (activeCheckoutRef.current !== checkoutId || settledRef.current || response.code !== 20000 || !response.data) return;
      if (!response.data.paid && (response.data.payment_requires_review || response.data.payment_received)) {
        settledRef.current = Boolean(response.data.payment_requires_review);
        setPaymentState('review');
        return;
      }
      if (response.data.paid) {
        await finishSuccess();
        return;
      }
      const order = response.data.orders.find((item) => item.order_id === checkout.order_id);
      const allFailed = response.data.orders.length > 0 && response.data.orders.every((item) => item.status === 'failed');
      if ((order?.status === 'failed' && allFailed) || response.data.expires_in_seconds === 0) {
        if (activeCheckoutRef.current === checkoutId && !settledRef.current) await finishExpired();
      }
    } catch {
      // A transient polling failure must not replace the recoverable payment state.
    }
  }, [checkout, finishExpired, finishSuccess]);

  useEffect(() => {
    if (!isOpen || !checkout?.checkout_id) return;
    settledRef.current = false;
    if (checkout.settled) { void finishSuccess(); return; }
    setPaymentState('pending');
    setManualChecking(false);
    const initialRemaining = getCheckoutRemainingMs(checkoutSnapshotRef.current || {});
    if (!deadlineRef.current || deadlineRef.current.checkoutId !== checkout.checkout_id) {
      deadlineRef.current = { checkoutId: checkout.checkout_id, deadline: Date.now() + initialRemaining };
    }
  }, [checkout?.checkout_id, checkout?.settled, finishSuccess, isOpen]);

  useEffect(() => {
    if (!isOpen || !deadlineRef.current || (paymentState !== 'pending' && paymentState !== 'failed')) return;
    const deadline = deadlineRef.current.deadline;
    setRemainingMs(Math.max(0, deadline - Date.now()));

    const countdown = window.setInterval(() => {
      const next = Math.max(0, deadline - Date.now());
      setRemainingMs(next);
      if (next === 0) void checkStatus();
    }, 1000);
    return () => window.clearInterval(countdown);
  }, [checkout?.checkout_id, checkStatus, isOpen, paymentState]);

  useEffect(() => {
    const invoiceCheckout = checkoutSnapshotRef.current;
    if (!isOpen || !invoiceCheckout) return;
    setInvoiceSelected(Boolean(invoiceCheckout.invoice_requested));
    setInvoiceCreationFailed(false);
    setInvoiceEligibility(null);
    setInvoiceEligibilityLoading(true);
    let cancelled = false;
    void teamUserApi.getInvoiceEligibility(invoiceCheckout.package_id, invoiceCheckout.seat_count, invoiceCheckout.checkout_id)
      .then((response) => {
        if (!cancelled) setInvoiceEligibility(response.code === 20000 ? response.data || null : null);
      })
      .catch(() => {
        if (!cancelled) setInvoiceEligibility(null);
      })
      .finally(() => {
        if (!cancelled) setInvoiceEligibilityLoading(false);
      });
    return () => { cancelled = true; };
  }, [checkout?.checkout_id, checkout?.package_id, checkout?.seat_count, checkout?.invoice_requested, isOpen]);

  useEffect(() => {
    if (isOpen && checkout?.checkout_id) setPaymentMethod(checkout.pay_type || 'wxpay');
  }, [checkout?.checkout_id, checkout?.pay_type, isOpen]);

  useEffect(() => {
    if (!isOpen || !checkout?.checkout_id || settledRef.current || (paymentState !== 'pending' && paymentState !== 'review')) return;
    void checkStatus();
    const polling = window.setInterval(() => void checkStatus(), 1800);
    return () => window.clearInterval(polling);
  }, [checkStatus, checkout?.checkout_id, isOpen, paymentState]);

  const handleInvoiceSwitch = async (selected: boolean) => {
    if (!selected) {
      setInvoiceSelected(false);
      return;
    }
    setInvoiceSelected(true);
    if (checkout?.invoice_requested || !invoiceEligibility?.eligible) return;
    setInvoiceCreationFailed(false);
    const created = await onCreateInvoiceOrder();
    if (!created) setInvoiceCreationFailed(true);
  };

  const handlePaymentMethodChange = async (method: PaymentMethod) => {
    if (!checkout?.checkout_id || method === paymentMethod || switchingMethod || settledRef.current) return;
    const checkoutId = checkout.checkout_id;
    const requestId = ++requestRef.current;
    setSwitchingMethod(true);
    try {
      const response = await orderUserApi.getCheckoutPayment(checkoutId, method, Boolean(checkout.invoice_requested), isMobileDevice ? 'mobile' : 'pc');
      if (requestRef.current !== requestId || activeCheckoutRef.current !== checkoutId || settledRef.current) return;
      if (response.code !== 20000 || !response.data) throw new Error(response.msg || t('payment.errors.switchMethod'));
      const payment = response.data;
      const nextCheckout: TeamCheckout = {
        ...checkout,
        order_id: payment.order_id,
        checkout_id: payment.checkout_id,
        pay_type: payment.pay_type,
        payment_url: payment.payment_url,
        qr_code: payment.qr_code || '',
        payable_amount: payment.payable_amount,
        invoice_requested: payment.invoice_requested,
        expires_at: payment.expires_at,
        expires_in_seconds: payment.expires_in_seconds,
      };
      setPaymentMethod(payment.pay_type);
      onCheckoutChange?.(nextCheckout);
    } catch (requestError) {
      if (requestRef.current === requestId) toast.error(requestError instanceof Error ? requestError.message : t('payment.errors.switchMethod'));
    } finally {
      if (requestRef.current === requestId) setSwitchingMethod(false);
    }
  };

  const goToInvoiceProfile = (openEdit: 'email' | 'billing_profile') => {
    onClose();
    navigate('/user-center?tab=profile', { state: { openEdit } });
  };

  const handleManualCheck = async () => {
    const checkoutId = checkout?.checkout_id;
    if (!checkoutId) return;
    if (paymentState === 'expired') settledRef.current = false;
    setManualChecking(true);
    try {
      const response = await orderUserApi.getCheckoutStatus(checkoutId);
      if (activeCheckoutRef.current !== checkoutId || settledRef.current) return;
      if (response.code !== 20000 || !response.data) throw new Error(response.msg || t('payment.errors.checkStatus'));
      if (response.data.payment_requires_review) {
        settledRef.current = true;
        setPaymentState('review');
        return;
      }
      await Promise.all(response.data.orders.filter((order) => order.can_verify ?? order.status === 'pending').map((order) => orderUserApi.forceGetPayStatus(order.order_id)));
      if (activeCheckoutRef.current !== checkoutId || settledRef.current) return;
      await checkStatus();
    } catch (requestError) {
      if (activeCheckoutRef.current === checkoutId && !settledRef.current) {
        if (paymentState !== 'expired') setPaymentState('failed');
        toast.error(requestError instanceof Error ? requestError.message : t('payment.errors.checkStatus'));
      }
    } finally {
      if (activeCheckoutRef.current === checkoutId) setManualChecking(false);
    }
  };

  const qrCodeValue = checkout?.qr_code || checkout?.payment_url || '';
  const activeMethodEnabled = Boolean(checkout?.pay_type && methods.includes(checkout.pay_type));
  const actionLabel = t(ACTION_LABELS[checkout?.action || ''] || 'payment.action.default');
  const methodLabel = paymentMethodLabel(checkout?.pay_type || paymentMethod);
  const jumpText = methodLabel === '支付宝' ? t('payment.jump.alipay') : t('payment.jump.wechat');
  const totalMinutes = 10 * 60 * 1000;
  const progressValue = Math.max(0, Math.min(100, (remainingMs / totalMinutes) * 100));
  const invoicePoints = Number(checkout?.invoice_snapshot?.surcharge_rate || invoiceEligibility?.surcharge_rate || 0) * 100;
  const paymentReady = !invoiceSelected || Boolean(checkout?.invoice_requested);
  const paymentBusy = switchingMethod || manualChecking;
  return (
    <Modal isOpen={isOpen} onClose={onClose} size="lg" placement="center" scrollBehavior="inside">
      <ModalContent>
        <ModalHeader className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-success-50 text-success-600">
            <QrCode className="h-5 w-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2 text-lg font-semibold">{t('payment.header.title')}{checkout?.invoice_requested && <Chip size="sm" color="primary" variant="flat">{t('payment.header.invoiceBadge')}</Chip>}</div>
            <div className="text-xs font-normal text-default-500">{actionLabel}</div>
          </div>
        </ModalHeader>
        <ModalBody className="pb-5">
          {paymentState === 'success' ? (
            <motion.div
              className="flex min-h-[320px] flex-col items-center justify-center gap-4 text-center"
              initial={{ opacity: 0, scale: 0.94 }}
              animate={{ opacity: 1, scale: 1 }}
            >
              <CheckCircle2 className="h-20 w-20 text-success" />
              <div>
                <h3 className="text-2xl font-bold text-success">{t('payment.success.title')}</h3>
                <p className="mt-2 text-sm text-default-500">{t('payment.success.desc')}</p>
              </div>
              <Button color="primary" startContent={<MessageCircle size={16} />} onPress={() => { onClose(); navigate('/jumpns'); }}>{t('payment.success.backToChat')}</Button>
            </motion.div>
          ) : paymentState === 'review' ? (
            <div className="flex min-h-[280px] flex-col items-center justify-center gap-4 text-center">
              <TriangleAlert className="h-14 w-14 text-warning" />
              <div>
                <h3 className="text-xl font-semibold">{t('payment.review.title')}</h3>
                <p className="mt-2 text-sm text-default-500">{t('payment.review.desc')}</p>
                <p className="mt-2 text-sm">{t('payment.review.orderId', { id: checkout?.order_id || '' })}</p>
              </div>
            </div>
          ) : paymentState === 'expired' ? (
            <div className="flex min-h-[280px] flex-col items-center justify-center gap-4 text-center">
              <TriangleAlert className="h-14 w-14 text-warning" />
              <div>
                <h3 className="text-xl font-semibold">{t('payment.expired.title')}</h3>
                <p className="mt-2 text-sm text-default-500">{t('payment.expired.desc')}</p>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <PaymentMethodSelector methods={methods} value={checkout?.pay_type || paymentMethod} onChange={(method) => void handlePaymentMethodChange(method)} isDisabled={paymentBusy || !checkout?.checkout_id} isLoading={switchingMethod} />
              {!activeMethodEnabled && <p className="rounded-lg bg-warning-50 px-4 py-3 text-center text-sm text-warning-700">{t('payment.methodClosed')}</p>}
              {switchingMethod && <div className="flex items-center justify-center gap-2 py-8 text-sm text-default-500"><Spinner size="sm" />{t('payment.switchingMethod')}</div>}
              <Card shadow="none" className="border border-default-200 bg-default-50">
                <CardBody className="grid gap-3 p-4 sm:grid-cols-3">
                  <div>
                    <p className="text-xs text-default-500">{t('payment.summary.plan')}</p>
                    <p className="mt-1 font-semibold">{checkout?.package_name || t('teamTab.planFallback', { id: checkout?.package_id })}</p>
                  </div>
                  <div>
                    <p className="text-xs text-default-500">{checkout?.action === 'expand' ? t('payment.summary.seatChange') : t('payment.summary.seatCount')}</p>
                    <p className="mt-1 font-semibold">{checkout?.action === 'expand' && checkout.old_seat_count && checkout.added_seats ? t('payment.seatBreakdown', { old: checkout.old_seat_count, added: checkout.added_seats, seats: t('seats.count', { count: checkout.seat_count }) }) : t('seats.count', { count: checkout?.seat_count || 0 })}</p>
                  </div>
                  <div>
                    <p className="text-xs text-default-500">{checkout?.invoice_requested ? t('payment.summary.invoicePrice', { points: formatNumber(Number(invoicePoints.toFixed(4))) }) : t('payment.summary.payable')}</p>
                    <p className="mt-1 font-semibold text-danger">{checkout?.payable_amount ? formatMoney(checkout.payable_amount) : '--'}</p>
                  </div>
                  {checkout?.action === 'expand' && <div className="sm:col-span-3"><p className="text-xs text-default-500">{t('payment.summary.expandProrated')}</p><p className="mt-1 font-semibold">{t('payment.summary.expandExpiry', { date: checkout.cycle_expires_at ? formatDateTime(checkout.cycle_expires_at) : '--' })}</p></div>}
                  {checkout?.action === 'renewal' && <div className="sm:col-span-3"><p className="text-xs text-default-500">{t('payment.summary.renewalValidity')}</p><p className="mt-1 font-semibold">{t('payment.summary.renewalNote')}</p></div>}
                </CardBody>
              </Card>
              {checkout?.invoice_requested && checkout.invoice_snapshot && (
                <Card shadow="none" className="border border-primary-200 bg-primary-50/30">
                  <CardBody className="gap-2 p-4 text-sm">
                    <div className="flex items-center gap-2 font-medium text-primary"><ReceiptText className="h-4 w-4" />{t('payment.invoice.title')}</div>
                    <div className="grid gap-2 sm:grid-cols-2">
                      <p>{t('payment.invoice.baseAmount', { amount: formatMoney(checkout.invoice_snapshot.base_amount) })}</p>
                      <p>{checkout?.action === 'expand' ? t('payment.invoice.expandSurcharge', { amount: formatMoney(checkout.invoice_snapshot.surcharge_amount) }) : t('payment.invoice.invoiceSurcharge', { amount: formatMoney(checkout.invoice_snapshot.surcharge_amount) })}</p>
                      <p>{t('payment.invoice.titleLabel', { title: checkout.invoice_snapshot.title })}</p>
                      <p>{t('payment.invoice.taxNumber', { tax: checkout.invoice_snapshot.tax_number })}</p>
                      <p className="sm:col-span-2">{t('payment.invoice.emailLine', { email: checkout.invoice_snapshot.email, count: checkout.invoice_snapshot.delivery_workdays })}</p>
                    </div>
                  </CardBody>
                </Card>
              )}
              {invoiceSelected && !checkout?.invoice_requested && (
                <div className="space-y-3 rounded-lg border border-primary-200 bg-primary-50/30 p-4 text-sm">
                  {invoiceEligibilityLoading ? (
                    <div className="flex items-center gap-2 text-default-500"><Spinner size="sm" />{t('payment.invoice.checking')}</div>
                  ) : invoiceEligibility?.eligible ? (
                    <div className="flex items-start gap-2 text-primary-700"><ReceiptText className="mt-0.5 h-4 w-4 shrink-0" /><span>{t('payment.invoice.confirmed', { title: invoiceEligibility.billing_profile?.title, tax: invoiceEligibility.billing_profile?.tax_number, count: invoiceEligibility.delivery_workdays })}</span></div>
                  ) : invoiceEligibility ? (
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex items-start gap-2 text-warning-700"><UserRoundCog className="mt-0.5 h-4 w-4 shrink-0" /><span>{t(INVOICE_REASON[invoiceEligibility.reason || ''] || 'payment.invoiceReason.default')}</span></div>
                      {invoiceEligibility.reason === 'email_unbound' && <Button size="sm" color="warning" variant="flat" onPress={() => goToInvoiceProfile('email')}>{t('payment.invoice.bindEmail')}</Button>}
                      {invoiceEligibility.reason === 'billing_profile_missing' && <Button size="sm" color="warning" variant="flat" onPress={() => goToInvoiceProfile('billing_profile')}>{t('payment.invoice.completeBilling')}</Button>}
                    </div>
                  ) : invoiceCreationFailed ? <p className="text-danger">{t('payment.invoice.createFailed')}</p> : <p className="text-danger">{t('payment.invoice.eligibilityFailed')}</p>}
                </div>
              )}


              {!switchingMethod && paymentReady && activeMethodEnabled && (
                <div className="flex flex-col items-center gap-3 py-1">
                  {qrCodeValue ? (
                    <Card className="p-4 shadow-sm">
                      <motion.img key={checkout?.order_id} src={generateQRCodeDataUrl(qrCodeValue)} alt={t('payment.qr.alt', { method: methodLabel })} className="h-48 w-48 sm:h-52 sm:w-52" initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} />
                    </Card>
                  ) : <div className="flex h-52 w-52 items-center justify-center rounded-lg border border-dashed border-default-300 text-center text-sm text-default-500">{t('payment.qr.unavailable')}<br />{t('payment.qr.regenerateHint')}</div>}
                  <div className="flex items-center gap-2"><Clock3 className="h-4 w-4 text-warning-600" /><span className="text-sm text-default-600">{t('payment.qr.countdown', { time: formatCountdown(remainingMs) })}</span>{paymentState === 'failed' && <Chip size="sm" color="warning" variant="flat">{t('payment.qr.checkFailed')}</Chip>}</div>
                  <Progress aria-label={t('payment.qr.progressAria')} value={progressValue} color={progressValue < 20 ? 'warning' : 'primary'} size="sm" className="max-w-sm" />
                  {checkout?.payment_url && <Button as="a" href={checkout.payment_url} target="_blank" rel="noopener noreferrer" variant="flat" color="primary" endContent={<ExternalLink className="h-4 w-4" />}>{jumpText}</Button>}
                </div>
              )}
            </div>
          )}
        </ModalBody>
        <ModalFooter>
          {paymentState === 'pending' && (
            <Tooltip content={t('payment.invoice.tooltip')} placement="top-start">
              <span className="inline-flex">
                <Switch
                  size="sm"
                  isSelected={invoiceSelected}
                  isDisabled={invoiceEligibilityLoading || paymentBusy || Boolean(checkout?.invoice_requested)}
                  onValueChange={(selected) => void handleInvoiceSwitch(selected)}
                  aria-label={t('payment.invoice.switch')}
                >
                  {t('payment.invoice.switch')}
                </Switch>
              </span>
            </Tooltip>
          )}
          <div className="ml-auto flex items-center gap-2">
            <Button variant="light" onPress={onClose} isDisabled={switchingMethod}>{paymentState === 'pending' || paymentState === 'failed' ? t('payment.footer.payLater') : t('payment.footer.done')}</Button>
            {(paymentState === 'pending' || paymentState === 'failed' || paymentState === 'expired') && (
              <Button color="success" onPress={handleManualCheck} isLoading={manualChecking} isDisabled={!paymentReady || switchingMethod} startContent={!manualChecking && <RefreshCw className="h-4 w-4" />}>{t('payment.footer.completed')}</Button>
            )}
          </div>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
};
