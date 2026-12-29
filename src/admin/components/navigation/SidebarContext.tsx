import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';

export type ViewportTier = 'mobile' | 'tablet' | 'desktop';

interface SidebarContextValue {
  tier: ViewportTier;
  /** True when desktop/tablet sidebar renders in compact 56px icon-rail mode */
  isRail: boolean;
  /** User-chosen desktop collapse preference */
  userCollapsed: boolean;
  toggleCollapsed: () => void;
  mobileOpen: boolean;
  setMobileOpen: (open: boolean) => void;
}

const SidebarContext = createContext<SidebarContextValue | null>(null);

function detectTier(): ViewportTier {
  if (typeof window === 'undefined') return 'desktop';
  const w = window.innerWidth;
  if (w < 768) return 'mobile';
  if (w < 1280) return 'tablet';
  return 'desktop';
}

export const SidebarProvider: React.FC<{
  collapsed: boolean;
  onCollapsedChange: (next: boolean) => void;
  children: React.ReactNode;
}> = ({ collapsed, onCollapsedChange, children }) => {
  const [tier, setTier] = useState<ViewportTier>(detectTier);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    const sync = () => {
      const next = detectTier();
      setTier(next);
      if (next !== 'mobile') setMobileOpen(false);
    };
    window.addEventListener('resize', sync);
    return () => window.removeEventListener('resize', sync);
  }, []);

  const toggleCollapsed = useCallback(() => {
    onCollapsedChange(!collapsed);
  }, [collapsed, onCollapsedChange]);

  // Keyboard shortcut: Cmd/Ctrl + B toggles desktop sidebar width
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        if (tier === 'mobile') setMobileOpen((v) => !v);
        else toggleCollapsed();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [tier, toggleCollapsed]);

  const isRail = tier === 'tablet' || (tier === 'desktop' && collapsed);

  return (
    <SidebarContext.Provider
      value={{
        tier,
        isRail,
        userCollapsed: collapsed,
        toggleCollapsed,
        mobileOpen,
        setMobileOpen,
      }}
    >
      {children}
    </SidebarContext.Provider>
  );
};

export function useSidebar(): SidebarContextValue {
  const ctx = useContext(SidebarContext);
  if (!ctx) throw new Error('useSidebar must be used within SidebarProvider');
  return ctx;
}
