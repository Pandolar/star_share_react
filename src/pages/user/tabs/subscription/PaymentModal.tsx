import React, { useEffect, useRef, useState } from 'react';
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
const getInvoiceUnavailableText = (reason?: string | null) => ({
  invoice_disabled: '开票功能暂未开放',
  below_threshold: '当前套餐金额未达到开票门槛',
  email_unbound: '请先绑定邮箱后再开票',
  email_not_allowed: '当前邮箱不符合开票要求，请联系客服',
  billing_profile_missing: '请先完善开票主体信息',
  non_self_site: '开票仅在自营站点可用',
}[reason || 'invoice_disabled'] || '当前账户暂不满足开票条件');

const getInvoiceSwitchTooltip = (eligibility: InvoiceEligibility | null) => (
  eligibility?.reason === 'below_threshold'
    ? `当前套餐金额未达到开票门槛。最低开票金额为 ${eligibility.min_package_amount} 元`
    : '请选择是否开票，若未选择开票并完成支付，后续无法补开。'
);

const getInvoiceProfileAction = (reason?: string | null) => {
  if (reason === 'email_unbound') return { label: '去绑定邮箱', openEdit: 'email' };
  if (reason === 'billing_profile_missing') return { label: '去完善开票信息', openEdit: 'billing_profile' };
  return null;
};

const getInvoicePriceLabel = (surchargeRate?: string | number | null) => {
  const points = Number(surchargeRate) * 100;
  if (!Number.isFinite(points)) return '开票价';
  return `开票价(加${Number(points.toFixed(4))}个点)`;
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
      toast.warning(response.msg || '无法查询开票资格');
    } catch {
      toast.error('无法查询开票资格，请稍后重试');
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
      toast.warning('请先勾选同意《用户协议》');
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
      toast.warning('请输入优惠码');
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
        toast.warning('本次结账已过期，旧二维码请勿继续支付。');
      } else {
        setPaymentStatus('pending');
        toast.warning('未检测到支付成功，请确认是否已完成付款。');
      }
    } catch {
      if (checkoutIdRef.current === requestedCheckoutId && isOpenRef.current) {
        setPaymentStatus('pending');
        toast.error('查询失败，请稍后重试或联系客服。');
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
      if (response.code !== 20000) toast.warning(response.msg || '取消失败，请核对支付结果');
      else closeModal();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '取消失败，请稍后重试');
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
            <h2 className="text-xl font-bold">完成支付</h2>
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
              aria-label="使用优惠码"
            >
              {activePromotion ? `已优惠 ¥${activePromotion.discount_amount}` : '使用优惠码'}
            </Button>
          )}
        </ModalHeader>
        <ModalBody>
          {!priceReady && <Card shadow="none" className="border border-warning-200 bg-warning-50"><CardBody className="gap-3"><p className="font-medium">套餐售价已更新</p><p className="text-sm">页面展示 ¥{selectedPackage?.price}，当前订单套餐价 ¥{baseAmount}。请确认新价格后再支付。</p><Button color="warning" onPress={() => setAcceptedBaseAmount(baseAmount)}>确认当前价格</Button></CardBody></Card>}
          {promotionPanelOpen && enablePromotionCode && paymentStatus === 'pending' && !qrCodeExpired && (
            <Card shadow="none" className="w-full min-w-0 shrink-0 border border-secondary-200 bg-secondary-50/40">
              <CardBody className="w-full min-w-0 gap-3 p-3">
                <div className="flex items-center gap-2 text-sm font-medium text-secondary-700">
                  <TicketPercent className="h-4 w-4 shrink-0" />
                  使用优惠码
                </div>
                <div className="flex w-full min-w-0 flex-col gap-2 sm:flex-row sm:items-start">
                  <Input
                    size="sm"
                    label="优惠码"
                    placeholder="请输入优惠码"
                    value={promotionCodeInput}
                    onValueChange={(value) => setPromotionCodeInput(value.toUpperCase())}
                    onKeyDown={(event) => event.key === 'Enter' && void handleApplyPromotion()}
                    className="min-w-0 flex-1"
                    description="使用成功后会按优惠价生成新的5分钟支付二维码"
                  />
                  <div className="flex shrink-0 gap-2 sm:pt-1">
                    {activePromotion && (
                      <Button size="sm" variant="light" onPress={handleRemovePromotion} isDisabled={actionsDisabled}>
                        不使用优惠
                      </Button>
                    )}
                    <Button size="sm" color="secondary" onPress={handleApplyPromotion} isLoading={promotionActionLoading} isDisabled={switchingPaymentMethod}>
                      使用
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
                  <div className="flex items-start gap-2"><WalletCards className="mt-0.5 h-4 w-4 text-success" /><div><p className="text-sm font-medium">返现余额抵扣</p><p className="text-xs text-default-500">可用余额 ¥{cashbackCredit.available_amount}，开启后自动最大抵扣{Number(cashbackCredit.min_payable_amount || 0) > 0 ? `，保留现金 ¥${Number(cashbackCredit.min_payable_amount).toFixed(2)}` : ''}</p></div></div>
                  <Switch aria-label="使用返现余额抵扣" isSelected={cashbackSelected} onValueChange={handleCashbackSwitch} isDisabled={actionsDisabled || invoiceSelected} />
                </div>
                {invoiceSelected && (
                  <p className="text-xs text-warning">已选择开票，返现抵扣与开票不可同时使用；取消开票后即可启用返现抵扣。</p>
                )}
                <p className="text-xs text-danger">成功购买后，返现余额抵扣部分不支持退回。</p>
              </CardBody>
            </Card>
          )}

          {activeOrder && (
            <div className="space-y-3 sm:space-y-6">
              {paymentReady && (
                <Card>
                  <CardBody className="space-y-1 p-3 sm:space-y-3 sm:p-4">
                    <div className="flex items-center justify-between gap-2"><span className="shrink-0 text-default-500">订单号</span><code className="break-all rounded bg-default-100 px-2 py-1 font-mono text-xs">{activeOrder.order_id}</code></div>
                    {activePromotion && (
                      <>
                        <div className="flex items-center justify-between text-sm"><span className="text-default-500">套餐原价</span><span className="text-default-400 line-through">¥{activePromotion.original_amount}</span></div>
                        <div className="flex items-center justify-between text-sm"><span className="flex items-center gap-2 text-default-500">优惠码 <Chip size="sm" color="success" variant="flat">{activePromotion.code}</Chip></span><span className="font-medium text-success">-¥{activePromotion.discount_amount}</span></div>
                      </>
                    )}
                    {cashbackSelected && <div className="flex items-center justify-between text-sm"><span className="text-default-500">返现余额抵扣</span><span className="font-medium text-success">-¥{ordinaryOrder?.cashback_credit_amount}</span></div>}
                    <div className="flex items-center justify-between"><span className="text-default-500">{activeOrder.invoice_requested ? getInvoicePriceLabel(activeOrder.invoice_snapshot?.surcharge_rate || eligibility?.surcharge_rate) : '现金支付金额'}</span><span className="text-2xl font-bold text-primary">¥{activeOrder.payable_amount || selectedPackage?.price}</span></div>
                    <div className="flex items-center justify-between"><span className="text-default-500">套餐时长</span><span className="font-medium">{selectedPackage ? getDurationText(selectedPackage.duration) : ''}</span></div>
                  </CardBody>
                </Card>
              )}

              <div className="text-center">
                {paymentStatus === 'pending' && !qrCodeExpired && !activeOrder.settled && (
                  <div className="space-y-2 sm:space-y-4">
                    <PaymentMethodSelector methods={methods} value={paymentMethod} onChange={handlePaymentMethodChange} isDisabled={actionsDisabled} isLoading={switchingPaymentMethod} />
                    {!activeMethodEnabled && <p className="rounded-lg bg-warning-50 px-4 py-3 text-sm text-warning-700">当前支付方式已关闭，请选择其他可用方式。</p>}
                    {paymentReady && activeMethodEnabled && !actionsDisabled && <>
                      <p className="text-sm text-default-500">请在 {formatCheckoutTime(remainingMs)} 内完成支付；超时后请勿再扫旧码</p>
                      {qrImage && <div className="flex justify-center"><Card className="relative p-3 shadow-sm sm:p-6"><motion.img key={activeOrder.order_id} src={qrImage} alt={`${paymentMethodLabel(activeOrder.pay_type)}支付二维码`} className="h-44 w-44 sm:h-52 sm:w-52" initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} /></Card></div>}
                      {activeOrder.payment_url && <a href={activeOrder.payment_url} target="_blank" rel="noopener noreferrer"><Button variant="flat" color="primary" endContent={<ExternalLink className="h-4 w-4" />}>打开{activeOrder.pay_type === 'alipay' ? '支付宝' : '微信'}支付页面</Button></a>}
                    </>}
                  </div>
                )}
                {paymentStatus === 'pending' && !qrCodeExpired && (
                  <div className="mt-4 flex justify-center">
                    <UserAgreementConsent isSelected={agreementAccepted} onValueChange={onAgreementValueChange} />
                  </div>
                )}
                {paymentStatus === 'pending' && !qrCodeExpired && !agreementReady && (
                  <p className="rounded-lg bg-warning-50 px-4 py-3 text-sm text-warning-700">勾选同意《用户协议》后显示支付二维码</p>
                )}

                {paymentStatus === 'pending' && !qrCodeExpired && invoiceFeatureAvailable && invoiceSelected && (
                  <div ref={invoicePanelRef} className="mt-5 rounded-lg border border-divider bg-default-50 p-3 text-left">
                    {eligibilityLoading && (
                      <div className="flex items-center gap-2 text-sm text-default-500">
                        <Spinner size="sm" />正在检查开票条件...
                      </div>
                    )}
                    {!eligibilityLoading && !eligibility && (
                      <div className="flex items-start gap-2 text-sm text-warning-700">
                        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                        <span>暂时无法查询开票资格，请关闭开关后重试。</span>
                      </div>
                    )}
                    {!eligibilityLoading && eligibility && !eligibility.eligible && (
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex items-start gap-2 text-sm text-warning-700">
                          <UserRoundCog className="mt-0.5 h-4 w-4 shrink-0" />
                          <span>{getInvoiceUnavailableText(eligibility.reason)}{invoiceProfileAction ? '，完善后返回即可开票。' : '。'}</span>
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
                            <p className="text-sm font-medium text-default-700">开票信息</p>
                            <p className="text-xs text-default-500">{getInvoicePriceLabel(eligibility.surcharge_rate)}：¥{eligibility.payable_amount}，预计 {eligibility.delivery_workdays} 个工作日内发送至邮箱</p>
                          </div>
                        </div>
                        {invoiceOrder ? (
                          <div className="space-y-1 rounded-lg bg-primary/5 p-3 text-sm">
                            <p>套餐原价：¥{invoiceOrder.base_amount}</p>
                            {invoiceOrder.promotion_snapshot && <p className="text-success">优惠码 {invoiceOrder.promotion_snapshot.code}：-¥{invoiceOrder.promotion_snapshot.discount_amount}</p>}
                            {invoiceOrder.invoice_snapshot?.base_amount && invoiceOrder.promotion_snapshot && <p>优惠后金额：¥{invoiceOrder.invoice_snapshot.base_amount}</p>}
                            <p className="font-medium text-primary">{getInvoicePriceLabel(invoiceOrder.invoice_snapshot?.surcharge_rate || eligibility.surcharge_rate)}：¥{invoiceOrder.payable_amount}</p>
                            <p>抬头：{invoiceOrder.invoice_snapshot?.title}</p>
                            <p>税号：{invoiceOrder.invoice_snapshot?.tax_number}</p>
                            <p>接收邮箱：{invoiceOrder.invoice_snapshot?.email}</p>
                          </div>
                        ) : invoiceCreationFailed ? (
                          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                            <div className="flex items-start gap-2 text-sm text-warning-700">
                              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                              <span>开票订单生成失败，请重试。</span>
                            </div>
                            <Button size="sm" color="warning" variant="flat" onPress={() => void handleInvoiceSwitch(true)}>重试</Button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-2 text-sm text-default-500">
                            <Spinner size="sm" />{creatingInvoiceOrder ? '正在生成开票二维码...' : '正在准备开票二维码...'}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
                {paymentStatus === 'checking' && <Spinner label="正在确认支付结果" />}
                {paymentStatus === 'pending' && qrCodeExpired && (
                  <div className="space-y-4">
                    <AlertCircle className="mx-auto h-12 w-12 text-warning" />
                    <p className="font-medium">本次结账已超时，请勿再扫旧码</p>
                    <p className="text-sm text-default-500">已付款请先查询；重新生成将按当前价格结账。</p>
                    <div className="flex flex-wrap justify-center gap-2">
                      <Button color="primary" onPress={handleManualCheck} isDisabled={busy}>查询支付结果</Button>
                      <Button variant="flat" onPress={refresh} isLoading={busy}>重新生成</Button>
                    </div>
                  </div>
                )}
                {paymentStatus === 'review' && (
                  <div className="space-y-4">
                    <AlertCircle className="mx-auto h-12 w-12 text-warning" />
                    <p>{refund === 'pending' ? '已到账，等待人工退款' : refund === 'refunded' ? '该笔付款已退款' : '已收到付款，正在核对'}</p>
                    <p className="text-sm text-default-500">请勿重复付款，可在订单记录中查看进度。</p>
                  </div>
                )}
                {paymentStatus === 'success' && (
                  <div className="space-y-6">
                    <CheckCircle className="mx-auto h-20 w-20 text-success" />
                    <div>
                      <h3 className="mb-2 text-2xl font-bold text-success">支付成功！</h3>
                      <p className="text-default-500">套餐已更新，可以继续使用服务。</p>
                    </div>
                    <div className="flex flex-wrap justify-center gap-2">
                      <Button color="primary" onPress={() => { closeModal(); navigate('/jumpns'); }}>
                        {isAgentStorefront ? '进入服务' : '回到聊天页面'}
                      </Button>
                      <Button variant="light" onPress={closeModal}>留在此页</Button>
                    </div>
                  </div>
                )}
                {paymentStatus === 'failed' && <div className="space-y-4"><AlertCircle className="mx-auto h-12 w-12 text-danger" /><p>支付异常，请联系客服处理</p></div>}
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
                        aria-label="是否开票"
                        classNames={{ label: 'text-xs text-default-500' }}
                      >
                        是否开票
                      </Switch>
                    </span>
                  </Tooltip>
                )}
              </div>
              <div className="ml-auto flex flex-wrap justify-end gap-1">
                {(activePromotion || cashbackSelected) && <Button size="sm" variant="light" color="danger" onPress={cancelCheckout} isDisabled={actionsDisabled}>取消支付</Button>}
                <Button size="sm" variant="light" onPress={closeModal}>稍后支付</Button>
                <Button size="sm" color="success" onPress={handleManualCheck} isLoading={manualCheckLoading} isDisabled={!paymentReady || actionsDisabled}>我已完成支付</Button>
              </div>
            </div>
          )}
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
};
