import React, { useEffect, useState } from 'react';
import { Navigate, Outlet, useNavigate, useLocation } from 'react-router-dom';
import {
    Ticket,
    LayoutDashboard,
    Store,
    ReceiptText,
    KeyRound,
    BookOpen,
    LogOut,
    ExternalLink,
    Package,
    Wallet,
    ShoppingBag,
    Users,
    Menu,
    ChevronDown,
} from 'lucide-react';
import '../../admin/styles/admin.css';
import { cn } from '../../admin/lib/cn';
import {
    Button,
    DropdownMenu,
    DropdownMenuTrigger,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    Sheet,
    SheetContent,
    SheetHeader,
    SheetTitle,
    SheetBody,
} from '../../admin/ui';
import distributorApiService from '../../services/distributorApi';
import type { DistributorInfo } from '../../services/distributorApi';
import siteApi from '../../services/siteApi';

/**
 * 分销商后台布局：顶部导航 + 左侧功能导航 + 右侧内容，统一采用 Veynode 设计系统。
 */
const DistributorLayout: React.FC = () => {
    const navigate = useNavigate();
    const location = useLocation();
    const [isMenuOpen, setIsMenuOpen] = useState(false);
    const [distributor, setDistributor] = useState<DistributorInfo | null>(() => {
        try {
            const cached = localStorage.getItem('distributor');
            const value: unknown = cached ? JSON.parse(cached) : null;
            return value && typeof value === 'object' && 'username' in value ? value as DistributorInfo : null;
        } catch {
            return null;
        }
    });

    const [settingsReady, setSettingsReady] = useState(false);

    useEffect(() => {
        let active = true;
        let requesting = false;
        let refreshPending = false;
        let refreshedAt = 0;
        const refresh = () => {
            if (requesting) { refreshPending = true; return; }
            const token = localStorage.getItem('dtoken');
            if (!token) return;
            requesting = true;
            refreshedAt = Date.now();
            void distributorApiService.getSettings().then((response) => {
                if (!active || token !== localStorage.getItem('dtoken') || response.code !== 20000 || !response.data) return;
                const serialized = JSON.stringify(response.data);
                if (serialized !== localStorage.getItem('distributor')) {
                    localStorage.setItem('distributor', serialized);
                    siteApi.invalidateDistributorSites();
                }
                setDistributor(response.data);
            }).catch(() => undefined).finally(() => {
                requesting = false;
                if (!active) return;
                setSettingsReady(true);
                if (refreshPending) { refreshPending = false; refresh(); }
            });
        };
        const sync = (event: StorageEvent) => {
            if (event.key !== 'dtoken' && event.key !== 'distributor') return;
            if (event.key === 'dtoken') { setDistributor(null); setSettingsReady(false); }
            siteApi.invalidateDistributorSites();
            refresh();
        };
        refresh();
        const onFocus = () => { if (Date.now() - refreshedAt >= 30000) refresh(); };
        window.addEventListener('focus', onFocus);
        window.addEventListener('storage', sync);
        window.addEventListener('distributor:settings-changed', refresh);
        return () => {
            active = false;
            window.removeEventListener('focus', onFocus);
            window.removeEventListener('storage', sync);
            window.removeEventListener('distributor:settings-changed', refresh);
        };
    }, []);

    // 二级路径决定高亮的菜单项，如 /distributor/cards → cards
    const currentTab = location.pathname.split('/')[2] || 'home';

    const isSubAccount = Boolean(distributor?.parent_distributor_id);
    const modes = distributor?.sales_modes || [];
    const onlyCdk = modes.length > 0 && modes.every(mode => mode === 'cdk');
    const canUseCdk = distributor?.can_generate_cdk === true && !isSubAccount && (!modes.length || modes.some(mode => mode !== 'online'));
    const canViewChildren = !isSubAccount && distributor?.business_status === 'active'
        && (distributor.has_team || distributor.can_create_sub_distributor);
    const domain = distributor?.primary_domain;
    const menuItems = [
        { key: 'home', label: '工作台', icon: <LayoutDashboard className="h-[18px] w-[18px] shrink-0" /> },
        ...(!onlyCdk || domain || distributor?.child_sites?.length ? [{ key: 'sites', label: '我的站点', icon: <Store className="h-[18px] w-[18px] shrink-0" /> }] : []),
        ...(!onlyCdk ? [{ key: 'products', label: '商品管理', icon: <Package className="h-[18px] w-[18px] shrink-0" /> }] : []),
        { key: 'customers', label: '我的客户', icon: <Users className="h-[18px] w-[18px] shrink-0" /> },
        { key: 'orders', label: modes.length && modes.every(mode => mode === 'cdk') ? '兑换记录' : '销售订单', icon: <ReceiptText className="h-[18px] w-[18px] shrink-0" /> },
        ...(canUseCdk ? [{ key: 'cards', label: 'CDK 进货', icon: <Ticket className="h-[18px] w-[18px] shrink-0" /> }] : []),
        { key: 'earnings', label: '我的钱包', icon: <Wallet className="h-[18px] w-[18px] shrink-0" /> },
        ...(canViewChildren ? [{ key: 'sub-accounts', label: '下级代理', icon: <ShoppingBag className="h-[18px] w-[18px] shrink-0" /> }] : []),
    ];
    const restricted = (currentTab === 'sub-accounts' && !canViewChildren) || (currentTab === 'cards' && !canUseCdk);
    const waitingForScope = !settingsReady && (restricted || ['home', 'sites', 'sub-accounts'].includes(currentTab));
    const site = Number(new URLSearchParams(location.search).get('site'));
    const scope = new URLSearchParams(location.search).get('scope');
    const goTo = (page: string) => {
        const query = new URLSearchParams();
        if (['home', 'sites', 'products', 'customers', 'orders', 'earnings'].includes(page)) {
            const childSite = distributor?.child_sites?.some(item => item.id === site);
            if (Number.isInteger(site) && site > 0 && site <= 2147483647 && (!childSite || ['home', 'sites', 'orders'].includes(page))) {
                query.set('site', String(site));
            }
            if (scope === 'team' || scope === 'self') query.set('scope', scope);
        }
        const suffix = query.toString();
        navigate('/distributor/' + page + (suffix ? '?' + suffix : ''));
        setIsMenuOpen(false);
    };
    const bottomKeys = onlyCdk ? ['home', 'cards', 'cdks', 'orders', 'earnings'] : ['home', 'products', 'customers', 'orders', 'earnings'];
    const bottomLabels: Record<string, string> = { products: '商品', customers: '客户', orders: onlyCdk ? '兑换' : '订单', cards: '进货', cdks: '卡密', earnings: '钱包' };
    const bottomItems = bottomKeys.flatMap(key => key === 'cdks' && canUseCdk
        ? [{ key, label: '卡密', icon: <Ticket className="h-[18px] w-[18px] shrink-0" /> }]
        : menuItems.filter(item => item.key === key));
    const activeBottom = currentTab === 'cards' && new URLSearchParams(location.search).get('tab') === 'cdks' ? 'cdks' : currentTab;
    const displayName = distributor?.display_name || distributor?.username || '分销商';
    const userDescription = distributor?.business_status === 'paused' ? '暂停经营' : distributor?.username;
    const avatarInitials = (distributor?.username || 'D').slice(0, 2).toUpperCase();

    return (
        <div className="admin-v2 min-h-screen bg-[var(--a-canvas)] text-[var(--a-fg)]">
            <header className="sticky top-0 z-30 border-b border-[var(--a-border)] bg-[var(--a-topbar-bg)] backdrop-blur-md">
                <div className="mx-auto flex h-14 w-full max-w-[1600px] items-center justify-between gap-3 px-3 md:px-5">
                    <div className="flex items-center gap-2.5">
                        <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="sm:hidden"
                            aria-label={isMenuOpen ? '关闭菜单' : '打开菜单'}
                            aria-expanded={isMenuOpen}
                            onClick={() => setIsMenuOpen((prev) => !prev)}
                        >
                            <Menu className="h-5 w-5" />
                        </Button>
                        <div className="flex items-center gap-2">
                            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--a-primary-soft-border)] bg-[var(--a-primary-soft)] text-[var(--a-primary-text)]">
                                <Store className="h-4 w-4" />
                            </span>
                            <span className="text-[15px] font-bold tracking-tight text-[var(--a-fg)]">分销商后台</span>
                        </div>
                    </div>

                    <div className="flex items-center gap-2">
                        {domain && (
                            <Button
                                asChild
                                variant="ghost"
                                size="sm"
                                className="text-[var(--a-primary-text)] hover:text-[var(--a-primary-text)]"
                            >
                                <a href={`https://${domain}`} target="_blank" rel="noopener noreferrer">
                                    <span className="hidden sm:inline">访问我的站点</span>
                                    <span className="sm:hidden">我的站点</span>
                                    <ExternalLink className="h-3.5 w-3.5" />
                                </a>
                            </Button>
                        )}

                        <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                                <button
                                    type="button"
                                    aria-label="用户菜单"
                                    className="inline-flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1 text-left transition-colors hover:bg-[var(--a-surface-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--a-primary)]"
                                >
                                    <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[var(--a-primary-soft-border)] bg-[var(--a-primary-soft)] text-xs font-bold text-[var(--a-primary-text)]">
                                        {avatarInitials}
                                    </span>
                                    <span className="hidden min-w-0 flex-col sm:flex">
                                        <span className="max-w-[140px] truncate text-[13px] font-semibold leading-tight text-[var(--a-fg)]">
                                            {displayName}
                                        </span>
                                        {userDescription && (
                                            <span className="max-w-[140px] truncate text-[11px] leading-tight text-[var(--a-fg-muted)]">
                                                {userDescription}
                                            </span>
                                        )}
                                    </span>
                                    <ChevronDown className="h-3.5 w-3.5 text-[var(--a-fg-muted)]" />
                                </button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" aria-label="用户菜单">
                                <DropdownMenuItem onSelect={() => navigate('/distributor/guide')}>
                                    <BookOpen className="h-4 w-4 text-[var(--a-fg-muted)]" />
                                    使用帮助
                                </DropdownMenuItem>
                                <DropdownMenuItem onSelect={() => navigate('/distributor/security')}>
                                    <KeyRound className="h-4 w-4 text-[var(--a-fg-muted)]" />
                                    账号安全
                                </DropdownMenuItem>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem danger onSelect={() => void distributorApiService.logout()}>
                                    <LogOut className="h-4 w-4" />
                                    退出登录
                                </DropdownMenuItem>
                            </DropdownMenuContent>
                        </DropdownMenu>
                    </div>
                </div>
            </header>

            <Sheet open={isMenuOpen} onOpenChange={setIsMenuOpen}>
                <SheetContent side="left" widthClassName="w-[260px] max-w-[82vw]" aria-describedby={undefined}>
                    <SheetHeader>
                        <SheetTitle className="flex items-center gap-2">
                            <Store className="h-4 w-4 text-[var(--a-primary-text)]" />
                            分销商后台
                        </SheetTitle>
                    </SheetHeader>
                    <SheetBody className="p-3">
                        <nav aria-label="移动端导航" className="flex flex-col gap-1">
                            {menuItems.map((item) => {
                                const active = currentTab === item.key;
                                return (
                                    <button
                                        key={item.key}
                                        type="button"
                                        aria-current={active ? 'page' : undefined}
                                        onClick={() => goTo(item.key)}
                                        className={cn(
                                            'flex w-full cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 text-left text-[14px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--a-primary)]',
                                            active
                                                ? 'bg-[var(--a-primary-soft)] font-semibold text-[var(--a-primary-text)]'
                                                : 'font-medium text-[var(--a-fg-muted)] hover:bg-[var(--a-surface-hover)] hover:text-[var(--a-fg)]',
                                        )}
                                    >
                                        {item.icon}
                                        <span>{item.label}</span>
                                    </button>
                                );
                            })}
                        </nav>
                    </SheetBody>
                </SheetContent>
            </Sheet>

            <div className="mx-auto w-full max-w-[1600px] px-3 py-4 pb-24 md:px-5 md:py-6">
                <div className="flex gap-5">
                    <aside className="hidden w-52 shrink-0 sm:block xl:w-56">
                        <div className="sticky top-[76px] rounded-xl border border-[var(--a-border)] bg-[var(--a-surface)] p-2 shadow-[var(--a-shadow-inset)]">
                            <nav aria-label="分销商后台导航" className="flex flex-col gap-0.5">
                                {menuItems.map((item) => {
                                    const active = currentTab === item.key;
                                    return (
                                        <button
                                            key={item.key}
                                            type="button"
                                            aria-current={active ? 'page' : undefined}
                                            onClick={() => goTo(item.key)}
                                            className={cn(
                                                'flex w-full cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 text-left text-[14px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--a-primary)]',
                                                active
                                                    ? 'bg-[var(--a-primary-soft)] font-semibold text-[var(--a-primary-text)]'
                                                    : 'font-medium text-[var(--a-fg-muted)] hover:bg-[var(--a-surface-hover)] hover:text-[var(--a-fg)]',
                                            )}
                                        >
                                            {item.icon}
                                            <span>{item.label}</span>
                                        </button>
                                    );
                                })}
                            </nav>
                        </div>
                    </aside>

                    <div className="min-w-0 flex-1">
                        {waitingForScope ? null : restricted ? <Navigate to="/distributor/home" replace /> : <Outlet context={distributor} />}
                    </div>
                </div>
            </div>

            <nav
                aria-label="常用操作"
                className="fixed inset-x-0 bottom-0 z-30 flex justify-evenly border-t border-[var(--a-border)] bg-[var(--a-surface)] pb-[env(safe-area-inset-bottom)] sm:hidden"
            >
                {bottomItems.map(item => {
                    const active = item.key === activeBottom;
                    return (
                        <button
                            key={item.key}
                            type="button"
                            aria-current={active ? 'page' : undefined}
                            onClick={() => item.key === 'cdks' ? navigate('/distributor/cards?tab=cdks') : goTo(item.key)}
                            className={cn(
                                'flex h-16 min-w-0 flex-1 cursor-pointer flex-col items-center justify-center gap-1 px-2 py-2 text-[11px] transition-colors',
                                active
                                    ? 'font-semibold text-[var(--a-primary-text)]'
                                    : 'font-medium text-[var(--a-fg-muted)] hover:text-[var(--a-fg)]',
                            )}
                        >
                            {item.icon}
                            <span className="truncate">{bottomLabels[item.key] || item.label}</span>
                        </button>
                    );
                })}
            </nav>
        </div>
    );
};

export default DistributorLayout;
