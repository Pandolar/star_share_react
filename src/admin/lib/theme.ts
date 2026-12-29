export type AdminThemeMode = 'system' | 'light' | 'dark';
export type AdminThemePrefs = {
  theme: AdminThemeMode;
  density: 'standard' | 'compact';
  collapsed: boolean;
  favorites: string[];
};

export const ADMIN_PREFS_KEY = 'star_admin_preferences_v2';

export const loadAdminPrefs = (): AdminThemePrefs => {
  try {
    const parsed = JSON.parse(localStorage.getItem(ADMIN_PREFS_KEY) || '{}');
    const raw = parsed?.state && typeof parsed.state === 'object' ? parsed.state : parsed;
    return {
      theme: ['light', 'dark', 'system'].includes(raw.theme) ? raw.theme : 'system',
      density: raw.density === 'compact' ? 'compact' : 'standard',
      collapsed: Boolean(raw.collapsed),
      favorites: Array.isArray(raw.favorites)
        ? raw.favorites.filter((v: unknown): v is string => typeof v === 'string')
        : [],
    };
  } catch {
    return { theme: 'system', density: 'standard', collapsed: false, favorites: [] };
  }
};

export const isAdminDark = (theme: AdminThemeMode, systemDark = false): boolean =>
  theme === 'dark' || (theme === 'system' && systemDark);

/** Synchronizes html.dark, data-admin-theme, data-admin-density and color-scheme. */
export const applyAdminTheme = (
  prefs: Pick<AdminThemePrefs, 'theme' | 'density'>,
  systemDark = false,
): boolean => {
  const dark = isAdminDark(prefs.theme, systemDark);
  const root = document.documentElement;
  root.classList.toggle('dark', dark);
  if (dark) {
    root.dataset.adminTheme = 'dark';
  } else {
    delete root.dataset.adminTheme;
  }
  root.dataset.adminDensity = prefs.density;
  root.style.colorScheme = dark ? 'dark' : 'light';
  return dark;
};

export const applyAdminThemeOnBoot = (): void => {
  if (!window.location.pathname.startsWith('/star-admin')) return;
  const prefs = loadAdminPrefs();
  const systemDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
  applyAdminTheme(prefs, systemDark);
};
