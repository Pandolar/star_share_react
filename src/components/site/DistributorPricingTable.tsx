import React, { useMemo, useState } from 'react';
import { Alert, Button, Chip, Input, Modal, ModalBody, ModalContent, ModalFooter, ModalHeader, Switch } from '@heroui/react';
import type { DistributorSite, SitePackage, SitePackagePatch } from '../../types/site';
import { BatchPriceDialog, PriceDialog } from './DistributorPriceDialogs';
import type { PriceChange } from './DistributorPriceDialogs';
import { estimatedProfit, percent, priceError, samePrice, yen } from './distributorPricing';

interface Props {
  site: DistributorSite;
  items: SitePackage[];
  busy: boolean;
  cdkPrices?: Record<number, number>;
  onSave: (items: SitePackagePatch[]) => Promise<boolean>;
}

function EarningRule({ site }: { site: DistributorSite }) {
  const description = site.sales_mode === 'cdk' ? '纯卡密站点没有在线收益，生成卡密时扣除进货价。'
    : !site.commission_enabled ? '本站未开启在线收益，售价只影响买家支付的金额。'
      : site.commission_mode === 'spread' ? `基础分成比例 ${percent(site.commission_rate)}，用于确定每个商品的基础结算价。单品比例可能不同。最低可售价通常包含 ${yen(site.min_profit_amount ?? '1.00')} 的最低收益（不超过参考价与基础结算价的差额），也受商品限价约束。高于参考价的部分按 ${percent(site.premium_fee_rate ?? '0.15')} 收取溢价服务费。每单预计赚＝我的售价减基础结算价及溢价服务费，再按我的实际份额计算。`
        : '按本站分成设置及我的实际份额试算每单收益。';
  return <Alert color="primary" variant="flat" title="我的收益规则" description={description} />;
}

export default function DistributorPricingTable({ site, items, busy, cdkPrices, onSave }: Props) {
  const [draft, setDraft] = useState(items);
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [editorId, setEditorId] = useState<number>();
  const [batchOpen, setBatchOpen] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const online = site.sales_mode !== 'cdk';
  const canPrice = online && site.permissions.edit_prices === true;
  const canToggle = site.permissions.edit_packages === true;
  const originals = useMemo(() => new Map(items.map((item) => [item.package_id, item])), [items]);
  const visible = useMemo(() => {
    const query = search.trim().toLowerCase();
    return draft.filter((row) => row.allowed && `${row.name} ${row.category}`.toLowerCase().includes(query));
  }, [draft, search]);
  const editor = draft.find((row) => row.package_id === editorId);
  const allEligible = draft.filter((row) => row.allowed && row.enabled);
  const scopes = {
    all: allEligible,
    filtered: visible.filter((row) => row.enabled),
    selected: allEligible.filter((row) => selected.has(row.package_id)),
  };
  const changes = draft.flatMap((row) => {
    const original = originals.get(row.package_id);
    if (!original || !row.allowed) return [];
    const patch: SitePackagePatch = { package_id: row.package_id };
    if (canToggle && row.enabled !== original.enabled) patch.enabled = row.enabled;
    const priceChanged = canPrice && !samePrice(row.custom_price, original.custom_price);
    if (priceChanged) patch.custom_price = row.custom_price;
    if (!priceChanged && patch.enabled === undefined) return [];
    const error = priceChanged || row.enabled
      ? priceError(row, row.custom_price) || (online && row.earning?.without_invite.rejected ? '此售价无法成交。' : '') : '';
    return [{ row, original, patch, priceChanged, error }];
  });
  const invalid = changes.some((change) => change.error);
  const dirtyIds = new Set(changes.map(({ row }) => row.package_id));

  const applyChanges = (prices: PriceChange[]) => {
    const map = new Map(prices.map((change) => [change.id, change]));
    setDraft((rows) => rows.map((row) => {
      const change = map.get(row.package_id);
      return change ? { ...row, custom_price: change.price, earning: change.earning } : row;
    }));
    setEditorId(undefined);
    setBatchOpen(false);
  };

  const toggleSelected = (id: number, checked: boolean) => setSelected((previous) => {
    const next = new Set(previous);
    if (checked) next.add(id); else next.delete(id);
    return next;
  });
  const toggleVisible = (enabled: boolean) => {
    const ids = new Set(visible.map((row) => row.package_id));
    setDraft((rows) => rows.map((row) => ids.has(row.package_id) && row.enabled !== enabled ? { ...row, enabled } : row));
  };
  const publish = async () => {
    if (busy || invalid || !changes.length) return;
    if (await onSave(changes.map(({ patch }) => patch))) setConfirm(false);
  };

  return <div className="space-y-4">
    <EarningRule site={site} />
    <div className="flex flex-wrap items-end gap-2">
      <Input size="sm" className="max-w-xs" label="搜索商品" value={search} onValueChange={setSearch} />
      {canPrice && <Button size="sm" variant="flat" isDisabled={busy || !allEligible.length} onPress={() => setBatchOpen(true)}>批量调价{scopes.selected.length ? `（已选 ${scopes.selected.length}）` : ''}</Button>}
      {canToggle && <>
        <Button size="sm" variant="flat" isDisabled={busy || !visible.some((row) => !row.enabled)} onPress={() => toggleVisible(true)}>上架筛选项</Button>
        <Button size="sm" variant="flat" isDisabled={busy || !visible.some((row) => row.enabled)} onPress={() => toggleVisible(false)}>下架筛选项</Button>
      </>}
      <div className="ml-auto flex gap-2">
        <Button size="sm" variant="light" isDisabled={busy || !changes.length} onPress={() => setDraft(items)}>放弃草稿</Button>
        <Button size="sm" color="primary" isDisabled={busy || invalid || !changes.length} onPress={() => setConfirm(true)}>发布修改{changes.length ? `（${changes.length}）` : ''}</Button>
      </div>
    </div>
    {invalid && <Alert color="danger" title="请先修正以下商品再发布" description={changes.filter((change) => change.error).map(({ row, error }) => `${row.name}：${error}`).join(' ')} />}
    <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
      {visible.map((row) => {
        const cdkPrice = cdkPrices?.[row.package_id];
        const error = online ? priceError(row, row.custom_price) || (row.earning?.without_invite.rejected ? '此售价无法成交。' : '') : '';
        const profit = error ? '—' : estimatedProfit(row.earning);
        return <li key={row.package_id} className="space-y-3 rounded-xl border border-default-200 p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2">
              {canPrice && <input className="mt-1.5 h-4 w-4 shrink-0 accent-primary" type="checkbox" aria-label={`选择 ${row.name}`} checked={row.enabled && selected.has(row.package_id)} disabled={busy || !row.enabled} onChange={(event) => toggleSelected(row.package_id, event.target.checked)} />}
              <div><h2 className="font-medium">{row.name}</h2><p className="text-xs text-default-500">{row.duration} 天</p></div>
            </div>
            <Switch size="sm" aria-label={`${row.name}上架`} isSelected={row.enabled} isDisabled={!canToggle || busy} onValueChange={(enabled) => setDraft((rows) => rows.map((item) => item.package_id === row.package_id ? { ...item, enabled } : item))} />
          </div>
          {online && <>
            <dl className="grid grid-cols-2 gap-2 text-sm tabular-nums">
              <div><dt className="text-default-500">参考价</dt><dd>{yen(row.main_price)}</dd></div>
              <div><dt className="text-default-500">最低可售</dt><dd>{yen(row.min_price)}</dd></div>
              <div><dt className="text-default-500">我的售价</dt><dd className="font-medium">{yen(row.custom_price ?? row.main_price)}</dd><dd className="text-xs text-default-500">{row.custom_price === null ? '跟随参考价' : '固定售价'}</dd></div>
              <div><dt className="text-default-500">每单预计赚</dt><dd className="font-semibold text-primary">{profit}</dd></div>
            </dl>
            {error && <p className="text-xs text-danger">{error}</p>}
          </>}
          {site.sales_mode !== 'online' && <p className="text-sm">卡密进货价 <span className="font-medium">{cdkPrice === undefined ? '未授权' : yen(String(cdkPrice))}</span></p>}
          <div className="flex flex-wrap items-center gap-2">
            {dirtyIds.has(row.package_id)
              ? <Chip size="sm" color="primary" variant="flat">待发布</Chip>
              : <Chip size="sm" color={row.available ? 'success' : 'default'} variant="flat">{row.available ? '在售' : row.unavailable_reason?.replace('主套餐已下架', '商品已停售') || '不可售'}</Chip>}
            {online && <Button size="sm" variant="flat" className="ml-auto" isDisabled={busy} onPress={() => setEditorId(row.package_id)}>{canPrice ? '定价与收益' : '收益明细'}</Button>}
            {cdkPrice !== undefined && site.sales_mode !== 'online' && <Button as="a" size="sm" variant="flat" href={`/distributor/cards?package_id=${row.package_id}`}>卡密进货</Button>}
          </div>
        </li>;
      })}
    </ul>
    {!visible.length && <p className="py-5 text-center text-default-500">{search ? '没有匹配的商品' : '管理员尚未给本站授权商品'}</p>}
    {!canPrice && online && <p className="text-xs text-default-500">当前没有改价权限，如需调整售价请联系管理员。</p>}
    {editor && <PriceDialog siteId={site.id} row={editor} editable={canPrice} onClose={() => setEditorId(undefined)} onApply={(change) => applyChanges([change])} />}
    {batchOpen && <BatchPriceDialog siteId={site.id} scopes={scopes} onClose={() => setBatchOpen(false)} onApply={applyChanges} />}
    <Modal isOpen={confirm} onClose={() => { if (!busy) setConfirm(false); }} isDismissable={!busy} scrollBehavior="inside">
      <ModalContent>
        <ModalHeader>确认发布 {changes.length} 项修改</ModalHeader>
        <ModalBody>
          <ul className="space-y-2 text-sm">
            {changes.map(({ row, original, patch, priceChanged }) => <li key={row.package_id} className="rounded-lg border border-default-200 p-3">
              <p className="font-medium">{row.name}</p>
              {patch.enabled !== undefined && <p>{patch.enabled ? '上架' : '下架'}</p>}
              {priceChanged && <>
                <p>售价 {yen(original.custom_price ?? original.main_price)} → {yen(row.custom_price ?? row.main_price)}（{row.custom_price === null ? '跟随参考价' : '固定售价'}）</p>
                <p>每单预计赚 {estimatedProfit(original.earning)} → {estimatedProfit(row.earning)}</p>
              </>}
            </li>)}
          </ul>
          <p className="text-xs text-default-500">已下单的订单及已生成的卡密不受影响。</p>
        </ModalBody>
        <ModalFooter>
          <Button variant="flat" isDisabled={busy} onPress={() => setConfirm(false)}>返回</Button>
          <Button color="primary" isDisabled={invalid || !changes.length} isLoading={busy} onPress={() => void publish()}>确认发布</Button>
        </ModalFooter>
      </ModalContent>
    </Modal>
  </div>;
}
