/**
 * 订阅套餐Tab页面
 * 显示用户当前订阅和可用套餐
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation, Trans } from 'react-i18next';
import { Alert, Card, CardBody, Button, Chip, Input, Modal, ModalBody, ModalContent, ModalFooter, ModalHeader, Spinner, Tab, Tabs, Tooltip } from '@heroui/react';
import { motion, AnimatePresence } from 'framer-motion';
import { Package, Star, Crown, AlertCircle, Calendar, Timer, ChevronDown, Info } from 'lucide-react';
import { packageUserApi, orderUserApi, teamUserApi, userInfoApi, type PackageInfoResponse, type PaymentMethod } from '../../../services/userApi';
import { toast } from '../../../utils/toast';
import { useIsMobile } from '../../../hooks/useIsMobile';
import { useWhiteLabel } from '../../../contexts/WhiteLabelContext';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { PaymentModal } from './subscription/PaymentModal';
import { PENDING_REDEEM_CODE_KEY } from '../../../services/redeemApi';
import { CdkRedeemModal } from './subscription/CdkRedeemModal';
import { useUserAgreementRequirement } from '../../../components/UserAgreementConsent';
import ExpiredPackageNotice from '../../../components/user/ExpiredPackageNotice';
import { useLimitUsage } from '../../../hooks/useLimitUsage';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  PackageInfo,
  isPurchasablePackage,
  type PurchasablePackage,
  OrderInfo,
  SubscriptionType,
  SubscriptionCategory,
  categorizePackage,
  getDurationText,
  calculateMonthlyPrice,
  shouldShowMonthlyPrice,
} from './subscription/types';
import { formatDuration, formatMoney } from '../../../i18n/format';
const isSupremePackage = (pkg: PackageInfo) => pkg.level.toLowerCase() === 'supreme';
const getPackageCategory = (pkg: PackageInfo): SubscriptionType =>
  isSupremePackage(pkg) ? 'more' : categorizePackage(pkg.duration);

type SubscriptionTabProps = { onPaymentOpenChange?: (open: boolean) => void };


export const SubscriptionTab: React.FC<SubscriptionTabProps> = (props) => {
  const { t } = useTranslation('user-sub');
  const { site_id: siteId, loading } = useWhiteLabel();
  if (loading) return <div className="flex min-h-64 items-center justify-center"><Spinner label={t('tab.confirmingSite')} /></div>;
  return <SubscriptionCheckout key={siteId ?? 'self'} {...props} />;
};

const SubscriptionCheckout: React.FC<SubscriptionTabProps> = ({ onPaymentOpenChange }) => {
  const { t } = useTranslation('user-sub');
  const [packages, setPackages] = useState<PackageInfoResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [catalogAttempt, setCatalogAttempt] = useState(0);
  const [error, setError] = useState('');
  const [selectedPackage, setSelectedPackage] = useState<PackageInfoResponse | null>(null);
  const [ordinaryOrder, setOrdinaryOrder] = useState<OrderInfo | null>(null);
  const [invoiceOrder, setInvoiceOrder] = useState<OrderInfo | null>(null);
  const [orderLoading, setOrderLoading] = useState(false);
  const [firstOrderPackageId, setFirstOrderPackageId] = useState<number | null>(null);
  const firstOrderAttempt = React.useRef<symbol | null>(null);
  const [priceChange, setPriceChange] = useState<{ previousPrice: number; package: PurchasablePackage } | null>(null);
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [selectedPaymentMethod, setSelectedPaymentMethod] = useState<PaymentMethod>('wxpay');
  const activeCheckoutIdRef = React.useRef<string | undefined>(undefined);
  const [categoryPreference, setSelectedCategory] = useState<SubscriptionType>('yearly');
  const [showSubscriptionGuide, setShowSubscriptionGuide] = useState(false);
  const [redeemModalOpen, setRedeemModalOpen] = useState(false);
  const [agreementAccepted, setAgreementAccepted] = useState(true);
  const [teamMembershipBlocked, setTeamMembershipBlocked] = useState(false);
  const [teamMembershipLoading, setTeamMembershipLoading] = useState(true);
  const [teamMembershipName, setTeamMembershipName] = useState('');
  const [activeSubscription, setActiveSubscription] = useState<{ level: string; priority: number } | null>(null);
  const [subscriptionLoading, setSubscriptionLoading] = useState(true);
  const [subscriptionError, setSubscriptionError] = useState('');
  activeCheckoutIdRef.current = ordinaryOrder?.checkout_id;
  React.useLayoutEffect(() => () => { firstOrderAttempt.current = null; }, []);


  const isMobileDevice = useIsMobile();
  const { subscription_notice: subscriptionNotice, features, payment_methods: paymentMethods, isAgentStorefront } = useWhiteLabel();
  const canPurchaseOnline = features.online_purchase;
  const canExchangeCdk = features.cdk_exchange;
  const canUseTeam = features.team;
  const firstPaymentMethod = paymentMethods[0];
  const paymentFlowOpen = paymentModalOpen || orderLoading || firstOrderPackageId !== null || (priceChange !== null && canPurchaseOnline);
  useEffect(() => { onPaymentOpenChange?.(paymentFlowOpen); }, [onPaymentOpenChange, paymentFlowOpen]);
  useEffect(() => { if (!canPurchaseOnline && priceChange) setPriceChange(null); }, [canPurchaseOnline, priceChange]);
  const { isRequired: isAgreementRequired } = useUserAgreementRequirement();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileSelectedPackageId, setMobileSelectedPackageId] = useState<number | null>(null);
  const params = new URLSearchParams(location.search);
  const targetId = params.get('renew') || params.get('upgrade');
  const handledTargetId = React.useRef<string | null>(null);
  const { data: limitUsage } = useLimitUsage(true, false);

  const [cdkCode, setCdkCode] = useState('');
  const openCdkRedeem = (initialCode = '') => {
    if (isMobileDevice) {
      navigate('?tab=redeem', { state: { fromCenter: 'subscription' } });
      return;
    }
    if (isAgentStorefront) {
      if (initialCode.trim()) sessionStorage.setItem(PENDING_REDEEM_CODE_KEY, initialCode.trim());
      navigate('/redeem');
      return;
    }
    setCdkCode(initialCode);
    setRedeemModalOpen(true);
  };

  const subscriptionCategories: SubscriptionCategory[] = useMemo(
    () => [
      { key: 'yearly', label: t('categories.yearly.label'), icon: <Crown className="w-6 h-6" />, description: t('categories.yearly.description') },
      { key: 'quarterly', label: t('categories.quarterly.label'), icon: <Star className="w-6 h-6" />, description: t('categories.quarterly.description') },
      { key: 'monthly', label: t('categories.monthly.label'), icon: <Package className="w-6 h-6" />, description: t('categories.monthly.description') },
      { key: 'weekly', label: t('categories.weekly.label'), icon: <Calendar className="w-6 h-6" />, description: t('categories.weekly.description') },
      { key: 'more', label: t('categories.more.label'), icon: <Timer className="w-6 h-6" />, description: t('categories.more.description') },
    ],
    [t]
  );

  const groupedPackages = useMemo(() => {
    const groups: Record<SubscriptionType, PackageInfoResponse[]> = {
      weekly: [],
      monthly: [],
      quarterly: [],
      yearly: [],
      more: [],
    };
    packages.forEach((pkg) => {
      groups[getPackageCategory(pkg)].push(pkg);
    });
    for (const group of Object.values(groups)) group.sort((a, b) => a.priority - b.priority);
    return groups;
  }, [packages]);

  const availableCategories = useMemo(
    () => subscriptionCategories.filter((c) => groupedPackages[c.key].length > 0),
    [groupedPackages, subscriptionCategories]
  );

  const selectedCategory = groupedPackages[categoryPreference].length > 0
    ? categoryPreference : availableCategories[0]?.key ?? categoryPreference;

  useEffect(() => {
    let cancelled = false;
    void packageUserApi.getPackages().then((response) => {
      if (cancelled) return;
      if (response.code === 20000) setPackages(response.data || []);
      else setError(response.msg || t('tab.catalogError'));
    }).catch((err: unknown) => {
      if (!cancelled) setError(err instanceof Error ? err.message : t('tab.networkError'));
    }).finally(() => {
      if (!cancelled) setLoading(false);
    });
    return () => { cancelled = true; };
  }, [catalogAttempt, t]);

  useEffect(() => {
    if (loading || error || handledTargetId.current === targetId) return;
    handledTargetId.current = targetId;
    if (!targetId) return;
    const target = packages.find(pkg => String(pkg.id) === targetId);
    if (isPurchasablePackage(target)) {
      setSelectedCategory(getPackageCategory(target));
      setMobileSelectedPackageId(target.id);
    } else {
      toast.info(t('tab.packageRemoved'));
    }
  }, [error, loading, packages, targetId, t]);

  useEffect(() => {
    if (!canUseTeam) {
      setTeamMembershipBlocked(false);
      setTeamMembershipLoading(false);
      return;
    }
    let cancelled = false;
    setTeamMembershipLoading(true);
    void teamUserApi.getTeam()
      .then((response) => {
        if (cancelled) return;
        const currentTeam = response.code === 20000 ? response.data?.team : null;
        setTeamMembershipBlocked(Boolean(currentTeam));
        setTeamMembershipName(currentTeam?.team_name || t('tab.defaultTeamName'));
      })
      .catch(() => {
        if (!cancelled) {
          setTeamMembershipBlocked(false);
          setTeamMembershipName('');
        }
      })
      .finally(() => {
        if (!cancelled) setTeamMembershipLoading(false);
      });
    return () => { cancelled = true; };
  }, [canUseTeam, t]);

  const fetchActiveSubscription = useCallback(async () => {
    if (!canPurchaseOnline) {
      setActiveSubscription(null);
      setSubscriptionError('');
      setSubscriptionLoading(false);
      return;
    }
    setSubscriptionLoading(true);
    try {
      const response = await userInfoApi.getUserInfo();
      if (response.code !== 20000) throw new Error(response.msg || t('tab.currentPackageError'));
      const active = response.data?.user_active_packages;
      if (active?.package_id && active.status !== 'frozen') {
        const priority = Number(active.priority);
        if (!Number.isFinite(priority) || !active.level) throw new Error(t('tab.invalidPackageLevel'));
        setActiveSubscription({ level: active.level, priority });
      } else {
        setActiveSubscription(null);
      }
      setSubscriptionError('');
    } catch (err) {
      setActiveSubscription(null);
      setSubscriptionError(err instanceof Error ? err.message : t('tab.currentPackageError'));
    } finally {
      setSubscriptionLoading(false);
    }
  }, [canPurchaseOnline, t]);

  useEffect(() => { void fetchActiveSubscription(); }, [fetchActiveSubscription]);

  useEffect(() => {
    if (!canPurchaseOnline) return;
    const refreshOnReturn = () => {
      if (!document.hidden) void fetchActiveSubscription();
    };
    document.addEventListener('visibilitychange', refreshOnReturn);
    return () => document.removeEventListener('visibilitychange', refreshOnReturn);
  }, [fetchActiveSubscription, canPurchaseOnline]);

  // 创建订单
  const createOrder = async (pkg: PackageInfoResponse, refreshCheckoutId?: string) => {
    if (firstOrderAttempt.current || orderLoading || (paymentModalOpen && !refreshCheckoutId) || !canPurchaseOnline || !isPurchasablePackage(pkg)) return;
    if (!firstPaymentMethod) {
      toast.warning(t('tab.onlinePaymentUnavailable'));
      return;
    }
    if (teamMembershipLoading) {
      toast.info(t('tab.teamStatusChecking'));
      return;
    }
    if (teamMembershipBlocked) {
      toast.warning(t('tab.teamBlockedToast'));
      return;
    }
    if (subscriptionLoading || subscriptionError) {
      toast.warning(subscriptionError || t('tab.packageLevelChecking'));
      return;
    }
    if (activeSubscription && pkg.category === 'GPT' && pkg.priority < activeSubscription.priority) return;
    const attempt = Symbol();
    firstOrderAttempt.current = attempt;
    setFirstOrderPackageId(pkg.id);
    setPriceChange(null);
    const markPackageUnavailable = () => {
      setPackages((current) => current.map((item) => item.id === pkg.id
        ? { ...item, purchasable: false, price: null } : item));
      toast.warning(t('tab.packageUnavailable'));
    };
    try {
      const response = await orderUserApi.createOrder(pkg.id, {
        ...(isMobileDevice ? { device: 'mobile' as const } : {}),
        payment_method: refreshCheckoutId ? selectedPaymentMethod : firstPaymentMethod,
        expected_price: pkg.price.toFixed(2),
        ...(refreshCheckoutId ? { refresh_checkout_id: refreshCheckoutId } : {}),
      });
      if (firstOrderAttempt.current !== attempt || (refreshCheckoutId && activeCheckoutIdRef.current !== refreshCheckoutId)) return;
      if (response.code === 20000) {
        const responseMethod = response.data.pay_type as PaymentMethod;
        const nextOrder = { ...response.data, qr_code: response.data.qr_code || '', pay_type: responseMethod, invoice_snapshot: response.data.invoice_snapshot || null } as OrderInfo;
        setSelectedPaymentMethod(responseMethod);
        setAgreementAccepted(true);
        setSelectedPackage(pkg);
        activeCheckoutIdRef.current = nextOrder.checkout_id;
        setOrdinaryOrder(nextOrder);
        const invoiceCandidate = response.data.invoice_order;
        setInvoiceOrder(invoiceCandidate ? { ...nextOrder, ...invoiceCandidate, invoice_requested: true, qr_code: invoiceCandidate.qr_code || '', pay_type: invoiceCandidate.pay_type as PaymentMethod, invoice_snapshot: invoiceCandidate.invoice_snapshot || null } : null);
        setPaymentModalOpen(true);
      } else if (response.error_code === 'package_price_changed') {
        if (refreshCheckoutId) setPaymentModalOpen(false);
        const latest = await packageUserApi.getLatestPackage(pkg.id);
        if (firstOrderAttempt.current !== attempt) return;
        if (!isPurchasablePackage(latest)) {
          markPackageUnavailable();
          return;
        }
        const updated = { ...pkg, price: latest.price };
        setPackages((current) => current.map((item) => item.id === pkg.id ? updated : item));
        setPriceChange({ previousPrice: pkg.price, package: updated });
      } else if (response.error_code === 'package_unavailable') {
        markPackageUnavailable();
      } else {
        toast.error(response.msg || t('tab.createOrderFailed'));
      }
    } catch (err) {
      if (firstOrderAttempt.current === attempt) toast.error(err instanceof Error ? err.message : t('tab.networkError'));
    } finally {
      if (firstOrderAttempt.current === attempt) {
        firstOrderAttempt.current = null;
        setFirstOrderPackageId(null);
      }
    }
  };
  const refreshCheckout = async (checkoutId: string) => {
    if (!selectedPackage) return;
    await createOrder(selectedPackage, checkoutId);
  };

  const createInvoiceOrder = async (targetCheckoutId?: string) => {
    if (isAgreementRequired && !agreementAccepted) return null;
    const checkoutId = targetCheckoutId || ordinaryOrder?.checkout_id;
    if (!selectedPackage || !checkoutId) return null;
    if (invoiceOrder?.checkout_id === checkoutId) return invoiceOrder;
    setOrderLoading(true);
    try {
      const response = await orderUserApi.createOrder(selectedPackage.id, {
        ...(isMobileDevice ? { device: 'mobile' as const } : {}),
        payment_method: selectedPaymentMethod,
        invoice_requested: true,
        checkout_id: checkoutId,
      });
      if (response.code === 20000) {
        if (activeCheckoutIdRef.current !== checkoutId) return null;
        const nextOrder = { ...response.data, qr_code: response.data.qr_code || '', pay_type: response.data.pay_type as PaymentMethod, invoice_snapshot: response.data.invoice_snapshot || null } as OrderInfo;
        setInvoiceOrder(nextOrder);
        return nextOrder;
      }
      else {
        toast.error(response.msg || t('tab.createInvoiceOrderFailed'));
        return null;
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('tab.createInvoiceOrderFailed'));
      return null;
    } finally {
      setOrderLoading(false);
    }
  };

  const switchPaymentMethod = async (paymentMethod: PaymentMethod, invoiceRequested: boolean) => {
    const checkoutId = ordinaryOrder?.checkout_id;
    const sourceOrder = invoiceRequested ? invoiceOrder : ordinaryOrder;
    if (!checkoutId || !sourceOrder || sourceOrder.settled) return null;
    try {
      const response = await orderUserApi.getCheckoutPayment(
        checkoutId,
        paymentMethod,
        invoiceRequested,
        isMobileDevice ? 'mobile' : 'pc',
      );
      if (response.code !== 20000 || !response.data) {
        toast.error(response.msg || t('tab.switchPaymentFailed'));
        return null;
      }
      if (activeCheckoutIdRef.current !== checkoutId) return null;
      const nextOrder = {
        ...sourceOrder,
        ...response.data,
        qr_code: response.data.qr_code || '',
        invoice_snapshot: sourceOrder.invoice_snapshot || null,
      };
      if (invoiceRequested) {
        setInvoiceOrder((current) => current?.checkout_id === checkoutId ? nextOrder : current);
      } else {
        setOrdinaryOrder((current) => current?.checkout_id === checkoutId ? nextOrder : current);
      }
      setSelectedPaymentMethod(paymentMethod);
      return nextOrder;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('tab.switchPaymentFailed'));
      return null;
    }
  };

  const applyPromotionCode = async (promotionCode: string) => {
    if (isAgreementRequired && !agreementAccepted) return null;
    if (!selectedPackage) return null;
    const previousCheckoutId = ordinaryOrder?.checkout_id;
    setOrderLoading(true);
    try {
      const response = await orderUserApi.createOrder(selectedPackage.id, {
        ...(isMobileDevice ? { device: 'mobile' as const } : {}),
        payment_method: selectedPaymentMethod,
        promotion_code: promotionCode,
        replace_checkout_id: previousCheckoutId,
      });
      if (response.code !== 20000) {
        toast.error(response.msg || t('tab.promotionFailed'));
        return null;
      }
      if (activeCheckoutIdRef.current !== previousCheckoutId) return null;
      const nextOrder = { ...response.data, qr_code: response.data.qr_code || '', pay_type: response.data.pay_type as PaymentMethod, invoice_snapshot: response.data.invoice_snapshot || null };
      activeCheckoutIdRef.current = nextOrder.checkout_id;
      setOrdinaryOrder((current) => current?.checkout_id === previousCheckoutId ? nextOrder : current);
      setInvoiceOrder((current) => current?.checkout_id === previousCheckoutId ? null : current);
      toast.success(nextOrder.settled ? t('tab.originalOrderPaid') : nextOrder.promotion_code
        ? t('tab.promotionApplied', { code: nextOrder.promotion_code })
        : t('tab.priceRestored'));
      return nextOrder;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('tab.promotionFailed'));
      return null;
    } finally {
      setOrderLoading(false);
    }
  };

  const applyCashbackCredit = async (useCashback: boolean) => {
    if (isAgreementRequired && !agreementAccepted) return null;
    if (!selectedPackage || !ordinaryOrder?.checkout_id) return null;
    const previousCheckoutId = ordinaryOrder.checkout_id;
    setOrderLoading(true);
    try {
      const response = await orderUserApi.createOrder(selectedPackage.id, {
        ...(isMobileDevice ? { device: 'mobile' as const } : {}),
        payment_method: selectedPaymentMethod,
        promotion_code: ordinaryOrder.promotion_code || undefined,
        use_cashback_credit: useCashback,
        replace_checkout_id: previousCheckoutId,
      });
      if (response.code !== 20000) {
        toast.error(response.msg || t('tab.cashbackFailed'));
        return null;
      }
      if (activeCheckoutIdRef.current !== previousCheckoutId) return null;
      const nextOrder = { ...response.data, qr_code: response.data.qr_code || '', pay_type: response.data.pay_type as PaymentMethod, invoice_snapshot: response.data.invoice_snapshot || null };
      activeCheckoutIdRef.current = nextOrder.checkout_id;
      setOrdinaryOrder((current) => current?.checkout_id === previousCheckoutId ? nextOrder : current);
      setInvoiceOrder((current) => current?.checkout_id === previousCheckoutId ? null : current);
      if (nextOrder.settled) toast.success(t('tab.orderPaid'));
      else toast.success(useCashback ? t('tab.cashbackApplied', { amount: formatMoney(nextOrder.cashback_credit_amount ?? 0) }) : t('tab.cashbackCancelled'));
      return nextOrder;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('tab.cashbackFailed'));
      return null;
    } finally {
      setOrderLoading(false);
    }
  };

  const getMostPopularPackage = (categoryPackages: PackageInfo[]) => {
    const regularPackages = categoryPackages.filter((pkg) => !isSupremePackage(pkg));
    if (regularPackages.length <= 1) return null;
    const sortedByPrice = [...regularPackages].sort((a, b) => (a.price ?? Infinity) - (b.price ?? Infinity));
    return sortedByPrice[Math.floor(sortedByPrice.length / 2)] ?? null;
  };
  const mostPopular = useMemo(() => getMostPopularPackage(groupedPackages[selectedCategory]), [groupedPackages, selectedCategory]);

  const purchaseAction = (pkg: PackageInfo) => {
    if (!activeSubscription || pkg.category !== 'GPT') return { label: t('purchase.subscribeNow'), hint: '' };
    if (pkg.priority < activeSubscription.priority) return {
      label: t('purchase.cannotSubscribe'),
      hint: t('purchase.lowerLevelHint', { level: activeSubscription.level }),
    };
    if (pkg.priority === activeSubscription.priority) return {
      label: t('purchase.renew'),
      hint: t('purchase.renewHint'),
    };
    return {
      label: t('purchase.upgrade'),
      hint: t('purchase.upgradeHint'),
    };
  };

  const subscriptionButton = (pkg: PackageInfoResponse, className: string, style?: React.CSSProperties) => {
    const action = purchaseAction(pkg);
    const processing = firstOrderPackageId === pkg.id;
    const purchasable = isPurchasablePackage(pkg);
    const disabled = !purchasable || teamMembershipLoading || teamMembershipBlocked || subscriptionLoading || Boolean(subscriptionError)
      || (activeSubscription !== null && pkg.category === 'GPT' && pkg.priority < activeSubscription.priority)
      || firstOrderPackageId !== null || orderLoading || paymentModalOpen;
    const label = !purchasable ? t('purchase.unavailable')
      : teamMembershipLoading ? t('purchase.checkingTeam')
      : teamMembershipBlocked ? t('purchase.leaveTeamFirst')
      : subscriptionLoading ? t('purchase.checkingLevel')
      : subscriptionError ? t('purchase.levelLoadFailed')
      : action.label;
    const button = <button
      className={`hero-button ${className}`}
      disabled={disabled}
      onClick={() => void createOrder(pkg)}
      style={style}
    >
      {processing ? <><div className="loading-spinner" />{t('purchase.processing')}</> : label}
    </button>;
    return action.hint && !teamMembershipLoading && !teamMembershipBlocked && !subscriptionLoading && !subscriptionError && purchasable ? (
      <Tooltip content={action.hint} placement="top" className="max-w-xs">
        <span className="block w-full" tabIndex={0}>{button}</span>
      </Tooltip>
    ) : button;
  };

  const mobilePlan = isMobileDevice ? groupedPackages[selectedCategory].find(pkg => pkg.id === mobileSelectedPackageId) : undefined;
  const renderMobilePlan = (pkg: PackageInfoResponse) => {
    const selected = mobilePlan === pkg;
    const action = purchaseAction(pkg);
    return (
      <article key={pkg.id} className={`rounded-2xl border bg-content1 p-4 ${selected ? 'border-primary ring-1 ring-primary' : 'border-default-200'}`}>
        <button type="button" className="flex w-full items-start justify-between gap-3 text-left" disabled={firstOrderPackageId !== null || !isPurchasablePackage(pkg)} onClick={() => setMobileSelectedPackageId(pkg.id)} aria-pressed={selected}>
          <span className="min-w-0"><strong className="block">{pkg.package_name}</strong><span className="text-sm text-default-500">{pkg.level} · {getDurationText(pkg.duration)}</span></span>
          <span className="shrink-0 text-right"><strong className="block text-xl text-primary">{pkg.price === null ? t('pricing.unavailable') : `¥${pkg.price}`}</strong>
            {pkg.price !== null && !isSupremePackage(pkg) && shouldShowMonthlyPrice(pkg.duration) && <span className="text-xs text-default-500">{t('pricing.monthlyApprox', { price: calculateMonthlyPrice(pkg.price, pkg.duration), duration: formatDuration('days', 30) })}</span>}
          </span>
        </button>
        {selected && action.hint && <p className="mt-2 text-sm text-primary-700">{action.hint}</p>}
        {pkg.introduce && <details className="mt-2 text-sm text-default-600"><summary className="cursor-pointer py-2">{t('purchase.viewDescription')}</summary><p className="whitespace-pre-line">{pkg.introduce}</p></details>}
      </article>
    );
  };


  return (
    <div
      className="subscription-tab-wrapper"
      style={{
        width: '100%',
        fontFamily: 'inherit',
        lineHeight: 'inherit',
        fontSize: 'inherit',
        color: 'inherit',
      }}
    >
      {/* 内部样式重置和隔离 */}
      <style>{`
        .subscription-tab-wrapper * { box-sizing: border-box; }
        .subscription-tab-wrapper .subscription-card {
          all: unset;
          display: flex;
          flex-direction: column;
          position: relative;
          background: white;
          border-radius: 12px;
          border: 1px solid #e5e7eb;
          transition: all 0.3s ease;
          overflow: hidden;
          height: 100%;
        }
        .subscription-tab-wrapper .subscription-card:hover {
          transform: translateY(-2px);
          box-shadow: 0 10px 25px rgba(0, 0, 0, 0.1);
          border-color: #3b82f6;
        }
        .subscription-tab-wrapper .subscription-card.supreme {
          background: #fff;
          border-color: #e7def4;
          box-shadow: 0 8px 24px rgba(91, 57, 142, 0.08);
        }
        .subscription-tab-wrapper .subscription-card.supreme:hover {
          border-color: #cbb9e4;
          box-shadow: 0 12px 28px rgba(91, 57, 142, 0.12);
        }
        .subscription-tab-wrapper .supreme-level {
          display: inline-flex;
          align-items: center;
          border-radius: 9999px;
          padding: 4px 10px;
          background: #f2ecfa;
          color: #6f5297;
          font-size: 12px;
          font-weight: 600;
          line-height: 1.25;
        }
        .subscription-tab-wrapper .subscription-card.supreme .package-price {
          background: #faf8fd;
        }
        .subscription-tab-wrapper .subscription-card.supreme .price-amount {
          color: #7655a5;
        }
        .subscription-tab-wrapper .subscription-card.popular {
          border: 1px solid #3b82f6;
          position: relative;
        }
        .subscription-tab-wrapper .subscription-card.popular::before {
          content: '';
          position: absolute;
          top: 0; left: 0; right: 0;
          height: 4px;
          background: #3b82f6;
        }
        .subscription-tab-wrapper .popular-badge {
          position: absolute;
          top: 0;
          left: 50%;
          transform: translateX(-50%);
          background: #3b82f6;
          color: white;
          padding: 4px 12px;
          border-radius: 0 0 8px 8px;
          font-size: 11px;
          font-weight: 600;
          white-space: nowrap;
          z-index: 10;
          box-shadow: 0 2px 8px rgba(59, 130, 246, 0.3);
        }
        .subscription-tab-wrapper .card-body {
          padding: 24px;
          display: flex;
          flex-direction: column;
          height: 100%;
          min-height: 420px;
        }
        .subscription-tab-wrapper .package-header { text-align: center; margin-bottom: 20px; }
        .subscription-tab-wrapper .package-title {
          font-size: 20px;
          font-weight: 700;
          margin: 0 0 12px 0;
          color: #1f2937;
          line-height: 1.2;
        }
        .subscription-tab-wrapper .package-badges {
          display: flex; justify-content: center; gap: 8px; flex-wrap: wrap;
        }
        .subscription-tab-wrapper .package-price {
          text-align: center; margin: 20px 0; padding: 16px;
          background: #f8fafc; border-radius: 8px;
        }
        .subscription-tab-wrapper .price-main {
          display: flex; align-items: baseline; justify-content: center; gap: 4px; margin-bottom: 8px;
        }
        .subscription-tab-wrapper .price-amount {
          font-size: 32px; font-weight: 800; color: #3b82f6; line-height: 1;
        }
        .subscription-tab-wrapper .price-unit { font-size: 14px; color: #6b7280; font-weight: 500; }
        .subscription-tab-wrapper .price-daily { font-size: 13px; color: #9ca3af; margin: 0; font-weight: 400; }
        .subscription-tab-wrapper .package-description { flex: 1; margin: 16px 0 24px 0; }
        .subscription-tab-wrapper .description-box {
          background: #f9fafb; border: 1px solid #e5e7eb; border-radius: 8px;
          padding: 16px; min-height: 80px;
          display: flex; align-items: center; justify-content: center;
        }
        .subscription-tab-wrapper .description-text {
          font-size: 14px; color: #4b5563; line-height: 1.5; text-align: center; margin: 0;
        }
        .subscription-tab-wrapper .subscribe-button { margin-top: auto; }
        .subscription-tab-wrapper .hero-button {
          width: 100%; height: 44px; border-radius: 8px;
          font-weight: 600; font-size: 14px;
          transition: all 0.2s ease;
          border: none; cursor: pointer;
          display: flex; align-items: center; justify-content: center; gap: 8px;
        }
        .subscription-tab-wrapper .hero-button.primary { background: #3b82f6; color: white; }
        .subscription-tab-wrapper .hero-button.primary:hover {
          background: #2563eb; transform: translateY(-1px);
          box-shadow: 0 4px 12px rgba(59, 130, 246, 0.3);
        }
        .subscription-tab-wrapper .hero-button.secondary {
          background: white; color: #374151; border: 1px solid #d1d5db;
        }
        .subscription-tab-wrapper .hero-button.secondary:hover {
          background: #f9fafb; border-color: #9ca3af;
        }
        .subscription-tab-wrapper .hero-button:disabled,
        .subscription-tab-wrapper .hero-button:disabled:hover {
          opacity: 0.7; cursor: not-allowed; transform: none !important;
          box-shadow: none; background: #e5e7eb; color: #6b7280; border-color: #e5e7eb;
        }
        .subscription-tab-wrapper .loading-spinner {
          width: 16px; height: 16px;
          border: 2px solid transparent;
          border-top: 2px solid currentColor;
          border-radius: 50%;
          animation: spin 1s linear infinite;
        }
        @keyframes spin { to { transform: rotate(360deg); } }
        .subscription-tab-wrapper .divider {
          height: 1px; background: #e5e7eb; margin: 16px 0; border: none;
        }
        .subscription-tab-wrapper [data-slot="tabList"] {
          backdrop-filter: blur(8px);
          background: rgba(255, 255, 255, 0.95);
        }
        .subscription-tab-wrapper [data-slot="tab"]:not([data-selected="true"]):hover {
          background: rgba(59, 130, 246, 0.08);
          transform: translateY(-1px);
          box-shadow: 0 2px 8px rgba(30, 104, 224, 0.15);
        }
        .subscription-tab-wrapper [data-slot="cursor"] {
          background: linear-gradient(135deg, rgba(59, 130, 246, 0.08) 0%, rgba(59, 130, 246, 0.12) 100%);
          border: 1px solid rgba(29, 89, 185, 0.15);
          backdrop-filter: blur(4px);
        }
      `}</style>

      <ExpiredPackageNotice expired={limitUsage?.expired_package} />

      {/* 页面标题 + 操作入口 */}
      <div className={`flex items-center justify-between gap-2 flex-wrap ${isMobileDevice ? 'mb-4' : 'mb-8'}`}>
        <div className="text-left">
          <h1 className={isMobileDevice ? 'text-xl font-bold' : 'text-3xl font-bold text-foreground mb-2'}>{t('tab.title')}</h1>
          {!isMobileDevice && <p className="text-default-500 max-w-md">{t('tab.subtitle')}</p>}
        </div>
        {canExchangeCdk && (
          <div className="flex items-center gap-3">
            <Button color="primary" variant="flat" onPress={() => openCdkRedeem()}>
              {t('tab.redeemButton')}
            </Button>
          </div>
        )}
      </div>

      {canExchangeCdk && !canPurchaseOnline && (
        <Card className="mb-6">
          <CardBody className="p-5 sm:p-6">
            <div className="flex items-start gap-4 mb-4">
              <div className="w-10 h-10 rounded-xl bg-warning/10 flex items-center justify-center flex-shrink-0">
                <Package className="w-5 h-5 text-warning" />
              </div>
              <div className="flex-1">
                <h3 className="font-semibold text-lg text-default-900 mb-1">{t('tab.redeemButton')}</h3>
                <p className="text-sm text-default-500">{t('cdk.cardDescription')}</p>
              </div>
            </div>
            <div className="flex gap-3 items-start">
              <Input value={cdkCode} onChange={(e) => setCdkCode(e.target.value.toUpperCase())} placeholder={t('cdk.inputPlaceholder')} className="flex-1" />
              <Button color="primary" isDisabled={!cdkCode.trim()} onPress={() => openCdkRedeem(cdkCode)} className="px-6">{t('cdk.redeem')}</Button>
            </div>
          </CardBody>
        </Card>
      )}

      {canPurchaseOnline && (
      <Card className="mb-6 border border-primary/10 bg-primary/5 shadow-sm">
        <CardBody className="p-4 sm:p-5">
          <button type="button" onClick={() => setShowSubscriptionGuide((p) => !p)} className="w-full flex items-center justify-between gap-4 text-left">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-primary/10 flex items-center justify-center"><Info className="w-4 h-4 text-primary" /></div>
              <div><div className="font-semibold text-default-900">{t('guide.title')}</div><div className="text-sm text-default-500"><Trans i18nKey="guide.summary" ns="user-sub" components={{ b: <span className="font-bold text-default-700" /> }} /></div></div>
            </div>
            <ChevronDown className={`w-4 h-4 text-default-500 transition-transform ${showSubscriptionGuide ? 'rotate-180' : ''}`} />
          </button>
          {showSubscriptionGuide && <div className="mt-4 rounded-xl bg-white/80 border border-default-100 px-4 py-3 text-sm leading-7">
            {subscriptionNotice ? <div className="prose prose-sm max-w-none [&>*:first-child]:mt-0 [&>*:last-child]:mb-0 [&_strong]:text-default-900 [&_strong]:font-semibold"><ReactMarkdown remarkPlugins={[remarkGfm]}>{subscriptionNotice}</ReactMarkdown></div> : <div className="text-default-700">{t('guide.fallback')}</div>}
          </div>}
        </CardBody>
      </Card>
      )}
      {teamMembershipBlocked && canPurchaseOnline && (
        <Alert
          className="mb-6"
          color="warning"
          variant="flat"
          title={t('tab.teamAlertTitle')}
          description={t('tab.teamAlertDescription', { name: teamMembershipName })}
          endContent={canUseTeam ? <Button size="sm" color="warning" variant="flat" onPress={() => navigate('/user-center?tab=team')}>{t('tab.goToTeam')}</Button> : undefined}
        />
      )}
      {subscriptionError && canPurchaseOnline && !teamMembershipBlocked && (
        <Alert
          className="mb-6"
          color="warning"
          title={t('tab.levelUnknownTitle')}
          description={subscriptionError}
          endContent={<Button size="sm" color="warning" variant="flat" onPress={() => void fetchActiveSubscription()}>{t('tab.retry')}</Button>}
        />
      )}

      {loading && (
        <div className="flex flex-col items-center justify-center py-16">
          <Spinner size="lg" color="primary" />
          <p className="text-default-500 mt-4">{t('tab.loadingPackages')}</p>
        </div>
      )}

      {error && (
        <div className="max-w-md mx-auto">
          <Card>
            <CardBody className="text-center p-8">
              <AlertCircle className="w-12 h-12 text-danger mx-auto mb-4" />
              <h3 className="text-lg font-semibold text-danger mb-2">{t('tab.loadFailed')}</h3>
              <p className="text-default-600 text-sm mb-4">{error}</p>
              <Button color="danger" variant="light" onPress={() => { setError(''); setLoading(true); setCatalogAttempt((attempt) => attempt + 1); }}>
                {t('tab.reload')}
              </Button>
            </CardBody>
          </Card>
        </div>
      )}

      {/* 桌面端 Tabs */}
      {!loading && !error && availableCategories.length > 0 && !isMobileDevice && (
        <div className="mb-8">
          <Tabs
            selectedKey={selectedCategory}
            onSelectionChange={(key) => { if (!firstOrderAttempt.current) setSelectedCategory(key as SubscriptionType); }}
            variant="light"
            color="primary"
            size="lg"
            classNames={{
              base: 'w-full',
              tabList: 'gap-4 w-full justify-center bg-content1 rounded-xl p-2 shadow-sm border border-divider/20',
              cursor: 'w-full bg-primary/10 rounded-lg border border-primary/20 shadow-sm',
              tab: 'px-4 py-3 h-auto min-h-0 data-[selected=true]:bg-transparent data-[hover-unselected=true]:bg-primary/5 rounded-lg transition-all duration-200',
              tabContent: 'group-data-[selected=true]:text-primary font-medium',
            }}
          >
            {availableCategories.map((category) => (
              <Tab
                key={category.key}
                title={
                  <div className="flex items-center gap-2.5">
                    <div className="flex-shrink-0 w-5 h-5 transition-colors duration-200 group-data-[selected=true]:text-primary text-default-500">
                      {category.icon}
                    </div>
                    <div className="flex flex-col items-start gap-0.5">
                      <span className="text-lg font-extrabold leading-none">{category.label}</span>
                      <div className="flex items-center gap-1.5 opacity-80">
                        <span className="text-xs text-default-400 leading-none">{category.description}</span>
                      </div>
                    </div>
                  </div>
                }
              />
            ))}
          </Tabs>
        </div>
      )}

      {/* 桌面端套餐列表 */}
      {!loading && !error && availableCategories.length > 0 && !isMobileDevice && (
        <AnimatePresence mode="wait">
          <motion.div
            key={selectedCategory}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            transition={{ duration: 0.3 }}
            className="grid gap-6 md:grid-cols-2 lg:grid-cols-3 max-w-6xl mx-auto"
          >
            {groupedPackages[selectedCategory].map((pkg, index) => {
              const isPopular = mostPopular?.id === pkg.id;
              const monthlyPrice = calculateMonthlyPrice(Number(pkg.price), pkg.duration);
              const showMonthlyPrice = !isSupremePackage(pkg) && shouldShowMonthlyPrice(pkg.duration);

              return (
                <motion.div
                  key={pkg.id}
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: index * 0.1, duration: 0.4 }}
                  className="relative h-full"
                >
                  <div className={`subscription-card ${isSupremePackage(pkg) ? 'supreme' : isPopular ? 'popular' : ''} ${String(pkg.id) === targetId ? 'ring-2 ring-primary' : ''}`}>
                    {isPopular && <div className="popular-badge">{t('pricing.popular')}</div>}
                    <div className="card-body">
                      <div className="package-header">
                        <h3 className="package-title">{pkg.package_name}</h3>
                        <div className="package-badges">
                          {isSupremePackage(pkg) ? <span className="supreme-level">{pkg.level}</span> : <Chip size="sm" color="default" variant="flat">{pkg.level}</Chip>}
                          <Chip size="sm" variant="bordered" startContent={<Timer className="w-3 h-3" />}>
                            {getDurationText(pkg.duration)}
                          </Chip>
                        </div>
                      </div>
                      <div className="divider" />
                      {canPurchaseOnline && (
                      <div className="package-price">
                        {pkg.price === null ? <p className="price-daily">{t('pricing.unavailable')}</p> : showMonthlyPrice ? (
                          <>
                            <div className="price-main"><span className="price-amount">{t('pricing.approxPrice', { price: monthlyPrice })}</span><span className="price-unit">{t('pricing.perDuration', { duration: formatDuration('days', 30) })}</span></div>
                            <p className="price-daily">{t('pricing.totalForDuration', { price: pkg.price, duration: getDurationText(pkg.duration) })}</p>
                          </>
                        ) : <div className="price-main"><span className="price-amount">¥{pkg.price}</span><span className="price-unit">{t('pricing.perDuration', { duration: getDurationText(pkg.duration) })}</span></div>}
                      </div>
                      )}
                      <div className="package-description"><div className="description-box"><p className="description-text">{pkg.introduce || t('pricing.noDescription')}</p></div></div>
                      <div className="subscribe-button">
                        {canPurchaseOnline ? subscriptionButton(pkg, isPopular ? 'primary' : 'secondary') : canExchangeCdk ? <button className={`hero-button ${isPopular ? 'primary' : 'secondary'}`} disabled={pkg.status !== 1} onClick={() => openCdkRedeem()}>{pkg.status === 1 ? t('pricing.activateWithCdk') : t('pricing.unavailableShort')}</button> : null}
                      </div>
                    </div>
                  </div>
                </motion.div>
              );
            })}
          </motion.div>
        </AnimatePresence>
      )}

      {/* 移动端套餐列表 */}
      {!loading && !error && packages.length > 0 && isMobileDevice && canPurchaseOnline && (
        <>
          <div className="mb-4 flex flex-wrap gap-2" aria-label={t('pricing.categoryAria')}>
            {availableCategories.map(category => <button type="button" key={category.key} disabled={firstOrderPackageId !== null} aria-pressed={selectedCategory === category.key} onClick={() => { setSelectedCategory(category.key); setMobileSelectedPackageId(null); }} className={`min-h-11 rounded-xl border px-3 text-sm font-medium ${selectedCategory === category.key ? 'border-primary bg-primary text-white' : 'border-default-200 bg-white text-default-600'}`}>{category.label}</button>)}
          </div>
          <div className="grid grid-cols-1 gap-3 pb-24">{groupedPackages[selectedCategory].map(renderMobilePlan)}</div>
          <div className="fixed inset-x-0 z-20 border-t border-default-200 bg-content1 px-4 py-3" style={{ bottom: 'var(--center-nav-height, 0px)' }}>
            <div className="mx-auto flex max-w-2xl items-center justify-between gap-3">
              <div className="min-w-0"><p className="truncate text-sm text-default-500">{mobilePlan?.package_name || t('pricing.selectPackage')}</p>{mobilePlan?.price != null && <strong className="text-xl">¥{mobilePlan.price}</strong>}</div>
              <div className="w-32 shrink-0">{mobilePlan ? subscriptionButton(mobilePlan, 'primary') : <Button fullWidth isDisabled>{t('pricing.confirmPackage')}</Button>}</div>
            </div>
          </div>
        </>
      )}

      {/* 空状态 */}
      {!loading && !error && packages.length === 0 && (
        <div className="text-center py-16">
          <Package className="w-16 h-16 mx-auto mb-4 text-default-300" />
          <h3 className="text-xl font-semibold text-default-600 mb-2">{t('tab.emptyTitle')}</h3>
          <p className="text-default-400">{t('tab.emptyDescription')}</p>
        </div>
      )}

      {priceChange && canPurchaseOnline && (
        <Modal isOpen onClose={() => setPriceChange(null)}>
          <ModalContent>
            <ModalHeader>{t('priceChange.title')}</ModalHeader>
            <ModalBody>
              <p>{t('priceChange.description', { name: priceChange.package.package_name })}</p>
              <dl className="grid grid-cols-2 gap-2">
                <dt>{t('priceChange.originalPrice')}</dt><dd>{formatMoney(priceChange.previousPrice)}</dd>
                <dt>{t('priceChange.currentPrice')}</dt><dd className="font-semibold">{formatMoney(priceChange.package.price)}</dd>
              </dl>
            </ModalBody>
            <ModalFooter>
              <Button variant="light" onPress={() => setPriceChange(null)}>{t('priceChange.cancel')}</Button>
              <Button color="primary" onPress={() => void createOrder(priceChange.package)}>{t('priceChange.orderAtNewPrice')}</Button>
            </ModalFooter>
          </ModalContent>
        </Modal>
      )}

      <PaymentModal
        isOpen={paymentModalOpen}
        methods={paymentMethods}
        selectedPackage={selectedPackage}
        ordinaryOrder={ordinaryOrder}
        invoiceOrder={invoiceOrder}
        creatingInvoiceOrder={orderLoading}
        onCreateInvoiceOrder={createInvoiceOrder}
        onRefreshCheckout={refreshCheckout}
        promotionActionLoading={orderLoading}
        onApplyPromotionCode={applyPromotionCode}
        cashbackActionLoading={orderLoading}
        onApplyCashbackCredit={applyCashbackCredit}
        onPaymentMethodChange={switchPaymentMethod}
        paymentMethod={selectedPaymentMethod}
        agreementAccepted={agreementAccepted}
        onAgreementValueChange={setAgreementAccepted}
        onClose={() => {
          firstOrderAttempt.current = null;
          setFirstOrderPackageId(null);
          activeCheckoutIdRef.current = undefined;
          setPaymentModalOpen(false);
          setOrdinaryOrder(null);
          setInvoiceOrder(null);
          setSelectedPackage(null);
        }}
      />

      <CdkRedeemModal
        isOpen={redeemModalOpen}
        onClose={() => {
          setRedeemModalOpen(false);
          setCdkCode('');
        }}
        initialCdk={cdkCode}
      />
    </div>
  );
};
