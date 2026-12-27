import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Button, Chip, Input, Modal, ModalBody, ModalContent, ModalFooter, ModalHeader, Switch } from '@heroui/react';
import { usePriceReview } from '../../utils/confirmPriceImpact';
import siteApi from '../../services/siteApi';
import type { DistributorSite, SitePackage, SitePackagePatch } from '../../types/site';
import { AdminQuote, QuoteResult, RateInput } from './AdminSpread';
import { percent } from './distributorPricing';

interface Props {
  site: DistributorSite;
  items: SitePackage[];
  canManage: boolean;
  canFinancial: boolean;
  busy: boolean;
  onSave: (items: SitePackagePatch[], impactToken?: string) => Promise<boolean>;
}

const money = (value: string | number | null | undefined) => Number(value ?? 0).toFixed(2);
const effective = (row: SitePackage) => row.custom_price ?? row.main_price;

const limit = (row: SitePackage) => row.extra_min_price ?? row.min_price;
const overrideLabel = (row: SitePackage) => row.commission_rate_override == null ? '继承站点' : percent(row.commission_rate_override);

export default function AdminPricingTable({ site, items, canManage, canFinancial, busy, onSave }: Props) {
  const [draft, setDraft] = useState(items);
  const [search, setSearch] = useState('');
  const [confirm, setConfirm] = useState(false);
  const review = usePriceReview();
  useEffect(() => { setDraft(items); }, [items]);

  const visible = useMemo(
    () => draft.filter((row) => `${row.name} ${row.category}`.toLowerCase().includes(search.trim().toLowerCase())),
    [draft, search],
  );

  const originals = new Map(items.map(row => [row.package_id, row]));
  const patches: SitePackagePatch[] = [];
  for (const row of draft) {
    const original = originals.get(row.package_id);
    if (!original || original === row) continue;
    const patch: SitePackagePatch = { package_id: row.package_id };
    for (const field of ['allowed', 'enabled', 'custom_price', 'max_price', 'commission_rate_override'] as const) {
      if (row[field] !== original[field]) Object.assign(patch, { [field]: row[field] });
    }
    if (limit(row) !== limit(original)) patch.min_price = limit(row);
    if (Object.keys(patch).length > 1) patches.push(patch);
  }
  const change = (id: number, patch: Partial<SitePackage>) =>
    setDraft((rows) => rows.map((row) => (row.package_id === id ? { ...row, ...patch } : row)));
  const bulk = (patch: Partial<SitePackage>, onlyAllowed = true) =>
    setDraft((rows) => rows.map((row) => (visible.some((item) => item.package_id === row.package_id)
      && (!onlyAllowed || row.allowed) && Number(row.main_price) > 0 ? { ...row, ...patch } : row)));

  const spread = site.commission_enabled && site.commission_mode === 'spread' && site.sales_mode !== 'cdk';
  const readOnly = !canFinancial || busy || site.sales_mode === 'cdk' || (site.commission_enabled && !spread);

  return <div className="space-y-4">
    {spread && <Alert title={`基础分成 ${percent(site.commission_rate)} · 最低收益 ¥${site.min_profit_amount} · 超额服务费率 ${percent(site.premium_fee_rate ?? '0.15')}`}
      description="单品比例留空时继承站点设置。额外下限只能提高最低可售价，留空恢复自动计算。售价留空则跟随参考价。" />}
    <div className="admin-filter-bar">
      <Input size="sm" className="max-w-xs" label="搜索套餐" value={search} onValueChange={setSearch} />
      <Button size="sm" variant="flat" isDisabled={!canManage || busy || site.sales_mode === 'cdk'} onPress={() => bulk({ enabled: true })}>开启筛选结果</Button>
      <Button size="sm" variant="light" isDisabled={!canManage || busy} onPress={() => bulk({ enabled: false })}>关闭筛选结果</Button>
      <Button size="sm" variant="light" isDisabled={!canManage || busy} onPress={() => bulk({ allowed: true }, false)}>授权筛选结果</Button>
      <div className="ml-auto flex gap-2">
        <Button size="sm" variant="light" isDisabled={busy || !patches.length} onPress={() => setDraft(items)}>放弃修改</Button>
        <Button size="sm" color="primary" isDisabled={busy || !patches.length} onPress={() => { review.start(() => siteApi.previewSitePackages(site.id, site.revision, patches)); setConfirm(true); }}>发布修改{patches.length ? `（${patches.length}）` : ''}</Button>
      </div>
    </div>
    {spread && <p className="text-xs text-default-500">试算随当前草稿更新；发布后才会改变新订单的分账。</p>}

    <div className="overflow-x-auto rounded-xl border border-default-200"><table className="w-full min-w-[900px] text-left text-sm">
      <thead className="bg-default-50"><tr>
        <th className="p-3">套餐</th><th className="p-3">授权</th><th className="p-3">上架</th>
        <th className="p-3 text-right">本站售价</th><th className="p-3">单品规则</th><th className="p-3">{spread ? '每单分账试算' : '在线销售'}</th>
      </tr></thead>
      <tbody>{visible.map((row) => {
        const original = originals.get(row.package_id);
        const recalculate = original && (effective(row) !== effective(original) || row.commission_rate_override !== original.commission_rate_override || limit(row) !== limit(original) || row.max_price !== original.max_price);
        return <tr key={row.package_id} className="border-t border-default-100 align-top">
          <td className="p-3"><p className="font-medium">{row.name}</p><p className="text-xs tabular-nums text-default-500">#{row.package_id} · {row.duration} 天 · 主站 ¥{row.main_price}</p></td>
          <td className="p-3"><Switch size="sm" aria-label={`${row.name}授权`} isSelected={row.allowed} isDisabled={!canManage || busy || Number(row.main_price) <= 0} onValueChange={(allowed) => change(row.package_id, { allowed, enabled: allowed ? row.enabled : false })} /></td>
          <td className="p-3"><Switch size="sm" aria-label={`${row.name}上架`} isSelected={row.enabled} isDisabled={!canManage || busy || !row.allowed || Number(row.main_price) <= 0} onValueChange={(enabled) => change(row.package_id, { enabled })} /></td>
          <td className="w-44 space-y-2 p-3">
            <Input size="sm" aria-label={`${row.name}售价`} type="number" min="0.01" step="0.01" startContent="¥" classNames={{ input: 'text-right tabular-nums' }} value={row.custom_price ?? ''} placeholder={`跟随 ${row.main_price}`} isReadOnly={readOnly} onValueChange={value => change(row.package_id, { custom_price: value || null })} />
          </td>
          <td className="w-48 p-3"><details className="space-y-2">
            <summary className="cursor-pointer text-xs text-primary">特殊规则 · {row.quote ? overrideLabel(row) : '价格边界'}</summary>
            {row.quote && <RateInput label="单品基础分成" value={row.commission_rate_override ?? null} inherit={site.commission_rate} readOnly={readOnly} onChange={commission_rate_override => change(row.package_id, { commission_rate_override })} />}
            <Input size="sm" label={row.quote ? '额外下限' : '最低售价'} type="number" min="0" step="0.01" classNames={{ input: 'text-right tabular-nums' }} value={row.quote && limit(row) === '0.01' ? '' : limit(row)} placeholder="自动计算" isReadOnly={readOnly} onValueChange={value => change(row.package_id, { extra_min_price: value || '0.01' })} />
            <Input size="sm" label="最高售价" type="number" step="0.01" classNames={{ input: 'text-right tabular-nums' }} value={row.max_price ?? ''} placeholder="不限" isReadOnly={readOnly} onValueChange={value => change(row.package_id, { max_price: value || null })} />
          </details>
            <p className="mt-1 text-right text-xs tabular-nums text-default-500">{Number(limit(row)) > 0.01 && `额外下限 ¥${limit(row)} · `}{row.max_price ? `最高 ¥${row.max_price}` : '不限最高价'}</p>
          </td>
          <td className="max-w-60 p-3 text-xs text-default-600">{row.quote ? recalculate ?
            <AdminQuote main_price={row.main_price} price={effective(row)} rate={row.commission_rate_override ?? site.commission_rate} min_profit_amount={site.min_profit_amount ?? '1.00'} premium_fee_rate={site.premium_fee_rate ?? '0.15'} extra_min_price={limit(row)} max_price={row.max_price} /> :
            <QuoteResult quote={row.quote} /> : site.commission_enabled && !spread && site.sales_mode !== 'cdk' ? '旧规则，迁移后可调价' : '不参与在线分账'}</td>
        </tr>;
      })}</tbody>
    </table></div>
    {!visible.length && <p className="py-5 text-center text-default-500">{search.trim() ? '没有匹配的套餐' : '还没有可配置的套餐'}</p>}

    <Modal isOpen={confirm} onClose={() => !busy && setConfirm(false)} isDismissable={!busy} scrollBehavior="inside"><ModalContent>
      <ModalHeader>确认发布 {patches.length} 项修改</ModalHeader>
      <ModalBody>
        <p>{site.name} · {site.domains.join('、')}</p>
        {review.content}
        <ul className="space-y-2 text-sm">{patches.map((patch) => {
          const row = draft.find((item) => item.package_id === patch.package_id)!;
          const original = items.find((item) => item.package_id === patch.package_id)!;
          const changes: string[] = [];
          if ('allowed' in patch) changes.push(patch.allowed ? '授权' : '取消授权');
          if ('enabled' in patch) changes.push(patch.enabled ? '上架' : '下架');
          if ('custom_price' in patch) changes.push(`售价 ¥${money(effective(original))} → ¥${money(effective(row))}`);
          if ('min_price' in patch) changes.push(`${row.quote ? '额外下限' : '最低售价'} ¥${money(limit(original))} → ¥${money(limit(row))}`);
          if ('max_price' in patch) changes.push(`最高售价 ${original.max_price === null ? '不限' : `¥${money(original.max_price)}`} → ${row.max_price === null ? '不限' : `¥${money(row.max_price)}`}`);
          if ('commission_rate_override' in patch) changes.push(`单品基础分成 ${overrideLabel(original)} → ${overrideLabel(row)}`);
          return <li key={patch.package_id} className="rounded-lg border border-default-200 p-3"><p className="font-medium">{row.name}</p><p className="text-default-600">{changes.join('，')}</p></li>;
        })}</ul>
        <p className="text-xs text-default-500">只影响之后的新订单；已下单、已售卡密和有效期内的订阅不受影响。</p>
      </ModalBody>
      <ModalFooter><Button variant="flat" isDisabled={busy} onPress={() => setConfirm(false)}>返回</Button><Button color="primary" isLoading={busy} isDisabled={busy || !patches.length || review.blocked} onPress={async () => { if (!busy && await onSave(patches, review.token)) setConfirm(false); }}>确认发布</Button></ModalFooter>
    </ModalContent></Modal>
    {patches.length > 0 && <Chip size="sm" color="primary" variant="flat">有 {patches.length} 个套餐待发布</Chip>}
  </div>;
}
