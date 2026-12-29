import React, { useEffect, useMemo, useState } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import siteApi from '../../../services/siteApi';
import type { DistributorSite, SiteEditPermission } from '../../../types/site';
import { siteFeatureLabels, sitePermissionLabels } from '../../../types/site';
import { DataTable, FormField, type AdminColumnMeta } from '../../components';
import {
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
  Switch,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea,
} from '../../ui';
import {
  AdminDistributorSelect,
  AdminMarkdownPreview,
  AdminSpreadFields,
  AdminTrialPrice,
  useAdminPriceReview,
  useUnsavedGuard,
  validRule,
} from './adminSiteHelpers';

interface Props {
  site: DistributorSite;
  canManage?: boolean;
  canFinancial?: boolean;
  busy: boolean;
  onSave: (changes: Partial<DistributorSite>, impactToken?: string) => Promise<boolean>;
}

const fieldLabels: Record<string, string> = {
  name: '站点名称',
  distributor_id: '所属代理',
  remarks: '内部备注',
  status: '经营状态',
  branding: '品牌展示',
  sales_mode: '销售方式',
  domains: '域名',
  logo_url: 'Logo',
  customer_service_url: '客服链接',
  notice_mode: '公告来源',
  notice: '公告内容',
  features: '站点功能',
  feature_limits: '功能许可',
  permissions: '编辑权限',
  commission_enabled: '计佣开关',
  commission_rate: '基础分成比例',
  min_profit_amount: '分销商最低收益',
  premium_fee_rate: '超额服务费率',
  allow_reward_stacking: '邀请奖励叠加',
};

interface FeatureRow {
  key: string;
  label: string;
}

const FEATURE_ROWS: FeatureRow[] = Object.entries(siteFeatureLabels).map(([key, label]) => ({
  key,
  label,
}));

export const AdminSiteEditor: React.FC<Props> = ({
  site,
  canManage = true,
  canFinancial = false,
  busy,
  onSave,
}) => {
  const [draft, setDraft] = useState<DistributorSite>(site);
  const [domainText, setDomainText] = useState(site.domains.join('\n'));
  const [confirm, setConfirm] = useState(false);
  const [activeTab, setActiveTab] = useState('base');
  const review = useAdminPriceReview();

  useEffect(() => {
    setDraft(site);
    setDomainText(site.domains.join('\n'));
    setConfirm(false);
  }, [site]);

  const patch = (change: Partial<DistributorSite>) =>
    setDraft((current) => ({ ...current, ...change }));

  const legacy =
    site.commission_enabled && site.sales_mode !== 'cdk' && site.commission_mode !== 'spread';

  const rule = {
    commission_rate: draft.commission_rate,
    min_profit_amount: draft.min_profit_amount ?? '1.00',
    premium_fee_rate: draft.premium_fee_rate ?? '0.15',
  };

  const changed: Partial<DistributorSite> = {};
  const keys: Array<keyof DistributorSite> = [
    'name',
    'status',
    'distributor_id',
    'remarks',
    'branding',
    'sales_mode',
    'logo_url',
    'customer_service_url',
    'notice_mode',
    'notice',
    'features',
    'feature_limits',
    'permissions',
    'commission_enabled',
    'commission_rate',
    'allow_reward_stacking',
    'min_profit_amount',
    'premium_fee_rate',
  ];
  for (const key of keys) {
    if (JSON.stringify(draft[key]) !== JSON.stringify(site[key])) {
      Object.assign(changed, { [key]: draft[key] });
    }
  }
  const domains = Array.from(
    new Set(
      domainText
        .split(/[\n,，]+/)
        .map((value) => value.trim().toLowerCase())
        .filter(Boolean),
    ),
  );
  if (JSON.stringify(domains) !== JSON.stringify(site.domains)) {
    changed.domains = domains;
  }

  const hasChanges = Object.keys(changed).length > 0;
  const { dirty } = useUnsavedGuard(JSON.stringify(changed), canManage);
  const financial = [
    'commission_enabled',
    'commission_rate',
    'premium_fee_rate',
    'min_profit_amount',
    'sales_mode',
    'allow_reward_stacking',
  ].some((key) => key in changed);

  const submit = () => {
    if (busy) return;
    if (!financial && !('status' in changed || 'permissions' in changed || 'domains' in changed)) {
      void onSave(changed);
      return;
    }
    review.start(
      financial
        ? () => siteApi.previewSite({ id: site.id, revision: site.revision, ...changed })
        : undefined,
    );
    setConfirm(true);
  };

  const featureColumns = useMemo<ColumnDef<FeatureRow, unknown>[]>(
    () => [
      {
        id: 'label',
        header: '功能',
        size: 180,
        cell: ({ row }) => (
          <span className="font-medium text-[var(--a-fg)]">{row.original.label}</span>
        ),
      },
      {
        id: 'limit',
        header: '管理员许可',
        size: 140,
        meta: { align: 'center' } as AdminColumnMeta,
        cell: ({ row }) => {
          const { key, label } = row.original;
          return (
            <div className="flex justify-center">
              <Switch
                aria-label={`${label}许可`}
                checked={draft.feature_limits?.[key] !== false}
                disabled={!canManage}
                onCheckedChange={(value) =>
                  patch({ feature_limits: { ...draft.feature_limits, [key]: value } })
                }
              />
            </div>
          );
        },
      },
      {
        id: 'feature',
        header: '本站选择',
        size: 140,
        meta: { align: 'center' } as AdminColumnMeta,
        cell: ({ row }) => {
          const { key, label } = row.original;
          const isAllowed = canManage && draft.feature_limits?.[key] !== false;
          return (
            <div className="flex justify-center">
              <Switch
                aria-label={`${label}开关`}
                checked={draft.features?.[key] ?? (key === 'register' || key === 'customer_service')}
                disabled={!isAllowed}
                onCheckedChange={(value) =>
                  patch({ features: { ...draft.features, [key]: value } })
                }
              />
            </div>
          );
        },
      },
      {
        id: 'effective',
        header: '已发布结果',
        size: 130,
        meta: { align: 'center' } as AdminColumnMeta,
        cell: ({ row }) => {
          const active = Boolean(site.effective_features?.[row.original.key]);
          return <Badge tone={active ? 'success' : 'neutral'}>{active ? '开启' : '关闭'}</Badge>;
        },
      },
    ],
    [canManage, draft.feature_limits, draft.features, site.effective_features],
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={site.status === 'active' ? 'success' : 'warning'}>
            {site.status === 'active'
              ? '正常经营'
              : site.status === 'pending_approval'
                ? '待开通'
                : '暂停新销售'}
          </Badge>
          {site.domains.map((domain) => (
            <Badge key={domain} tone="neutral">
              {domain}
            </Badge>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {dirty && (
            <span role="status" className="text-xs font-medium text-[var(--a-warning)]">
              有未保存的修改
            </span>
          )}
          <Button
            variant="primary"
            disabled={
              !hasChanges || !canManage || busy || (draft.commission_enabled && !validRule(rule))
            }
            loading={busy}
            onClick={submit}
          >
            {financial ? '预览并发布变更' : '保存修改'}
          </Button>
        </div>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList aria-label="站点配置分类">
          <TabsTrigger value="base">基础与品牌</TabsTrigger>
          <TabsTrigger value="notice">站点公告</TabsTrigger>
          <TabsTrigger value="features">功能与权限</TabsTrigger>
          {site.kind === 'agent' && <TabsTrigger value="commission">分账规则</TabsTrigger>}
        </TabsList>

        <TabsContent value="base">
          <Card>
            <CardContent className="grid gap-4 md:grid-cols-2">
              <h3 className="text-sm font-semibold text-[var(--a-fg)] md:col-span-2">
                站点基本信息与品牌
              </h3>
              <FormField label="站点名称">
                <Input
                  value={draft.name}
                  maxLength={120}
                  readOnly={!canManage}
                  onChange={(e) => patch({ name: e.target.value })}
                />
              </FormField>
              <FormField label="品牌展示">
                <Select
                  value={draft.branding}
                  disabled={!canManage}
                  onValueChange={(value) => patch({ branding: value as DistributorSite['branding'] })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="white_label">白牌 · 使用本站品牌</SelectItem>
                    <SelectItem value="branded">联营 · 保留主站品牌</SelectItem>
                  </SelectContent>
                </Select>
              </FormField>
              <FormField label="Logo 地址">
                <Input
                  placeholder="站内图片路径或 https://…"
                  value={draft.logo_url || ''}
                  readOnly={!canManage}
                  onChange={(e) => patch({ logo_url: e.target.value })}
                />
              </FormField>
              <FormField label="客服地址">
                <Input
                  placeholder="留空使用已启用的内置客服"
                  value={draft.customer_service_url || ''}
                  readOnly={!canManage}
                  onChange={(e) => patch({ customer_service_url: e.target.value })}
                />
              </FormField>

              <h3 className="mt-2 text-sm font-semibold text-[var(--a-fg)] md:col-span-2">
                经营与归属
              </h3>
              <FormField label="销售方式">
                <Select
                  value={draft.sales_mode}
                  disabled={!canManage}
                  onValueChange={(value) =>
                    patch({ sales_mode: value as DistributorSite['sales_mode'] })
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="cdk">纯 CDK 兑换</SelectItem>
                    <SelectItem value="online">在线购买与续费</SelectItem>
                    <SelectItem value="hybrid">在线购买＋CDK</SelectItem>
                  </SelectContent>
                </Select>
              </FormField>
              <FormField label="经营状态">
                <Select
                  value={draft.status}
                  disabled={!canManage}
                  onValueChange={(value) => patch({ status: value as DistributorSite['status'] })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="active">正常经营</SelectItem>
                    <SelectItem value="paused">暂停新销售</SelectItem>
                  </SelectContent>
                </Select>
              </FormField>

              <AdminDistributorSelect
                value={draft.distributor_id}
                disabled={!canFinancial}
                onChange={(distributor_id) => patch({ distributor_id })}
              />

              <FormField label="内部备注" hint="仅管理员可见，不会展示给代理或客户。">
                <Textarea
                  value={draft.remarks || ''}
                  maxLength={2000}
                  rows={3}
                  readOnly={!canManage}
                  onChange={(e) => patch({ remarks: e.target.value })}
                />
              </FormField>

              <FormField
                label="访问域名"
                hint="每行一个已配置好的域名；本功能不修改 DNS 或网关。"
                className="md:col-span-2"
              >
                <Textarea
                  value={domainText}
                  rows={3}
                  readOnly={!canManage}
                  onChange={(e) => setDomainText(e.target.value)}
                />
              </FormField>

              {site.kind === 'agent' && (
                <Alert tone="info" title="会员归属不变" className="md:col-span-2">
                  暂停新销售不会解除会员归属，也不会撤销已购权益。
                </Alert>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="notice">
          <Card>
            <CardContent className="space-y-4">
              <h3 className="text-sm font-semibold text-[var(--a-fg)]">公告来源与内容</h3>
              <FormField label="公告来源" className="max-w-sm">
                <Select
                  value={draft.notice_mode}
                  disabled={!canManage}
                  onValueChange={(value) =>
                    patch({ notice_mode: value as DistributorSite['notice_mode'] })
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="custom">自定义公告</SelectItem>
                    <SelectItem value="inherit">继承主站公告</SelectItem>
                    <SelectItem value="hidden">不显示公告</SelectItem>
                  </SelectContent>
                </Select>
              </FormField>

              {draft.notice_mode === 'inherit' && (
                <Alert tone="warning" title="继承的公告可能含主站链接">
                  白牌站建议自定义公告；此处不对管理员提供的内容做跨站隐藏。
                </Alert>
              )}

              {draft.notice_mode === 'custom' && (
                <div className="grid gap-4 lg:grid-cols-2">
                  <FormField label="公告内容" hint="支持 Markdown，不执行 HTML 或脚本。">
                    <Textarea
                      rows={10}
                      maxLength={20000}
                      value={draft.notice || ''}
                      readOnly={!canManage}
                      onChange={(e) => patch({ notice: e.target.value })}
                    />
                  </FormField>
                  <div className="rounded-xl border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-4">
                    <h4 className="mb-3 text-xs font-semibold text-[var(--a-fg-muted)]">
                      发布预览
                    </h4>
                    {draft.notice ? (
                      <AdminMarkdownPreview>{draft.notice}</AdminMarkdownPreview>
                    ) : (
                      <p className="text-xs text-[var(--a-fg-subtle)]">公告内容为空</p>
                    )}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="features">
          <Card>
            <CardContent className="space-y-5">
              <div>
                <h3 className="text-sm font-semibold text-[var(--a-fg)]">站点功能开关</h3>
                <p className="mt-1 text-xs text-[var(--a-fg-muted)]">
                  主站总开关、管理员许可和本站选择共同决定结果。邀请入口与实际发奖分别控制。
                </p>
              </div>

              <div className="overflow-hidden rounded-xl border border-[var(--a-border)]">
                <DataTable
                  columns={featureColumns}
                  data={FEATURE_ROWS}
                  heightMode="auto"
                  stickyHeader={false}
                  getRowId={(row) => row.key}
                />
              </div>

              <div className="space-y-3 pt-1">
                <h3 className="text-sm font-semibold text-[var(--a-fg)]">允许代理修改</h3>
                <div className="flex flex-wrap gap-x-6 gap-y-3">
                  {Object.entries(sitePermissionLabels).map(([key, label]) => (
                    <label
                      key={key}
                      className="inline-flex cursor-pointer items-center gap-2 text-[13px] text-[var(--a-fg)]"
                    >
                      <Switch
                        checked={draft.permissions?.[key as SiteEditPermission] === true}
                        disabled={!canManage || (key === 'edit_prices' && !canFinancial)}
                        onCheckedChange={(value) =>
                          patch({ permissions: { ...draft.permissions, [key]: value } })
                        }
                      />
                      <span>{label}</span>
                    </label>
                  ))}
                </div>
                <p className="text-xs leading-relaxed text-[var(--a-fg-muted)]">
                  撤销编辑权限只锁定编辑，不删除已发布内容。开启「自定义域名」后，代理可以提交域名变更，需管理员在站点详情审批后才生效；销售方式、归属与财务规则仍由管理员控制。
                </p>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {site.kind === 'agent' && (
          <TabsContent value="commission">
            <Card>
              <CardContent className="space-y-4">
                {draft.sales_mode === 'cdk' ? (
                  <Alert tone="info" title="纯 CDK 兑换不参与在线分账">
                    如需在线销售，请先在基础与品牌中调整销售方式。
                  </Alert>
                ) : legacy ? (
                  <Alert tone="warning" title="旧站点仍按原规则结算">
                    请先完成分账迁移，再调整财务规则。
                  </Alert>
                ) : (
                  <>
                    <label className="inline-flex cursor-pointer items-center gap-2.5 text-sm font-medium text-[var(--a-fg)]">
                      <Switch
                        checked={draft.commission_enabled}
                        disabled={!canFinancial}
                        onCheckedChange={(enabled) =>
                          patch({
                            commission_enabled: enabled,
                            ...(enabled &&
                            site.rule_version !== 2 &&
                            !Number(draft.commission_rate)
                              ? { commission_rate: '0.35' }
                              : {}),
                          })
                        }
                      />
                      <span>在线销售分账</span>
                    </label>

                    {draft.commission_enabled && (
                      <>
                        <AdminSpreadFields rule={rule} onChange={patch} readOnly={!canFinancial} />
                        <AdminTrialPrice rule={rule} />
                        <p className="text-xs text-[var(--a-fg-muted)]">
                          仅影响新订单。低于新下限的售价会自动上调；价格限制冲突时暂停新售。发布前可核对受影响的套餐。
                        </p>
                      </>
                    )}
                  </>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        )}
      </Tabs>

      <Dialog open={confirm} onOpenChange={(open) => !busy && !open && setConfirm(false)}>
        <DialogContent size="lg">
          <DialogHeader>
            <DialogTitle>确认发布站点变更</DialogTitle>
          </DialogHeader>
          <DialogBody className="space-y-4 text-sm">
            <p className="font-medium text-[var(--a-fg)]">
              站点：{site.name} · {site.domains.join('、') || '无域名'}
            </p>
            <ul className="list-inside list-disc space-y-1.5 text-[var(--a-fg-muted)]">
              {Object.keys(changed).map((key) => (
                <li key={key}>
                  {fieldLabels[key] || key}
                  {key === 'commission_rate' || key === 'premium_fee_rate'
                    ? `：${Number((Number(site[key]) * 100).toFixed(4))}% → ${Number(
                        (Number(draft[key]) * 100).toFixed(4),
                      )}%`
                    : key === 'min_profit_amount'
                      ? `：¥${site[key]} → ¥${draft[key]}`
                      : ''}
                </li>
              ))}
            </ul>
            {review.content}
            <p className="text-xs text-[var(--a-fg-muted)]">
              保存后立即生效并记录修改前后值，历史订单不重新计价。
            </p>
          </DialogBody>
          <DialogFooter>
            <Button variant="ghost" disabled={busy} onClick={() => setConfirm(false)}>
              返回检查
            </Button>
            <Button
              variant="primary"
              loading={busy}
              disabled={busy || !hasChanges || review.blocked}
              onClick={async () => {
                if (!busy && (await onSave(changed, review.token))) setConfirm(false);
              }}
            >
              确认发布
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};
