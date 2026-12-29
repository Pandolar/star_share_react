import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import {
  ADMIN_PREFS_KEY,
  applyAdminTheme,
  isAdminDark,
  loadAdminPrefs,
  type AdminThemeMode,
} from '../lib/theme';

const getInitialSystemDark = (): boolean =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-color-scheme: dark)').matches;

const initialPrefs = loadAdminPrefs();
const initialSystemDark = getInitialSystemDark();

export interface AdminUIState {
  theme: AdminThemeMode;
  density: 'standard' | 'compact';
  collapsed: boolean;
  favorites: string[];
  systemDark: boolean;
  dark: boolean;
  paletteOpen: boolean;

  setTheme: (theme: AdminThemeMode) => void;
  toggleTheme: () => void;
  setDensity: (density: 'standard' | 'compact') => void;
  toggleDensity: () => void;
  setCollapsed: (collapsed: boolean) => void;
  toggleCollapsed: () => void;
  setPaletteOpen: (open: boolean) => void;
  syncSystemDark: (systemDark: boolean) => void;
  syncDocumentTheme: () => void;
}

/**
 * Unified Zustand store for Star Share Admin UI state.
 * Shared across AdminShell, AdminLoginPage, CustomerServicePage, and AdminToastHost
 * so theme, density, sidebar state, and command palette stay 100% reactive in sync.
 */
export const useAdminUIStore = create<AdminUIState>()(
  persist(
    (set, get) => ({
      theme: initialPrefs.theme,
      density: initialPrefs.density,
      collapsed: initialPrefs.collapsed,
      favorites: initialPrefs.favorites,
      systemDark: initialSystemDark,
      dark: isAdminDark(initialPrefs.theme, initialSystemDark),
      paletteOpen: false,

      setTheme: (theme) => {
        const systemDark = get().systemDark;
        const dark = applyAdminTheme({ theme, density: get().density }, systemDark);
        set({ theme, dark });
      },

      toggleTheme: () => {
        const nextTheme: AdminThemeMode = get().dark ? 'light' : 'dark';
        get().setTheme(nextTheme);
      },

      setDensity: (density) => {
        applyAdminTheme({ theme: get().theme, density }, get().systemDark);
        set({ density });
      },

      toggleDensity: () => {
        const nextDensity = get().density === 'compact' ? 'standard' : 'compact';
        get().setDensity(nextDensity);
      },

      setCollapsed: (collapsed) => set({ collapsed }),

      toggleCollapsed: () => set((state) => ({ collapsed: !state.collapsed })),

      setPaletteOpen: (paletteOpen) => set({ paletteOpen }),

      syncSystemDark: (systemDark) => {
        const { theme, density } = get();
        const dark = applyAdminTheme({ theme, density }, systemDark);
        set({ systemDark, dark });
      },

      syncDocumentTheme: () => {
        const { theme, density, systemDark } = get();
        const dark = applyAdminTheme({ theme, density }, systemDark);
        if (dark !== get().dark) set({ dark });
      },
    }),
    {
      name: ADMIN_PREFS_KEY,
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        theme: state.theme,
        density: state.density,
        collapsed: state.collapsed,
        favorites: state.favorites,
      }),
      onRehydrateStorage: () => (state) => {
        if (!state) return;
        const systemDark = getInitialSystemDark();
        state.systemDark = systemDark;
        state.dark = isAdminDark(state.theme, systemDark);
      },
    },
  ),
);
