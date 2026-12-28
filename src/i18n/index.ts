import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import dayjs from 'dayjs';
import 'dayjs/locale/zh-cn';
import 'dayjs/locale/en';
import zhCommon from './zh-CN/common.json';
import zhUtils from './zh-CN/utils.json';
import zhHome from './zh-CN/home.json';
import zhAuth from './zh-CN/auth.json';
import zhUserSub from './zh-CN/user-sub.json';
import zhUserOrders from './zh-CN/user-orders.json';
import zhUserTeam from './zh-CN/user-team.json';
import zhUserInvite from './zh-CN/user-invite.json';
import zhUserCenter from './zh-CN/user-center.json';
import zhUserProfile from './zh-CN/user-profile.json';
import zhUserMisc from './zh-CN/user-misc.json';
import enCommon from './en-US/common.json';
import enUtils from './en-US/utils.json';
import enHome from './en-US/home.json';
import enAuth from './en-US/auth.json';
import enUserSub from './en-US/user-sub.json';
import enUserOrders from './en-US/user-orders.json';
import enUserTeam from './en-US/user-team.json';
import enUserInvite from './en-US/user-invite.json';
import enUserCenter from './en-US/user-center.json';
import enUserProfile from './en-US/user-profile.json';
import enUserMisc from './en-US/user-misc.json';

const packs = {
  zh: { common: zhCommon, utils: zhUtils, home: zhHome, auth: zhAuth, 'user-sub': zhUserSub, 'user-orders': zhUserOrders, 'user-team': zhUserTeam, 'user-invite': zhUserInvite, 'user-center': zhUserCenter, 'user-profile': zhUserProfile, 'user-misc': zhUserMisc },
  en: { common: enCommon, utils: enUtils, home: enHome, auth: enAuth, 'user-sub': enUserSub, 'user-orders': enUserOrders, 'user-team': enUserTeam, 'user-invite': enUserInvite, 'user-center': enUserCenter, 'user-profile': enUserProfile, 'user-misc': enUserMisc },
};
export const resources = { 'zh-CN': packs.zh, 'en-US': packs.en };

export const LOCALE_STORAGE_KEY = 'star_locale';
export const LOCALES = ['zh-CN', 'en-US'] as const;
export type Locale = (typeof LOCALES)[number];
const DAYJS_LOCALE: Record<Locale, string> = { 'zh-CN': 'zh-cn', 'en-US': 'en' };

export const isLocale = (value: unknown): value is Locale =>
  typeof value === 'string' && (LOCALES as readonly string[]).includes(value);

/** 首次访问：?lang= 参数 > 本地保存的偏好 > 浏览器语言以 en 开头用英文，其余用中文。 */
function detectLocale(): Locale {
  try {
    const fromUrl = new URLSearchParams(window.location.search).get('lang');
    if (isLocale(fromUrl)) return fromUrl;
    const saved = window.localStorage.getItem(LOCALE_STORAGE_KEY);
    if (isLocale(saved)) return saved;
  } catch { /* 隐私模式或禁用存储时忽略 */ }
  if (typeof navigator === 'undefined') return 'zh-CN';
  return (navigator.language || '').toLowerCase().startsWith('en') ? 'en-US' : 'zh-CN';
}

function applyLocaleSideEffects(lng: string) {
  try { document.documentElement.lang = lng; } catch { /* 非浏览器环境 */ }
  dayjs.locale(DAYJS_LOCALE[lng as Locale] ?? 'zh-cn');
}

void i18n.use(initReactI18next).init({
  resources,
  lng: detectLocale(),
  supportedLngs: [...LOCALES],
  fallbackLng: 'zh-CN',
  defaultNS: 'common',
  interpolation: { escapeValue: false },
  returnEmptyString: false,
});
applyLocaleSideEffects(i18n.language);
i18n.on('languageChanged', applyLocaleSideEffects);

export async function setLocale(locale: Locale): Promise<void> {
  try { window.localStorage.setItem(LOCALE_STORAGE_KEY, locale); } catch { /* 忽略存储失败 */ }
  await i18n.changeLanguage(locale);
}

export default i18n;
