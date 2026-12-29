import React, { useMemo } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import dayjs from 'dayjs';
import { Copy, Plus, RefreshCw, Trash2 } from 'lucide-react';
import type {
  CommissionTransferAvailability,
  DistributorSite,
  SitePackage,
  SitePackagePatch,
} from '../../../types/site';
import {
  DataTable,
  EmptyState,
  FormField,
  LoadingState,
  MetricStrip,
  type AdminColumnMeta,
} from '../../components';
import {
  adminToast,
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Separator,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '../../ui';
import { AdminPricingTable } from '../sites/AdminPricingTable';
import { AdminSiteEditor } from '../sites/AdminSiteEditor';
import { AccountFormFields } from './DistributorDialogs';
import {
  discountText,
  formatDate,
  formatDateTime,
  formatMoney,
  SITE_STATUS_LABEL,
  toOptionalNumber,
  type BalanceLog,
  type DetailTabKey,
  type DiscountConfig,
  type Distributor,
  type DistributorFormState,
  type PackageOption,
} from './types';

export interface DistributorDetailViewProps {
  detail: Distributor;
  detailTab: DetailTabKey;
  onDetailTabChange: (tab: DetailTabKey) => void;
  loginUrl: string;

  // permissions
  canUpdate: boolean;
  canAdjustBalance: boolean;
  canTransfer: boolean;
  canUpdateDiscount: boolean;
  canReadSite: boolean;
  canManageSite: boolean;
  canManageSiteFinance: boolean;

  // account
  formData: DistributorFormState;
  setFormData: React.Dispatch<React.SetStateAction<DistributorFormState>>;
  formSubmitting: boolean;
  onSaveAccount: () => void;

  // discount
  packageOptions: PackageOption[];
  discountLoading: boolean;
  discountSaving: boolean;
  currentLevel: number;
  levelRule: DiscountConfig;
  distOverall: number | undefined;
  setDistOverall: (value: number | undefined) => void;
  distPackageRates: Record<string, number | undefined>;
  setDistPackageRates: React.Dispatch<React.SetStateAction<Record<string, number | undefined>>>;
  onSaveDiscount: () => void;

  // wallet
  balanceAction: 'recharge' | 'deduct';
  setBalanceAction: (value: 'recharge' | 'deduct') => void;
  balanceAmount: number | undefined;
  setBalanceAmount: (value: number | undefined) => void;
  balanceRemarks: string;
  setBalanceRemarks: (value: string) => void;
  balanceSubmitting: boolean;
  projectedBalance: number;
  onBalanceSubmit: () => void;
  balanceLogs: BalanceLog[];
  balanceLoading: boolean;
  onRefreshBalanceLogs: () => void;
  transferInfo: CommissionTransferAvailability | null;
  transferLoading: boolean;
  transferAmount: number | undefined;
  setTransferAmount: (value: number | undefined) => void;
  transferRemarks: string;
  setTransferRemarks: (value: string) => void;
  transferSubmitting: boolean;
  onRefreshTransfer: () => void;
  onTransferSubmit: () => void;

  // sites / business
  businessSite: DistributorSite | null;
  detailSites: DistributorSite[];
  sitesTotal: number;
  businessLoading: boolean;
  businessBusy: boolean;
  businessPackages: SitePackage[];
  catalogReady: boolean;
  pricingTab: boolean;
  onSelectSite: (siteId: number) => void;
  onChangeBusinessSubTab: (isPricing: boolean) => void;
  onSaveBusinessSite: (changes: Partial<DistributorSite>, impactToken?: string) => Promise<boolean>;
  onSaveBusinessPackages: (items: SitePackagePatch[], impactToken?: string) => Promise<boolean>;
  onOpenSiteCreate: () => void;
  onOpenSiteDelete: () => void;

  // subs
  subAccounts: Distributor[] | null;
  subsLoading: boolean;
  subsTruncated: boolean;
}

export const DistributorDetailView: React.FC<DistributorDetailViewProps> = ({
  detail,
  detailTab,
  onDetailTabChange,
  loginUrl,
  canUpdate,
  canAdjustBalance,
  canTransfer,
  canUpdateDiscount,
  canReadSite,
  canManageSite,
  canManageSiteFinance,
  formData,
  setFormData,
  formSubmitting,
  onSaveAccount,
  packageOptions,
  discountLoading,
  discountSaving,
  currentLevel,
  levelRule,
  distOverall,
  setDistOverall,
  distPackageRates,
  setDistPackageRates,
  onSaveDiscount,
  balanceAction,
  setBalanceAction,
  balanceAmount,
  setBalanceAmount,
  balanceRemarks,
  setBalanceRemarks,
  balanceSubmitting,
  projectedBalance,
  onBalanceSubmit,
  balanceLogs,
  balanceLoading,
  onRefreshBalanceLogs,
  transferInfo,
  transferLoading,
  transferAmount,
  setTransferAmount,
  transferRemarks,
  setTransferRemarks,
  transferSubmitting,
  onRefreshTransfer,
  onTransferSubmit,
  businessSite,
  detailSites,
  sitesTotal,
  businessLoading,
  businessBusy,
  businessPackages,
  catalogReady,
  pricingTab,
  onSelectSite,
  onChangeBusinessSubTab,
  onSaveBusinessSite,
  onSaveBusinessPackages,
  onOpenSiteCreate,
  onOpenSiteDelete,
  subAccounts,
  subsLoading,
  subsTruncated,
}) => {
  const levelPackageRates = useMemo(() => levelRule.packages || {}, [levelRule.packages]);

  const effectiveDiscountOf = (packageId: number) => {
    const distRate = distPackageRates[String(packageId)];
    if (distRate != null) return { rate: Number(distRate), source: '该代理专属' };
    if (distOverall != null) return { rate: distOverall, source: '该代理专属·整体' };
    const levelPackageRate = levelPackageRates[String(packageId)];
    if (levelPackageRate != null) return { rate: Number(levelPackageRate), source: '等级默认' };
    if (levelRule.overall != null) {
      return { rate: Number(levelRule.overall), source: '等级默认·整体' };
    }
    return { rate: undefined, source: '' };
  };

  const discountColumns = useMemo<ColumnDef<PackageOption, unknown>[]>(
    () => [
      {
        id: 'package',
        header: '套餐 · 主站价',
        size: 230,
        enableHiding: false,
        cell: ({ row }) => (
          <div>
            <p className="font-medium text-[var(--a-fg)]">{row.original.package_name}</p>
            <p className="mt-0.5 text-xs text-[var(--a-fg-muted)]">
              ID {row.original.id} · 主站价{' '}
              <span className="font-medium tabular-nums text-[var(--a-fg)]">
                {row.original.price != null ? formatMoney(row.original.price) : '—'}
              </span>
            </p>
          </div>
        ),
      },
      {
        id: 'exclusiveRate',
        header: '该代理专属折扣',
        size: 220,
        cell: ({ row }) => {
          const item = row.original;
          const val = distPackageRates[String(item.id)];
          return (
            <div className="w-48">
              <Input
                aria-label={`${item.package_name}专属折扣`}
                type="number"
                min={0.0001}
                max={1}
                step={0.01}
                placeholder="留空继承等级默认"
                disabled={!canUpdateDiscount}
                value={val ?? ''}
                onChange={(e) =>
                  setDistPackageRates((current) => ({
                    ...current,
                    [String(item.id)]: toOptionalNumber(e.target.value),
                  }))
                }
              />
            </div>
          );
        },
      },
      {
        id: 'effective',
        header: '生效折扣',
        size: 180,
        cell: ({ row }) => {
          const { rate, source } = effectiveDiscountOf(row.original.id);
          return rate != null ? (
            <div>
              <p className="font-medium text-[var(--a-fg)]">{discountText(rate)}</p>
              <p className="mt-0.5 text-xs text-[var(--a-fg-muted)]">来自{source}</p>
            </div>
          ) : (
            <Badge tone="neutral">原价</Badge>
          );
        },
      },
      {
        id: 'arrival',
        header: '到手进货价',
        size: 160,
        meta: { align: 'right' } as AdminColumnMeta,
        cell: ({ row }) => {
          const item = row.original;
          const { rate } = effectiveDiscountOf(item.id);
          const arrival = item.price != null && rate != null ? Number(item.price) * rate : undefined;
          return (
            <div>
              <p className="font-semibold tabular-nums text-[var(--a-fg)]">
                {item.price != null ? formatMoney(arrival ?? item.price) : '—'}
              </p>
              <p className="mt-0.5 text-xs text-[var(--a-fg-muted)]">= 主站价 × 生效折扣</p>
            </div>
          );
        },
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [canUpdateDiscount, distOverall, distPackageRates, levelPackageRates, levelRule.overall],
  );

  const balanceLogColumns = useMemo<ColumnDef<BalanceLog, unknown>[]>(
    () => [
      {
        id: 'change',
        header: '变动',
        size: 120,
        meta: { align: 'right' } as AdminColumnMeta,
        cell: ({ row }) => (
          <strong
            className={`tabular-nums ${
              row.original.change_amount >= 0
                ? 'text-[var(--a-success)]'
                : 'text-[var(--a-danger)]'
            }`}
          >
            {row.original.change_amount >= 0 ? '+' : ''}
            {Number(row.original.change_amount).toFixed(2)}
          </strong>
        ),
      },
      {
        id: 'balance_after',
        header: '操作后余额',
        size: 130,
        meta: { align: 'right' } as AdminColumnMeta,
        cell: ({ row }) => (
          <span className="tabular-nums text-[var(--a-fg)]">
            {formatMoney(row.original.balance_after)}
          </span>
        ),
      },
      {
        id: 'remarks',
        header: '说明',
        size: 280,
        cell: ({ row }) => (
          <span
            className="block max-w-72 truncate text-xs text-[var(--a-fg)]"
            title={row.original.remarks || row.original.type}
          >
            {row.original.remarks || row.original.type}
          </span>
        ),
      },
      {
        id: 'created_at',
        header: '时间',
        size: 170,
        meta: { align: 'right' } as AdminColumnMeta,
        cell: ({ row }) => (
          <span className="whitespace-nowrap text-xs tabular-nums text-[var(--a-fg-muted)]">
            {dayjs(row.original.created_at).format('YYYY-MM-DD HH:mm:ss')}
          </span>
        ),
      },
    ],
    [],
  );

  const subAccountColumns = useMemo<ColumnDef<Distributor, unknown>[]>(
    () => [
      {
        id: 'username',
        header: '账号',
        size: 200,
        cell: ({ row }) => (
          <div>
            <p className="font-medium text-[var(--a-fg)]">{row.original.username}</p>
            <p className="mt-0.5 text-xs text-[var(--a-fg-muted)]">ID {row.original.id}</p>
          </div>
        ),
      },
      {
        id: 'status',
        header: '状态',
        size: 100,
        cell: ({ row }) => (
          <Badge tone={row.original.status === 1 ? 'success' : 'danger'}>
            {row.original.status === 1 ? '启用' : '停用'}
          </Badge>
        ),
      },
      {
        id: 'level',
        header: '等级',
        size: 90,
        cell: ({ row }) => <Badge tone="primary">L{row.original.level || 1}</Badge>,
      },
      {
        id: 'balance',
        header: '余额',
        size: 130,
        meta: { align: 'right' } as AdminColumnMeta,
        cell: ({ row }) => (
          <span className="font-medium tabular-nums text-[var(--a-fg)]">
            {formatMoney(row.original.balance)}
          </span>
        ),
      },
      {
        id: 'created_at',
        header: '创建时间',
        size: 160,
        meta: { align: 'right' } as AdminColumnMeta,
        cell: ({ row }) => (
          <span className="whitespace-nowrap text-xs tabular-nums text-[var(--a-fg-muted)]">
            {formatDateTime(row.original.created_at)}
          </span>
        ),
      },
    ],
    [],
  );

  const copyLoginUrl = async () => {
    try {
      await navigator.clipboard.writeText(loginUrl);
      adminToast.success('登录地址已复制');
    } catch {
      adminToast.error('复制失败，请手动复制');
    }
  };

  return (
    <div className="flex-1 overflow-y-auto px-4 pb-6 md:px-6 space-y-5">
      {/* Overview Summary Card */}
      <Card>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-xl font-semibold text-[var(--a-fg)]">{detail.username}</h2>
            <Badge tone={detail.status === 1 ? 'success' : 'danger'}>
              {detail.status === 1 ? '启用' : '停用'}
            </Badge>
            <Badge tone="primary">等级 L{detail.level || 1}</Badge>
            <span className="font-mono text-xs text-[var(--a-fg-muted)]">ID {detail.id}</span>
          </div>

          <MetricStrip
            columns={4}
            items={[
              { label: '余额', value: formatMoney(detail.balance) },
              {
                label: '账号状态',
                value: detail.status === 1 ? '启用' : '停用',
                tone: detail.status === 1 ? 'success' : 'danger',
              },
              { label: '等级', value: `L${detail.level || 1}`, tone: 'primary' },
              {
                label: '折扣有效期',
                value: formatDate(detail.expires_at),
                hint: detail.discount_active === false ? '已到期，按原价结算' : '折扣有效',
                tone: detail.discount_active === false ? 'danger' : 'success',
              },
            ]}
          />
        </CardContent>
      </Card>

      {/* Detail Tabs */}
      <Tabs value={detailTab} onValueChange={(value) => onDetailTabChange(value as DetailTabKey)}>
        <TabsList aria-label="分销商详情分类">
          <TabsTrigger value="account">账号与权限</TabsTrigger>
          {canReadSite && <TabsTrigger value="sites">站点与经营配置</TabsTrigger>}
          <TabsTrigger value="discount">进货价</TabsTrigger>
          <TabsTrigger value="wallet">钱包流水</TabsTrigger>
          <TabsTrigger value="subs">下级代理</TabsTrigger>
        </TabsList>

        {/* Tab 1: Account */}
        <TabsContent value="account">
          <Card>
            <CardContent className="space-y-5">
              <AccountFormFields
                mode="edit"
                formData={formData}
                setFormData={setFormData}
                canUpdate={canUpdate}
              />

              <div className="space-y-1.5">
                <p className="text-xs font-medium text-[var(--a-fg-muted)]">分销商后台地址</p>
                <div className="flex items-center justify-between gap-2 rounded-lg border border-[var(--a-border)] bg-[var(--a-surface-subtle)] px-3 py-2">
                  <code className="truncate font-mono text-xs text-[var(--a-fg)]">{loginUrl}</code>
                  <Button size="xs" variant="ghost" onClick={() => void copyLoginUrl()}>
                    <Copy className="h-3.5 w-3.5" />
                    复制
                  </Button>
                </div>
              </div>

              {canUpdate && (
                <div className="flex justify-end">
                  <Button variant="primary" loading={formSubmitting} onClick={onSaveAccount}>
                    保存账号与权限
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Tab 2: Sites / Business */}
        {canReadSite && (
          <TabsContent value="sites">
            {businessLoading ? (
              <Card>
                <CardContent>
                  <LoadingState label="加载经营配置中..." />
                </CardContent>
              </Card>
            ) : detailSites.length > 1 && !businessSite ? (
              <Card>
                <CardContent className="space-y-3">
                  <p className="text-sm font-medium text-[var(--a-fg)]">
                    该代理有 {sitesTotal} 个站点，请选择要查看或修改的站点。
                  </p>
                  <div className="max-w-md">
                    <Select onValueChange={(val) => onSelectSite(Number(val))}>
                      <SelectTrigger>
                        <SelectValue placeholder="选择站点" />
                      </SelectTrigger>
                      <SelectContent>
                        {detailSites.map((site) => (
                          <SelectItem key={site.id} value={String(site.id)}>
                            {site.name} · #{site.id} · {site.domains.join(', ') || '无域名'}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </CardContent>
              </Card>
            ) : !businessSite ? (
              <Card>
                <CardContent className="space-y-4">
                  <Alert tone="info" title="该代理还没有站点">
                    域名、公告、品牌、客服、功能开关、套餐售价与分账规则都挂在站点上；创建站点后即可在这里统一配置。
                  </Alert>
                  <EmptyState
                    title="暂未配置站点"
                    description="创建后默认白牌、纯 CDK 兑换、不计佣，可再逐项调整。"
                  />
                  <div className="flex justify-center">
                    <Button
                      variant="primary"
                      disabled={!canManageSite}
                      onClick={onOpenSiteCreate}
                    >
                      <Plus className="h-3.5 w-3.5" />
                      为该代理创建站点
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ) : (
              <div className="space-y-4">
                {sitesTotal > 1 && (
                  <FormField label="当前站点" className="max-w-sm">
                    <Select
                      disabled={businessBusy}
                      value={String(businessSite.id)}
                      onValueChange={(val) => onSelectSite(Number(val))}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {detailSites.map((site) => (
                          <SelectItem key={site.id} value={String(site.id)}>
                            {site.name} · #{site.id}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </FormField>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-[var(--a-fg)]">
                      {businessSite.name}
                    </span>
                    <Badge tone={businessSite.status === 'active' ? 'success' : 'warning'}>
                      {SITE_STATUS_LABEL[businessSite.status] || businessSite.status}
                    </Badge>
                    {businessSite.domains.length > 0 ? (
                      businessSite.domains.map((domain) => (
                        <Badge key={domain} tone="neutral">
                          {domain}
                        </Badge>
                      ))
                    ) : (
                      <span className="text-xs text-[var(--a-fg-muted)]">未配置域名</span>
                    )}
                  </div>
                  <Button
                    size="sm"
                    variant="dangerSoft"
                    disabled={!canManageSite}
                    onClick={onOpenSiteDelete}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    删除站点配置
                  </Button>
                </div>

                <Tabs
                  value={pricingTab ? 'pricing' : 'site'}
                  onValueChange={(val) => onChangeBusinessSubTab(val === 'pricing')}
                >
                  <TabsList aria-label="经营配置分类">
                    <TabsTrigger value="site">域名·品牌·功能·分账</TabsTrigger>
                    <TabsTrigger value="pricing">套餐与售价</TabsTrigger>
                  </TabsList>

                  <TabsContent value="site">
                    <AdminSiteEditor
                      site={businessSite}
                      canManage={canManageSite}
                      canFinancial={canManageSiteFinance}
                      busy={businessBusy}
                      onSave={onSaveBusinessSite}
                    />
                  </TabsContent>

                  <TabsContent value="pricing">
                    <Card>
                      <CardContent>
                        {!catalogReady ? (
                          <LoadingState label="正在加载套餐…" />
                        ) : (
                          <AdminPricingTable
                            site={businessSite}
                            items={businessPackages}
                            canManage={canManageSite}
                            canFinancial={canManageSiteFinance}
                            busy={businessBusy}
                            onSave={onSaveBusinessPackages}
                          />
                        )}
                      </CardContent>
                    </Card>
                  </TabsContent>
                </Tabs>
              </div>
            )}
          </TabsContent>
        )}

        {/* Tab 3: Purchase Price Discounts */}
        <TabsContent value="discount">
          <Card>
            <CardContent className="space-y-4">
              <Alert
                tone="info"
                title="这里是卡密进货价（代理向你买入卡密的折扣），与站点分账比例无关"
              >
                结算顺序：该代理专属·指定套餐 → 该代理专属·整体 → 等级默认·指定套餐 → 等级默认·整体 → 原价。这里的数字是进货价折扣（0.8 = 8 折，即按主站价 80% 进货），不是分成比例。
              </Alert>

              <div className="space-y-2 rounded-xl border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-3.5">
                <p className="text-xs font-semibold text-[var(--a-fg)]">
                  等级默认折扣（只读参考，仅在该代理专属留空时生效）
                </p>
                <div className="flex flex-wrap gap-2">
                  <Badge tone="neutral">当前等级 L{currentLevel}</Badge>
                  <Badge tone={levelRule.overall != null ? 'primary' : 'neutral'}>
                    整体：{levelRule.overall != null ? discountText(Number(levelRule.overall)) : '未设置'}
                  </Badge>
                  {Object.entries(levelPackageRates).map(([packageId, rate]) => (
                    <Badge key={packageId} tone="neutral">
                      {packageOptions.find((item) => String(item.id) === packageId)?.package_name ||
                        `套餐 ${packageId}`}
                      ：{discountText(Number(rate))}
                    </Badge>
                  ))}
                </div>
                <p className="text-xs text-[var(--a-fg-muted)]">
                  等级默认折扣由管理员在「系统设置 · 等级折扣」统一维护，此处只读；代理专属留空时才会用它结算。
                </p>
              </div>

              {discountLoading ? (
                <LoadingState label="加载进货价配置中..." />
              ) : (
                <>
                  <FormField
                    label="该代理专属整体折扣（留空继承等级默认）"
                    hint="0.8 = 8 折，即按主站价 80% 进货；对所有未单独设置的套餐生效。"
                    className="max-w-md"
                  >
                    <Input
                      type="number"
                      min={0.0001}
                      max={1}
                      step={0.01}
                      placeholder="留空表示继承等级默认"
                      disabled={!canUpdateDiscount}
                      value={distOverall ?? ''}
                      onChange={(e) => setDistOverall(toOptionalNumber(e.target.value))}
                    />
                  </FormField>

                  <div className="overflow-hidden rounded-xl border border-[var(--a-border)]">
                    <DataTable
                      columns={discountColumns}
                      data={packageOptions}
                      heightMode="auto"
                      maxHeight="512px"
                      emptyTitle="暂无在售套餐，请先在套餐管理中上架套餐"
                      getRowId={(row) => String(row.id)}
                    />
                  </div>

                  {canUpdateDiscount && (
                    <div className="flex justify-end">
                      <Button variant="primary" loading={discountSaving} onClick={onSaveDiscount}>
                        保存该代理进货价
                      </Button>
                    </div>
                  )}
                </>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Tab 4: Wallet & Ledger */}
        <TabsContent value="wallet">
          <Card>
            <CardContent className="space-y-5">
              <MetricStrip
                columns={2}
                items={[
                  { label: '当前余额', value: formatMoney(detail.balance) },
                  {
                    label: '操作后余额',
                    value: formatMoney(projectedBalance),
                    tone: projectedBalance < 0 ? 'danger' : 'default',
                  },
                ]}
              />

              <form
                className="grid gap-4 sm:grid-cols-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  onBalanceSubmit();
                }}
              >
                <FormField label="余额操作">
                  <Select
                    value={balanceAction}
                    disabled={!canAdjustBalance}
                    onValueChange={(value) => setBalanceAction(value as 'recharge' | 'deduct')}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="recharge">充值（增加余额）</SelectItem>
                      <SelectItem value="deduct">扣减（减少余额）</SelectItem>
                    </SelectContent>
                  </Select>
                </FormField>

                <FormField label="金额（元）" required>
                  <Input
                    type="number"
                    min={0.01}
                    step={0.01}
                    disabled={!canAdjustBalance}
                    value={balanceAmount ?? ''}
                    onChange={(e) => setBalanceAmount(toOptionalNumber(e.target.value))}
                  />
                </FormField>

                <FormField label="操作备注" className="sm:col-span-2">
                  <Input
                    placeholder="例如：首次充值、季度返点"
                    disabled={!canAdjustBalance}
                    value={balanceRemarks}
                    onChange={(e) => setBalanceRemarks(e.target.value)}
                  />
                </FormField>

                {canAdjustBalance && (
                  <div className="sm:col-span-2">
                    <Button
                      type="submit"
                      variant={balanceAction === 'recharge' ? 'primary' : 'danger'}
                      loading={balanceSubmitting}
                      className="w-full"
                    >
                      {balanceAction === 'recharge' ? '确认充值' : '确认扣减'}
                    </Button>
                  </div>
                )}
              </form>

              <Separator />

              {/* Commission Transfer */}
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-[var(--a-fg)]">收益划转</p>
                    <p className="mt-0.5 text-xs text-[var(--a-fg-muted)]">
                      仅一级代理本人的可用收益可以转为进货余额，不含下级份额。
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    loading={transferLoading}
                    onClick={onRefreshTransfer}
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    刷新可划转
                  </Button>
                </div>

                <MetricStrip
                  columns={3}
                  items={[
                    { label: '累计净佣金', value: formatMoney(transferInfo?.earned_net) },
                    { label: '累计已划转', value: formatMoney(transferInfo?.transferred) },
                    {
                      label: '可划转净佣金',
                      value: formatMoney(transferInfo?.available),
                      tone: Number(transferInfo?.available || 0) > 0 ? 'primary' : 'default',
                    },
                  ]}
                />

                {transferInfo && !transferInfo.is_first_level && (
                  <Alert tone="warning" title="二级代理不可划转">
                    二级代理的收益由一级代理线下结算；平台只对一级代理划转。可在「收益与对账」查看其流水。
                  </Alert>
                )}

                <form
                  className="grid gap-4 sm:grid-cols-2"
                  onSubmit={(event) => {
                    event.preventDefault();
                    onTransferSubmit();
                  }}
                >
                  <FormField label="划转金额（元）">
                    <Input
                      type="number"
                      min={0.01}
                      step={0.01}
                      disabled={!canTransfer}
                      value={transferAmount ?? ''}
                      onChange={(e) => setTransferAmount(toOptionalNumber(e.target.value))}
                    />
                  </FormField>
                  <FormField label="备注（可选）">
                    <Input
                      placeholder="例如：2026-12 收益结算"
                      disabled={!canTransfer}
                      value={transferRemarks}
                      onChange={(e) => setTransferRemarks(e.target.value)}
                    />
                  </FormField>
                  {canTransfer && (
                    <div className="sm:col-span-2">
                      <Button
                        type="submit"
                        variant="primary"
                        loading={transferSubmitting}
                        disabled={
                          !transferInfo?.is_first_level ||
                          Number(transferInfo?.available || 0) <= 0
                        }
                        className="w-full"
                      >
                        划转至进货余额
                      </Button>
                    </div>
                  )}
                </form>
              </div>

              <Separator />

              {/* Balance Logs Table */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-semibold text-[var(--a-fg)]">最近余额流水</p>
                  <Button
                    size="sm"
                    variant="outline"
                    loading={balanceLoading}
                    onClick={onRefreshBalanceLogs}
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    刷新
                  </Button>
                </div>
                <div className="overflow-hidden rounded-xl border border-[var(--a-border)]">
                  <DataTable
                    columns={balanceLogColumns}
                    data={balanceLogs}
                    loading={balanceLoading}
                    emptyTitle="暂无余额流水"
                    heightMode="auto"
                    getRowId={(row) => String(row.id)}
                  />
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Tab 5: Sub-distributors */}
        <TabsContent value="subs">
          <Card>
            <CardContent className="space-y-4">
              {detail.parent_distributor_id ? (
                <Alert tone="info" title="该账号为二级代理">
                  系统仅支持两级分销，二级代理不再拥有下级代理。
                </Alert>
              ) : (
                <>
                  <Alert tone="info" title="直属二级账号">
                    以下账号来自分销商列表并按上级代理筛选；管理端暂未提供独立的下级代理查询接口，数据最多展示 1000 条。
                  </Alert>

                  <div className="overflow-hidden rounded-xl border border-[var(--a-border)]">
                    <DataTable
                      columns={subAccountColumns}
                      data={subAccounts || []}
                      loading={subsLoading}
                      emptyTitle="该代理暂无直属二级账号"
                      heightMode="auto"
                      getRowId={(row) => String(row.id)}
                    />
                  </div>

                  {subsTruncated && (
                    <p className="text-xs text-[var(--a-warning)]">
                      分销商总数超过 1000 条，列表可能不完整。
                    </p>
                  )}
                </>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
};
