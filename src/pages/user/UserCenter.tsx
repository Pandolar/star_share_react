/**
 * 用户中心主页面
 * 提供用户个人信息管理、订阅套餐、订单记录等功能的统一入口
 */
import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams, useNavigate } from 'react-router-dom';
import {
  Bell,
  User,
  Package,
  FileText,
  MessageCircle,
  Users,
  AlertCircle,
  Building2,
  Sparkles,
  Headphones,
} from 'lucide-react';
import { AdminToaster, Card, CardContent, TooltipProvider } from '../../admin/ui';
import { UserCenterShellSkeleton } from './components/UserLoadingSkeleton';
import { UserCenterLayout, type UserCenterNavItem } from './components/UserCenterLayout';
import { clearUserCenterCache } from './stores/useUserCenterCache';
import '../../admin/styles/admin.css';
// Tab页面组件导入
import { AnnouncementTab } from './tabs/AnnouncementTab';
import { ProfileTab } from './tabs/ProfileTab';
import { SubscriptionTab } from './tabs/SubscriptionTab';
import { OrderHistoryTab } from './tabs/OrderHistoryTab';
import { InviteTab } from './tabs/InviteTab';
import { TeamTab } from './tabs/TeamTab';
import { LimitedActivityTab } from './tabs/LimitedActivityTab';
import { AboutUsTab } from './tabs/AboutUsTab';
import CustomerServiceTab from './tabs/CustomerServiceTab';

// 组件和工具导入
import { LogoutConfirmModal } from '../../components/LogoutConfirmModal';
import CustomerServiceEntry from '../../components/chat/CustomerServiceEntry';
import { clearAuthCookies, getCookie } from '../../utils/cookies';
import { useAuthCheck } from '../../hooks/useAuthCheck';
import { announcementApi, feedbackApi, teamUserApi, userInfoApi } from '../../services/userApi';
import { useWhiteLabel } from '../../contexts/WhiteLabelContext';
import { useCustomerService } from '../../contexts/CustomerServiceContext';
import { useIsMobile } from '../../hooks/useIsMobile';
import type { TeamOverview } from '../../services/userApi';
import MobileCenter from './MobileCenter';

// Tab配置接口
interface TabConfig {
  key: string;
  label: string;
  icon: React.ReactNode;
  component: React.ComponentType;
}

// Tab配置数组（全量，白牌模式下会过滤）
type TabConfigSource = Omit<TabConfig, 'label'> & { labelKey: string };

const ALL_TAB_CONFIGS: TabConfigSource[] = [
  {
    key: 'announcements',
    labelKey: 'nav.announcements',
    icon: <Bell size={20} />,
    component: AnnouncementTab
  },
  {
    key: 'profile',
    labelKey: 'nav.profile',
    icon: <User size={20} />,
    component: ProfileTab
  },
  {
    key: 'subscription',
    labelKey: 'nav.subscription',
    icon: <Package size={20} />,
    component: SubscriptionTab
  },
  {
    key: 'team',
    labelKey: 'nav.team',
    icon: <Users size={20} />,
    component: TeamTab
  },
  {
    key: 'orders',
    labelKey: 'nav.orders',
    icon: <FileText size={20} />,
    component: OrderHistoryTab
  },
  {
    key: 'activity',
    labelKey: 'nav.activity',
    icon: <Sparkles size={20} />,
    component: LimitedActivityTab
  },
  {
    key: 'invite',
    labelKey: 'nav.invite',
    icon: <MessageCircle size={20} />,
    component: InviteTab
  },
  {
    key: 'support',
    labelKey: 'nav.support',
    icon: <Headphones size={20} />,
    component: CustomerServiceTab
  },
  {
    key: 'about',
    labelKey: 'nav.about',
    icon: <Building2 size={20} />,
    component: AboutUsTab
  },
];

const UserCenter: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const { t } = useTranslation('user-center');

  // 关键：activeTab 直接从 URL 初始化，避免“挂载后再切换”导致的白屏。
  // 若初始固定为 'subscription'，直链访问 ?tab=profile 时会先渲染 subscription，
  // 随后 effect 再切到 profile。AnimatePresence 的 mode="wait" 必须先播完 subscription
  // 的退出动画（opacity→0）才挂载 profile，而退出动画依赖 requestAnimationFrame，
  // 首屏/重定向/被节流的场景下退出完成回调可能不触发，导致 mode="wait" 卡住、
  // profile 永不挂载 → 右侧白屏（切 Tab 或按 F12 触发重排后才恢复）。
  // 首帧就用 URL 里的目标 tab，则无挂载期切换、无退出动画，AnimatePresence 直接以
  // 最终态渲染目标 tab。
  const smallViewport = useIsMobile();
  // 横屏越过断点时不要卸载正在结算的套餐页。
  const [checkoutLayout, setCheckoutLayout] = useState<boolean | null>(null);
  const mobile = checkoutLayout ?? smallViewport;
  const onPaymentOpenChange = React.useCallback((open: boolean) => {
    setCheckoutLayout(open ? mobile : null);
  }, [mobile]);
  const [teamOverview, setTeamOverview] = useState<TeamOverview | null>(null);
  const [logoutModalOpen, setLogoutModalOpen] = useState(false);
  const [emailUnbound, setEmailUnbound] = useState(false);
  const [teamTabVisible, setTeamTabVisible] = useState(true);
  const [aboutVisible, setAboutVisible] = useState(false);
  const [aboutVisibilityResolved, setAboutVisibilityResolved] = useState(false);
  const [tabBadges, setTabBadges] = useState<Record<string, string>>({});
  const [inviteUnreadCount, setInviteUnreadCount] = useState(0);
  const [activityVisible, setActivityVisible] = useState(false);
  const [activityTitle, setActivityTitle] = useState('');
  const navigate = useNavigate();
  const { config: customerServiceConfig, loading: customerServiceLoading, unread: supportUnreadCount } = useCustomerService();

  const { loading: siteLoading, features, isAgentStorefront, error: siteError, site_id: siteId } = useWhiteLabel();
  const tabConfigs = React.useMemo(() => ALL_TAB_CONFIGS.filter((tab) => {
    if (tab.key === 'invite' && !features.invite) return false;
    if (tab.key === 'orders' && !features.online_purchase) return false;
    if (tab.key === 'team' && (!features.team || !teamTabVisible)) return false;
    if (tab.key === 'activity' && (!features.activity || !activityVisible)) return false;
    if (tab.key === 'about' && (!features.about || !aboutVisible)) return false;
    if (tab.key === 'support' && (!features.customer_service || customerServiceConfig?.provider !== 'builtin' || !(customerServiceConfig.entry?.tab_enabled || (mobile && customerServiceConfig.entry?.floating_enabled)))) return false;
    return true;
  }).map(({ labelKey, ...tab }) => ({
    ...tab,
    label: tab.key === 'activity' && activityTitle ? activityTitle : t(labelKey),
  })), [aboutVisible, activityTitle, activityVisible, customerServiceConfig, features, teamTabVisible, mobile, t]);

  // 单一事实源：直接从 URL searchParams 同步派生 activeTab，避免 useState 与 URL 竞态导致菜单来回闪跳
  const urlTab = searchParams.get('tab');
  const urlAction = searchParams.get('action');
  const activeTab = React.useMemo(() => {
    if (!urlTab) {
      if (urlAction === 'reset_quota') return 'profile';
      return tabConfigs.some((item) => item.key === 'subscription')
        ? 'subscription'
        : tabConfigs[0]?.key || 'subscription';
    }
    if (tabConfigs.some((item) => item.key === urlTab)) return urlTab;
    if (urlTab === 'support' && customerServiceLoading) return 'support';
    if ((urlTab === 'about' || urlTab === 'activity') && !aboutVisibilityResolved) return urlTab;
    return tabConfigs[0]?.key || 'subscription';
  }, [urlTab, urlAction, tabConfigs, customerServiceLoading, aboutVisibilityResolved]);
  // 延迟渲染重型右侧 Tab 内容，保证左侧菜单高亮 1 帧内即时落定、不被重型 Markdown/列表挂载阻塞
  const renderedTab = React.useDeferredValue(activeTab);

  const currentTab = mobile ? urlTab : activeTab;
  const inTeam = mobile && currentTab === 'team';
  useEffect(() => {
    if (currentTab !== 'subscription') setCheckoutLayout(null);
  }, [currentTab]);

  // 使用认证检查Hook
  const { isAuthenticated, isChecking, countdown } = useAuthCheck({
    checkOnMount: true,
    showCountdown: true,
    countdownSeconds: 3
  });

  // 检测占位邮箱用户，显示常驻横幅
  useEffect(() => {
    let cancelled = false;
    if (!isAuthenticated || mobile) return;
    (async () => {
      try {
        const resp = await userInfoApi.getUserInfo();
        if (!cancelled && resp.code === 20000 && resp.data?.email?.endsWith('@default.com')) {
          setEmailUnbound(true);
        }
      } catch {
        // 忽略占位邮箱探测异常，不影响用户中心正常渲染
      }
    })();
    return () => { cancelled = true; };
  }, [isAuthenticated, mobile]);

  // 关闭新增团队时，仅对无团队且无待处理邀请的用户隐藏团队页签。
  useEffect(() => {
    let cancelled = false;
    if (!isAuthenticated || siteLoading) return;
    if (!features.team) {
      setTeamTabVisible(false);
      setTeamOverview(null);
      return;
    }
    (async () => {
      try {
        const resp = await teamUserApi.getTeam();
        if (cancelled || resp.code !== 20000) return;
        setTeamOverview(resp.data);
        const hasTeam = Boolean(resp.data?.team);
        const hasIncomingInvitation = Boolean(resp.data?.invitations?.incoming?.length);
        setTeamTabVisible(Boolean(resp.data?.plan_config?.enabled) || hasTeam || hasIncomingInvitation);
      } catch {
        // 查询失败时保留页签，由 TeamTab 自己展示错误，避免误隐藏存量团队。
        if (!cancelled) setTeamTabVisible(true);
      }
    })();
    return () => { cancelled = true; };
  }, [features.team, isAuthenticated, siteLoading, siteId, inTeam]);

  useEffect(() => {
    let cancelled = false;
    if (!isAuthenticated || siteLoading) {
      setAboutVisible(false);
      setActivityVisible(false);
      setAboutVisibilityResolved(false);
      return;
    }
    if (!features.about && !features.activity) {
      setAboutVisible(false);
      setActivityVisible(false);
      setAboutVisibilityResolved(true);
      return;
    }
    setAboutVisibilityResolved(false);
    announcementApi.getPublicInfo()
      .then((response) => {
        if (cancelled) return;
        setAboutVisible(response.code === 20000 && response.data?.about_enabled === true);
        setActivityVisible(response.code === 20000 && response.data?.limited_activity_enabled === true);
        setActivityTitle(response.data?.limited_activity_title || '');
      })
      .catch(() => {
        if (!cancelled) {
          setAboutVisible(false);
          setActivityVisible(false);
        }
      })
      .finally(() => {
        if (!cancelled) setAboutVisibilityResolved(true);
      });
    return () => { cancelled = true; };
  }, [features.about, features.activity, isAuthenticated, siteLoading]);

  useEffect(() => {
    let cancelled = false;
    if (!isAuthenticated || siteLoading || siteError || (mobile ? siteId != null : !features.invite)) return;
    feedbackApi.getBadges().then((response) => {
      if (cancelled || response.code !== 20000) return;
      setInviteUnreadCount(Number(response.data?.tabs?.invite?.unread_count || 0));
      const defaults = response.data?.defaults;
      const overrides = response.data?.overrides || {};
      const next: Record<string, string> = {};
      if (defaults?.enabled) Object.entries(defaults.tabs || {}).forEach(([key, value]) => { if (value.enabled) next[key] = value.emoji; });
      Object.entries(overrides).forEach(([key, emoji]) => { next[key] = emoji; });
      setTabBadges(next);
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [features.invite, isAuthenticated, siteLoading, siteId, siteError, mobile]);

  useEffect(() => {
    const clearInviteBadge = () => setInviteUnreadCount(0);
    window.addEventListener('feedbackRead', clearInviteBadge);
    return () => window.removeEventListener('feedbackRead', clearInviteBadge);
  }, []);


  // 一键跳转到绑定邮箱（profile tab，并通过 query 携带 openEdit=email 由 ProfileTab 自动打开弹窗）
  const goBindEmail = () => {
    const params = new URLSearchParams(searchParams);
    params.set('tab', 'profile');
    params.set('openEdit', 'email');
    setSearchParams(params);
  };

  // 仅负责清理非法/移动端深链 URL 参数，不再与本地 activeTab state 互相覆盖
  useEffect(() => {
    if (mobile || siteLoading || siteError) return;
    if (!urlTab) return;
    if (['overview', 'account', 'usage', 'redeem', 'feedback', 'preferences'].includes(urlTab)) {
      const params = new URLSearchParams(searchParams);
      const feedbackTab = (urlTab === 'feedback' || urlTab === 'preferences') && features.invite;
      params.set('tab', urlTab === 'redeem' ? 'subscription' : feedbackTab ? 'invite' : 'profile');
      setSearchParams(params, { replace: true });
      return;
    }
    // 客服配置仍在加载时保留 ?tab=support 深链；配置返回 null 也可能是“客服已关闭”，不能据此清掉参数
    if (urlTab === 'support' && customerServiceLoading) return;
    if ((urlTab === 'about' || urlTab === 'activity') && !aboutVisibilityResolved) return;
    const validKeys = tabConfigs.map(t => t.key);
    // 被开关或站点模式隐藏的页签统一清理 tab 参数，回退到默认页签。
    if (!validKeys.includes(urlTab)) {
      const params = new URLSearchParams(searchParams);
      params.delete('tab');
      setSearchParams(params, { replace: true });
    }
  }, [urlTab, searchParams, tabConfigs, setSearchParams, aboutVisibilityResolved, customerServiceLoading, mobile, siteLoading, siteError, features.invite]);

  // 切换 Tab：仅更新 URL searchParams，由 activeTab 单一派生，杜绝双帧回弹
  const switchTab = (key: string) => {
    if (key === activeTab && urlTab === key) return;
    const params = new URLSearchParams(searchParams);
    params.set('tab', key);
    setSearchParams(params);
  };

  // 获取当前激活的Tab组件（跟随 deferred 值，避免点击瞬间阻塞侧栏高亮绘制）
  const getCurrentTabComponent = () => {
    if (renderedTab === 'subscription') return <SubscriptionTab onPaymentOpenChange={onPaymentOpenChange} />;
    if (renderedTab === 'profile') return <ProfileTab team={teamOverview} />;
    const currentTab = tabConfigs.find(tab => tab.key === renderedTab);
    if (!currentTab) return null;
    const Component = currentTab.component;
    return <Component />;
  };

  // 后端先撤销 token 并清除套餐/会话快照；本地状态无论请求结果都清理。
  const handleLogout = async () => {
    // 准备鉴权参数（从cookie中读取）
    const xuserid = getCookie('xuserid') || '';
    const xtoken = getCookie('xtoken') || '';
    const xyUuidToken = getCookie('xy_uuid_token') || '';

    const headers: Record<string, string> = {};
    if (xuserid) headers['xuserid'] = xuserid;
    if (xtoken) headers['xtoken'] = xtoken;
    if (xyUuidToken) headers['xy_uuid_token'] = xyUuidToken;

    // 调用后端登出接口（GET /u/logout），若非200则重试一次
    const callLogoutOnce = async (): Promise<number | null> => {
      try {
        const resp = await fetch('/u/logout', {
          method: 'GET',
          headers,
          credentials: 'include',
        });
        return resp.status;
      } catch {
        return null;
      }
    };

    try {
      const status1 = await callLogoutOnce();
      if (status1 !== 200) {
        await callLogoutOnce(); // 最多重试一次
      }
    } finally {
      // 无论接口是否成功，都进行清理和后续逻辑
      try {
        clearUserCenterCache();
        localStorage.clear();
        sessionStorage.clear();
        clearAuthCookies();
      } catch {
        // 忽略隐私模式下的存储清理异常
      }

      // 导航到首页
      navigate('/', { replace: true });

      // 兜底：若单页导航失败，强制跳转
      setTimeout(() => {
        if (window.location.pathname !== '/') {
          window.location.href = '/';
        }
      }, 100);
    }
  };

  const navItems: UserCenterNavItem[] = tabConfigs.map((tab) => {
    const isUnread =
      (tab.key === 'invite' && inviteUnreadCount > 0) ||
      (tab.key === 'support' && supportUnreadCount > 0);
    const badge =
      tab.key === 'invite' && inviteUnreadCount > 0
        ? String(Math.min(inviteUnreadCount, 99))
        : tab.key === 'support' && supportUnreadCount > 0
          ? String(Math.min(supportUnreadCount, customerServiceConfig?.badge?.max_display || 99))
          : tabBadges[tab.key];
    return {
      key: tab.key,
      label: tab.label,
      icon: tab.icon,
      badge,
      isUnread,
    };
  });

  // 如果正在检查认证状态，显示骨架屏
  if (isChecking) {
    return <UserCenterShellSkeleton mobile={mobile} label={t('authCheck.checking')} />;
  }

  // 如果认证失败且正在倒计时，显示倒计时页面
  if (!isAuthenticated && countdown > 0) {
    return (
      <div className="admin-v2 flex min-h-screen items-center justify-center bg-[var(--a-canvas)] text-[var(--a-fg)]">
        <Card className="w-[360px]">
          <CardContent className="p-8 text-center">
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-[var(--a-danger-soft)] text-[var(--a-danger)]">
              <AlertCircle className="h-6 w-6" />
            </div>
            <h2 className="mb-2 text-lg font-semibold text-[var(--a-fg)]">{t('authCheck.abnormalTitle')}</h2>
            <p className="mb-4 text-[13.5px] text-[var(--a-fg-muted)]">{t('authCheck.expiredDesc')}</p>
            <div className="mb-2 text-2xl font-bold tabular-nums text-[var(--a-danger)]">{countdown}</div>
            <p className="text-xs text-[var(--a-fg-subtle)]">{t('authCheck.redirectSuffix')}</p>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (siteError) {
    return (
      <div role="alert" className="admin-v2 p-8 text-center text-[var(--a-fg-muted)]">
        {t('site.unavailable')}
      </div>
    );
  }
  if (mobile) {
    if (siteLoading) {
      return (
        <div className="admin-v2 min-h-screen bg-[var(--a-canvas)]">
          <UserCenterShellSkeleton mobile label={t('site.loadingCenter')} />
        </div>
      );
    }
    return (
      <TooltipProvider delayDuration={180}>
        <div className="admin-v2">
          <MobileCenter
            key={siteId ?? 'self'}
            tabs={tabConfigs}
            team={teamOverview}
            onPaymentOpenChange={onPaymentOpenChange}
            publicInfoReady={aboutVisibilityResolved}
            inviteUnread={inviteUnreadCount}
            badges={tabBadges}
            onLogout={() => setLogoutModalOpen(true)}
          />
          <LogoutConfirmModal
            isOpen={logoutModalOpen}
            onOpenChange={setLogoutModalOpen}
            onConfirm={handleLogout}
          />
          <AdminToaster dark={false} />
        </div>
      </TooltipProvider>
    );
  }

  const isSupportTab = activeTab === 'support';

  return (
    <UserCenterLayout
      navTitle={t('nav.title')}
      items={navItems}
      activeTab={activeTab}
      onSelectTab={switchTab}
      chatActionLabel={isAgentStorefront ? t('actions.enterService') : t('actions.backToChat')}
      onOpenChat={() => navigate('/jumpns')}
      logoutLabel={t('actions.logout')}
      onOpenLogout={() => setLogoutModalOpen(true)}
      emailBanner={
        emailUnbound
          ? {
              notice: t('emailBanner.notice'),
              actionLabel: t('actions.bindNow'),
              onAction: goBindEmail,
            }
          : undefined
      }
      overlays={
        <>
          <LogoutConfirmModal
            isOpen={logoutModalOpen}
            onOpenChange={setLogoutModalOpen}
            onConfirm={handleLogout}
          />
          {!isSupportTab && <CustomerServiceEntry mode="user" />}
        </>
      }
    >
      {getCurrentTabComponent()}
    </UserCenterLayout>
  );
};

export default UserCenter;
