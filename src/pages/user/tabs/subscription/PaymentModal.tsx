import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Modal,
  ModalContent,
  ModalHeader,
  ModalBody,
  ModalFooter,
  Button,
  Card,
  CardBody,
  Spinner,
  Switch,
  Input,
  Chip,
  Tooltip,
} from '@heroui/react';
import { motion } from 'framer-motion';
import { CheckCircle, AlertCircle, ExternalLink, ReceiptText, UserRoundCog, TicketPercent, WalletCards } from 'lucide-react';
import { orderUserApi, type InvoiceEligibility, type PaymentMethod } from '../../../../services/userApi';
import { PaymentMethodSelector, paymentMethodLabel } from '../../../../components/PaymentMethodSelector';
import { toast } from '../../../../utils/toast';
import { celebrateSuccess } from '../../../../utils/confetti';
import { generateQRCodeDataUrl } from './qrCode';
import { getCheckoutRemainingMs, formatCheckoutTime } from './checkoutExpiry';
import { getDurationText, PackageInfo, OrderInfo } from './types';
import i18n from '../../../../i18n';
import { formatMoney } from '../../../../i18n/format';

import { useWhiteLabel } from '../../../../contexts/WhiteLabelContext';
import { useNavigate } from 'react-router-dom';
import { UserAgreementConsent, useUserAgreementRequirement } from '../../../../components/UserAgreementConsent';

interface PaymentModalProps {
  isOpen: boolean;
  methods: readonly PaymentMethod[];
  selectedPackage: PackageInfo | null;
  ordinaryOrder: OrderInfo | null;
  invoiceOrder: OrderInfo | null;
  creatingInvoiceOrder: boolean;
  onCreateInvoiceOrder: (checkoutId?: string) => Promise<OrderInfo | null>;
  onRefreshCheckout: (checkoutId: string) => Promise<void>;
  promotionActionLoading: boolean;
  onApplyPromotionCode: (promotionCode: string) => Promise<OrderInfo | null>;
  cashbackActionLoading: boolean;
  onApplyCashbackCredit: (useCashback: boolean) => Promise<OrderInfo | null>;
  onPaymentMethodChange: (paymentMethod: PaymentMethod, invoiceRequested: boolean) => Promise<OrderInfo | null>;
  paymentMethod: PaymentMethod;
  agreementAccepted: boolean;
  onAgreementValueChange: (selected: boolean) => void;
  onClose: () => void;
}

type PaymentStatus = 'pending' | 'checking' | 'success' | 'failed' | 'review';
const INVOICE_UNAVAILABLE_KEYS: Record<string, string> = {
  invoice_disabled: 'invoice.unavailable.invoice_disabled',
  below_threshold: 'invoice.unavailable.below_threshold',
  email_unbound: 'invoice.unavailable.email_unbound',
  email_not_allowed: 'invoice.unavailable.email_not_allowed',
  billing_profile_missing: 'invoice.unavailable.billing_profile_missing',
  non_self_site: 'invoice.unavailable.non_self_site',
};
const getInvoiceUnavailableText = (reason?: string | null) =>
  i18n.t(`user-sub:${INVOICE_UNAVAILABLE_KEYS[reason || 'invoice_disabled'] || 'invoice.unavailable.default'}`);

const getInvoiceSwitchTooltip = (eligibility: InvoiceEligibility | null) => (
  eligibility?.reason === 'below_threshold'
    ? i18n.t('user-sub:invoice.switchTooltipThreshold', { amount: eligibility.min_package_amount })
    : i18n.t('user-sub:invoice.switchTooltip')
);

const getInvoiceProfileAction = (reason?: string | null) => {
  if (reason === 'email_unbound') return { label: i18n.t('user-sub:invoice.actionBindEmail'), openEdit: 'email' };
  if (reason === 'billing_profile_missing') return { label: i18n.t('user-sub:invoice.actionCompleteProfile'), openEdit: 'billing_profile' };
  return null;
};

const getInvoicePriceLabel = (surchargeRate?: string | number | null) => {
  const points = Number(surchargeRate) * 100;
  if (!Number.isFinite(points)) return i18n.t('user-sub:invoice.priceLabel');
  return i18n.t('user-sub:invoice.priceLabelWithPoints', { points: Number(points.toFixed(4)) });
};

export const PaymentModal: React.FC<PaymentModalProps> = ({
  isOpen,
  selectedPackage,
  ordinaryOrder,
  invoiceOrder,
  creatingInvoiceOrder,
  onCreateInvoiceOrder,
  onRefreshCheckout,
  promotionActionLoading,
  onApplyPromotionCode,
  cashbackActionLoading,
  onApplyCashbackCredit,
  onPaymentMethodChange,
  paymentMethod,
  methods,
  agreementAccepted,
  onAgreementValueChange,
  onClose,
}) => {
  const { t } = useTranslation('user-sub');
  const { features, isAgentStorefront } = useWhiteLabel();
  const enablePromotionCode = features.promotion_code;
  const { isRequired: isAgreementRequired } = useUserAgreementRequirement();
  const navigate = useNavigate();
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus>('pending');
  const [busy, setBusy] = useState(false);
  const [refund, setRefund] = useState<'pending' | 'refunded' | null>(null);
  const [qrCodeExpired, setQrCodeExpired] = useState(false);
  const [remainingMs, setRemainingMs] = useState(0);
  const [manualCheckLoading, setManualCheckLoading] = useState(false);
  const [eligibility, setEligibility] = useState<InvoiceEligibility | null>(null);
  const [eligibilityLoading, setEligibilityLoading] = useState(false);
  const [invoiceSelected, setInvoiceSelected] = useState(false);
  const [invoiceCreationFailed, setInvoiceCreationFailed] = useState(false);
  const [invoiceFeatureAvailable, setInvoiceFeatureAvailable] = useState(false);
  const [promotionPanelOpen, setPromotionPanelOpen] = useState(false);
  const [promotionCodeInput, setPromotionCodeInput] = useState('');
  const [acceptedBaseAmount, setAcceptedBaseAmount] = useState('');
  const [switchingPaymentMethod, setSwitchingPaymentMethod] = useState(false);

  const checkIntervalRef = useRef<number | undefined>(undefined);
  const qrTimerRef = useRef<number | undefined>(undefined);
  const checkoutIdRef = useRef<string | undefined>(undefined);
  const checkoutDeadlineRef = useRef<{ checkoutId: string; deadline: number } | null>(null);
  const modalInitializedRef = useRef(false);
  const paymentSwitchRequestRef = useRef(0);
  const isOpenRef = useRef(isOpen);
  const paymentStatusRef = useRef(paymentStatus);
  const invoicePanelRef = useRef<HTMLDivElement | null>(null);
  const activeOrder = invoiceSelected && invoiceOrder ? invoiceOrder : ordinaryOrder;
  const checkoutId = ordinaryOrder?.checkout_id;
  const activePromotion = ordinaryOrder?.promotion_snapshot || null;
  const cashbackCredit = ordinaryOrder?.cashback_credit;
  const cashbackSelected = Boolean(ordinaryOrder?.cashback_credit_amount && Number(ordinaryOrder.cashback_credit_amount) > 0);

  const cleanup = () => {
    clearInterval(checkIntervalRef.current);
    clearTimeout(qrTimerRef.current);
    checkIntervalRef.current = undefined;
    qrTimerRef.current = undefined;
  };

  useEffect(() => {
    if (paymentStatus === 'success') celebrateSuccess();
  }, [paymentStatus]);
  checkoutIdRef.current = checkoutId;
  isOpenRef.current = isOpen;
  paymentStatusRef.current = paymentStatus;

  useEffect(() => {
    if (!isOpen || !checkoutId) {
      modalInitializedRef.current = false;
      return;
    }
    if (!modalInitializedRef.current) {
      modalInitializedRef.current = true;
      setPaymentStatus('pending');
      setBusy(false);
      setManualCheckLoading(false);
      setSwitchingPaymentMethod(false);
      setRefund(null);
      setQrCodeExpired(false);
      setInvoiceSelected(Boolean(ordinaryOrder?.invoice_requested));
      setInvoiceCreationFailed(false);
      setAcceptedBaseAmount('');
      setPromotionPanelOpen(false);
      setPromotionCodeInput(ordinaryOrder?.promotion_code || '');
    }
    if (ordinaryOrder?.settled || ordinaryOrder?.payment_requires_review) {
      setPaymentStatus(ordinaryOrder.settled ? 'success' : 'review');
      return;
    }
    setEligibility(null);
    setInvoiceFeatureAvailable(false);
    void (async () => {
      if (!selectedPackage || !features.invoice) return;
      try {
        const response = await orderUserApi.getInvoiceEligibility(
          selectedPackage.id,
          ordinaryOrder?.promotion_code || undefined,
          checkoutId,
        );
        if (checkoutIdRef.current !== checkoutId || !isOpenRef.current) return;
        if (response.code === 20000 && response.data) {
          setEligibility(response.data);
          setInvoiceFeatureAvailable(response.data.reason !== 'invoice_disabled' && response.data.reason !== 'non_self_site');
        }
      } catch {
        setInvoiceFeatureAvailable(false);
      }
    })();

    if (checkoutDeadlineRef.current?.checkoutId !== checkoutId) {
      if (checkoutDeadlineRef.current && checkoutDeadlineRef.current.deadline <= Date.now()) {
        setInvoiceSelected(false);
        setPromotionCodeInput(ordinaryOrder?.promotion_code || '');
      }
      setQrCodeExpired(false);
      checkoutDeadlineRef.current = {
        checkoutId,
        deadline: Date.now() + getCheckoutRemainingMs({
          expires_at: ordinaryOrder?.expires_at,
          expires_in_seconds: ordinaryOrder?.expires_in_seconds,
        }),
      };
    }
    const remainingMs = checkoutDeadlineRef.current.deadline - Date.now();
    if (remainingMs <= 0) {
      setQrCodeExpired(true);
      return cleanup;
    }
    qrTimerRef.current = window.setTimeout(() => {
      setQrCodeExpired(true);
      clearInterval(checkIntervalRef.current);
      checkIntervalRef.current = undefined;
    }, remainingMs);
    setRemainingMs(Math.max(0, remainingMs));
    const countdown = window.setInterval(() => {
      const remaining = Math.max(0, (checkoutDeadlineRef.current?.deadline || 0) - Date.now());
      setRemainingMs(remaining);
      if (remaining === 0 || ['success', 'review'].includes(paymentStatusRef.current)) window.clearInterval(countdown);
    }, 1000);
    checkIntervalRef.current = window.setInterval(async () => {
      const polledCheckoutId = checkoutId;
      try {
        const response = await orderUserApi.getCheckoutStatus(polledCheckoutId);
        if (checkoutIdRef.current !== polledCheckoutId || !isOpenRef.current || !['pending', 'review'].includes(paymentStatusRef.current)) return;
        if (response.code === 20000 && response.data?.paid) {
          setPaymentStatus('success');
          cleanup();
        } else if (response.code === 20000 && (response.data?.payment_requires_review || response.data?.payment_received)) {
          setRefund(response.data.refund_status ?? null);
          setPaymentStatus('review');
          if (response.data.payment_requires_review) cleanup();
        } else if (response.code === 20000 && (response.data?.expires_in_seconds === 0 || (response.data?.orders?.length && response.data.orders.every((order) => order.status === 'failed')))) {
          setQrCodeExpired(true);
          cleanup();
        }
      } catch {
        // Transient failures do not stop checkout polling.
      }
    }, 1500);
    return () => {
      cleanup();
      window.clearInterval(countdown);
    };
  }, [isOpen, checkoutId, selectedPackage, ordinaryOrder?.expires_at, ordinaryOrder?.expires_in_seconds, ordinaryOrder?.promotion_code, ordinaryOrder?.settled, ordinaryOrder?.payment_requires_review, ordinaryOrder?.invoice_requested, features.invoice]);

  useEffect(() => {
    if (!invoiceSelected) return;
    const frame = window.requestAnimationFrame(() => {
      invoicePanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [invoiceSelected, eligibilityLoading, eligibility?.reason, invoiceOrder?.order_id]);

  const loadEligibility = async (): Promise<InvoiceEligibility | null> => {
    if (!selectedPackage || !features.invoice) return null;
    setEligibilityLoading(true);
    try {
      const response = await orderUserApi.getInvoiceEligibility(
        selectedPackage.id,
        ordinaryOrder?.promotion_code || undefined,
        checkoutId,
      );
      if (response.code === 20000) {
        const nextEligibility = response.data || null;
        setEligibility(nextEligibility);
        setInvoiceFeatureAvailable(Boolean(nextEligibility && nextEligibility.reason !== 'invoice_disabled' && nextEligibility.reason !== 'non_self_site'));
        return nextEligibility;
      }
      toast.warning(response.msg || t('payment.invoiceQueryFailed'));
    } catch {
      toast.error(t('payment.invoiceQueryFailedRetry'));
    } finally {
      setEligibilityLoading(false);
    }
    return null;
  };

  const goToInvoiceProfile = (openEdit: 'email' | 'billing_profile') => {
    cleanup();
    onClose();
    navigate('/user-center?tab=profile', { state: { openEdit } });
  };


  const ensureAgreementAccepted = () => {
    if (isAgreementRequired && !agreementAccepted) {
      toast.warning(t('payment.agreementRequired'));
      return false;
    }
    return true;
  };
  const handleInvoiceSwitch = async (selected: boolean) => {
    if (selected && !ensureAgreementAccepted()) return;
    const previousSelected = invoiceSelected;
    setInvoiceSelected(selected);
    setInvoiceCreationFailed(false);
    const targetOrder = selected ? invoiceOrder : ordinaryOrder;
    if (targetOrder) {
      if (targetOrder.pay_type === paymentMethod) return;
      const requestId = ++paymentSwitchRequestRef.current;
      const requestedCheckoutId = checkoutId;
      setSwitchingPaymentMethod(true);
      try {
        const switched = await onPaymentMethodChange(paymentMethod, selected);
        if (!switched && isOpenRef.current && checkoutIdRef.current === requestedCheckoutId) {
          setInvoiceSelected(previousSelected);
        }
      } finally {
        if (requestId === paymentSwitchRequestRef.current && isOpenRef.current) setSwitchingPaymentMethod(false);
      }
      return;
    }
    if (!selected) return;
    const currentEligibility = eligibility || await loadEligibility();
    if (!currentEligibility?.eligible) return;
    const createdOrder = await onCreateInvoiceOrder(checkoutId);
    if (!createdOrder) setInvoiceCreationFailed(true);
  };

  const handlePaymentMethodChange = async (method: PaymentMethod) => {
    if (method === paymentMethod || !checkoutId || !activeOrder || activeOrder.settled) return;
    const requestId = ++paymentSwitchRequestRef.current;
    const requestedCheckoutId = checkoutId;
    setSwitchingPaymentMethod(true);
    try {
      await onPaymentMethodChange(method, invoiceSelected);
    } finally {
      if (requestId === paymentSwitchRequestRef.current && isOpenRef.current && checkoutIdRef.current === requestedCheckoutId && paymentStatusRef.current === 'pending') {
        setSwitchingPaymentMethod(false);
      }
    }
  };

  const restoreInvoiceOrder = async (order: OrderInfo | null) => {
    if (invoiceSelected && order && !order.settled) {
      const invoice = await onCreateInvoiceOrder(order.checkout_id);
      if (!invoice) setInvoiceCreationFailed(true);
    }
  };

  const handleApplyPromotion = async () => {
    if (!ensureAgreementAccepted()) return;
    const code = promotionCodeInput.trim().toUpperCase();
    if (!code) {
      toast.warning(t('payment.promoEmpty'));
      return;
    }
    const nextOrder = await onApplyPromotionCode(code);
    if (nextOrder) {
      await restoreInvoiceOrder(nextOrder);
      setPromotionCodeInput(nextOrder.promotion_code || code);
      setPromotionPanelOpen(false);
    }
  };

  const handleRemovePromotion = async () => {
    if (!ensureAgreementAccepted()) return;
    const nextOrder = await onApplyPromotionCode('');
    if (nextOrder) {
      await restoreInvoiceOrder(nextOrder);
      setPromotionCodeInput('');
      setPromotionPanelOpen(false);
    }
  };

  const handleCashbackSwitch = async (selected: boolean) => {
    if (!ensureAgreementAccepted()) return;
    const nextOrder = await onApplyCashbackCredit(selected);
    if (nextOrder?.settled) {
      setPaymentStatus('success');
      cleanup();
      setTimeout(() => window.location.reload(), 2000);
    } else {
      await restoreInvoiceOrder(nextOrder);
    }
  };

  const handleManualCheck = async () => {
    if (!ensureAgreementAccepted()) return;
    if (!checkoutId) return;
    const requestedCheckoutId = checkoutId;
    setManualCheckLoading(true);
    setPaymentStatus('checking');
    try {
      const candidates = await orderUserApi.getCheckoutStatus(requestedCheckoutId);
      if (candidates.code === 20000 && candidates.data?.orders) {
        await Promise.all(candidates.data.orders
          .filter((order) => order.can_verify ?? order.status === 'pending')
          .map((order) => orderUserApi.forceGetPayStatus(order.order_id)));
      }
      const response = await orderUserApi.getCheckoutStatus(requestedCheckoutId);
      if (checkoutIdRef.current !== requestedCheckoutId || !isOpenRef.current) return;
      if (response.code === 20000 && response.data?.paid) {
        setPaymentStatus('success');
        cleanup();
        setTimeout(() => window.location.reload(), 2000);
      } else if (response.code === 20000 && (response.data?.payment_requires_review || response.data?.payment_received)) {
        setRefund(response.data.refund_status ?? null);
        setPaymentStatus('review');
        if (response.data.payment_requires_review) cleanup();
      } else if (response.code === 20000 && response.data?.orders?.length && response.data.orders.every((order) => order.status === 'failed')) {
        setPaymentStatus('pending');
        setQrCodeExpired(true);
        cleanup();
        toast.warning(t('payment.expiredManual'));
      } else {
        setPaymentStatus('pending');
        toast.warning(t('payment.notDetected'));
      }
    } catch {
      if (checkoutIdRef.current === requestedCheckoutId && isOpenRef.current) {
        setPaymentStatus('pending');
        toast.error(t('payment.queryFailed'));
      }
    } finally {
      if (checkoutIdRef.current === requestedCheckoutId && isOpenRef.current) setManualCheckLoading(false);
    }
  };

  const closeModal = () => {
    cleanup();
    setPaymentStatus('pending');
    setQrCodeExpired(false);
    setInvoiceSelected(false);
    setInvoiceCreationFailed(false);
    setPromotionPanelOpen(false);
    onClose();
  };

  const cancelCheckout = async () => {
    if (!checkoutId || busy) return;
    setBusy(true);
    try {
      const response = await orderUserApi.cancelCheckout(checkoutId);
      if (checkoutIdRef.current !== checkoutId || !isOpenRef.current) return;
      if (response.code !== 20000) toast.warning(response.msg || t('payment.cancelFailed'));
      else closeModal();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('payment.cancelFailedRetry'));
    } finally { setBusy(false); }
  };

  const refresh = async () => {
    if (!checkoutId || busy) return;
    setBusy(true);
    try { await onRefreshCheckout(checkoutId); } finally { setBusy(false); }
  };

  const qrCodeValue = activeOrder?.qr_code || activeOrder?.payment_url || '';
  const activeMethodEnabled = Boolean(activeOrder && methods.includes(activeOrder.pay_type));
  const invoiceProfileAction = getInvoiceProfileAction(eligibility?.reason);
  const agreementReady = !isAgreementRequired || agreementAccepted;
  const baseAmount = String(ordinaryOrder?.base_amount ?? selectedPackage?.price ?? '');
  const priceChanged = selectedPackage?.price !== null && selectedPackage?.price !== undefined && Number(baseAmount) !== Number(selectedPackage.price);
  const priceReady = !priceChanged || acceptedBaseAmount === baseAmount;
  const paymentReady = agreementReady && priceReady && (!invoiceSelected || (eligibility?.eligible === true && Boolean(invoiceOrder)));
  const actionsDisabled = busy || switchingPaymentMethod || creatingInvoiceOrder || promotionActionLoading || cashbackActionLoading;
  const qrImage = React.useMemo(() => qrCodeValue ? generateQRCodeDataUrl(qrCodeValue) : '', [qrCodeValue]);

  return (
    <Modal isOpen={isOpen} onClose={closeModal} size="lg" scrollBehavior="inside" hideCloseButton={paymentStatus === 'success'} classNames={{ base: 'max-h-[92vh] mx-2 sm:mx-0', body: 'py-4 sm:py-6 overflow-y-auto', footer: 'border-t border-divider bg-background sticky bottom-0' }}>
      <ModalContent>
        <ModalHeader className="flex items-start justify-between gap-3 pr-12">
          <div>
            <h2 className="text-xl font-bold">{t('payment.title')}</h2>
            {selectedPackage && <p className="mt-1 text-sm text-default-500">{selectedPackage.package_name} · {getDurationText(selectedPackage.duration)}</p>}
          </div>
          {enablePromotionCode && paymentStatus === 'pending' && !qrCodeExpired && (
            <Button
              size="sm"
              color={activePromotion ? 'success' : 'secondary'}
              variant="flat"
              startContent={<TicketPercent className="h-4 w-4" />}
              onPress={() => setPromotionPanelOpen((current) => !current)}
              isDisabled={actionsDisabled}
              aria-label={t('payment.usePromoCode')}
            >
              {activePromotion ? t('payment.promoApplied', { amount: formatMoney(activePromotion.discount_amount) }) : t('payment.usePromoCode')}
            </Button>
          )}
        </ModalHeader>
        <ModalBody>
          {!priceReady && <Card shadow="none" className="border border-warning-200 bg-warning-50"><CardBody className="gap-3"><p className="font-medium">{t('payment.priceUpdated')}</p><p className="text-sm">{t('payment.priceMismatch', { price: selectedPackage?.price, base: baseAmount })}</p><Button color="warning" onPress={() => setAcceptedBaseAmount(baseAmount)}>{t('payment.confirmCurrentPrice')}</Button></CardBody></Card>}
          {promotionPanelOpen && enablePromotionCode && paymentStatus === 'pending' && !qrCodeExpired && (
            <Card shadow="none" className="w-full min-w-0 shrink-0 border border-secondary-200 bg-secondary-50/40">
              <CardBody className="w-full min-w-0 gap-3 p-3">
                <div className="flex items-center gap-2 text-sm font-medium text-secondary-700">
                  <TicketPercent className="h-4 w-4 shrink-0" />
                  {t('payment.usePromoCode')}
                </div>
                <div className="flex w-full min-w-0 flex-col gap-2 sm:flex-row sm:items-start">
                  <Input
                    size="sm"
                    label={t('payment.promoLabel')}
                    placeholder={t('payment.promoPlaceholder')}
                    value={promotionCodeInput}
                    onValueChange={(value) => setPromotionCodeInput(value.toUpperCase())}
                    onKeyDown={(event) => event.key === 'Enter' && void handleApplyPromotion()}
                    className="min-w-0 flex-1"
                    description={t('payment.promoDescription')}
                  />
                  <div className="flex shrink-0 gap-2 sm:pt-1">
                    {activePromotion && (
                      <Button size="sm" variant="light" onPress={handleRemovePromotion} isDisabled={actionsDisabled}>
                        {t('payment.removePromo')}
                      </Button>
                    )}
                    <Button size="sm" color="secondary" onPress={handleApplyPromotion} isLoading={promotionActionLoading} isDisabled={switchingPaymentMethod}>
                      {t('payment.applyPromo')}
                    </Button>
                  </div>
                </div>
              </CardBody>
            </Card>
          )}

          {features.cashback_credit && cashbackCredit?.enabled && Number(cashbackCredit.available_amount || 0) > 0 && paymentStatus === 'pending' && !qrCodeExpired && (
            <Card shadow="none" className="border border-success-200 bg-success-50/40">
              <CardBody className="gap-2 p-3 sm:gap-3 sm:p-4">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-start gap-2"><WalletCards className="mt-0.5 h-4 w-4 text-success" /><div><p className="text-sm font-medium">{t('payment.cashbackTitle')}</p><p className="text-xs text-default-500">{t('payment.cashbackDescription', { amount: formatMoney(cashbackCredit.available_amount) })}{Number(cashbackCredit.min_payable_amount || 0) > 0 ? t('payment.cashbackReserve', { amount: formatMoney(Number(cashbackCredit.min_payable_amount)) }) : ''}</p></div></div>
                  <Switch aria-label={t('payment.cashbackSwitchAria')} isSelected={cashbackSelected} onValueChange={handleCashbackSwitch} isDisabled={actionsDisabled || invoiceSelected} />
                </div>
                {invoiceSelected && (
                  <p className="text-xs text-warning">{t('payment.cashbackInvoiceConflict')}</p>
                )}
                <p className="text-xs text-danger">{t('payment.cashbackNonRefundable')}</p>
              </CardBody>
            </Card>
          )}

          {activeOrder && (
            <div className="space-y-3 sm:space-y-6">
              {paymentReady && (
                <Card>
                  <CardBody className="space-y-1 p-3 sm:space-y-3 sm:p-4">
                    <div className="flex items-center justify-between gap-2"><span className="shrink-0 text-default-500">{t('payment.orderId')}</span><code className="break-all rounded bg-default-100 px-2 py-1 font-mono text-xs">{activeOrder.order_id}</code></div>
                    {activePromotion && (
                      <>
                        <div className="flex items-center justify-between text-sm"><span className="text-default-500">{t('payment.packageOriginalPrice')}</span><span className="text-default-400 line-through">{formatMoney(activePromotion.original_amount)}</span></div>
                        <div className="flex items-center justify-between text-sm"><span className="flex items-center gap-2 text-default-500">{t('payment.promoCode')} <Chip size="sm" color="success" variant="flat">{activePromotion.code}</Chip></span><span className="font-medium text-success">-{formatMoney(activePromotion.discount_amount)}</span></div>
                      </>
                    )}
                    {cashbackSelected && <div className="flex items-center justify-between text-sm"><span className="text-default-500">{t('payment.cashbackTitle')}</span><span className="font-medium text-success">-{formatMoney(ordinaryOrder?.cashback_credit_amount ?? 0)}</span></div>}
                    <div className="flex items-center justify-between"><span className="text-default-500">{activeOrder.invoice_requested ? getInvoicePriceLabel(activeOrder.invoice_snapshot?.surcharge_rate || eligibility?.surcharge_rate) : t('payment.cashPayment')}</span><span className="text-2xl font-bold text-primary">{formatMoney(activeOrder.payable_amount || selectedPackage?.price || 0)}</span></div>
                    <div className="flex items-center justify-between"><span className="text-default-500">{t('payment.packageDuration')}</span><span className="font-medium">{selectedPackage ? getDurationText(selectedPackage.duration) : ''}</span></div>
                  </CardBody>
                </Card>
              )}

              <div className="text-center">
                {paymentStatus === 'pending' && !qrCodeExpired && !activeOrder.settled && (
                  <div className="space-y-2 sm:space-y-4">
                    <PaymentMethodSelector methods={methods} value={paymentMethod} onChange={handlePaymentMethodChange} isDisabled={actionsDisabled} isLoading={switchingPaymentMethod} />
                    {!activeMethodEnabled && <p className="rounded-lg bg-warning-50 px-4 py-3 text-sm text-warning-700">{t('payment.closedMethod')}</p>}
                    {paymentReady && activeMethodEnabled && !actionsDisabled && <>
                      <p className="text-sm text-default-500">{t('payment.completeWithin', { time: formatCheckoutTime(remainingMs) })}</p>
                      {qrImage && <div className="flex justify-center"><Card className="relative p-3 shadow-sm sm:p-6"><motion.img key={activeOrder.order_id} src={qrImage} alt={t('payment.qrAlt', { method: paymentMethodLabel(activeOrder.pay_type) })} className="h-44 w-44 sm:h-52 sm:w-52" initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} /></Card></div>}
                      {activeOrder.payment_url && <a href={activeOrder.payment_url} target="_blank" rel="noopener noreferrer"><Button variant="flat" color="primary" endContent={<ExternalLink className="h-4 w-4" />}>{t('payment.openPayPage', { method: activeOrder.pay_type === 'alipay' ? t('payment.alipay') : t('payment.wechat') })}</Button></a>}
                    </>}
                  </div>
                )}
                {paymentStatus === 'pending' && !qrCodeExpired && (
                  <div className="mt-4 flex justify-center">
                    <UserAgreementConsent isSelected={agreementAccepted} onValueChange={onAgreementValueChange} />
                  </div>
                )}
                {paymentStatus === 'pending' && !qrCodeExpired && !agreementReady && (
                  <p className="rounded-lg bg-warning-50 px-4 py-3 text-sm text-warning-700">{t('payment.agreementQrHint')}</p>
                )}

                {paymentStatus === 'pending' && !qrCodeExpired && invoiceFeatureAvailable && invoiceSelected && (
                  <div ref={invoicePanelRef} className="mt-5 rounded-lg border border-divider bg-default-50 p-3 text-left">
                    {eligibilityLoading && (
                      <div className="flex items-center gap-2 text-sm text-default-500">
                        <Spinner size="sm" />{t('invoice.checking')}
                      </div>
                    )}
                    {!eligibilityLoading && !eligibility && (
                      <div className="flex items-start gap-2 text-sm text-warning-700">
                        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                        <span>{t('invoice.queryUnavailable')}</span>
                      </div>
                    )}
                    {!eligibilityLoading && eligibility && !eligibility.eligible && (
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex items-start gap-2 text-sm text-warning-700">
                          <UserRoundCog className="mt-0.5 h-4 w-4 shrink-0" />
                          <span>{getInvoiceUnavailableText(eligibility.reason)}{invoiceProfileAction ? t('invoice.afterFixSuffix') : t('invoice.period')}</span>
                        </div>
                        {invoiceProfileAction && (
                          <Button size="sm" color="warning" variant="flat" onPress={() => goToInvoiceProfile(invoiceProfileAction.openEdit as 'email' | 'billing_profile')}>
                            {invoiceProfileAction.label}
                          </Button>
                        )}
                      </div>
                    )}
                    {!eligibilityLoading && eligibility?.eligible && (
                      <div className="space-y-3">
                        <div className="flex items-start gap-2">
                          <ReceiptText className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                          <div>
                            <p className="text-sm font-medium text-default-700">{t('invoice.sectionTitle')}</p>
                            <p className="text-xs text-default-500">{t('invoice.summary', { label: getInvoicePriceLabel(eligibility.surcharge_rate), amount: eligibility.payable_amount, days: eligibility.delivery_workdays })}</p>
                          </div>
                        </div>
                        {invoiceOrder ? (
                          <div className="space-y-1 rounded-lg bg-primary/5 p-3 text-sm">
                            <p>{t('invoice.baseAmount', { amount: invoiceOrder.base_amount })}</p>
                            {invoiceOrder.promotion_snapshot && <p className="text-success">{t('invoice.promotionLine', { code: invoiceOrder.promotion_snapshot.code, amount: invoiceOrder.promotion_snapshot.discount_amount })}</p>}
                            {invoiceOrder.invoice_snapshot?.base_amount && invoiceOrder.promotion_snapshot && <p>{t('invoice.discountedAmount', { amount: invoiceOrder.invoice_snapshot.base_amount })}</p>}
                            <p className="font-medium text-primary">{t('invoice.priceLine', { label: getInvoicePriceLabel(invoiceOrder.invoice_snapshot?.surcharge_rate || eligibility.surcharge_rate), amount: invoiceOrder.payable_amount })}</p>
                            <p>{t('invoice.titleLine', { title: invoiceOrder.invoice_snapshot?.title })}</p>
                            <p>{t('invoice.taxNumberLine', { taxNumber: invoiceOrder.invoice_snapshot?.tax_number })}</p>
                            <p>{t('invoice.emailLine', { email: invoiceOrder.invoice_snapshot?.email })}</p>
                          </div>
                        ) : invoiceCreationFailed ? (
                          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                            <div className="flex items-start gap-2 text-sm text-warning-700">
                              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                              <span>{t('invoice.createFailed')}</span>
                            </div>
                            <Button size="sm" color="warning" variant="flat" onPress={() => void handleInvoiceSwitch(true)}>{t('tab.retry')}</Button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-2 text-sm text-default-500">
                            <Spinner size="sm" />{creatingInvoiceOrder ? t('invoice.generating') : t('invoice.preparing')}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
                {paymentStatus === 'checking' && <Spinner label={t('payment.checking')} />}
                {paymentStatus === 'pending' && qrCodeExpired && (
                  <div className="space-y-4">
                    <AlertCircle className="mx-auto h-12 w-12 text-warning" />
                    <p className="font-medium">{t('payment.expiredTitle')}</p>
                    <p className="text-sm text-default-500">{t('payment.expiredDescription')}</p>
                    <div className="flex flex-wrap justify-center gap-2">
                      <Button color="primary" onPress={handleManualCheck} isDisabled={busy}>{t('payment.checkPayment')}</Button>
                      <Button variant="flat" onPress={refresh} isLoading={busy}>{t('payment.regenerate')}</Button>
                    </div>
                  </div>
                )}
                {paymentStatus === 'review' && (
                  <div className="space-y-4">
                    <AlertCircle className="mx-auto h-12 w-12 text-warning" />
                    <p>{refund === 'pending' ? t('payment.reviewPendingRefund') : refund === 'refunded' ? t('payment.reviewRefunded') : t('payment.reviewChecking')}</p>
                    <p className="text-sm text-default-500">{t('payment.reviewHint')}</p>
                  </div>
                )}
                {paymentStatus === 'success' && (
                  <div className="space-y-6">
                    <CheckCircle className="mx-auto h-20 w-20 text-success" />
                    <div>
                      <h3 className="mb-2 text-2xl font-bold text-success">{t('payment.successTitle')}</h3>
                      <p className="text-default-500">{t('payment.successDescription')}</p>
                    </div>
                    <div className="flex flex-wrap justify-center gap-2">
                      <Button color="primary" onPress={() => { closeModal(); navigate('/jumpns'); }}>
                        {isAgentStorefront ? t('payment.enterService') : t('payment.backToChat')}
                      </Button>
                      <Button variant="light" onPress={closeModal}>{t('payment.stayHere')}</Button>
                    </div>
                  </div>
                )}
                {paymentStatus === 'failed' && <div className="space-y-4"><AlertCircle className="mx-auto h-12 w-12 text-danger" /><p>{t('payment.failed')}</p></div>}
              </div>
            </div>
          )}
        </ModalBody>
        <ModalFooter>
          {paymentStatus === 'pending' && !qrCodeExpired && (
            <div className="flex w-full flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
                {invoiceFeatureAvailable && (
                  <Tooltip
                    content={getInvoiceSwitchTooltip(eligibility)}
                    placement="top-start"
                  >
                    <span className="inline-flex">
                      <Switch
                        size="sm"
                        isSelected={invoiceSelected}
                        isDisabled={!agreementReady || actionsDisabled || eligibilityLoading || eligibility?.reason === 'below_threshold'}
                        onValueChange={handleInvoiceSwitch}
                        aria-label={t('invoice.switchLabel')}
                        classNames={{ label: 'text-xs text-default-500' }}
                      >
                        {t('invoice.switchLabel')}
                      </Switch>
                    </span>
                  </Tooltip>
                )}
              </div>
              <div className="ml-auto flex flex-wrap justify-end gap-1">
                {(activePromotion || cashbackSelected) && <Button size="sm" variant="light" color="danger" onPress={cancelCheckout} isDisabled={actionsDisabled}>{t('payment.cancelPayment')}</Button>}
                <Button size="sm" variant="light" onPress={closeModal}>{t('payment.payLater')}</Button>
                <Button size="sm" color="success" onPress={handleManualCheck} isLoading={manualCheckLoading} isDisabled={!paymentReady || actionsDisabled}>{t('payment.paid')}</Button>
              </div>
            </div>
          )}
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
};
