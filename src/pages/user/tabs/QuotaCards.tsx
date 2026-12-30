import React, { useEffect, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { Clock3 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Badge, Button, RollingNumber } from '../../../admin/ui';
import { useWhiteLabel } from '../../../contexts/WhiteLabelContext';
import type { LimitUsageState } from '../../../hooks/useLimitUsage';
import { packageUserApi, userInfoApi, type LimitUsageItem, type TeamOverview } from '../../../services/userApi';
import type { UserInfo } from './profile/types';
import { isPurchasablePackage } from './subscription/types';
import i18n from '../../../i18n';
import { formatDate, formatDuration, formatTime } from '../../../i18n/format';

export interface QuotaProps {
  usage: LimitUsageState;
  user?: UserInfo;
  team?: TeamOverview | null;
  compact?: boolean;
}

function countdown(seconds: number) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds % 3600 / 60);
  return `${hours ? `${formatDuration('hours', hours)} ` : ''}${minutes || hours ? `${formatDuration('minutes', minutes)} ` : ''}${formatDuration('seconds', seconds % 60)}`;
}

function recoveryTime(deadline: number) {
  const date = new Date(deadline);
  const time = formatTime(deadline);
  const day = date.toDateString() === new Date().toDateString()
    ? i18n.t('user-orders:quota.today')
    : formatDate(deadline, { year: undefined, month: 'long', day: 'numeric' });
  return `${day} ${time}`;
}

function Recovery({ item, deadline, empty, unit }: { item: LimitUsageItem; deadline: number | null; empty: boolean; unit: string }) {
  const { t } = useTranslation('user-orders');
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!empty || !deadline) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [empty, deadline]);
  const sliding = item.mode === 'sliding';
  const when = deadline ? recoveryTime(deadline) : '';
  const seconds = deadline ? Math.ceil((deadline - now) / 1000) : 0;
  if (!empty) {
    return (
      <div className="flex items-center gap-2 text-sm text-[var(--a-fg-muted)]">
        <Clock3 size={16} className="shrink-0" />
        {when ? (sliding
          ? t('quota.recovery.expectedSliding', { when })
          : t('quota.recovery.expectedRestore', { when, limit: item.limit, unit }))
          : item.used ? t('quota.recovery.unavailable') : sliding ? t('quota.recovery.afterUse') : t('quota.recovery.firstUse')}
      </div>
    );
  }
  return (
    <div className="flex items-start gap-2 rounded-xl border border-[var(--a-danger-border)] bg-[var(--a-danger-soft)] p-3 text-[var(--a-danger)] md:gap-3 md:p-4">
      <Clock3 size={21} className="mt-1 shrink-0" />
      <div>
        <strong className="text-base tabular-nums md:text-xl">
          {!deadline ? t('quota.recovery.unavailable') : seconds <= 0 ? t('quota.recovery.updating')
            : sliding ? t('quota.recovery.startsIn', { time: countdown(seconds) }) : t('quota.recovery.autoRestoresIn', { time: countdown(seconds) })}
        </strong>
        {seconds > 0 && (
          <p className="mt-1 text-sm">
            {sliding
              ? t('quota.recovery.expectedSlidingDetail', { when })
              : t('quota.recovery.expectedRestoreDetail', { when, limit: item.limit, unit })}
          </p>
        )}
      </div>
    </div>
  );
}

// 只在额度耗尽时核对可售套餐。入口定位商品，不创建订单。
function PlanActions({ user, compact }: Pick<QuotaProps, 'user' | 'compact'>) {
  const { t } = useTranslation('user-orders');
  const navigate = useNavigate();
  const [options, setOptions] = useState<{ renew?: number; upgrade?: number }>();
  useEffect(() => {
    let cancelled = false;
    setOptions(undefined);
    async function load() {
      const member = user ?? (await userInfoApi.getUserInfo()).data;
      const active = member?.user_active_packages;
      if (cancelled || member?.status !== 1 || !active?.package_id || active.status === 'frozen') return;
      const priority = Number(active.priority);
      if (!Number.isFinite(priority)) return;
      const response = await packageUserApi.getPackages();
      if (cancelled || response.code !== 20000) return;
      const packages = response.data.filter(pkg => pkg.category === 'GPT' && isPurchasablePackage(pkg));
      const renew = packages.find(pkg => String(pkg.id) === String(active.package_id) && pkg.priority === priority);
      const upgrade = packages.filter(pkg => pkg.priority > priority).sort((a, b) =>
        a.priority - b.priority || Number(b.duration === renew?.duration) - Number(a.duration === renew?.duration) || a.duration - b.duration)[0];
      setOptions({ renew: renew?.id, upgrade: upgrade?.id });
    }
    void load().catch(() => { if (!cancelled) setOptions(undefined); });
    return () => { cancelled = true; };
  }, [user]);
  if (!options?.renew && !options?.upgrade) return null;
  const { renew, upgrade } = options;
  return (
    <div className={`flex flex-wrap items-center justify-between gap-3 ${compact ? 'text-xs' : 'text-sm'}`}>
      <div className="min-w-0 flex-auto text-[var(--a-fg-muted)]">
        <p>{renew && upgrade ? t('quota.plan.promptBoth') : renew ? t('quota.plan.promptRenew') : t('quota.plan.promptUpgrade')}</p>
        {upgrade && <p>{t('quota.plan.upgradeMore')}</p>}
      </div>
      {(renew || upgrade) && (
        <div className="flex w-full gap-2 sm:w-auto">
          {renew && (
            <Button
              className="min-h-11 flex-1 sm:flex-none"
              variant={upgrade ? 'secondary' : 'primary'}
              onClick={() => navigate(`?tab=subscription&renew=${renew}`)}
            >
              {t('quota.plan.renew')}
            </Button>
          )}
          {upgrade && (
            <Button
              className="min-h-11 flex-1 sm:flex-none"
              variant="primary"
              onClick={() => navigate(`?tab=subscription&upgrade=${upgrade}`)}
            >
              {t('quota.plan.upgrade')}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

function isEmpty(item: LimitUsageItem) {
  return item.limit > 0 && item.remaining === 0;
}

const QuotaNumberSlot: React.FC<{ value: number; syncKey?: string; className: string; children?: React.ReactNode }> = ({
  value,
  syncKey,
  className,
}) => (
  <strong className={className}>
    <RollingNumber value={value} styledParts={false} syncKey={syncKey} />
  </strong>
);

function previewItems(items: LimitUsageItem[]) {
  if (items.length <= 2) return items;
  const exhausted = items.find(isEmpty);
  const usable = items.filter(item => item.limit > 0 && item.remaining > 0);
  const low = usable.filter(item => item.remaining <= item.limit * 0.2);
  const first = exhausted ?? low[0] ?? usable[0] ?? items[0];
  const second = low.find(item => item !== first) ?? usable.find(item => item !== first) ?? items.find(item => item !== first)!;
  return [first, second];
}

export function QuotaCards({ usage, user, team, compact = false }: QuotaProps) {
  const { t } = useTranslation('user-orders');
  const { features } = useWhiteLabel();
  const { data, fetchedAt, refetch } = usage;
  if (!data) return null;
  const items = compact ? previewItems(data.limits) : data.limits;
  const firstEmpty = items.find(isEmpty);
  const active = !data.expired_package && data.package_level !== 'default';
  const personal = features.online_purchase && (!features.team || (team && !team.team));
  return (
    <div className={compact ? 'space-y-3' : 'space-y-4'}>
      {items.map((item, index) => {
        const { limit, remaining, used, models, model_costs: costs } = item;
        const empty = isEmpty(item);
        const low = !empty && limit > 0 && remaining <= limit * 0.2;
        const unitKey = Object.values(costs || {}).some(cost => cost > 1) ? 'point' : 'use';
        const unitFor = (count: number) => t(`quota.unit.${unitKey}`, { count });
        const tone = limit <= 0 ? 'neutral' : empty ? 'danger' : low ? 'warning' : 'success';
        const status = limit <= 0 ? t('quota.status.unsupported') : empty ? t('quota.status.empty') : low ? t('quota.status.low') : !used ? t('quota.status.sufficient') : t('quota.status.normal');
        const deadline = item.reset_in_seconds && item.reset_in_seconds > 0 ? fetchedAt + item.reset_in_seconds * 1000 : null;
        const name = item.scope !== 'default' ? item.name : data.limits.length === 1 ? t('quota.name.allModels') : t('quota.name.otherModels');
        return (
          <article
            key={`${item.scope}:${item.name}:${index}`}
            className={`rounded-xl bg-[var(--a-surface)] text-[var(--a-fg)] ${compact ? 'space-y-3 border p-3' : 'space-y-3.5 border p-4 shadow-xs md:p-5'} ${empty ? 'border-[var(--a-danger-border)]' : low ? 'border-[var(--a-warning-border)]' : 'border-[var(--a-border)]'}`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className={`break-words font-semibold text-[var(--a-fg)] ${compact ? 'text-sm' : 'text-[16px]'}`}>{name}</h3>
                {limit > 0 && (
                  <p className="mt-0.5 text-xs text-[var(--a-fg-muted)]">
                    {t(item.mode === 'sliding' ? 'quota.rule.sliding' : 'quota.rule.fixed', { window: item.window, limit, unit: unitFor(limit) })}
                  </p>
                )}
              </div>
              <Badge tone={tone} className="shrink-0">{status}</Badge>
            </div>
            {limit > 0 && (
              <>
                <div className="flex flex-wrap items-baseline gap-1.5 text-sm tabular-nums text-[var(--a-fg-muted)]">
                  <Trans
                    i18nKey={low ? 'quota.remaining.low' : 'quota.remaining.normal'}
                    ns="user-orders"
                    values={{ remaining, unit: unitFor(remaining) }}
                    components={{
                      strong: (
                        <QuotaNumberSlot
                          value={remaining}
                          syncKey={`quota:remaining:${item.scope}:${item.name}:${index}`}
                          className={`${compact ? 'text-3xl' : 'text-3xl md:text-4xl'} ${empty ? 'text-[var(--a-danger)]' : low ? 'text-[var(--a-warning)]' : 'text-[var(--a-success)]'}`}
                        />
                      ),
                    }}
                  />
                  <span className="ml-auto text-[var(--a-fg-muted)]">
                    <RollingNumber
                      value={t('quota.used', { used, limit, unit: unitFor(limit) })}
                      styledParts={false}
                      syncKey={`quota:used:${item.scope}:${item.name}:${index}`}
                    />
                  </span>
                </div>
                {!empty && (
                  <div
                    role="meter"
                    aria-label={t('quota.remainingAria', { name })}
                    aria-valuenow={remaining}
                    aria-valuemin={0}
                    aria-valuemax={limit}
                    aria-valuetext={t('quota.remainingValueText', { remaining, unit: unitFor(remaining) })}
                    className="h-2.5 overflow-hidden rounded-full bg-[var(--a-surface-subtle)]"
                  >
                    <div
                      className={`h-full rounded-full transition-[width] duration-500 ease-out ${low ? 'bg-[var(--a-warning)]' : 'bg-[var(--a-success)]'}`}
                      style={{ width: `${Math.min(100, 100 * remaining / limit)}%` }}
                    />
                  </div>
                )}
                <Recovery item={item} deadline={deadline} empty={empty} unit={unitFor(limit)} />
                {empty && !deadline && (
                  <Button size="sm" variant="secondary" onClick={refetch}>{t('quota.refresh')}</Button>
                )}
                {active && item === firstEmpty && (
                  <>
                    <p className="text-sm text-[var(--a-fg-muted)]">{t('quota.activeNotice')}</p>
                    {personal && <PlanActions user={user} compact={compact} />}
                  </>
                )}
              </>
            )}
            {!compact && models.length > 0 && (
              <details className="border-t border-[var(--a-border)] pt-3 text-sm">
                <summary className="cursor-pointer text-[var(--a-fg-muted)]">
                  {models.length > 1 ? t('quota.models.shared', { count: models.length }) : t('quota.models.info')}
                </summary>
                {models.map(model => {
                  const cost = costs?.[model] || 1;
                  return (
                    <div className="mt-2 flex flex-wrap justify-between gap-2 text-[var(--a-fg)]" key={model}>
                      <span className="break-all">{model}</span>
                      {limit > 0 && (
                        <span className="text-[var(--a-fg-muted)]">
                          {t('quota.model.cost', { cost, unit: unitFor(cost) })} · {remaining < cost ? t('quota.model.insufficient') : t('quota.model.maxRuns', { count: Math.floor(remaining / cost) })}
                        </span>
                      )}
                    </div>
                  );
                })}
              </details>
            )}
          </article>
        );
      })}
    </div>
  );
}
