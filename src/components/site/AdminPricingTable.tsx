import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Button, Chip, Input, Modal, ModalBody, ModalContent, ModalFooter, ModalHeader, Switch } from '@heroui/react';
import type { DistributorSite, SitePackage, SitePackagePatch } from '../../types/site';

interface Props {
  site: DistributorSite;
  items: SitePackage[];
  canManage: boolean;
  canFinancial: boolean;
  busy: boolean;
  onSave: (items: SitePackagePatch[]) => Promise<boolean>;
}

const money = (value: string | number | null | undefined) => Number(value ?? 0).toFixed(2);
const effective = (row: SitePackage) => row.custom_price ?? row.main_price;

/**
 * 管理员侧的站点套餐表：一屏内改授权、上下架、售价和成本价。
 * 成本价 = 平台每单保底（差价模式下即平台净收入），代理在售价页看到的就是这一列。
 */
export default function AdminPricingTable({ site, items, canManage, canFinancial, busy, onSave }: Props) {
  const [draft, setDraft] = useState(items);
  const [search, setSearch] = useState('');
  const [confirm, setConfirm] = useState(false);
  useEffect(() => { setDraft(items); }, [items]);

  const visible = useMemo(
    () => draft.filter((row) => `${row.name} ${row.category}`.toLowerCase().includes(search.trim().toLowerCase())),
    [draft, search],
  );

  const patches: SitePackagePatch[] = [];
  for (const row of draft) {
    const original = items.find((item) => item.package_id === row.package_id);
    if (!original) continue;
    const patch: SitePackagePatch = { package_id: row.package_id };
    for (const field of ['allowed', 'enabled', 'custom_price', 'min_price', 'max_price', 'min_net_amount'] as const) {
      if (row[field] !== original[field]) Object.assign(patch, { [field]: row[field] });
    }
    if (Object.keys(patch).length > 1) patches.push(patch);
  }
  const change = (id: number, patch: Partial<SitePackage>) =>
    setDraft((rows) => rows.map((row) => (row.package_id === id ? { ...row, ...patch } : row)));
  const bulk = (patch: Partial<SitePackage>, onlyAllowed = true) =>
    setDraft((rows) => rows.map((row) => (visible.some((item) => item.package_id === row.package_id)
      && (!onlyAllowed || row.allowed) && Number(row.main_price) > 0 ? { ...row, ...patch } : row)));

  const rate = Number(site.commission_rate || 0);
  const platformHint = (row: SitePackage) => {
    if (!site.commission_enabled) return '不计收益';
    const price = Number(effective(row));
    const floor = Number(row.min_net_amount || 0);
    if (site.commission_mode === 'margin') {
      const net = price - floor;
      return net <= 0 ? '售价低于成本价，会拒单' : `平台得 ¥${money(floor)}，代理最多得 ¥${money(net)}`;
    }
    return `代理得 ¥${money(price * rate)}，平台得 ¥${money(price * (1 - rate))}`;
  };

  return <div className="space-y-4">
    <Alert color="default" title="成本价是平台每单保底" description={site.commission_mode === 'margin'
      ? '差价模式：平台固定拿成本价，售价高出部分全部归代理；售价低于成本价时该套餐无法购买。'
      : `分成比例 ${(rate * 100).toFixed(2).replace(/\.?0+$/, '')}%（即每单实付的 ${(rate * 100).toFixed(2).replace(/\.?0+$/, '')}%），成本价只用于拒单校验。`} />
    <div className="flex flex-wrap items-end gap-3">
      <Input size="sm" className="max-w-xs" label="搜索套餐" value={search} onValueChange={setSearch} />
      <Button size="sm" variant="flat" isDisabled={!canManage || busy || site.sales_mode === 'cdk'} onPress={() => bulk({ enabled: true })}>开启筛选结果</Button>
      <Button size="sm" variant="light" isDisabled={!canManage || busy} onPress={() => bulk({ enabled: false })}>关闭筛选结果</Button>
      <Button size="sm" variant="light" isDisabled={!canManage || busy} onPress={() => bulk({ allowed: true })}>授权筛选结果</Button>
      <div className="ml-auto flex gap-2">
        <Button size="sm" variant="light" isDisabled={busy || !patches.length} onPress={() => setDraft(items)}>放弃修改</Button>
        <Button size="sm" color="primary" isDisabled={busy || !patches.length} onPress={() => setConfirm(true)}>发布修改{patches.length ? `（${patches.length}）` : ''}</Button>
      </div>
    </div>

    <div className="overflow-x-auto rounded-xl border border-default-200"><table className="w-full min-w-[900px] text-left text-sm">
      <thead className="bg-default-50"><tr>
        <th className="p-3">套餐</th><th className="p-3">授权</th><th className="p-3">上架</th>
        <th className="p-3">本站售价</th><th className="p-3">价格边界</th><th className="p-3">成本价</th><th className="p-3">平台 / 代理</th>
      </tr></thead>
      <tbody>{visible.map((row) => {
        const price = Number(effective(row));
        const outOfRange = price < Number(row.min_price) || (row.max_price !== null && price > Number(row.max_price));
        return <tr key={row.package_id} className="border-t border-default-100 align-top">
          <td className="p-3"><p className="font-medium">{row.name}</p><p className="text-xs text-default-500">#{row.package_id} · {row.duration} 天 · 主站 ¥{row.main_price}</p></td>
          <td className="p-3"><Switch size="sm" aria-label={`${row.name}授权`} isSelected={row.allowed} isDisabled={!canManage || busy || Number(row.main_price) <= 0} onValueChange={(allowed) => change(row.package_id, { allowed, enabled: allowed ? row.enabled : false })} /></td>
          <td className="p-3"><Switch size="sm" aria-label={`${row.name}上架`} isSelected={row.enabled} isDisabled={!canManage || busy || !row.allowed || Number(row.main_price) <= 0} onValueChange={(enabled) => change(row.package_id, { enabled })} /></td>
          <td className="w-44 p-3"><Input size="sm" aria-label={`${row.name}售价`} type="number" min="0.01" step="0.01" startContent={<span className="text-xs text-default-400">¥</span>} value={row.custom_price ?? ''} placeholder={`继承 ${row.main_price}`} isReadOnly={!canFinancial || busy || site.sales_mode === 'cdk'} isInvalid={outOfRange} onValueChange={(value) => change(row.package_id, { custom_price: value === '' ? null : value })} /></td>
          <td className="space-y-1 p-3">
            <Input size="sm" aria-label={`${row.name}最低售价`} type="number" step="0.01" value={row.min_price} isReadOnly={!canFinancial || busy} onValueChange={(min_price) => change(row.package_id, { min_price })} />
            <Input size="sm" aria-label={`${row.name}最高售价`} type="number" step="0.01" value={row.max_price ?? ''} placeholder="不限" isReadOnly={!canFinancial || busy} onValueChange={(value) => change(row.package_id, { max_price: value === '' ? null : value })} />
          </td>
          <td className="w-36 p-3"><Input size="sm" aria-label={`${row.name}成本价`} type="number" min="0" step="0.01" value={row.min_net_amount} isReadOnly={!canFinancial || busy} onValueChange={(min_net_amount) => change(row.package_id, { min_net_amount })} /></td>
          <td className="p-3"><p className="text-xs text-default-500">{platformHint(row)}</p>{outOfRange && <p className="text-xs text-danger">售价超出允许范围</p>}</td>
        </tr>;
      })}</tbody>
    </table></div>
    {!visible.length && <p className="py-5 text-center text-default-500">{search ? '没有匹配的套餐' : '还没有可配置的套餐'}</p>}

    <Modal isOpen={confirm} onClose={() => !busy && setConfirm(false)} isDismissable={!busy} scrollBehavior="inside"><ModalContent>
      <ModalHeader>确认发布 {patches.length} 项修改</ModalHeader>
      <ModalBody>
        <ul className="space-y-2 text-sm">{patches.map((patch) => {
          const row = draft.find((item) => item.package_id === patch.package_id)!;
          const original = items.find((item) => item.package_id === patch.package_id)!;
          const changes: string[] = [];
          if ('allowed' in patch) changes.push(patch.allowed ? '授权' : '取消授权');
          if ('enabled' in patch) changes.push(patch.enabled ? '上架' : '下架');
          if ('custom_price' in patch) changes.push(`售价 ¥${money(effective(original))} → ¥${money(effective(row))}`);
          if ('min_price' in patch) changes.push(`最低售价 ¥${money(original.min_price)} → ¥${money(row.min_price)}`);
          if ('max_price' in patch) changes.push(`最高售价 ${original.max_price === null ? '不限' : `¥${money(original.max_price)}`} → ${row.max_price === null ? '不限' : `¥${money(row.max_price)}`}`);
          if ('min_net_amount' in patch) changes.push(`成本价 ¥${money(original.min_net_amount)} → ¥${money(row.min_net_amount)}`);
          return <li key={patch.package_id} className="rounded-lg border border-default-200 p-3"><p className="font-medium">{row.name}</p><p className="text-default-600">{changes.join('，')}</p></li>;
        })}</ul>
        <p className="text-xs text-default-500">只影响之后的新订单；已下单、已售卡密和有效期内的订阅不受影响。</p>
      </ModalBody>
      <ModalFooter><Button variant="flat" isDisabled={busy} onPress={() => setConfirm(false)}>返回</Button><Button color="primary" isLoading={busy} onPress={async () => { if (await onSave(patches)) setConfirm(false); }}>确认发布</Button></ModalFooter>
    </ModalContent></Modal>
    {patches.length > 0 && <Chip size="sm" color="primary" variant="flat">有 {patches.length} 个套餐待发布</Chip>}
  </div>;
}
