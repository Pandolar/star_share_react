import React, { useMemo, useState } from 'react';
import dayjs from 'dayjs';
import { Download, RefreshCw } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { useAdminAuth } from '../../../contexts/AdminAuthContext';
import adminApiService from '../../../services/adminApi';
import { EmptyState, FormField, PageHeader, SegmentedControl } from '../../components';
import { adminToast, Alert, Button, Card, CardContent, Input } from '../../ui';
import { BusinessOverviewTab } from './BusinessOverviewTab';
import { OverviewCenterTabs } from './overviewPrimitives';
import {
  UsageActivityPanel,
  UsageModelsPanel,
  UsageOverviewPanel,
  UsageSubscriptionsPanel,
  UsageUsersPanel,
} from './UsageDetailPanels';

const TABS = [
  { key: 'business', label: '经营概览' },
  { key: 'overview', label: '对话使用' },
  { key: 'models', label: '模型分析' },
  { key: 'users', label: '用户明细' },
  { key: 'activity', label: '活跃与留存' },
  { key: 'subscriptions', label: '套餐使用覆盖' },
];

const UsageAnalyticsPage: React.FC = () => {
  const { can } = useAdminAuth();
  const canExportUsage = can('analytics.usage.export');
  const canReadUserUsage = can('analytics.usage.user.read');

  const [searchParams, setSearchParams] = useSearchParams();
  const tab = searchParams.get('tab') || 'business';
  const setTab = (next: string) => {
    const p = new URLSearchParams(searchParams);
    p.set('tab', next);
    setSearchParams(p, { replace: true });
  };

  const [startDate, setStartDate] = useState(() => dayjs().subtract(29, 'day').format('YYYY-MM-DD'));
  const [endDate, setEndDate] = useState(() => dayjs().format('YYYY-MM-DD'));
  const [applied, setApplied] = useState({ startDate, endDate });
  const [tick, setTick] = useState(0);
  const [exporting, setExporting] = useState(false);

  const dateParams = useMemo(
    () => ({ start_date: applied.startDate, end_date: applied.endDate }),
    [applied],
  );

  const applyDates = () => {
    const s = dayjs(startDate);
    const e = dayjs(endDate);
    if (!s.isValid() || !e.isValid()) {
      adminToast.warning('请选择有效的日期');
      return;
    }
    if (s.isAfter(e)) {
      adminToast.warning('开始日期不能晚于结束日期');
      return;
    }
    if (e.diff(s, 'day') + 1 > 365) {
      adminToast.warning('统计区间最多 365 天');
      return;
    }
    setApplied({ startDate, endDate });
  };

  const applyPreset = (days: number) => {
    const s = dayjs().subtract(days - 1, 'day').format('YYYY-MM-DD');
    const e = dayjs().format('YYYY-MM-DD');
    setStartDate(s);
    setEndDate(e);
    setApplied({ startDate: s, endDate: e });
  };

  const exportUsage = async () => {
    setExporting(true);
    try {
      const text = await adminApiService.exportUsage({
        start_date: applied.startDate,
        end_date: applied.endDate,
      });
      const blob = new Blob([text], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `user-usage-${applied.startDate}-${applied.endDate}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      adminToast.success('用量 CSV 已开始下载');
    } catch (e) {
      adminToast.error(e instanceof Error ? e.message : '导出失败');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="flex flex-col pb-8">
      <div className="px-4 pt-4 md:px-6 md:pt-5">
        <OverviewCenterTabs active="operations" />
      </div>

      <PageHeader
        title="运营数据中心"
        description="经营表现、用户活跃与每日模型使用统计；只记录聚合计数，不采集任何聊天正文。"
        actions={
          tab !== 'business' ? (
            <>
              <Button size="xs" variant="secondary" onClick={() => applyPreset(7)}>
                近 7 天
              </Button>
              <Button size="xs" variant="secondary" onClick={() => applyPreset(30)}>
                近 30 天
              </Button>
              <Button size="xs" variant="secondary" onClick={() => applyPreset(90)}>
                近 90 天
              </Button>
              <Button size="sm" variant="outline" onClick={() => setTick((v) => v + 1)}>
                <RefreshCw className="h-3.5 w-3.5" />
                刷新
              </Button>
              {canExportUsage && (
                <Button
                  size="sm"
                  variant="outline"
                  loading={exporting}
                  onClick={() => void exportUsage()}
                >
                  <Download className="h-3.5 w-3.5" />
                  导出用量 CSV
                </Button>
              )}
            </>
          ) : undefined
        }
      />

      <div className="space-y-5 px-4 md:px-6">
        {tab !== 'business' && (
          <Card>
            <CardContent className="flex flex-wrap items-end gap-3 py-3.5">
              <FormField htmlFor="usage-start-date" label="开始日期" className="w-40">
                <Input
                  id="usage-start-date"
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                />
              </FormField>
              <FormField htmlFor="usage-end-date" label="结束日期" className="w-40">
                <Input
                  id="usage-end-date"
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                />
              </FormField>
              <Button size="sm" variant="primary" onClick={applyDates}>
                应用日期
              </Button>
              <span className="ml-auto text-xs text-[var(--a-fg-subtle)]">
                数据按上海自然日聚合；今日为截至最近落库周期的统计。
              </span>
            </CardContent>
          </Card>
        )}

        <SegmentedControl ariaLabel="运营分析页签" value={tab} onChange={setTab} items={TABS} />

        {tab === 'business' && <BusinessOverviewTab />}
        {tab === 'overview' && <UsageOverviewPanel params={dateParams} refreshTick={tick} />}
        {tab === 'models' && <UsageModelsPanel params={dateParams} refreshTick={tick} />}
        {tab === 'users' &&
          (canReadUserUsage ? (
            <UsageUsersPanel params={dateParams} refreshTick={tick} />
          ) : (
            <Card>
              <CardContent className="py-12">
                <EmptyState
                  title="暂无查看具体用户用量的权限"
                  description="需要 analytics.usage.user.read 权限；全站匿名趋势仍可查看。"
                />
              </CardContent>
            </Card>
          ))}
        {tab === 'activity' && <UsageActivityPanel params={dateParams} refreshTick={tick} />}
        {tab === 'subscriptions' && (
          <UsageSubscriptionsPanel params={dateParams} refreshTick={tick} />
        )}

        {tab !== 'business' && (
          <Alert tone="info" title="隐私与口径">
            本页不展示问题、模型回复、附件或会话编号。默认有效提问仅统计后置确认计费成功的次数；额度消耗按模型权重累计；每日模型明细保留 365 天，旧数据无法追溯补造。
          </Alert>
        )}
      </div>
    </div>
  );
};

export default UsageAnalyticsPage;
