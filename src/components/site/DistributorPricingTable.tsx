import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Button, Chip, Input, Modal, ModalBody, ModalContent, ModalFooter, ModalHeader, Switch } from '@heroui/react';
import { RotateCcw } from 'lucide-react';
import siteApi, { siteData } from '../../services/siteApi';
import type { DistributorSite, PackageEarning, SitePackage, SitePackagePatch } from '../../types/site';
import { showToast } from '../Toast';

interface Props {
  site: DistributorSite;
  items: SitePackage[];
  busy: boolean;
  onSave: (items: SitePackagePatch[]) => Promise<boolean>;
}

const money = (value: number) => value.toFixed(2);
const effective = (row: SitePackage) => row.custom_price ?? row.main_price;
/** 按金额比较：输入“200”与已保存的“200.00”视为同一价格 */
const samePrice = (a: string | null, b: string | null) => (a === null || b === null ? a === b : Number(a) === Number(b));

/** 一行收益：你得多少；二级站点同时显示上级所得；有邀请返现时给出最低值 */
function EarningCell({ earning, salesMode }: { earning?: PackageEarning | null; salesMode: string }) {
  if (salesMode === 'cdk') return <span className="text-xs text-default-400">纯卡密站点，不计收益</span>;
  if (!earning) return <span className="text-default-400">—</span>;
  if (earning.mode === 'none') return <span className="text-xs text-default-400">本站未开启收益</span>;
  const plain = earning.without_invite;
  if (plain.rejected) return <span className="text-sm font-medium text-danger">低于成本价，买家下单会被拒绝</span>;
  return <div className="space-y-0.5">
    <p className="text-base font-semibold tabular-nums text-primary">¥{plain.mine}</p>
    {earning.is_second_level_site && <p className="text-xs text-default-500">上级得 ¥{plain.first_level}</p>}
    {earning.with_invite && (earning.with_invite.rejected
      ? <p className="text-xs text-warning-600">买家有邀请返现时会被拒单</p>
      : <p className="text-xs text-default-500">有邀请返现时最低 ¥{earning.with_invite.mine}</p>)}
  </div>;
}

export default function DistributorPricingTable({ site, items, busy, onSave }: Props) {
  const [draft, setDraft] = useState(items);
  const [search, setSearch] = useState('');
  const [factor, setFactor] = useState('1.2');
  const [confirm, setConfirm] = useState(false);
  const [previews, setPreviews] = useState<Record<number, PackageEarning>>({});
  const timers = useRef<Record<number, ReturnType<typeof setTimeout>>>({});
  useEffect(() => { setDraft(items); setPreviews({}); }, [items]);
  useEffect(() => () => { Object.values(timers.current).forEach(clearTimeout); }, []);

  const canPrice = site.permissions.edit_prices === true && site.sales_mode !== 'cdk';
  const canToggle = site.permissions.edit_packages === true;
  const visible = useMemo(() => draft.filter((row) => `${row.name} ${row.category}`.toLowerCase().includes(search.trim().toLowerCase())), [draft, search]);

  const patches: SitePackagePatch[] = [];
  for (const row of draft) {
    const original = items.find((item) => item.package_id === row.package_id);
    if (!original) continue;
    const patch: SitePackagePatch = { package_id: row.package_id };
    if (row.enabled !== original.enabled) patch.enabled = row.enabled;
    if (!samePrice(row.custom_price, original.custom_price)) patch.custom_price = row.custom_price;
    if (Object.keys(patch).length > 1) patches.push(patch);
  }

  /** 售价变化后 400ms 向后端试算，结果与真实下单一致 */
  const requestPreview = (row: SitePackage, value: string | null) => {
    clearTimeout(timers.current[row.package_id]);
    const target = value ?? row.main_price;
    if (!(Number(target) > 0) || site.sales_mode === 'cdk') return;
    timers.current[row.package_id] = setTimeout(() => {
      void siteApi.previewEarning(site.id, row.package_id, target).then((response) => {
        const earning = siteData(response);
        setPreviews((current) => ({ ...current, [row.package_id]: earning }));
      }).catch(() => undefined);
    }, 400);
  };
  const setPrice = (row: SitePackage, value: string | null) => {
    setDraft((rows) => rows.map((item) => item.package_id === row.package_id ? { ...item, custom_price: value } : item));
    requestPreview(row, value);
  };
  const earningOf = (row: SitePackage) => {
    const original = items.find((item) => item.package_id === row.package_id);
    return original && samePrice(original.custom_price, row.custom_price) ? row.earning : previews[row.package_id] ?? null;
  };

  /** 批量：按主站价 × 系数，超出允许范围的截到边界 */
  const applyFactor = () => {
    const ratio = Number(factor);
    if (!(ratio > 0)) { showToast('请输入大于 0 的系数，如 1.2', 'warning'); return; }
    let clamped = 0; let changed = 0;
    for (const row of visible) {
      if (!row.enabled) continue;
      let next = Number(row.main_price) * ratio;
      const min = Number(row.min_price); const max = row.max_price === null ? Infinity : Number(row.max_price);
      if (next < min) { next = min; clamped += 1; } else if (next > max) { next = max; clamped += 1; }
      setPrice(row, money(next)); changed += 1;
    }
    showToast(changed ? `已按主站价 × ${ratio} 调整 ${changed} 个上架套餐${clamped ? `，其中 ${clamped} 个超出允许范围已调到边界` : ''}，确认后发布` : '当前筛选没有上架的套餐', changed ? 'success' : 'warning');
  };
  const resetAll = () => { for (const row of visible) if (row.custom_price !== null) setPrice(row, null); };

  const secondLevel = items.some((row) => row.earning?.is_second_level_site);
  const ratePercent = `${(Number(site.commission_rate) * 100).toFixed(2).replace(/\.?0+$/, '')}%`;
  const modeText = !site.commission_enabled ? '本站未开启收益，售价只影响买家看到的价格。'
    : secondLevel
      ? `本站每单产生的收益（${site.commission_mode === 'margin' ? '售价减成本价' : `每单实付的 ${ratePercent}`}）由你和上级代理按上级设定的分成比例分配，“我的收益”已按你的份额计算。`
      : site.commission_mode === 'margin' ? '成本价模式：平台每单只收成本价，售价高出成本价的部分都归你（若买家有邀请返现，返现从这部分扣除）。'
        : `分成比例 ${ratePercent}（即每单实付的 ${ratePercent}）。`;

  return <div className="space-y-4">
    <Alert color="primary" variant="flat" title={modeText} description={site.sales_mode === 'cdk' ? '本站为纯卡密模式，这里只控制套餐目录是否展示。' : '这里的收益是站点分账：客户在本站付款后按分成比例分给你，与卡密进货价无关。“我的收益”按买家不使用优惠码计算，改价后会自动重新试算。'} />
    <div className="flex flex-wrap items-end gap-3">
      <Input size="sm" className="max-w-xs" label="搜索套餐" value={search} onValueChange={setSearch} />
      {canPrice && <>
        <Input size="sm" className="w-32" label="主站价 ×" type="number" step="0.05" min="0.01" value={factor} onValueChange={setFactor} />
        <Button size="sm" variant="flat" isDisabled={busy} onPress={applyFactor}>批量调价</Button>
        <Button size="sm" variant="light" startContent={<RotateCcw size={14} />} isDisabled={busy} onPress={resetAll}>全部恢复主站价</Button>
      </>}
      <div className="ml-auto flex gap-2">
        <Button size="sm" variant="light" isDisabled={busy || !patches.length} onPress={() => { setDraft(items); setPreviews({}); }}>放弃修改</Button>
        <Button size="sm" color="primary" isDisabled={busy || !patches.length} onPress={() => setConfirm(true)}>发布修改{patches.length ? `（${patches.length}）` : ''}</Button>
      </div>
    </div>
    <div className="overflow-x-auto rounded-xl border border-default-200"><table className="w-full min-w-[760px] text-left text-sm">
      <thead className="bg-default-50"><tr><th className="p-3">套餐</th><th className="p-3">上架</th><th className="p-3">我的售价</th><th className="p-3">我的收益</th><th className="p-3">状态</th></tr></thead>
      <tbody>{visible.map((row) => {
        const original = items.find((item) => item.package_id === row.package_id);
        const dirty = original && (!samePrice(original.custom_price, row.custom_price) || original.enabled !== row.enabled);
        const value = Number(effective(row));
        const outOfRange = value < Number(row.min_price) || (row.max_price !== null && value > Number(row.max_price));
        return <tr key={row.package_id} className={`border-t border-default-100 align-top ${dirty ? 'bg-primary-50/40' : ''}`}>
          <td className="p-3"><p className="font-medium">{row.name}</p><p className="text-xs text-default-500">{row.duration} 天 · 主站价 ¥{row.main_price}</p></td>
          <td className="p-3"><Switch size="sm" aria-label={`${row.name}上架`} isSelected={row.enabled} isDisabled={!canToggle || busy} onValueChange={(enabled) => setDraft((rows) => rows.map((item) => item.package_id === row.package_id ? { ...item, enabled } : item))} /></td>
          <td className="w-60 p-3">
            <div className="flex items-center gap-1">
              <Input size="sm" aria-label={`${row.name}售价`} type="number" min="0.01" step="0.01" startContent={<span className="text-xs text-default-400">¥</span>} value={row.custom_price ?? ''} placeholder={row.main_price} isReadOnly={!canPrice || busy} isInvalid={outOfRange} onValueChange={(next) => setPrice(row, next === '' ? null : next)} />
              {canPrice && row.custom_price !== null && <Button isIconOnly size="sm" variant="light" aria-label="恢复主站价" onPress={() => setPrice(row, null)}><RotateCcw size={14} /></Button>}
            </div>
            <p className={`mt-1 text-xs ${outOfRange ? 'text-danger' : 'text-default-400'}`}>{row.custom_price === null ? '沿用主站价 · ' : ''}可设 ¥{row.min_price} – {row.max_price === null ? '不限' : `¥${row.max_price}`}</p>
          </td>
          <td className="p-3"><EarningCell earning={earningOf(row)} salesMode={site.sales_mode} /></td>
          <td className="p-3">{dirty ? <Chip size="sm" color="primary" variant="flat">待发布</Chip> : <Chip size="sm" variant="flat" color={row.available ? 'success' : 'default'}>{row.available ? '在售' : row.unavailable_reason || '不可售'}</Chip>}</td>
        </tr>;
      })}</tbody>
    </table></div>
    {!visible.length && <p className="py-5 text-center text-default-500">{search ? '没有匹配的套餐' : '管理员尚未给本站授权套餐，请联系管理员开通'}</p>}
    {!canPrice && site.sales_mode !== 'cdk' && <p className="text-xs text-default-400">你暂无改价权限，如需调整售价请联系管理员开通。</p>}

    <Modal isOpen={confirm} onClose={() => !busy && setConfirm(false)} isDismissable={!busy} scrollBehavior="inside"><ModalContent><ModalHeader>确认发布 {patches.length} 项修改</ModalHeader><ModalBody>
      <ul className="space-y-2 text-sm">{patches.map((patch) => {
        const row = draft.find((item) => item.package_id === patch.package_id)!;
        const original = items.find((item) => item.package_id === patch.package_id)!;
        const before = original.earning?.without_invite; const after = earningOf(row)?.without_invite;
        return <li key={patch.package_id} className="rounded-lg border border-default-200 p-3">
          <p className="font-medium">{row.name}</p>
          {'enabled' in patch && <p>{patch.enabled ? '上架' : '下架'}</p>}
          {'custom_price' in patch && <p>售价 ¥{Number(effective(original)).toFixed(2)} → ¥{Number(effective(row)).toFixed(2)}{before && after && !after.rejected ? `，你的收益 ¥${before.mine} → ¥${after.mine}` : ''}{after?.rejected ? '（低于成本价，会被拒单）' : ''}</p>}
        </li>;
      })}</ul>
      <p className="text-xs text-default-500">只影响之后的新订单；已下单和已售卡密不受影响。</p>
    </ModalBody><ModalFooter><Button variant="flat" isDisabled={busy} onPress={() => setConfirm(false)}>返回</Button><Button color="primary" isLoading={busy} onPress={async () => { if (await onSave(patches)) setConfirm(false); }}>确认发布</Button></ModalFooter></ModalContent></Modal>
  </div>;
}
