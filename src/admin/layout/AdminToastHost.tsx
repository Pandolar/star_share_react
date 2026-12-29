import React, { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { useAdminUIStore } from '../stores/useAdminUIStore';
import { AdminToaster } from '../ui';

/**
 * Global route-aware Toaster for every /star-admin/* route — including
 * standalone routes outside AdminShell such as /star-admin/login and /star-admin/service.
 * Subscribes directly to Zustand useAdminUIStore for instant light/dark synchronization.
 */
export const AdminToastHost: React.FC = () => {
  const location = useLocation();
  const isAdminRoute = location.pathname.startsWith('/star-admin');
  const dark = useAdminUIStore((s) => s.dark);
  const syncSystemDark = useAdminUIStore((s) => s.syncSystemDark);
  const syncDocumentTheme = useAdminUIStore((s) => s.syncDocumentTheme);

  useEffect(() => {
    if (!isAdminRoute) return;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const sync = () => syncSystemDark(media.matches);
    sync();
    syncDocumentTheme();
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, [isAdminRoute, syncSystemDark, syncDocumentTheme]);

  if (!isAdminRoute) return null;
  return <AdminToaster dark={dark} />;
};
