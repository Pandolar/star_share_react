import React, { useEffect, useState } from 'react';
import { Alert, Button, Card, CardBody, Chip, Input, Modal, ModalBody, ModalContent, ModalFooter, ModalHeader, Pagination, Spinner, Tab, Tabs, useDisclosure } from '@heroui/react';
import { ArrowRight, ChevronLeft, ChevronRight, Plus, RefreshCw } from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import siteApi, { siteData } from '../../services/siteApi';
import distributorApiService, { DistributorInfo } from '../../services/distributorApi';
import type { DistributorSite, DistributorSiteStat, SiteAuditLog, SitePackage, SitePackagePatch } from '../../types/site';
import { showToast } from '../../components/Toast';
import SiteEditor from '../../components/site/SiteEditor';
import DistributorDomainEditor from '../../components/site/DistributorDomainEditor';
import DistributorPricingTable from '../../components/site/DistributorPricingTable';
import { describeSiteAudit } from '../../utils/siteAuditText';

const statusChip: Record<string, { label: string; color: 'success' | 'warning' | 'default' }> = {
  active: { label: '生效', color: 'success' }, paused: { label: '暂停', color: 'default' }, pending_approval: { label: '待审批', color: 'warning' },
};

export default function DistributorSitesPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [distributor, setDistributor] = useState<DistributorInfo | null>(null);
  const proposeModal = useDisclosure();
  const [proposeForm, setProposeForm] = useState({ name: '', domain: '' });
  const [sites, setSites] = useState<DistributorSite[]>([]);
  const [stats, setStats] = useState<Record<number, DistributorSiteStat>>({});
  const siteId = Number(params.get('site')) || sites[0]?.id || null;
  const [site, setSite] = useState<DistributorSite | null>(null);
  const [packages, setPackages] = useState<SitePackage[]>([]);
  const [audit, setAudit] = useState<SiteAuditLog[]>([]);
  const [auditPage, setAuditPage] = useState(1);
  const [auditTotal, setAuditTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const [railOpen, setRailOpen] = useState(true);
  const selectSite = (id: number) => { setParams({ site: String(id) }, { replace: true }); setAuditPage(1); };

  useEffect(() => {
    void distributorApiService.getSettings().then((response) => { if (response.code === 20000 && response.data) setDistributor(response.data); }).catch(() => undefined);
  }, []);
  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const all: DistributorSite[] = [];
        let page = 1; let total = Infinity;
        while (all.length < total) {
          const response = await siteApi.listDistributorSites({ current_page: page, page_size: 100 });
          const next = siteData(response); if (!next.length) break;
          all.push(...next); total = response.total || all.length; page += 1;
        }
        if (active) setSites(all);
      } catch (caught) { if (active) setError(caught instanceof Error ? caught.message : '站点加载失败'); }
      finally { if (active) setLoading(false); }
    })();
    void siteApi.getDistributorSiteStats().then((response) => {
      if (active) setStats(Object.fromEntries(siteData(response).sites.map((row) => [row.site_id, row])));
    }).catch(() => undefined);
    return () => { active = false; };
  }, [revision]);
  useEffect(() => {
    if (!siteId) return;
    let active = true;
    setLoading(true); setError('');
    void Promise.all([siteApi.getDistributorSite(siteId), siteApi.getDistributorSitePackages(siteId)]).then(([a, b]) => {
      if (active) { setSite(siteData(a)); setPackages(siteData(b).items); }
    }).catch((caught) => { if (active) setError(caught instanceof Error ? caught.message : '站点详情加载失败'); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [siteId, revision]);
  useEffect(() => {
    if (!siteId) return;
    let active = true;
    void siteApi.getDistributorSiteAudit(siteId, { current_page: auditPage, page_size: 20 }).then((response) => {
      const rows = siteData(response); if (active) { setAudit(rows); setAuditTotal(response.total || 0); }
    }).catch(() => undefined);
    return () => { active = false; };
  }, [siteId, auditPage, site?.revision]);

  const save = async (changes: Partial<DistributorSite>): Promise<boolean> => {
    if (!site) return false;
    setBusy(true);
    try { const next = siteData(await siteApi.updateDistributorSite({ id: site.id, revision: site.revision, ...changes })); setSite(next); setSites((rows) => rows.map((row) => row.id === next.id ? next : row)); showToast('站点设置已发布', 'success'); return true; }
    catch (caught) { const message = caught instanceof Error ? caught.message : '发布失败'; showToast(message, 'error'); return false; }
    finally { setBusy(false); }
  };
  const saveDomains = async (rules: NonNullable<DistributorSite['domain_rules']>): Promise<boolean> => {
    if (!site) return false;
    setBusy(true);
    try {
      const next = siteData(await siteApi.updateDistributorSite({ id: site.id, revision: site.revision, domain_rules: rules }));
      setSite(next); setSites((rows) => rows.map((row) => row.id === next.id ? next : row));
      showToast(next.pending_domain_rules ? '域名变更已提交，等待管理员审批' : '已撤回待审申请', 'success');
      return true;
    } catch (caught) { showToast(caught instanceof Error ? caught.message : '提交失败', 'error'); return false; }
    finally { setBusy(false); }
  };
  const savePackages = async (items: SitePackagePatch[]): Promise<boolean> => {
    if (!site) return false;
    setBusy(true);
    try { const next = siteData(await siteApi.updateDistributorSitePackages(site.id, site.revision, items)); setPackages(next.items); setSite({ ...site, revision: next.site_revision }); showToast('售价与上下架已发布', 'success'); return true; }
    catch (caught) { const message = caught instanceof Error ? caught.message : '保存失败'; showToast(message, 'error'); return false; }
    finally { setBusy(false); }
  };

  const isSubAccount = Boolean(distributor?.parent_distributor_id);
  // 站点少时不再用左侧栏，直接横向排列、详情占满整宽；多站点时才用可折叠窄侧栏
  const compactSites = sites.length <= 3;
  const proposeSite = async () => {
    setBusy(true);
    try {
      const response = await distributorApiService.proposeSite({ name: proposeForm.name.trim(), domain: proposeForm.domain.trim() });
      if (response.code !== 20000) throw new Error(response.msg || '提交失败');
      showToast('站点已提交，等待上级代理审批', 'success');
      proposeModal.onClose(); setProposeForm({ name: '', domain: '' }); setRevision((value) => value + 1);
    } catch (caught) { showToast(caught instanceof Error ? caught.message : '提交失败', 'error'); }
    finally { setBusy(false); }
  };

  return <main className="space-y-6">
    <header className="flex flex-wrap items-center justify-between gap-4">
      <div><h1 className="text-2xl font-semibold">站点与定价</h1><p className="mt-1 text-sm text-default-500">选择站点，调整售价和上下架，修改公告与功能。</p></div>
      <div className="flex gap-2">
        {isSubAccount && <Button color="primary" variant="flat" startContent={<Plus size={16} />} onPress={proposeModal.onOpen}>申请站点</Button>}
        <Button variant="flat" startContent={<RefreshCw size={16} />} isDisabled={busy} onPress={() => setRevision((value) => value + 1)}>刷新</Button>
      </div>
    </header>
    {error && <Alert color="danger" title="操作未完成" description={error} />}

    <Modal isOpen={proposeModal.isOpen} onOpenChange={proposeModal.onOpenChange} size="sm"><ModalContent>
      <ModalHeader>申请站点</ModalHeader>
      <ModalBody className="gap-3">
        <p className="text-xs text-default-500">提交后由上级代理审批，批准后站点才对外生效。收益规则沿用上级站点的配置。</p>
        <Input label="站点名称" value={proposeForm.name} onValueChange={(value) => setProposeForm((current) => ({ ...current, name: value }))} isRequired />
        <Input label="站点域名" placeholder="如 shop.example.com" value={proposeForm.domain} onValueChange={(value) => setProposeForm((current) => ({ ...current, domain: value }))} isRequired />
      </ModalBody>
      <ModalFooter><Button variant="light" onPress={proposeModal.onClose}>取消</Button><Button color="primary" isLoading={busy} isDisabled={!proposeForm.name.trim() || !proposeForm.domain.trim()} onPress={() => void proposeSite()}>提交申请</Button></ModalFooter>
    </ModalContent></Modal>

    {!sites.length && !loading ? <Alert color="warning" title="暂无站点" description={isSubAccount ? '可以点右上角「申请站点」，上级代理批准后即可经营。' : '管理员分配站点后，可以在这里调整售价、公告和功能。历史收益仍可在「收益与对账」查看。'} /> :
    <div className={compactSites ? 'space-y-4' : `grid gap-5 ${railOpen ? 'lg:grid-cols-[200px_1fr]' : 'lg:grid-cols-[3.5rem_1fr]'}`}>
      {compactSites ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-default-500">选择站点</span>
          {sites.map((row) => {
            const chip = statusChip[row.status] || { label: row.status, color: 'default' as const };
            const active = row.id === siteId;
            return <Button key={row.id} size="sm" radius="full" variant={active ? 'solid' : 'flat'} color={active ? 'primary' : 'default'} onPress={() => selectSite(row.id)}>
              <span className="font-medium">{row.name}</span>
              <span className={active ? 'text-xs opacity-80' : 'text-xs text-default-500'}>{row.domains.join('、') || '未绑定域名'} · {chip.label}</span>
            </Button>;
          })}
        </div>
      ) : (
        <aside className="space-y-2">
          <div className="flex items-center justify-between gap-1">
            {railOpen && <p className="text-xs text-default-500">共 {sites.length} 个站点</p>}
            <Button isIconOnly size="sm" variant="flat" aria-label={railOpen ? '收起站点列表' : '展开站点列表'} onPress={() => setRailOpen((value) => !value)}>
              {railOpen ? <ChevronLeft size={16} /> : <ChevronRight size={16} />}
            </Button>
          </div>
          {railOpen && sites.map((row) => {
            const stat = stats[row.id]; const chip = statusChip[row.status] || { label: row.status, color: 'default' as const };
            return <Card key={row.id} isPressable shadow="none" onPress={() => selectSite(row.id)} className={`w-full border ${row.id === siteId ? 'border-primary bg-primary-50/50' : 'border-default-200'}`}>
              <CardBody className="gap-1 p-3">
                <div className="flex items-center justify-between gap-2"><p className="truncate font-medium">{row.name}</p><Chip size="sm" variant="flat" color={chip.color}>{chip.label}</Chip></div>
                <p className="truncate text-xs text-default-500">{row.domains.join('、') || '未绑定域名'}</p>
                {stat && <p className="text-xs text-default-400">累计新增 {stat.new_users} 人 · 付费 {stat.paid_orders} 笔</p>}
              </CardBody>
            </Card>;
          })}
        </aside>
      )}
      <section className="min-w-0">
        {loading && !site ? <Spinner label="正在加载站点…" /> : site && <Card shadow="none" className="border border-default-200"><CardBody className="gap-4 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-default-600">
              <span className="font-semibold text-foreground">{site.name}</span> · {site.domains.join('、') || '未绑定域名'} · {(statusChip[site.status] || { label: site.status }).label} · 版本 {site.revision}
            </p>
            <Button size="sm" variant="flat" endContent={<ArrowRight size={14} />} onPress={() => navigate(`/distributor/earnings?site=${site.id}`)}>查看本站收益</Button>
          </div>
          {site.status === 'pending_approval' && <Alert color="warning" title="站点待上级代理审批" description="批准后站点才会对外生效；可以先完善售价、公告与功能，审批前不会产生销售。" />}
          <Tabs aria-label="站点经营" variant="underlined">
            <Tab key="pricing" title="售价与上下架"><DistributorPricingTable site={site} items={packages} busy={busy} onSave={savePackages} /></Tab>
            <Tab key="config" title="公告与功能"><SiteEditor site={site} distributor busy={busy} onSave={save} /></Tab>
            <Tab key="domains" title={<span>访问域名{site.pending_domain_rules?.length ? <Chip size="sm" variant="flat" color="warning" className="ml-1">待审</Chip> : null}</span>}>
              <div className="py-2"><DistributorDomainEditor site={site} busy={busy} onSubmit={saveDomains} /></div>
            </Tab>
            <Tab key="audit" title="修改记录"><div className="space-y-2 py-2">
              {audit.map((entry) => { const { title, lines } = describeSiteAudit(entry); return <div key={entry.id} className="rounded-xl border border-default-200 p-3">
                <p className="text-sm"><span className="font-medium">{title}</span><span className="ml-2 text-xs text-default-400">{entry.created_at.replace('T', ' ').slice(0, 16)}</span></p>
                {lines.length ? <ul className="mt-1 list-disc pl-5 text-sm text-default-600">{lines.map((line, index) => <li key={index}>{line}</li>)}</ul> : <p className="mt-1 text-xs text-default-400">无可显示的字段变化</p>}
              </div>; })}
              {!audit.length && <p className="text-default-500">暂无你的修改记录</p>}
              {auditTotal > 20 && <Pagination page={auditPage} total={Math.ceil(auditTotal / 20)} onChange={setAuditPage} />}
            </div></Tab>
          </Tabs>
        </CardBody></Card>}
      </section>
    </div>}
  </main>;
}
