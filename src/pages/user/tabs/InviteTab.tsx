import React, { useEffect, useMemo, useState } from 'react';
import { Button, Card, CardBody, Chip, Input, Modal, ModalBody, ModalContent, ModalFooter, ModalHeader, Spinner } from '@heroui/react';
import { motion } from 'framer-motion';
import {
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
import { inviteCashbackApi, inviteUserApi, type InviteCashbackOverview } from '../../../services/userApi';
import { formatDate, formatDuration, formatMoney } from '../../../i18n/format';
import i18n from '../../../i18n';
import { useWhiteLabel } from '../../../contexts/WhiteLabelContext';
import { toast } from '../../../utils/toast';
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
  try {
    await navigator.clipboard.writeText(text);
    toast.success(successMessage);
  } catch (error) {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const copied = document.execCommand('copy');
    document.body.removeChild(textarea);
    if (copied) {
      toast.success(successMessage);
      return;
    }
    toast.error(i18n.t('user-invite:copy.failed'));
  }
};

export const InviteTab: React.FC = () => {
  const { t } = useTranslation('user-invite');
  const isMobile = useIsMobile();
  const [overview, setOverview] = useState<InviteOverviewData | null>(null);
  const [optOutConfirmOpen, setOptOutConfirmOpen] = useState(false);
  const [optingOutCashback, setOptingOutCashback] = useState(false);
  const [withdrawing, setWithdrawing] = useState(false);
  const [cashbackOverview, setCashbackOverview] = useState<InviteCashbackOverview | null>(null);
  const [invitees, setInvitees] = useState<InviteeRecord[]>([]);
  const [loading, setLoading] = useState(true);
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
      } else {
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

      setOverview(overviewResponse.data || null);
      setInvitees(Array.isArray(recordsResponse.data?.invitees) ? recordsResponse.data.invitees : []);
      if (!features.invite_rewards || whiteLabelLoading) {
        setCashbackOverview(null);
      } else if (cashbackResponse?.code === 20000) {
        setCashbackOverview(cashbackResponse.data || null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('errors.invite'));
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
      <div className="flex min-h-[320px] items-center justify-center">
        <Spinner size="lg" label={t('loading')} />
      </div>
    );
  }

  if (error) {
    return (
      <Card>
        <CardBody className="flex flex-col items-center gap-4 py-12 text-center">
          <div className="text-danger text-lg font-semibold">{t('loadFailed')}</div>
          <div className="text-default-500 text-sm">{error}</div>
          <Button color="primary" onPress={() => fetchInviteData()} startContent={<RefreshCw className="w-4 h-4" />}>
            {t('retry')}
          </Button>
        </CardBody>
      </Card>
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
      <Modal isOpen={optOutConfirmOpen} onClose={() => setOptOutConfirmOpen(false)} placement="center">
        <ModalContent>
          <ModalHeader>{t('optOut.title')}</ModalHeader>
          <ModalBody className="gap-3 text-sm text-default-700"><p>{t('optOut.desc1')}</p><p>{t('optOut.desc2')}</p></ModalBody>
          <ModalFooter><Button variant="light" onPress={() => setOptOutConfirmOpen(false)} isDisabled={optingOutCashback}>{t('optOut.cancel')}</Button><Button color="warning" isLoading={optingOutCashback} onPress={() => void optOutCashback()}>{t('optOut.confirm')}</Button></ModalFooter>
        </ModalContent>
      </Modal>
  );

  if (isMobile && overview) return (
    <>
      <MobileInvite overview={overview} invitees={invitees} cashback={rewardsEnabled ? cashbackOverview : null}
        rewardsEnabled={rewardsEnabled} copyText={copyText} refreshing={refreshing} refresh={() => fetchInviteData(true)}
        activating={activatingCashback} activate={activateCashback} optOut={() => setOptOutConfirmOpen(true)}
        withdrawing={withdrawing} withdraw={withdrawCashback} />
      {optOutDialog}
    </>
  );

  const cashbackHistory = historicalCampaigns.length > 0 && (
    <>
      <div className="mt-4 space-y-3">
        {visibleHistoricalCampaigns.map(campaign => (
          <div key={campaign.id} className="rounded-lg bg-default-50 p-3 text-sm text-default-600">
            <div className="font-medium text-default-900">{campaign.name}</div>
            <div className="mt-1">{t('history.period', { start: formatDate(campaign.starts_at), end: formatDate(campaign.ends_at) })}</div>
            <div className="mt-1">{t('history.defaultRule', {
              rate: campaign.rule_summary.cashback_rate_percent,
              minOrder: campaign.rule_summary.min_order_basis_amount > 0 ? t('history.minOrder', { amount: formatMoney(campaign.rule_summary.min_order_basis_amount) }) : '',
              maxOrders: campaign.rule_summary.max_reward_orders_per_invitee > 0
                ? t('history.maxOrders', { value: campaign.rule_summary.max_reward_orders_per_invitee })
                : t('history.unlimitedOrders'),
            })}</div>
            <div className="mt-1">{campaign.rule_summary.invitee_reward_enabled ? t('history.inviteeBonus', { percent: campaign.rule_summary.invitee_duration_ratio_percent }) : t('history.noInviteeBonus')}{campaign.ended_message}</div>
          </div>
        ))}
      </div>
      {historicalCampaignPageCount > 1 && (
        <div className="invite-pager mt-3 flex items-center justify-end gap-2">
          <Button size="sm" variant="flat" isDisabled={historyPage === 0} onPress={() => setHistoryPage(current => current - 1)}>{t('pager.prev')}</Button>
          <span className="text-xs text-default-500">{historyPage + 1} / {historicalCampaignPageCount}</span>
          <Button size="sm" variant="flat" isDisabled={historyPage >= historicalCampaignPageCount - 1} onPress={() => setHistoryPage(current => current + 1)}>{t('pager.next')}</Button>
        </div>
      )}
    </>
  );

  const cashbackCard = rewardsEnabled && cashbackOverview?.config_enabled ? (
    <Card className="rounded-none shadow-none">
      <CardBody className="invite-cashback-body space-y-4 p-4 sm:p-6">
        {activeCashbackCampaign ? <>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <div className="flex items-center gap-2 text-success font-semibold"><Wallet className="w-4 h-4" />{t('cashback.title')}</div>
              <h2 className="invite-campaign-title mt-2 text-xl font-bold text-default-900">{activeCashbackCampaign.copywriting.headline || t('cashback.defaultHeadline')}</h2>
            </div>
          </div>
          {cashbackActiveForUser ? (
            <div className="rounded-xl bg-success/10 border border-success/20 p-4 text-sm text-success-700">{activeCashbackCampaign.auto_enroll_eligible ? t('cashback.joinedAuto') : t('cashback.joinedManual')}</div>
          ) : cashbackOptedOut ? (
            <div className="rounded-xl bg-primary/10 border border-primary/20 p-4 text-sm text-default-700">{t('cashback.optedOut')}</div>
          ) : (
            <div className="rounded-xl bg-warning/10 border border-warning/20 p-4 text-sm text-default-700 space-y-3"><div className="font-medium text-default-900">{activeCashbackCampaign.auto_enroll_eligible ? t('cashback.autoOpenTitle') : t('cashback.manualOpenTitle')}</div><div>{t('cashback.accountAge', { current: cashbackEligibility?.account_age_days ?? 0, required: formatDuration('days', cashbackEligibility?.account_age_required ?? 0) })}</div><div>{t('cashback.paymentAndPackage', { paid: formatMoney(cashbackEligibility?.cash_paid_amount ?? 0), paidRequired: formatMoney(cashbackEligibility?.cash_paid_required ?? 0), current: cashbackEligibility?.package_duration_days ?? 0, requiredDays: formatDuration('days', cashbackEligibility?.package_duration_required ?? 0) })}</div>{cashbackEligibility?.eligible && !activeCashbackCampaign.auto_enroll_eligible && <Button color="success" isLoading={activatingCashback} onPress={activateCashback}>{t('cashback.activate')}</Button>}</div>
          )}
          {!cashbackActiveForUser && !cashbackOptedOut && cashbackReward && (
            <div className="flex flex-col gap-2 rounded-xl border border-default-200 p-4 text-sm text-default-600 sm:flex-row sm:items-center sm:gap-8">
              <div>{t('cashback.inviterRate')}<span className="font-semibold text-default-900">{cashbackReward.cashback_rate_percent}%</span></div>
              <div>{t('cashback.inviteeBonusLabel')}{cashbackReward.invitee_reward_enabled ? <Trans i18nKey="cashback.inviteeBonusRatio" ns="user-invite" values={{ percent: cashbackReward.invitee_duration_ratio_percent }} components={{ b: <span className="font-semibold text-default-900" /> }} /> : t('cashback.notEnabled')}</div>
              {cashbackReward.has_package_specific_rules && <div className="text-xs text-default-400">{t('cashback.packageRulesNote')}</div>}
            </div>
          )}
          {cashbackActiveForUser && <div className="invite-cashback-actions flex flex-wrap gap-2"><Button variant="flat" color="primary" startContent={<Copy className="w-4 h-4" />} onPress={() => copyText(cashbackOverview.share_copy, t('cashback.shareCopied'))}>{t('cashback.copyShare')}</Button><Button variant="light" color="warning" onPress={() => setOptOutConfirmOpen(true)}>{t('cashback.optOutButton')}</Button></div>}
        </> : <div className="rounded-xl bg-default-100 p-4 text-sm text-default-600">{t('cashback.noActive')}</div>}
        <div className="invite-balances grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-xl bg-default-50 p-4"><div className="text-sm text-default-500">{t('cashback.available')}</div><div className="mt-1 text-xl font-bold">{formatMoney(cashbackAvailable)}</div><div className="mt-1 text-xs text-default-400">{cashbackOverview.purchase_credit?.enabled ? t('cashback.availableForCredit') : cashbackWithdrawal?.enabled ? t('cashback.availableForWithdraw') : t('cashback.availableRetained')}</div></div>
          <div className="rounded-xl bg-default-50 p-4"><div className="text-sm text-default-500">{t('cashback.reservedLabel')}</div><div className="mt-1 text-xl font-bold">{formatMoney(cashbackSummary?.reserved_amount ?? 0)}</div><div className="mt-1 text-xs text-default-400">{t('cashback.withdrawPendingAmount', { amount: formatMoney(cashbackSummary?.withdraw_pending_amount ?? 0) })}</div></div>
          <div className="rounded-xl bg-default-50 p-4"><div className="text-sm text-default-500">{t('cashback.usedLabel')}</div><div className="mt-1 text-xl font-bold">{formatMoney(cashbackUsed)}</div></div>
        </div>
        <div className="flex flex-col gap-3 rounded-xl border border-default-200 p-4 sm:flex-row sm:items-center sm:justify-between"><div className="text-sm text-default-600"><div className="font-medium text-default-900">{t('cashback.withdrawalTitle')}</div><div className="mt-1">{cashbackWithdrawal?.notice || t('cashback.alipayFallback')} {t('cashback.minWithdrawal', { amount: formatMoney(cashbackWithdrawal?.min_amount ?? 0) })}</div></div><div className="invite-withdraw-actions flex gap-2 shrink-0"><Button variant="flat" onPress={() => navigate('/user-center?tab=profile', { state: { openEdit: 'payment_info' } })}>{t('cashback.setPaymentInfo')}</Button><Button color="success" isDisabled={!canWithdraw} onPress={withdrawCashback}>{t('cashback.withdraw')}</Button></div></div>
        {cashbackHistory && (activeCashbackCampaign ? (
          <details className="rounded-xl border border-default-200 p-4">
            <summary className="invite-details-summary cursor-pointer font-medium text-default-900">{t('cashback.historyTitle', { total: historicalCampaigns.length })}</summary>
            {cashbackHistory}
          </details>
        ) : (
          <section className="rounded-xl border border-default-200 p-4">
            <h2 className="font-medium text-default-900">{t('cashback.historyTitle', { total: historicalCampaigns.length })}</h2>
            {cashbackHistory}
          </section>
        ))}
      </CardBody>
    </Card>
  ) : null;

  const refreshButton = (
      <Button
        className="community-touch"
        color="primary"
        variant="flat"
        isLoading={refreshing}
        startContent={!refreshing ? <RefreshCw className="w-4 h-4" /> : undefined}
        onPress={() => fetchInviteData(true)}
      >
        {t('refresh')}
      </Button>
  );
  const shareCard = (
    <Card className="community-card">
      <CardBody className="community-card-body gap-4 p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 font-semibold text-default-800">
            <LinkIcon className="h-4 w-4 text-primary" />{t('shareCard.title')}
          </h2>
        </div>

        {!inviteEligible ? (
          <div className="rounded-xl bg-warning/10 border border-warning/20 p-4 text-sm text-default-700 leading-7">
            <div className="font-semibold text-default-900 mb-1">{t('shareCard.notEligibleTitle')}</div>
            <div>{overview?.invite_ineligible_reason || t('shareCard.ineligibleReason', { amount: minHistoryPackageValue })}</div>
            <div><Trans i18nKey="shareCard.historyValue" ns="user-invite" values={{ current: historyPackageValue, required: minHistoryPackageValue }} components={{ b: <span className="font-medium text-default-900" /> }} /></div>
          </div>
        ) : (
          <div className="grid gap-3">
            {[
              { label: t('shareCard.linkLabel'), value: inviteLink, action: t('shareCard.copyLink') },
              { label: t('shareCard.codeLabel'), value: inviterCode, action: t('shareCard.copyCode') },
            ].map(({ label, value, action }) => (
              <div key={label} className="flex items-center gap-2 sm:gap-4">
                <Input className="min-w-0 flex-1" label={label} value={value} isReadOnly />
                <Button color="primary" variant={value === inviteLink ? 'solid' : 'flat'} className="community-touch invite-copy w-28 shrink-0" onPress={() => copyText(value, t('shareCard.copied', { label }))} startContent={<Copy className="h-4 w-4" />}>
                  {action}
                </Button>
              </div>
            ))}
          </div>
        )}
      </CardBody>
    </Card>
  );
  const rewardTotals = (
    <div className={`invite-totals grid grid-cols-2 gap-3 ${cashbackSummary ? 'lg:grid-cols-4' : 'sm:grid-cols-3'}`}>
      {[
        { label: t('stats.invitees'), value: overview?.invitees_count ?? 0, icon: Users, color: 'text-primary' },
        { label: t('stats.rewardedOrders'), value: overview?.granted_orders_count ?? 0, icon: Sparkles, color: 'text-success' },
        { label: t('stats.totalDuration'), value: formatDuration('days', overview?.total_duration_days ?? 0), icon: Calendar, color: 'text-warning' },
        ...(cashbackSummary ? [{ label: t('stats.totalCashback'), value: formatMoney(cashbackTotal), icon: Wallet, color: 'text-success' }] : []),
      ].map(({ label, value, icon: Icon, color }) => (
        <Card key={label} className="community-card">
          <CardBody className="community-card-body gap-2 p-4 sm:p-5">
            <div className="flex items-center gap-2 text-sm text-default-500"><Icon className={`h-4 w-4 ${color}`} />{label}</div>
            <div className="text-xl font-bold tabular-nums text-default-900 sm:text-2xl">{value}</div>
          </CardBody>
        </Card>
      ))}
    </div>
  );
  const invitationExplanation = (
    <Card className="community-card invite-explanation">
      <CardBody className="community-card-body gap-4 p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 font-semibold text-default-900"><Info className="h-4 w-4 text-primary" />{t('explanation.title')}</h2>
          {rewardsEnabled && <Chip size="sm" variant="flat" color={cashbackActiveForUser ? 'success' : 'primary'}>
            {cashbackActiveForUser ? t('explanation.cashbackActive') : t('explanation.standardReward')}
          </Chip>}
        </div>
        <div className="space-y-1 text-sm leading-6 text-default-600">
          <p>{rewardsEnabled ? t('explanation.descWithRewards') : t('explanation.descNoRewards')}</p>
          <p className="font-medium text-warning-700">{t('explanation.codeHint')}</p>
        </div>
        {rewardsEnabled && <>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-2xl border border-primary/20 bg-primary/5 p-4 sm:p-5">
              <h3 className="flex items-center gap-2 text-sm font-medium text-default-800"><Gift className="h-4 w-4 text-primary" />{t('explanation.youGet')}</h3>
              <p className="my-2 text-xl font-semibold text-primary">
                {inviterPercent ? <><strong className="text-3xl tabular-nums">{inviterPercent}%</strong> {cashReward ? t('explanation.cashback') : t('explanation.duration')}</> : packageOverrides ? t('explanation.perPackage') : t('explanation.noReward')}
              </p>
              <p className="text-sm leading-6 text-default-600">{!inviterPercent && !packageOverrides ? t('explanation.noInviterRewardDesc') : cashReward ? t('explanation.cashbackDesc') : t('explanation.durationDesc')}</p>
            </div>
            <div className="rounded-2xl border border-success/20 bg-success/5 p-4 sm:p-5">
              <h3 className="flex items-center gap-2 text-sm font-medium text-default-800"><Sparkles className="h-4 w-4 text-success" />{t('explanation.friendGets')}</h3>
              <p className="my-2 text-xl font-semibold text-success-700">
                {friendPercent ? <><strong className="text-3xl tabular-nums">{friendPercent}%</strong> {t('explanation.extraDuration')}</> : t('explanation.noExtraDuration')}
              </p>
              <p className="text-sm leading-6 text-default-600">{friendPercent ? t('explanation.friendDurationDesc') : t('explanation.friendNoExtraDesc')}</p>
            </div>
          </div>
          {packageOverrides && <p className="text-xs leading-5 text-default-500">{t('explanation.packageOverrides')}</p>}
        </>}
      </CardBody>
    </Card>
  );

  return (
    <motion.div initial={false} animate={{ opacity: 1 }} className="space-y-6">
      <div className="community-desktop-heading flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center">
            <Gift className="w-5 h-5 text-primary" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-default-900">{t('header.title')}</h1>
            <p className="mt-1 text-sm text-default-500">{t('header.subtitle')}</p>
          </div>
        </div>
        {refreshButton}
      </div>

      {invitationExplanation}
      {shareCard}

      {rewardsEnabled && cashbackOverview && (
        <details key={activeCashbackCampaign?.id || 'history'} open={Boolean(activeCashbackCampaign) && !cashbackOptedOut} className="invite-cashback overflow-hidden rounded-xl border border-default-200 bg-content1">
          <summary className="invite-details-summary cursor-pointer px-5 py-4 text-sm font-medium text-default-700">
            {t('cashbackStatus.title')} · {activeCashbackCampaign ? cashbackOptedOut ? t('cashbackStatus.optedOut') : cashbackActiveForUser ? t('cashbackStatus.joined') : t('cashbackStatus.ongoing') : historicalCampaigns.length ? t('cashbackStatus.ended', { total: historicalCampaigns.length }) : t('cashbackStatus.none')}
            <span className="ml-3 inline-block text-xs text-default-500">{t('cashbackStatus.available', { amount: formatMoney(cashbackAvailable) })}</span>
          </summary>
          {cashbackCard || <p className="px-5 pb-4 text-sm text-default-500">{t('cashbackStatus.noActive')}</p>}
        </details>
      )}

      {rewardTotals}
      <Card className="community-card">
        <CardBody className="community-card-body p-6 space-y-4">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div>
              <h2 className="text-lg font-semibold text-default-900">{t('invitees.title')}</h2>
              <p className="text-sm text-default-500 mt-1">{t('invitees.subtitle')}</p>
            </div>
            <Input
              className="w-full md:w-72"
              placeholder={t('invitees.searchPlaceholder')}
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>

          {filteredInvitees.length === 0 ? (
            <div className="py-12 text-center text-default-500 text-sm">{searchTerm.trim() ? t('invitees.emptySearch') : inviteEligible ? t('invitees.emptyEligible') : t('invitees.empty')}</div>
          ) : (
            <div className="space-y-4">
              {filteredInvitees.map((invitee) => {
                const durationOrders = (invitee.orders || []).filter((order) => Number(order.reward_days || 0) > 0);
                const cashbackOrders = (invitee.orders || []).filter((order) => order.reward_mode === 'cash' && Number(order.reward_amount || 0) > 0);
                const cashbackTotal = Number(invitee.total_reward_amount || 0);
                const hasCashbackHistory = cashbackOrders.length > 0;
                return (
                  <Card key={invitee.user_id} className="border border-default-100 shadow-sm">
                    <CardBody className="invite-record-body p-5 space-y-4">
                      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
                        <div>
                          <div className="text-base font-semibold text-default-900">{invitee.masked}</div>
                          <div className="text-sm text-default-500 mt-1">{t('invitees.registeredAt', { time: invitee.created_at || '-' })}</div>
                        </div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <Chip color="primary" variant="flat">{t('invitees.packagesPurchased', { count: invitee.orders_by_package?.reduce((sum, item) => sum + item.count, 0) || 0 })}</Chip>
                          {hasCashbackHistory && <Chip color="warning" variant="flat">{t('invitees.totalCashback', { amount: formatMoney(cashbackTotal) })}</Chip>}
                          {durationOrders.length > 0 && <Chip color="success" variant="flat">{t('invitees.totalDuration', { duration: formatDuration('days', Number(invitee.total_reward_days || 0)) })}</Chip>}
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        {(invitee.orders_by_package || []).map((item) => (
                          <Chip key={`${invitee.user_id}-${item.package_name}`} variant="bordered" size="sm">
                            {item.package_name} × {item.count}
                          </Chip>
                        ))}
                      </div>

                      {(invitee.orders || []).length > 0 ? (
                        <div className="space-y-2">
                          <div className="text-sm font-medium text-default-700">{t('invitees.orderRewardsTitle')}</div>
                          {(invitee.orders || []).map((order) => {
                            const display = order.cashback_display;
                            const isCashback = order.reward_mode === 'cash' && Number(order.reward_amount || 0) > 0;
                            const isDuration = Number(order.reward_days || 0) > 0;
                            const chipColor = isCashback ? 'warning' : isDuration ? 'success' : display?.kind === 'pending_settlement' ? 'primary' : 'default';
                            const chipText = isCashback ? t('invitees.chipCashback', { amount: formatMoney(Number(order.reward_amount || 0)) }) : isDuration ? t('invitees.chipDuration', { duration: formatDuration('days', Number(order.reward_days || 0)) }) : display?.label || t('invitees.chipNoReward');
                            const detail = display?.detail || (isDuration ? t('invitees.detailDuration') : t('invitees.detailNoReward'));
                            return <div key={order.order_id} className="invite-order-row rounded-lg bg-default-50 px-4 py-3 text-sm text-default-700 flex flex-col md:flex-row md:items-center md:justify-between gap-2"><div><div className="font-medium text-default-900">{order.package_name}</div><div className="text-default-500">{t('invitees.orderTime', { time: order.created_at || '-', orderIndex: order.reward_order_index ? t('invitees.orderIndex', { order: order.reward_order_index }) : '' })}</div><div className="mt-1 text-xs text-default-500">{detail}</div></div><Chip color={chipColor} variant="flat">{chipText}</Chip></div>;
                          })}
                        </div>
                      ) : (
                        <div className="rounded-lg bg-default-50 px-4 py-3 text-sm text-default-500 leading-6">{t('invitees.noSettleableOrders')}</div>
                      )}
                    </CardBody>
                  </Card>
                );
              })}
            </div>
          )}
        </CardBody>
      </Card>
      <FeedbackPanel />
      {optOutDialog}
    </motion.div>
  );
};
