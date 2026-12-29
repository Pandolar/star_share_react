import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import { ArrowLeft, Plus, RefreshCw, Search } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import siteApi, { siteData } from '../../../services/siteApi';
import type { DistributorSite, SiteAuditLog, SitePackage, SitePackagePatch } from '../../../types/site';
import { useAdminAuth } from '../../../contexts/AdminAuthContext';
import { describeSiteAudit } from '../../../utils/siteAuditText';
import {
  DataTable,
  FilterBar,
  FormField,
  LoadingState,
  PageHeader,
  type AdminColumnMeta,
} from '../../components';
import {
  adminToast,
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea,
} from '../../ui';
import { AdminCommissionWorkspace } from '../commissions/AdminCommissionWorkspace';
import { AdminDomainReview } from './AdminDomainReview';
import { AdminPricingTable } from './AdminPricingTable';
import { AdminSiteEditor } from './AdminSiteEditor';
import { AdminDistributorSelect, useDebouncedValue } from './adminSiteHelpers';

const KIND_LABELS: Record<string, string> = {
  self: '自营',
  agent: '代理站',
  generic_white: '通用白牌',
};

const SALES_MODE_LABELS: Record<string, string> = {
  cdk: '纯CDK',
  online: '在线',
  hybrid: '在线＋CDK',
};

export default function SitesManagePage() {
  const { can } = useAdminAuth();
  const [params] = useSearchParams();
  const distributorId = Number(params.get('distributor_id')) || undefined;

  const [rows, setRows] = useState<DistributorSite[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [searchText, setSearchText] = useState('');
  const debouncedSearch = useDebouncedValue(searchText);
  const [section, setSection] = useState('settings');
  const [catalogRevision, setCatalogRevision] = useState<number>();
  const requestId = useRef(0);
  const listScroll = useRef(0);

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

  useEffect(() => {
    if (debouncedSearch !== searchText || debouncedSearch.trim() === search) return;
    setSearch(debouncedSearch.trim());
    setPage(1);
  }, [debouncedSearch, searchText, search]);

  const load = useCallback(async () => {
    const id = ++requestId.current;
    setLoading(true);
    setError('');
    setListError('');
    try {
      const response = await siteApi.listSites({
        current_page: page,
        page_size: pageSize,
        distributor_id: distributorId,
        status: status || undefined,
        querystring: search || undefined,
      });
      if (id !== requestId.current) return;
      setRows(siteData(response));
      setTotal(response.total || 0);
    } catch (caught) {
      if (id === requestId.current) {
        setListError(caught instanceof Error ? caught.message : '站点加载失败');
      }
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, [page, pageSize, status, search, distributorId]);

  const inDetail = Boolean(detail);
  useEffect(() => {
    if (!inDetail) void load();
  }, [load, inDetail]);

  const openDetail = useCallback(
    async (id: number) => {
      const seq = ++requestId.current;
      if (!detail) listScroll.current = window.scrollY;
      setLoading(true);
      setError('');
      try {
        const next = siteData(await siteApi.getSite(id));
        if (seq !== requestId.current) return;
        if (detail?.id !== next.id) setSection('settings');
        setDetail(next);
        setPackages([]);
        setCatalogRevision(undefined);
        setAudit([]);
        setAuditPage(1);
      } catch (caught) {
        if (seq === requestId.current) {
          setError(caught instanceof Error ? caught.message : '详情加载失败');
        }
      } finally {
        if (seq === requestId.current) setLoading(false);
      }
    },
    [detail],
  );

  useEffect(() => {
    if (!detail || section !== 'packages' || catalogRevision === detail.revision) return;
    let active = true;
    siteApi
      .getSitePackages(detail.id)
      .then(siteData)
      .then((data) => {
        if (!active) return;
        if (data.site_revision !== detail.revision) {
          throw new Error('站点刚被修改，请刷新后重试');
        }
        setPackages(data.items);
        setCatalogRevision(data.site_revision);
      })
      .catch((e) => {
        if (active) setError(e instanceof Error ? e.message : '套餐加载失败');
      });
    return () => {
      active = false;
    };
  }, [detail, section, catalogRevision]);

  useEffect(() => {
    if (!detail || section !== 'audit') return;
    let active = true;
    setAuditLoading(true);
    siteApi
      .getSiteAudit(detail.id, { current_page: auditPage, page_size: 20 })
      .then((response) => {
        const data = siteData(response);
        if (active) {
          setAudit(data);
          setAuditTotal(response.total || 0);
        }
      })
      .catch((caught) => {
        if (active) setError(caught instanceof Error ? caught.message : '变更记录加载失败');
      })
      .finally(() => {
        if (active) setAuditLoading(false);
      });
    return () => {
      active = false;
    };
  }, [detail, auditPage, section]);

  const save = async (changes: Partial<DistributorSite>, impactToken?: string): Promise<boolean> => {
    if (!detail) return false;
    setBusy(true);
    try {
      const next = siteData(
        await siteApi.updateSite({ id: detail.id, revision: detail.revision, ...changes }, impactToken),
      );
      setDetail(next);
      setPackages([]);
      adminToast.success('站点配置已发布');
      return true;
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : '发布失败';
      setError(message);
      adminToast.error(message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const savePackages = async (
    items: SitePackagePatch[],
    impactToken?: string,
  ): Promise<boolean> => {
    if (!detail) return false;
    setBusy(true);
    try {
      const next = siteData(
        await siteApi.updateSitePackages(detail.id, detail.revision, items, impactToken),
      );
      setPackages(next.items);
      setCatalogRevision(next.site_revision);
      setDetail({ ...detail, revision: next.site_revision });
      adminToast.success('套餐变更已发布');
      return true;
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : '套餐保存失败';
      setError(message);
      adminToast.error(message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const create = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const next = siteData(
        await siteApi.createSite({
          name: name.trim(),
          kind,
          distributor_id: kind === 'agent' ? owner : null,
          remarks,
          domains: domains
            .split(/[\n,，]+/)
            .map((value) => value.trim())
            .filter(Boolean),
          branding: preset === 'branded_online' ? 'branded' : 'white_label',
          sales_mode:
            preset === 'white_cdk' ? 'cdk' : preset === 'white_hybrid' ? 'hybrid' : 'online',
          notice_mode: 'custom',
          notice: '',
          features: { register: true },
          feature_limits: {},
          permissions: {},
          commission_enabled: false,
          commission_mode: 'spread',
          rule_version: 2,
          commission_rate: '0.35',
          min_profit_amount: '1.00',
          premium_fee_rate: '0.15',
          allow_reward_stacking: false,
        }),
      );
      setCreateOpen(false);
      setName('');
      setOwner(null);
      setKind('generic_white');
      setRemarks('');
      setDomains('');
      await openDetail(next.id);
      adminToast.success('站点已创建，请授权套餐和代理编辑权限');
    } catch (caught) {
      adminToast.error(caught instanceof Error ? caught.message : '创建失败');
    } finally {
      setBusy(false);
    }
  };

  const listColumns = useMemo<ColumnDef<DistributorSite, unknown>[]>(
    () => [
      {
        id: 'name',
        header: '站点',
        size: 200,
        enableHiding: false,
        cell: ({ row }) => (
          <div>
            <span className="font-medium text-[var(--a-fg)]">{row.original.name}</span>
            <span className="ml-2 font-mono text-xs text-[var(--a-fg-muted)]">
              #{row.original.id}
            </span>
          </div>
        ),
      },
      {
        id: 'owner',
        header: '代理',
        size: 140,
        meta: { label: '代理' } as AdminColumnMeta,
        cell: ({ row }) => (
          <span className="text-[13px] text-[var(--a-fg)]">
            {row.original.owner_name || '未分配'}
          </span>
        ),
      },
      {
        id: 'remarks',
        header: '内部备注',
        size: 200,
        meta: { label: '内部备注' } as AdminColumnMeta,
        cell: ({ row }) => (
          <span
            className="block max-w-56 truncate text-xs text-[var(--a-fg-muted)]"
            title={row.original.remarks || ''}
          >
            {row.original.remarks || '—'}
          </span>
        ),
      },
      {
        id: 'domains',
        header: '域名',
        size: 240,
        meta: { label: '域名' } as AdminColumnMeta,
        cell: ({ row }) => (
          <span className="block max-w-xs break-all font-mono text-xs text-[var(--a-fg)]">
            {row.original.domains.length ? row.original.domains.join('、') : '—'}
          </span>
        ),
      },
      {
        id: 'mode',
        header: '模式',
        size: 200,
        meta: { label: '模式' } as AdminColumnMeta,
        cell: ({ row }) => (
          <span className="whitespace-nowrap text-xs text-[var(--a-fg)]">
            <span className="text-[var(--a-fg-muted)]">
              {KIND_LABELS[row.original.kind || 'agent']} ·{' '}
            </span>
            {row.original.branding === 'white_label' ? '白牌' : '联营'} ·{' '}
            {SALES_MODE_LABELS[row.original.sales_mode] || row.original.sales_mode}
          </span>
        ),
      },
      {
        id: 'status',
        header: '状态',
        size: 100,
        meta: { label: '状态' } as AdminColumnMeta,
        cell: ({ row }) => {
          const st = row.original.status;
          return (
            <Badge tone={st === 'active' ? 'success' : st === 'pending_approval' ? 'warning' : 'neutral'}>
              {st === 'active' ? '正常' : st === 'pending_approval' ? '待开通' : '暂停'}
            </Badge>
          );
        },
      },
      {
        id: 'actions',
        header: '操作',
        size: 96,
        enableHiding: false,
        meta: { align: 'right', stickyRight: true, label: '操作' } as AdminColumnMeta,
        cell: ({ row }) => (
          <Button size="xs" variant="secondary" onClick={() => void openDetail(row.original.id)}>
            管理
          </Button>
        ),
      },
    ],
    [openDetail],
  );

  const auditColumns = useMemo<ColumnDef<SiteAuditLog, unknown>[]>(
    () => [
      {
        id: 'action',
        header: '变更操作',
        size: 180,
        enableHiding: false,
        cell: ({ row }) => {
          const { title } = describeSiteAudit(row.original);
          return (
            <div>
              <p className="font-medium text-[var(--a-fg)]">{title}</p>
              <p className="mt-0.5 text-xs text-[var(--a-fg-muted)]">
                {row.original.actor_type} #{row.original.actor_id}
              </p>
            </div>
          );
        },
      },
      {
        id: 'changes',
        header: '字段变化',
        size: 460,
        cell: ({ row }) => {
          const { lines } = describeSiteAudit(row.original);
          return lines.length ? (
            <ul className="list-disc space-y-0.5 pl-4 text-xs text-[var(--a-fg-muted)]">
              {lines.map((line, index) => (
                <li key={index}>{line}</li>
              ))}
            </ul>
          ) : (
            <span className="text-xs text-[var(--a-fg-subtle)]">无可显示的字段变化</span>
          );
        },
      },
      {
        id: 'created_at',
        header: '时间',
        size: 150,
        meta: { align: 'right' } as AdminColumnMeta,
        cell: ({ row }) => (
          <span className="whitespace-nowrap text-xs tabular-nums text-[var(--a-fg-muted)]">
            {row.original.created_at.replace('T', ' ').slice(0, 16)}
          </span>
        ),
      },
    ],
    [],
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        title="站点管理"
        count={detail ? undefined : total}
        description={`区分自营、通用白牌与正式代理站点；品牌展示不决定站点归属。${
          distributorId ? `当前仅显示代理 #${distributorId} 的正式站点。` : ''
        }`}
        actions={
          <>
            <Button
              variant="outline"
              size="sm"
              aria-label="刷新站点"
              loading={loading}
              onClick={() => (detail ? void openDetail(detail.id) : void load())}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              刷新
            </Button>
            {can('site.manage') && (
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  if (distributorId) {
                    setKind('agent');
                    setOwner(distributorId);
                  }
                  setCreateOpen(true);
                }}
              >
                <Plus className="h-3.5 w-3.5" />
                创建站点
              </Button>
            )}
          </>
        }
      />

      {error && (
        <div className="px-4 pb-3 md:px-6">
          <Alert tone="danger" title="操作未完成">
            {error}
          </Alert>
        </div>
      )}

      {detail ? (
        <div className="flex-1 overflow-y-auto px-4 pb-6 md:px-6">
          <Card>
            <CardContent className="space-y-5">
              <div className="flex flex-wrap items-center gap-3">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    requestId.current++;
                    setDetail(null);
                    requestAnimationFrame(() => window.scrollTo(0, listScroll.current));
                    setError('');
                  }}
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  返回站点列表
                </Button>
                <h2 className="text-lg font-semibold text-[var(--a-fg)]">{detail.name}</h2>
                <span className="text-xs text-[var(--a-fg-muted)]">
                  #{detail.id} · {detail.owner_name || '未分配代理'}
                </span>
              </div>

              <Tabs
                value={section}
                onValueChange={(value) => {
                  setSection(value);
                  setError('');
                }}
              >
                <TabsList aria-label="站点经营详情">
                  <TabsTrigger value="settings">站点配置</TabsTrigger>
                  <TabsTrigger value="domains">域名审批</TabsTrigger>
                  <TabsTrigger value="packages">套餐与价格</TabsTrigger>
                  {can('commission.read') && <TabsTrigger value="finance">销售与佣金</TabsTrigger>}
                  <TabsTrigger value="audit">变更记录</TabsTrigger>
                </TabsList>

                <TabsContent value="settings">
                  <AdminSiteEditor
                    site={detail}
                    canManage={can('site.manage')}
                    canFinancial={can('site.financial.manage')}
                    busy={busy}
                    onSave={save}
                  />
                </TabsContent>

                <TabsContent value="domains">
                  <AdminDomainReview
                    siteId={detail.id}
                    canManage={can('site.manage')}
                    onChanged={() => void openDetail(detail.id)}
                  />
                </TabsContent>

                <TabsContent value="packages">
                  {catalogRevision !== detail.revision ? (
                    !error && <LoadingState label="正在加载套餐…" />
                  ) : (
                    <AdminPricingTable
                      site={detail}
                      items={packages}
                      canManage={can('site.manage')}
                      canFinancial={can('site.financial.manage')}
                      busy={busy}
                      onSave={savePackages}
                    />
                  )}
                </TabsContent>

                {can('commission.read') && (
                  <TabsContent value="finance">
                    <AdminCommissionWorkspace fixedSiteId={detail.id} embedded />
                  </TabsContent>
                )}

                <TabsContent value="audit">
                  <div className="overflow-hidden rounded-xl border border-[var(--a-border)]">
                    <DataTable
                      columns={auditColumns}
                      data={audit}
                      loading={auditLoading}
                      emptyTitle="暂无变更记录"
                      heightMode="auto"
                      getRowId={(row) => String(row.id)}
                      page={auditPage}
                      pageSize={20}
                      total={auditTotal}
                      onPageChange={(value) => {
                        setAuditPage(value);
                        setError('');
                      }}
                    />
                  </div>
                </TabsContent>
              </Tabs>
            </CardContent>
          </Card>
        </div>
      ) : (
        <>
          <FilterBar>
            <div className="w-full max-w-sm">
              <Input
                aria-label="搜索站点、域名或代理"
                placeholder="搜索站点、域名或代理"
                startIcon={<Search className="h-3.5 w-3.5" />}
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                    setSearch(searchText.trim());
                    setPage(1);
                  }
                }}
              />
            </div>

            <div className="w-40">
              <Select
                value={status || 'all'}
                onValueChange={(value) => {
                  setStatus(value === 'all' ? '' : value);
                  setPage(1);
                }}
              >
                <SelectTrigger aria-label="站点状态筛选">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">全部状态</SelectItem>
                  <SelectItem value="active">正常经营</SelectItem>
                  <SelectItem value="paused">暂停新销售</SelectItem>
                  <SelectItem value="pending_approval">待开通</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </FilterBar>

          <DataTable
            columns={listColumns}
            data={rows}
            highlightQuery={search}
            loading={loading}
            error={listError}
            onRetry={() => void load()}
            emptyTitle="暂无符合条件的站点"
            emptyDescription="请创建站点或调整筛选。"
            heightMode="viewport"
            enableColumnVisibility
            columnVisibilityStorageKey="star_admin_sites_columns_v1"
            getRowId={(row) => String(row.id)}
            page={page}
            pageSize={pageSize}
            total={total}
            onPageChange={setPage}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setPage(1);
            }}
          />
        </>
      )}

      <Dialog open={createOpen} onOpenChange={(open) => !busy && setCreateOpen(open)}>
        <DialogContent size="md">
          <DialogHeader>
            <DialogTitle>创建站点</DialogTitle>
          </DialogHeader>
          <DialogBody className="space-y-4">
            <FormField label="站点名称" required>
              <Input value={name} onChange={(e) => setName(e.target.value)} />
            </FormField>

            <FormField label="站点类型">
              <Select
                value={kind}
                disabled={!can('site.manage')}
                onValueChange={(value) => {
                  const nextKind = value as typeof kind;
                  setKind(nextKind);
                  if (nextKind !== 'agent') setOwner(null);
                }}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="self">自营站点</SelectItem>
                  <SelectItem value="generic_white">通用白牌（公开白牌卡密）</SelectItem>
                  <SelectItem value="agent">正式代理站点</SelectItem>
                </SelectContent>
              </Select>
            </FormField>

            {kind === 'agent' && (
              <AdminDistributorSelect
                value={owner}
                disabled={!can('site.financial.manage')}
                onChange={setOwner}
                description="正式代理站点必须指定所属代理。"
              />
            )}

            <FormField label="内部备注" hint="仅管理员可见，不会展示给代理或客户。">
              <Textarea
                value={remarks}
                maxLength={2000}
                rows={3}
                onChange={(e) => setRemarks(e.target.value)}
              />
            </FormField>

            <FormField
              label="访问域名"
              required
              hint="每行一个已配置好的域名。新域名精确匹配，不修改网关。"
            >
              <Textarea value={domains} rows={3} onChange={(e) => setDomains(e.target.value)} />
            </FormField>

            <FormField label="初始预设">
              <Select value={preset} onValueChange={setPreset}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="white_cdk">白牌 · 纯CDK</SelectItem>
                  <SelectItem value="white_online">白牌 · 在线购买</SelectItem>
                  <SelectItem value="white_hybrid">白牌 · 在线＋CDK</SelectItem>
                  <SelectItem value="branded_online">联营 · 在线购买</SelectItem>
                </SelectContent>
              </Select>
            </FormField>

            <Alert tone="info" title="新站点默认不授权套餐、不计佣">
              创建后进入详情设置套餐、价格边界、代理权限和佣金比例。站点类型创建后不可变更；白牌展示不等于通用白牌类型。
            </Alert>
          </DialogBody>
          <DialogFooter>
            <Button variant="ghost" disabled={busy} onClick={() => setCreateOpen(false)}>
              取消
            </Button>
            <Button
              variant="primary"
              loading={busy}
              disabled={!name.trim() || !domains.trim() || (kind === 'agent' && !owner)}
              onClick={() => void create()}
            >
              创建并配置
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
