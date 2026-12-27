import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Accordion, AccordionItem, Button, Dropdown, DropdownItem, DropdownMenu, DropdownTrigger, ScrollShadow, Spinner, Tooltip, User } from '@heroui/react';
import {
  Activity, BarChart3, Bell, CreditCard, FileSearch, FileText, Gift, Headphones, Home, KeyRound,
  Layers, LogOut, Menu, MessageSquare, Moon, Package, PanelLeftClose, PanelLeftOpen, ReceiptText,
  ScrollText, Search, Settings, Shield, ShoppingCart, Star, Store, Sun, Trash2, UserCheck, Users, Wallet, X,
} from 'lucide-react';
import { useAdminAuth } from '../../contexts/AdminAuthContext';
import adminApiService from '../../services/adminApi';
import { setPendingNavigation } from './navPending';
import { allowedNavigation, defaultAdminPath, findActiveItem, flatAdminNavigation, isNavAllowed, type AdminNavItem } from '../../admin/navigation';
import { ADMIN_PREFS_KEY, applyAdminTheme, loadAdminPrefs, type AdminThemePrefs } from '../../admin/theme';

type AdminPrefs = AdminThemePrefs;
const loadPrefs = loadAdminPrefs;

const Icon: React.FC<{name:string; className?:string}> = ({ name, className='h-4 w-4' }) => {
  const props = { className, 'aria-hidden': true };
  switch (name) {
    case 'activity': return <Activity {...props}/>;
    case 'chart': return <BarChart3 {...props}/>;
    case 'users': return <Users {...props}/>;
    case 'badge': return <UserCheck {...props}/>; case 'package': return <Package {...props}/>;
    case 'team': return <Users {...props}/>; case 'card': return <CreditCard {...props}/>;
    case 'cart': return <ShoppingCart {...props}/>; case 'receipt': return <ReceiptText {...props}/>;
    case 'gift': return <Gift {...props}/>; case 'store': return <Store {...props}/>;
    case 'wallet': return <Wallet {...props}/>; case 'headphones': return <Headphones {...props}/>;
    case 'layers': return <Layers {...props}/>; case 'message': return <MessageSquare {...props}/>;
    case 'file': return <FileText {...props}/>; case 'settings': return <Settings {...props}/>;
    case 'shield': return <Shield {...props}/>; case 'scroll': return <ScrollText {...props}/>;
    case 'file-search': return <FileSearch {...props}/>; case 'key': return <KeyRound {...props}/>;
    case 'growth': return <BarChart3 {...props}/>;
    default: return <Layers {...props}/>;
  }
};
type NoticeTask = { id:string; conversation_id:number; status:string; stage:string; actor_name?:string; mode?:string };
const AdminLayout: React.FC = () => {
  const navigate = useNavigate(); const location = useLocation();
  const { principal, can, canAny, logout } = useAdminAuth();
  const [prefs, setPrefsState] = useState<AdminPrefs>(loadPrefs);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [resultIndex, setResultIndex] = useState(0);
  const [expanded, setExpanded] = useState<string[]>([]);
  const [systemDark, setSystemDark] = useState(false);
  const [alerts, setAlerts] = useState<Array<{key:string;title:string;level:string}>>([]);
  const [tasks, setTasks] = useState<NoticeTask[]>([]);
  const [favMenu, setFavMenu] = useState<{path:string;label:string;x:number;y:number}|null>(null);
  const searchInputRef = useRef<HTMLInputElement|null>(null);

  const groups = useMemo(() => allowedNavigation(can, canAny), [can, canAny]);
  const active = useMemo(() => findActiveItem(location.pathname), [location.pathname]);
  const setPrefs = useCallback((patch: Partial<AdminPrefs>) => {
    setPrefsState(prev => { const next = {...prev, ...patch}; try { localStorage.setItem(ADMIN_PREFS_KEY, JSON.stringify(next)); } catch { /* storage disabled */ } return next; });
  }, []);

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const sync = () => setSystemDark(media.matches); sync(); media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);
  const dark = prefs.theme === 'dark' || (prefs.theme === 'system' && systemDark);
  useEffect(() => {
    applyAdminTheme(prefs, systemDark);
    return () => { delete document.documentElement.dataset.adminDensity; };
  }, [prefs, systemDark]);

  useEffect(() => {
    if (active?.group.key) setExpanded(prev => prev.includes(active.group.key) ? prev : [...prev, active.group.key]);
    setMobileOpen(false);
  }, [location.pathname, active?.group.key]);

  const favoriteItems = useMemo(() => prefs.favorites.map(path => flatAdminNavigation.find(i => i.path === path)).filter((i): i is NonNullable<typeof i> => Boolean(i && !i.hidden && isNavAllowed(can, canAny, i))), [prefs.favorites, can, canAny]);
  const searchResults = useMemo(() => {
    const term = query.trim().toLowerCase();
    const items = flatAdminNavigation.filter(i => !i.hidden && isNavAllowed(can, canAny, i) && (!term || [i.label, ...(i.keywords || [])].join(' ').toLowerCase().includes(term))).slice(0, 12);
    return items;
  }, [query, can, canAny]);
  const paletteEntries = useMemo(() => {
    const term = query.trim();
    const entries: Array<{ key:string; label:string; icon:string; groupLabel:string; path:string }> = searchResults.map(i => ({ key:i.key, label:i.label, icon:i.icon, groupLabel:i.groupLabel, path:i.path }));
    if (term) {
      if (can('order.read')) entries.push({ key:'search-order', label:'搜索订单：' + term, icon:'cart', groupLabel:'订单号 / 订单查询', path:'/star-admin/orders?query=' + encodeURIComponent(term) });
      if (can('user.read')) entries.push({ key:'search-user', label:'搜索用户：' + term, icon:'users', groupLabel:'用户名 / 邮箱 / 用户ID', path:'/star-admin/users?query=' + encodeURIComponent(term) });
    }
    return entries.slice(0, 15);
  }, [query, searchResults, can]);

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); setPaletteOpen(true); }
      if (event.key === 'Escape') { setPaletteOpen(false); setMobileOpen(false); setFavMenu(null); }
    };
    window.addEventListener('keydown', handler); return () => window.removeEventListener('keydown', handler);
  }, []);
  useEffect(() => { if (paletteOpen) window.setTimeout(() => searchInputRef.current?.focus(), 30); else { setQuery(''); setResultIndex(0); } }, [paletteOpen]);
  useEffect(() => { setResultIndex(0); }, [query]);

  useEffect(() => {
    let cancelled = false;
    const loadBadges = async () => {
      if (document.hidden) return;
      if (can('performance.read')) {
        try { const data = await adminApiService.getPerformanceAlerts(); if (!cancelled) setAlerts((data.alerts || []).filter(a => !a.acknowledged).map(a => ({key:a.key,title:a.title,level:a.level}))); } catch { /* optional badge */ }
      }
      if (can('customer_service.conversation.read')) {
        try { const data = await adminApiService.getCsAssistTasks(); if (!cancelled) setTasks((data.active || []).map(t => ({id:t.id,conversation_id:t.conversation_id || 0,status:t.status,stage:t.stage,actor_name:t.actor_name,mode:t.mode}))); } catch { /* optional badge */ }
      }
    };
    void loadBadges(); const timer = window.setInterval(() => void loadBadges(), 30000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [can]);

  const go = (path: string) => {
    setPendingNavigation(path); setPaletteOpen(false); setMobileOpen(false);
    if (location.pathname + location.search !== path) navigate(path);
    window.setTimeout(() => setPendingNavigation(null), 1200);
  };
  const handleLogout = async () => { await logout(); navigate('/star-admin/login', { replace:true }); };
  const toggleFavorite = (path: string) => setPrefs({ favorites: prefs.favorites.includes(path) ? prefs.favorites.filter(p=>p!==path) : [...prefs.favorites, path] });

  const renderNavButton = (item: AdminNavItem, nested = false) => {
    const itemActive = location.pathname === item.path || location.pathname.startsWith(item.path + '/') || (item.key === 'operations' && location.pathname === '/star-admin/overview');
    const fav = prefs.favorites.includes(item.path);
    return (
      <div className="admin-heroui-nav-row" key={item.key}>
        <Button
          fullWidth
          size="md"
          variant={itemActive ? 'flat' : 'light'}
          color={itemActive ? 'primary' : 'default'}
          className={`admin-heroui-nav-btn justify-start ${nested ? 'is-nested' : ''} ${itemActive ? 'is-active' : ''}`}
          startContent={<Icon name={item.icon} className="h-5 w-5 shrink-0"/>}
          onPress={() => go(item.path)}
          aria-current={itemActive ? 'page' : undefined}
        >
          <span className="truncate">{item.label}</span>
        </Button>
        {!prefs.collapsed && item.key !== 'security' && (
          <Tooltip content={fav ? '取消常用' : '加入常用功能'}>
            <Button isIconOnly size="sm" variant="light" color={fav ? 'warning' : 'default'} className={`admin-heroui-star ${fav ? 'is-fav' : ''}`} aria-label={fav ? `取消常用${item.label}` : `加入常用${item.label}`} onPress={() => toggleFavorite(item.path)}>
              <Star size={14} fill={fav ? 'currentColor' : 'none'}/>
            </Button>
          </Tooltip>
        )}
      </div>
    );
  };

  return (
    <div className="admin-shell min-h-screen" data-theme={dark ? 'dark' : 'light'} data-density={prefs.density}>
      <header className="admin-topbar">
        <div className="flex min-w-0 items-center gap-2">
          <button type="button" className="admin-icon-btn lg:hidden" onClick={() => setMobileOpen(v=>!v)} aria-label={mobileOpen ? '关闭菜单' : '打开菜单'}><Menu className="h-5 w-5"/></button>
          <button type="button" className="admin-brand" onClick={() => go(defaultAdminPath(can))} aria-label="Star Share 管理后台首页"><span className="admin-brand-title">Star Share <small>管理后台</small></span></button>
        </div>
        {favoriteItems.length > 0 && (
          <nav className="admin-top-favorites" aria-label="常用功能" title="右键常用功能可移除">
            <span className="admin-top-favorites-label"><Star className="h-3.5 w-3.5" fill="currentColor"/>常用</span>
            {favoriteItems.map(item => {
              const itemActive = active?.item.key === item.key;
              return (
                <Button
                  key={item.key}
                  size="sm"
                  variant={itemActive ? 'flat' : 'light'}
                  color={itemActive ? 'primary' : 'default'}
                  className={`admin-top-favorite-btn ${itemActive ? 'is-active' : ''}`}
                  startContent={<Icon name={item.icon} className="h-3.5 w-3.5 shrink-0"/>}
                  onPress={() => go(item.path)}
                  onContextMenu={(event) => {
                    event.preventDefault();
                    setFavMenu({ path: item.path, label: item.label, x: Math.min(event.clientX, window.innerWidth - 210), y: Math.min(event.clientY, window.innerHeight - 110) });
                  }}
                >
                  {item.label}
                </Button>
              );
            })}
          </nav>
        )}
        <Tooltip content="搜索功能（Ctrl K）" placement="bottom">
          <button type="button" className="admin-command-trigger admin-command-collapsed" onClick={() => setPaletteOpen(true)} aria-label="打开搜索"><Search className="h-4 w-4"/></button>
        </Tooltip>
        <div className="admin-top-actions">
          <Tooltip content={dark ? '切换浅色' : '切换深色'}><button type="button" className="admin-icon-btn" aria-label="切换明暗主题" onClick={() => setPrefs({ theme: dark ? 'light' : 'dark' })}>{dark ? <Sun className="h-4 w-4"/> : <Moon className="h-4 w-4"/>}</button></Tooltip>
          <Tooltip content={prefs.density === 'compact' ? '标准密度' : '紧凑密度'}><button type="button" className="admin-icon-btn hidden md:inline-flex" aria-label="切换信息密度" onClick={() => setPrefs({ density: prefs.density === 'compact' ? 'standard' : 'compact' })}><PanelLeftOpen className="h-4 w-4"/></button></Tooltip>
          <Dropdown placement="bottom-end">
            <DropdownTrigger><Button isIconOnly variant="light" size="sm" aria-label={`通知 ${alerts.length + tasks.length} 条`}><span className="relative"><Bell className="h-4 w-4"/>{(alerts.length + tasks.length) > 0 && <span className="admin-badge-dot">{Math.min(99, alerts.length + tasks.length)}</span>}</span></Button></DropdownTrigger>
            <DropdownMenu aria-label="通知中心">
              {[...alerts.map(a => <DropdownItem key={`alert-${a.key}`} onPress={() => go('/star-admin/overview/performance?tab=alerts')}>{a.level === 'error' ? '严重 · ' : '提醒 · '}{a.title}</DropdownItem>), ...tasks.map(t => <DropdownItem key={`task-${t.id}`} onPress={() => go('/star-admin/service')}>AI 助手 · {t.actor_name || '管理员'} · {t.stage}</DropdownItem>), ...(alerts.length + tasks.length === 0 ? [<DropdownItem key="empty" isDisabled>暂无待关注通知</DropdownItem>] : [])]}
            </DropdownMenu>
          </Dropdown>
          <Button variant="light" size="sm" className="hidden xl:inline-flex" startContent={<Home className="h-4 w-4"/>} onPress={() => window.open('/', '_blank')}>前台首页</Button>
          <Dropdown placement="bottom-end">
            <DropdownTrigger><div role="button" tabIndex={0} className="admin-user-trigger"><User name={principal?.display_name || principal?.username || '管理员'} description={principal?.is_superadmin ? '超级管理员' : principal?.roles?.map(r=>r.name).join('、') || '管理员'} avatarProps={{ fallback:(principal?.display_name || principal?.username || 'A').slice(0,2), color:'primary', size:'sm' }}/></div></DropdownTrigger>
            <DropdownMenu aria-label="管理员菜单">
              <DropdownItem key="security" startContent={<KeyRound className="h-4 w-4"/>} onPress={() => go('/star-admin/security')}>账号安全</DropdownItem>
              <DropdownItem key="logout" color="danger" startContent={<LogOut className="h-4 w-4"/>} onPress={() => void handleLogout()}>退出登录</DropdownItem>
            </DropdownMenu>
          </Dropdown>
        </div>
      </header>
      <div className="admin-layout-body">
        {mobileOpen && <button type="button" className="admin-mobile-backdrop" aria-label="关闭导航" onClick={() => setMobileOpen(false)}/>}
        <aside className={`admin-sidebar ${mobileOpen ? 'is-open' : ''} ${prefs.collapsed ? 'is-collapsed' : ''}`} aria-label="管理后台导航">
          <ScrollShadow className="admin-sidebar-scroll" size={18} hideScrollBar>
            {prefs.collapsed ? (
              <div className="admin-collapsed-nav">
                {groups.map(group => {
                  const childActive = group.items.some(i => location.pathname === i.path || location.pathname.startsWith(i.path + '/'));
                  return (
                    <Tooltip key={group.key} content={group.label} placement="right">
                      <Button isIconOnly size="md" variant={childActive ? 'flat' : 'light'} color={childActive ? 'primary' : 'default'} aria-label={group.label}
                        className="admin-collapsed-group-btn"
                        onPress={() => { setPrefs({ collapsed: false }); setExpanded(prev => prev.includes(group.key) ? prev : [...prev, group.key]); }}>
                        <Icon name={group.icon} className="h-4 w-4"/>
                      </Button>
                    </Tooltip>
                  );
                })}
              </div>
            ) : (
              <Accordion
                aria-label="后台导航分组"
                selectionMode="multiple"
                selectedKeys={expanded}
                onSelectionChange={(keys) => setExpanded(keys === 'all' ? groups.map(g => g.key) : Array.from(keys).map(String))}
                variant="splitted"
                showDivider={false}
                className="admin-heroui-accordion"
                itemClasses={{
                  base: 'admin-heroui-accordion-item',
                  trigger: 'admin-heroui-accordion-trigger',
                  title: 'text-xs font-semibold tracking-wide',
                  startContent: 'text-default-500',
                  content: 'pb-1 pt-0',
                  indicator: 'text-default-400',
                }}
              >
                {groups.map(group => {
                  const childActive = group.items.some(i => location.pathname === i.path || location.pathname.startsWith(i.path + '/'));
                  return (
                    <AccordionItem
                      key={group.key}
                      aria-label={group.label}
                      title={group.label}
                      startContent={<Icon name={group.icon} className="h-4 w-4"/>}
                      className={childActive ? 'has-active' : ''}
                    >
                      <div className="admin-nav-children">{group.items.filter(i => !i.hidden).map(i => renderNavButton(i, true))}</div>
                    </AccordionItem>
                  );
                })}
              </Accordion>
            )}
          </ScrollShadow>
          <Button
            fullWidth
            size="sm"
            variant="light"
            className="admin-collapse-btn"
            isIconOnly={prefs.collapsed}
            startContent={prefs.collapsed ? <PanelLeftOpen className="h-4 w-4"/> : <PanelLeftClose className="h-4 w-4"/>}
            aria-label={prefs.collapsed ? '展开侧边导航' : '收起侧边导航'}
            onPress={() => setPrefs({ collapsed: !prefs.collapsed })}
          >
            {!prefs.collapsed && '收起导航'}
          </Button>
        </aside>
        <div className="admin-content min-w-0 flex-1">
          <div className="admin-breadcrumb"><span>后台</span>{active && <><span>/</span><button type="button" onClick={() => go(active.group.items.find(i=>!i.hidden)?.path || defaultAdminPath(can))}>{active.group.label}</button><span>/</span><strong>{active.item.label}</strong></>}</div>
          <main className="admin-main" id="admin-main-content">
            <Suspense fallback={<div className="flex min-h-[40vh] items-center justify-center"><Spinner size="lg" color="primary" label="正在加载页面…"/></div>}><Outlet/></Suspense>
          </main>
        </div>
      </div>
      {favMenu && (
        <>
          <div className="admin-fav-context-backdrop" onMouseDown={() => setFavMenu(null)}/>
          <div className="admin-fav-context" role="menu" aria-label={`${favMenu.label} 常用功能操作`} style={{ left: favMenu.x, top: favMenu.y }}>
            <div className="admin-fav-context-label">{favMenu.label}</div>
            <Button fullWidth size="sm" color="danger" variant="light" startContent={<Trash2 className="h-4 w-4"/>} onPress={() => { setPrefs({ favorites: prefs.favorites.filter(path => path !== favMenu.path) }); setFavMenu(null); }}>
              从常用功能删除
            </Button>
          </div>
        </>
      )}
      {paletteOpen && <div className="admin-palette-backdrop" role="presentation" onMouseDown={e => { if (e.target === e.currentTarget) setPaletteOpen(false); }}>
        <div className="admin-palette" role="dialog" aria-modal="true" aria-label="搜索后台功能">
          <div className="admin-palette-input"><Search className="h-4 w-4"/><input ref={searchInputRef} value={query} onChange={e=>setQuery(e.target.value)} placeholder="搜索功能、设置、用户或订单…" aria-controls="admin-palette-list" aria-activedescendant={paletteEntries[resultIndex] ? 'admin-result-' + paletteEntries[resultIndex].key : undefined} onKeyDown={e=>{ if(e.key==='ArrowDown'){e.preventDefault();setResultIndex(i=>Math.min(Math.max(0,paletteEntries.length-1),i+1));} else if(e.key==='ArrowUp'){e.preventDefault();setResultIndex(i=>Math.max(0,i-1));} else if(e.key==='Enter' && paletteEntries[resultIndex]){go(paletteEntries[resultIndex].path);} }}/><button type="button" onClick={()=>setPaletteOpen(false)} aria-label="关闭搜索"><X className="h-4 w-4"/></button></div>
          <div className="admin-palette-results" id="admin-palette-list">{paletteEntries.length === 0 ? <div className="admin-empty-hint">没有匹配的功能。输入用户名、邮箱或订单号可直接生成搜索动作。</div> : paletteEntries.map((item,index) => <button type="button" id={'admin-result-' + item.key} key={item.key} className={index===resultIndex?'is-selected':''} onMouseEnter={()=>setResultIndex(index)} onClick={()=>go(item.path)}><Icon name={item.icon}/><span><strong>{item.label}</strong><small>{item.groupLabel}</small></span></button>)}</div>
          <div className="admin-palette-foot"><span>↑↓ 选择</span><span>Enter 打开</span><span>Esc 关闭</span></div>
        </div>
      </div>}
    </div>
  );
};
export default AdminLayout;
