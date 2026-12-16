import { useEffect, useState } from 'react';
import { Alert, Button, Spinner } from '@heroui/react';
import type { ImpactPreview } from '../types/site';
import { siteData, type SiteApiResponse } from '../services/siteApi';

export function PriceImpactSummary({ impacts }: ImpactPreview) {
  if (!impacts.length) return <p className="text-sm text-default-500">不涉及已授权商品的售价或收益变化。</p>;
  const sites = new Set(impacts.map(row => row.site_id)).size;
  const changed = impacts.filter(row => Number(row.old_price) !== Number(row.new_price)).length;
  const paused = impacts.filter(row => row.reason.includes('暂停')).length;
  return <div className="space-y-2">
      <p>影响 {sites} 个站点、{impacts.length} 个商品，其中 {changed} 个售价变化。</p>
      {paused > 0 && <p className="text-danger">有 {paused} 个商品无法满足售价限制，确认后将暂停新售。可返回调整限制。</p>}
      <ul className="divide-y divide-default-200 text-sm">
        {impacts.map(row => <li key={`${row.site_id}-${row.package_id}`} className="space-y-1 py-3">
          <div className="flex flex-wrap justify-between gap-1"><strong>{row.site_name} · {row.name}</strong><span className="text-default-500">{row.reason}</span></div>
          <div className="flex flex-wrap gap-x-6 tabular-nums"><span>售价 ¥{row.old_price} → ¥{row.new_price}</span><span>分销收益 ¥{row.old_profit} → ¥{row.new_profit}</span></div>
        </li>)}
      </ul>
  </div>;
}

export function usePriceReview() {
  const [result, setResult] = useState<ImpactPreview>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [request, setRequest] = useState<() => Promise<SiteApiResponse<ImpactPreview>>>();
  useEffect(() => {
    if (!request) return;
    let active = true;
    request().then(siteData).then(data => {
      if (!data.impact_token || !Array.isArray(data.impacts)) throw new Error('未获取到调价预览');
      if (active) setResult(data);
    }).catch(e => { if (active) setError(e instanceof Error ? e.message : '暂时无法预览，请重试'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [request]);
  const start = (load?: () => Promise<SiteApiResponse<ImpactPreview>>) => {
    setResult(undefined); setError(''); setLoading(!!load); setRequest(() => load);
  };
  return { start, token: result?.impact_token, blocked: !!request && !result,
    content: loading ? <Spinner label="正在核对售价与收益…" /> : error ? <Alert color="danger" title={error}
      endContent={<Button size="sm" onPress={() => start(() => request!())}>重试</Button>} /> : result && <PriceImpactSummary {...result} /> };
}
