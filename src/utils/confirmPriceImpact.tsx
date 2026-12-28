import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Button, Spinner } from '@heroui/react';
import type { ImpactPreview } from '../types/site';
import { siteData, type SiteApiResponse } from '../services/siteApi';
import i18n from '../i18n';

export function PriceImpactSummary({ impacts }: ImpactPreview) {
  const { t } = useTranslation('utils');
  if (!impacts.length) return <p className="text-sm text-default-500">{t('priceImpact.empty')}</p>;
  const sites = new Set(impacts.map(row => row.site_id)).size;
  const changed = impacts.filter(row => Number(row.old_price) !== Number(row.new_price)).length;
  const paused = impacts.filter(row => row.reason.includes('暂停')).length;
  return <div className="space-y-2">
      <p>{t('priceImpact.summary', { sites, total: impacts.length, changed })}</p>
      {paused > 0 && <p className="text-danger">{t('priceImpact.paused', { paused })}</p>}
      <ul className="divide-y divide-default-200 text-sm">
        {impacts.map(row => <li key={`${row.site_id}-${row.package_id}`} className="space-y-1 py-3">
          <div className="flex flex-wrap justify-between gap-1"><strong>{row.site_name} · {row.name}</strong><span className="text-default-500">{row.reason}</span></div>
          <div className="flex flex-wrap gap-x-6 tabular-nums"><span>{t('priceImpact.priceChange', { old: row.old_price, new: row.new_price })}</span><span>{t('priceImpact.profitChange', { old: row.old_profit, new: row.new_profit })}</span></div>
        </li>)}
      </ul>
  </div>;
}

export function usePriceReview() {
  const { t } = useTranslation('utils');
  const [result, setResult] = useState<ImpactPreview>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [request, setRequest] = useState<() => Promise<SiteApiResponse<ImpactPreview>>>();
  useEffect(() => {
    if (!request) return;
    let active = true;
    request().then(siteData).then(data => {
      if (!data.impact_token || !Array.isArray(data.impacts)) throw new Error(i18n.t('utils:priceImpact.previewMissing'));
      if (active) setResult(data);
    }).catch(e => { if (active) setError(e instanceof Error ? e.message : i18n.t('utils:priceImpact.previewFailed')); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [request]);
  const start = (load?: () => Promise<SiteApiResponse<ImpactPreview>>) => {
    setResult(undefined); setError(''); setLoading(!!load); setRequest(() => load);
  };
  return { start, token: result?.impact_token, blocked: !!request && !result,
    content: loading ? <Spinner label={t('priceImpact.checking')} /> : error ? <Alert color="danger" title={error}
      endContent={<Button size="sm" onPress={() => start(() => request!())}>{t('priceImpact.retry')}</Button>} /> : result && <PriceImpactSummary {...result} /> };
}
