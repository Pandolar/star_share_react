import { useCallback, useEffect, useRef, useState } from 'react';
import { limitUsageApi, LimitUsageData } from '../services/userApi';
import { readUserCache, writeUserCache } from '../pages/user/stores/useUserCenterCache';
import i18n from '../i18n';

export interface LimitUsageState {
  data: LimitUsageData | null;
  fetchedAt: number;
  loading: boolean;
  error: string;
  refetch: () => Promise<void>;
}

/**
 * 拉取当前用户额度使用详情的共享 Hook（支持 SWR 缓存与无感后台刷新）。
 * 供个人主页的套餐卡片（展示配额规则）和使用额度区块复用，避免重复请求与骨架屏闪烁。
 */
export function useLimitUsage(enabled = true, live = true): LimitUsageState {
  const initialCache = enabled ? readUserCache('limitUsage') : undefined;
  const [fetchedAt, setFetchedAt] = useState(() => initialCache?.fetchedAt ?? 0);
  const fetching = useRef(false);
  const [data, setData] = useState<LimitUsageData | null>(() => initialCache?.data ?? null);
  const hasDataRef = useRef(Boolean(initialCache?.data));
  const [loading, setLoading] = useState(() => enabled && !initialCache?.data);
  const [error, setError] = useState('');

  const fetchUsage = useCallback(async (silent = false) => {
    if (fetching.current) return;
    fetching.current = true;
    const isSilent = silent && hasDataRef.current;
    try {
      if (!isSilent) setLoading(true);
      setError('');
      const resp = await limitUsageApi.getUsage();
      if (resp.code === 20000) {
        const now = Date.now();
        hasDataRef.current = true;
        setFetchedAt(now);
        setData(resp.data);
        writeUserCache('limitUsage', { data: resp.data, fetchedAt: now });
      } else if (!hasDataRef.current) {
        setError(resp.msg || i18n.t('utils:limitUsage.fetchFailed'));
      }
    } catch (err) {
      if (!hasDataRef.current) {
        setError(err instanceof Error ? err.message : i18n.t('utils:limitUsage.networkError'));
      }
    } finally {
      fetching.current = false;
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (enabled) void fetchUsage(hasDataRef.current);
  }, [enabled, fetchUsage]);

  useEffect(() => {
    if (!enabled || !live || !data || error || loading) return;
    // 所有分组共用一个恢复请求；后台标签回到前台时再与服务端同步。
    let next = Infinity;
    for (const item of data.limits) {
      if (item.limit > 0 && item.reset_in_seconds != null && item.reset_in_seconds > 0) {
        next = Math.min(next, fetchedAt + item.reset_in_seconds * 1000);
      }
    }
    const refresh = () => {
      if (!document.hidden) void fetchUsage(true);
    };
    const timer = Number.isFinite(next) ? window.setTimeout(refresh, Math.min(2147483647, Math.max(0, next - Date.now()) + 250)) : undefined;
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('pageshow', refresh);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('pageshow', refresh);
    };
  }, [enabled, live, data, error, loading, fetchedAt, fetchUsage]);

  const refetch = useCallback(() => fetchUsage(false), [fetchUsage]);

  return { data, fetchedAt, loading, error, refetch };
}

/**
 * 将额度详情归纳为一句套餐配额规则描述，例如「Plus 套餐 · 每 3小时 40 次」。
 * 取窗口配额最大的限速项作为主规则；无可用额度时返回 null。
 */
export function summarizeQuotaRule(data: LimitUsageData | null): string | null {
  if (!data || !data.limits || data.limits.length === 0) return null;
  const usable = data.limits.filter((it) => it.limit > 0);
  if (usable.length === 0) return null;
  // 取上限最大的项作为该套餐的主配额规则
  const main = usable.reduce((a, b) => (b.limit > a.limit ? b : a));
  const level = data.package_level && data.package_level !== 'default' ? data.package_level : '';
  const prefix = level ? i18n.t('utils:limitUsage.packagePrefix', { level }) : '';
  return `${prefix}${i18n.t('utils:limitUsage.quotaRule', { window: main.window, limit: main.limit })}`;
}
