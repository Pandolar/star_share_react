import React, { useEffect, useRef, useState } from 'react';
import { Alert, Button, Input, Modal, ModalBody, ModalContent, ModalFooter, ModalHeader, Select, SelectItem } from '@heroui/react';
import type { PackageEarning, SitePackage } from '../../types/site';
import { cents, clampedPrice, decimal, estimatedProfit, fetchPriceEstimate, fromReference, percent, priceError, samePrice, yen } from './distributorPricing';

export interface PriceChange {
  id: number;
  price: string | null;
  earning: PackageEarning;
}

const sheetClasses = {
  base: 'max-sm:mx-0 max-sm:my-0 max-sm:max-h-[85dvh] max-sm:rounded-b-none max-sm:rounded-t-2xl',
  footer: 'flex-wrap max-sm:pb-[max(1rem,env(safe-area-inset-bottom))]',
};

function EarningDetails({ earning }: { earning: PackageEarning }) {
  if (earning.mode === 'none') return <p className="text-sm text-default-500">本站未开启收益</p>;
  const quote = earning.quote;
  return <div className="space-y-1 text-sm">
    <p>每单预计赚 <strong className="text-primary">{estimatedProfit(earning)}</strong></p>
    {quote && <dl className="grid grid-cols-2 gap-x-3 gap-y-1 rounded-lg bg-default-100 p-3 text-default-600">
      <dt>单品基础分成比例</dt><dd>{percent(quote.rate)}</dd>
      <dt>基础结算价</dt><dd>{yen(quote.floor)}</dd>
      <dt>高于参考价的金额</dt><dd>{yen(quote.premium_amount)}</dd>
      <dt>溢价服务费（{percent(quote.premium_fee_rate)}）</dt><dd>{yen(quote.premium_fee)}</dd>
      {earning.is_second_level_site && <><dt>分成前收益</dt><dd>{yen(quote.commission)}</dd></>}
    </dl>}
    {earning.is_second_level_site && <p className="text-xs text-default-500">预计金额已按你的实际份额计算。</p>}
    {earning.with_invite && <p className="text-xs text-default-500">{earning.with_invite.rejected ? '有邀请返现时可能无法成交。' : `有邀请返现时预计赚 ${yen(earning.with_invite.mine)}。`}</p>}
  </div>;
}

export function PriceDialog({ siteId, row, editable, onClose, onApply }: {
  siteId: number;
  row: SitePackage;
  editable: boolean;
  onClose: () => void;
  onApply: (change: PriceChange) => void;
}) {
  const [price, setPrice] = useState(row.custom_price);
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState<{ price: string | null; retry: number; earning?: PackageEarning; error?: string }>();
  const estimateRun = useRef(0);
  const validation = priceError(row, price);
  const current = result && result.price === price && result.retry === retry ? result : undefined;
  const changed = !samePrice(row.custom_price, price);

  useEffect(() => {
    if (validation || !editable) return;
    const run = ++estimateRun.current;
    const timer = setTimeout(async () => {
      try {
        const earning = await fetchPriceEstimate(siteId, row, price);
        if (run === estimateRun.current) setResult({ price, retry, earning });
      } catch (error) {
        if (run === estimateRun.current) setResult({ price, retry, error: error instanceof Error ? error.message : '试算失败' });
      }
    }, 250);
    return () => { estimateRun.current += 1; clearTimeout(timer); };
  }, [editable, price, retry, row, siteId, validation]);

  const choosePrice = (value: string | null) => {
    if (value === price) return;
    estimateRun.current += 1;
    setResult(undefined);
    setPrice(value);
  };
  const earning = editable ? current?.earning : row.earning;
  return <Modal isOpen onClose={onClose} placement="bottom" scrollBehavior="inside" classNames={sheetClasses}>
    <ModalContent>
      <ModalHeader>{row.name} · {editable ? '设置售价' : '收益明细'}</ModalHeader>
      <ModalBody>
        <dl className="grid grid-cols-2 gap-1 text-sm">
          <dt>参考价</dt><dd>{yen(row.main_price)}</dd>
          <dt>最低可售</dt><dd>{yen(row.min_price)}</dd>
          <dt>最高可售</dt><dd>{row.max_price === null ? '不限' : yen(row.max_price)}</dd>
          {!editable && <><dt>我的售价</dt><dd>{yen(row.custom_price ?? row.main_price)}</dd></>}
        </dl>
        {editable && <>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant={price === null ? 'solid' : 'flat'} aria-pressed={price === null} onPress={() => choosePrice(null)}>跟随参考价</Button>
            <Button size="sm" variant={price !== null ? 'solid' : 'flat'} aria-pressed={price !== null} onPress={() => choosePrice(price ?? row.main_price)}>固定售价</Button>
          </div>
          {price === null ? <p className="text-sm">我的售价 {yen(row.main_price)}，随参考价变化。</p> :
            <Input label="我的售价（元）" inputMode="decimal" value={price} onValueChange={choosePrice} isInvalid={Boolean(validation)} />}
          <div className="flex flex-wrap gap-2" aria-label="快捷定价">
            <Button size="sm" variant="flat" onPress={() => choosePrice(row.min_price)}>最低价</Button>
            {row.max_price !== null && <Button size="sm" variant="flat" onPress={() => choosePrice(row.max_price)}>最高价</Button>}
            <Button size="sm" variant="flat" onPress={() => choosePrice(fromReference(row, BigInt(2000)))}>参考价 +20%</Button>
          </div>
        </>}
        {validation ? <p className="text-sm text-danger" role="alert">{validation}</p> : earning ? <EarningDetails earning={earning} /> : editable && (
          current?.error ? <Alert color="danger" title={current.error} endContent={<Button size="sm" variant="flat" onPress={() => setRetry(retry + 1)}>重试</Button>} />
            : <p className="text-sm text-default-500" role="status">正在试算收益…</p>
        )}
      </ModalBody>
      <ModalFooter>
        <Button variant="flat" onPress={onClose}>{editable ? '取消' : '关闭'}</Button>
        {editable && <Button color="primary" isDisabled={!changed || Boolean(validation) || !current?.earning} onPress={() => {
          if (changed && !validation && current?.earning) {
            onApply({ id: row.package_id, price: price === null ? null : decimal(cents(price)!), earning: current.earning });
          }
        }}>加入待发布修改</Button>}
      </ModalFooter>
    </ModalContent>
  </Modal>;
}

type Scope = 'selected' | 'filtered' | 'all';
type Operation = 'follow' | 'percentUp' | 'percentDown' | 'fixedUp' | 'fixedDown' | 'min';
const operations: Record<Operation, string> = {
  follow: '跟随参考价', percentUp: '按参考价上浮百分比', percentDown: '按参考价下调百分比',
  fixedUp: '按当前售价增加金额', fixedDown: '按当前售价减少金额', min: '设为最低可售价',
};

interface Candidate {
  row: SitePackage;
  requested: string | null;
  price: string | null;
  error: string;
  blocked: boolean;
  estimateError?: string;
  earning?: PackageEarning;
}

export function BatchPriceDialog({ siteId, scopes, onClose, onApply }: {
  siteId: number;
  scopes: Record<Scope, SitePackage[]>;
  onClose: () => void;
  onApply: (changes: PriceChange[]) => void;
}) {
  const [scope, setScope] = useState<Scope>(scopes.selected.length ? 'selected' : 'filtered');
  const [operation, setOperation] = useState<Operation>('follow');
  const [value, setValue] = useState('');
  const [candidates, setCandidates] = useState<Candidate[] | null>(null);
  const [pendingCount, setPendingCount] = useState<number | null>(null);
  const generation = useRef(0);
  useEffect(() => () => { generation.current += 1; }, []);
  const usesPercent = operation === 'percentUp' || operation === 'percentDown';
  const needsInput = usesPercent || operation === 'fixedUp' || operation === 'fixedDown';
  const offset = cents(value);
  const ready = scopes[scope].length > 0 && (!needsInput || (offset !== null && offset > BigInt(0)));
  const preview = async () => {
    if (!ready) return;
    const run = ++generation.current;
    const rows: Candidate[] = [];
    for (const row of scopes[scope]) {
      let requested: string | null = null;
      if (operation === 'min') requested = row.min_price;
      if (usesPercent) requested = fromReference(row, operation === 'percentUp' ? offset! : -offset!);
      if (operation === 'fixedUp' || operation === 'fixedDown') {
        const base = cents(row.custom_price ?? row.main_price)!;
        requested = decimal(operation === 'fixedUp' ? base + offset! : base - offset!);
      }
      const error = priceError(row, requested);
      if (!error && samePrice(requested, row.custom_price)) continue;
      const price = error ? clampedPrice(row, requested) : requested;
      const blocked = Boolean(priceError(row, price));
      rows.push({ row, requested, price, error, blocked });
    }
    setPendingCount(rows.length);
    let next = 0;
    await Promise.all(Array.from({ length: Math.min(rows.length, 6) }, async () => {
      while (run === generation.current && next < rows.length) {
        const candidate = rows[next++];
        if (candidate.blocked) continue;
        try {
          candidate.earning = await fetchPriceEstimate(siteId, candidate.row, candidate.price);
        } catch (error) {
          candidate.estimateError = error instanceof Error ? error.message : '试算失败';
        }
      }
    }));
    if (run === generation.current) {
      setCandidates(rows);
      setPendingCount(null);
    }
  };

  const valid = candidates?.filter((entry) => !entry.error && entry.earning) ?? [];
  const canClampAll = candidates?.length && candidates.every((entry) => entry.earning);
  const apply = (entries: Candidate[]) => {
    if (pendingCount !== null) return;
    const changes = entries.flatMap(({ row, price, earning }) => earning && !samePrice(row.custom_price, price)
      ? [{ id: row.package_id, price, earning }] : []);
    if (changes.length) onApply(changes);
  };
  const canApplyClamped = canClampAll && candidates?.some(({ row, price }) => !samePrice(row.custom_price, price));
  const hasInvalid = candidates?.some((entry) => entry.error || entry.estimateError);

  return <Modal isOpen onClose={onClose} placement="bottom" size="2xl" scrollBehavior="inside" classNames={sheetClasses}>
    <ModalContent>
      <ModalHeader>批量调价{candidates && '预览'}</ModalHeader>
      <ModalBody>
        {pendingCount !== null ? <p className="text-sm text-default-500" role="status">正在试算 {pendingCount} 项收益…</p> : candidates === null ? <>
          <Select label="调整范围" selectedKeys={[scope]} onChange={(event) => { if (event.target.value) setScope(event.target.value as Scope); }}>
            <SelectItem key="selected">{`已选择（${scopes.selected.length}）`}</SelectItem>
            <SelectItem key="filtered">{`当前筛选（${scopes.filtered.length}）`}</SelectItem>
            <SelectItem key="all">{`全部授权且上架（${scopes.all.length}）`}</SelectItem>
          </Select>
          <Select label="调价方式" selectedKeys={[operation]} onChange={(event) => { if (event.target.value) setOperation(event.target.value as Operation); }}>
            {Object.entries(operations).map(([key, label]) => <SelectItem key={key}>{label}</SelectItem>)}
          </Select>
          {needsInput && <Input label={usesPercent ? '调整百分比（%）' : '调整金额（元）'} inputMode="decimal" value={value} onValueChange={setValue} description="请输入正数，最多两位小数。" />}
          <p className="text-sm text-default-500">仅调整授权且上架的商品。确认预览后会加入待发布修改。</p>
        </> : candidates.length ? <ul className="space-y-2 text-sm">
            {candidates.map(({ row, requested, price, earning, error, blocked, estimateError }) => <li key={row.package_id} className="rounded-lg border border-default-200 p-3">
              <p className="font-medium">{row.name}</p>
              <p>售价 {yen(row.custom_price ?? row.main_price)} → {yen(requested ?? row.main_price)}（{requested === null ? '跟随参考价' : '固定售价'}）</p>
              {error && <p className="text-warning-700">{error}{!blocked && ` 调整至边界后为固定售价 ${yen(price!)}`}</p>}
              {estimateError ? <p className="text-danger">{estimateError}</p> : earning && <p>每单预计赚 {estimatedProfit(row.earning)} → {estimatedProfit(earning)}{error && '（按边界售价）'}</p>}
            </li>)}
          </ul> : <p className="text-sm text-default-500">所选商品的售价和定价方式没有变化。</p>}
      </ModalBody>
      <ModalFooter>
        <Button variant="flat" onPress={onClose}>取消</Button>
        {pendingCount === null && (candidates === null ? <Button color="primary" isDisabled={!ready} onPress={() => void preview()}>预览调价</Button> : <>
          <Button variant="light" onPress={() => setCandidates(null)}>返回调整</Button>
          <Button color="primary" isDisabled={!valid.length} onPress={() => apply(valid)}>{hasInvalid ? `仅应用有效项（${valid.length}）` : '应用到待发布修改'}</Button>
          {hasInvalid && <Button color="warning" isDisabled={!canApplyClamped} onPress={() => { if (candidates && canApplyClamped) apply(candidates); }}>按边界调整后全部应用</Button>}
        </>)}
      </ModalFooter>
    </ModalContent>
  </Modal>;
}
