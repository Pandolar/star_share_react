import React, { useEffect, useState } from 'react';
import { Button, Chip } from '@heroui/react';
import { Clock3 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useWhiteLabel } from '../../../contexts/WhiteLabelContext';
import type { LimitUsageState } from '../../../hooks/useLimitUsage';
import { packageUserApi, userInfoApi, type LimitUsageItem, type TeamOverview } from '../../../services/userApi';
import type { UserInfo } from './profile/types';
import { isPurchasablePackage } from './subscription/types';

export interface QuotaProps {
  usage: LimitUsageState;
  user?: UserInfo;
  team?: TeamOverview | null;
  compact?: boolean;
}

function countdown(seconds: number) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds % 3600 / 60);
  return `${hours ? `${hours} 小时 ` : ''}${minutes || hours ? `${minutes} 分 ` : ''}${seconds % 60} 秒`;
}

function recoveryTime(deadline: number) {
  const date = new Date(deadline);
  const day = date.toDateString() === new Date().toDateString() ? '今天' : `${date.getMonth() + 1} 月 ${date.getDate()} 日`;
  return `${day} ${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

function Recovery({ item, deadline, empty, unit }: { item: LimitUsageItem; deadline: number | null; empty: boolean; unit: string }) {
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
  if (!empty) return (
    <div className="flex items-center gap-2 text-sm text-default-600">
      <Clock3 size={16} className="shrink-0" />
      {when ? `预计${when} ${sliding ? '开始逐步恢复' : `恢复至 ${item.limit} ${unit}`}`
        : item.used ? '恢复时间暂不可用' : sliding ? '使用后按时间逐步恢复' : '首次使用后开始计时'}
    </div>
  );
  return (
    <div className="flex items-start gap-2 rounded-xl bg-danger-50 p-3 text-danger-700 md:gap-3 md:p-4">
      <Clock3 size={21} className="mt-1 shrink-0" />
      <div>
        <strong className="text-base tabular-nums md:text-xl">{!deadline ? '恢复时间暂不可用' : seconds <= 0 ? '正在更新额度…'
          : `${countdown(seconds)}后${sliding ? '开始恢复' : '自动恢复'}`}</strong>
        {seconds > 0 && <p className="mt-1 text-sm">预计{when} {sliding ? '起按使用时间逐步恢复。' : `恢复至 ${item.limit} ${unit}。`}</p>}
      </div>
    </div>
  );
}

// 只在额度耗尽时核对可售套餐。入口定位商品，不创建订单。
function PlanActions({ user, compact }: Pick<QuotaProps, 'user' | 'compact'>) {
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
      <div className="min-w-0 flex-auto text-default-600">
        <p>{renew && upgrade ? '不想等待？续费或升级套餐可立即恢复额度。' : renew ? '续费当前套餐可立即恢复额度。' : '升级套餐可立即恢复额度。'}</p>
        {upgrade && <p>如需更多次数，可升级到更高等级的套餐。</p>}
      </div>
      {(renew || upgrade) && <div className="flex w-full gap-2 sm:w-auto">
        {renew && <Button className="min-h-11 flex-1 sm:flex-none" color="primary" variant={upgrade ? 'flat' : 'solid'} onPress={() => navigate(`?tab=subscription&renew=${renew}`)}>续费套餐</Button>}
        {upgrade && <Button className="min-h-11 flex-1 sm:flex-none" color="primary" onPress={() => navigate(`?tab=subscription&upgrade=${upgrade}`)}>升级套餐</Button>}
      </div>}
    </div>
  );
}

function isEmpty(item: LimitUsageItem) {
  return item.limit > 0 && item.remaining === 0;
}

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
  const { features } = useWhiteLabel();
  const { data, fetchedAt, refetch } = usage;
  if (!data) return null;
  const items = compact ? previewItems(data.limits) : data.limits;
  const firstEmpty = items.find(isEmpty);
  const active = !data.expired_package && data.package_level !== 'default';
  const personal = features.online_purchase && (!features.team || (team && !team.team));
  return <div className={compact ? 'space-y-3' : 'space-y-4'}>
    {items.map((item, index) => {
      const { limit, remaining, used, models, model_costs: costs } = item;
      const empty = isEmpty(item);
      const low = !empty && limit > 0 && remaining <= limit * 0.2;
      const unit = Object.values(costs || {}).some(cost => cost > 1) ? '点' : '次';
      const color = limit <= 0 ? 'default' : empty ? 'danger' : low ? 'warning' : 'success';
      const status = limit <= 0 ? '当前套餐不支持' : empty ? '本轮额度已用完' : low ? '即将用完' : !used ? '额度充足' : '可正常使用';
      const deadline = item.reset_in_seconds && item.reset_in_seconds > 0 ? fetchedAt + item.reset_in_seconds * 1000 : null;
      const name = item.scope !== 'default' ? item.name : data.limits.length === 1 ? '各模型使用情况' : '其他模型';
      return <article key={`${item.scope}:${item.name}:${index}`} className={`rounded-2xl bg-content1 ${compact ? 'space-y-3 border p-3' : 'space-y-4 border p-4 shadow-sm md:p-6'} ${empty ? 'border-danger-200' : low ? 'border-warning-200' : 'border-default-200'}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0"><h3 className={`break-words font-semibold ${compact ? 'text-sm' : 'text-lg'}`}>{name}</h3>
            {limit > 0 && <p className="mt-0.5 text-xs text-default-500">{item.mode === 'sliding' ? `最近 ${item.window} 最多` : `每 ${item.window} 共`} {limit} {unit}</p>}
          </div>
          <Chip color={color} size="sm" variant="flat" className="shrink-0 font-semibold">{status}</Chip>
        </div>
        {limit > 0 && <>
          <div className="flex flex-wrap items-baseline gap-1.5 text-sm tabular-nums">
            {low ? '仅剩' : '剩余'}<strong className={`${compact ? 'text-3xl' : 'text-4xl md:text-5xl'} ${empty ? 'text-danger-600' : low ? 'text-warning-700' : 'text-success-700'}`}>{remaining}</strong>{unit}
            <span className="ml-auto text-default-500">已用 {used} / {limit} {unit}</span>
          </div>
          {!empty && <div role="meter" aria-label={`${name}剩余额度`} aria-valuenow={remaining} aria-valuemin={0} aria-valuemax={limit} aria-valuetext={`剩余 ${remaining} ${unit}`} className="h-2.5 overflow-hidden rounded-full bg-default-100">
            <div className={`h-full rounded-full ${low ? 'bg-warning' : 'bg-success'}`} style={{ width: `${Math.min(100, 100 * remaining / limit)}%` }} />
          </div>}
          <Recovery item={item} deadline={deadline} empty={empty} unit={unit} />
          {empty && !deadline && <Button size="sm" variant="flat" onPress={refetch}>刷新额度</Button>}
          {active && item === firstEmpty && <>
            <p className="text-sm text-default-600">套餐仍有效，无需续费，等待恢复即可。</p>
            {personal && <PlanActions user={user} compact={compact} />}
          </>}
        </>}
        {!compact && models.length > 0 && <details className="border-t border-default-100 pt-3 text-sm">
          <summary className="cursor-pointer text-default-600">{models.length > 1 ? `查看共用额度的 ${models.length} 个模型` : '查看模型说明'}</summary>
          {models.map(model => {
            const cost = costs?.[model] || 1;
            return <div className="mt-2 flex flex-wrap justify-between gap-2" key={model}><span className="break-all">{model}</span>{limit > 0 && <span className="text-default-600">每次消耗 {cost} {unit} · {remaining < cost ? '额度不足' : `最多 ${Math.floor(remaining / cost)} 次`}</span>}</div>;
          })}
        </details>}
      </article>;
    })}
  </div>;
}
