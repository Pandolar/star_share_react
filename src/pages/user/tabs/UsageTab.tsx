import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Activity, RefreshCw, Zap } from 'lucide-react';
import { Alert, Button, Card, CardContent } from '../../../admin/ui';
import { QuotaCardSkeleton } from '../components/UserLoadingSkeleton';
import { resetQuotaApi } from '../../../services/userApi';
import { QuotaCards, type QuotaProps } from './QuotaCards';
import { useLimitUsage } from '../../../hooks/useLimitUsage';
import { ResetQuotaModal } from '../../../components/ResetQuotaModal';
import { useWhiteLabel } from '../../../contexts/WhiteLabelContext';
import ExpiredPackageNotice from '../../../components/user/ExpiredPackageNotice';
import { useIsMobile } from '../../../hooks/useIsMobile';
import { formatMoney } from '../../../i18n/format';

export const UsageSection: React.FC<Partial<QuotaProps>> = ({ usage, user, team }) => {
  const { t } = useTranslation('user-orders');
  const mobile = useIsMobile();
  const own = useLimitUsage(!usage);
  const state = usage ?? own;
  const { data, loading, error, refetch: fetchUsage } = state;
  // Paid quota reset is independently controlled per site.
  const { features } = useWhiteLabel();
  const [resetInfo, setResetInfo] = useState<{ enabled: boolean; eligible: boolean; price: number } | null>(null);
  const [resetModalOpen, setResetModalOpen] = useState(false);
  useEffect(() => {
    if (!features.reset_quota) {
      setResetInfo(null);
      return;
    }
    let cancelled = false;
    resetQuotaApi.getInfo().then((res) => {
      if (!cancelled && res.code === 20000 && res.data) setResetInfo(res.data);
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [features.reset_quota]);
  const showReset = Boolean(features.reset_quota && resetInfo?.enabled && resetInfo?.eligible);

  // 深链：限速提醒等场景通过 ?action=reset_quota 直达，自动打开重置弹窗
  const [searchParams, setSearchParams] = useSearchParams();
  useEffect(() => {
    if (searchParams.get('action') !== 'reset_quota') return;
    if (!resetInfo) return; // 等信息就绪再决定
    if (showReset) setResetModalOpen(true);
    // 消费掉该参数，避免刷新/关闭后重复触发
    const params = new URLSearchParams(searchParams);
    params.delete('action');
    setSearchParams(params, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetInfo, showReset]);

  return (
    <div className="space-y-4">
      {(!mobile || features.online_purchase) && <ExpiredPackageNotice expired={data?.expired_package} />}
      {/* 区块标题 */}
      <div className={`flex flex-wrap items-center gap-3 ${mobile ? 'justify-end' : 'justify-between'}`}>
        {!mobile && (
          <div className="flex items-center gap-2">
            <Activity size={18} className="text-[var(--a-primary-text)]" />
            <h2 className="text-lg font-bold text-[var(--a-fg)]">{t('usage.title')}</h2>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          {showReset && (
            <Button
              size="sm"
              variant="warningSoft"
              onClick={() => setResetModalOpen(true)}
            >
              <Zap size={14} />
              {t('usage.resetQuota', { price: formatMoney(resetInfo?.price ?? 0) })}
            </Button>
          )}
          <Button
            size="sm"
            variant="ghost"
            className="text-[var(--a-primary-text)] hover:text-[var(--a-primary-text)]"
            onClick={fetchUsage}
            loading={loading}
          >
            {!loading && <RefreshCw size={14} />}
            {t('actions.refresh')}
          </Button>
        </div>
      </div>

      {loading && !data && <QuotaCardSkeleton rows={3} label={t('state.loading')} />}

      {error && (
        <Card>
          <CardContent className="p-6">
            <Alert tone="danger" title={t('state.loadFailed')}>
              <p className="text-sm text-[var(--a-fg-muted)]">{error}</p>
              <Button size="sm" variant="primary" className="mt-3" onClick={fetchUsage}>
                {t('actions.retry')}
              </Button>
            </Alert>
          </CardContent>
        </Card>
      )}

      {!error && data && (
        <>
          {data.limits.length === 0 ? (
            <Card>
              <CardContent className="p-8 text-center text-sm text-[var(--a-fg-muted)]">
                {t('usage.empty')}
              </CardContent>
            </Card>
          ) : (
            <QuotaCards usage={state} user={user} team={team} />
          )}

          {/* 可配置的消耗规则说明 */}
          {data.usage_note && (
            <Alert tone="info">
              <div className="whitespace-pre-wrap break-words text-sm leading-6 text-[var(--a-fg)]">
                {data.usage_note}
              </div>
            </Alert>
          )}
        </>
      )}

      {/* 付费重置配额支付弹窗 */}
      <ResetQuotaModal
        isOpen={resetModalOpen}
        price={resetInfo?.price ?? 0}
        onClose={() => setResetModalOpen(false)}
      />
    </div>
  );
};

export default UsageSection;
