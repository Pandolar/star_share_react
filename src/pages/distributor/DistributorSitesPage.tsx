import React, { useEffect, useState } from 'react';
import { ExternalLink, RefreshCw } from 'lucide-react';
import { Link, useOutletContext, useSearchParams } from 'react-router-dom';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  VeynodeLoadingLine,
} from '../../admin/ui';
import siteApi, { siteData } from '../../services/siteApi';
import type { DistributorSite, SiteDomainRule } from '../../types/site';
import type { DistributorInfo } from '../../services/distributorApi';
import { showToast } from '../../components/Toast';
import DistributorDomainEditor from '../../components/site/DistributorDomainEditor';
import SiteEditor from '../../components/site/SiteEditor';

const status: Record<string, { label: string; tone: 'success' | 'warning' | 'neutral' }> = {
  active: { label: '经营中', tone: 'success' },
  paused: { label: '已暂停', tone: 'neutral' },
  pending_approval: { label: '待审批', tone: 'warning' },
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

  return (
    <main className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-[var(--a-fg)]">站点品牌与域名</h1>
          <p className="mt-1 text-[13px] text-[var(--a-fg-muted)]">
            本人站点可按权限管理；直属二级站点仅供查看，品牌和域名由所属代理维护。
          </p>
        </div>
        <Button variant="secondary" loading={loading} disabled={busy} onClick={reload}>
          {!loading && <RefreshCw className="h-3.5 w-3.5" />}
          刷新
        </Button>
      </header>

      {loadError && (
        <Alert tone="danger" title="无法加载站点">
          {loadError}
        </Alert>
      )}

      {!loading && !loadError && !sites.length && !childSites.length && (
        <Alert tone="warning" title="暂无可管理站点">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>
              {info?.parent_distributor_id
                ? '请联系你的上级代理开通站点。'
                : '管理员分配正式代理站点后，可在这里维护品牌与提交域名草稿。'}
            </span>
            <Button asChild size="xs" variant="secondary">
              <Link to="/distributor/guide">开通指引</Link>
            </Button>
          </div>
        </Alert>
      )}

      {childSites.length > 0 && (
        <section aria-label="直属二级站点" className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-[15px] font-semibold text-[var(--a-fg)]">直属二级站点 · {childSites.length}</h2>
            <Badge tone="neutral">只读</Badge>
            {selectedChild && (
              <Button size="xs" variant="ghost" onClick={() => select()}>
                查看全部站点
              </Button>
            )}
          </div>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {(selectedChild ? [selectedChild] : childSites).map((child) => (
              <Card key={child.id}>
                <CardContent className="flex h-full flex-col gap-2 p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-medium text-[var(--a-fg)]">{child.name}</h3>
                    <Badge tone={status[child.status]?.tone ?? 'neutral'}>
                      {status[child.status]?.label || child.status}
                    </Badge>
                  </div>
                  <p className="text-xs text-[var(--a-fg-muted)]">所属代理：{child.username}</p>
                  {child.domains.length ? child.domains.map((domain) => child.status === 'active' ? (
                    <a
                      key={domain}
                      className="flex items-center gap-1 break-all text-[13px] font-medium text-[var(--a-primary-text)] hover:underline"
                      href={`https://${domain}`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {domain}
                      <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                    </a>
                  ) : (
                    <span key={domain} className="break-all text-[13px] text-[var(--a-fg)]">{domain}</span>
                  )) : (
                    <span className="text-[13px] text-[var(--a-fg-muted)]">未绑定域名</span>
                  )}
                  <Button asChild size="xs" variant="secondary" className="mt-auto self-start">
                    <Link to={`/distributor/home?scope=team&site=${child.id}`}>查看经营数据</Link>
                  </Button>
                </CardContent>
              </Card>
            ))}
          </div>
        </section>
      )}

      {!loadingSite && !loadError && requested && !site && !selectedChild && sites.length > 0 && (
        <Alert tone="warning" title="此站点不可管理">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>请选择你名下的站点。</span>
            <Button size="xs" variant="secondary" onClick={() => select(sites[0].id)}>
              选择我的站点
            </Button>
          </div>
        </Alert>
      )}

      {sites.length > 0 && childSites.length > 0 && (
        <div className="flex items-center gap-2">
          <h2 className="text-[15px] font-semibold text-[var(--a-fg)]">本人站点 · {siteCount}</h2>
          {selectedChild && (
            <Button size="xs" variant="secondary" onClick={() => select()}>
              返回本人站点
            </Button>
          )}
        </div>
      )}

      {sites.length > 1 && (
        <div className="flex items-center gap-2 text-[13px]">
          <span className="shrink-0 font-medium text-[var(--a-fg-muted)]">管理站点</span>
          <Select
            value={selectedId !== undefined ? String(selectedId) : undefined}
            onValueChange={(value) => select(Number(value))}
          >
            <SelectTrigger className="w-[240px]" aria-label="管理站点">
              <SelectValue placeholder="选择站点" />
            </SelectTrigger>
            <SelectContent>
              {site && !matching && requested && (
                <SelectItem value={String(site.id)}>{site.name}</SelectItem>
              )}
              {sites.map((item) => (
                <SelectItem key={item.id} value={String(item.id)}>
                  {item.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      {loadingSite && !site ? (
        <div className="py-2">
          <VeynodeLoadingLine label="正在加载站点" />
        </div>
      ) : site && !loadError && (
        <Card key={site.id}>
          <CardContent className="space-y-4 p-5">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-[16px] font-semibold text-[var(--a-fg)]">{site.name}</h2>
              <Badge tone={(status[site.status] || status.paused).tone}>
                {(status[site.status] || { label: site.status }).label}
              </Badge>
              <span className="text-xs text-[var(--a-fg-subtle)]">版本 {site.revision}</span>
            </div>

            {site.status === 'pending_approval' && (
              <Alert tone="warning" title="站点尚未获批">
                可先完成品牌和域名草稿；审核通过前不会对外经营。
              </Alert>
            )}

            <Tabs defaultValue="brand">
              <TabsList aria-label="站点设置">
                <TabsTrigger value="brand">品牌与展示</TabsTrigger>
                <TabsTrigger value="domains">访问域名</TabsTrigger>
              </TabsList>
              <TabsContent value="brand">
                <SiteEditor site={site} distributor busy={busy || loadingSite} onSave={saveBrand} />
              </TabsContent>
              <TabsContent value="domains">
                <div className="space-y-4 py-1">
                  <Alert tone="info" title="先预览，再提交审批">
                    当前已批准的域名持续可用。提交的别名和主域名只有批准后才会切换到公开访问。
                  </Alert>
                  <DistributorDomainEditor site={site} busy={busy || loadingSite} onSubmit={saveDomains} />
                  {site.domains[0] && (
                    <Button asChild variant="secondary" size="sm">
                      <a href={'https://' + site.domains[0]} target="_blank" rel="noreferrer">
                        预览当前已发布站点
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    </Button>
                  )}
                </div>
              </TabsContent>
            </Tabs>
          </CardContent>
        </Card>
      )}
    </main>
  );
}
