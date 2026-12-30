import { useMemo, useState } from 'react';
import { ArrowLeft, ChevronRight, Search, Users } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Badge,
  Button,
  Dialog,
  DialogBody,
  DialogContent,
  DialogHeader,
  DialogTitle,
  Input,
} from '../../../admin/ui';
import { formatDuration, formatMoney } from '../../../i18n/format';
import i18n from '../../../i18n';
import type { InviteeRecord } from './InviteTab';

type RewardFilter = 'all' | 'rewarded' | 'unrewarded';
type PanelState = { invitePanel?: 'list' | 'detail'; inviteeId?: number; fromList?: boolean };

const PAGE_SIZE = 12;

function orderReward(order: InviteeRecord['orders'][number]) {
  const days = Number(order.reward_days || 0);
  const cash = Number(order.reward_amount || 0);
  const display = order.cashback_display;
  if (display?.kind === 'pending_settlement') return { kind: 'none' as const, label: display.label, detail: display.detail };
  if (days > 0) return { kind: 'duration' as const, label: formatDuration('days', days), detail: display?.detail || i18n.t('user-invite:records.rewardReceived') };
  if (cash > 0) return { kind: 'cash' as const, label: formatMoney(cash), detail: display?.detail || i18n.t('user-invite:records.cashReceived') };
  return { kind: 'none' as const, label: display?.label || i18n.t('user-invite:records.noReward'), detail: display?.detail || i18n.t('user-invite:records.noOrderReward') };
}

function InviteeCard({ invitee, onPress }: { invitee: InviteeRecord; onPress: () => void }) {
  const { t } = useTranslation('user-invite');
  const rewardDays = Number(invitee.total_reward_days || 0);
  const rewardAmount = Number(invitee.total_reward_amount || 0);
  const orderCount = (invitee.orders || []).length || (invitee.orders_by_package || []).reduce((sum, item) => sum + item.count, 0);
  return (
    <button
      type="button"
      onClick={onPress}
      className="w-full rounded-2xl border border-[var(--a-border)] bg-[var(--a-surface)] p-4 text-left shadow-xs active:bg-[var(--a-surface-subtle)]"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-base font-semibold text-[var(--a-fg)]">{invitee.masked}</p>
          <p className="mt-1 text-xs text-[var(--a-fg-muted)]">
            {t('records.registeredAt', { time: invitee.created_at || t('records.unknownTime') })}
          </p>
        </div>
        <ChevronRight size={20} className="mt-1 shrink-0 text-[var(--a-fg-subtle)]" aria-hidden="true" />
      </div>
      <div className="mt-3 flex flex-wrap gap-2 text-xs">
        <Badge tone="primary">{t('records.orderCount', { count: orderCount })}</Badge>
        {rewardDays > 0 && <Badge tone="success">{formatDuration('days', rewardDays)}</Badge>}
        {rewardAmount > 0 && <Badge tone="warning">{formatMoney(rewardAmount)}</Badge>}
        {rewardDays <= 0 && rewardAmount <= 0 && <Badge tone="neutral">{t('records.noReward')}</Badge>}
      </div>
    </button>
  );
}

function OrderReward({ order }: { order: InviteeRecord['orders'][number] }) {
  const { t } = useTranslation('user-invite');
  const reward = orderReward(order);
  const tone = reward.kind === 'duration' ? 'success' : reward.kind === 'cash' ? 'warning' : 'neutral';
  return (
    <div className="rounded-xl border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="break-words text-sm font-medium text-[var(--a-fg)]">{order.package_name}</p>
          <p className="mt-1 text-xs text-[var(--a-fg-muted)]">
            {t('records.orderTime', {
              time: order.created_at || t('records.unknownTime'),
              orderIndex: order.reward_order_index ? t('records.orderIndex', { order: order.reward_order_index }) : '',
            })}
          </p>
        </div>
        <Badge tone={tone}>{reward.label}</Badge>
      </div>
      <p className="mt-2 text-xs leading-5 text-[var(--a-fg-muted)]">{reward.detail}</p>
    </div>
  );
}

function InviteeDetail({ invitee, onBack }: { invitee: InviteeRecord; onBack: () => void }) {
  const { t } = useTranslation('user-invite');
  const days = Number(invitee.total_reward_days || 0);
  const cash = Number(invitee.total_reward_amount || 0);
  return (
    <Dialog open onOpenChange={(next) => { if (!next) onBack(); }}>
      <DialogContent size="full" hideClose aria-describedby={undefined} className="bg-[var(--a-canvas)]">
        <DialogHeader className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 border-b border-[var(--a-border)] bg-[var(--a-surface)] px-4 pb-3 pt-[max(0.5rem,env(safe-area-inset-top))] sm:px-4">
          <Button
            variant="ghost"
            size="icon"
            aria-label={t('records.backToRecords')}
            className="h-11 w-11 min-w-11"
            onClick={onBack}
          >
            <ArrowLeft size={20} aria-hidden="true" />
          </Button>
          <DialogTitle className="text-lg font-semibold text-[var(--a-fg)]">{t('records.friendDetail')}</DialogTitle>
          <span />
        </DialogHeader>
        <DialogBody className="px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <div className="mx-auto w-full max-w-lg space-y-3">
            <section className="rounded-2xl border border-[var(--a-border)] bg-[var(--a-surface)] p-4">
              <h3 className="text-lg font-semibold text-[var(--a-fg)]">{invitee.masked}</h3>
              <p className="mt-1 text-sm text-[var(--a-fg-muted)]">
                {t('records.registeredAt', { time: invitee.created_at || t('records.unknownTime') })}
              </p>
              <div className="mt-4 grid grid-cols-2 gap-2">
                <div className="rounded-xl border border-[var(--a-success-border)] bg-[var(--a-success-soft)] p-3 text-[var(--a-success)]">
                  <p className="text-xs">{t('records.totalDuration')}</p>
                  <p className="mt-1 text-lg font-semibold tabular-nums">{formatDuration('days', days)}</p>
                </div>
                <div className="rounded-xl border border-[var(--a-warning-border)] bg-[var(--a-warning-soft)] p-3 text-[var(--a-warning)]">
                  <p className="text-xs">{t('records.totalCash')}</p>
                  <p className="mt-1 text-lg font-semibold tabular-nums">{formatMoney(cash)}</p>
                </div>
              </div>
            </section>
            <section className="rounded-2xl border border-[var(--a-border)] bg-[var(--a-surface)] p-4">
              <h3 className="mb-3 text-base font-semibold text-[var(--a-fg)]">{t('records.orderRewardsTitle')}</h3>
              {invitee.orders?.length ? (
                <div className="space-y-2">
                  {invitee.orders.map((order) => (
                    <OrderReward key={order.order_id} order={order} />
                  ))}
                </div>
              ) : (
                <p className="py-6 text-center text-sm text-[var(--a-fg-muted)]">{t('records.noSettleableOrders')}</p>
              )}
            </section>
          </div>
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}

export default function MobileInviteRecords({ invitees, eligible }: { invitees: InviteeRecord[]; eligible: boolean }) {
  const { t } = useTranslation('user-invite');
  const navigate = useNavigate();
  const location = useLocation();
  const panel = (location.state || {}) as PanelState;
  const [filter, setFilter] = useState<RewardFilter>('all');
  const [query, setQuery] = useState('');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  const sorted = useMemo(() => {
    const byDate = new Intl.Collator(i18n.language, { numeric: true });
    return [...invitees].sort((a, b) => byDate.compare(b.created_at || '', a.created_at || ''));
  }, [invitees]);

  const filtered = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    if (!keyword && filter === 'all') return sorted;
    return sorted.filter((invitee) => {
      const hasReward = Number(invitee.total_reward_days || 0) > 0 || Number(invitee.total_reward_amount || 0) > 0;
      if (filter === 'rewarded' && !hasReward) return false;
      if (filter === 'unrewarded' && hasReward) return false;
      if (!keyword) return true;
      const packages = (invitee.orders_by_package || []).map((item) => item.package_name).join(' ');
      return invitee.masked.toLowerCase().includes(keyword) || packages.toLowerCase().includes(keyword);
    });
  }, [filter, sorted, query]);

  const openList = () => navigate(location.search, { state: { invitePanel: 'list' } });
  const closeList = () => navigate(-1);
  const openDetail = (id: number) => navigate(location.search, { state: { invitePanel: 'detail', inviteeId: id, fromList: panel.invitePanel === 'list' } });
  const selected = panel.invitePanel === 'detail' ? invitees.find(invitee => invitee.user_id === panel.inviteeId) : undefined;
  const recent = sorted.slice(0, 3);
  const isListOpen = panel.invitePanel === 'list' || panel.fromList;

  return (
    <>
      <section className="rounded-2xl border border-[var(--a-border)] bg-[var(--a-surface)] p-4 shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-semibold text-[var(--a-fg)]">{t('records.recentTitle')}</h2>
          {invitees.length > 0 && (
            <Button
              variant="ghost"
              className="h-11 shrink-0 text-[var(--a-primary-text)] hover:text-[var(--a-primary-text)]"
              onClick={openList}
            >
              {t('records.viewAll')}
            </Button>
          )}
        </div>
        {recent.length ? (
          <div className="mt-3 space-y-2">
            {recent.map((invitee) => (
              <InviteeCard key={invitee.user_id} invitee={invitee} onPress={() => openDetail(invitee.user_id)} />
            ))}
          </div>
        ) : (
          <div className="py-8 text-center">
            <Users className="mx-auto text-[var(--a-fg-subtle)]" size={30} aria-hidden="true" />
            <p className="mt-2 text-sm text-[var(--a-fg-muted)]">{eligible ? t('records.emptyEligible') : t('records.empty')}</p>
          </div>
        )}
      </section>

      {isListOpen && (
        <Dialog open onOpenChange={(next) => { if (!next) closeList(); }}>
          <DialogContent size="full" hideClose aria-describedby={undefined} className="bg-[var(--a-canvas)]">
            <DialogHeader className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 border-b border-[var(--a-border)] bg-[var(--a-surface)] px-4 pb-3 pt-[max(0.5rem,env(safe-area-inset-top))] sm:px-4">
              <Button
                variant="ghost"
                size="icon"
                aria-label={t('records.backToInvite')}
                className="h-11 w-11 min-w-11"
                onClick={closeList}
              >
                <ArrowLeft size={20} />
              </Button>
              <DialogTitle className="text-lg font-semibold text-[var(--a-fg)]">{t('records.title')}</DialogTitle>
              <span />
            </DialogHeader>
            <DialogBody className="px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
              <div className="mx-auto w-full max-w-lg space-y-3">
                <Input
                  aria-label={t('records.searchPlaceholder')}
                  placeholder={t('records.searchPlaceholder')}
                  value={query}
                  onChange={(e) => { setQuery(e.target.value); setVisibleCount(PAGE_SIZE); }}
                  startIcon={<Search size={17} />}
                />
                <div className="grid grid-cols-3 gap-1 rounded-xl border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-1">
                  {([
                    ['all', t('records.filterAll')],
                    ['rewarded', t('records.filterRewarded')],
                    ['unrewarded', t('records.filterUnrewarded')],
                  ] as const).map(([key, label]) => (
                    <Button
                      key={key}
                      size="sm"
                      variant={filter === key ? 'primary' : 'ghost'}
                      className="h-11 min-w-0 px-1"
                      onClick={() => { setFilter(key); setVisibleCount(PAGE_SIZE); }}
                    >
                      {label}
                    </Button>
                  ))}
                </div>
                {filtered.length ? (
                  <div className="space-y-2">
                    {filtered.slice(0, visibleCount).map(invitee => (
                      <InviteeCard key={invitee.user_id} invitee={invitee} onPress={() => openDetail(invitee.user_id)} />
                    ))}
                    {visibleCount < filtered.length && (
                      <Button
                        className="h-11 w-full"
                        variant="secondary"
                        onClick={() => setVisibleCount(count => count + PAGE_SIZE)}
                      >
                        {t('records.loadMore')}
                      </Button>
                    )}
                  </div>
                ) : (
                  <div className="py-12 text-center text-sm text-[var(--a-fg-muted)]">
                    {query.trim() ? t('records.emptySearch') : t('records.emptyFiltered')}
                  </div>
                )}
              </div>
            </DialogBody>
          </DialogContent>
        </Dialog>
      )}

      {selected && panel.invitePanel === 'detail' && <InviteeDetail invitee={selected} onBack={closeList} />}
    </>
  );
}
