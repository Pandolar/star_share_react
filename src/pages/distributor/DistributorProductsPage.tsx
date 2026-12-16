import React, { useEffect, useRef, useState } from 'react';
import { Alert, Button, Card, CardBody, Select, SelectItem, Spinner } from '@heroui/react';
import { Copy, ExternalLink, RefreshCw } from 'lucide-react';
import { useNavigate, useOutletContext, useSearchParams } from 'react-router-dom';
import DistributorPriceNotices from '../../components/site/DistributorPriceNotices';
import DistributorPricingTable from '../../components/site/DistributorPricingTable';
import { isPricingConflict } from '../../components/site/distributorPricing';
import { showToast } from '../../components/Toast';
import distributorApiService from '../../services/distributorApi';
import type { DistributorInfo } from '../../services/distributorApi';
import siteApi, { siteData } from '../../services/siteApi';
import type { DistributorSite, SitePackage, SitePackagePatch } from '../../types/site';

interface Catalog {
  site: DistributorSite;
  items: SitePackage[];
  cdkPrices: Record<number, number>;
}

export default function DistributorProductsPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const distributor = useOutletContext<DistributorInfo | null>();
  const requestedSite = params.get('site');
  const noticeId = Number(params.get('notice')) || null;
  const [sites, setSites] = useState<DistributorSite[]>([]);
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [loadingSites, setLoadingSites] = useState(true);
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [busy, setBusy] = useState(false);
  const publishing = useRef(false);
  const [refresh, setRefresh] = useState(0);
  const [listError, setListError] = useState('');
  const [catalogError, setCatalogError] = useState('');
  const [conflict, setConflict] = useState<number | null>(null);
  const selectedId = (sites.find((row) => String(row.id) === requestedSite) ?? sites[0])?.id;
  const current = catalog?.site.id === selectedId ? catalog : null;

  useEffect(() => {
    let active = true;
    setLoadingSites(true);
    setListError('');
    const query = { current_page: 1, page_size: 100 };
    void siteApi.listDistributorSites(refresh ? { ...query, force: true } : query).then((response) => {
      if (active) setSites(siteData(response));
    }).catch((caught) => {
      if (active) setListError(caught instanceof Error ? caught.message : '站点加载失败');
    }).finally(() => { if (active) setLoadingSites(false); });
    return () => { active = false; };
  }, [refresh]);

  useEffect(() => {
    if (selectedId === undefined) return;
    let active = true;
    setLoadingCatalog(true);
    setCatalogError('');
    const load = async () => {
      try {
        const [siteResponse, productResponse] = await Promise.all([
          siteApi.getDistributorSite(selectedId), siteApi.getDistributorSitePackages(selectedId),
        ]);
        if (!active) return;
        const site = siteData(siteResponse);
        const products = siteData(productResponse);
        if (products.site_revision !== site.revision) throw new Error('站点设置已变更，请重新加载商品。');
        const cdkResponse = site.sales_mode === 'online' ? null : await distributorApiService.getPackages();
        if (!active) return;
        const cdkPrices = Object.fromEntries((cdkResponse?.data ?? []).map((row) => [row.package_id, row.unit_price]));
        setCatalog({ site, items: products.items, cdkPrices });
        setConflict((invalid) => invalid === selectedId ? null : invalid);
        if (cdkResponse && cdkResponse.code !== 20000) showToast(cdkResponse.msg || '卡密进货价加载失败', 'warning');
      } catch (caught) {
        if (active) setCatalogError(caught instanceof Error ? caught.message : '商品加载失败');
      } finally {
        if (active) setLoadingCatalog(false);
      }
    };
    void load();
    return () => { active = false; };
  }, [selectedId, refresh]);

  const loading = loadingSites || (selectedId !== undefined && loadingCatalog);
  const error = listError || catalogError;
  const locked = loading || Boolean(error) || (selectedId !== undefined && conflict === selectedId);
  const reload = () => {
    if (publishing.current) return;
    setLoadingSites(true);
    setRefresh((version) => version + 1);
  };
  const handlePricingError = (caught: unknown) => {
    if (selectedId !== undefined && isPricingConflict(caught)) {
      setConflict(selectedId);
      return '站点数据已变更，草稿已保留。请刷新后核对并重新提交。';
    }
    return caught instanceof Error ? caught.message : '操作失败，请重试。';
  };
  const save = async (patches: SitePackagePatch[]) => {
    if (!current || locked || publishing.current) return '当前不能发布，请等待加载或刷新后重试。';
    const { site } = current;
    publishing.current = true;
    setBusy(true);
    try {
      const response = siteData(await siteApi.updateDistributorSitePackages(site.id, site.revision, patches));
      setCatalog((previous) => previous?.site.id === site.id && previous.site.revision === site.revision ? {
        ...previous, items: response.items, site: { ...site, revision: response.site_revision },
      } : previous);
      showToast('商品设置已发布，新订单将使用更新后的售价和上架状态', 'success');
      return response.site_revision;
    } catch (caught) {
      return handlePricingError(caught);
    } finally {
      publishing.current = false;
      setBusy(false);
    }
  };

  const site = current?.site;
  const domain = site?.domains[0];
  const siteUrl = site?.kind === 'agent' && site.sales_mode !== 'cdk' && domain ? `https://${domain}` : '';
  return <main className="space-y-5">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div><h1 className="text-2xl font-semibold">商品与售价</h1><p className="mt-1 text-sm text-default-500">管理已授权商品的在线售价、上架状态和卡密进货。</p></div>
      {distributor?.can_generate_cdk && !distributor.parent_distributor_id && sites.some(item => item.sales_mode !== 'online') &&
        <Button variant="flat" color="primary" onPress={() => navigate('/distributor/cards')}>CDK 进货</Button>}
      <Button variant="flat" startContent={<RefreshCw size={16} />} isDisabled={busy} isLoading={loading} onPress={reload}>刷新</Button>
    </header>
    {sites.length > 1 && <Select label="选择站点" className="max-w-md" selectedKeys={selectedId === undefined ? [] : [String(selectedId)]} isDisabled={busy} onChange={(event) => {
      if (event.target.value && !publishing.current) setParams({ site: event.target.value });
    }}>{sites.map((item) => <SelectItem key={String(item.id)}>{item.name}</SelectItem>)}</Select>}
    {selectedId !== undefined && <DistributorPriceNotices key={selectedId} siteId={selectedId} focusId={noticeId} refresh={refresh} />}
    {error && <Alert color="danger" title={error} endContent={<Button size="sm" variant="flat" isDisabled={busy} onPress={reload}>重试</Button>} />}
    {selectedId !== undefined && conflict === selectedId && <Alert color="warning" title="站点数据已变更，草稿已保留" description="请刷新商品，核对新设置后再发布。" endContent={<Button size="sm" variant="flat" isDisabled={busy || loading} onPress={reload}>刷新商品</Button>} />}
    {!error && !loading && !sites.length && <Alert color="warning" title="暂无商品站点" description="管理员分配正式代理站点并授权商品后，这里才会显示可经营商品。" />}
    {!error && !current && selectedId !== undefined && <Spinner label="正在加载商品" />}
    {current && <Card shadow="none" className="overflow-visible border border-default-200">
      <CardBody className="gap-4 overflow-visible p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-medium">{current.site.name} · {current.site.sales_mode === 'cdk' ? '纯卡密' : current.site.sales_mode === 'online' ? '在线购买' : '在线购买和卡密'}</h2>
          {siteUrl && <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="light" startContent={<Copy size={15} />} onPress={() => void navigator.clipboard.writeText(siteUrl).then(
              () => showToast('购买链接已复制', 'success'), () => showToast(siteUrl, 'warning'),
            )}>复制购买链接</Button>
            <Button as="a" size="sm" variant="light" startContent={<ExternalLink size={15} />} href={siteUrl} target="_blank" rel="noreferrer">打开我的购买页</Button>
          </div>}
        </div>
        {distributor && <DistributorPricingTable key={`${distributor.id}:${current.site.id}`} draftKey={`distributor:pricing:${distributor.id}:${current.site.id}`} site={current.site} items={current.items} cdkPrices={current.cdkPrices} busy={busy} locked={locked} refresh={refresh} onError={handlePricingError} onSave={save} />}
      </CardBody>
    </Card>}
  </main>;
}
