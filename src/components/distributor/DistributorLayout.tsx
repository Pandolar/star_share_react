import React, { useEffect, useState } from 'react';
import { Navigate, Outlet, useNavigate, useLocation } from 'react-router-dom';
import {
    Button,
    Navbar,
    NavbarBrand,
    NavbarContent,
    NavbarItem,
    NavbarMenuToggle,
    NavbarMenu,
    NavbarMenuItem,
    Card,
    CardBody,
    Dropdown,
    DropdownTrigger,
    DropdownMenu,
    DropdownItem,
    User,
    Listbox,
    ListboxItem,
} from '@heroui/react';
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
} from 'lucide-react';
import distributorApiService from '../../services/distributorApi';
import type { DistributorInfo } from '../../services/distributorApi';
import siteApi from '../../services/siteApi';

/**
 * 分销商后台布局：顶部导航 + 左侧功能导航 + 右侧内容，对齐管理后台结构。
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
        { key: 'home', label: '工作台', icon: <LayoutDashboard className="w-5 h-5" /> },
        ...(!onlyCdk || domain || distributor?.child_sites?.length ? [{ key: 'sites', label: '我的站点', icon: <Store className="w-5 h-5" /> }] : []),
        ...(!onlyCdk ? [{ key: 'products', label: '商品管理', icon: <Package className="w-5 h-5" /> }] : []),
        { key: 'customers', label: '我的客户', icon: <Users className="w-5 h-5" /> },
        { key: 'orders', label: modes.length && modes.every(mode => mode === 'cdk') ? '兑换记录' : '销售订单', icon: <ReceiptText className="w-5 h-5" /> },
        ...(canUseCdk ? [{ key: 'cards', label: 'CDK 进货', icon: <Ticket className="w-5 h-5" /> }] : []),
        { key: 'earnings', label: '我的钱包', icon: <Wallet className="w-5 h-5" /> },
        ...(canViewChildren ? [{ key: 'sub-accounts', label: '下级代理', icon: <ShoppingBag className="w-5 h-5" /> }] : []),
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
        ? [{ key, label: '卡密', icon: <Ticket className="w-5 h-5" /> }]
        : menuItems.filter(item => item.key === key));
    const activeBottom = currentTab === 'cards' && new URLSearchParams(location.search).get('tab') === 'cdks' ? 'cdks' : currentTab;

    return (
        <div className="min-h-screen bg-default-50">
            <Navbar isBordered isMenuOpen={isMenuOpen} onMenuOpenChange={setIsMenuOpen} maxWidth="full">
                <NavbarContent className="sm:hidden" justify="start">
                    <NavbarMenuToggle aria-label={isMenuOpen ? '关闭菜单' : '打开菜单'} className="sm:hidden" />
                </NavbarContent>
                <NavbarContent className="hidden sm:flex gap-4" justify="start">
                    <NavbarBrand>
                        <div className="flex items-center gap-2">
                            <Store className="w-6 h-6 text-primary" />
                            <span className="font-bold text-lg text-default-800">分销商后台</span>
                        </div>
                    </NavbarBrand>
                </NavbarContent>
                <NavbarContent justify="end">
                    {domain && <NavbarItem>
                        <Button as="a" href={`https://${domain}`} target="_blank" rel="noopener noreferrer" variant="light" size="sm" color="primary" endContent={<ExternalLink size={16} />}>
                            访问我的站点
                        </Button>
                    </NavbarItem>}
                    <NavbarItem>
                        <Dropdown>
                            <DropdownTrigger>
                                <User
                                    name={distributor?.display_name || distributor?.username || '分销商'}
                                    description={distributor?.business_status === 'paused' ? '暂停经营' : distributor?.username}
                                    avatarProps={{ src: '', fallback: (distributor?.username || 'D').slice(0, 2), color: 'primary' }}
                                    className="cursor-pointer"
                                />
                            </DropdownTrigger>
                            <DropdownMenu aria-label="用户菜单">
                                <DropdownItem key="guide" startContent={<BookOpen className="w-4 h-4" />} onPress={() => navigate('/distributor/guide')}>使用帮助</DropdownItem>
                                <DropdownItem key="security" startContent={<KeyRound className="w-4 h-4" />} onPress={() => navigate('/distributor/security')}>
                                    账号安全
                                </DropdownItem>
                                <DropdownItem key="logout" color="danger" startContent={<LogOut className="w-4 h-4" />} onPress={() => void distributorApiService.logout()}>
                                    退出登录
                                </DropdownItem>
                            </DropdownMenu>
                        </Dropdown>
                    </NavbarItem>
                </NavbarContent>
                <NavbarMenu className="pt-6">
                    {menuItems.map((item) => (
                        <NavbarMenuItem key={item.key}>
                            <Button
                                variant={currentTab === item.key ? 'flat' : 'light'}
                                color={currentTab === item.key ? 'primary' : 'default'}
                                startContent={item.icon}
                                size="lg"
                                aria-current={currentTab === item.key ? 'page' : undefined}
                                onPress={() => goTo(item.key)}
                                className="w-full justify-start text-base"
                            >
                                {item.label}
                            </Button>
                        </NavbarMenuItem>
                    ))}
                </NavbarMenu>
            </Navbar>

            <div className="mx-auto w-full max-w-[1600px] px-3 py-4 pb-24 md:px-5 md:py-6">
                <div className="flex gap-5">
                    <Card shadow="sm" className="hidden sm:flex w-48 xl:w-56 shrink-0 h-fit">
                        <CardBody className="p-3">
                            <Listbox
                                aria-label="分销商后台导航"
                                selectionMode="single"
                                selectedKeys={[currentTab]}
                                onSelectionChange={(keys) => {
                                    if (keys !== 'all') {
                                        const key = Array.from(keys)[0];
                                        if (key !== undefined) goTo(String(key));
                                    }
                                }}
                                variant="flat"
                                color="primary"
                            >
                                {menuItems.map((item) => (
                                    <ListboxItem key={item.key} startContent={item.icon} textValue={item.label} className="min-h-12 px-4">
                                        <span className="text-base font-medium">{item.label}</span>
                                    </ListboxItem>
                                ))}
                            </Listbox>
                        </CardBody>
                    </Card>
                    <div className="flex-1 min-w-0">
                        {waitingForScope ? null : restricted ? <Navigate to="/distributor/home" replace /> : <Outlet context={distributor} />}
                    </div>
                </div>
            </div>
            <nav aria-label="常用操作" className="sm:hidden fixed inset-x-0 bottom-0 z-30 flex justify-evenly bg-content1 border-t border-divider pb-[env(safe-area-inset-bottom)]">
                {bottomItems.map(item => (
                    <Button key={item.key} variant="light" size="sm" color={item.key === activeBottom ? 'primary' : 'default'}
                        aria-current={item.key === activeBottom ? 'page' : undefined} className="flex-col h-16 min-w-0 gap-1 px-2" onPress={() => item.key === 'cdks' ? navigate('/distributor/cards?tab=cdks') : goTo(item.key)}>
                        {item.icon}{bottomLabels[item.key] || item.label}
                    </Button>
                ))}
            </nav>
        </div>
    );
};

export default DistributorLayout;
