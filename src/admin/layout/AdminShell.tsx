import React, { Suspense, useCallback, useEffect, useMemo } from 'react';
import { QueryClientProvider, useQuery } from '@tanstack/react-query';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import '../styles/admin.css';
import { useAdminAuth } from '../../contexts/AdminAuthContext';
import adminApiService from '../../services/adminApi';
import {
  AdminSidebar,
  AdminTopbar,
  CommandPalette,
  MobileNavDrawer,
  PageSkeleton,
  SidebarProvider,
  type AdminAlertItem,
  type AdminTaskItem,
} from '../components';
import { setPendingNavigation } from '../lib/navPending';
import {
  allowedNavigation,
  defaultAdminPath,
  findActiveItem,
  type AdminNavGroup,
  type AdminNavItem,
} from '../lib/navigation';
import { adminQueryClient } from '../lib/queryClient';
import { useAdminUIStore } from '../stores/useAdminUIStore';
import { TooltipProvider } from '../ui';

const AdminShellInner: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { principal, can, canAny, logout } = useAdminAuth();

  const dark = useAdminUIStore((s) => s.dark);
  const density = useAdminUIStore((s) => s.density);
  const collapsed = useAdminUIStore((s) => s.collapsed);
  const paletteOpen = useAdminUIStore((s) => s.paletteOpen);
  const setCollapsed = useAdminUIStore((s) => s.setCollapsed);
  const setPaletteOpen = useAdminUIStore((s) => s.setPaletteOpen);
  const toggleTheme = useAdminUIStore((s) => s.toggleTheme);
  const toggleDensity = useAdminUIStore((s) => s.toggleDensity);
  const syncSystemDark = useAdminUIStore((s) => s.syncSystemDark);
  const syncDocumentTheme = useAdminUIStore((s) => s.syncDocumentTheme);

  const groups = useMemo(() => allowedNavigation(can, canAny), [can, canAny]);
  const active = useMemo(() => findActiveItem(location.pathname), [location.pathname]);
  const activeGroup: AdminNavGroup | undefined = useMemo(
    () => groups.find((g) => g.key === active?.group.key) || groups[0],
    [groups, active?.group.key],
  );

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const sync = () => syncSystemDark(media.matches);
    sync();
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, [syncSystemDark]);

  useEffect(() => {
    const prevGutter = document.documentElement.style.scrollbarGutter;
    document.documentElement.style.scrollbarGutter = 'auto';
    syncDocumentTheme();
    return () => {
      delete document.documentElement.dataset.adminDensity;
      document.documentElement.style.scrollbarGutter = prevGutter;
    };
  }, [syncDocumentTheme]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setPaletteOpen(!useAdminUIStore.getState().paletteOpen);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [setPaletteOpen]);

  const canPerfAlerts = can('performance.read');
  const canCsTasks = can('customer_service.conversation.read');

  const { data: alerts = [] } = useQuery<AdminAlertItem[]>({
    queryKey: ['admin', 'notices', 'alerts'],
    enabled: canPerfAlerts,
    refetchInterval: 30_000,
    queryFn: async () => {
      const data = await adminApiService.getPerformanceAlerts();
      return (data.alerts || [])
        .filter((a) => !a.acknowledged)
        .map((a) => ({ key: a.key, title: a.title, level: a.level }));
    },
  });

  const { data: tasks = [] } = useQuery<AdminTaskItem[]>({
    queryKey: ['admin', 'notices', 'cs-tasks'],
    enabled: canCsTasks,
    refetchInterval: 30_000,
    queryFn: async () => {
      const data = await adminApiService.getCsAssistTasks();
      return (data.active || []).map((t) => ({
        id: t.id,
        conversation_id: t.conversation_id || 0,
        status: t.status,
        stage: t.stage,
        actor_name: t.actor_name,
      }));
    },
  });

  const go = useCallback(
    (path: string) => {
      setPendingNavigation(path);
      setPaletteOpen(false);
      if (location.pathname + location.search !== path) {
        navigate(path);
      }
      window.setTimeout(() => setPendingNavigation(null), 1200);
    },
    [location.pathname, location.search, navigate, setPaletteOpen],
  );

  const handleLogout = useCallback(async () => {
    await logout();
    navigate('/star-admin/login', { replace: true });
  }, [logout, navigate]);

  const isItemActive = useCallback(
    (item: AdminNavItem) =>
      location.pathname === item.path ||
      location.pathname.startsWith(item.path + '/') ||
      (item.key === 'operations' && location.pathname === '/star-admin/overview') ||
      (item.key === 'users' && location.pathname === '/star-admin/users-old'),
    [location.pathname],
  );

  const displayName = principal?.display_name || principal?.username || '管理员';
  const roleLabel = principal?.is_superadmin
    ? '超级管理员'
    : principal?.roles?.map((r) => r.name).join('、') || '管理员';

  return (
    <TooltipProvider delayDuration={180}>
      <SidebarProvider collapsed={collapsed} onCollapsedChange={setCollapsed}>
          <div
            className="admin-v2 a-paper-shell flex min-h-dvh w-full max-w-full overflow-x-hidden md:h-dvh md:overflow-hidden"
            data-theme={dark ? 'dark' : 'light'}
            data-density={density}
          >
            <AdminSidebar
              groups={groups}
              activeGroupKey={activeGroup?.key}
              isItemActive={isItemActive}
              displayName={displayName}
              roleLabel={roleLabel}
              onNavigate={go}
              onHome={() => go(defaultAdminPath(can))}
              onSecurity={() => go('/star-admin/security')}
              onLogout={() => void handleLogout()}
            />

            {/* Veynode elevated workspace sheet floating over dotted paper */}
            <div className="a-sidebar-inset flex min-h-0 min-w-0 flex-1 flex-col overflow-x-hidden bg-[var(--a-surface)] md:my-2 md:mr-2 md:overflow-hidden">
              <AdminTopbar
                activeGroup={activeGroup}
                activeItemLabel={active?.item.label}
                isItemActive={isItemActive}
                dark={dark}
                density={density}
                displayName={displayName}
                roleLabel={roleLabel}
                alerts={alerts}
                tasks={tasks}
                onNavigate={go}
                onOpenSearch={() => setPaletteOpen(true)}
                onToggleTheme={toggleTheme}
                onToggleDensity={toggleDensity}
                onSecurity={() => go('/star-admin/security')}
                onLogout={() => void handleLogout()}
              />

              <main
                id="admin-main-content"
                className="flex min-h-0 min-w-0 w-full flex-1 flex-col overflow-x-hidden md:overflow-y-auto"
              >
                <Suspense fallback={<PageSkeleton />}>
                  <Outlet />
                </Suspense>
              </main>
            </div>

            <MobileNavDrawer
              groups={groups}
              isItemActive={isItemActive}
              dark={dark}
              displayName={displayName}
              roleLabel={roleLabel}
              onNavigate={go}
              onToggleTheme={toggleTheme}
              onLogout={() => void handleLogout()}
            />

            <CommandPalette
              open={paletteOpen}
              onOpenChange={setPaletteOpen}
              can={can}
              canAny={canAny}
              onNavigate={go}
            />
          </div>
      </SidebarProvider>
    </TooltipProvider>
  );
};

const AdminShell: React.FC = () => (
  <QueryClientProvider client={adminQueryClient}>
    <AdminShellInner />
  </QueryClientProvider>
);

export default AdminShell;
