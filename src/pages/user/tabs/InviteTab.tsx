import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronRight,
  Copy,
  Gift,
  Link as LinkIcon,
  Users,
  Calendar,
  Sparkles,
  RefreshCw,
  Info,
  Wallet,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useTranslation, Trans } from 'react-i18next';
import {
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
  FieldLabel,
  Input,
  RollingNumber,
} from '../../../admin/ui';
import { ListSectionSkeleton } from '../components/UserLoadingSkeleton';
import { UserTabShell } from '../components/UserTabHeader';
import { readUserCache, writeUserCache } from '../stores/useUserCenterCache';
import { inviteCashbackApi, inviteUserApi, type InviteCashbackOverview } from '../../../services/userApi';
import { formatDate, formatDuration, formatMoney } from '../../../i18n/format';
import i18n from '../../../i18n';
import { useWhiteLabel } from '../../../contexts/WhiteLabelContext';
import { toast } from '../../../utils/toast';
import { copyToClipboard } from '../../../utils/weChatUtils';
import { FeedbackPanel } from './FeedbackPanel';
import { useIsMobile } from '../../../hooks/useIsMobile';
import MobileInvite from './MobileInvite';
import './communityMobile.css';

export interface InviteOverviewData {
  withdraw_account?: { complete: boolean };
  inviter_id: number;
  inviter_code: string;
  invite_link: string;
  invite_eligible: boolean;
  rewards_enabled?: boolean;
  history_package_value: number;
  min_history_package_value: number;
  invite_ineligible_reason: string;
  invitees_count: number;
  granted_orders_count: number;
  total_duration_days: number;
  reward_policy_summary?: {
    reward_mode: 'duration' | 'cash';
    reward_ratio: number;
    reward_ratio_percent: number;
    invitee_reward_ratio?: number;
    invitee_reward_ratio_percent?: number;
    has_package_specific_rules: boolean;
    min_reward_duration_days: number;
  };
}

interface InviteOrderRecord {
  order_id: string;
  package_id: number;
  package_name: string;
  package_price: number;
  reward_mode?: string;
  reward_status?: string;
  reward_ratio?: number | null;
  reward_amount?: number;
  reward_days?: number;
  reward_order_index?: number | null;
  created_at: string;
  cashback_display?: {
    kind: string;
    label: string;
    detail: string;
  };
}

export interface InviteeRecord {
  user_id: number;
  masked: string;
  created_at: string;
  orders_by_package: Array<{ package_name: string; count: number }>;
  orders: InviteOrderRecord[];
  total_reward_days?: number;
  total_reward_amount?: number;
}

const copyText = async (text: string, successMessage: string) => {
  if (!text) {
    toast.warning(i18n.t('user-invite:copy.empty'));
    return;
  }
  const ok = await copyToClipboard(text);
  if (ok) {
    toast.success(successMessage);
    return;
  }
  toast.error(i18n.t('user-invite:copy.failed'));
};

export const InviteTab: React.FC = () => {
  const { t } = useTranslation('user-invite');
  const isMobile = useIsMobile();
  const cachedInvite = readUserCache('invite');
  const [overview, setOverview] = useState<InviteOverviewData | null>(() => cachedInvite?.overview ?? null);
  const [optOutConfirmOpen, setOptOutConfirmOpen] = useState(false);
  const [optingOutCashback, setOptingOutCashback] = useState(false);
  const [withdrawing, setWithdrawing] = useState(false);
  const [cashbackOverview, setCashbackOverview] = useState<InviteCashbackOverview | null>(() => cachedInvite?.cashbackOverview ?? null);
  const [invitees, setInvitees] = useState<InviteeRecord[]>(() => cachedInvite?.invitees ?? []);
  const [loading, setLoading] = useState(() => !cachedInvite);
  const hasInviteRef = React.useRef(Boolean(cachedInvite));
  const [activatingCashback, setActivatingCashback] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [historyPage, setHistoryPage] = useState(0);
  const { features, loading: whiteLabelLoading } = useWhiteLabel();
  const navigate = useNavigate();

  const fetchInviteData = async (isRefresh = false) => {
    try {
      if (isRefresh) {
        setRefreshing(true);
      } else if (!hasInviteRef.current) {
        setLoading(true);
      }
      setError('');
      const requests = [
        inviteUserApi.getOverview(),
        inviteUserApi.getRecords(),
        !whiteLabelLoading && features.invite_rewards ? inviteCashbackApi.getOverview() : Promise.resolve(null),
      ] as const;
      const [overviewResponse, recordsResponse, cashbackResponse] = await Promise.all(requests);

      if (overviewResponse.code !== 20000) {
        throw new Error(overviewResponse.msg || t('errors.overview'));
      }
      if (recordsResponse.code !== 20000) {
        throw new Error(recordsResponse.msg || t('errors.records'));
      }
      if (cashbackResponse && cashbackResponse.code !== 20000) throw new Error(cashbackResponse.msg || t('errors.cashback'));

      const nextOverview = overviewResponse.data || null;
      const nextInvitees = Array.isArray(recordsResponse.data?.invitees) ? recordsResponse.data.invitees : [];
      const nextCashback = !features.invite_rewards || whiteLabelLoading
        ? null
        : cashbackResponse?.code === 20000
          ? cashbackResponse.data || null
          : cashbackOverview;

      hasInviteRef.current = true;
      setOverview(nextOverview);
      setInvitees(nextInvitees);
      setCashbackOverview(nextCashback);
      writeUserCache('invite', {
        overview: nextOverview,
        invitees: nextInvitees,
        cashbackOverview: nextCashback,
      });
    } catch (err) {
      if (!hasInviteRef.current) {
        setError(err instanceof Error ? err.message : t('errors.invite'));
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    void fetchInviteData();
    // Site-mode changes must discard any prior self-site cashback response.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [features.invite_rewards, whiteLabelLoading]);

  const filteredInvitees = useMemo(() => {
    if (!searchTerm.trim()) {
      return invitees;
    }
    const keyword = searchTerm.trim().toLowerCase();
    return invitees.filter((invitee) => {
      const packageNames = invitee.orders_by_package.map((item) => item.package_name).join(' ');
      return invitee.masked.toLowerCase().includes(keyword) || packageNames.toLowerCase().includes(keyword);
    });
  }, [invitees, searchTerm]);

  const refreshCashback = async () => {
    if (!features.invite_rewards) return;
    const response = await inviteCashbackApi.getOverview();
    if (response.code === 20000) {
      setCashbackOverview(response.data || null);
    }
  };

  const activateCashback = async () => {
    try {
      setActivatingCashback(true);
      const response = await inviteCashbackApi.activate();
      if (response.code !== 20000) throw new Error(response.msg || t('errors.activate'));
      setCashbackOverview(response.data || null);
      toast.success(response.msg || t('toasts.activated'));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('errors.activate'));
    } finally {
      setActivatingCashback(false);
    }
  };

  const optOutCashback = async () => {
    try {
      setOptingOutCashback(true);
      const response = await inviteCashbackApi.optOut();
      if (response.code !== 20000) throw new Error(response.msg || t('errors.optOut'));
      setCashbackOverview(response.data || null);
      setOptOutConfirmOpen(false);
      toast.success(response.msg || t('toasts.optedOut'));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('errors.optOut'));
    } finally {
      setOptingOutCashback(false);
    }
  };

  const withdrawCashback = async () => {
    if (withdrawing) return;
    setWithdrawing(true);
    try {
      const response = await inviteCashbackApi.withdraw();
      if (response.code !== 20000) throw new Error(response.msg || t('errors.withdraw'));
      toast.success(response.msg || t('toasts.withdrawSubmitted'));
      await refreshCashback();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('errors.withdraw'));
    } finally {
      setWithdrawing(false);
    }
  };

  const activeCashbackCampaign = cashbackOverview?.active_campaign;
  const cashbackEligibility = cashbackOverview?.eligibility;
  const cashbackSummary = cashbackOverview?.cashback_summary;
  const cashbackWithdrawal = cashbackOverview?.withdrawal;
  const cashbackAvailable = cashbackSummary?.available_amount ?? 0;
  const canWithdraw = Boolean(cashbackWithdrawal?.enabled && cashbackAvailable >= (cashbackWithdrawal?.min_amount ?? 0));
  const cashbackOptedOut = cashbackOverview?.enrollment?.status === 'opted_out';
  const cashbackActiveForUser = Boolean(activeCashbackCampaign && cashbackOverview?.enrollment?.status === 'active');
  const cashbackReward = cashbackOverview?.campaign_reward_summary;
  const historicalCampaigns = cashbackOverview?.historical_campaigns || [];
  const historicalCampaignPageSize = 5;
  const historicalCampaignPageCount = Math.ceil(historicalCampaigns.length / historicalCampaignPageSize);
  const visibleHistoricalCampaigns = historicalCampaigns.slice(historyPage * historicalCampaignPageSize, (historyPage + 1) * historicalCampaignPageSize);

  if (loading) {
    return (
      <UserTabShell icon={<Gift />} title={t('header.title')} subtitle={t('header.subtitle')}>
        <ListSectionSkeleton rows={4} showKpis label={t('loading')} />
      </UserTabShell>
    );
  }

  if (error) {
    return (
      <UserTabShell icon={<Gift />} title={t('header.title')} subtitle={t('header.subtitle')}>
        <Card>
          <CardContent className="flex flex-col items-center gap-4 py-12 text-center">
            <div className="text-lg font-semibold text-[var(--a-danger)]">{t('loadFailed')}</div>
            <div className="text-sm text-[var(--a-fg-muted)]">{error}</div>
            <Button variant="primary" onClick={() => fetchInviteData()}>
              <RefreshCw className="h-4 w-4" />
              {t('retry')}
            </Button>
          </CardContent>
        </Card>
      </UserTabShell>
    );
  }

  const inviteLink = overview?.invite_link || '';
  const inviterCode = overview?.inviter_code || '';
  const policy = overview?.reward_policy_summary;
  const campaign = cashbackActiveForUser ? cashbackReward : null;
  const cashReward = cashbackActiveForUser || policy?.reward_mode === 'cash';
  const inviterPercent = cashbackActiveForUser ? campaign?.cashback_rate_percent : policy?.reward_ratio_percent;
  const friendPercent = cashbackActiveForUser
    ? (campaign?.invitee_reward_enabled ? campaign.invitee_duration_ratio_percent : 0)
    : policy?.invitee_reward_ratio_percent;
  const packageOverrides = (campaign ?? policy)?.has_package_specific_rules;
  const cashbackUsed = (cashbackSummary?.purchase_consumed_amount ?? 0) + (cashbackSummary?.withdraw_done_amount ?? 0);
  const cashbackTotal = cashbackAvailable + (cashbackSummary?.reserved_amount ?? 0) + cashbackUsed;
  const inviteEligible = Boolean(overview?.invite_eligible);
  const historyPackageValue = overview?.history_package_value ?? 0;
  const minHistoryPackageValue = overview?.min_history_package_value ?? 0;
  const rewardsEnabled = features.invite_rewards && overview?.rewards_enabled !== false;

  const optOutDialog = (
    <Dialog open={optOutConfirmOpen} onOpenChange={(next) => { if (!optingOutCashback) setOptOutConfirmOpen(next); }}>
      <DialogContent size="sm" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{t('optOut.title')}</DialogTitle>
        </DialogHeader>
        <DialogBody className="flex flex-col gap-3 text-sm text-[var(--a-fg-muted)]">
          <p>{t('optOut.desc1')}</p>
          <p>{t('optOut.desc2')}</p>
        </DialogBody>
        <DialogFooter>
          <Button variant="ghost" onClick={() => setOptOutConfirmOpen(false)} disabled={optingOutCashback}>
            {t('optOut.cancel')}
          </Button>
          <Button variant="warningSoft" loading={optingOutCashback} onClick={() => void optOutCashback()}>
            {t('optOut.confirm')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );

  if (isMobile && overview) {
    return (
      <>
        <MobileInvite
          overview={overview}
          invitees={invitees}
          cashback={rewardsEnabled ? cashbackOverview : null}
          rewardsEnabled={rewardsEnabled}
          copyText={copyText}
          refreshing={refreshing}
          refresh={() => fetchInviteData(true)}
          activating={activatingCashback}
          activate={activateCashback}
          optOut={() => setOptOutConfirmOpen(true)}
          withdrawing={withdrawing}
          withdraw={withdrawCashback}
        />
        {optOutDialog}
      </>
    );
  }

  const cashbackHistory = historicalCampaigns.length > 0 && (
    <>
      <div className="mt-4 space-y-3">
        {visibleHistoricalCampaigns.map(historyCampaign => (
          <div
            key={historyCampaign.id}
            className="rounded-lg border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-3 text-sm text-[var(--a-fg-muted)]"
          >
            <div className="font-medium text-[var(--a-fg)]">{historyCampaign.name}</div>
            <div className="mt-1">
              {t('history.period', { start: formatDate(historyCampaign.starts_at), end: formatDate(historyCampaign.ends_at) })}
            </div>
            <div className="mt-1">
              {t('history.defaultRule', {
                rate: historyCampaign.rule_summary.cashback_rate_percent,
                minOrder: historyCampaign.rule_summary.min_order_basis_amount > 0
                  ? t('history.minOrder', { amount: formatMoney(historyCampaign.rule_summary.min_order_basis_amount) })
                  : '',
                maxOrders: historyCampaign.rule_summary.max_reward_orders_per_invitee > 0
                  ? t('history.maxOrders', { value: historyCampaign.rule_summary.max_reward_orders_per_invitee })
                  : t('history.unlimitedOrders'),
              })}
            </div>
            <div className="mt-1">
              {historyCampaign.rule_summary.invitee_reward_enabled
                ? t('history.inviteeBonus', { percent: historyCampaign.rule_summary.invitee_duration_ratio_percent })
                : t('history.noInviteeBonus')}
              {historyCampaign.ended_message}
            </div>
          </div>
        ))}
      </div>
      {historicalCampaignPageCount > 1 && (
        <div className="invite-pager mt-3 flex items-center justify-end gap-2">
          <Button
            size="xs"
            variant="secondary"
            disabled={historyPage === 0}
            onClick={() => setHistoryPage(current => current - 1)}
          >
            {t('pager.prev')}
          </Button>
          <span className="text-xs tabular-nums text-[var(--a-fg-muted)]">
            {historyPage + 1} / {historicalCampaignPageCount}
          </span>
          <Button
            size="xs"
            variant="secondary"
            disabled={historyPage >= historicalCampaignPageCount - 1}
            onClick={() => setHistoryPage(current => current + 1)}
          >
            {t('pager.next')}
          </Button>
        </div>
      )}
    </>
  );

  const cashbackCard = rewardsEnabled && cashbackOverview?.config_enabled ? (
    <Card className="rounded-none border-0 border-t border-[var(--a-border)] shadow-none">
      <CardContent className="invite-cashback-body space-y-4 p-4 sm:p-6">
        {activeCashbackCampaign ? (
          <>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <div className="flex items-center gap-2 font-semibold text-[var(--a-success)]">
                  <Wallet className="h-4 w-4" />
                  {t('cashback.title')}
                </div>
                <h2 className="invite-campaign-title mt-2 text-xl font-bold text-[var(--a-fg)]">
                  {activeCashbackCampaign.copywriting.headline || t('cashback.defaultHeadline')}
                </h2>
              </div>
            </div>
            {cashbackActiveForUser ? (
              <div className="rounded-xl border border-[var(--a-success-border)] bg-[var(--a-success-soft)] p-4 text-sm text-[var(--a-success)]">
                {activeCashbackCampaign.auto_enroll_eligible ? t('cashback.joinedAuto') : t('cashback.joinedManual')}
              </div>
            ) : cashbackOptedOut ? (
              <div className="rounded-xl border border-[var(--a-primary-soft-border)] bg-[var(--a-primary-soft)] p-4 text-sm text-[var(--a-fg)]">
                {t('cashback.optedOut')}
              </div>
            ) : (
              <div className="space-y-3 rounded-xl border border-[var(--a-warning-border)] bg-[var(--a-warning-soft)] p-4 text-sm text-[var(--a-fg-muted)]">
                <div className="font-medium text-[var(--a-fg)]">
                  {activeCashbackCampaign.auto_enroll_eligible ? t('cashback.autoOpenTitle') : t('cashback.manualOpenTitle')}
                </div>
                <div>
                  {t('cashback.accountAge', {
                    current: cashbackEligibility?.account_age_days ?? 0,
                    required: formatDuration('days', cashbackEligibility?.account_age_required ?? 0),
                  })}
                </div>
                <div>
                  {t('cashback.paymentAndPackage', {
                    paid: formatMoney(cashbackEligibility?.cash_paid_amount ?? 0),
                    paidRequired: formatMoney(cashbackEligibility?.cash_paid_required ?? 0),
                    current: cashbackEligibility?.package_duration_days ?? 0,
                    requiredDays: formatDuration('days', cashbackEligibility?.package_duration_required ?? 0),
                  })}
                </div>
                {cashbackEligibility?.eligible && !activeCashbackCampaign.auto_enroll_eligible && (
                  <Button variant="primary" loading={activatingCashback} onClick={activateCashback}>
                    {t('cashback.activate')}
                  </Button>
                )}
              </div>
            )}
            {!cashbackActiveForUser && !cashbackOptedOut && cashbackReward && (
              <div className="flex flex-col gap-2 rounded-xl border border-[var(--a-border)] p-4 text-sm text-[var(--a-fg-muted)] sm:flex-row sm:items-center sm:gap-8">
                <div>
                  {t('cashback.inviterRate')}
                  <span className="font-semibold text-[var(--a-fg)]">{cashbackReward.cashback_rate_percent}%</span>
                </div>
                <div>
                  {t('cashback.inviteeBonusLabel')}
                  {cashbackReward.invitee_reward_enabled ? (
                    <Trans
                      i18nKey="cashback.inviteeBonusRatio"
                      ns="user-invite"
                      values={{ percent: cashbackReward.invitee_duration_ratio_percent }}
                      components={{ b: <span className="font-semibold text-[var(--a-fg)]" /> }}
                    />
                  ) : (
                    t('cashback.notEnabled')
                  )}
                </div>
                {cashbackReward.has_package_specific_rules && (
                  <div className="text-xs text-[var(--a-fg-subtle)]">{t('cashback.packageRulesNote')}</div>
                )}
              </div>
            )}
            {cashbackActiveForUser && (
              <div className="invite-cashback-actions flex flex-wrap gap-2">
                <Button
                  variant="secondary"
                  onClick={() => copyText(cashbackOverview.share_copy, t('cashback.shareCopied'))}
                >
                  <Copy className="h-4 w-4" />
                  {t('cashback.copyShare')}
                </Button>
                <Button variant="warningSoft" onClick={() => setOptOutConfirmOpen(true)}>
                  {t('cashback.optOutButton')}
                </Button>
              </div>
            )}
          </>
        ) : (
          <div className="rounded-xl bg-[var(--a-surface-subtle)] p-4 text-sm text-[var(--a-fg-muted)]">
            {t('cashback.noActive')}
          </div>
        )}

        <div className="invite-balances grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-4">
            <div className="text-sm text-[var(--a-fg-muted)]">{t('cashback.available')}</div>
            <div className="mt-1 text-xl font-bold tabular-nums text-[var(--a-fg)]">{formatMoney(cashbackAvailable)}</div>
            <div className="mt-1 text-xs text-[var(--a-fg-subtle)]">
              {cashbackOverview.purchase_credit?.enabled
                ? t('cashback.availableForCredit')
                : cashbackWithdrawal?.enabled
                  ? t('cashback.availableForWithdraw')
                  : t('cashback.availableRetained')}
            </div>
          </div>
          <div className="rounded-xl border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-4">
            <div className="text-sm text-[var(--a-fg-muted)]">{t('cashback.reservedLabel')}</div>
            <div className="mt-1 text-xl font-bold tabular-nums text-[var(--a-fg)]">
              {formatMoney(cashbackSummary?.reserved_amount ?? 0)}
            </div>
            <div className="mt-1 text-xs text-[var(--a-fg-subtle)]">
              {t('cashback.withdrawPendingAmount', { amount: formatMoney(cashbackSummary?.withdraw_pending_amount ?? 0) })}
            </div>
          </div>
          <div className="rounded-xl border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-4">
            <div className="text-sm text-[var(--a-fg-muted)]">{t('cashback.usedLabel')}</div>
            <div className="mt-1 text-xl font-bold tabular-nums text-[var(--a-fg)]">{formatMoney(cashbackUsed)}</div>
          </div>
        </div>

        <div className="flex flex-col gap-3 rounded-xl border border-[var(--a-border)] p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="text-sm text-[var(--a-fg-muted)]">
            <div className="font-medium text-[var(--a-fg)]">{t('cashback.withdrawalTitle')}</div>
            <div className="mt-1">
              {cashbackWithdrawal?.notice || t('cashback.alipayFallback')}{' '}
              {t('cashback.minWithdrawal', { amount: formatMoney(cashbackWithdrawal?.min_amount ?? 0) })}
            </div>
          </div>
          <div className="invite-withdraw-actions flex shrink-0 gap-2">
            <Button
              variant="secondary"
              onClick={() => navigate('/user-center?tab=profile', { state: { openEdit: 'payment_info' } })}
            >
              {t('cashback.setPaymentInfo')}
            </Button>
            <Button variant="primary" loading={withdrawing} disabled={!canWithdraw} onClick={withdrawCashback}>
              {t('cashback.withdraw')}
            </Button>
          </div>
        </div>

        {cashbackHistory && (activeCashbackCampaign ? (
          <details className="group rounded-xl border border-[var(--a-border)] p-4">
            <summary className="invite-details-summary flex cursor-pointer list-none items-center gap-1.5 font-medium text-[var(--a-fg)] [&::-webkit-details-marker]:hidden">
              <ChevronRight className="h-4 w-4 shrink-0 text-[var(--a-fg-subtle)] transition-transform duration-150 group-open:rotate-90" />
              <span>{t('cashback.historyTitle', { total: historicalCampaigns.length })}</span>
            </summary>
            {cashbackHistory}
          </details>
        ) : (
          <section className="rounded-xl border border-[var(--a-border)] p-4">
            <h2 className="font-medium text-[var(--a-fg)]">
              {t('cashback.historyTitle', { total: historicalCampaigns.length })}
            </h2>
            {cashbackHistory}
          </section>
        ))}
      </CardContent>
    </Card>
  ) : null;

  const refreshButton = (
    <Button
      className="community-touch"
      variant="secondary"
      loading={refreshing}
      onClick={() => fetchInviteData(true)}
    >
      {!refreshing && <RefreshCw className="h-4 w-4" />}
      {t('refresh')}
    </Button>
  );

  const shareCard = (
    <Card className="community-card">
      <CardContent className="community-card-body flex flex-col gap-4 p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 font-semibold text-[var(--a-fg)]">
            <LinkIcon className="h-4 w-4 text-[var(--a-primary-text)]" />
            {t('shareCard.title')}
          </h2>
        </div>

        {!inviteEligible ? (
          <div className="rounded-xl border border-[var(--a-warning-border)] bg-[var(--a-warning-soft)] p-4 text-sm leading-7 text-[var(--a-fg-muted)]">
            <div className="mb-1 font-semibold text-[var(--a-fg)]">{t('shareCard.notEligibleTitle')}</div>
            <div>{overview?.invite_ineligible_reason || t('shareCard.ineligibleReason', { amount: minHistoryPackageValue })}</div>
            <div>
              <Trans
                i18nKey="shareCard.historyValue"
                ns="user-invite"
                values={{ current: historyPackageValue, required: minHistoryPackageValue }}
                components={{ b: <span className="font-medium text-[var(--a-fg)]" /> }}
              />
            </div>
          </div>
        ) : (
          <div className="grid gap-3">
            {[
              { id: 'invite-link-field', label: t('shareCard.linkLabel'), value: inviteLink, action: t('shareCard.copyLink') },
              { id: 'invite-code-field', label: t('shareCard.codeLabel'), value: inviterCode, action: t('shareCard.copyCode') },
            ].map(({ id, label, value, action }) => (
              <div key={id}>
                <FieldLabel htmlFor={id}>{label}</FieldLabel>
                <div className="flex items-center gap-2 sm:gap-4">
                  <Input id={id} className="min-w-0 flex-1" value={value} readOnly />
                  <Button
                    variant={value === inviteLink ? 'primary' : 'secondary'}
                    className="community-touch invite-copy w-28 shrink-0"
                    onClick={() => copyText(value, t('shareCard.copied', { label }))}
                  >
                    <Copy className="h-4 w-4" />
                    {action}
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );

  const rewardTotals = (
    <div className={`invite-totals grid grid-cols-2 gap-3 ${cashbackSummary ? 'lg:grid-cols-4' : 'sm:grid-cols-3'}`}>
      {[
        { label: t('stats.invitees'), value: overview?.invitees_count ?? 0, icon: Users, color: 'text-[var(--a-primary-text)]' },
        { label: t('stats.rewardedOrders'), value: overview?.granted_orders_count ?? 0, icon: Sparkles, color: 'text-[var(--a-success)]' },
        { label: t('stats.totalDuration'), value: formatDuration('days', overview?.total_duration_days ?? 0), icon: Calendar, color: 'text-[var(--a-warning)]' },
        ...(cashbackSummary ? [{ label: t('stats.totalCashback'), value: formatMoney(cashbackTotal), icon: Wallet, color: 'text-[var(--a-success)]' }] : []),
      ].map(({ label, value, icon: Icon, color }, idx) => (
        <Card key={label} className="community-card">
          <CardContent className="community-card-body flex flex-col gap-2 p-4 sm:p-5">
            <div className="flex items-center gap-2 text-sm text-[var(--a-fg-muted)]">
              <Icon className={`h-4 w-4 ${color}`} />
              {label}
            </div>
            <div className="text-xl font-bold tabular-nums text-[var(--a-fg)] sm:text-2xl">
              <RollingNumber value={value} syncKey={`invite:stat:${idx}`} />
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );

  const invitationExplanation = (
    <Card className="community-card invite-explanation">
      <CardContent className="community-card-body flex flex-col gap-4 p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 font-semibold text-[var(--a-fg)]">
            <Info className="h-4 w-4 text-[var(--a-primary-text)]" />
            {t('explanation.title')}
          </h2>
          {rewardsEnabled && (
            <Badge tone={cashbackActiveForUser ? 'success' : 'primary'}>
              {cashbackActiveForUser ? t('explanation.cashbackActive') : t('explanation.standardReward')}
            </Badge>
          )}
        </div>
        <div className="space-y-1 text-sm leading-6 text-[var(--a-fg-muted)]">
          <p>{rewardsEnabled ? t('explanation.descWithRewards') : t('explanation.descNoRewards')}</p>
          <p className="font-medium text-[var(--a-warning)]">{t('explanation.codeHint')}</p>
        </div>
        {rewardsEnabled && (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-2xl border border-[var(--a-primary-soft-border)] bg-[var(--a-primary-soft)] p-4 sm:p-5">
                <h3 className="flex items-center gap-2 text-sm font-medium text-[var(--a-fg)]">
                  <Gift className="h-4 w-4 text-[var(--a-primary-text)]" />
                  {t('explanation.youGet')}
                </h3>
                <p className="my-2 text-xl font-semibold text-[var(--a-primary-text)]">
                  {inviterPercent ? (
                    <>
                      <strong className="text-3xl tabular-nums">
                        <RollingNumber value={`${inviterPercent}%`} />
                      </strong>{' '}
                      {cashReward ? t('explanation.cashback') : t('explanation.duration')}
                    </>
                  ) : packageOverrides ? (
                    t('explanation.perPackage')
                  ) : (
                    t('explanation.noReward')
                  )}
                </p>
                <p className="text-sm leading-6 text-[var(--a-fg-muted)]">
                  {!inviterPercent && !packageOverrides
                    ? t('explanation.noInviterRewardDesc')
                    : cashReward
                      ? t('explanation.cashbackDesc')
                      : t('explanation.durationDesc')}
                </p>
              </div>
              <div className="rounded-2xl border border-[var(--a-success-border)] bg-[var(--a-success-soft)] p-4 sm:p-5">
                <h3 className="flex items-center gap-2 text-sm font-medium text-[var(--a-fg)]">
                  <Sparkles className="h-4 w-4 text-[var(--a-success)]" />
                  {t('explanation.friendGets')}
                </h3>
                <p className="my-2 text-xl font-semibold text-[var(--a-success)]">
                  {friendPercent ? (
                    <>
                      <strong className="text-3xl tabular-nums">
                        <RollingNumber value={`${friendPercent}%`} />
                      </strong> {t('explanation.extraDuration')}
                    </>
                  ) : (
                    t('explanation.noExtraDuration')
                  )}
                </p>
                <p className="text-sm leading-6 text-[var(--a-fg-muted)]">
                  {friendPercent ? t('explanation.friendDurationDesc') : t('explanation.friendNoExtraDesc')}
                </p>
              </div>
            </div>
            {packageOverrides && (
              <p className="text-xs leading-5 text-[var(--a-fg-muted)]">{t('explanation.packageOverrides')}</p>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );

  return (
    <UserTabShell
      icon={<Gift />}
      title={t('header.title')}
      subtitle={t('header.subtitle')}
      actions={refreshButton}
    >

      {invitationExplanation}
      {shareCard}

      {rewardsEnabled && cashbackOverview && (
        <details
          key={activeCashbackCampaign?.id || 'history'}
          open={Boolean(activeCashbackCampaign) && !cashbackOptedOut}
          className="invite-cashback group overflow-hidden rounded-xl border border-[var(--a-border)] bg-[var(--a-surface)]"
        >
          <summary className="invite-details-summary flex cursor-pointer list-none items-center gap-2 px-5 py-4 text-sm font-medium text-[var(--a-fg)] [&::-webkit-details-marker]:hidden">
            <ChevronRight className="h-4 w-4 shrink-0 text-[var(--a-fg-subtle)] transition-transform duration-150 group-open:rotate-90" />
            <span>
              {t('cashbackStatus.title')} ·{' '}
              {activeCashbackCampaign
                ? cashbackOptedOut
                  ? t('cashbackStatus.optedOut')
                  : cashbackActiveForUser
                    ? t('cashbackStatus.joined')
                    : t('cashbackStatus.ongoing')
                : historicalCampaigns.length
                  ? t('cashbackStatus.ended', { total: historicalCampaigns.length })
                  : t('cashbackStatus.none')}
            </span>
            <span className="ml-1 inline-block text-xs text-[var(--a-fg-muted)]">
              {t('cashbackStatus.available', { amount: formatMoney(cashbackAvailable) })}
            </span>
          </summary>
          {cashbackCard || <p className="px-5 pb-4 text-sm text-[var(--a-fg-muted)]">{t('cashbackStatus.noActive')}</p>}
        </details>
      )}

      {rewardTotals}

      <Card className="community-card">
        <CardContent className="community-card-body space-y-4 p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-[var(--a-fg)]">{t('invitees.title')}</h2>
              <p className="mt-1 text-sm text-[var(--a-fg-muted)]">{t('invitees.subtitle')}</p>
            </div>
            <Input
              className="w-full md:w-72"
              placeholder={t('invitees.searchPlaceholder')}
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>

          {filteredInvitees.length === 0 ? (
            <div className="py-12 text-center text-sm text-[var(--a-fg-muted)]">
              {searchTerm.trim() ? t('invitees.emptySearch') : inviteEligible ? t('invitees.emptyEligible') : t('invitees.empty')}
            </div>
          ) : (
            <div className="space-y-4">
              {filteredInvitees.map((invitee) => {
                const durationOrders = (invitee.orders || []).filter((order) => Number(order.reward_days || 0) > 0);
                const cashbackOrders = (invitee.orders || []).filter((order) => order.reward_mode === 'cash' && Number(order.reward_amount || 0) > 0);
                const inviteeCashbackTotal = Number(invitee.total_reward_amount || 0);
                const hasCashbackHistory = cashbackOrders.length > 0;
                return (
                  <Card key={invitee.user_id} className="shadow-xs">
                    <CardContent className="invite-record-body space-y-4 p-5">
                      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                        <div>
                          <div className="text-base font-semibold text-[var(--a-fg)]">{invitee.masked}</div>
                          <div className="mt-1 text-sm text-[var(--a-fg-muted)]">
                            {t('invitees.registeredAt', { time: invitee.created_at || '-' })}
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge tone="primary">
                            {t('invitees.packagesPurchased', {
                              count: invitee.orders_by_package?.reduce((sum, item) => sum + item.count, 0) || 0,
                            })}
                          </Badge>
                          {hasCashbackHistory && (
                            <Badge tone="warning">
                              {t('invitees.totalCashback', { amount: formatMoney(inviteeCashbackTotal) })}
                            </Badge>
                          )}
                          {durationOrders.length > 0 && (
                            <Badge tone="success">
                              {t('invitees.totalDuration', { duration: formatDuration('days', Number(invitee.total_reward_days || 0)) })}
                            </Badge>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        {(invitee.orders_by_package || []).map((item) => (
                          <Badge key={`${invitee.user_id}-${item.package_name}`} tone="neutral">
                            {item.package_name} × {item.count}
                          </Badge>
                        ))}
                      </div>

                      {(invitee.orders || []).length > 0 ? (
                        <div className="space-y-2">
                          <div className="text-sm font-medium text-[var(--a-fg)]">{t('invitees.orderRewardsTitle')}</div>
                          {(invitee.orders || []).map((order) => {
                            const display = order.cashback_display;
                            const isCashback = order.reward_mode === 'cash' && Number(order.reward_amount || 0) > 0;
                            const isDuration = Number(order.reward_days || 0) > 0;
                            const badgeTone = isCashback
                              ? 'warning'
                              : isDuration
                                ? 'success'
                                : display?.kind === 'pending_settlement'
                                  ? 'primary'
                                  : 'neutral';
                            const badgeText = isCashback
                              ? t('invitees.chipCashback', { amount: formatMoney(Number(order.reward_amount || 0)) })
                              : isDuration
                                ? t('invitees.chipDuration', { duration: formatDuration('days', Number(order.reward_days || 0)) })
                                : display?.label || t('invitees.chipNoReward');
                            const detail = display?.detail || (isDuration ? t('invitees.detailDuration') : t('invitees.detailNoReward'));
                            return (
                              <div
                                key={order.order_id}
                                className="invite-order-row flex flex-col gap-2 rounded-lg border border-[var(--a-border)] bg-[var(--a-surface-subtle)] px-4 py-3 text-sm text-[var(--a-fg-muted)] md:flex-row md:items-center md:justify-between"
                              >
                                <div>
                                  <div className="font-medium text-[var(--a-fg)]">{order.package_name}</div>
                                  <div className="text-[var(--a-fg-muted)]">
                                    {t('invitees.orderTime', {
                                      time: order.created_at || '-',
                                      orderIndex: order.reward_order_index ? t('invitees.orderIndex', { order: order.reward_order_index }) : '',
                                    })}
                                  </div>
                                  <div className="mt-1 text-xs text-[var(--a-fg-subtle)]">{detail}</div>
                                </div>
                                <Badge tone={badgeTone}>{badgeText}</Badge>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="rounded-lg bg-[var(--a-surface-subtle)] px-4 py-3 text-sm leading-6 text-[var(--a-fg-muted)]">
                          {t('invitees.noSettleableOrders')}
                        </div>
                      )}
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      <FeedbackPanel />
      {optOutDialog}
    </UserTabShell>
  );
};
