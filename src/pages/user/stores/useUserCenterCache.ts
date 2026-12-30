import { create } from 'zustand';
import { clearRollingNumberHistory } from '../../../admin/ui/rolling-number';
import { getCookie } from '../../../utils/cookies';
import type {
  CompensationItem,
  InviteCashbackOverview,
  LimitUsageData,
  PackageInfoResponse,
  TeamOverview,
} from '../../../services/userApi';
import type { ChatConversation, ChatMessage } from '../../../components/chat/types';
import type { OrderInfo } from '../tabs/orderHistory';
import type { UserInfo } from '../tabs/profile/types';
import type { InviteOverviewData, InviteeRecord } from '../tabs/InviteTab';

export interface PublicInfoCache {
  about_us?: string;
  limited_activity_title?: string;
  limited_activity_content?: string;
}

export interface InviteCacheData {
  overview: InviteOverviewData | null;
  invitees: InviteeRecord[];
  cashbackOverview: InviteCashbackOverview | null;
}

export interface SupportCacheData {
  conversation: ChatConversation | null;
  messages: ChatMessage[];
  hasMore: boolean;
}

export interface LimitUsageCacheData {
  data: LimitUsageData;
  fetchedAt: number;
}

export interface UserCenterCacheMap {
  announcement?: string;
  publicInfo?: PublicInfoCache;
  userInfo?: UserInfo;
  compensations?: CompensationItem[];
  limitUsage?: LimitUsageCacheData;
  packages?: PackageInfoResponse[];
  team?: TeamOverview;
  orders?: OrderInfo[];
  invite?: InviteCacheData;
  support?: SupportCacheData;
}

type CacheKey = keyof UserCenterCacheMap;

interface CacheEntry<T> {
  value: T;
  updatedAt: number;
}

type EntryStore = {
  [K in CacheKey]?: CacheEntry<NonNullable<UserCenterCacheMap[K]>>;
};

interface UserCenterCacheState {
  scope: string;
  entries: EntryStore;
  setEntry: <K extends CacheKey>(key: K, value: NonNullable<UserCenterCacheMap[K]>) => void;
  invalidate: (keys?: CacheKey[]) => void;
  clearAll: () => void;
}

const currentScope = (): string => {
  if (typeof window === 'undefined') return 'ssr';
  return `${getCookie('xuserid') || 'anon'}@${window.location.host}`;
};

export const useUserCenterCache = create<UserCenterCacheState>((set) => ({
  scope: currentScope(),
  entries: {},
  setEntry: (key, value) =>
    set((state) => {
      const scope = currentScope();
      const baseEntries = state.scope === scope ? state.entries : {};
      return {
        scope,
        entries: {
          ...baseEntries,
          [key]: { value, updatedAt: Date.now() },
        },
      };
    }),
  invalidate: (keys) =>
    set((state) => {
      const scope = currentScope();
      if (!keys || keys.length === 0 || state.scope !== scope) {
        return { scope, entries: {} };
      }
      const next = { ...state.entries };
      for (const k of keys) {
        delete next[k];
      }
      return { scope, entries: next };
    }),
  clearAll: () => set({ scope: currentScope(), entries: {} }),
}));

/** Synchronous scope-safe cache read for SWR initial state hydration. */
export function readUserCache<K extends CacheKey>(
  key: K,
): NonNullable<UserCenterCacheMap[K]> | undefined {
  const state = useUserCenterCache.getState();
  if (state.scope !== currentScope()) return undefined;
  return state.entries[key]?.value as NonNullable<UserCenterCacheMap[K]> | undefined;
}

/** Write a cache entry under the current user + host scope. */
export function writeUserCache<K extends CacheKey>(
  key: K,
  value: NonNullable<UserCenterCacheMap[K]>,
): void {
  useUserCenterCache.getState().setEntry(key, value);
}

/** Clear all cached user-center data (call on logout / account switch). */
export function clearUserCenterCache(): void {
  useUserCenterCache.getState().clearAll();
  clearRollingNumberHistory();
}
