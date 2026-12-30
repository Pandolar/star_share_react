import React, { useCallback, useEffect, useState } from 'react';
import {
  User,
  Mail,
  Calendar,
  Shield,
  Package,
  Crown,
  MessageCircle,
  ArrowUpCircle,
  Gauge,
  Snowflake,
  Info,
  Gift,
  Wallet,
  ReceiptText,
  Trash2,
  ChevronDown,
  Settings2,
} from 'lucide-react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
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
  RollingNumber,
  type BadgeProps,
} from '../../../admin/ui';
import { ProfileSkeleton } from '../components/UserLoadingSkeleton';
import { UserTabShell } from '../components/UserTabHeader';
import { readUserCache, writeUserCache } from '../stores/useUserCenterCache';
import { userInfoApi, compensationApi, CompensationItem, type TeamOverview } from '../../../services/userApi';
import { getCookie } from '../../../utils/cookies';
import { IdentityAvatar } from '../../../components/identity/IdentityAvatar';
import { useIsMobile } from '../../../hooks/useIsMobile';
import { toast } from '../../../utils/toast';
import { EditProfileModal } from './profile/EditProfileModal';
import { UsageSection } from './UsageTab';
import { useLimitUsage, summarizeQuotaRule } from '../../../hooks/useLimitUsage';
import { useWhiteLabel } from '../../../contexts/WhiteLabelContext';
import type { UserInfo, EditTabKey } from './profile/types';
import { DeleteAccountModal } from './profile/DeleteAccountModal';
import { WechatBindModal } from './profile/WechatBindModal';
import { Trans, useTranslation } from 'react-i18next';
import i18n from '../../../i18n';
import { formatDuration } from '../../../i18n/format';

const getStatusBadge = (status: number) =>
  status === 1
    ? <Badge tone="success">{i18n.t('user-profile:status.active')}</Badge>
    : <Badge tone="danger">{i18n.t('user-profile:status.inactive')}</Badge>;

const maskPaymentAccount = (account?: string) => {
  const value = (account || '').trim();
  if (/^1\d{10}$/.test(value)) return `${value.slice(0, 3)}****${value.slice(-4)}`;
  const at = value.indexOf('@');
  if (at > 0) return `${value.slice(0, 1)}***${value.slice(at)}`;
  return value.length > 6 ? `${value.slice(0, 3)}***${value.slice(-2)}` : value;
};
const maskRealName = (name?: string) => (name || '').trim() ? `${(name || '').trim().slice(0, 1)}*` : '';
const maskTaxNumber = (tax?: string) => {
  const value = (tax || '').trim();
  return value.length > 10 ? `${value.slice(0, 4)}****${value.slice(-4)}` : value;
};

// 账号管理列表行：名称 + 当前状态摘要 + 箭头；点击行为由各行按内容密度决定。
const ManageRow: React.FC<{
  icon: React.ReactNode;
  label: string;
  status?: React.ReactNode;
  open?: boolean;
  danger?: boolean;
  onClick: () => void;
}> = ({ icon, label, status, open, danger, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    className="flex w-full items-center gap-2 px-3 py-3 text-left transition-colors hover:bg-[var(--a-surface-hover)]"
  >
    <span className={danger ? 'text-[var(--a-danger)]' : 'text-[var(--a-fg-muted)]'}>{icon}</span>
    <span className={`shrink-0 text-sm font-medium ${danger ? 'text-[var(--a-danger)]' : 'text-[var(--a-fg)]'}`}>{label}</span>
    <span className="ml-auto min-w-0 truncate text-right text-xs text-[var(--a-fg-subtle)]">{status}</span>
    <ChevronDown
      size={14}
      aria-hidden="true"
      className={`shrink-0 text-[var(--a-fg-subtle)] transition-transform ${open ? '' : '-rotate-90'}`}
    />
  </button>
);

const getPackageLevelStyle = (level?: string) => {
  if (!level) {
    return {
      icon: Package,
      tone: 'neutral' as BadgeProps['tone'],
      iconBg: 'bg-[var(--a-surface-subtle)]',
      iconColor: 'text-[var(--a-fg-muted)]',
    };
  }
  switch (level.toLowerCase()) {
    case 'base':
      return {
        icon: Package,
        tone: 'neutral' as BadgeProps['tone'],
        iconBg: 'bg-[var(--a-surface-subtle)]',
        iconColor: 'text-[var(--a-fg-muted)]',
      };
    case 'plus':
      return {
        icon: Shield,
        tone: 'primary' as BadgeProps['tone'],
        iconBg: 'bg-[var(--a-primary-soft)]',
        iconColor: 'text-[var(--a-primary-text)]',
      };
    case 'pro':
    case 'premium':
      return {
        icon: Crown,
        tone: 'warning' as BadgeProps['tone'],
        iconBg: 'bg-[var(--a-warning-soft)]',
        iconColor: 'text-[var(--a-warning)]',
      };
    default:
      return {
        icon: Package,
        tone: 'neutral' as BadgeProps['tone'],
        iconBg: 'bg-[var(--a-surface-subtle)]',
        iconColor: 'text-[var(--a-fg-muted)]',
      };
  }
};

export const ProfileTab: React.FC<{ team?: TeamOverview | null }> = ({ team }) => {
  const { t } = useTranslation('user-profile');
  const { features, loading: whiteLabelLoading } = useWhiteLabel();
  const cachedUserInfo = readUserCache('userInfo');
  const [userInfo, setUserInfo] = useState<UserInfo | null>(() => cachedUserInfo ?? null);
  const [loading, setLoading] = useState(() => !cachedUserInfo);
  const hasUserInfoRef = React.useRef(Boolean(cachedUserInfo));
  const [error, setError] = useState('');
  const isMobile = useIsMobile();
  const [wechatBindOpen, setWechatBindOpen] = useState(false);
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();

  // 冻结套餐Modal
  const [isFrozenOpen, setIsFrozenOpen] = useState(false);
  // 补偿领取成功Modal
  const [isClaimSuccessOpen, setIsClaimSuccessOpen] = useState(false);
  const [claimResult, setClaimResult] = useState<{ title: string; days: number; level: string | null } | null>(null);

  // 额度详情：用于在套餐卡片展示当前套餐的配额规则，并共享给使用额度区块
  const usage = useLimitUsage(!isMobile);
  const quotaRule = summarizeQuotaRule(usage.data);

  const [editModal, setEditModal] = useState<{ open: boolean; tab: EditTabKey }>({ open: false, tab: 'username' });
  const [deleteAccountOpen, setDeleteAccountOpen] = useState(false);
  const [accountManageOpen, setAccountManageOpen] = useState(false);
  const [manageRow, setManageRow] = useState<'payment' | 'billing' | 'delete' | null>(null);

  // 补偿活动
  const [compensations, setCompensations] = useState<CompensationItem[]>(() => readUserCache('compensations') ?? []);
  const [claimingId, setClaimingId] = useState<string | null>(null);

  const fetchCompensations = async () => {
    try {
      const resp = await compensationApi.getAvailable();
      if (resp.code === 20000 && Array.isArray(resp.data)) {
        setCompensations(resp.data);
        writeUserCache('compensations', resp.data);
      } else {
        setCompensations([]);
        writeUserCache('compensations', []);
      }
    } catch {
      if (!readUserCache('compensations')) setCompensations([]);
    }
  };

  const handleClaim = async (campaignId: string) => {
    setClaimingId(campaignId);
    // 领取前记录该活动信息（领取成功后列表会刷新）
    const campaign = compensations.find((c) => c.id === campaignId);
    try {
      const resp = await compensationApi.claim(campaignId);
      if (resp.code === 20000) {
        setClaimResult({
          title: campaign?.title || t('compensation.title'),
          days: campaign?.days || 0,
          level: campaign?.level || null,
        });
        setIsClaimSuccessOpen(true);
        await fetchUserInfo();
        await fetchCompensations();
      } else {
        toast.error(resp.msg || t('compensation.claimFailed'));
      }
    } catch {
      toast.error(t('compensation.claimFailedRetry'));
    } finally {
      setClaimingId(null);
    }
  };

  useEffect(() => {
    if (whiteLabelLoading) return;

    const stateOpenEdit = (location.state as { openEdit?: string } | null)?.openEdit;
    const queryOpenEdit = searchParams.get('openEdit');
    const openEdit = stateOpenEdit || queryOpenEdit;
    const publicEditTabs: EditTabKey[] = ['email', 'username', 'password'];
    const selfSiteEditTabs: EditTabKey[] = ['payment_info', 'billing_profile'];
    const isSelfSiteEdit = selfSiteEditTabs.includes(openEdit as EditTabKey);
    const selfSiteFeatureEnabled = openEdit === 'payment_info' ? features.invite : features.invoice;
    const canOpen = publicEditTabs.includes(openEdit as EditTabKey)
      || (isSelfSiteEdit && selfSiteFeatureEnabled);

    if (openEdit && canOpen) {
      setEditModal({ open: true, tab: openEdit as EditTabKey });
    } else if (openEdit && isSelfSiteEdit) {
      setEditModal((current) => ({ ...current, open: false }));
    }

    if (stateOpenEdit || queryOpenEdit) {
      const nextParams = new URLSearchParams(searchParams);
      nextParams.delete('openEdit');
      navigate({
        pathname: location.pathname,
        search: nextParams.toString() ? `?${nextParams.toString()}` : '',
      }, { replace: true, state: null });
    }
  }, [location.pathname, location.state, navigate, searchParams, features.invite, features.invoice, whiteLabelLoading]);

  const fetchUserInfo = useCallback(async () => {
    try {
      if (!hasUserInfoRef.current) setLoading(true);
      setError('');
      const response = await userInfoApi.getUserInfo();
      if (response.code === 20000) {
        hasUserInfoRef.current = true;
        setUserInfo(response.data);
        writeUserCache('userInfo', response.data);
      } else if (!hasUserInfoRef.current) {
        setError(response.msg || t('errors.fetchInfoFailed'));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('errors.network'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    if (whiteLabelLoading) return;
    void fetchUserInfo();
    if (isMobile || !features.activity) setCompensations([]);
    else void fetchCompensations();
  }, [features.activity, whiteLabelLoading, isMobile, fetchUserInfo]);

  const openEditModal = (tab: EditTabKey = 'username') => setEditModal({ open: true, tab });
  const closeEditModal = () => setEditModal((s) => ({ ...s, open: false }));

  if (isMobile) {
    if (!userInfo) {
      return error ? (
        <div role="alert" className="space-y-3 rounded-xl border border-[var(--a-danger-border)] bg-[var(--a-danger-soft)] p-4 text-sm text-[var(--a-danger)]">
          <p>{error}</p>
          <Button variant="primary" size="sm" onClick={fetchUserInfo}>{t('actions.retry')}</Button>
        </div>
      ) : (
        <ProfileSkeleton compact label={t('loading.account')} />
      );
    }
    const payment = userInfo.preferences?.payment_info;
    const billing = userInfo.preferences?.billing_profile;
    const emailBound = Boolean(userInfo.email) && !userInfo.email.endsWith('@default.com');
    return (
      <div className="space-y-4 pb-4">
        <div className="center-panel divide-y divide-[var(--a-border)] p-1">
          <ManageRow icon={<User size={17} />} label={t('rows.username')} status={userInfo.username} onClick={() => openEditModal('username')} />
          <ManageRow icon={<Mail size={17} />} label={t('rows.email')} status={emailBound ? t('status.bound') : t('status.unbound')} onClick={() => openEditModal('email')} />
          <ManageRow icon={<Shield size={17} />} label={t('rows.password')} status={t('rows.passwordStatus')} onClick={() => openEditModal('password')} />
          {features.wechat_login && (userInfo.wechat_openid
            ? (
              <div className="flex items-center gap-2 px-3 py-3 text-sm text-[var(--a-fg)]">
                <MessageCircle size={17} className="text-[var(--a-fg-muted)]" />
                {t('rows.wechat')}
                <span className="ml-auto text-[var(--a-success)]">{t('status.bound')}</span>
              </div>
            )
            : <ManageRow icon={<MessageCircle size={17} />} label={t('rows.wechat')} status={t('rows.bindWechat')} onClick={() => setWechatBindOpen(true)} />)}
          {features.invite && <ManageRow icon={<Wallet size={17} />} label={t('rows.payment')} status={payment?.account ? maskPaymentAccount(payment.account) : t('status.unset')} onClick={() => openEditModal('payment_info')} />}
          {features.invoice && <ManageRow icon={<ReceiptText size={17} />} label={t('rows.billing')} status={billing?.title || t('status.unset')} onClick={() => openEditModal('billing_profile')} />}
        </div>
        <div className="center-panel p-1">
          <ManageRow icon={<Trash2 size={17} />} label={t('delete.title')} danger status={t('rows.deleteIrreversible')} onClick={() => setDeleteAccountOpen(true)} />
        </div>
        <EditProfileModal
          isOpen={editModal.open}
          initialTab={editModal.tab}
          userInfo={userInfo}
          showPaymentTab={features.invite}
          showBillingTab={features.invoice}
          onClose={closeEditModal}
          onUserInfoChange={(next) => setUserInfo((prev) => (prev ? { ...prev, ...next } : prev))}
        />
        {features.wechat_login && (
          <WechatBindModal
            isOpen={wechatBindOpen}
            onClose={() => setWechatBindOpen(false)}
            onBindSuccess={async () => {
              setWechatBindOpen(false);
              await fetchUserInfo();
            }}
          />
        )}
        <DeleteAccountModal
          isOpen={deleteAccountOpen}
          onClose={() => setDeleteAccountOpen(false)}
          onDeleted={() => navigate('/login', { replace: true, state: { message: t('account.deleted') } })}
        />
      </div>
    );
  }

  if (whiteLabelLoading) {
    return (
      <UserTabShell icon={<User />} title={t('header.title')} subtitle={t('header.subtitle')}>
        <ProfileSkeleton label={t('loading.siteMode')} />
      </UserTabShell>
    );
  }

  return (
    <UserTabShell
      icon={<User />}
      title={t('header.title')}
      subtitle={t('header.subtitle')}
    >

      {loading && <ProfileSkeleton label={t('loading.loading')} />}

      {error && (
        <Alert tone="danger" title={t('errors.loadFailed')}>
          <p className="text-sm text-[var(--a-fg-muted)]">{error}</p>
          <div className="mt-3">
            <Button size="sm" variant="primary" onClick={fetchUserInfo}>
              {t('actions.retry')}
            </Button>
          </div>
        </Alert>
      )}

      {userInfo && (
        <>
          {/* 补偿活动卡片（有可见活动时才显示） */}
          {compensations.length > 0 && (
            <Card className="border-l-4 border-l-[var(--a-warning)] bg-[var(--a-warning-soft)]">
              <CardContent className="p-6">
                <div className="mb-4 flex items-center gap-2">
                  <Gift className="h-5 w-5 text-[var(--a-warning)]" aria-hidden="true" />
                  <h3 className="text-lg font-bold text-[var(--a-fg)]">{t('compensation.title')}</h3>
                </div>
                <div className="space-y-3">
                  {compensations.map((c) => (
                    <div
                      key={c.id}
                      className="flex flex-col justify-between gap-3 rounded-xl border border-[var(--a-warning-border)] bg-[var(--a-surface)] p-4 sm:flex-row sm:items-center"
                    >
                      <div className="flex-1">
                        <div className="font-semibold text-[var(--a-fg)]">{c.title}</div>
                        <div className="mt-1 text-sm text-[var(--a-fg-muted)]">
                          {t('compensation.prefix')}{' '}
                          <span className="font-medium text-[var(--a-warning)]">{formatDuration('days', c.days)}</span>
                          {c.level && <span className="ml-1">{t('compensation.levelMember', { level: c.level })}</span>}
                          {c.level_mode === 'follow' && !c.level && <span className="ml-1">{t('compensation.followLevel')}</span>}
                        </div>
                        {!c.claimable && c.reason && (
                          <div className="mt-1 text-xs text-[var(--a-danger)]">{c.reason}</div>
                        )}
                      </div>
                      <Button
                        variant="warningSoft"
                        size="sm"
                        disabled={!c.claimable}
                        loading={claimingId === c.id}
                        onClick={() => handleClaim(c.id)}
                      >
                        {c.claimable ? t('compensation.claimNow') : t('compensation.unavailable')}
                      </Button>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}

          {/* 用户基本信息卡片 */}
          <Card className="overflow-visible">
            <CardContent className="p-6">
              <div className="flex flex-col items-start gap-6 sm:flex-row">
                <IdentityAvatar
                  userId={getCookie('xuserid')}
                  name={userInfo.username}
                  size={80}
                  className="flex-shrink-0"
                />

                <div className="flex-1 space-y-3">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                    <h2 className="text-xl font-bold text-[var(--a-fg)]">{userInfo.username}</h2>
                    <div className="flex items-center gap-2">{getStatusBadge(userInfo.status)}</div>
                  </div>

                  <div className="space-y-2 text-sm">
                    <div className="flex flex-wrap items-center gap-2 text-[var(--a-fg-muted)]">
                      <Mail size={16} className="shrink-0 text-[var(--a-fg-subtle)]" aria-hidden="true" />
                      {userInfo.email && userInfo.email.endsWith('@default.com') ? (
                        <>
                          <span className="text-[var(--a-danger)]">{t('profile.emailUnbound')}</span>
                          <Button
                            size="xs"
                            variant="dangerSoft"
                            className="ml-1 h-6 px-2 text-xs"
                            onClick={() => openEditModal('email')}
                          >
                            {t('profile.bindNow')}
                          </Button>
                        </>
                      ) : (
                        <span>{userInfo.email}</span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 text-[var(--a-fg-muted)]">
                      <Calendar size={16} className="shrink-0 text-[var(--a-fg-subtle)]" aria-hidden="true" />
                      <span>{t('profile.registeredAt', { date: userInfo.created_at })}</span>
                    </div>
                    {features.invite && (
                      <div className="flex items-center gap-2 text-[var(--a-fg-muted)]">
                        <User size={16} className="shrink-0 text-[var(--a-fg-subtle)]" aria-hidden="true" />
                        <span>{t('profile.inviter', { inviter: userInfo.inviter_user })}</span>
                      </div>
                    )}
                    {features.wechat_login && userInfo.wechat_openid && (
                      <div className="flex items-center gap-2 text-[var(--a-fg-muted)]">
                        <MessageCircle size={16} className="shrink-0 text-[var(--a-fg-subtle)]" aria-hidden="true" />
                        <span>
                          {t('profile.wechatLabel')}
                          <span className="text-[var(--a-success)]">{t('profile.wechatBound')}</span>
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* 账号管理：安全 / 财务资料 / 注销 折叠收纳，默认收起；灰底与白卡分区 */}
              <div className="mt-5 rounded-xl border border-[var(--a-primary-soft-border)] bg-[var(--a-primary-soft)] p-3 sm:p-4">
                <button
                  type="button"
                  className="flex w-full items-center gap-3 rounded-lg py-1 text-left transition-colors"
                  aria-expanded={accountManageOpen}
                  onClick={() => setAccountManageOpen((value) => !value)}
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--a-primary-soft-border)] bg-[var(--a-surface)] text-[var(--a-primary-text)]">
                    <Settings2 size={18} aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-base font-semibold text-[var(--a-fg)]">{t('manage.title')}</span>
                    <span className="mt-0.5 block text-xs text-[var(--a-fg-muted)]">{t('manage.subtitle')}</span>
                  </span>
                  <span className="shrink-0 rounded-full border border-[var(--a-primary-soft-border)] bg-[var(--a-surface)] px-2.5 py-0.5 text-xs font-medium text-[var(--a-primary-text)]">
                    {accountManageOpen ? t('manage.collapse') : t('manage.expand')}
                  </span>
                  <ChevronDown
                    size={16}
                    aria-hidden="true"
                    className={`shrink-0 text-[var(--a-primary-text)] transition-transform ${accountManageOpen ? '' : '-rotate-90'}`}
                  />
                </button>
                {accountManageOpen && (() => {
                  const payment = userInfo.preferences?.payment_info;
                  const billing = userInfo.preferences?.billing_profile;
                  const emailBound = Boolean(userInfo.email) && !userInfo.email.endsWith('@default.com');
                  return (
                    <div className="mt-3 divide-y divide-[var(--a-border)] overflow-hidden rounded-lg border border-[var(--a-border)] bg-[var(--a-surface)]">
                      <ManageRow icon={<User size={15} />} label={t('rows.username')} status={userInfo.username} onClick={() => openEditModal('username')} />
                      <ManageRow
                        icon={<Mail size={15} />}
                        label={t('rows.email')}
                        status={emailBound ? t('status.bound') : <span className="text-[var(--a-warning)]">{t('status.unbound')}</span>}
                        onClick={() => openEditModal('email')}
                      />
                      <ManageRow icon={<Shield size={15} />} label={t('rows.password')} status={t('rows.passwordStatus')} onClick={() => openEditModal('password')} />
                      {features.invite && (
                        <div>
                          <ManageRow
                            icon={<Wallet size={15} />}
                            label={t('rows.paymentMethod')}
                            open={manageRow === 'payment'}
                            status={
                              payment?.account
                                ? t('rows.paymentStatusSet', {
                                    value: `${maskRealName(payment.real_name)} ${maskPaymentAccount(payment.account)}`,
                                  })
                                : <span className="text-[var(--a-warning)]">{t('status.unset')}</span>
                            }
                            onClick={() => setManageRow((row) => (row === 'payment' ? null : 'payment'))}
                          />
                          {manageRow === 'payment' && (
                            <div className="mx-3 mb-2 rounded-lg border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-3 text-xs text-[var(--a-fg-muted)]">
                              {payment?.account ? (
                                <p>{t('payment.detail', { name: maskRealName(payment.real_name), account: maskPaymentAccount(payment.account) })}</p>
                              ) : (
                                <p>{t('payment.empty')}</p>
                              )}
                              <Button size="xs" variant="outline" className="mt-2" onClick={() => openEditModal('payment_info')}>
                                {payment?.account ? t('payment.edit') : t('payment.setup')}
                              </Button>
                            </div>
                          )}
                        </div>
                      )}
                      {features.invoice && (
                        <div>
                          <ManageRow
                            icon={<ReceiptText size={15} />}
                            label={t('rows.billingEntity')}
                            open={manageRow === 'billing'}
                            status={
                              billing?.title
                                ? t('rows.billingStatusSet', { value: billing.title })
                                : <span className="text-[var(--a-warning)]">{t('status.unset')}</span>
                            }
                            onClick={() => setManageRow((row) => (row === 'billing' ? null : 'billing'))}
                          />
                          {manageRow === 'billing' && (
                            <div className="mx-3 mb-2 rounded-lg border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-3 text-xs text-[var(--a-fg-muted)]">
                              <p className="mb-1 font-semibold text-[var(--a-danger)]">{t('billing.warning')}</p>
                              {billing?.title ? (
                                <p>{t('billing.detail', { title: billing.title, taxNumber: maskTaxNumber(billing.tax_number) })}</p>
                              ) : (
                                <p>{t('billing.empty')}</p>
                              )}
                              <Button size="xs" variant="outline" className="mt-2" onClick={() => openEditModal('billing_profile')}>
                                {billing?.title ? t('billing.edit') : t('billing.setup')}
                              </Button>
                            </div>
                          )}
                        </div>
                      )}
                      <div>
                        <ManageRow
                          icon={<Trash2 size={15} />}
                          label={t('delete.title')}
                          danger
                          open={manageRow === 'delete'}
                          status={t('rows.deleteIrreversible')}
                          onClick={() => setManageRow((row) => (row === 'delete' ? null : 'delete'))}
                        />
                        {manageRow === 'delete' && (
                          <div className="mx-3 mb-2 rounded-lg border border-[var(--a-danger-border)] bg-[var(--a-danger-soft)] p-3">
                            <p className="text-xs text-[var(--a-danger)]">{t('delete.warning')}</p>
                            <Button size="xs" variant="dangerSoft" className="mt-2" onClick={() => setDeleteAccountOpen(true)}>
                              {t('delete.title')}
                            </Button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })()}
              </div>
            </CardContent>
          </Card>

          {/* 当前套餐信息 */}
          {(() => {
            const hasPackage = userInfo.user_active_packages && userInfo.user_active_packages.package_id;
            const hasFrozenPackages = userInfo.frozen_packages && userInfo.frozen_packages.length > 0;
            const levelStyle = hasPackage
              ? getPackageLevelStyle(userInfo.user_active_packages!.level)
              : getPackageLevelStyle();

            return (
              <Card>
                <CardContent className="p-6">
                  <div className="flex items-start gap-4">
                    <div className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full ${levelStyle.iconBg}`}>
                      {hasPackage ? (
                        <span className="text-2xl leading-none" role="img" aria-label={t('package.activeAria')}>⭐</span>
                      ) : React.createElement(levelStyle.icon, {
                        size: 24,
                        className: levelStyle.iconColor,
                        'aria-hidden': true,
                      })}
                    </div>
                    <div className="flex-1">
                      {hasPackage ? (
                        <>
                          <div className="mb-3 flex flex-wrap items-center gap-3">
                            <h3 className="text-lg font-bold text-[var(--a-fg)]">{t('package.current')}</h3>
                            <Badge tone={userInfo.user_active_packages!.status === 'frozen' ? 'warning' : 'success'}>
                              {userInfo.user_active_packages!.status_text || userInfo.user_active_packages!.level}
                            </Badge>
                            {hasFrozenPackages && (
                              <Button
                                size="sm"
                                variant="warningSoft"
                                onClick={() => setIsFrozenOpen(true)}
                                className="ml-auto"
                              >
                                <Snowflake size={14} aria-hidden="true" />
                                {t('package.viewFrozen')}
                              </Button>
                            )}
                          </div>
                          <p className="mb-4 text-xl font-semibold text-[var(--a-fg)]">{userInfo.user_active_packages!.package_name}</p>
                          <div className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
                            <div className="flex items-center gap-2 text-[var(--a-fg-muted)]">
                              <Calendar size={16} className="shrink-0 text-[var(--a-fg-subtle)]" aria-hidden="true" />
                              <span>
                                {userInfo.user_active_packages!.status === 'frozen'
                                  ? t('package.frozenRemaining', { value: userInfo.user_active_packages!.remaining_text || '-' })
                                  : t('package.expiry', { value: userInfo.user_active_packages!.expiry_date || '-' })}
                              </span>
                            </div>
                            {quotaRule && (
                              <div className="flex items-center gap-2 text-[var(--a-fg-muted)]">
                                <Gauge size={16} className="shrink-0 text-[var(--a-fg-subtle)]" aria-hidden="true" />
                                <span>{t('package.quotaRule', { rule: quotaRule })}</span>
                              </div>
                            )}
                          </div>
                        </>
                      ) : (
                        <>
                          <div className="mb-2 flex items-center gap-3">
                            <h3 className="text-lg font-bold text-[var(--a-fg)]">{t('package.current')}</h3>
                            <Badge tone="neutral">{t('package.free')}</Badge>
                          </div>
                          <p className="mb-4 text-sm text-[var(--a-fg-muted)]">{t('package.freeDesc')}</p>
                          {quotaRule && (
                            <div className="mb-4 flex items-center gap-2 text-sm text-[var(--a-fg-muted)]">
                              <Gauge size={16} className="shrink-0 text-[var(--a-fg-subtle)]" aria-hidden="true" />
                              <span>{t('package.quotaRule', { rule: quotaRule })}</span>
                            </div>
                          )}
                          <Button
                            size="sm"
                            variant="primary"
                            onClick={() => setSearchParams({ tab: 'subscription' })}
                          >
                            <ArrowUpCircle size={14} aria-hidden="true" />
                            {t('package.upgrade')}
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })()}

          {/* 使用额度：紧跟当前套餐 */}
          <UsageSection usage={usage} user={userInfo} team={team} />

          {/* 账户统计 */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Card>
              <CardContent className="p-4 text-center">
                <div className="mb-1 text-2xl font-bold text-[var(--a-primary-text)]">
                  {userInfo.user_active_packages?.level || t('package.freeLevel')}
                </div>
                <div className="text-sm text-[var(--a-fg-muted)]">{t('stats.level')}</div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4 text-center">
                <div className="mb-1 text-2xl font-bold text-[var(--a-success)]">
                  {userInfo.status === 1 ? t('status.normal') : t('status.inactive')}
                </div>
                <div className="text-sm text-[var(--a-fg-muted)]">{t('stats.accountStatus')}</div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4 text-center">
                <div className="mb-1 text-2xl font-bold tabular-nums text-[var(--a-fg)]">
                  <RollingNumber
                    value={Math.floor((Date.now() - new Date(userInfo.created_at).getTime()) / (1000 * 60 * 60 * 24))}
                    styledParts={false}
                    syncKey="profile:registered-days"
                  />
                </div>
                <div className="text-sm text-[var(--a-fg-muted)]">{t('stats.registeredDays')}</div>
              </CardContent>
            </Card>
          </div>
        </>
      )}

      <EditProfileModal
        isOpen={editModal.open}
        initialTab={editModal.tab}
        userInfo={userInfo}
        showPaymentTab={!whiteLabelLoading && features.invite}
        showBillingTab={!whiteLabelLoading && features.invoice}
        onClose={closeEditModal}
        onUserInfoChange={(next) => setUserInfo((prev) => (prev ? { ...prev, ...next } : prev))}
      />
      <DeleteAccountModal
        isOpen={deleteAccountOpen}
        onClose={() => setDeleteAccountOpen(false)}
        onDeleted={() => navigate('/login', { replace: true, state: { message: t('account.deleted') } })}
      />

      {/* 冻结套餐Modal */}
      <Dialog open={isFrozenOpen} onOpenChange={setIsFrozenOpen}>
        <DialogContent size="lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Snowflake className="h-5 w-5 text-[var(--a-warning)]" aria-hidden="true" />
              <span>{t('frozen.title')}</span>
            </DialogTitle>
          </DialogHeader>
          <DialogBody className="space-y-4">
            {/* 说明文字 */}
            <div className="rounded-xl border border-[var(--a-warning-border)] bg-[var(--a-warning-soft)] p-4">
              <div className="mb-2 flex items-start gap-2">
                <Info className="mt-0.5 h-5 w-5 flex-shrink-0 text-[var(--a-warning)]" aria-hidden="true" />
                <h4 className="font-semibold text-[var(--a-fg)]">{t('frozen.whatTitle')}</h4>
              </div>
              <div className="ml-7 space-y-2 text-sm text-[var(--a-fg-muted)]">
                <p>{t('frozen.what1')}</p>
                <p>{t('frozen.what2')}</p>
                <p>{t('frozen.what3')}</p>
              </div>
            </div>

            {/* 冻结套餐列表 */}
            {userInfo?.frozen_packages && userInfo.frozen_packages.length > 0 ? (
              <div className="space-y-3">
                {userInfo.frozen_packages.map((pkg: any, index: number) => {
                  const levelStyle = getPackageLevelStyle(pkg.level);
                  return (
                    <Card key={index} className="border-l-4 border-l-[var(--a-warning)]">
                      <CardContent className="p-4">
                        <div className="flex items-start gap-3">
                          <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${levelStyle.iconBg}`}>
                            {React.createElement(levelStyle.icon, {
                              size: 20,
                              className: levelStyle.iconColor,
                              'aria-hidden': true,
                            })}
                          </div>
                          <div className="flex-1">
                            <div className="mb-1 flex items-center gap-2">
                              <h4 className="font-semibold text-[var(--a-fg)]">{pkg.package_name}</h4>
                              <Badge tone={levelStyle.tone}>{pkg.level}</Badge>
                            </div>
                            <div className="grid grid-cols-2 gap-2 text-sm text-[var(--a-fg-muted)]">
                              <div>
                                <span className="text-[var(--a-fg-subtle)]">{t('frozen.remaining')}</span>
                                <span className="font-medium text-[var(--a-fg)]">{pkg.remaining_text}</span>
                              </div>
                              <div>
                                <span className="text-[var(--a-fg-subtle)]">{t('frozen.frozenAt')}</span>
                                <span className="font-medium text-[var(--a-fg)]">{pkg.frozen_at || '-'}</span>
                              </div>
                            </div>
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            ) : (
              <div className="py-8 text-center text-sm text-[var(--a-fg-subtle)]">
                {t('frozen.empty')}
              </div>
            )}
          </DialogBody>
          <DialogFooter>
            <Button variant="primary" onClick={() => setIsFrozenOpen(false)}>
              {t('actions.close')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 补偿领取成功 Modal */}
      <Dialog open={isClaimSuccessOpen} onOpenChange={setIsClaimSuccessOpen}>
        <DialogContent size="sm">
          <DialogBody className="py-8">
            <div className="flex flex-col items-center gap-4 text-center">
              <div className="flex h-16 w-16 items-center justify-center rounded-full bg-[var(--a-success-soft)]">
                <Gift className="h-8 w-8 text-[var(--a-success)]" aria-hidden="true" />
              </div>
              <DialogTitle className="text-xl font-bold text-[var(--a-fg)]">{t('claimSuccess.title')}</DialogTitle>
              {claimResult && (
                <p className="text-sm text-[var(--a-fg-muted)]">
                  <Trans
                    i18nKey={claimResult.level ? 'claimSuccess.messageWithLevel' : 'claimSuccess.message'}
                    ns="user-profile"
                    values={{ title: claimResult.title, days: formatDuration('days', claimResult.days), level: claimResult.level ?? '' }}
                    components={{ days: <span className="mx-1 font-bold text-[var(--a-success)]" /> }}
                  />
                </p>
              )}
              <p className="text-xs text-[var(--a-fg-subtle)]">
                {t('claimSuccess.hint')}
              </p>
            </div>
          </DialogBody>
          <DialogFooter>
            <Button variant="primary" className="w-full" onClick={() => setIsClaimSuccessOpen(false)}>
              {t('actions.gotIt')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </UserTabShell>
  );
};
