import React, { useEffect, useState } from 'react';
import { Alert, Button, Card, CardBody, Chip, Spinner, Tab, Tabs } from '@heroui/react';
import { ExternalLink, RefreshCw } from 'lucide-react';
import { Link, useOutletContext, useSearchParams } from 'react-router-dom';
import siteApi, { siteData } from '../../services/siteApi';
import type { DistributorSite, SiteDomainRule } from '../../types/site';
import type { DistributorInfo } from '../../services/distributorApi';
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
  const info = useOutletContext<DistributorInfo | null>();
  const [sites, setSites] = useState<DistributorSite[]>([]);
  const [siteCount, setSiteCount] = useState(0);
  const [detail, setDetail] = useState<{ key: string; site?: DistributorSite; error?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const requested = params.get('site');
  const requestId = Number(requested);
  const matching = sites.find((item) => item.id === requestId);
  const childSites = info?.child_sites ?? [];
  const selectedChild = childSites.find((item) => item.id === requestId);
  const needsDetail = !matching && !selectedChild && Number.isInteger(requestId) && requestId > 0 && requestId <= 2147483647 && sites.length < siteCount;
  const detailKey = requestId + ':' + refresh;
  const extra = needsDetail && detail?.key === detailKey ? detail : null;
  const site = requested ? matching ?? extra?.site : sites[0];
  const selectedId = site?.id;

  useEffect(() => {
    let active = true;
    void siteApi.listDistributorSites({ current_page: 1, page_size: 100, force: refresh > 0 }).then((response) => {
      if (!active) return;
      const rows = siteData(response);
      setSites(rows);
      setSiteCount(response.total ?? rows.length);
    }).catch((caught) => {
      if (active) setError(caught instanceof Error ? caught.message : '站点加载失败');
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [refresh]);

  useEffect(() => {
    if (loading || !needsDetail) return;
    let active = true;
    void siteApi.getDistributorSite(requestId).then((response) => {
      if (active) setDetail({ key: detailKey, site: response.code === 20000 ? siteData(response) : undefined });
    }).catch((caught) => {
      if (active) setDetail({ key: detailKey, error: caught instanceof Error ? caught.message : '站点加载失败' });
    });
    return () => { active = false; };
  }, [loading, needsDetail, requestId, detailKey]);
  const loadingSite = loading || (needsDetail && !extra);
  const loadError = error || extra?.error;

  const select = (id?: number) => {
    const next = new URLSearchParams(params);
    if (id === undefined) next.delete('site');
    else next.set('site', String(id));
    setParams(next);
  };
  const reload = () => {
    setError('');
    setLoading(true);
    setRefresh((version) => version + 1);
    window.dispatchEvent(new Event('distributor:settings-changed'));
  };

  const save = async (changes: Partial<DistributorSite>, success: (site: DistributorSite) => string, failure: string) => {
    if (!site || busy || loadingSite) return false;
    setBusy(true);
    try {
      const next = siteData(await siteApi.updateDistributorSite({ ...changes, id: site.id, revision: site.revision }));
      setSites((items) => items.map((item) => item.id === next.id ? next : item));
      setDetail((item) => item?.site?.id === next.id ? { ...item, site: next } : item);
      showToast(success(next), 'success');
      return true;
    } catch (caught) {
      showToast(caught instanceof Error ? caught.message : failure, 'error');
      return false;
    } finally { setBusy(false); }
  };
  const saveBrand = (changes: Partial<DistributorSite>) => save(changes, () => '品牌设置已发布', '发布失败');
  const saveDomains = (rules: SiteDomainRule[]) => save({ domain_rules: rules },
    (next) => next.pending_domain_rules ? '域名草稿已提交，现网域名保持不变，等待审批' : '待审域名草稿已撤回', '提交失败');

  return <main className="space-y-5">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div><h1 className="text-2xl font-semibold">站点品牌与域名</h1><p className="mt-1 text-sm text-default-500">本人站点可按权限管理；直属二级站点仅供查看，品牌和域名由所属代理维护。</p></div>
      <Button variant="flat" startContent={<RefreshCw size={16} />} isLoading={loading} isDisabled={busy} onPress={reload}>刷新</Button>
    </header>
    {loadError && <Alert color="danger" title="无法加载站点" description={loadError} />}
    {!loading && !loadError && !sites.length && !childSites.length && <Alert color="warning" title="暂无可管理站点" description={info?.parent_distributor_id ? '请联系你的上级代理开通站点。' : '管理员分配正式代理站点后，可在这里维护品牌与提交域名草稿。'} endContent={<Button as={Link} to="/distributor/guide" size="sm" variant="flat">开通指引</Button>} />}
    {childSites.length > 0 && <section aria-label="直属二级站点" className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-semibold">直属二级站点 · {childSites.length}</h2>
        <Chip size="sm" variant="flat">只读</Chip>
        {selectedChild && <Button size="sm" variant="light" onPress={() => select()}>查看全部站点</Button>}
      </div>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {(selectedChild ? [selectedChild] : childSites).map((child) => (
          <Card key={child.id} shadow="none" className="border border-default-200"><CardBody className="gap-2 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-medium">{child.name}</h3>
              <Chip size="sm" variant="flat" color={status[child.status]?.color}>{status[child.status]?.label || child.status}</Chip>
            </div>
            <p className="text-xs text-default-500">所属代理：{child.username}</p>
            {child.domains.length ? child.domains.map((domain) => child.status === 'active' ? (
              <a key={domain} className="flex items-center gap-1 break-all text-sm text-primary" href={`https://${domain}`} target="_blank" rel="noopener noreferrer">
                {domain}<ExternalLink size={14} className="shrink-0" />
              </a>
            ) : <span key={domain} className="break-all text-sm">{domain}</span>) : <span className="text-sm text-default-500">未绑定域名</span>}
            <Button as={Link} size="sm" variant="flat" className="mt-auto self-start" to={`/distributor/home?scope=team&site=${child.id}`}>查看经营数据</Button>
          </CardBody></Card>
        ))}
      </div>
    </section>}
    {!loadingSite && !loadError && requested && !site && !selectedChild && sites.length > 0 && <Alert color="warning" title="此站点不可管理" description="请选择你名下的站点。" endContent={<Button size="sm" variant="flat" onPress={() => select(sites[0].id)}>选择我的站点</Button>} />}
    {sites.length > 0 && childSites.length > 0 && <div className="flex items-center gap-2"><h2 className="font-semibold">本人站点 · {siteCount}</h2>
      {selectedChild && <Button size="sm" variant="flat" onPress={() => select()}>返回本人站点</Button>}
    </div>}
    {sites.length > 1 && <label className="flex items-center gap-2 text-sm">管理站点
      <select value={selectedId ?? ''} className="max-w-64 rounded-medium border border-default-200 bg-content1 px-2 py-1.5" onChange={(event) => select(Number(event.target.value))}>
        {!selectedId && <option value="" disabled>选择站点</option>}
        {site && !matching && requested && <option value={site.id}>{site.name}</option>}
        {sites.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select>
    </label>}
    {loadingSite && !site ? <Spinner label="正在加载站点" /> : site && !loadError && <Card key={site.id} shadow="none" className="border border-default-200"><CardBody className="gap-4 p-5">
      <div className="flex flex-wrap items-center gap-2"><h2 className="font-semibold">{site.name}</h2><Chip size="sm" variant="flat" color={(status[site.status] || status.paused).color}>{(status[site.status] || { label: site.status }).label}</Chip><span className="text-xs text-default-500">版本 {site.revision}</span></div>
      {site.status === 'pending_approval' && <Alert color="warning" title="站点尚未获批" description="可先完成品牌和域名草稿；审核通过前不会对外经营。" />}
      <Tabs aria-label="站点设置" variant="underlined">
        <Tab key="brand" title="品牌与展示"><SiteEditor site={site} distributor busy={busy || loadingSite} onSave={saveBrand} /></Tab>
        <Tab key="domains" title="访问域名"><div className="space-y-4 py-2"><Alert color="default" title="先预览，再提交审批" description="当前已批准的域名持续可用。提交的别名和主域名只有批准后才会切换到公开访问。" /><DistributorDomainEditor site={site} busy={busy || loadingSite} onSubmit={saveDomains} />{site.domains[0] && <Button as="a" href={'https://' + site.domains[0]} target="_blank" rel="noreferrer" variant="flat" size="sm" endContent={<ExternalLink size={14} />}>预览当前已发布站点</Button>}</div></Tab>
      </Tabs>
    </CardBody></Card>}
  </main>;
}
