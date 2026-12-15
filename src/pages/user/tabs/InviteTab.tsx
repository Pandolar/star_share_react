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
import { inviteCashbackApi, inviteUserApi, type InviteCashbackOverview } from '../../../services/userApi';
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
    toast.warning('暂无可复制内容');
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
    toast.error('复制失败，请手动复制');
  }
};

export const InviteTab: React.FC = () => {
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
        throw new Error(overviewResponse.msg || '获取邀请总览失败');
      }
      if (recordsResponse.code !== 20000) {
        throw new Error(recordsResponse.msg || '获取邀请记录失败');
      }
      if (cashbackResponse && cashbackResponse.code !== 20000) throw new Error(cashbackResponse.msg || '获取返现信息失败');

      setOverview(overviewResponse.data || null);
      setInvitees(Array.isArray(recordsResponse.data?.invitees) ? recordsResponse.data.invitees : []);
      if (!features.invite_rewards || whiteLabelLoading) {
        setCashbackOverview(null);
      } else if (cashbackResponse?.code === 20000) {
        setCashbackOverview(cashbackResponse.data || null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '获取邀请信息失败');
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
      if (response.code !== 20000) throw new Error(response.msg || '开启返现活动失败');
      setCashbackOverview(response.data || null);
      toast.success(response.msg || '返现活动已开启');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '开启返现活动失败');
    } finally {
      setActivatingCashback(false);
    }
  };

  const optOutCashback = async () => {
    try {
      setOptingOutCashback(true);
      const response = await inviteCashbackApi.optOut();
      if (response.code !== 20000) throw new Error(response.msg || '关闭返现活动失败');
      setCashbackOverview(response.data || null);
      setOptOutConfirmOpen(false);
      toast.success(response.msg || '已关闭本期返现活动');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '关闭返现活动失败');
    } finally {
      setOptingOutCashback(false);
    }
  };

  const withdrawCashback = async () => {
    if (withdrawing) return;
    setWithdrawing(true);
    try {
      const response = await inviteCashbackApi.withdraw();
      if (response.code !== 20000) throw new Error(response.msg || '提现申请失败');
      toast.success(response.msg || '提现申请已提交');
      await refreshCashback();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '提现申请失败');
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
        <Spinner size="lg" label="正在加载邀请数据..." />
      </div>
    );
  }

  if (error) {
    return (
      <Card>
        <CardBody className="flex flex-col items-center gap-4 py-12 text-center">
          <div className="text-danger text-lg font-semibold">邀请信息加载失败</div>
          <div className="text-default-500 text-sm">{error}</div>
          <Button color="primary" onPress={() => fetchInviteData()} startContent={<RefreshCw className="w-4 h-4" />}>
            重试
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
          <ModalHeader>关闭本期返现活动？</ModalHeader>
          <ModalBody className="gap-3 text-sm text-default-700"><p>关闭后，本期后续订单不再计算现金返利，改按普通邀请规则返时长。</p><p>已入账和已提现的返现不受影响；本期关闭后不能重新开启。</p></ModalBody>
          <ModalFooter><Button variant="light" onPress={() => setOptOutConfirmOpen(false)} isDisabled={optingOutCashback}>取消</Button><Button color="warning" isLoading={optingOutCashback} onPress={() => void optOutCashback()}>确认关闭返现</Button></ModalFooter>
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
            <div className="mt-1">活动期间：{new Date(campaign.starts_at).toLocaleDateString('zh-CN')} 至 {new Date(campaign.ends_at).toLocaleDateString('zh-CN')}</div>
            <div className="mt-1">默认返利 {campaign.rule_summary.cashback_rate_percent}%{campaign.rule_summary.min_order_basis_amount > 0 ? `，订单满 ¥${campaign.rule_summary.min_order_basis_amount.toFixed(2)}` : ''}{campaign.rule_summary.max_reward_orders_per_invitee > 0 ? `，每位好友最多 ${campaign.rule_summary.max_reward_orders_per_invitee} 单` : '，不限奖励笔数'}。</div>
            <div className="mt-1">{campaign.rule_summary.invitee_reward_enabled ? `新用户加赠套餐时长 ${campaign.rule_summary.invitee_duration_ratio_percent}%` : '本期未开启新用户时长奖励'}。{campaign.ended_message}</div>
          </div>
        ))}
      </div>
      {historicalCampaignPageCount > 1 && (
        <div className="invite-pager mt-3 flex items-center justify-end gap-2">
          <Button size="sm" variant="flat" isDisabled={historyPage === 0} onPress={() => setHistoryPage(current => current - 1)}>上一页</Button>
          <span className="text-xs text-default-500">{historyPage + 1} / {historicalCampaignPageCount}</span>
          <Button size="sm" variant="flat" isDisabled={historyPage >= historicalCampaignPageCount - 1} onPress={() => setHistoryPage(current => current + 1)}>下一页</Button>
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
              <div className="flex items-center gap-2 text-success font-semibold"><Wallet className="w-4 h-4" />邀请返现活动</div>
              <h2 className="invite-campaign-title mt-2 text-xl font-bold text-default-900">{activeCashbackCampaign.copywriting.headline || '邀请返利账户'}</h2>
            </div>
          </div>
          {cashbackActiveForUser ? (
            <div className="rounded-xl bg-success/10 border border-success/20 p-4 text-sm text-success-700">您已{activeCashbackCampaign.auto_enroll_eligible ? '自动' : ''}参加本期活动，好友完成符合条件的个人现金订阅后，返现将自动计入可提现余额。仅活动期间且参与生效后的订单会返现；此前订单与不符合条件订单仍会在下方按实际结算结果展示。</div>
          ) : cashbackOptedOut ? (
            <div className="rounded-xl bg-primary/10 border border-primary/20 p-4 text-sm text-default-700">您已关闭本期返现活动。本期后续符合条件订单将按普通邀请规则返时长；已入账的返现不受影响。</div>
          ) : (
            <div className="rounded-xl bg-warning/10 border border-warning/20 p-4 text-sm text-default-700 space-y-3"><div className="font-medium text-default-900">{activeCashbackCampaign.auto_enroll_eligible ? '本期活动已自动开放，达到资格后立即生效' : '达到资格后可手动开启本期返现'}</div><div>账号注册：{cashbackEligibility?.account_age_days ?? 0} / {cashbackEligibility?.account_age_required ?? 0} 天</div><div>累计实付：¥{(cashbackEligibility?.cash_paid_amount ?? 0).toFixed(2)} / ¥{(cashbackEligibility?.cash_paid_required ?? 0).toFixed(2)}，或累计套餐：{cashbackEligibility?.package_duration_days ?? 0} / {cashbackEligibility?.package_duration_required ?? 0} 天</div>{cashbackEligibility?.eligible && !activeCashbackCampaign.auto_enroll_eligible && <Button color="success" isLoading={activatingCashback} onPress={activateCashback}>开启本期返现</Button>}</div>
          )}
          {!cashbackActiveForUser && !cashbackOptedOut && cashbackReward && (
            <div className="flex flex-col gap-2 rounded-xl border border-default-200 p-4 text-sm text-default-600 sm:flex-row sm:items-center sm:gap-8">
              <div>邀请人返现比例：<span className="font-semibold text-default-900">{cashbackReward.cashback_rate_percent}%</span></div>
              <div>新用户加赠时长：{cashbackReward.invitee_reward_enabled ? <>套餐时长的 <span className="font-semibold text-default-900">{cashbackReward.invitee_duration_ratio_percent}%</span></> : '本期未开启'}</div>
              {cashbackReward.has_package_specific_rules && <div className="text-xs text-default-400">部分套餐另有专属返现比例，以实际订单结算为准。</div>}
            </div>
          )}
          {cashbackActiveForUser && <div className="invite-cashback-actions flex flex-wrap gap-2"><Button variant="flat" color="primary" startContent={<Copy className="w-4 h-4" />} onPress={() => copyText(cashbackOverview.share_copy, '活动分享文案已复制')}>复制活动分享文案</Button><Button variant="light" color="warning" onPress={() => setOptOutConfirmOpen(true)}>关闭本期返现，改为返时长</Button></div>}
        </> : <div className="rounded-xl bg-default-100 p-4 text-sm text-default-600">当前暂无进行中的返现活动，已获得的返利保留在账户中。</div>}
        <div className="invite-balances grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-xl bg-default-50 p-4"><div className="text-sm text-default-500">可用返利</div><div className="mt-1 text-xl font-bold">¥{cashbackAvailable.toFixed(2)}</div><div className="mt-1 text-xs text-default-400">{cashbackOverview.purchase_credit?.enabled ? '可用于个人套餐抵扣' : cashbackWithdrawal?.enabled ? '可申请提现' : '余额保留，抵扣及提现暂未开放'}</div></div>
          <div className="rounded-xl bg-default-50 p-4"><div className="text-sm text-default-500">冻结中</div><div className="mt-1 text-xl font-bold">¥{(cashbackSummary?.reserved_amount ?? 0).toFixed(2)}</div><div className="mt-1 text-xs text-default-400">提现处理中 ¥{(cashbackSummary?.withdraw_pending_amount ?? 0).toFixed(2)}</div></div>
          <div className="rounded-xl bg-default-50 p-4"><div className="text-sm text-default-500">已使用</div><div className="mt-1 text-xl font-bold">¥{cashbackUsed.toFixed(2)}</div></div>
        </div>
        <div className="flex flex-col gap-3 rounded-xl border border-default-200 p-4 sm:flex-row sm:items-center sm:justify-between"><div className="text-sm text-default-600"><div className="font-medium text-default-900">返现提现</div><div className="mt-1">{cashbackWithdrawal?.notice || '请先在个人中心填写支付宝收款信息。'} 最低提现 ¥{(cashbackWithdrawal?.min_amount ?? 0).toFixed(2)}。</div></div><div className="invite-withdraw-actions flex gap-2 shrink-0"><Button variant="flat" onPress={() => navigate('/user-center?tab=profile', { state: { openEdit: 'payment_info' } })}>设置收款信息</Button><Button color="success" isDisabled={!canWithdraw} onPress={withdrawCashback}>申请提现</Button></div></div>
        {cashbackHistory && (activeCashbackCampaign ? (
          <details className="rounded-xl border border-default-200 p-4">
            <summary className="invite-details-summary cursor-pointer font-medium text-default-900">历史活动（已结束 {historicalCampaigns.length} 场）</summary>
            {cashbackHistory}
          </details>
        ) : (
          <section className="rounded-xl border border-default-200 p-4">
            <h2 className="font-medium text-default-900">历史活动（已结束 {historicalCampaigns.length} 场）</h2>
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
      刷新数据
    </Button>
  );
  const shareCard = (
    <Card className="community-card">
      <CardBody className="community-card-body gap-4 p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 font-semibold text-default-800">
            <LinkIcon className="h-4 w-4 text-primary" />分享给好友
          </h2>
        </div>

        {!inviteEligible ? (
          <div className="rounded-xl bg-warning/10 border border-warning/20 p-4 text-sm text-default-700 leading-7">
            <div className="font-semibold text-default-900 mb-1">暂未开启邀请功能</div>
            <div>{overview?.invite_ineligible_reason || `历史套餐价值满 ${minHistoryPackageValue} 元后才可邀请好友。`}</div>
            <div>当前历史套餐价值：<span className="font-medium text-default-900">{historyPackageValue}</span> 元 / <span className="font-medium text-default-900">{minHistoryPackageValue}</span> 元</div>
          </div>
        ) : (
          <div className="grid gap-3">
            {[
              { label: '邀请链接', value: inviteLink, action: '复制链接' },
              { label: '邀请码', value: inviterCode, action: '复制邀请码' },
            ].map(({ label, value, action }) => (
              <div key={label} className="flex items-center gap-2 sm:gap-4">
                <Input className="min-w-0 flex-1" label={label} value={value} isReadOnly />
                <Button color="primary" variant={value === inviteLink ? 'solid' : 'flat'} className="community-touch invite-copy w-28 shrink-0" onPress={() => copyText(value, `${label}已复制`)} startContent={<Copy className="h-4 w-4" />}>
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
        { label: '邀请人数', value: overview?.invitees_count ?? 0, icon: Users, color: 'text-primary' },
        { label: '奖励订单数', value: overview?.granted_orders_count ?? 0, icon: Sparkles, color: 'text-success' },
        { label: '累计返时长', value: `${overview?.total_duration_days ?? 0} 天`, icon: Calendar, color: 'text-warning' },
        ...(cashbackSummary ? [{ label: '累计返现', value: `¥${cashbackTotal.toFixed(2)}`, icon: Wallet, color: 'text-success' }] : []),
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
          <h2 className="flex items-center gap-2 font-semibold text-default-900"><Info className="h-4 w-4 text-primary" />邀请说明</h2>
          {rewardsEnabled && <Chip size="sm" variant="flat" color={cashbackActiveForUser ? 'success' : 'primary'}>
            {cashbackActiveForUser ? '本期返现已生效' : '普通邀请奖励'}
          </Chip>}
        </div>
        <div className="space-y-1 text-sm leading-6 text-default-600">
          <p>{rewardsEnabled ? '好友通过您的邀请注册并购买符合条件的套餐后，系统会自动结算奖励。' : '本站当前不发放邀请奖励，您仍可邀请好友注册。'}</p>
          <p className="font-medium text-warning-700">新用户的邀请码仅能在注册时填写，无法后补。</p>
        </div>
        {rewardsEnabled && <>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-2xl border border-primary/20 bg-primary/5 p-4 sm:p-5">
              <h3 className="flex items-center gap-2 text-sm font-medium text-default-800"><Gift className="h-4 w-4 text-primary" />我可以获得</h3>
              <p className="my-2 text-xl font-semibold text-primary">
                {inviterPercent ? <><strong className="text-3xl tabular-nums">{inviterPercent}%</strong> {cashReward ? '返现' : '返时长'}</> : packageOverrides ? '按套餐规则奖励' : '暂无邀请奖励'}
              </p>
              <p className="text-sm leading-6 text-default-600">{!inviterPercent && !packageOverrides ? '当前规则不向邀请人发放奖励。' : cashReward ? '按好友符合条件的订单金额计算，返现计入您的返利账户。' : '按好友购买的套餐时长计算，奖励等级不超过您和好友双方可享受的等级。'}</p>
            </div>
            <div className="rounded-2xl border border-success/20 bg-success/5 p-4 sm:p-5">
              <h3 className="flex items-center gap-2 text-sm font-medium text-default-800"><Sparkles className="h-4 w-4 text-success" />好友可以获得</h3>
              <p className="my-2 text-xl font-semibold text-success-700">
                {friendPercent ? <><strong className="text-3xl tabular-nums">{friendPercent}%</strong> 额外时长</> : '暂无额外时长'}
              </p>
              <p className="text-sm leading-6 text-default-600">{friendPercent ? '按所购套餐的时长加赠，好友无需手动领取。' : '好友可正常使用所购套餐，本期不额外加赠时长。'}</p>
            </div>
          </div>
          {packageOverrides && <p className="text-xs leading-5 text-default-500">部分套餐有专属奖励比例。</p>}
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
            <h1 className="text-2xl font-bold text-default-900">邀请好友</h1>
            <p className="mt-1 text-sm text-default-500">分享专属链接，好友注册时会自动带上您的邀请码。</p>
          </div>
        </div>
        {refreshButton}
      </div>

      {invitationExplanation}
      {shareCard}

      {rewardsEnabled && cashbackOverview && (
        <details key={activeCashbackCampaign?.id || 'history'} open={Boolean(activeCashbackCampaign) && !cashbackOptedOut} className="invite-cashback overflow-hidden rounded-xl border border-default-200 bg-content1">
          <summary className="invite-details-summary cursor-pointer px-5 py-4 text-sm font-medium text-default-700">
            邀请返现活动 · {activeCashbackCampaign ? cashbackOptedOut ? '已退出本期' : cashbackActiveForUser ? '已参加' : '进行中' : historicalCampaigns.length ? `已结束 ${historicalCampaigns.length} 场` : '暂无活动'}
            <span className="ml-3 inline-block text-xs text-default-500">可用返利 ¥{cashbackAvailable.toFixed(2)}</span>
          </summary>
          {cashbackCard || <p className="px-5 pb-4 text-sm text-default-500">当前暂无进行中的返现活动。</p>}
        </details>
      )}

      {rewardTotals}
      <Card className="community-card">
        <CardBody className="community-card-body p-6 space-y-4">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div>
              <h2 className="text-lg font-semibold text-default-900">我邀请的好友</h2>
              <p className="text-sm text-default-500 mt-1">展示每笔订单的返现或返时长结果；未返现订单会标明原因。</p>
            </div>
            <Input
              className="w-full md:w-72"
              placeholder="搜索好友标识或套餐名称"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>

          {filteredInvitees.length === 0 ? (
            <div className="py-12 text-center text-default-500 text-sm">{searchTerm.trim() ? '没有匹配的好友或套餐。' : inviteEligible ? '暂无邀请记录，快去复制邀请链接分享给好友吧。' : '暂无邀请记录。'}</div>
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
                          <div className="text-sm text-default-500 mt-1">注册时间：{invitee.created_at || '-'}</div>
                        </div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <Chip color="primary" variant="flat">已购套餐 {invitee.orders_by_package?.reduce((sum, item) => sum + item.count, 0) || 0} 笔</Chip>
                          {hasCashbackHistory && <Chip color="warning" variant="flat">累计返现 ¥{cashbackTotal.toFixed(2)}</Chip>}
                          {durationOrders.length > 0 && <Chip color="success" variant="flat">累计返时长 {Number(invitee.total_reward_days || 0).toFixed(2)} 天</Chip>}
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
                          <div className="text-sm font-medium text-default-700">订单奖励明细</div>
                          {(invitee.orders || []).map((order) => {
                            const display = order.cashback_display;
                            const isCashback = order.reward_mode === 'cash' && Number(order.reward_amount || 0) > 0;
                            const isDuration = Number(order.reward_days || 0) > 0;
                            const chipColor = isCashback ? 'warning' : isDuration ? 'success' : display?.kind === 'pending_settlement' ? 'primary' : 'default';
                            const chipText = isCashback ? `返现 ¥${Number(order.reward_amount || 0).toFixed(2)}` : isDuration ? `返时长 ${Number(order.reward_days || 0).toFixed(2)} 天` : display?.label || '未返现';
                            const detail = display?.detail || (isDuration ? '已按普通邀请规则返时长。' : '本单未产生邀请奖励。');
                            return <div key={order.order_id} className="invite-order-row rounded-lg bg-default-50 px-4 py-3 text-sm text-default-700 flex flex-col md:flex-row md:items-center md:justify-between gap-2"><div><div className="font-medium text-default-900">{order.package_name}</div><div className="text-default-500">订单时间：{order.created_at || '-'}{order.reward_order_index ? ` · 第 ${order.reward_order_index} 单` : ''}</div><div className="mt-1 text-xs text-default-500">{detail}</div></div><Chip color={chipColor} variant="flat">{chipText}</Chip></div>;
                          })}
                        </div>
                      ) : (
                        <div className="rounded-lg bg-default-50 px-4 py-3 text-sm text-default-500 leading-6">该好友尚未完成可结算订单。</div>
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
