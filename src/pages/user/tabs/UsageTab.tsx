import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Card, CardBody, Spinner, Button } from '@heroui/react';
import { Activity, AlertCircle, RefreshCw, Info, Zap } from 'lucide-react';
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
        {!mobile && <div className="flex items-center gap-2">
          <Activity size={18} className="text-primary" />
          <h2 className="text-lg font-bold text-default-900">{t('usage.title')}</h2>
        </div>}
        <div className="flex flex-wrap items-center gap-2">
          {showReset && (
            <Button
              size="sm"
              color="warning"
              variant="flat"
              startContent={<Zap size={14} />}
              onPress={() => setResetModalOpen(true)}
            >
              {t('usage.resetQuota', { price: formatMoney(resetInfo?.price ?? 0) })}
            </Button>
          )}
          <Button
            size="sm"
            variant="light"
            color="primary"
            startContent={<RefreshCw size={14} />}
            onPress={fetchUsage}
            isLoading={loading}
          >
            {t('actions.refresh')}
          </Button>
        </div>
      </div>

      {loading && !data && (
        <Card>
          <CardBody className="p-6">
            <div className="flex items-center justify-center py-10">
              <Spinner size="lg" color="primary" />
              <span className="ml-3 text-default-600">{t('state.loading')}</span>
            </div>
          </CardBody>
        </Card>
      )}

      {error && (
        <Card>
          <CardBody className="p-6">
            <div className="flex items-start gap-4 p-4 bg-danger/10 rounded-lg">
              <AlertCircle size={20} className="text-danger flex-shrink-0 mt-1" />
              <div>
                <h3 className="font-semibold text-danger mb-2">{t('state.loadFailed')}</h3>
                <p className="text-default-600 text-sm">{error}</p>
                <Button size="sm" color="primary" className="mt-3" onPress={fetchUsage}>
                  {t('actions.retry')}
                </Button>
              </div>
            </div>
          </CardBody>
        </Card>
      )}

      {!error && data && (
        <>
          {data.limits.length === 0 ? (
            <Card>
              <CardBody className="p-8 text-center text-default-500">
                {t('usage.empty')}
              </CardBody>
            </Card>
          ) : (
            <QuotaCards usage={state} user={user} team={team} />
          )}

          {/* 可配置的消耗规则说明 */}
          {data.usage_note && (
            <Card className="border border-primary/20 bg-primary/5">
              <CardBody className="p-4">
                <div className="flex items-start gap-3">
                  <Info size={18} className="text-primary flex-shrink-0 mt-0.5" />
                  <div className="text-sm text-default-700 leading-6 whitespace-pre-wrap break-words">
                    {data.usage_note}
                  </div>
                </div>
              </CardBody>
            </Card>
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
