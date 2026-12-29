import React, { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { RefreshCw } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { useAdminAuth } from '../../../contexts/AdminAuthContext';
import adminApiService from '../../../services/adminApi';
import { PageHeader, SegmentedControl } from '../../components';
import {
  Button,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
} from '../../ui';
import { OverviewCenterTabs } from './overviewPrimitives';
import {
  ConversationsPanel,
  EndpointsPanel,
  LimitsPanel,
  LoginPanel,
  SummaryPanel,
} from './PerformanceCoreTabs';
import {
  AlertsPanel,
  BusinessPanel,
  JobsPanel,
  ResourcesPanel,
  SettingsPanel,
} from './PerformanceOpsTabs';

type RangeKey = '15m' | '1h' | '6h' | '24h' | '7d' | '30d';

const RANGES: Array<{ key: RangeKey; label: string; minutes: number }> = [
  { key: '15m', label: '近 15 分钟', minutes: 15 },
  { key: '1h', label: '近 1 小时', minutes: 60 },
  { key: '6h', label: '近 6 小时', minutes: 360 },
  { key: '24h', label: '近 24 小时', minutes: 1440 },
  { key: '7d', label: '近 7 天', minutes: 10080 },
  { key: '30d', label: '近 30 天', minutes: 43200 },
];

const TABS = [
  { key: 'summary', label: '健康总览' },
  { key: 'endpoints', label: '接口分析' },
  { key: 'login', label: '登录质量' },
  { key: 'limits', label: '限速与计费' },
  { key: 'conversations', label: '对话耗时' },
  { key: 'resources', label: '系统与资源' },
  { key: 'jobs', label: '定时任务' },
  { key: 'business', label: '业务链路' },
  { key: 'alerts', label: '告警' },
  { key: 'settings', label: '采集设置' },
];

const PerformanceCenterPage: React.FC = () => {
  const { can } = useAdminAuth();
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') || 'summary';
  const [range, setRange] = useState<RangeKey>('1h');
  const [auto, setAuto] = useState(true);
  const [clock, setClock] = useState(0);
  const [refreshKey, setRefreshKey] = useState(0);

  const setTab = (next: string) => {
    const nextParams = new URLSearchParams(params);
    nextParams.set('tab', next);
    setParams(nextParams, { replace: true });
  };

  const rangeMinutes = RANGES.find((r) => r.key === range)?.minutes || 60;

  const { data: autoSettings } = useQuery({
    queryKey: ['admin', 'performance', 'auto-refresh-settings'],
    enabled: auto,
    staleTime: 60_000,
    queryFn: () => adminApiService.getPerformanceSettings(),
  });

  const refreshSeconds = Math.max(2, Number(autoSettings?.config.api_seconds || 5));

  useEffect(() => {
    if (!auto) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) setClock((v) => v + 1);
    }, refreshSeconds * 1000);
    return () => window.clearInterval(timer);
  }, [auto, refreshSeconds]);

  const { start, end, periodKey } = useMemo(() => {
    const endAt = new Date();
    const startAt = new Date(endAt.getTime() - rangeMinutes * 60_000);
    return {
      start: startAt.toISOString(),
      end: endAt.toISOString(),
      periodKey: `${range}-${clock}-${refreshKey}`,
    };
  }, [range, rangeMinutes, clock, refreshKey]);

  const canDiagnosis = can('performance.diagnosis.read');

  return (
    <div className="flex flex-col pb-8">
      <div className="px-4 pt-4 md:px-6 md:pt-5">
        <OverviewCenterTabs active="performance" />
      </div>

      <PageHeader
        title="性能数据中心"
        description="实时掌握应用、接口、登录、限速计费与对话链路健康；指标由低开销批量聚合产生。"
        actions={
          <>
            <Select value={range} onValueChange={(v) => setRange(v as RangeKey)}>
              <SelectTrigger aria-label="时间范围" className="w-36">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {RANGES.map((r) => (
                  <SelectItem key={r.key} value={r.key}>
                    {r.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <label className="inline-flex h-[var(--a-control-h,34px)] cursor-pointer items-center gap-2 rounded-lg border border-[var(--a-border)] bg-[var(--a-surface)] px-3 text-[13px] text-[var(--a-fg)]">
              <Switch checked={auto} onCheckedChange={setAuto} aria-label="自动刷新" />
              <span className="whitespace-nowrap">自动刷新</span>
            </label>

            <Button variant="outline" size="sm" onClick={() => setRefreshKey((v) => v + 1)}>
              <RefreshCw className="h-3.5 w-3.5" />
              刷新
            </Button>
          </>
        }
      />

      <div className="space-y-5 px-4 md:px-6">
        <SegmentedControl
          ariaLabel="性能分析页签"
          value={tab}
          onChange={setTab}
          items={TABS}
        />

        {tab === 'summary' && (
          <SummaryPanel
            periodKey={periodKey}
            start={start}
            end={end}
            canDiagnosis={canDiagnosis}
            onOpenTab={setTab}
          />
        )}
        {tab === 'endpoints' && (
          <EndpointsPanel
            periodKey={periodKey}
            start={start}
            end={end}
            canDiagnosis={canDiagnosis}
          />
        )}
        {tab === 'login' && <LoginPanel periodKey={periodKey} start={start} end={end} />}
        {tab === 'limits' && <LimitsPanel periodKey={periodKey} start={start} end={end} />}
        {tab === 'conversations' && (
          <ConversationsPanel periodKey={periodKey} start={start} end={end} />
        )}
        {tab === 'resources' && <ResourcesPanel periodKey={periodKey} start={start} end={end} />}
        {tab === 'jobs' && <JobsPanel periodKey={periodKey} start={start} end={end} />}
        {tab === 'business' && <BusinessPanel periodKey={periodKey} start={start} end={end} />}
        {tab === 'alerts' && <AlertsPanel periodKey={periodKey} onOpenTab={setTab} />}
        {tab === 'settings' && <SettingsPanel />}
      </div>
    </div>
  );
};

export default PerformanceCenterPage;
