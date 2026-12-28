import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Button, Input, Modal, ModalBody, ModalContent, ModalFooter, ModalHeader, Pagination, Select, SelectItem, Spinner, Tab, Tabs, Textarea } from '@heroui/react';
import { Plus, RefreshCw } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import siteApi, { siteData } from '../../services/siteApi';
import type { DistributorSite, SiteAuditLog, SitePackage, SitePackagePatch } from '../../types/site';
import { showToast } from '../../components/Toast';
import { useAdminAuth } from '../../contexts/AdminAuthContext';
import SiteEditor from '../../components/site/SiteEditor';
import AdminDomainReview from '../../components/site/AdminDomainReview';
import AdminPricingTable from '../../components/site/AdminPricingTable';
import AdminDistributorSelect from '../../components/site/AdminDistributorSelect';
import CommissionWorkspace from '../../components/site/CommissionWorkspace';
import { describeSiteAudit } from '../../utils/siteAuditText';
import { useDebouncedValue } from '../../admin/useAdminDraft';
import { AdminPageTitle, EmptyBlock, ErrorBlock, LoadingBlock, Panel, StatusChip } from '../../admin/ui';

export default function SitesManagePage() {
  const { can } = useAdminAuth();
  const [params] = useSearchParams();
  const distributorId = Number(params.get('distributor_id')) || undefined;
  const [rows, setRows] = useState<DistributorSite[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [searchText, setSearchText] = useState('');
  const debouncedSearch = useDebouncedValue(searchText);
  const [section, setSection] = useState('settings');
  const [catalogRevision, setCatalogRevision] = useState<number>();
  const requestId = useRef(0);
  const listScroll = useRef(0);
  useEffect(() => {
    if (debouncedSearch !== searchText || debouncedSearch.trim() === search) return;
    setSearch(debouncedSearch.trim()); setPage(1);
  }, [debouncedSearch, searchText, search]);
  const [loading, setLoading] = useState(true);
  const [detail, setDetail] = useState<DistributorSite | null>(null);
  const [packages, setPackages] = useState<SitePackage[]>([]);
  const [audit, setAudit] = useState<SiteAuditLog[]>([]);
  const [auditPage, setAuditPage] = useState(1);
  const [auditTotal, setAuditTotal] = useState(0);
  const [auditLoading, setAuditLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState('');
  const [owner, setOwner] = useState<number | null>(null);
  const [remarks, setRemarks] = useState('');
  const [domains, setDomains] = useState('');
  const [kind, setKind] = useState<'self' | 'generic_white' | 'agent'>('generic_white');
  const [preset, setPreset] = useState('white_cdk');
  const [error, setError] = useState('');
  const [listError, setListError] = useState('');

  const load = useCallback(async () => {
    const id = ++requestId.current;
    setLoading(true); setError(''); setListError('');
    try {
      const response = await siteApi.listSites({ current_page: page, page_size: 20, distributor_id: distributorId, status: status || undefined, querystring: search || undefined });
      if (id !== requestId.current) return;
      setRows(siteData(response)); setTotal(response.total || 0);
    } catch (caught) { if (id === requestId.current) setListError(caught instanceof Error ? caught.message : '站点加载失败'); }
    finally { if (id === requestId.current) setLoading(false); }
  }, [page, status, search, distributorId]);
  const inDetail = !!detail;
  useEffect(() => { if (!inDetail) void load(); }, [load, inDetail]);

  const open = async (id: number) => {
    const seq = ++requestId.current;
    if (!detail) listScroll.current = window.scrollY;
    setLoading(true); setError('');
    try {
      const next = siteData(await siteApi.getSite(id));
      if (seq !== requestId.current) return;
      if (detail?.id !== next.id) setSection('settings');
      setDetail(next); setPackages([]); setCatalogRevision(undefined); setAudit([]); setAuditPage(1);
    } catch (caught) { if (seq === requestId.current) setError(caught instanceof Error ? caught.message : '详情加载失败'); }
    finally { if (seq === requestId.current) setLoading(false); }
  };
  useEffect(() => {
    if (!detail || section !== 'packages' || catalogRevision === detail.revision) return;
    let active = true;
    siteApi.getSitePackages(detail.id).then(siteData).then(data => {
      if (!active) return;
      if (data.site_revision !== detail.revision) throw new Error('站点刚被修改，请刷新后重试');
      setPackages(data.items); setCatalogRevision(data.site_revision);
    }).catch(e => { if (active) setError(e.message || '套餐加载失败'); });
    return () => { active = false; };
  }, [detail, section, catalogRevision]);
  useEffect(() => {
    if (!detail || section !== 'audit') return;
    let active = true;
    setAuditLoading(true);
    siteApi.getSiteAudit(detail.id, { current_page: auditPage, page_size: 20 }).then((response) => {
      const data = siteData(response);
      if (active) { setAudit(data); setAuditTotal(response.total || 0); }
    }).catch((caught) => { if (active) setError(caught instanceof Error ? caught.message : '变更记录加载失败'); })
      .finally(() => { if (active) setAuditLoading(false); });
    return () => { active = false; };
  }, [detail, auditPage, section]);

  const save = async (changes: Partial<DistributorSite>, impactToken?: string): Promise<boolean> => {
    if (!detail) return false;
    setBusy(true);
    try {
      const next = siteData(await siteApi.updateSite({ id: detail.id, revision: detail.revision, ...changes }, impactToken));
      setDetail(next); setPackages([]); showToast('站点配置已发布', 'success');
      return true;
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : '发布失败'; setError(message); showToast(message, 'error');
      return false;
    } finally { setBusy(false); }
  };
  const savePackages = async (items: SitePackagePatch[], impactToken?: string): Promise<boolean> => {
    if (!detail) return false;
    setBusy(true);
    try {
      const next = siteData(await siteApi.updateSitePackages(detail.id, detail.revision, items, impactToken));
      setPackages(next.items); setCatalogRevision(next.site_revision); setDetail({ ...detail, revision: next.site_revision }); showToast('套餐变更已发布', 'success'); return true;
    } catch (caught) { const message = caught instanceof Error ? caught.message : '套餐保存失败'; setError(message); showToast(message, 'error'); return false; }
    finally { setBusy(false); }
  };
  const create = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const next = siteData(await siteApi.createSite({
        name: name.trim(), kind, distributor_id: kind === 'agent' ? owner : null, remarks,
        domains: domains.split(/[\n,，]+/).map((value) => value.trim()).filter(Boolean),
        branding: preset === 'branded_online' ? 'branded' : 'white_label',
        sales_mode: preset === 'white_cdk' ? 'cdk' : preset === 'white_hybrid' ? 'hybrid' : 'online',
        notice_mode: 'custom', notice: '', features: { register: true },
        feature_limits: {}, permissions: {}, commission_enabled: false, commission_mode: 'spread', rule_version: 2, commission_rate: '0.35', min_profit_amount: '1.00', premium_fee_rate: '0.15', allow_reward_stacking: false,
      }));
      setCreateOpen(false); setName(''); setOwner(null); setKind('generic_white'); setRemarks(''); setDomains(''); await open(next.id); showToast('站点已创建，请授权套餐和代理编辑权限', 'success');
    } catch (caught) { showToast(caught instanceof Error ? caught.message : '创建失败', 'error'); }
    finally { setBusy(false); }
  };

  return <div className="admin-page space-y-5">
    <AdminPageTitle
      title="站点管理"
      description={`区分自营、通用白牌与正式代理站点；品牌展示不决定站点归属。${distributorId ? `当前仅显示代理 #${distributorId} 的正式站点。` : ''}`}
      actions={<>
        <Button variant="flat" aria-label="刷新站点" isLoading={loading} onPress={() => detail ? void open(detail.id) : void load()}><RefreshCw size={16} />刷新</Button>
        {can('site.manage') && <Button color="primary" startContent={<Plus size={16} />} onPress={() => { if (distributorId) { setKind('agent'); setOwner(distributorId); } setCreateOpen(true); }}>创建站点</Button>}
      </>}
    />
    {error && <Alert color="danger" title="操作未完成" description={error} />}
    {detail ? (
      <Panel>
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-4">
            <Button variant="flat" size="sm" onPress={() => { requestId.current++; setDetail(null); requestAnimationFrame(() => window.scrollTo(0, listScroll.current)); setError(''); }}>返回站点列表</Button>
            <h2 className="text-xl font-semibold">{detail.name}</h2>
            <span className="text-sm text-default-400">#{detail.id} · {detail.owner_name || '未分配代理'}</span>
          </div>
          <Tabs selectedKey={section} onSelectionChange={key => { setSection(String(key)); setError(''); }} aria-label="站点经营详情" variant="underlined">
            <Tab key="settings" title="站点配置"><SiteEditor site={detail} canManage={can('site.manage')} canFinancial={can('site.financial.manage')} busy={busy} onSave={save} /></Tab>
            <Tab key="domains" title="域名审批"><AdminDomainReview siteId={detail.id} canManage={can('site.manage')} onChanged={() => void open(detail.id)} /></Tab>
            <Tab key="packages" title="套餐与价格">{catalogRevision !== detail.revision ? (!error && <Spinner label="正在加载套餐" />) : <AdminPricingTable site={detail} items={packages} canManage={can('site.manage')} canFinancial={can('site.financial.manage')} busy={busy} onSave={savePackages} />}</Tab>
            {can('commission.read') && <Tab key="finance" title="销售与佣金"><CommissionWorkspace fixedSiteId={detail.id} /></Tab>}
            <Tab key="audit" title="变更记录">
              <div className="space-y-3 py-3">
                {auditLoading && <LoadingBlock label="正在加载变更记录…" />}
                {!auditLoading && !error && audit.map((entry) => {
                  const { title, lines } = describeSiteAudit(entry);
                  return <div key={entry.id} className="border-b border-default-100 pb-3 last:border-b-0">
                    <p className="text-sm"><span className="font-medium">{title}</span><span className="ml-2 text-xs text-default-400">{entry.created_at.replace('T', ' ').slice(0, 16)} · {entry.actor_type} #{entry.actor_id}</span></p>
                    {lines.length ? <ul className="mt-1 list-disc pl-5 text-sm text-default-600">{lines.map((line, index) => <li key={index}>{line}</li>)}</ul> : <p className="mt-1 text-xs text-default-400">无可显示的字段变化</p>}
                  </div>;
                })}
                {!auditLoading && !error && !audit.length && <EmptyBlock text="暂无变更记录" />}
                <Pagination page={auditPage} total={Math.max(1, Math.ceil(auditTotal / 20))} onChange={(value) => { setAuditPage(value); setError(''); }} />
              </div>
            </Tab>
          </Tabs>
        </div>
      </Panel>
    ) : (
      <Panel>
        <div className="space-y-4">
          <div className="admin-filter-bar">
            <Input size="sm" label="搜索站点、域名或代理" className="max-w-md" value={searchText} onValueChange={setSearchText} onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { setSearch(searchText.trim()); setPage(1); } }} />
            <Select size="sm" label="状态" className="max-w-xs" selectedKeys={[status || 'all']} onChange={(event) => { setStatus(event.target.value === 'all' ? '' : event.target.value); setPage(1); }}>
              <SelectItem key="all">全部</SelectItem><SelectItem key="active">正常经营</SelectItem><SelectItem key="paused">暂停新销售</SelectItem><SelectItem key="pending_approval">待开通</SelectItem>
            </Select>
          </div>
          {loading ? <LoadingBlock label="正在加载站点…" /> : listError ? <ErrorBlock error={listError} onRetry={load} /> : rows.length === 0 ? <EmptyBlock text="暂无符合条件的站点" detail="请创建站点或调整筛选。" /> : (
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr><th>站点</th><th>代理</th><th>内部备注</th><th>域名</th><th>模式</th><th>状态</th><th /></tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.id}>
                      <td>{row.name}<span className="ml-2 text-xs text-default-400">#{row.id}</span></td>
                      <td>{row.owner_name || '未分配'}</td>
                      <td><span className="block max-w-56 truncate text-default-500" title={row.remarks || ''}>{row.remarks || '-'}</span></td>
                      <td className="max-w-xs break-all">{row.domains.join('、')}</td>
                      <td><span className="text-default-500">{{ self: '自营', agent: '代理站', generic_white: '通用白牌' }[row.kind || 'agent']} · </span>{row.branding === 'white_label' ? '白牌' : '联营'} · {{ cdk: '纯CDK', online: '在线', hybrid: '在线＋CDK' }[row.sales_mode]}</td>
                      <td><StatusChip tone={row.status === 'active' ? 'success' : row.status === 'pending_approval' ? 'warning' : 'neutral'}>{row.status === 'active' ? '正常' : row.status === 'pending_approval' ? '待开通' : '暂停'}</StatusChip></td>
                      <td><Button size="sm" variant="flat" onPress={() => void open(row.id)}>管理</Button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <Pagination page={page} total={Math.max(1, Math.ceil(total / 20))} onChange={setPage} />
        </div>
      </Panel>
    )}
    <Modal isOpen={createOpen} onClose={() => !busy && setCreateOpen(false)} isDismissable={!busy}><ModalContent><ModalHeader>创建站点</ModalHeader><ModalBody><Input label="站点名称" isRequired value={name} onValueChange={setName} /><Select label="站点类型" selectedKeys={[kind]} isDisabled={!can('site.manage')} onChange={(event) => { const nextKind = event.target.value as typeof kind; setKind(nextKind); if (nextKind !== 'agent') setOwner(null); }}><SelectItem key="self">自营站点</SelectItem><SelectItem key="generic_white">通用白牌（公开白牌卡密）</SelectItem><SelectItem key="agent">正式代理站点</SelectItem></Select>{kind === 'agent' && <AdminDistributorSelect value={owner} isDisabled={!can('site.financial.manage')} onChange={setOwner} description="正式代理站点必须指定所属代理。" />}<Textarea label="内部备注" value={remarks} maxLength={2000} minRows={3} onValueChange={setRemarks} description="仅管理员可见，不会展示给代理或客户。" /><Textarea label="访问域名" isRequired value={domains} onValueChange={setDomains} description="每行一个已配置好的域名。新域名精确匹配，不修改网关。" /><Select label="初始预设" selectedKeys={[preset]} onChange={(event) => setPreset(event.target.value)}><SelectItem key="white_cdk">白牌 · 纯CDK</SelectItem><SelectItem key="white_online">白牌 · 在线购买</SelectItem><SelectItem key="white_hybrid">白牌 · 在线＋CDK</SelectItem><SelectItem key="branded_online">联营 · 在线购买</SelectItem></Select><Alert color="default" title="新站点默认不授权套餐、不计佣" description="创建后进入详情设置套餐、价格边界、代理权限和佣金比例。站点类型创建后不可变更；白牌展示不等于通用白牌类型。" /></ModalBody><ModalFooter><Button variant="flat" isDisabled={busy} onPress={() => setCreateOpen(false)}>取消</Button><Button color="primary" isLoading={busy} isDisabled={!name.trim() || !domains.trim() || (kind === 'agent' && !owner)} onPress={() => void create()}>创建并配置</Button></ModalFooter></ModalContent></Modal>
  </div>;
}
