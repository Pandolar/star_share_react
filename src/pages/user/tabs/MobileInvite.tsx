import { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Button,
  Dialog,
  DialogBody,
  DialogContent,
  DialogHeader,
  DialogTitle,
  RollingNumber,
} from '../../../admin/ui';
import { useWhiteLabel } from '../../../contexts/WhiteLabelContext';
import { formatDate, formatDateTime, formatDuration, formatMoney } from '../../../i18n/format';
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
  const { t } = useTranslation('user-invite');
  const navigate = useNavigate();
  const { features } = useWhiteLabel();
  if (!cashback?.config_enabled) return null;
  const { active_campaign: campaign, eligibility, enrollment, cashback_summary: balance, withdrawal, historical_campaigns: history } = cashback;
  const joined = enrollment?.status === 'active';
  const optedOut = enrollment?.status === 'opted_out';
  const available = balance.available_amount;
  const gap = Math.max(0, withdrawal.min_amount - available);
  const complete = overview.withdraw_account?.complete;
  return (
    <>
      {campaign && !joined && (
        <section className="center-panel space-y-2 p-4 text-sm text-[var(--a-fg)]">
          <h2 className="text-base font-semibold text-[var(--a-fg)]">{campaign.copywriting.headline || campaign.name}</h2>
          {optedOut ? (
            <p className="text-[var(--a-fg-muted)]">{t('mobile.optedOutNote')}</p>
          ) : (
            <>
              <p className="text-[var(--a-fg-muted)]">
                {campaign.auto_enroll_eligible
                  ? t('mobile.campaignEndsAuto', { end: formatDateTime(campaign.ends_at) })
                  : t('mobile.campaignEndsManual', { end: formatDateTime(campaign.ends_at) })}
              </p>
              {eligibility && (
                <div className="space-y-1 text-[var(--a-fg-muted)]">
                  <p>{t('mobile.accountAge', { current: eligibility.account_age_days, required: formatDuration('days', eligibility.account_age_required) })}</p>
                  <p>
                    {t('mobile.paymentAndPackage', {
                      paid: formatMoney(eligibility.cash_paid_amount),
                      required: formatMoney(eligibility.cash_paid_required),
                      current: eligibility.package_duration_days,
                      requiredDays: formatDuration('days', eligibility.package_duration_required),
                    })}
                  </p>
                </div>
              )}
              {cashback.campaign_reward_summary && (
                <p className="text-[var(--a-fg-muted)]">
                  {cashback.campaign_reward_summary.has_package_specific_rules
                    ? t('mobile.perPackageRate')
                    : t('mobile.afterJoinRate', { percent: cashback.campaign_reward_summary.cashback_rate_percent })}
                </p>
              )}
              {!campaign.auto_enroll_eligible && eligibility?.eligible && (
                <Button variant="primary" className="h-11" loading={activating} onClick={activate}>
                  {t('mobile.joinCampaign')}
                </Button>
              )}
            </>
          )}
        </section>
      )}

      <section className="center-panel space-y-3 p-4 text-sm text-[var(--a-fg)]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="text-[var(--a-fg-muted)]">{t('mobile.availableBalance')}</span>
            <strong className="block text-2xl tabular-nums text-[var(--a-fg)]">{formatMoney(available)}</strong>
          </div>
          {withdrawal.enabled && complete && (
            <Button
              className="h-11"
              variant="secondary"
              loading={withdrawing}
              disabled={available <= 0 || gap > 0}
              onClick={withdraw}
            >
              {t('mobile.withdraw')}
            </Button>
          )}
        </div>
        {withdrawal.enabled && gap > 0 && (
          <p className="text-[var(--a-fg-muted)]">
            {t('mobile.withdrawGap', { gap: formatMoney(gap), min: formatMoney(withdrawal.min_amount) })}
          </p>
        )}
        {withdrawal.notice && <p className="text-xs text-[var(--a-fg-muted)]">{withdrawal.notice}</p>}
        <div className="flex flex-wrap gap-2">
          {withdrawal.enabled && (
            <Button
              className="h-11"
              variant="secondary"
              onClick={() => navigate('?tab=account&openEdit=payment_info', { state: { fromCenter: 'invite' } })}
            >
              {complete ? t('mobile.viewPaymentInfo') : t('mobile.setPaymentInfo')}
            </Button>
          )}
          {cashback.purchase_credit?.enabled && features.cashback_credit && features.online_purchase && (
            <Button
              className="h-11"
              variant="primary"
              onClick={() => navigate('?tab=subscription', { replace: true })}
            >
              {t('mobile.useForPurchase')}
            </Button>
          )}
        </div>
        <details className="border-t border-[var(--a-border)]">
          <summary className="cursor-pointer pt-3 font-medium text-[var(--a-fg)]">{t('mobile.cashbackDetails')}</summary>
          <dl className="mt-3 grid grid-cols-[1fr_auto] gap-2 tabular-nums text-[var(--a-fg-muted)]">
            <dt>{t('cashback.reservedLabel')}</dt>
            <dd className="text-[var(--a-fg)]">{formatMoney(balance.reserved_amount ?? 0)}</dd>
            <dt>{t('cashback.withdrawPendingLabel')}</dt>
            <dd className="text-[var(--a-fg)]">{formatMoney(balance.withdraw_pending_amount)}</dd>
            <dt>{t('cashback.withdrawnLabel')}</dt>
            <dd className="text-[var(--a-fg)]">{formatMoney(balance.withdraw_done_amount)}</dd>
            <dt>{t('cashback.usedForPurchaseLabel')}</dt>
            <dd className="text-[var(--a-fg)]">{formatMoney(balance.purchase_consumed_amount ?? 0)}</dd>
          </dl>
          {joined && (
            <Button variant="warningSoft" className="mt-2 h-11" onClick={optOut}>
              {t('mobile.optOut')}
            </Button>
          )}
        </details>
      </section>

      {history.length > 0 && (
        <details className="center-panel p-4 text-sm text-[var(--a-fg)]">
          <summary className="cursor-pointer font-semibold text-[var(--a-fg)]">
            {t('mobile.historyTitle', { total: history.length })}
          </summary>
          {history.map(item => (
            <div className="mt-3 space-y-1 border-t border-[var(--a-border)] pt-3 text-[var(--a-fg-muted)]" key={item.id}>
              <strong className="text-[var(--a-fg)]">{item.name}</strong>
              <p>{t('mobile.historyPeriod', { start: formatDate(item.starts_at), end: formatDate(item.ends_at) })}</p>
              <p>
                {t('mobile.historyRule', {
                  percent: item.rule_summary.cashback_rate_percent,
                  amount: formatMoney(item.rule_summary.min_order_basis_amount),
                  limit: item.rule_summary.max_reward_orders_per_invitee
                    ? t('mobile.orderLimit', { count: item.rule_summary.max_reward_orders_per_invitee })
                    : t('mobile.orderUnlimited'),
                })}
              </p>
              {item.rule_summary.invitee_reward_enabled && (
                <p>{t('mobile.historyInviteeBonus', { percent: item.rule_summary.invitee_duration_ratio_percent })}</p>
              )}
              <p>{item.ended_message}</p>
            </div>
          ))}
        </details>
      )}
    </>
  );
}

export default function MobileInvite(props: Props) {
  const { t } = useTranslation('user-invite');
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
  const title = !eligible
    ? t('mobile.titles.ineligible')
    : !hasReward
      ? t('mobile.titles.noReward')
      : campaign?.copywriting.headline || (varied
        ? t('mobile.titles.perPackage')
        : mine && friend
          ? t('mobile.titles.both')
          : !mine
            ? t('mobile.titles.friendDuration')
            : cash
              ? t('mobile.titles.cashback')
              : t('mobile.titles.duration'));
  const balance = cashback?.cashback_summary;
  const totalCash = balance ? balance.available_amount + (balance.reserved_amount ?? 0) + (balance.purchase_consumed_amount ?? 0) + balance.withdraw_done_amount : 0;
  const stats = [
    [t('stats.invitees'), overview.invitees_count],
    [t('mobile.statRewardedOrders'), overview.granted_orders_count],
    ...(!cash || overview.total_duration_days > 0 ? [[t('stats.totalDuration'), formatDuration('days', overview.total_duration_days)]] : []),
    ...(cash || totalCash > 0 ? [[t('stats.totalCashback'), formatMoney(totalCash)]] : []),
  ];

  return (
    <div className="space-y-4">
      <header className="flex items-center justify-between gap-2">
        <h1 className="text-xl font-bold text-[var(--a-fg)]">{t('header.title')}</h1>
        <button
          type="button"
          className="min-h-11 text-sm font-medium text-[var(--a-primary-text)]"
          onClick={() => setRulesOpen(true)}
        >
          {t('mobile.rewardRulesLink')}
        </button>
      </header>

      <section className="space-y-4 rounded-2xl border border-[var(--a-primary-soft-border)] bg-[var(--a-primary-soft)] p-4 text-center">
        <h2 className="text-lg font-bold text-[var(--a-fg)]">{title}</h2>
        {!eligible ? (
          <div className="space-y-3 text-sm text-[var(--a-fg-muted)]">
            <p>{overview.invite_ineligible_reason || t('mobile.ineligibleFallback')}</p>
            {threshold > value && (
              <>
                <progress className="block h-2 w-full accent-[var(--a-primary)]" value={value} max={threshold} />
                <p>
                  {t('mobile.historyValueGap', {
                    value: formatMoney(value),
                    threshold: formatMoney(threshold),
                    gap: formatMoney(threshold - value),
                  })}
                </p>
              </>
            )}
            {features.online_purchase && (
              <Button variant="primary" onClick={() => navigate('?tab=subscription', { replace: true })}>
                {t('mobile.viewPackages')}
              </Button>
            )}
          </div>
        ) : (
          <>
            {!hasReward ? (
              <p className="text-sm text-[var(--a-fg-muted)]">{t('mobile.noRewardDesc')}</p>
            ) : varied ? (
              <p className="text-sm text-[var(--a-fg-muted)]">{t('mobile.variedDesc')}</p>
            ) : (
              <div className="flex justify-evenly divide-x divide-[var(--a-primary-soft-border)] text-sm text-[var(--a-fg-muted)]">
                {mine > 0 && (
                  <div className="flex-1">
                    {t('mobile.youGetLabel')}
                    <strong className="block text-lg text-[var(--a-primary-text)]">
                      {t('mobile.rateValue', { percent: mine, unit: cash ? t('mobile.cashUnit') : t('mobile.durationUnit') })}
                    </strong>
                  </div>
                )}
                {friend > 0 && (
                  <div className="flex-1">
                    {t('mobile.friendGetLabel')}
                    <strong className="block text-lg text-[var(--a-primary-text)]">
                      {t('mobile.friendGetValue', { percent: friend })}
                    </strong>
                  </div>
                )}
              </div>
            )}
            {code && /^https?:\/\//i.test(link) ? (
              <InviteShare link={link} code={code} copyText={copyText} />
            ) : (
              <p className="text-sm text-[var(--a-fg-muted)]">{t('mobile.noLink')}</p>
            )}
          </>
        )}
      </section>

      <section className="center-panel px-3 pb-4 pt-1">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="font-semibold text-[var(--a-fg)]">{t('mobile.myResults')}</h2>
          <Button
            size="icon"
            variant="ghost"
            className="h-11 w-11"
            aria-label={t('mobile.refreshAria')}
            loading={props.refreshing}
            onClick={props.refresh}
          >
            {!props.refreshing && <RefreshCw size={16} />}
          </Button>
        </div>
        <dl className={`grid gap-y-3 text-center ${stats.length === 4 ? 'grid-cols-2' : 'grid-cols-3'}`}>
          {stats.map(([label, amount]) => (
            <div key={label} className="flex flex-col-reverse gap-1">
              <dt className="text-xs text-[var(--a-fg-muted)]">{label}</dt>
              <dd className="text-lg font-semibold tabular-nums text-[var(--a-fg)]">
                <RollingNumber value={amount} />
              </dd>
            </div>
          ))}
        </dl>
      </section>

      <RewardAccount {...props} />
      <MobileInviteRecords invitees={invitees} eligible={eligible} />

      <Dialog open={rulesOpen} onOpenChange={setRulesOpen}>
        <DialogContent
          aria-describedby={undefined}
          className="bottom-0 left-1/2 top-auto max-h-[85dvh] w-full max-w-lg -translate-x-1/2 translate-y-0 rounded-b-none rounded-t-2xl sm:max-h-[85dvh] sm:w-full"
        >
          <DialogHeader>
            <DialogTitle>{t('mobile.rulesTitle')}</DialogTitle>
          </DialogHeader>
          <DialogBody className="space-y-2 pb-8 text-sm leading-6 text-[var(--a-fg-muted)]">
            <p>{t('mobile.ruleRegister')}</p>
            {!hasReward ? (
              <p>{t('mobile.ruleNoReward')}</p>
            ) : (
              <>
                <p>
                  {t('mobile.ruleAutoSettle')}
                  {varied ? (
                    t('mobile.ruleVaried')
                  ) : (
                    <>
                      {mine > 0 && t(cash ? 'mobile.ruleYouCash' : 'mobile.ruleYouDuration', { percent: mine })}
                      {friend > 0 && t('mobile.ruleFriend', { percent: friend })}
                    </>
                  )}
                </p>
                {campaign && (
                  <p>{t('mobile.ruleJoined', { name: campaign.name, deadline: formatDateTime(campaign.ends_at) })}</p>
                )}
                {!!policy?.min_reward_duration_days && (
                  <p>{t('mobile.ruleMinDuration', { duration: formatDuration('days', policy.min_reward_duration_days) })}</p>
                )}
                {!varied && !cash && mine > 0 && (policy?.min_reward_duration_days ?? 0) <= 30 && (
                  <p>
                    {t('mobile.ruleExample', {
                      days: formatDuration('days', 30),
                      reward: formatDuration('days', Number((30 * mine / 100).toFixed(2))),
                    })}
                  </p>
                )}
                <p>{t('mobile.ruleRecordsHint')}</p>
              </>
            )}
          </DialogBody>
        </DialogContent>
      </Dialog>
    </div>
  );
}
