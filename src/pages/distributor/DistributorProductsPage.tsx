import React, { useEffect, useRef, useState } from 'react';
import { Copy, ExternalLink, RefreshCw } from 'lucide-react';
import { useNavigate, useOutletContext, useSearchParams } from 'react-router-dom';
import {
  Alert,
  Button,
  Card,
  CardContent,
  FieldLabel,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  VeynodeLoadingLine,
} from '../../admin/ui';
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

  return (
    <main className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-[var(--a-fg)]">商品与售价</h1>
          <p className="mt-1 text-[13px] text-[var(--a-fg-muted)]">
            管理已授权商品的在线售价、上架状态和卡密进货。
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {distributor?.can_generate_cdk && !distributor.parent_distributor_id && sites.some(item => item.sales_mode !== 'online') && (
            <Button variant="primary" onClick={() => navigate('/distributor/cards')}>
              CDK 进货
            </Button>
          )}
          <Button variant="secondary" disabled={busy} loading={loading} onClick={reload}>
            {!loading && <RefreshCw className="h-3.5 w-3.5" />}
            刷新
          </Button>
        </div>
      </header>

      {sites.length > 1 && (
        <div className="max-w-md">
          <FieldLabel>选择站点</FieldLabel>
          <Select
            value={selectedId !== undefined ? String(selectedId) : undefined}
            disabled={busy}
            onValueChange={(value) => {
              if (value && !publishing.current) setParams({ site: value });
            }}
          >
            <SelectTrigger aria-label="选择站点">
              <SelectValue placeholder="选择站点" />
            </SelectTrigger>
            <SelectContent>
              {sites.map((item) => (
                <SelectItem key={item.id} value={String(item.id)}>
                  {item.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      {selectedId !== undefined && (
        <DistributorPriceNotices key={selectedId} siteId={selectedId} focusId={noticeId} refresh={refresh} />
      )}

      {error && (
        <Alert tone="danger" title={error}>
          <div className="mt-1.5">
            <Button size="xs" variant="secondary" disabled={busy} onClick={reload}>
              重试
            </Button>
          </div>
        </Alert>
      )}

      {selectedId !== undefined && conflict === selectedId && (
        <Alert tone="warning" title="站点数据已变更，草稿已保留">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>请刷新商品，核对新设置后再发布。</span>
            <Button size="xs" variant="secondary" disabled={busy || loading} onClick={reload}>
              刷新商品
            </Button>
          </div>
        </Alert>
      )}

      {!error && !loading && !sites.length && (
        <Alert tone="warning" title="暂无商品站点">
          管理员分配正式代理站点并授权商品后，这里才会显示可经营商品。
        </Alert>
      )}

      {!error && !current && selectedId !== undefined && (
        <div className="py-2">
          <VeynodeLoadingLine label="正在加载商品" />
        </div>
      )}

      {current && (
        <Card className="overflow-visible">
          <CardContent className="space-y-4 overflow-visible p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-[15px] font-semibold text-[var(--a-fg)]">
                {current.site.name} · {current.site.sales_mode === 'cdk' ? '纯卡密' : current.site.sales_mode === 'online' ? '在线购买' : '在线购买和卡密'}
              </h2>
              {siteUrl && (
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="xs"
                    variant="ghost"
                    onClick={() => void navigator.clipboard.writeText(siteUrl).then(
                      () => showToast('购买链接已复制', 'success'),
                      () => showToast(siteUrl, 'warning'),
                    )}
                  >
                    <Copy className="h-3.5 w-3.5" />
                    复制购买链接
                  </Button>
                  <Button asChild size="xs" variant="ghost">
                    <a href={siteUrl} target="_blank" rel="noreferrer">
                      <ExternalLink className="h-3.5 w-3.5" />
                      打开我的购买页
                    </a>
                  </Button>
                </div>
              )}
            </div>
            {distributor && (
              <DistributorPricingTable
                key={`${distributor.id}:${current.site.id}`}
                draftKey={`distributor:pricing:${distributor.id}:${current.site.id}`}
                site={current.site}
                items={current.items}
                cdkPrices={current.cdkPrices}
                busy={busy}
                locked={locked}
                refresh={refresh}
                onError={handlePricingError}
                onSave={save}
              />
            )}
          </CardContent>
        </Card>
      )}
    </main>
  );
}
