/**
 * 订阅套餐Tab页面
 * 显示用户当前订阅和可用套餐
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation, Trans } from 'react-i18next';
import { Package, Star, Crown, AlertCircle, Calendar, Timer, ChevronDown, ChevronRight, Info } from 'lucide-react';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  RollingNumber,
  Separator,
  SimpleTooltip,
  Tabs,
  TabsList,
  TabsTrigger,
  getPackageTierTone,
} from '../../../admin/ui';
import { PricingSkeleton } from '../components/UserLoadingSkeleton';
import { UserTabShell } from '../components/UserTabHeader';
import { readUserCache, writeUserCache } from '../stores/useUserCenterCache';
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
  const isMobileDevice = useIsMobile();
  if (loading) {
    return (
      <UserTabShell icon={<Package />} title={t('tab.title')} subtitle={t('tab.subtitle')}>
        <PricingSkeleton mobile={isMobileDevice} label={t('tab.confirmingSite')} />
      </UserTabShell>
    );
  }
  return <SubscriptionCheckout key={siteId ?? 'self'} {...props} />;
};

const SubscriptionCheckout: React.FC<SubscriptionTabProps> = ({ onPaymentOpenChange }) => {
  const { t } = useTranslation('user-sub');
  const cachedPackages = readUserCache('packages');
  const [packages, setPackages] = useState<PackageInfoResponse[]>(() => cachedPackages ?? []);
  const [loading, setLoading] = useState(() => !cachedPackages);
  const hasPackagesRef = React.useRef(Boolean(cachedPackages));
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
  const cachedTeam = readUserCache('team');
  const cachedUserInfo = readUserCache('userInfo');
  const initialActiveSub = (() => {
    const active = cachedUserInfo?.user_active_packages;
    if (active?.package_id && active.status !== 'frozen') {
      const priority = Number(active.priority);
      if (Number.isFinite(priority) && active.level) {
        return { level: active.level, priority };
      }
    }
    return null;
  })();
  const [teamMembershipBlocked, setTeamMembershipBlocked] = useState(() => Boolean(cachedTeam?.team));
  const [teamMembershipLoading, setTeamMembershipLoading] = useState(() => !cachedTeam);
  const hasTeamCacheRef = React.useRef(Boolean(cachedTeam));
  const [teamMembershipName, setTeamMembershipName] = useState(() => cachedTeam?.team?.team_name || '');
  const [activeSubscription, setActiveSubscription] = useState<{ level: string; priority: number } | null>(() => initialActiveSub);
  const [subscriptionLoading, setSubscriptionLoading] = useState(() => !cachedUserInfo);
  const hasUserInfoCacheRef = React.useRef(Boolean(cachedUserInfo));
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
      { key: 'yearly', label: t('categories.yearly.label'), icon: <Crown className="h-5 w-5" />, description: t('categories.yearly.description') },
      { key: 'quarterly', label: t('categories.quarterly.label'), icon: <Star className="h-5 w-5" />, description: t('categories.quarterly.description') },
      { key: 'monthly', label: t('categories.monthly.label'), icon: <Package className="h-5 w-5" />, description: t('categories.monthly.description') },
      { key: 'weekly', label: t('categories.weekly.label'), icon: <Calendar className="h-5 w-5" />, description: t('categories.weekly.description') },
      { key: 'more', label: t('categories.more.label'), icon: <Timer className="h-5 w-5" />, description: t('categories.more.description') },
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
      if (response.code === 20000) {
        const list = response.data || [];
        hasPackagesRef.current = true;
        setPackages(list);
        writeUserCache('packages', list);
      } else if (!hasPackagesRef.current) {
        setError(response.msg || t('tab.catalogError'));
      }
    }).catch((err: unknown) => {
      if (!cancelled && !hasPackagesRef.current) setError(err instanceof Error ? err.message : t('tab.networkError'));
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
    if (!hasTeamCacheRef.current) setTeamMembershipLoading(true);
    void teamUserApi.getTeam()
      .then((response) => {
        if (cancelled) return;
        if (response.code === 20000 && response.data) {
          hasTeamCacheRef.current = true;
          writeUserCache('team', response.data);
        }
        const currentTeam = response.code === 20000 ? response.data?.team : null;
        setTeamMembershipBlocked(Boolean(currentTeam));
        setTeamMembershipName(currentTeam?.team_name || t('tab.defaultTeamName'));
      })
      .catch(() => {
        if (!cancelled && !hasTeamCacheRef.current) {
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
    if (!hasUserInfoCacheRef.current) setSubscriptionLoading(true);
    try {
      const response = await userInfoApi.getUserInfo();
      if (response.code !== 20000) throw new Error(response.msg || t('tab.currentPackageError'));
      if (response.data) {
        hasUserInfoCacheRef.current = true;
        writeUserCache('userInfo', response.data);
      }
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
      if (!hasUserInfoCacheRef.current) {
        setActiveSubscription(null);
        setSubscriptionError(err instanceof Error ? err.message : t('tab.currentPackageError'));
      }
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
      } else {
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

  const subscriptionButton = (pkg: PackageInfoResponse, emphasis: 'primary' | 'secondary') => {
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
    const button = (
      <Button
        variant={emphasis === 'primary' ? 'primary' : 'outline'}
        size="md"
        className="h-11 w-full"
        disabled={disabled}
        loading={processing}
        onClick={() => void createOrder(pkg)}
      >
        {processing ? t('purchase.processing') : label}
      </Button>
    );
    return action.hint && !teamMembershipLoading && !teamMembershipBlocked && !subscriptionLoading && !subscriptionError && purchasable ? (
      <SimpleTooltip content={<span className="block max-w-xs whitespace-normal leading-snug">{action.hint}</span>} side="top">
        <span className="block w-full" tabIndex={0}>{button}</span>
      </SimpleTooltip>
    ) : button;
  };

  const buildTierSlotKeys = (items: PackageInfoResponse[]): string[] => {
    const seen = new Map<string, number>();
    return items.map((item) => {
      const level = (item.level || 'pkg').trim().toLowerCase();
      const idx = seen.get(level) ?? 0;
      seen.set(level, idx + 1);
      return `tier-${level}-${idx}`;
    });
  };

  const currentPackages = groupedPackages[selectedCategory];
  const currentSlotKeys = buildTierSlotKeys(currentPackages);

  const mobilePlan = isMobileDevice ? currentPackages.find(pkg => pkg.id === mobileSelectedPackageId) : undefined;
  const renderMobilePlan = (pkg: PackageInfoResponse, slotKey: string) => {
    const selected = mobilePlan === pkg;
    const action = purchaseAction(pkg);
    return (
      <article
        key={slotKey}
        className={`rounded-2xl border bg-[var(--a-surface)] p-4 transition-colors ${
          selected ? 'border-[var(--a-primary)] ring-1 ring-[var(--a-primary)]' : 'border-[var(--a-border)]'
        }`}
      >
        <button
          type="button"
          className="flex w-full items-start justify-between gap-3 text-left"
          disabled={firstOrderPackageId !== null || !isPurchasablePackage(pkg)}
          onClick={() => setMobileSelectedPackageId(pkg.id)}
          aria-pressed={selected}
        >
          <span className="min-w-0">
            <strong className="block text-[var(--a-fg)]">{pkg.package_name}</strong>
            <span className="mt-1 inline-flex flex-wrap items-center gap-1.5 text-sm text-[var(--a-fg-muted)]">
              <Badge tone={getPackageTierTone(pkg.level)}>{pkg.level}</Badge>
              <span>{getDurationText(pkg.duration)}</span>
            </span>
          </span>
          <span className="shrink-0 text-right">
            <strong className="block text-xl text-[var(--a-primary-text)]">
              {pkg.price === null ? t('pricing.unavailable') : <RollingNumber value={`¥${pkg.price}`} syncKey={`sub:mobile:${slotKey}`} />}
            </strong>
            {pkg.price !== null && !isSupremePackage(pkg) && shouldShowMonthlyPrice(pkg.duration) && (
              <span className="text-xs text-[var(--a-fg-muted)]">
                <RollingNumber
                  value={t('pricing.monthlyApprox', { price: calculateMonthlyPrice(pkg.price, pkg.duration), duration: formatDuration('days', 30) })}
                  styledParts={false}
                  syncKey={`sub:mobile-monthly:${slotKey}`}
                />
              </span>
            )}
          </span>
        </button>
        {selected && action.hint && <p className="mt-2 text-sm text-[var(--a-primary-text)]">{action.hint}</p>}
        {pkg.introduce && (
          <details className="group mt-2 text-sm text-[var(--a-fg-muted)]">
            <summary className="flex cursor-pointer list-none items-center gap-1.5 py-2 font-medium text-[var(--a-fg)] [&::-webkit-details-marker]:hidden">
              <ChevronRight className="h-4 w-4 shrink-0 text-[var(--a-fg-subtle)] transition-transform duration-150 group-open:rotate-90" />
              <span>{t('purchase.viewDescription')}</span>
            </summary>
            <p className="whitespace-pre-line pl-5">{pkg.introduce}</p>
          </details>
        )}
      </article>
    );
  };

  return (
    <UserTabShell
      icon={<Package />}
      title={t('tab.title')}
      subtitle={t('tab.subtitle')}
      actions={
        canExchangeCdk ? (
          <Button
            variant="secondary"
            className="border-[var(--a-primary-soft-border)] bg-[var(--a-primary-soft)] text-[var(--a-primary-text)]"
            onClick={() => openCdkRedeem()}
          >
            {t('tab.redeemButton')}
          </Button>
        ) : undefined
      }
      mobileHeader={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-xl font-bold text-[var(--a-fg)]">{t('tab.title')}</h1>
          {canExchangeCdk && (
            <Button
              variant="secondary"
              className="border-[var(--a-primary-soft-border)] bg-[var(--a-primary-soft)] text-[var(--a-primary-text)]"
              onClick={() => openCdkRedeem()}
            >
              {t('tab.redeemButton')}
            </Button>
          )}
        </div>
      }
    >
      <ExpiredPackageNotice expired={limitUsage?.expired_package} />

      {canExchangeCdk && !canPurchaseOnline && (
        <Card>
          <CardContent className="p-5 sm:p-6">
            <div className="mb-4 flex items-start gap-4">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--a-warning-border)] bg-[var(--a-warning-soft)] text-[var(--a-warning)]">
                <Package className="h-5 w-5" />
              </div>
              <div className="flex-1">
                <h3 className="mb-1 text-lg font-semibold text-[var(--a-fg)]">{t('tab.redeemButton')}</h3>
                <p className="text-sm text-[var(--a-fg-muted)]">{t('cdk.cardDescription')}</p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Input
                value={cdkCode}
                onChange={(e) => setCdkCode(e.target.value.toUpperCase())}
                placeholder={t('cdk.inputPlaceholder')}
                className="flex-1"
              />
              <Button
                variant="primary"
                disabled={!cdkCode.trim()}
                onClick={() => openCdkRedeem(cdkCode)}
                className="px-6"
              >
                {t('cdk.redeem')}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {canPurchaseOnline && (
        <Card className="border-[var(--a-primary-soft-border)] bg-[var(--a-primary-soft)]">
          <CardContent className="p-4 sm:p-5">
            <button
              type="button"
              onClick={() => setShowSubscriptionGuide((p) => !p)}
              className="flex w-full items-center justify-between gap-4 text-left"
            >
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--a-surface)] text-[var(--a-primary-text)] border border-[var(--a-primary-soft-border)]">
                  <Info className="h-4 w-4" />
                </div>
                <div>
                  <div className="font-semibold text-[var(--a-fg)]">{t('guide.title')}</div>
                  <div className="text-sm text-[var(--a-fg-muted)]">
                    <Trans i18nKey="guide.summary" ns="user-sub" components={{ b: <span className="font-bold text-[var(--a-fg)]" /> }} />
                  </div>
                </div>
              </div>
              <ChevronDown
                className={`h-4 w-4 shrink-0 text-[var(--a-fg-muted)] transition-transform ${showSubscriptionGuide ? 'rotate-180' : ''}`}
              />
            </button>
            {showSubscriptionGuide && (
              <div className="mt-4 rounded-xl border border-[var(--a-border)] bg-[var(--a-surface)] px-4 py-3 text-sm leading-7 text-[var(--a-fg)]">
                {subscriptionNotice ? (
                  <div className="prose prose-sm max-w-none text-[var(--a-fg)] [&>*:first-child]:mt-0 [&>*:last-child]:mb-0 [&_strong]:font-semibold [&_strong]:text-[var(--a-fg)]">
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>{subscriptionNotice}</ReactMarkdown>
                  </div>
                ) : (
                  <div className="text-[var(--a-fg-muted)]">{t('guide.fallback')}</div>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {teamMembershipBlocked && canPurchaseOnline && (
        <Alert tone="warning" title={t('tab.teamAlertTitle')}>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <span>{t('tab.teamAlertDescription', { name: teamMembershipName })}</span>
            {canUseTeam && (
              <Button
                size="xs"
                variant="warningSoft"
                className="self-start sm:self-center"
                onClick={() => navigate('/user-center?tab=team')}
              >
                {t('tab.goToTeam')}
              </Button>
            )}
          </div>
        </Alert>
      )}

      {subscriptionError && canPurchaseOnline && !teamMembershipBlocked && (
        <Alert tone="warning" title={t('tab.levelUnknownTitle')}>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <span>{subscriptionError}</span>
            <Button
              size="xs"
              variant="warningSoft"
              className="self-start sm:self-center"
              onClick={() => void fetchActiveSubscription()}
            >
              {t('tab.retry')}
            </Button>
          </div>
        </Alert>
      )}

      {loading && <PricingSkeleton mobile={isMobileDevice} label={t('tab.loadingPackages')} />}

      {error && (
        <div className="mx-auto max-w-md">
          <Card>
            <CardContent className="p-8 text-center">
              <AlertCircle className="mx-auto mb-4 h-12 w-12 text-[var(--a-danger)]" />
              <h3 className="mb-2 text-lg font-semibold text-[var(--a-danger)]">{t('tab.loadFailed')}</h3>
              <p className="mb-4 text-sm text-[var(--a-fg-muted)]">{error}</p>
              <Button
                variant="dangerSoft"
                onClick={() => {
                  setError('');
                  setLoading(true);
                  setCatalogAttempt((attempt) => attempt + 1);
                }}
              >
                {t('tab.reload')}
              </Button>
            </CardContent>
          </Card>
        </div>
      )}

      {/* 桌面端 Tabs */}
      {!loading && !error && availableCategories.length > 0 && !isMobileDevice && (
        <div>
          <Tabs
            value={selectedCategory}
            onValueChange={(key) => {
              if (!firstOrderAttempt.current) setSelectedCategory(key as SubscriptionType);
            }}
            className="w-full"
          >
            <TabsList className="grid w-full auto-cols-fr grid-flow-col gap-2 rounded-xl border border-[var(--a-border)] bg-[var(--a-surface)] p-1.5 shadow-xs">
              {availableCategories.map((category) => (
                <TabsTrigger
                  key={category.key}
                  value={category.key}
                  className="group flex items-center justify-center gap-2.5 rounded-lg border border-transparent px-3.5 py-2.5 text-[var(--a-fg-muted)] transition-colors hover:bg-[var(--a-surface-hover)] hover:text-[var(--a-fg)] data-[state=active]:border-[var(--a-primary-soft-border)] data-[state=active]:bg-[var(--a-primary-soft)] data-[state=active]:text-[var(--a-primary-text)] data-[state=active]:after:hidden"
                >
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center transition-colors">
                    {category.icon}
                  </span>
                  <span className="flex flex-col items-start gap-0.5 text-left">
                    <span className="text-[15px] font-bold leading-none">{category.label}</span>
                    <span className="text-[11.5px] font-normal leading-none text-[var(--a-fg-subtle)] group-data-[state=active]:text-[var(--a-primary-text)]">
                      {category.description}
                    </span>
                  </span>
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
        </div>
      )}

      {/* 桌面端套餐列表 */}
      {!loading && !error && availableCategories.length > 0 && !isMobileDevice && (
        <div
          className="mx-auto grid max-w-6xl gap-6 md:grid-cols-2 lg:grid-cols-3"
        >
          {currentPackages.map((pkg, pkgIndex) => {
            const supreme = isSupremePackage(pkg);
            const isPopular = mostPopular?.id === pkg.id;
            const monthlyPrice = calculateMonthlyPrice(Number(pkg.price), pkg.duration);
            const showMonthlyPrice = !supreme && shouldShowMonthlyPrice(pkg.duration);
            const isTargeted = String(pkg.id) === targetId;

            return (
              <div
                key={currentSlotKeys[pkgIndex]}
                className="relative h-full"
              >
                  <Card
                    className={`relative flex h-full flex-col overflow-hidden transition-all duration-200 hover:-translate-y-0.5 ${
                      supreme
                        ? 'border-[var(--a-gold-border)] shadow-sm'
                        : isPopular
                          ? 'border-[var(--a-primary)] shadow-sm'
                          : 'border-[var(--a-border)] hover:border-[var(--a-border-strong)]'
                    } ${isTargeted ? 'ring-2 ring-[var(--a-primary)]' : ''}`}
                  >
                    {isPopular && (
                      <>
                        <div className="h-1 w-full bg-[var(--a-primary)]" />
                        <div className="absolute left-1/2 top-0 z-10 -translate-x-1/2 whitespace-nowrap rounded-b-lg bg-[var(--a-primary)] px-3 py-1 text-[11px] font-semibold text-[var(--a-primary-fg)] shadow-xs">
                          {t('pricing.popular')}
                        </div>
                      </>
                    )}
                    <CardContent className="flex min-h-[400px] flex-1 flex-col p-6">
                      <div className={`mb-4 text-center ${isPopular ? 'pt-2' : ''}`}>
                        <h3 className="mb-3 text-xl font-bold leading-tight text-[var(--a-fg)]">{pkg.package_name}</h3>
                        <div className="flex flex-wrap justify-center gap-2">
                          <Badge tone={getPackageTierTone(pkg.level)}>{pkg.level}</Badge>
                          <Badge tone="neutral">
                            <Timer className="h-3 w-3" />
                            {getDurationText(pkg.duration)}
                          </Badge>
                        </div>
                      </div>
                      <Separator className="my-3" />
                      {canPurchaseOnline && (
                        <div
                          className={`my-4 rounded-xl border p-4 text-center ${
                            supreme
                              ? 'border-[var(--a-gold-border)] bg-[var(--a-gold-soft)]'
                              : 'border-[var(--a-border)] bg-[var(--a-surface-subtle)]'
                          }`}
                        >
                          {pkg.price === null ? (
                            <p className="text-sm text-[var(--a-fg-muted)]">{t('pricing.unavailable')}</p>
                          ) : (
                            <>
                              <div className={`${showMonthlyPrice ? 'mb-1.5 ' : ''}flex items-baseline justify-center gap-1`}>
                                <span className={`text-3xl font-extrabold leading-none ${supreme ? 'text-[var(--a-gold-fg)]' : 'text-[var(--a-primary-text)]'}`}>
                                  <RollingNumber
                                    value={showMonthlyPrice ? t('pricing.approxPrice', { price: monthlyPrice }) : `¥${pkg.price}`}
                                    syncKey={`sub:price:${currentSlotKeys[pkgIndex]}`}
                                  />
                                </span>
                                <span className="text-sm font-medium text-[var(--a-fg-muted)]">
                                  {t('pricing.perDuration', {
                                    duration: showMonthlyPrice ? formatDuration('days', 30) : getDurationText(pkg.duration),
                                  })}
                                </span>
                              </div>
                              {showMonthlyPrice && (
                                <p className="text-xs text-[var(--a-fg-subtle)]">
                                  <RollingNumber
                                    value={t('pricing.totalForDuration', { price: pkg.price, duration: getDurationText(pkg.duration) })}
                                    styledParts={false}
                                    syncKey={`sub:total:${currentSlotKeys[pkgIndex]}`}
                                  />
                                </p>
                              )}
                            </>
                          )}
                        </div>
                      )}
                      <div className="mb-6 mt-2 flex-1">
                        <div className="flex min-h-[84px] items-center justify-center rounded-xl border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-4">
                          <p className="whitespace-pre-line text-center text-sm leading-relaxed text-[var(--a-fg-muted)]">
                            {pkg.introduce || t('pricing.noDescription')}
                          </p>
                        </div>
                      </div>
                      <div className="mt-auto">
                        {canPurchaseOnline ? (
                          subscriptionButton(pkg, isPopular ? 'primary' : 'secondary')
                        ) : canExchangeCdk ? (
                          <Button
                            variant={isPopular ? 'primary' : 'outline'}
                            size="md"
                            className="h-11 w-full"
                            disabled={pkg.status !== 1}
                            onClick={() => openCdkRedeem()}
                          >
                            {pkg.status === 1 ? t('pricing.activateWithCdk') : t('pricing.unavailableShort')}
                          </Button>
                        ) : null}
                      </div>
                    </CardContent>
                  </Card>
                </div>
              );
            })}
          </div>
      )}

      {/* 移动端套餐列表 */}
      {!loading && !error && packages.length > 0 && isMobileDevice && canPurchaseOnline && (
        <>
          <div className="mb-4 flex flex-wrap gap-2" aria-label={t('pricing.categoryAria')}>
            {availableCategories.map(category => (
              <button
                type="button"
                key={category.key}
                disabled={firstOrderPackageId !== null}
                aria-pressed={selectedCategory === category.key}
                onClick={() => {
                  setSelectedCategory(category.key);
                  setMobileSelectedPackageId(null);
                }}
                className={`min-h-11 rounded-xl border px-3 text-sm font-medium transition-colors ${
                  selectedCategory === category.key
                    ? 'border-[var(--a-primary)] bg-[var(--a-primary)] text-[var(--a-primary-fg)]'
                    : 'border-[var(--a-border)] bg-[var(--a-surface)] text-[var(--a-fg-muted)]'
                }`}
              >
                {category.label}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-1 gap-3 pb-24">
            {currentPackages.map((pkg, idx) => renderMobilePlan(pkg, currentSlotKeys[idx]))}
          </div>
          <div
            className="fixed inset-x-0 z-20 border-t border-[var(--a-border)] bg-[var(--a-surface)] px-4 py-3"
            style={{ bottom: 'var(--center-nav-height, 0px)' }}
          >
            <div className="mx-auto flex max-w-2xl items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate text-sm text-[var(--a-fg-muted)]">{mobilePlan?.package_name || t('pricing.selectPackage')}</p>
                {mobilePlan?.price != null && (
                  <strong className="text-xl text-[var(--a-fg)]">
                    <RollingNumber value={`¥${mobilePlan.price}`} />
                  </strong>
                )}
              </div>
              <div className="w-32 shrink-0">
                {mobilePlan ? (
                  subscriptionButton(mobilePlan, 'primary')
                ) : (
                  <Button variant="primary" size="md" className="h-11 w-full" disabled>
                    {t('pricing.confirmPackage')}
                  </Button>
                )}
              </div>
            </div>
          </div>
        </>
      )}

      {/* 空状态 */}
      {!loading && !error && packages.length === 0 && (
        <div className="py-16 text-center">
          <Package className="mx-auto mb-4 h-16 w-16 text-[var(--a-fg-subtle)]" />
          <h3 className="mb-2 text-xl font-semibold text-[var(--a-fg)]">{t('tab.emptyTitle')}</h3>
          <p className="text-sm text-[var(--a-fg-muted)]">{t('tab.emptyDescription')}</p>
        </div>
      )}

      {priceChange && canPurchaseOnline && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) setPriceChange(null);
          }}
        >
          <DialogContent size="sm">
            <DialogHeader>
              <DialogTitle>{t('priceChange.title')}</DialogTitle>
            </DialogHeader>
            <DialogBody className="space-y-3 text-sm">
              <p className="text-[var(--a-fg-muted)]">
                {t('priceChange.description', { name: priceChange.package.package_name })}
              </p>
              <dl className="grid grid-cols-2 gap-2 rounded-lg border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-3">
                <dt className="text-[var(--a-fg-muted)]">{t('priceChange.originalPrice')}</dt>
                <dd className="text-right text-[var(--a-fg)]">{formatMoney(priceChange.previousPrice)}</dd>
                <dt className="text-[var(--a-fg-muted)]">{t('priceChange.currentPrice')}</dt>
                <dd className="text-right font-semibold text-[var(--a-primary-text)]">{formatMoney(priceChange.package.price)}</dd>
              </dl>
            </DialogBody>
            <DialogFooter>
              <Button variant="ghost" onClick={() => setPriceChange(null)}>{t('priceChange.cancel')}</Button>
              <Button variant="primary" onClick={() => void createOrder(priceChange.package)}>
                {t('priceChange.orderAtNewPrice')}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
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
    </UserTabShell>
  );
};
