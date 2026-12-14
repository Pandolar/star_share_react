import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Button, Card, CardBody, Input, Select, SelectItem, Spinner, Switch } from '@heroui/react';
import { Copy, ExternalLink, RefreshCw, RotateCcw } from 'lucide-react';
import siteApi, { siteData } from '../../services/siteApi';
import type { DistributorSite, PackageEarning, SitePackage, SitePackagePatch } from '../../types/site';
import distributorApiService from '../../services/distributorApi';
import { showToast } from '../../components/Toast';

const effectivePrice = (item: SitePackage) => item.custom_price ?? item.effective_price ?? item.main_price;
const samePrice = (left: string | null, right: string | null) => left === null || right === null ? left === right : Number(left) === Number(right);
const money = (value: string | number) => `¥${Number(value).toFixed(2)}`;

export default function DistributorProductsPage() {
  const [sites, setSites] = useState<DistributorSite[]>([]);
  const [siteId, setSiteId] = useState('');
  const [site, setSite] = useState<DistributorSite | null>(null);
  const [items, setItems] = useState<SitePackage[]>([]);
  const [draft, setDraft] = useState<SitePackage[]>([]);
  const [previews, setPreviews] = useState<Record<number, PackageEarning>>({});
  const [filter, setFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [cdkPrices, setCdkPrices] = useState<Record<number, number>>({});
  const [factor, setFactor] = useState('1.2');
  const timers = useRef<Record<number, ReturnType<typeof window.setTimeout>>>({});

  const loadSites = useCallback(async () => {
    setLoading(true);
    try {
      const next = siteData(await siteApi.listDistributorSites({ current_page: 1, page_size: 100 }));
      setSites(next);
      const id = siteId || String(next[0]?.id || '');
      setSiteId(id);
      if (!id) { setSite(null); setItems([]); setDraft([]); return; }
      const [siteResponse, productResponse, cdkResponse] = await Promise.all([siteApi.getDistributorSite(Number(id)), siteApi.getDistributorSitePackages(Number(id)), distributorApiService.getPackages()]);
      setSite(siteData(siteResponse));
      setItems(siteData(productResponse).items);
      setDraft(siteData(productResponse).items);
      if (cdkResponse.code === 20000 && cdkResponse.data) setCdkPrices(Object.fromEntries(cdkResponse.data.map((item) => [item.package_id, item.unit_price])));
      setPreviews({});
    } catch (caught) { showToast(caught instanceof Error ? caught.message : '商品加载失败', 'error'); }
    finally { setLoading(false); }
  }, [siteId]);
  useEffect(() => { void loadSites(); }, [loadSites]);
  useEffect(() => () => Object.values(timers.current).forEach(clearTimeout), []);

  const canPrice = site?.permissions.edit_prices === true && site.sales_mode !== 'cdk';
  const canToggle = site?.permissions.edit_packages === true;
  const visible = useMemo(() => draft.filter((item) => `${item.name} ${item.category}`.toLowerCase().includes(filter.trim().toLowerCase())), [draft, filter]);
  const patches = draft.flatMap((item) => {
    const original = items.find((row) => row.package_id === item.package_id);
    if (!original) return [];
    const patch: SitePackagePatch = { package_id: item.package_id };
    if (item.enabled !== original.enabled) patch.enabled = item.enabled;
    if (!samePrice(item.custom_price, original.custom_price)) patch.custom_price = item.custom_price;
    return Object.keys(patch).length > 1 ? [patch] : [];
  });

  const requestEstimate = (item: SitePackage, price: string | null) => {
    if (!site || site.sales_mode === 'cdk') return;
    clearTimeout(timers.current[item.package_id]);
    const value = price ?? item.main_price;
    if (!(Number(value) > 0)) return;
    timers.current[item.package_id] = setTimeout(() => {
      void siteApi.previewEarning(site.id, item.package_id, value).then((response) => setPreviews((old) => ({ ...old, [item.package_id]: siteData(response) }))).catch(() => undefined);
    }, 350);
  };
  const change = (id: number, patch: Partial<SitePackage>) => setDraft((rows) => rows.map((item) => item.package_id === id ? { ...item, ...patch } : item));
  const changePrice = (item: SitePackage, price: string | null) => { change(item.package_id, { custom_price: price }); requestEstimate(item, price); };
  const estimate = (item: SitePackage) => {
    const original = items.find((row) => row.package_id === item.package_id);
    return original && samePrice(original.custom_price, item.custom_price) ? item.earning : previews[item.package_id];
  };
  const applyFactor = () => {
    const ratio = Number(factor);
    if (!(ratio > 0)) { showToast('输入大于 0 的倍数，例如 1.2 表示主站价的 1.2 倍', 'warning'); return; }
    for (const item of visible) {
      if (!item.allowed || !item.enabled || site?.sales_mode === 'cdk') continue;
      let price = Number(item.main_price) * ratio;
      price = Math.max(Number(item.min_price), item.max_price === null ? price : Math.min(Number(item.max_price), price));
      changePrice(item, price.toFixed(2));
    }
  };
  const save = async () => {
    if (!site || !patches.length) return;
    setBusy(true);
    try {
      const response = siteData(await siteApi.updateDistributorSitePackages(site.id, site.revision, patches));
      setItems(response.items); setDraft(response.items); setSite({ ...site, revision: response.site_revision }); setPreviews({});
      showToast('商品设置已发布，新订单将使用更新后的价格和上架状态', 'success');
    } catch (caught) { showToast(caught instanceof Error ? caught.message : '发布失败', 'error'); }
    finally { setBusy(false); }
  };
  const copyLink = async () => {
    const domain = site?.domains[0];
    if (!domain) { showToast('请先在站点页完成域名审批', 'warning'); return; }
    await navigator.clipboard.writeText(`https://${domain}`);
    showToast('购买链接已复制', 'success');
  };

  return <main className="space-y-5">
    <header className="flex flex-wrap items-center justify-between gap-3"><div><h1 className="text-2xl font-semibold">商品与售价</h1><p className="mt-1 text-sm text-default-500">只管理已授权商品。在线售价、卡密进货价和收益按销售方式分别展示。</p></div><Button variant="flat" startContent={<RefreshCw size={16} />} isLoading={loading} onPress={() => void loadSites()}>刷新</Button></header>
    {!loading && !sites.length && <Alert color="warning" title="暂无商品站点" description="管理员分配正式代理站点并授权商品后，这里才会显示可经营商品。" />}
    {sites.length > 1 && <Select aria-label="选择站点" className="max-w-md" selectedKeys={[siteId]} onChange={(event) => setSiteId(event.target.value)}>{sites.map((item) => <SelectItem key={String(item.id)}>{item.name}</SelectItem>)}</Select>}
    {site && <Alert color="default" title={site.sales_mode === 'cdk' ? '纯卡密站点' : site.sales_mode === 'online' ? '在线购买站点' : '在线购买和卡密均可用'} description="批量操作只影响当前筛选结果。发布前可随时恢复原价或放弃草稿；已经生成的卡密和已完成订单不会改价。" />}
    {loading && !site ? <Spinner label="正在加载商品" /> : site && <Card shadow="none" className="border border-default-200"><CardBody className="gap-4 p-5">
      <div className="flex flex-wrap items-end gap-3"><Input className="max-w-sm" label="搜索商品" value={filter} onValueChange={setFilter} /><Input className="w-36" label="主站价倍数" type="number" min="0.01" step="0.05" value={factor} onValueChange={setFactor} isDisabled={!canPrice || busy} description="只调整筛选中已授权且上架的商品，自动按价格边界截取。" /><Button size="sm" variant="flat" isDisabled={!canPrice || busy} onPress={applyFactor}>批量调价</Button><Button size="sm" variant="flat" isDisabled={!canToggle || busy} onPress={() => setDraft((rows) => rows.map((item) => item.allowed && visible.some((row) => row.package_id === item.package_id) ? { ...item, enabled: true } : item))}>上架筛选项</Button><Button size="sm" variant="flat" isDisabled={!canToggle || busy} onPress={() => setDraft((rows) => rows.map((item) => item.allowed && visible.some((row) => row.package_id === item.package_id) ? { ...item, enabled: false } : item))}>下架筛选项</Button><Button size="sm" variant="light" startContent={<RotateCcw size={14} />} isDisabled={!canPrice || busy} onPress={() => setDraft((rows) => rows.map((item) => item.allowed && visible.some((row) => row.package_id === item.package_id) ? { ...item, custom_price: null } : item))}>恢复主站价</Button><div className="ml-auto flex gap-2"><Button size="sm" variant="flat" isDisabled={!patches.length || busy} onPress={() => { setDraft(items); setPreviews({}); }}>放弃草稿</Button><Button size="sm" color="primary" isLoading={busy} isDisabled={!patches.length} onPress={() => void save()}>发布 {patches.length} 项</Button></div></div>
      <div className="overflow-x-auto"><table className="w-full min-w-[900px] text-left text-sm"><thead><tr className="border-b border-default-200"><th className="p-3">商品</th><th className="p-3">销售</th><th className="p-3">在线售价</th><th className="p-3">卡密进货价</th><th className="p-3">当前收益估算</th><th className="p-3">购买入口</th></tr></thead><tbody>{visible.map((item) => { const value = effectivePrice(item); const earning = estimate(item); const outOfRange = Number(value) < Number(item.min_price) || (item.max_price !== null && Number(value) > Number(item.max_price)); const cdkPrice = cdkPrices[item.package_id]; return <tr key={item.package_id} className="border-b border-default-100 align-top"><td className="p-3"><p className="font-medium">{item.name}</p><p className="text-xs text-default-500">{item.duration} 天 · 主站价 {money(item.main_price)}</p></td><td className="p-3"><Switch size="sm" aria-label={`${item.name}上架`} isSelected={item.enabled} isDisabled={!canToggle || busy || !item.allowed} onValueChange={(enabled) => change(item.package_id, { enabled })} /><p className="mt-1 text-xs text-default-500">{item.available ? '可销售' : item.unavailable_reason || '不可销售'}</p></td><td className="p-3"><Input size="sm" aria-label={`${item.name}在线售价`} type="number" min="0.01" step="0.01" value={item.custom_price ?? ''} placeholder={item.main_price} isReadOnly={!canPrice || busy} isInvalid={outOfRange} onValueChange={(value) => changePrice(item, value || null)} /><p className="mt-1 text-xs text-default-500">授权范围 {money(item.min_price)} 至 {item.max_price === null ? '不限' : money(item.max_price)}</p></td><td className="p-3"><p className="font-medium">{cdkPrice === undefined ? '未授权' : money(cdkPrice)}</p><p className="mt-1 text-xs text-default-500">生成卡密时按此价扣除余额</p></td><td className="p-3">{site.sales_mode === 'cdk' ? <span className="text-default-400">不适用</span> : earning?.without_invite ? <><p className="font-medium text-primary">{money(earning.without_invite.mine)}</p><p className="mt-1 text-xs text-default-500">按当前售价估算；优惠与邀请奖励会影响实际结果</p></> : <span className="text-default-400">调整售价后自动试算</span>}</td><td className="p-3">{site.sales_mode !== 'cdk' && <><Button isIconOnly size="sm" variant="light" aria-label="复制站点购买页链接" isDisabled={!site.domains[0]} onPress={() => void copyLink()}><Copy size={15} /></Button><Button isIconOnly as="a" size="sm" variant="light" aria-label="打开站点购买页" href={site.domains[0] ? `https://${site.domains[0]}` : undefined} target="_blank" rel="noreferrer" isDisabled={!site.domains[0]}><ExternalLink size={15} /></Button></>}{site.sales_mode !== 'online' && <Button as="a" size="sm" variant="flat" href={`/distributor/cards?package_id=${item.package_id}`}>卡密进货</Button>}</td></tr>; })}</tbody></table></div>
      {!visible.length && <p className="py-6 text-center text-default-500">没有匹配的已授权商品</p>}
    </CardBody></Card>}
  </main>;
}
