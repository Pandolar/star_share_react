import React, { useEffect, useState } from 'react';
import { Alert, Button, Card, CardBody, Chip, Input, Modal, ModalBody, ModalContent, ModalFooter, ModalHeader, Select, SelectItem, Switch, Tab, Tabs, Textarea } from '@heroui/react';
import { usePriceReview } from '../../utils/confirmPriceImpact';
import siteApi from '../../services/siteApi';
import type { DistributorSite, SiteEditPermission } from '../../types/site';
import { siteFeatureLabels, sitePermissionLabels } from '../../types/site';
import { UserMarkdown } from '../UserMarkdown';
import AdminDistributorSelect from './AdminDistributorSelect';
import { SpreadFields, TrialPrice, validRule } from './AdminSpread';
import { useUnsavedGuard } from '../../admin-old/core/useAdminDraft';

interface Props {
  site: DistributorSite;
  distributor?: boolean;
  canManage?: boolean;
  canFinancial?: boolean;
  busy: boolean;
  onSave: (changes: Partial<DistributorSite>, impactToken?: string) => Promise<boolean>;
}

const fieldLabels: Record<string, string> = {
  name: '站点名称', distributor_id: '所属代理', remarks: '内部备注', status: '经营状态', branding: '品牌展示', sales_mode: '销售方式',
  domains: '域名', logo_url: 'Logo', customer_service_url: '客服链接', notice_mode: '公告来源', notice: '公告内容',
  features: '站点功能', feature_limits: '功能许可', permissions: '编辑权限', commission_enabled: '计佣开关',
  commission_rate: '基础分成比例', min_profit_amount: '分销商最低收益', premium_fee_rate: '超额服务费率', allow_reward_stacking: '邀请奖励叠加',
};

export default function SiteEditor({ site, distributor = false, canManage = true, canFinancial = false, busy, onSave }: Props) {
  const [draft, setDraft] = useState<DistributorSite>(site);
  const [domainText, setDomainText] = useState(site.domains.join('\n'));
  const [confirm, setConfirm] = useState(false);
  const review = usePriceReview();
  useEffect(() => { setDraft(site); setDomainText(site.domains.join('\n')); setConfirm(false); }, [site]);
  const allowed = (permission: SiteEditPermission) => canManage && (!distributor || site.permissions[permission] === true);
  const patch = (change: Partial<DistributorSite>) => setDraft((current) => ({ ...current, ...change }));
  const legacy = site.commission_enabled && site.sales_mode !== 'cdk' && site.commission_mode !== 'spread';
  const rule = { commission_rate: draft.commission_rate, min_profit_amount: draft.min_profit_amount ?? '1.00', premium_fee_rate: draft.premium_fee_rate ?? '0.15' };
  const changed: Partial<DistributorSite> = {};
  const keys: Array<keyof DistributorSite> = ['name', 'status', 'distributor_id', 'remarks', 'branding', 'sales_mode', 'logo_url', 'customer_service_url', 'notice_mode', 'notice', 'features', 'feature_limits', 'permissions', 'commission_enabled', 'commission_rate', 'allow_reward_stacking', 'min_profit_amount', 'premium_fee_rate'];
  for (const key of keys) {
    if (JSON.stringify(draft[key]) !== JSON.stringify(site[key])) Object.assign(changed, { [key]: draft[key] });
  }
  const domains = Array.from(new Set(domainText.split(/[\n,，]+/).map((value) => value.trim().toLowerCase()).filter(Boolean)));
  if (!distributor && JSON.stringify(domains) !== JSON.stringify(site.domains)) changed.domains = domains;
  const hasChanges = Object.keys(changed).length > 0;
  // A clean snapshot has no differences from the last published site.
  const { dirty } = useUnsavedGuard(JSON.stringify(changed), canManage);
  const financial = !distributor && ['commission_enabled', 'commission_rate', 'premium_fee_rate', 'min_profit_amount', 'sales_mode', 'allow_reward_stacking'].some(key => key in changed);
  const submit = () => {
    if (busy) return;
    if (!financial && !('status' in changed || 'permissions' in changed || 'domains' in changed)) { void onSave(changed); return; }
    review.start(financial ? () => siteApi.previewSite({ id: site.id, revision: site.revision, ...changed }) : undefined);
    setConfirm(true);
  };

  return <div className="space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap gap-2"><Chip color={site.status === 'active' ? 'success' : 'warning'} variant="flat">{site.status === 'active' ? '正常经营' : site.status === 'pending_approval' ? '待开通' : '暂停新销售'}</Chip>{site.domains.map((domain) => <Chip key={domain} size="sm" variant="bordered">{domain}</Chip>)}</div>
      <div className="flex flex-wrap items-center gap-2">
        {dirty && <span role="status" className="text-sm text-warning-700">有未保存的修改</span>}
        <Button color="primary" isDisabled={!hasChanges || !canManage || busy || (!distributor && draft.commission_enabled && !validRule(rule))} isLoading={busy} onPress={submit}>{financial ? '预览并发布变更' : '保存修改'}</Button>
      </div>
    </div>
    {distributor && <div className="flex flex-wrap gap-2">{Object.entries(sitePermissionLabels).map(([key, label]) => <Chip key={key} size="sm" variant="flat" color={site.permissions[key as SiteEditPermission] ? 'success' : 'default'}>{label}：{site.permissions[key as SiteEditPermission] ? '可编辑' : '管理员锁定'}</Chip>)}</div>}
    <Tabs aria-label="站点配置分类" variant="underlined">
      <Tab key="base" title="基础与品牌"><Card shadow="none"><CardBody className="grid gap-5 p-5 md:grid-cols-2">
        <h3 className="font-semibold md:col-span-2">站点基本信息与品牌</h3>
        <Input label="站点名称" value={draft.name} maxLength={120} isReadOnly={!allowed('edit_branding')} onValueChange={(name) => patch({ name })} />
        <Select label="品牌展示" selectedKeys={[draft.branding]} isDisabled={!allowed('edit_branding')} onChange={(event) => patch({ branding: event.target.value as DistributorSite['branding'] })}><SelectItem key="white_label">白牌 · 使用本站品牌</SelectItem><SelectItem key="branded">联营 · 保留主站品牌</SelectItem></Select>
        <Input label="Logo 地址" placeholder="站内图片路径或 https://…" value={draft.logo_url || ''} isReadOnly={!allowed('edit_branding')} onValueChange={(logo_url) => patch({ logo_url })} />
        <Input label="客服地址" placeholder="留空使用已启用的内置客服" value={draft.customer_service_url || ''} isReadOnly={!allowed('edit_branding')} onValueChange={(customer_service_url) => patch({ customer_service_url })} />
        {!distributor && <h3 className="mt-2 font-semibold md:col-span-2">经营与归属</h3>}
        <Select label="销售方式" selectedKeys={[draft.sales_mode]} isDisabled={distributor || !canManage} onChange={(event) => patch({ sales_mode: event.target.value as DistributorSite['sales_mode'] })}><SelectItem key="cdk">纯 CDK 兑换</SelectItem><SelectItem key="online">在线购买与续费</SelectItem><SelectItem key="hybrid">在线购买＋CDK</SelectItem></Select>
        <Select label="经营状态" selectedKeys={[draft.status]} isDisabled={distributor || !canManage} onChange={(event) => patch({ status: event.target.value as DistributorSite['status'] })}><SelectItem key="active">正常经营</SelectItem><SelectItem key="paused">暂停新销售</SelectItem></Select>
        {!distributor && <AdminDistributorSelect value={draft.distributor_id} isDisabled={!canFinancial} onChange={(distributor_id) => patch({ distributor_id })} />}
        {!distributor && <Textarea label="内部备注" value={draft.remarks || ''} maxLength={2000} minRows={3} isReadOnly={!canManage} onValueChange={(remarks) => patch({ remarks })} description="仅管理员可见，不会展示给代理或客户。" />}
        {!distributor && <Textarea label="访问域名" value={domainText} onValueChange={setDomainText} isReadOnly={!canManage} description="每行一个已配置好的域名；本功能不修改 DNS 或网关。" />}
        {site.kind === 'agent' && <Alert className="md:col-span-2" color="default" title="会员归属不变" description="暂停新销售不会解除会员归属，也不会撤销已购权益。" />}
      </CardBody></Card></Tab>
      <Tab key="notice" title="站点公告"><Card shadow="none"><CardBody className="gap-5 p-5">
        <h3 className="font-semibold">公告来源与内容</h3>
        <Select label="公告来源" className="max-w-sm" selectedKeys={[draft.notice_mode]} isDisabled={!allowed('edit_notice')} onChange={(event) => patch({ notice_mode: event.target.value as DistributorSite['notice_mode'] })}><SelectItem key="custom">自定义公告</SelectItem><SelectItem key="inherit">继承主站公告</SelectItem><SelectItem key="hidden">不显示公告</SelectItem></Select>
        {draft.notice_mode === 'inherit' && <Alert color="warning" title="继承的公告可能含主站链接" description="白牌站建议自定义公告；此处不对管理员提供的内容做跨站隐藏。" />}
        {draft.notice_mode === 'custom' && <div className="grid gap-5 lg:grid-cols-2"><Textarea label="公告内容" minRows={10} maxLength={20000} value={draft.notice || ''} isReadOnly={!allowed('edit_notice')} onValueChange={(notice) => patch({ notice })} description="支持 Markdown，不执行 HTML 或脚本。" /><div className="rounded-xl border border-default-200 p-5"><h3 className="mb-4 font-medium">发布预览</h3>{draft.notice ? <UserMarkdown>{draft.notice}</UserMarkdown> : <p className="text-default-400">公告内容为空</p>}</div></div>}
      </CardBody></Card></Tab>
      <Tab key="features" title="功能与权限"><Card shadow="none"><CardBody className="gap-5 p-5">
        <h3 className="font-semibold">站点功能开关</h3>
        <p className="text-sm text-default-500">主站总开关、管理员许可和本站选择共同决定结果。邀请入口与实际发奖分别控制。</p>
        <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="border-b border-default-200 text-left"><th className="py-3">功能</th>{!distributor && <th>管理员许可</th>}<th>本站选择</th><th>已发布结果</th></tr></thead><tbody>{Object.entries(siteFeatureLabels).map(([key, label]) => <tr key={key} className="border-b border-default-100"><td className="py-3 font-medium">{label}</td>{!distributor && <td><Switch size="sm" aria-label={`${label}许可`} isSelected={draft.feature_limits?.[key] !== false} isDisabled={!canManage} onValueChange={(value) => patch({ feature_limits: { ...draft.feature_limits, [key]: value } })} /></td>}<td><Switch size="sm" aria-label={`${label}开关`} isSelected={draft.features?.[key] ?? (key === 'register' || key === 'customer_service')} isDisabled={!allowed('edit_features') || draft.feature_limits?.[key] === false} onValueChange={(value) => patch({ features: { ...draft.features, [key]: value } })} /></td><td><Chip size="sm" variant="flat" color={site.effective_features?.[key] ? 'success' : 'default'}>{site.effective_features?.[key] ? '开启' : '关闭'}</Chip></td></tr>)}</tbody></table></div>
        {!distributor && <div><h3 className="mb-4 font-semibold">允许代理修改</h3><div className="flex flex-wrap gap-6">{Object.entries(sitePermissionLabels).map(([key, label]) => <Switch key={key} size="sm" isSelected={draft.permissions?.[key as SiteEditPermission] === true} isDisabled={!canManage || (key === 'edit_prices' && !canFinancial)} onValueChange={(value) => patch({ permissions: { ...draft.permissions, [key]: value } })}>{label}</Switch>)}</div><p className="mt-3 text-xs text-default-500">撤销编辑权限只锁定编辑，不删除已发布内容。开启「自定义域名」后，代理可以提交域名变更，需管理员在站点详情审批后才生效；销售方式、归属与财务规则仍由管理员控制。</p></div>}
      </CardBody></Card></Tab>
      {/* 代理端在售价表顶部说明收益方式，这里的管理员规则页不再展示 */}
      {distributor || site.kind !== 'agent' ? [] : [<Tab key="commission" title="分账规则"><Card shadow="none"><CardBody className="gap-5 p-5">
        {draft.sales_mode === 'cdk' ? <Alert title="纯 CDK 兑换不参与在线分账" description="如需在线销售，请先在基础与品牌中调整销售方式。" /> : legacy ?
          <Alert color="warning" title="旧站点仍按原规则结算" description="请先完成分账迁移，再调整财务规则。" /> : <>
          <Switch isSelected={draft.commission_enabled} isDisabled={!canFinancial} onValueChange={enabled => patch({ commission_enabled: enabled,
            ...(enabled && site.rule_version !== 2 && !Number(draft.commission_rate) ? { commission_rate: '0.35' } : {}) })}>在线销售分账</Switch>
          {draft.commission_enabled && <>
            <SpreadFields rule={rule} onChange={patch} readOnly={!canFinancial} />
            <TrialPrice rule={rule} />
            <p className="text-sm text-default-500">仅影响新订单。低于新下限的售价会自动上调；价格限制冲突时暂停新售。发布前可核对受影响的套餐。</p>
          </>}
        </>}
      </CardBody></Card></Tab>]}
    </Tabs>
    <Modal isOpen={confirm} scrollBehavior="inside" size="3xl" onClose={() => !busy && setConfirm(false)} isDismissable={!busy}>
      <ModalContent><ModalHeader>确认发布站点变更</ModalHeader><ModalBody><p>站点：{site.name} · {site.domains.join('、')}</p><ul className="list-inside list-disc space-y-2">{Object.keys(changed).map((key) => <li key={key}>{fieldLabels[key] || key}{key === 'commission_rate' || key === 'premium_fee_rate' ? `：${Number((Number(site[key]) * 100).toFixed(4))}% → ${Number((Number(draft[key]) * 100).toFixed(4))}%` : key === 'min_profit_amount' ? `：¥${site[key]} → ¥${draft[key]}` : ''}</li>)}</ul>{review.content}<p className="text-sm text-default-500">保存后立即生效并记录修改前后值，历史订单不重新计价。</p></ModalBody><ModalFooter><Button variant="flat" isDisabled={busy} onPress={() => setConfirm(false)}>返回检查</Button><Button color="primary" isLoading={busy} isDisabled={busy || !hasChanges || review.blocked} onPress={async () => { if (!busy && await onSave(changed, review.token)) setConfirm(false); }}>确认发布</Button></ModalFooter></ModalContent>
    </Modal>
  </div>;
}
