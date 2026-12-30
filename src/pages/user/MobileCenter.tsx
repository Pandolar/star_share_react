import React, { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Gauge, Headphones, House, LogOut, MessageSquarePlus, Package, ReceiptText, Settings2, ShieldCheck, Ticket, UserPlus, UserRound, Wallet } from 'lucide-react';
import { useWhiteLabel } from '../../contexts/WhiteLabelContext';
import { useCustomerService } from '../../contexts/CustomerServiceContext';
import { ChatwootWidget, toggleChatwoot } from '../../components/chat/ChatwootWidget';
import { feedbackApi, type TeamOverview, type UserFeedbackConfig } from '../../services/userApi';
import { FeedbackPanel, BadgePreferences } from './tabs/FeedbackPanel';
import { siteBrand } from '../../utils/siteBrand';
import { ProfileTab } from './tabs/ProfileTab';
import RedeemPage from '../storefront/RedeemPage';
import { SubscriptionTab } from './tabs/SubscriptionTab';
import { UsageSection } from './tabs/UsageTab';
import MobileOverview, { AccountSummary } from './MobileOverview';
import LocaleSwitch from '../../i18n/LocaleSwitch';
import { UserCenterShellSkeleton } from './components/UserLoadingSkeleton';
import './mobileCenter.css';

interface CenterProps {
  tabs: Array<{ key: string; label: string; icon: React.ReactNode; component: React.ComponentType }>;
  team: TeamOverview | null;
  publicInfoReady: boolean;
  inviteUnread: number;
  badges: Record<string, string>;
  onLogout: () => void;
  onPaymentOpenChange: (open: boolean) => void;
}

export default function MobileCenter({ tabs, team, publicInfoReady, inviteUnread, badges, onLogout, onPaymentOpenChange }: CenterProps) {
  const site = useWhiteLabel();
  const { features } = site;
  const { provider, loading: supportLoading, unread } = useCustomerService();
  const [params] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { t } = useTranslation('user-center');
  const tab = params.get('tab') || 'overview';
  const edit = params.get('openEdit') || location.state?.openEdit;
  const reset = params.get('action') === 'reset_quota';
  const online = features.online_purchase;
  const redeem = features.cdk_exchange;
  const self = site.kind === 'self' || (!site.kind && site.mode === 'normal' && !site.isWhiteLabel && !site.isAgentStorefront);
  const [feedback, setFeedback] = React.useState<UserFeedbackConfig | null>();
  const needsFeedback = self && (tab === 'profile' || tab === 'feedback');
  useEffect(() => {
    if (!needsFeedback) return;
    let cancelled = false;
    feedbackApi.getConfig().then(result => {
      if (!cancelled) setFeedback(result.code === 20000 ? result.data : null);
    }).catch(() => { if (!cancelled) setFeedback(null); });
    return () => { cancelled = true; };
  }, [needsFeedback]);
  const primary = [
    { key: 'overview', title: t('mobile.tabOverview'), Icon: House },
    ...(online ? [{ key: 'subscription', title: t('mobile.tabPlans'), Icon: Package }]
      : redeem ? [{ key: 'redeem', title: t('mobile.tabRedeem'), Icon: Ticket }] : []),
    ...(self && features.invite ? [{ key: 'invite', title: t('mobile.tabInvite'), Icon: UserPlus }] : []),
    { key: 'profile', title: t('mobile.tabProfile'), Icon: UserRound },
  ];
  const isRoot = primary.some(item => item.key === tab);
  const current = tabs.find(t => t.key === tab);
  const support = features.customer_service && (site.customer_service_url || provider === 'chatwoot' || tabs.some(t => t.key === 'support'));
  const titles: Record<string, string> = { usage: t('mobile.usageQuota'), account: t('mobile.accountSecurity'), redeem: t('mobile.redeemCode'), feedback: t('mobile.feedback'), preferences: t('mobile.preferences'), orders: t('mobile.ordersTitle') };
  const title = titles[tab] || current?.label;
  const tabAvailable = isRoot || tab === 'account' || tab === 'usage' || (tab === 'redeem' && redeem)
    || (self && (tab === 'preferences' || (tab === 'feedback' && feedback?.enabled)))
    || (current && tab !== 'subscription' && tab !== 'invite');
  const waiting = (tab === 'feedback' && self && feedback === undefined) || (tab === 'support' && supportLoading) || (['activity', 'about'].includes(tab) && !publicInfoReady);
  const showNav = isRoot;

  useEffect(() => { window.scrollTo(0, 0); }, [tab]);

  // Normalize the old profile links before a child consumes its one-shot action.
  if ((edit && tab !== 'account') || (reset && tab !== 'usage')) {
    const next = new URLSearchParams(params);
    next.set('tab', reset ? 'usage' : 'account');
    if (reset) next.delete('openEdit');
    else next.set('openEdit', edit);
    return <Navigate replace to={`?${next}`} />;
  }
  if (waiting) return <UserCenterShellSkeleton mobile label={t('mobile.loading')} />;
  if (!tabAvailable) return <Navigate replace to={tab === 'subscription' && redeem ? '?tab=redeem' : '?tab=overview'} />;

  const open = (key: string, extra: Record<string, string> = {}) => {
    const root = primary.some(item => item.key === key);
    navigate(`?${new URLSearchParams({ tab: key, ...extra })}`, { replace: root, state: root ? null : { fromCenter: tab } });
  };
  const back = () => {
    if (location.state?.fromCenter) navigate(-1);
    else open(tab === 'usage' ? 'overview' : 'profile');
  };
  const contact = () => {
    if (site.customer_service_url) window.open(site.customer_service_url, '_blank', 'noopener,noreferrer');
    else if (provider === 'chatwoot') toggleChatwoot('open');
    else open('support');
  };
  const badge = (key: string) => {
    const count = key === 'feedback' ? inviteUnread : key === 'support' ? unread : 0;
    return count > 0 ? <span className="rounded-full bg-[var(--a-danger)] px-2 text-xs leading-5 text-white">{count > 99 ? '99+' : count}</span> : badges[key];
  };
  const row = (key: string, label: string, icon: React.ReactNode, action: () => void) => (
    <button key={key} type="button" onClick={action} className="flex min-h-[52px] w-full items-center gap-3 py-2 text-left text-[15px] text-[var(--a-fg)]">
      <span className="text-[var(--a-fg-muted)]">{icon}</span><span className="min-w-0 flex-1">{label}</span>{badge(key)}<ChevronRight size={16} className="text-[var(--a-fg-subtle)]" />
    </button>
  );
  const group = (keys: string[]) => {
    const links = keys.map(key => {
      if (key === 'support' && support) return row(key, t('mobile.onlineSupport'), <Headphones size={20} />, contact);
      const item = tabs.find(t => t.key === key);
      return item && row(key, item.label, item.icon, () => open(key));
    });
    return links.some(Boolean) && <div className="center-panel divide-y divide-[var(--a-border)] px-4">{links}</div>;
  };
  const detail = current?.component;
  const renderPage = () => {
    switch (tab) {
      case 'overview': return <MobileOverview brand={siteBrand(site)} team={features.team ? team : null} open={open} contact={support ? contact : undefined} unread={unread} />;
      case 'account': return <ProfileTab />;
      case 'feedback': return <FeedbackPanel mobileConfig={feedback ?? undefined} />;
      case 'preferences': return <BadgePreferences tabs={tabs} />;
      case 'usage': return <UsageSection team={team} />;
      case 'subscription': return <SubscriptionTab onPaymentOpenChange={onPaymentOpenChange} />;
      case 'redeem': return <RedeemPage embedded />;
      case 'profile': return (
        <div className="space-y-4">
          <h1 className="text-xl font-bold">{t('mobile.profileTitle')}</h1>
          <AccountSummary onClick={() => open('account')} />
          {online && <button className="flex min-h-14 w-full items-center gap-3 rounded-2xl border border-[var(--a-primary-soft-border)] bg-[var(--a-primary-soft)] px-4 text-left" onClick={() => open('orders')}>
            <ReceiptText size={20} className="text-[var(--a-primary-text)]" /><strong className="flex-1 text-[15px] text-[var(--a-fg)]">{t('mobile.ordersTitle')}</strong>{badge('orders')}
            <span className="text-sm text-[var(--a-primary-text)]">{t('mobile.viewAll')}</span><ChevronRight size={16} className="text-[var(--a-primary-text)]" />
          </button>}
          <div className="center-panel divide-y divide-[var(--a-border)] px-4">
            {row('account', t('mobile.accountSecurity'), <ShieldCheck size={20} />, () => open('account'))}
            {row('usage', t('mobile.usageQuota'), <Gauge size={20} />, () => open('usage'))}
            {features.invoice && row('billing', t('mobile.billingProfile'), <ReceiptText size={20} />, () => open('account', { openEdit: 'billing_profile' }))}
            {features.invite && row('payment', t('mobile.paymentInfo'), <Wallet size={20} />, () => open('account', { openEdit: 'payment_info' }))}
          </div>
          {group(['team', 'announcements', 'activity', 'support', 'about'])}
          {self && <div className="center-panel divide-y divide-[var(--a-border)] px-4">
            {feedback?.enabled && row('feedback', t('mobile.feedback'), <MessageSquarePlus size={20} />, () => open('feedback'))}
            {row('preferences', t('mobile.preferences'), <Settings2 size={20} />, () => open('preferences'))}
          </div>}
          <div className="center-panel p-3">
            <LocaleSwitch className="w-full [&>button]:flex-1" />
          </div>
          <button type="button" onClick={onLogout} className="center-panel flex min-h-12 w-full items-center justify-center gap-2 text-sm font-medium text-[var(--a-danger)]"><LogOut size={17} />{t('actions.logout')}</button>
        </div>
      );
      default: return detail && React.createElement(detail);
    }
  };
  return (
    <div className={`mobile-center bg-[var(--a-canvas)] text-[var(--a-fg)] ${tab === 'support' ? 'center-chat' : ''}`} data-nav={showNav}>
      {support && provider === 'chatwoot' && !site.customer_service_url && <ChatwootWidget mode="user" hideMessageBubble />}
      {!isRoot && <header className="sticky top-0 z-20 flex min-h-[52px] shrink-0 items-center border-b border-[var(--a-border)] bg-[var(--a-surface)] px-1">
        <button type="button" aria-label={t('mobile.back')} onClick={back} className="grid h-11 w-11 shrink-0 place-items-center text-[var(--a-fg)]"><ChevronLeft size={23} /></button>
        <h1 className="min-w-0 flex-1 truncate pr-11 text-center text-base font-semibold text-[var(--a-fg)]">{title}</h1>
      </header>}
      <main className="mx-auto w-full min-w-0 max-w-2xl">{renderPage()}</main>
      {showNav && <nav aria-label={t('mobile.center')} className="fixed inset-x-0 bottom-0 z-30 border-t border-[var(--a-border)] bg-[var(--a-surface)]">
        <div className="mx-auto flex h-[60px] max-w-2xl items-stretch">
          {primary.map(({ key, title: label, Icon }) => (
            <button type="button" key={key} aria-current={tab === key ? 'page' : undefined} onClick={() => tab === key ? window.scrollTo(0, 0) : open(key)}
              className={`relative flex min-w-0 flex-1 flex-col items-center justify-center gap-1 text-xs ${tab === key ? 'font-semibold text-[var(--a-primary-text)]' : 'font-medium text-[#3f3f46]'}`}>
              <Icon size={21} strokeWidth={tab === key ? 2.3 : 1.8} />{label}
              {key === 'profile' && ((self && inviteUnread > 0) || (support && unread > 0))
                ? <span className="absolute left-[60%] top-2 h-2 w-2 rounded-full bg-[var(--a-danger)]" aria-label={t('mobile.unreadMessages')} />
                : badges[key] && <span className="absolute left-[61%] top-1 text-xs" aria-hidden="true">{badges[key]}</span>}
            </button>
          ))}
        </div>
      </nav>}
    </div>
  );
}
