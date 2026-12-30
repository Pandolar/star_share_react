import React, { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { CheckCircle, AlertCircle, ExternalLink, Zap } from 'lucide-react';
import '../admin/styles/admin.css';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogBody,
  DialogFooter,
  Button,
  Card,
  CardContent,
  VeynodeSpinner,
} from '../admin/ui';
import { resetQuotaApi, orderUserApi, type PaymentMethod } from '../services/userApi';
import { PaymentMethodSelector, paymentMethodLabel } from './PaymentMethodSelector';
import { toast } from '../utils/toast';
import { generateQRCodeDataUrl } from '../pages/user/tabs/subscription/qrCode';
import { getCheckoutRemainingMs, formatCheckoutTime } from '../pages/user/tabs/subscription/checkoutExpiry';
import { useIsMobile } from '../hooks/useIsMobile';
import { UserAgreementConsent, useUserAgreementRequirement } from './UserAgreementConsent';
import { useWhiteLabel } from '../contexts/WhiteLabelContext';

interface OrderInfo {
  order_id: string;
  checkout_id: string;
  payment_url: string | null;
  qr_code: string;
  pay_type: PaymentMethod;
  payable_amount?: string | number | null;
  expires_at?: string | null;
  expires_in_seconds?: number;
}

interface ResetQuotaModalProps {
  isOpen: boolean;
  price: number;
  onClose: () => void;
  // 支付成功回调（配额已清空）。默认刷新页面。
  onSuccess?: () => void;
}

type PaymentStatus = 'confirming' | 'loading' | 'pending' | 'checking' | 'success' | 'failed' | 'review';

/**
 * 付费重置配额支付弹窗。
 * 先确认金额与用户协议，再创建订单并轮询支付状态。
 */
export const ResetQuotaModal: React.FC<ResetQuotaModalProps> = ({
  isOpen,
  price,
  onClose,
  onSuccess,
}) => {
  const isMobileDevice = useIsMobile();
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus>('confirming');
  const [orderInfo, setOrderInfo] = useState<OrderInfo | null>(null);
  const [qrCodeExpired, setQrCodeExpired] = useState(false);
  const [remaining, setRemaining] = useState(0);
  const [manualCheckLoading, setManualCheckLoading] = useState(false);
  const [createError, setCreateError] = useState('');
  const [agreementAccepted, setAgreementAccepted] = useState(true);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('wxpay');
  const [isSwitching, setIsSwitching] = useState(false);
  const { isRequired: isAgreementRequired } = useUserAgreementRequirement();
  const { payment_methods: paymentMethods } = useWhiteLabel();

  const checkIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const qrTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const requestRef = useRef(0);
  const settledRef = useRef(false);
  const activeCheckoutRef = useRef<string | null>(null);
  const deadlineRef = useRef(0);
  const onSuccessRef = useRef(onSuccess);
  onSuccessRef.current = onSuccess;
  const methodsRef = useRef(paymentMethods);
  methodsRef.current = paymentMethods;

  const cleanup = useCallback(() => {
    if (checkIntervalRef.current) {
      clearInterval(checkIntervalRef.current);
      checkIntervalRef.current = null;
    }
    if (qrTimerRef.current) {
      clearTimeout(qrTimerRef.current);
      qrTimerRef.current = null;
    }
  }, []);

  const finishSuccess = useCallback(() => {
    if (settledRef.current) return;
    settledRef.current = true;
    requestRef.current += 1;
    setPaymentStatus('success');
    cleanup();
    setTimeout(() => {
      if (onSuccessRef.current) onSuccessRef.current();
      else window.location.reload();
    }, 1800);
  }, [cleanup]);

  useEffect(() => {
    if (!isOpen) {
      requestRef.current += 1;
      activeCheckoutRef.current = null;
      settledRef.current = true;
      cleanup();
      return;
    }
    requestRef.current += 1;
    settledRef.current = false;
    activeCheckoutRef.current = null;
    setPaymentStatus('confirming');
    setOrderInfo(null);
    setPaymentMethod(methodsRef.current[0] || 'wxpay');
    setQrCodeExpired(false);
    setCreateError('');
    setAgreementAccepted(true);
  }, [isOpen, cleanup]);

  useEffect(() => {
    if (paymentStatus === 'confirming' && !paymentMethods.includes(paymentMethod)) setPaymentMethod(paymentMethods[0] || 'wxpay');
  }, [paymentMethods, paymentMethod, paymentStatus]);

  const createResetOrder = async () => {
    if (!paymentMethods[0]) {
      toast.warning('当前暂未开放在线支付');
      return;
    }
    if (isAgreementRequired && !agreementAccepted) {
      toast.warning('请先勾选同意《用户协议》');
      return;
    }
    const requestId = ++requestRef.current;
    setPaymentStatus('loading');
    setOrderInfo(null);
    setQrCodeExpired(false);
    setCreateError('');
    try {
      const isAndroid = /android/i.test(navigator.userAgent);
      const response = await resetQuotaApi.createOrder({ device: isMobileDevice ? 'mobile' : 'pc', payment_method: paymentMethod,
        refresh_checkout_id: qrCodeExpired ? orderInfo?.checkout_id : undefined });
      if (requestRef.current !== requestId || !isOpen || settledRef.current) return;
      if (response.code === 20000 && response.data?.order_id && response.data.checkout_id) {
        if (response.data.settled) { finishSuccess(); return; }
        activeCheckoutRef.current = response.data.checkout_id;
        deadlineRef.current = Date.now() + getCheckoutRemainingMs(response.data);
        setPaymentMethod(response.data.pay_type);
        setOrderInfo(response.data);
        setPaymentStatus('pending');
        if (isAndroid && response.data.payment_url) window.open(response.data.payment_url, '_blank');
      } else {
        setCreateError(response.msg || '创建订单失败');
        setPaymentStatus('failed');
      }
    } catch (requestError) {
      if (requestRef.current !== requestId || !isOpen || settledRef.current) return;
      setCreateError(requestError instanceof Error ? requestError.message : '网络错误');
      setPaymentStatus('failed');
    }
  };
  const handlePaymentMethodChange = async (method: PaymentMethod) => {
    if (!orderInfo?.checkout_id || method === paymentMethod || isSwitching || settledRef.current) return;
    const checkoutId = orderInfo.checkout_id;
    const requestId = ++requestRef.current;
    setIsSwitching(true);
    try {
      const response = await orderUserApi.getCheckoutPayment(checkoutId, method, false, isMobileDevice ? 'mobile' : 'pc');
      if (requestRef.current !== requestId || activeCheckoutRef.current !== checkoutId || settledRef.current || !isOpen) return;
      if (response.code === 20000 && response.data) {
        setPaymentMethod(response.data.pay_type);
        setOrderInfo({ ...orderInfo, ...response.data, qr_code: response.data.qr_code || '' });
      } else toast.error(response.msg || '切换支付方式失败');
    } catch { if (requestRef.current === requestId && isOpen) toast.error('切换支付方式失败，请稍后重试'); }
    finally { if (requestRef.current === requestId) setIsSwitching(false); }
  };

  // 拿到订单后开始轮询 + 二维码过期计时
  useEffect(() => {
    if (!isOpen || !orderInfo?.checkout_id) return;
    const checkoutId = orderInfo.checkout_id;
    activeCheckoutRef.current = checkoutId;
    const tick = () => setRemaining(Math.max(0, deadlineRef.current - Date.now()));
    tick();
    const countdown = window.setInterval(tick, 1000);
    qrTimerRef.current = setTimeout(() => {
      setQrCodeExpired(true);
      cleanup();
    }, Math.max(0, deadlineRef.current - Date.now()));
    checkIntervalRef.current = setInterval(async () => {
      if (settledRef.current || activeCheckoutRef.current !== checkoutId) return;
      try {
        const response = await orderUserApi.getCheckoutStatus(checkoutId);
        if (settledRef.current || activeCheckoutRef.current !== checkoutId) return;
        if (response.data?.paid) finishSuccess();
        else if (response.data?.payment_requires_review || response.data?.payment_received) {
          settledRef.current = Boolean(response.data.payment_requires_review);
          setPaymentStatus('review');
          if (settledRef.current) cleanup();
        }
        else if (response.data?.expires_in_seconds === 0 || (response.data?.orders.length && response.data.orders.every((item) => item.status === 'failed'))) setQrCodeExpired(true);
      } catch { /* 网络异常时继续轮询 */ }
    }, 1500);
    return () => { window.clearInterval(countdown); cleanup(); };
  }, [isOpen, orderInfo?.checkout_id, finishSuccess, cleanup]);

  const handleManualCheck = async () => {
    if (!orderInfo?.checkout_id || isSwitching) return;
    const requestId = requestRef.current;
    const checkoutId = orderInfo.checkout_id;
    try {
      setManualCheckLoading(true);
      setPaymentStatus('checking');
      const status = await orderUserApi.getCheckoutStatus(checkoutId);
      if (requestRef.current !== requestId || activeCheckoutRef.current !== checkoutId || settledRef.current || !isOpen) return;
      const pendingIds = status.data?.orders.filter((item) => item.can_verify ?? item.status === 'pending').map((item) => item.order_id) || [];
      await Promise.all(pendingIds.map((id) => orderUserApi.forceGetPayStatus(id)));
      const refreshed = await orderUserApi.getCheckoutStatus(checkoutId);
      if (requestRef.current !== requestId || activeCheckoutRef.current !== checkoutId || settledRef.current || !isOpen) return;
      if (refreshed.data?.paid) finishSuccess();
      else if (refreshed.data?.payment_requires_review || refreshed.data?.payment_received) {
        settledRef.current = Boolean(refreshed.data.payment_requires_review);
        if (settledRef.current) cleanup();
        setPaymentStatus('review');
      }
      else { setPaymentStatus('pending'); toast.warning('未检测到支付成功，请确认是否已完成付款。'); }
    } catch {
      if (requestRef.current === requestId && isOpen) { setPaymentStatus('pending'); toast.error('查询失败，请稍后重试或联系客服。'); }
    } finally {
      if (requestRef.current === requestId && isOpen) setManualCheckLoading(false);
    }
  };

  const handleClose = () => {
    requestRef.current += 1;
    activeCheckoutRef.current = null;
    settledRef.current = true;
    cleanup();
    setPaymentStatus('loading');
    setOrderInfo(null);
    setIsSwitching(false);
    setQrCodeExpired(false);
    setManualCheckLoading(false);
    setCreateError('');
    onClose();
  };

  const qrCodeValue = orderInfo?.qr_code || orderInfo?.payment_url || '';
  const qrImage = React.useMemo(() => qrCodeValue ? generateQRCodeDataUrl(qrCodeValue) : '', [qrCodeValue]);
  const activeMethodEnabled = Boolean(orderInfo && paymentMethods.includes(orderInfo.pay_type));

  const showFooter = paymentStatus === 'confirming' || (paymentStatus === 'pending' && !qrCodeExpired);

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) handleClose();
      }}
    >
      <DialogContent
        size="md"
        hideClose={paymentStatus === 'success'}
        className="max-h-[92vh]"
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-lg">
            <Zap className="w-5 h-5 text-[var(--a-warning)]" />
            付费重置配额
          </DialogTitle>
          <DialogDescription>
            支付成功后立即清空本周期已用配额，恢复可用次数
          </DialogDescription>
        </DialogHeader>

        <DialogBody className="py-4 sm:py-6">
          <div className="space-y-6">
            {/* 订单摘要 */}
            <Card>
              <CardContent className="p-4">
                <div className="space-y-3">
                  {orderInfo && (
                    <div className="flex justify-between items-center">
                      <span className="text-[var(--a-fg-muted)]">订单号</span>
                      <code className="text-xs bg-[var(--a-surface-subtle)] text-[var(--a-fg)] px-2 py-1 rounded font-mono">
                        {orderInfo.order_id}
                      </code>
                    </div>
                  )}
                  <div className="flex justify-between items-center">
                    <span className="text-[var(--a-fg-muted)]">支付金额</span>
                    <span className="text-2xl font-bold text-[var(--a-primary-text)]">¥{orderInfo?.payable_amount ?? price}</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-[var(--a-fg-muted)]">说明</span>
                    <span className="font-medium text-sm text-[var(--a-fg)]">立即重置当前周期配额</span>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* 支付区域 */}
            <div className="text-center">
              {paymentStatus === 'confirming' && (
                <div className="mx-auto max-w-sm space-y-3 py-4 text-left">
                  <p className="text-sm leading-6 text-[var(--a-fg-muted)]">确认金额后继续，下一步将生成 10 分钟有效的支付二维码。</p>
                  <PaymentMethodSelector methods={paymentMethods} value={paymentMethod} onChange={setPaymentMethod} />
                  <UserAgreementConsent isSelected={agreementAccepted} onValueChange={setAgreementAccepted} />
                </div>
              )}
              {paymentStatus === 'loading' && (
                <div className="space-y-4 py-6">
                  <VeynodeSpinner className="size-8 mx-auto text-[var(--a-primary)]" />
                  <p className="text-[var(--a-fg-muted)]">正在创建订单...</p>
                </div>
              )}

              {paymentStatus === 'pending' && !qrCodeExpired && orderInfo && (
                <div className="space-y-4">
                  <PaymentMethodSelector methods={paymentMethods} value={paymentMethod} onChange={handlePaymentMethodChange} isDisabled={isSwitching || manualCheckLoading} isLoading={isSwitching} />
                  {!activeMethodEnabled && (
                    <p className="rounded-lg border border-[var(--a-warning-border)] bg-[var(--a-warning-soft)] px-4 py-3 text-sm text-[var(--a-warning)]">
                      当前支付方式已关闭，请选择其他可用方式。
                    </p>
                  )}
                  {!isSwitching && activeMethodEnabled && <>
                    <p className="text-sm text-[var(--a-fg-muted)]">请在 {formatCheckoutTime(remaining)} 内完成支付；超时后请勿再扫旧码。</p>
                    {qrCodeValue && (
                      <div className="flex justify-center">
                        <Card className="p-4 sm:p-6 relative shadow-sm bg-white">
                          <motion.img src={qrImage} alt="支付二维码" className="w-44 h-44 sm:w-52 sm:h-52" initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 0.2 }} />
                        </Card>
                      </div>
                    )}
                    {orderInfo.payment_url && (
                      <a href={orderInfo.payment_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm text-[var(--a-primary-text)] hover:underline">
                        <ExternalLink size={14} />
                        无法扫码？点击跳转{paymentMethodLabel(orderInfo.pay_type)}支付页面
                      </a>
                    )}
                  </>}
                </div>
              )}

              {paymentStatus === 'pending' && qrCodeExpired && (
                <div className="space-y-4">
                  <AlertCircle className="w-12 h-12 mx-auto text-[var(--a-danger)]" />
                  <p className="font-medium text-[var(--a-danger)]">支付码已超时，请勿继续付款</p>
                  <div className="flex justify-center gap-2">
                    <Button variant="secondary" onClick={handleManualCheck} loading={manualCheckLoading}>查询支付结果</Button>
                    <Button className="bg-amber-600 text-white hover:bg-amber-700 border-transparent" onClick={() => void createResetOrder()} disabled={isAgreementRequired && !agreementAccepted}>重新生成</Button>
                    <Button variant="ghost" onClick={handleClose}>关闭</Button>
                  </div>
                </div>
              )}

              {paymentStatus === 'checking' && (
                <div className="space-y-4 py-6">
                  <VeynodeSpinner className="size-8 mx-auto text-[var(--a-primary)]" />
                  <p className="text-[var(--a-fg-muted)]">正在确认支付结果...</p>
                </div>
              )}

              {paymentStatus === 'review' && (
                <div className="space-y-4 py-6">
                  <AlertCircle className="w-12 h-12 mx-auto text-[var(--a-warning)]" />
                  <h3 className="text-lg font-semibold text-[var(--a-warning)]">已收到付款，正在核对</h3>
                  <p className="text-sm text-[var(--a-fg-muted)]">权益尚未更新，请勿重复支付。</p>
                </div>
              )}
              {paymentStatus === 'success' && (
                <div className="space-y-6 py-4">
                  <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring', duration: 0.6 }}>
                    <CheckCircle className="w-20 h-20 mx-auto text-[var(--a-success)]" />
                  </motion.div>
                  <div>
                    <h3 className="text-2xl font-bold text-[var(--a-success)] mb-2">重置成功！</h3>
                    <p className="text-[var(--a-fg-muted)]">配额已清空，页面即将刷新...</p>
                  </div>
                </div>
              )}

              {paymentStatus === 'failed' && (
                <div className="space-y-4 py-6">
                  <AlertCircle className="w-12 h-12 mx-auto text-[var(--a-danger)]" />
                  <div>
                    <h3 className="text-lg font-semibold text-[var(--a-danger)] mb-2">下单失败</h3>
                    <p className="text-[var(--a-fg-muted)] text-sm">{createError || '请稍后重试或联系客服'}</p>
                  </div>
                  <Button variant="secondary" onClick={handleClose}>
                    关闭
                  </Button>
                </div>
              )}
            </div>
          </div>
        </DialogBody>

        {showFooter && (
          <DialogFooter>
            {paymentStatus === 'confirming' && (
              <div className="flex w-full items-center justify-end gap-2">
                <Button variant="ghost" onClick={handleClose}>取消</Button>
                <Button
                  className="bg-amber-600 text-white hover:bg-amber-700 border-transparent"
                  disabled={isAgreementRequired && !agreementAccepted}
                  onClick={() => void createResetOrder()}
                >
                  继续支付
                </Button>
              </div>
            )}
            {paymentStatus === 'pending' && !qrCodeExpired && (
              <div className="flex w-full justify-between items-center">
                <Button variant="ghost" onClick={handleClose}>
                  取消支付
                </Button>
                <Button
                  className="bg-emerald-600 text-white hover:bg-emerald-700 border-transparent"
                  onClick={handleManualCheck}
                  loading={manualCheckLoading}
                >
                  我已完成支付
                </Button>
              </div>
            )}
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
};

export default ResetQuotaModal;
