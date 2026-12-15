import { useState } from 'react';
import { Button, Modal, ModalBody, ModalContent, ModalHeader } from '@heroui/react';
import { RefreshCw } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useWhiteLabel } from '../../../contexts/WhiteLabelContext';
import type { InviteCashbackOverview } from '../../../services/userApi';
import type { InviteeRecord, InviteOverviewData } from './InviteTab';
import InviteShare from './InviteShare';
import MobileInviteRecords from './MobileInviteRecords';

interface Props {
  overview: InviteOverviewData;
  invitees: InviteeRecord[];
  cashback: InviteCashbackOverview | null;
  rewardsEnabled: boolean;
  copyText: (text: string, success: string) => Promise<void>;
  refreshing: boolean;
  refresh: () => Promise<void>;
  activating: boolean;
  activate: () => Promise<void>;
  optOut: () => void;
  withdrawing: boolean;
  withdraw: () => Promise<void>;
}

function RewardAccount({ overview, cashback, activate, activating, optOut, withdraw, withdrawing }: Props) {
  const navigate = useNavigate();
  const { features } = useWhiteLabel();
  if (!cashback?.config_enabled) return null;
  const { active_campaign: campaign, eligibility, enrollment, cashback_summary: balance, withdrawal, historical_campaigns: history } = cashback;
  const joined = enrollment?.status === 'active';
  const optedOut = enrollment?.status === 'opted_out';
  const available = balance.available_amount;
  const gap = Math.max(0, withdrawal.min_amount - available);
  const complete = overview.withdraw_account?.complete;
  return <>
    {campaign && !joined && <section className="center-panel space-y-2 p-4 text-sm">
      <h2 className="text-base font-semibold">{campaign.copywriting.headline || campaign.name}</h2>
      {optedOut ? <p>已退出本期活动，已获返现不受影响。后续按普通邀请规则结算。</p> : <>
        <p>活动至 {campaign.ends_at.replace('T', ' ').slice(0, 16)}，{campaign.auto_enroll_eligible ? '满足条件后自动参加' : '满足条件后可手动参加'}。</p>
        {eligibility && <div className="space-y-1 text-default-600">
          <p>注册 {eligibility.account_age_days} / {eligibility.account_age_required} 天</p>
          <p>实付 ¥{eligibility.cash_paid_amount} / ¥{eligibility.cash_paid_required}，或套餐 {eligibility.package_duration_days} / {eligibility.package_duration_required} 天</p>
        </div>}
        {cashback.campaign_reward_summary && <p>{cashback.campaign_reward_summary.has_package_specific_rules ? '返现比例按实际套餐确定' : `参加后，符合条件的订单返现 ${cashback.campaign_reward_summary.cashback_rate_percent}%`}</p>}
        {!campaign.auto_enroll_eligible && eligibility?.eligible && <Button color="primary" className="h-11" isLoading={activating} onPress={activate}>参加返现活动</Button>}
      </>}
    </section>}
    <section className="center-panel space-y-3 p-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>可用返现余额<strong className="block text-2xl tabular-nums">¥{available.toFixed(2)}</strong></div>
        {withdrawal.enabled && complete && <Button className="h-11" variant="flat" color="primary" isLoading={withdrawing} isDisabled={available <= 0 || gap > 0} onPress={withdraw}>申请提现</Button>}
      </div>
      {withdrawal.enabled && gap > 0 && <p>还差 ¥{gap.toFixed(2)} 达到提现门槛（¥{withdrawal.min_amount.toFixed(2)}）</p>}
      {withdrawal.notice && <p className="text-xs text-default-500">{withdrawal.notice}</p>}
      <div className="flex flex-wrap gap-2">
        {withdrawal.enabled && <Button className="h-11" variant="flat" onPress={() => navigate('?tab=account&openEdit=payment_info', { state: { fromCenter: 'invite' } })}>{complete ? '查看收款资料' : '设置收款信息'}</Button>}
        {cashback.purchase_credit?.enabled && features.cashback_credit && features.online_purchase && <Button className="h-11" color="primary" variant="flat" onPress={() => navigate('?tab=subscription', { replace: true })}>购买套餐时抵扣</Button>}
      </div>
      <details className="border-t border-default-100">
        <summary className="cursor-pointer pt-3 font-medium">返现收支明细</summary>
        <dl className="mt-3 grid grid-cols-[1fr_auto] gap-2 tabular-nums">
          <dt>冻结中</dt><dd>¥{(balance.reserved_amount ?? 0).toFixed(2)}</dd>
          <dt>提现处理中</dt><dd>¥{balance.withdraw_pending_amount.toFixed(2)}</dd>
          <dt>已提现</dt><dd>¥{balance.withdraw_done_amount.toFixed(2)}</dd>
          <dt>已抵扣套餐</dt><dd>¥{(balance.purchase_consumed_amount ?? 0).toFixed(2)}</dd>
        </dl>
        {joined && <Button variant="light" className="mt-2 h-11" color="warning" onPress={optOut}>退出本期返现活动</Button>}
      </details>
    </section>
    {history.length > 0 && <details className="center-panel p-4 text-sm">
      <summary className="cursor-pointer font-semibold">历史活动（{history.length}）</summary>
      {history.map(item => <div className="mt-3 space-y-1 border-t border-default-100 pt-3" key={item.id}>
        <strong>{item.name}</strong><p>{item.starts_at.slice(0, 10)} 至 {item.ends_at.slice(0, 10)}</p>
        <p>默认返现 {item.rule_summary.cashback_rate_percent}% · 最低计奖金额 ¥{item.rule_summary.min_order_basis_amount} · 每人{item.rule_summary.max_reward_orders_per_invitee ? `限 ${item.rule_summary.max_reward_orders_per_invitee} 单` : '不限笔数'}</p>
        {item.rule_summary.invitee_reward_enabled && <p>新用户加赠 {item.rule_summary.invitee_duration_ratio_percent}% 时长</p>}
        <p>{item.ended_message}</p>
      </div>)}
    </details>}
  </>;
}

export default function MobileInvite(props: Props) {
  const { overview, invitees, cashback, copyText, rewardsEnabled } = props;
  const { features } = useWhiteLabel();
  const navigate = useNavigate();
  const [rulesOpen, setRulesOpen] = useState(false);
  const { invite_eligible: eligible, invite_link: link, inviter_code: code, history_package_value: value, min_history_package_value: threshold } = overview;
  const campaign = cashback?.enrollment?.status === 'active' ? cashback.active_campaign : null;
  const offer = campaign ? cashback?.campaign_reward_summary : null;
  const policy = rewardsEnabled && !campaign ? overview.reward_policy_summary : null;
  const cash = !!campaign || policy?.reward_mode === 'cash';
  const mine = offer?.cashback_rate_percent ?? policy?.reward_ratio_percent ?? 0;
  const friend = offer ? (offer.invitee_reward_enabled ? offer.invitee_duration_ratio_percent : 0) : policy?.invitee_reward_ratio_percent ?? 0;
  const varied = offer?.has_package_specific_rules || policy?.has_package_specific_rules;
  const hasReward = rewardsEnabled && (varied || mine > 0 || friend > 0);
  const title = !eligible ? '开通邀请资格' : !hasReward ? '邀请好友一起使用' : campaign?.copywriting.headline || (varied ? '邀请好友，享套餐奖励' : mine && friend ? '邀请好友，双方享好礼' : !mine ? '邀请好友，送好友时长' : cash ? '邀请好友，获得消费返现' : '邀请好友，赚取套餐时长');
  const balance = cashback?.cashback_summary;
  const totalCash = balance ? balance.available_amount + (balance.reserved_amount ?? 0) + (balance.purchase_consumed_amount ?? 0) + balance.withdraw_done_amount : 0;
  const stats = [
    ['邀请人数', overview.invitees_count], ['奖励订单', overview.granted_orders_count],
    ...(!cash || overview.total_duration_days > 0 ? [['累计返时长', `${overview.total_duration_days} 天`]] : []),
    ...(cash || totalCash > 0 ? [['累计返现', `¥${totalCash.toFixed(2)}`]] : []),
  ];
  return <div className="space-y-4">
    <header className="flex items-center justify-between gap-2">
      <h1 className="text-xl font-bold">邀请好友</h1>
      <button type="button" className="min-h-11 text-sm font-medium text-primary" onClick={() => setRulesOpen(true)}>奖励规则 ›</button>
    </header>
    <section className="space-y-4 rounded-2xl border border-primary-100 bg-primary-50 p-4 text-center">
      <h2 className="text-lg font-bold text-primary-900">{title}</h2>
      {!eligible ? <div className="space-y-3 text-sm">
        <p>{overview.invite_ineligible_reason || '暂未达到邀请条件'}</p>
        {threshold > value && <><progress className="block h-2 w-full accent-primary" value={value} max={threshold} />
          <p>历史套餐价值 ¥{value} / ¥{threshold}，还差 ¥{(threshold - value).toFixed(2)}</p></>}
        {features.online_purchase && <Button color="primary" onPress={() => navigate('?tab=subscription', { replace: true })}>查看套餐</Button>}
      </div> : <>
        {!hasReward ? <p className="text-sm text-default-600">好友可通过链接注册，当前不发放邀请奖励。</p>
          : varied ? <p className="text-sm">不同套餐奖励不同，以好友实际购买的套餐为准。</p>
          : <div className="flex justify-evenly divide-x divide-primary-200 text-sm">
            {mine > 0 && <div className="flex-1">我可获得<strong className="block text-lg text-primary-700">{mine}% {cash ? '返现' : '时长'}</strong></div>}
            {friend > 0 && <div className="flex-1">好友可获得<strong className="block text-lg text-primary-700">{friend}% 时长</strong></div>}
          </div>}
        {code && /^https?:\/\//i.test(link) ? <InviteShare link={link} code={code} copyText={copyText} /> : <p className="text-sm">暂未获取到邀请链接，请刷新重试。</p>}
      </>}
    </section>
    <section className="center-panel px-3 pb-4 pt-1">
      <div className="mb-2 flex items-center justify-between"><h2 className="font-semibold">我的邀请成果</h2>
        <Button isIconOnly variant="light" className="h-11 w-11" aria-label="刷新邀请数据" isLoading={props.refreshing} onPress={props.refresh}><RefreshCw size={16} /></Button>
      </div>
      <dl className={`grid gap-y-3 text-center ${stats.length === 4 ? 'grid-cols-2' : 'grid-cols-3'}`}>
        {stats.map(([label, amount]) => <div key={label} className="flex flex-col-reverse gap-1"><dt className="text-xs text-default-500">{label}</dt><dd className="text-lg font-semibold tabular-nums">{amount}</dd></div>)}
      </dl>
    </section>
    <RewardAccount {...props} />
    <MobileInviteRecords invitees={invitees} eligible={eligible} />
    <Modal isOpen={rulesOpen} onClose={() => setRulesOpen(false)} placement="bottom" scrollBehavior="inside">
      <ModalContent>
        <ModalHeader>奖励规则</ModalHeader>
        <ModalBody className="space-y-2 pb-8 text-sm leading-6">
          <p>好友通过专属链接注册，或在注册时填写邀请码。注册后无法补填。</p>
          {!hasReward ? <p>当前没有邀请奖励。</p> : <>
            <p>好友购买符合条件的套餐后自动结算。{varied ? '不同套餐可能有专属规则，不适用统一奖励比例。' : <>
              {mine > 0 && `你可获得${cash ? '符合条件的订单金额' : '好友所购时长'}的 ${mine}% 作为${cash ? '返现' : '时长奖励'}。`}
              {friend > 0 && `好友额外获得所购时长的 ${friend}%。`}
            </>}</p>
            {campaign && <p>已参加「{campaign.name}」。仅计参与生效后、活动期间的符合条件订单。活动截止：{campaign.ends_at.replace('T', ' ').slice(0, 16)}。</p>}
            {!!policy?.min_reward_duration_days && <p>参与奖励的套餐至少需要 {policy.min_reward_duration_days} 天。</p>}
            {!varied && !cash && mine > 0 && (policy?.min_reward_duration_days ?? 0) <= 30 && <p>例如，好友购买符合条件的 30 天套餐，你可获 {Number((30 * mine / 100).toFixed(2))} 天奖励。</p>}
            <p>点击邀请记录中的好友，可查看每笔订单的奖励及未计奖原因。</p>
          </>}
        </ModalBody>
      </ModalContent>
    </Modal>
  </div>;
}
