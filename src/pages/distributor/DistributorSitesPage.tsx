import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Button, Card, CardBody, Chip, Spinner, Tab, Tabs } from '@heroui/react';
import { ExternalLink, RefreshCw } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import siteApi, { siteData } from '../../services/siteApi';
import type { DistributorSite, SiteDomainRule } from '../../types/site';
import { showToast } from '../../components/Toast';
import DistributorDomainEditor from '../../components/site/DistributorDomainEditor';
import SiteEditor from '../../components/site/SiteEditor';

const status: Record<string, { label: string; color: 'success' | 'warning' | 'default' }> = {
  active: { label: '经营中', color: 'success' },
  paused: { label: '已暂停', color: 'default' },
  pending_approval: { label: '待审批', color: 'warning' },
};

export default function DistributorSitesPage() {
  const [params, setParams] = useSearchParams();
  const [sites, setSites] = useState<DistributorSite[]>([]);
  const [site, setSite] = useState<DistributorSite | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const selectedId = Number(params.get('site')) || sites[0]?.id || null;

  const refresh = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const response = await siteApi.listDistributorSites({ current_page: 1, page_size: 100 });
      const rows = siteData(response);
      setSites(rows);
      const target = Number(params.get('site')) || rows[0]?.id;
      if (!target) { setSite(null); return; }
      if (!params.get('site')) setParams({ site: String(target) }, { replace: true });
      setSite(siteData(await siteApi.getDistributorSite(target)));
    } catch (caught) { setError(caught instanceof Error ? caught.message : '站点加载失败'); }
    finally { setLoading(false); }
  }, [params, setParams]);

  useEffect(() => { void refresh(); }, [refresh]);

  const saveBrand = async (changes: Partial<DistributorSite>) => {
    if (!site) return false;
    setBusy(true);
    try {
      const next = siteData(await siteApi.updateDistributorSite({ id: site.id, revision: site.revision, ...changes }));
      setSite(next); setSites((items) => items.map((item) => item.id === next.id ? next : item));
      showToast('品牌设置已发布', 'success');
      return true;
    } catch (caught) { showToast(caught instanceof Error ? caught.message : '发布失败', 'error'); return false; }
    finally { setBusy(false); }
  };

  const saveDomains = async (rules: SiteDomainRule[]) => {
    if (!site) return false;
    setBusy(true);
    try {
      const next = siteData(await siteApi.updateDistributorSite({ id: site.id, revision: site.revision, domain_rules: rules }));
      setSite(next); setSites((items) => items.map((item) => item.id === next.id ? next : item));
      showToast(next.pending_domain_rules ? '域名草稿已提交，现网域名保持不变，等待审批' : '待审域名草稿已撤回', 'success');
      return true;
    } catch (caught) { showToast(caught instanceof Error ? caught.message : '提交失败', 'error'); return false; }
    finally { setBusy(false); }
  };

  return <main className="space-y-5">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div><h1 className="text-2xl font-semibold">站点品牌与域名</h1><p className="mt-1 text-sm text-default-500">品牌变更发布后生效；域名变更先保存为草稿，审批通过前原访问地址不变。</p></div>
      <Button variant="flat" startContent={<RefreshCw size={16} />} isLoading={loading} onPress={() => void refresh()}>刷新</Button>
    </header>
    {error && <Alert color="danger" title="无法加载站点" description={error} />}
    {!loading && !sites.length && <Alert color="warning" title="暂无可管理站点" description="管理员分配正式代理站点后，可在这里维护品牌与提交域名草稿。" />}
    {sites.length > 1 && <div className="flex flex-wrap gap-2">{sites.map((item) => <Button key={item.id} size="sm" variant={item.id === selectedId ? 'solid' : 'flat'} color={item.id === selectedId ? 'primary' : 'default'} onPress={() => setParams({ site: String(item.id) })}>{item.name}</Button>)}</div>}
    {loading && !site ? <Spinner label="正在加载站点" /> : site && <Card shadow="none" className="border border-default-200"><CardBody className="gap-4 p-5">
      <div className="flex flex-wrap items-center gap-2"><h2 className="font-semibold">{site.name}</h2><Chip size="sm" variant="flat" color={(status[site.status] || status.paused).color}>{(status[site.status] || { label: site.status }).label}</Chip><span className="text-xs text-default-500">版本 {site.revision}</span></div>
      {site.status === 'pending_approval' && <Alert color="warning" title="站点尚未获批" description="可先完成品牌和域名草稿；审核通过前不会对外经营。" />}
      <Tabs aria-label="站点设置" variant="underlined">
        <Tab key="brand" title="品牌与展示"><SiteEditor site={site} distributor busy={busy} onSave={saveBrand} /></Tab>
        <Tab key="domains" title="访问域名"><div className="space-y-4 py-2"><Alert color="default" title="先预览，再提交审批" description="当前已批准的域名持续可用。提交的别名和主域名只有批准后才会切换到公开访问。" /><DistributorDomainEditor site={site} busy={busy} onSubmit={saveDomains} />{site.domains[0] && <Button as="a" href={`https://${site.domains[0]}`} target="_blank" rel="noreferrer" variant="flat" size="sm" endContent={<ExternalLink size={14} />}>预览当前已发布站点</Button>}</div></Tab>
      </Tabs>
    </CardBody></Card>}
  </main>;
}
