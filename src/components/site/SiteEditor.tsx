import React, { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  FieldLabel,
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
} from '../../admin/ui';
import type { DistributorSite, SiteEditPermission } from '../../types/site';
import { siteFeatureLabels, sitePermissionLabels } from '../../types/site';
import { UserMarkdown } from '../UserMarkdown';

interface Props {
  site: DistributorSite;
  distributor?: boolean;
  canManage?: boolean;
  canFinancial?: boolean;
  busy: boolean;
  onSave: (changes: Partial<DistributorSite>, impactToken?: string) => Promise<boolean>;
}

function useUnsavedGuard(snapshot: string, enabled = true) {
  const initial = useRef(snapshot);
  const [dirty, setDirty] = useState(false);
  const dirtyRef = useRef(false);
  dirtyRef.current = dirty;

  useEffect(() => {
    setDirty(enabled && snapshot !== initial.current);
  }, [snapshot, enabled]);

  useEffect(() => {
    if (!enabled) return;
    const handler = (event: BeforeUnloadEvent) => {
      if (!dirtyRef.current) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [enabled]);

  return { dirty };
}

export default function SiteEditor({
  site,
  distributor = false,
  canManage = true,
  busy,
  onSave,
}: Props) {
  const [draft, setDraft] = useState<DistributorSite>(site);
  const [activeTab, setActiveTab] = useState('base');

  useEffect(() => {
    setDraft(site);
  }, [site]);

  const allowed = (permission: SiteEditPermission) =>
    canManage && (!distributor || site.permissions[permission] === true);
  const patch = (change: Partial<DistributorSite>) =>
    setDraft((current) => ({ ...current, ...change }));

  const changed: Partial<DistributorSite> = {};
  const keys: Array<keyof DistributorSite> = [
    'name',
    'branding',
    'logo_url',
    'customer_service_url',
    'notice_mode',
    'notice',
    'features',
  ];
  for (const key of keys) {
    if (JSON.stringify(draft[key]) !== JSON.stringify(site[key])) {
      Object.assign(changed, { [key]: draft[key] });
    }
  }

  const hasChanges = Object.keys(changed).length > 0;
  // A clean snapshot has no differences from the last published site.
  const { dirty } = useUnsavedGuard(JSON.stringify(changed), canManage);

  const submit = () => {
    if (busy || !hasChanges) return;
    void onSave(changed);
  };

  return (
    <div className="space-y-5">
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
            disabled={!hasChanges || !canManage || busy}
            loading={busy}
            onClick={submit}
          >
            保存修改
          </Button>
        </div>
      </div>

      {distributor && (
        <div className="flex flex-wrap gap-2">
          {Object.entries(sitePermissionLabels).map(([key, label]) => (
            <Badge
              key={key}
              tone={site.permissions[key as SiteEditPermission] ? 'success' : 'neutral'}
            >
              {label}：{site.permissions[key as SiteEditPermission] ? '可编辑' : '管理员锁定'}
            </Badge>
          ))}
        </div>
      )}

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList aria-label="站点配置分类">
          <TabsTrigger value="base">基础与品牌</TabsTrigger>
          <TabsTrigger value="notice">站点公告</TabsTrigger>
          <TabsTrigger value="features">功能与权限</TabsTrigger>
        </TabsList>

        <TabsContent value="base">
          <Card>
            <CardContent className="grid gap-5 p-5 md:grid-cols-2">
              <h3 className="font-semibold text-[var(--a-fg)] md:col-span-2">
                站点基本信息与品牌
              </h3>

              <div>
                <FieldLabel htmlFor="site-editor-name">站点名称</FieldLabel>
                <Input
                  id="site-editor-name"
                  value={draft.name}
                  maxLength={120}
                  readOnly={!allowed('edit_branding')}
                  onChange={(event) => patch({ name: event.target.value })}
                />
              </div>

              <div>
                <FieldLabel>品牌展示</FieldLabel>
                <Select
                  value={draft.branding}
                  disabled={!allowed('edit_branding')}
                  onValueChange={(value) =>
                    patch({ branding: value as DistributorSite['branding'] })
                  }
                >
                  <SelectTrigger aria-label="品牌展示">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="white_label">白牌 · 使用本站品牌</SelectItem>
                    <SelectItem value="branded">联营 · 保留主站品牌</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div>
                <FieldLabel htmlFor="site-editor-logo">Logo 地址</FieldLabel>
                <Input
                  id="site-editor-logo"
                  placeholder="站内图片路径或 https://…"
                  value={draft.logo_url || ''}
                  readOnly={!allowed('edit_branding')}
                  onChange={(event) => patch({ logo_url: event.target.value })}
                />
              </div>

              <div>
                <FieldLabel htmlFor="site-editor-cs">客服地址</FieldLabel>
                <Input
                  id="site-editor-cs"
                  placeholder="留空使用已启用的内置客服"
                  value={draft.customer_service_url || ''}
                  readOnly={!allowed('edit_branding')}
                  onChange={(event) => patch({ customer_service_url: event.target.value })}
                />
              </div>

              <div>
                <FieldLabel>销售方式</FieldLabel>
                <Select value={draft.sales_mode} disabled>
                  <SelectTrigger aria-label="销售方式">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="cdk">纯 CDK 兑换</SelectItem>
                    <SelectItem value="online">在线购买与续费</SelectItem>
                    <SelectItem value="hybrid">在线购买＋CDK</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div>
                <FieldLabel>经营状态</FieldLabel>
                <Select value={draft.status} disabled>
                  <SelectTrigger aria-label="经营状态">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="active">正常经营</SelectItem>
                    <SelectItem value="paused">暂停新销售</SelectItem>
                    {draft.status === 'pending_approval' && (
                      <SelectItem value="pending_approval">待开通</SelectItem>
                    )}
                  </SelectContent>
                </Select>
              </div>

              {site.kind === 'agent' && (
                <Alert className="md:col-span-2" tone="info" title="会员归属不变">
                  暂停新销售不会解除会员归属，也不会撤销已购权益。
                </Alert>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="notice">
          <Card>
            <CardContent className="space-y-5 p-5">
              <h3 className="font-semibold text-[var(--a-fg)]">公告来源与内容</h3>
              <div className="max-w-sm">
                <FieldLabel>公告来源</FieldLabel>
                <Select
                  value={draft.notice_mode}
                  disabled={!allowed('edit_notice')}
                  onValueChange={(value) =>
                    patch({ notice_mode: value as DistributorSite['notice_mode'] })
                  }
                >
                  <SelectTrigger aria-label="公告来源">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="custom">自定义公告</SelectItem>
                    <SelectItem value="inherit">继承主站公告</SelectItem>
                    <SelectItem value="hidden">不显示公告</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {draft.notice_mode === 'inherit' && (
                <Alert tone="warning" title="继承的公告可能含主站链接">
                  白牌站建议自定义公告；此处不对管理员提供的内容做跨站隐藏。
                </Alert>
              )}

              {draft.notice_mode === 'custom' && (
                <div className="grid gap-5 lg:grid-cols-2">
                  <div>
                    <FieldLabel htmlFor="site-editor-notice">公告内容</FieldLabel>
                    <Textarea
                      id="site-editor-notice"
                      rows={10}
                      maxLength={20000}
                      value={draft.notice || ''}
                      readOnly={!allowed('edit_notice')}
                      onChange={(event) => patch({ notice: event.target.value })}
                    />
                    <p className="mt-1 text-xs text-[var(--a-fg-subtle)]">
                      支持 Markdown，不执行 HTML 或脚本。
                    </p>
                  </div>
                  <div className="rounded-xl border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-5">
                    <h4 className="mb-4 text-sm font-medium text-[var(--a-fg)]">发布预览</h4>
                    {draft.notice ? (
                      <UserMarkdown>{draft.notice}</UserMarkdown>
                    ) : (
                      <p className="text-sm text-[var(--a-fg-subtle)]">公告内容为空</p>
                    )}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="features">
          <Card>
            <CardContent className="space-y-4 p-5">
              <div>
                <h3 className="font-semibold text-[var(--a-fg)]">站点功能开关</h3>
                <p className="mt-1 text-sm text-[var(--a-fg-muted)]">
                  主站总开关、管理员许可和本站选择共同决定结果。邀请入口与实际发奖分别控制。
                </p>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-[var(--a-border)] text-left text-[var(--a-fg-muted)]">
                      <th className="py-3 font-medium">功能</th>
                      <th className="py-3 font-medium">本站选择</th>
                      <th className="py-3 font-medium">已发布结果</th>
                    </tr>
                  </thead>
                  <tbody>
                    {Object.entries(siteFeatureLabels).map(([key, label]) => (
                      <tr key={key} className="border-b border-[var(--a-border)] last:border-b-0">
                        <td className="py-3 font-medium text-[var(--a-fg)]">{label}</td>
                        <td className="py-3">
                          <Switch
                            aria-label={`${label}开关`}
                            checked={
                              draft.features?.[key] ??
                              (key === 'register' || key === 'customer_service')
                            }
                            disabled={
                              !allowed('edit_features') || draft.feature_limits?.[key] === false
                            }
                            onCheckedChange={(value) =>
                              patch({ features: { ...draft.features, [key]: value } })
                            }
                          />
                        </td>
                        <td className="py-3">
                          <Badge tone={site.effective_features?.[key] ? 'success' : 'neutral'}>
                            {site.effective_features?.[key] ? '开启' : '关闭'}
                          </Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
