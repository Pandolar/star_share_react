import React, { useEffect, useState } from 'react';
import { Alert, Button, Card, CardBody, Select, SelectItem, Spinner } from '@heroui/react';
import { Copy, ExternalLink, RefreshCw } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import DistributorPriceNotices from '../../components/site/DistributorPriceNotices';
import DistributorPricingTable from '../../components/site/DistributorPricingTable';
import { showToast } from '../../components/Toast';
import distributorApiService from '../../services/distributorApi';
import siteApi, { siteData } from '../../services/siteApi';
import type { DistributorSite, SitePackage, SitePackagePatch } from '../../types/site';

interface Catalog {
  site: DistributorSite;
  items: SitePackage[];
  cdkPrices: Record<number, number>;
}

export default function DistributorProductsPage() {
  const [params, setParams] = useSearchParams();
  const requestedSite = params.get('site');
  const noticeId = Number(params.get('notice')) || null;
  const [sites, setSites] = useState<DistributorSite[]>([]);
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError('');
      setCatalog(null);
      try {
        const rows = siteData(await siteApi.listDistributorSites({ current_page: 1, page_size: 100 }));
        if (!active) return;
        setSites(rows);
        const selected = rows.find((row) => String(row.id) === requestedSite) ?? rows[0];
        if (!selected) return;
        const [siteResponse, productResponse, cdkResponse] = await Promise.all([
          siteApi.getDistributorSite(selected.id),
          siteApi.getDistributorSitePackages(selected.id),
          selected.sales_mode === 'online' ? null : distributorApiService.getPackages(),
        ]);
        if (!active) return;
        const site = siteData(siteResponse);
        const products = siteData(productResponse);
        if (products.site_revision !== site.revision) throw new Error('站点设置已变更，请重新加载商品。');
        const cdkPrices = Object.fromEntries((cdkResponse?.data ?? []).map((row) => [row.package_id, row.unit_price]));
        setCatalog({ site, items: products.items, cdkPrices });
        if (cdkResponse && cdkResponse.code !== 20000) showToast(cdkResponse.msg || '卡密进货价加载失败', 'warning');
      } catch (caught) {
        if (active) setError(caught instanceof Error ? caught.message : '商品加载失败');
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => { active = false; };
  }, [requestedSite, refresh]);

  const save = async (patches: SitePackagePatch[]) => {
    if (!catalog || busy) return false;
    const { site } = catalog;
    setBusy(true);
    try {
      const response = siteData(await siteApi.updateDistributorSitePackages(site.id, site.revision, patches));
      setCatalog((current) => current?.site.id === site.id && current.site.revision === site.revision ? {
        ...current, items: response.items, site: { ...site, revision: response.site_revision },
      } : current);
      showToast('商品设置已发布，新订单将使用更新后的售价和上架状态', 'success');
      return true;
    } catch (caught) {
      showToast(caught instanceof Error ? caught.message : '发布失败', 'error');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const site = catalog?.site;
  const domain = site?.domains[0];
  const siteUrl = site?.kind === 'agent' && site.sales_mode !== 'cdk' && domain ? `https://${domain}` : '';
  const selectedId = String(site?.id ?? (sites.find((row) => String(row.id) === requestedSite) ?? sites[0])?.id ?? '');
  return <main className="space-y-5">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div><h1 className="text-2xl font-semibold">商品与售价</h1><p className="mt-1 text-sm text-default-500">管理已授权商品的在线售价、上架状态和卡密进货。</p></div>
      <Button variant="flat" startContent={<RefreshCw size={16} />} isDisabled={busy} isLoading={loading} onPress={() => setRefresh((revision) => revision + 1)}>刷新</Button>
    </header>
    <DistributorPriceNotices focusId={noticeId} refresh={refresh} />
    {sites.length > 1 && <Select label="选择站点" className="max-w-md" selectedKeys={selectedId ? [selectedId] : []} isDisabled={busy} onChange={(event) => {
      if (event.target.value) setParams({ site: event.target.value });
    }}>{sites.map((item) => <SelectItem key={String(item.id)}>{item.name}</SelectItem>)}</Select>}
    {error && <Alert color="danger" title={error} endContent={<Button size="sm" variant="flat" onPress={() => setRefresh((revision) => revision + 1)}>重试</Button>} />}
    {!error && !loading && !sites.length && <Alert color="warning" title="暂无商品站点" description="管理员分配正式代理站点并授权商品后，这里才会显示可经营商品。" />}
    {loading ? <Spinner label="正在加载商品" /> : catalog && <Card shadow="none" className="border border-default-200">
      <CardBody className="gap-4 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-medium">{catalog.site.name} · {catalog.site.sales_mode === 'cdk' ? '纯卡密' : catalog.site.sales_mode === 'online' ? '在线购买' : '在线购买和卡密'}</h2>
          {siteUrl && <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="light" startContent={<Copy size={15} />} onPress={() => void navigator.clipboard.writeText(siteUrl).then(
              () => showToast('购买链接已复制', 'success'), () => showToast(siteUrl, 'warning'),
            )}>复制购买链接</Button>
            <Button as="a" size="sm" variant="light" startContent={<ExternalLink size={15} />} href={siteUrl} target="_blank" rel="noreferrer">打开我的购买页</Button>
          </div>}
        </div>
        <DistributorPricingTable key={`${catalog.site.id}:${catalog.site.revision}`} site={catalog.site} items={catalog.items} cdkPrices={catalog.cdkPrices} busy={busy} onSave={save} />
      </CardBody>
    </Card>}
  </main>;
}
