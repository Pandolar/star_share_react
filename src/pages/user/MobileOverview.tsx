import React, { useEffect, useState } from 'react';
import { Button } from '@heroui/react';
import { Bell, ChevronRight, Headphones, MessageCircle, RefreshCw, Ticket, UserPlus, Users } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useWhiteLabel } from '../../contexts/WhiteLabelContext';
import { useLimitUsage } from '../../hooks/useLimitUsage';
import { compensationApi, userInfoApi, type CompensationItem, type TeamOverview } from '../../services/userApi';
import { getCookie } from '../../utils/cookies';
import { toast } from '../../utils/toast';
import type { UserInfo } from './tabs/profile/types';

function useMember() {
  const [user, setUser] = useState<UserInfo>();
  const [error, setError] = useState('');
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let cancelled = false;
    setError('');
    userInfoApi.getUserInfo().then(result => {
      if (cancelled) return;
      if (result.code === 20000 && result.data) setUser(result.data);
      else setError(result.msg || '无法获取账号信息');
    }).catch(() => { if (!cancelled) setError('暂时无法获取账号信息'); });
    return () => { cancelled = true; };
  }, [version]);
  const reload = () => setVersion(v => v + 1);
  const status = error ? <div role="alert" className="center-panel p-4">{error}<Button variant="light" color="primary" onPress={reload}>重试</Button></div>
    : !user ? <div role="status" className="center-panel p-6 text-sm text-default-500">正在加载账号信息…</div> : null;
  return { user, status, reload };
}

export function AccountSummary({ onClick }: { onClick: () => void }) {
  const { user, status } = useMember();
  if (status || !user) return status;
  const email = user.email?.endsWith('@default.com') ? '待绑定邮箱' : user.email?.replace(/^(.).*(?=@)/, '$1***');
  const name = user.username === user.email ? '我的账号' : user.username || '我的账号';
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
function timeLeft(expiry: string | null | undefined, now: number) {
  if (!expiry) return '';
  const time = Date.parse(expiry.replace(/^(\d{4}-\d\d-\d\d)[ T](\d\d:\d\d:\d\d)$/, '$1T$2+08:00'));
  if (!Number.isFinite(time)) return '';
  const minutes = Math.ceil((time - now) / 60000);
  if (minutes <= 0) return '已到期';
  if (minutes < 60) return `剩余 ${minutes} 分钟`;
  if (minutes < 1440) return `剩余 ${Math.floor(minutes / 60)} 小时 ${minutes % 60} 分钟`;
  return `剩余 ${Math.floor(minutes / 1440)} 天`;
}

function Compensation({ onSuccess }: { onSuccess: () => void }) {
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
      if (response.code !== 20000) return toast.error(response.msg || '领取失败');
      setItems(list => list.filter(c => c.id !== item.id));
      toast.success(`已领取 ${item.days} 天补偿`);
      onSuccess();
    } catch { toast.error('暂时无法确认领取结果，请刷新查看'); }
    finally { setClaiming(''); }
  }
  return <>{items.map(item => <div key={item.id} className="center-panel flex items-center justify-between gap-2 p-4 text-sm">
    <div>{item.title} · {item.level} {item.days} 天{!item.claimable && <p>{item.reason}</p>}</div>
    <Button color="primary" variant="flat" isDisabled={!!claiming || !item.claimable} isLoading={item.id === claiming} onPress={() => claim(item)}>领取</Button>
  </div>)}</>;
}

export default function MobileOverview({ brand, team, open, contact, unread }: OverviewProps) {
  const { user, status, reload } = useMember();
  const { features, isAgentStorefront, notice } = useWhiteLabel();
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
  const active = Boolean(activeTeam || (plan?.package_id && !frozen)) && remaining !== '已到期';
  const expired = !active && (remaining === '已到期' || usage.data?.expired_package);
  const online = features.online_purchase;
  const redeem = features.cdk_exchange;
  const showTeam = !!team?.team;
  const canUse = user?.status === 1 && active;
  const name = activeTeam ? activeTeam.package_name || activeTeam.team_name : plan?.package_name;
  const cards = usage.data?.limits || [];
  const urgent = cards.filter(c => c.limit > 0 && c.remaining / c.limit <= 0.2).slice(0, 2);
  const visible = urgent.length === 2 ? urgent : urgent.concat(cards.filter(c => c !== urgent[0]).slice(0, 2 - urgent.length));
  const actions = [
    ...(redeem && online ? [{ label: '兑换激活码', icon: Ticket, click: () => open('redeem') }] : []),
    ...(features.invite ? [{ label: '邀请好友', icon: UserPlus, click: () => open('invite') }] : []),
    ...(contact ? [{ label: '在线客服', icon: Headphones, click: contact }] : []),
    ...(team?.plan_config.enabled || showTeam ? [{ label: '我的团队', icon: Users, click: () => open('team') }] : []),
  ];
  return (
    <div className="space-y-4">
      <header className="flex items-center justify-between gap-3">
        <h1 className="min-w-0 truncate text-xl font-bold">{brand || '个人中心'}</h1>
        <button className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-content1 text-default-600" onClick={() => open('announcements')} aria-label="公告通知"><Bell size={20} /></button>
      </header>
      {status || (user && <section className="rounded-2xl border border-primary-100 bg-primary-50 px-4 py-5">
        <div className="flex items-start justify-between gap-2">
          <h2 className="min-w-0 font-semibold text-primary-900">{name || (expired ? '套餐已到期' : '暂未开通套餐')}</h2>
          <span className="shrink-0 rounded-full bg-content1 px-2.5 py-1 text-xs font-medium text-primary-700">{user.status !== 1 ? '账号停用' : activeTeam ? '团队权益' : active ? '生效中' : frozen ? '待生效' : expired ? '已过期' : '未开通'}</span>
        </div>
        {active && <p className="mt-3 text-2xl font-bold tracking-tight">{remaining || '当前套餐有效'}</p>}
        <p className="mt-1 text-sm text-default-600">{expiry ? `${expiry.replace('T', ' ').slice(0, 16)} 到期` : frozen ? `冻结时长：${plan.remaining_text}` : !active && !online && redeem ? '输入激活码即可开通对应套餐' : null}</p>
        {user.status === 1 && <div className="mt-5 flex flex-wrap gap-2">
          {canUse && <Button color="primary" className="h-12 flex-1 font-semibold" startContent={<MessageCircle size={18} />} onPress={() => navigate('/jumpns')}>{isAgentStorefront ? '进入服务' : '进入聊天'}</Button>}
          {showTeam ? <Button color="primary" variant={canUse ? 'flat' : 'solid'} className="h-12" onPress={() => open('team')}>查看团队</Button>
            : online ? <Button color="primary" variant={canUse ? 'flat' : 'solid'} className={`h-12 ${canUse ? 'min-w-24' : 'flex-1'}`} onPress={() => open('subscription', plan?.package_id ? { renew: String(plan.package_id) } : {})}>{canUse ? '续费' : expired ? '重新开通' : '查看套餐'}</Button>
            : redeem && <Button color="primary" className={`h-12 ${canUse ? '' : 'flex-1'}`} variant={canUse ? 'flat' : 'solid'} onPress={() => open('redeem')}>兑换激活码</Button>}
        </div>}
        {!!user.frozen_packages?.length && <details className="mt-3 text-sm text-primary-900">
          <summary className="cursor-pointer py-2">另有 {user.frozen_packages.length} 个待生效套餐</summary>
          <p className="mb-1 text-xs">冻结期间保留剩余时间，按套餐优先级自动生效。</p>
          {user.frozen_packages.map((pkg, i) => <p key={i} className="py-1">{pkg.package_name} · {pkg.remaining_text}</p>)}
        </details>}
      </section>)}
      <section className="center-panel px-4 pb-4 pt-2">
        <div className="flex min-h-11 items-center justify-between">
          <h2 className="font-semibold">使用额度</h2>
          <button className="flex min-h-11 items-center text-sm text-primary" onClick={() => open('usage')}>查看全部<ChevronRight size={16} /></button>
        </div>
        {usage.error ? <button className="flex min-h-11 items-center gap-2 text-sm text-danger" onClick={usage.refetch}><RefreshCw size={16} />额度加载失败，点击重试</button>
          : usage.loading ? <p role="status" className="text-sm text-default-500">正在加载额度…</p>
          : !visible.length ? <p className="text-sm text-default-500">暂无额度限制信息</p>
          : visible.map(item => <div key={`${item.scope}:${item.name}`} className="mt-2 text-sm">
            <div className="flex items-baseline justify-between gap-2"><span className="min-w-0">{item.scope === 'default' ? '其他模型' : item.name}</span><span className="shrink-0 font-medium tabular-nums">{item.limit > 0 ? `剩余 ${item.remaining} / ${item.limit}` : '不可用'}</span></div>
            {item.limit > 0 && <div className="my-2 h-1.5 overflow-hidden rounded-full bg-default-100"><div className={`h-full rounded-full ${item.remaining / item.limit <= 0.2 ? 'bg-warning' : 'bg-success'}`} style={{ width: `${Math.min(100, item.remaining * 100 / item.limit)}%` }} /></div>}
            <p className="text-xs text-default-500">每 {item.window} · {item.mode_label}{item.reset_in ? ` · ${item.reset_in} 后恢复` : ''}</p>
          </div>)}
      </section>
      {user?.email?.endsWith('@default.com') && <button className="center-panel w-full p-4 text-left text-sm text-primary" onClick={() => open('account', { openEdit: 'email' })}>尚未绑定真实邮箱，立即绑定 ›</button>}
      {!!team?.invitations.incoming.length && <button className="center-panel w-full p-4 text-left text-sm text-primary" onClick={() => open('team')}>有 {team.invitations.incoming.length} 条团队邀请待处理 ›</button>}
      {contact && unread > 0 && <button className="center-panel w-full p-4 text-left text-sm text-primary" onClick={contact}>客服有 {unread} 条新消息 ›</button>}
      {features.activity && <Compensation onSuccess={() => { reload(); void usage.refetch(); }} />}
      {!!actions.length && <div className="center-panel grid gap-y-3 px-1 py-4" style={{ gridTemplateColumns: `repeat(${actions.length === 4 ? 2 : actions.length}, minmax(0, 1fr))` }}>
        {actions.map(({ label, icon: Icon, click }) => <button key={label} className="flex min-h-14 flex-col items-center justify-center gap-2 text-sm" onClick={click}><Icon size={21} className="text-primary" />{label}</button>)}
      </div>}
      {notice && <button className="center-panel flex min-h-12 w-full items-center gap-2 px-4 text-sm" onClick={() => open('announcements')}><span className="shrink-0 text-primary">公告</span><span className="min-w-0 flex-1 truncate text-left">{notice.split('\n')[0].replace(/^#+\s*/, '')}</span><ChevronRight size={16} /></button>}
    </div>
  );
}
