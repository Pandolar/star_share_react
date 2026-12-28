import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@heroui/react';
import { ChevronRight, Headphones, MessageCircle, RefreshCw, Ticket, Users } from 'lucide-react';
import MobileNotice from './MobileNotice';
import { useNavigate } from 'react-router-dom';
import { useWhiteLabel } from '../../contexts/WhiteLabelContext';
import { useLimitUsage } from '../../hooks/useLimitUsage';
import { QuotaCards } from './tabs/QuotaCards';
import { compensationApi, userInfoApi, type CompensationItem, type TeamOverview } from '../../services/userApi';
import { getCookie } from '../../utils/cookies';
import { toast } from '../../utils/toast';
import type { UserInfo } from './tabs/profile/types';
import i18n from '../../i18n';
import { formatDateTime, formatDuration } from '../../i18n/format';

function useMember() {
  const { t } = useTranslation('user-center');
  const [user, setUser] = useState<UserInfo>();
  const [error, setError] = useState('');
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let cancelled = false;
    setError('');
    userInfoApi.getUserInfo().then(result => {
      if (cancelled) return;
      if (result.code === 20000 && result.data) setUser(result.data);
      else setError(result.msg || t('overview.accountLoadError'));
    }).catch(() => { if (!cancelled) setError(t('overview.accountLoadFailed')); });
    return () => { cancelled = true; };
  }, [version, t]);
  const reload = () => setVersion(v => v + 1);
  const status = error ? <div role="alert" className="center-panel p-4">{error}<Button variant="light" color="primary" onPress={reload}>{t('overview.retry')}</Button></div>
    : !user ? <div role="status" className="center-panel p-6 text-sm text-default-500">{t('overview.loadingAccount')}</div> : null;
  return { user, status, reload };
}

export function AccountSummary({ onClick }: { onClick: () => void }) {
  const { t } = useTranslation('user-center');
  const { user, status } = useMember();
  if (status || !user) return status;
  const email = user.email?.endsWith('@default.com') ? t('overview.emailUnbound') : user.email?.replace(/^(.).*(?=@)/, '$1***');
  const name = user.username === user.email ? t('overview.myAccount') : user.username || t('overview.myAccount');
  return (
    <button onClick={onClick} className="flex min-h-20 w-full items-center gap-3 text-left">
      <span className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-primary-100 text-xl font-semibold text-primary-700">{Array.from(name)[0]}</span>
      <span className="min-w-0 flex-1"><strong className="block truncate text-lg">{name}</strong><span className="block truncate text-sm text-default-500">{email}</span></span>
      <ChevronRight size={20} className="text-default-400" />
    </button>
  );
}

interface OverviewProps {
  brand: string;
  team: TeamOverview | null;
  open: (tab: string, extra?: Record<string, string>) => void;
  contact?: () => void;
  unread: number;
}

// Personal package timestamps come from the server as Shanghai wall time.
function expiryValue(expiry: string) {
  return expiry.replace(/^(\d{4}-\d\d-\d\d)[ T](\d\d:\d\d:\d\d)$/, '$1T$2+08:00');
}

function timeLeft(expiry: string | null | undefined, now: number) {
  if (!expiry) return { expired: false, short: true, text: '' };
  const time = Date.parse(expiryValue(expiry));
  if (!Number.isFinite(time)) return { expired: false, short: true, text: '' };
  const minutes = Math.ceil((time - now) / 60000);
  if (minutes <= 0) return { expired: true, short: true, text: i18n.t('user-center:overview.expired') };
  if (minutes < 60) return { expired: false, short: true, text: i18n.t('user-center:overview.remainingMinutes', { minutes: formatDuration('minutes', minutes) }) };
  if (minutes < 1440) return { expired: false, short: true, text: i18n.t('user-center:overview.remainingHoursMinutes', { hours: formatDuration('hours', Math.floor(minutes / 60)), minutes: formatDuration('minutes', minutes % 60) }) };
  return { expired: false, short: false, text: i18n.t('user-center:overview.remainingDays', { days: formatDuration('days', Math.floor(minutes / 1440)) }) };
}

function Compensation({ onSuccess }: { onSuccess: () => void }) {
  const { t } = useTranslation('user-center');
  const [items, setItems] = useState<CompensationItem[]>([]);
  const [claiming, setClaiming] = useState('');
  useEffect(() => {
    let disposed = false;
    compensationApi.getAvailable().then(result => {
      if (!disposed && result.code === 20000) setItems(result.data);
    }).catch(() => {});
    return () => { disposed = true; };
  }, []);
  async function claim(item: CompensationItem) {
    if (claiming) return;
    setClaiming(item.id);
    try {
      const response = await compensationApi.claim(item.id);
      if (response.code !== 20000) return toast.error(response.msg || t('overview.claimFailed'));
      setItems(list => list.filter(c => c.id !== item.id));
      toast.success(t('overview.claimSuccess', { days: formatDuration('days', item.days) }));
      onSuccess();
    } catch { toast.error(t('overview.claimUnknown')); }
    finally { setClaiming(''); }
  }
  return <>{items.map(item => <div key={item.id} className="center-panel flex items-center justify-between gap-2 p-4 text-sm">
    <div>{item.title} · {item.level} {formatDuration('days', item.days)}{!item.claimable && <p>{item.reason}</p>}</div>
    <Button color="primary" variant="flat" isDisabled={!!claiming || !item.claimable} isLoading={item.id === claiming} onPress={() => claim(item)}>{t('overview.claim')}</Button>
  </div>)}</>;
}

export default function MobileOverview({ brand, team, open, contact, unread }: OverviewProps) {
  const { t } = useTranslation('user-center');
  const { user, status, reload } = useMember();
  const { features, isAgentStorefront, notice, notice_id: noticeId } = useWhiteLabel();
  const usage = useLimitUsage();
  const navigate = useNavigate();
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60000);
    return () => window.clearInterval(timer);
  }, []);
  const plan = user?.user_active_packages;
  const frozen = plan?.status === 'frozen';
  const member = team?.members?.find(m => String(m.user_id) === getCookie('xuserid'));
  const activeTeam = team?.team?.status === 'active' && member?.status !== 'suspended' ? team.team : null;
  const expiry = activeTeam ? activeTeam.expires_at : plan?.expiry_date;
  const remaining = timeLeft(expiry, now);
  const active = Boolean(activeTeam || (plan?.package_id && !frozen)) && !remaining.expired;
  const expired = !active && (remaining.expired || usage.data?.expired_package);
  const online = features.online_purchase;
  const redeem = features.cdk_exchange;
  const showTeam = !!team?.team;
  const canUse = user?.status === 1 && active;
  const name = activeTeam ? activeTeam.package_name || activeTeam.team_name : plan?.package_name;
  const actions = [
    ...(redeem && online ? [{ label: t('overview.redeemCode'), icon: Ticket, click: () => open('redeem') }] : []),
    ...(contact ? [{ label: t('overview.onlineSupport'), icon: Headphones, click: contact }] : []),
    ...(team?.plan_config.enabled || showTeam ? [{ label: t('overview.myTeam'), icon: Users, click: () => open('team') }] : []),
  ];
  return (
    <div className="space-y-3">
      <header className="flex min-h-8 items-center justify-between gap-3">
        <h1 className="min-w-0 truncate text-xl font-bold">{brand || t('overview.center')}</h1>
        {brand && <span className="shrink-0 text-sm text-default-500">{t('overview.center')}</span>}
      </header>
      {notice?.trim() && <MobileNotice key={`${getCookie('xuserid')}:${noticeId}:${notice}`} notice={notice} version={noticeId} />}
      {status || (user && <section className="rounded-2xl border border-primary-100 bg-primary-50 p-3.5">
        <div className="flex items-start justify-between gap-2">
          <h2 className="min-w-0 font-semibold text-primary-900">{name || (expired ? t('overview.planExpired') : t('overview.noPlan'))}</h2>
          <span className={`max-w-[55%] shrink-0 text-right text-sm font-semibold ${expired || (active && remaining.short) ? 'text-warning-800' : 'text-primary-700'}`}>{user.status !== 1 ? t('overview.accountDisabled') : active ? remaining.text || t('overview.active') : frozen ? t('overview.pending') : expired ? t('overview.expiredStatus') : t('overview.inactive')}</span>
        </div>
        <p className="mt-1 text-sm text-default-600">{activeTeam && t('overview.teamBenefit')}{expiry ? t('overview.expiresAt', { date: formatDateTime(expiryValue(expiry)) }) : frozen ? t('overview.frozenDuration', { duration: plan.remaining_text }) : !active && !online && redeem ? t('overview.redeemHint') : null}</p>
        {user.status === 1 && <div className="mt-3 flex flex-wrap gap-2">
          {canUse && <Button color="primary" className="h-11 flex-1 font-semibold" startContent={<MessageCircle size={18} />} onPress={() => navigate('/jumpns')}>{isAgentStorefront ? t('actions.enterService') : t('overview.enterChat')}</Button>}
          {showTeam ? <Button color="primary" variant={canUse ? 'flat' : 'solid'} className="h-11" onPress={() => open('team')}>{t('overview.viewTeam')}</Button>
            : online ? <Button color="primary" variant={canUse ? 'flat' : 'solid'} className={`h-11 ${canUse ? 'min-w-24' : 'flex-1'}`} onPress={() => open('subscription', plan?.package_id ? { renew: String(plan.package_id) } : {})}>{canUse ? t('overview.renew') : expired ? t('overview.reopen') : t('overview.viewPlans')}</Button>
            : redeem && <Button color="primary" className={`h-11 ${canUse ? '' : 'flex-1'}`} variant={canUse ? 'flat' : 'solid'} onPress={() => open('redeem')}>{t('overview.redeemCode')}</Button>}
        </div>}
        {!!user.frozen_packages?.length && <details className="mt-1 text-sm text-primary-900">
          <summary className="cursor-pointer pt-2">{t('overview.frozenMore', { count: user.frozen_packages.length })}</summary>
          <p className="mb-1 text-xs">{t('overview.frozenHint')}</p>
          {user.frozen_packages.map((pkg, i) => <p key={i} className="py-1">{pkg.package_name} · {pkg.remaining_text}</p>)}
        </details>}
      </section>)}
      <section className="center-panel px-4 pb-4 pt-2">
        <div className="flex min-h-11 items-center justify-between">
          <h2 className="font-semibold">{t('overview.usage')}</h2>
          <button className="flex min-h-11 items-center text-sm text-primary" onClick={() => open('usage')}>{t('overview.viewAll')}<ChevronRight size={16} /></button>
        </div>
        {usage.error ? <button className="flex min-h-11 items-center gap-2 text-sm text-danger" onClick={usage.refetch}><RefreshCw size={16} />{t('overview.usageLoadFailed')}</button>
          : usage.loading && !usage.data ? <p role="status" className="text-sm text-default-500">{t('overview.loadingUsage')}</p>
          : !usage.data?.limits.length ? <p className="text-sm text-default-500">{t('overview.noUsage')}</p>
          : <QuotaCards usage={usage} user={user} team={team} compact />}
      </section>
      {user?.email?.endsWith('@default.com') && <button className="center-panel w-full p-4 text-left text-sm text-primary" onClick={() => open('account', { openEdit: 'email' })}>{t('overview.bindEmailPrompt')}</button>}
      {!!team?.invitations.incoming.length && <button className="center-panel w-full p-4 text-left text-sm text-primary" onClick={() => open('team')}>{t('overview.teamInvites', { count: team.invitations.incoming.length })}</button>}
      {contact && unread > 0 && <button className="center-panel w-full p-4 text-left text-sm text-primary" onClick={contact}>{t('overview.supportUnread', { count: unread })}</button>}
      {features.activity && <Compensation onSuccess={() => { reload(); void usage.refetch(); }} />}
      {!!actions.length && <div className="center-panel grid grid-flow-col auto-cols-fr px-1 py-4">
        {actions.map(({ label, icon: Icon, click }) => <button key={label} className="flex min-h-14 flex-col items-center justify-center gap-2 text-sm" onClick={click}><Icon size={21} className="text-primary" />{label}</button>)}
      </div>}
    </div>
  );
}
