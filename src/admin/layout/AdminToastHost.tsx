import React, { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { useAdminUIStore } from '../stores/useAdminUIStore';
import { AdminToaster } from '../ui/toaster';
import '../styles/admin.css';

/**
 * Global route-aware Toaster for the entire application:
 * - On /star-admin/*: synchronizes dark/light theme with Zustand useAdminUIStore
 * - On all user / storefront / auth / distributor routes: renders in crisp light mode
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

  return <AdminToaster dark={isAdminRoute ? dark : false} />;
};
