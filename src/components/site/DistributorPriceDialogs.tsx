import React, { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Button,
  Checkbox,
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  FieldLabel,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../admin/ui';
import type { PackageEarning, SitePackage, SitePackagePatch } from '../../types/site';
import {
  cents,
  clampedPrice,
  decimal,
  estimatedProfit,
  fetchPriceEstimates,
  fromReference,
  percent,
  priceError,
  quoteError,
  samePrice,
  yen,
} from './distributorPricing';
import type {
  BatchDraft,
  BatchOperation,
  BatchScope,
  PriceDraft,
  QuoteInput,
} from './distributorPricing';

interface Actions {
  siteId: number;
  revision: number;
  locked: boolean;
  onClose: () => void;
  onError: (error: unknown) => string;
  onSave: (items: SitePackagePatch[]) => Promise<string | null>;
}

function EarningDetails({ earning }: { earning: PackageEarning }) {
  if (earning.mode === 'none') {
    return <p className="text-sm text-[var(--a-fg-muted)]">本站未开启收益</p>;
  }
  const quote = earning.quote;
  return (
    <div className="space-y-2 text-sm text-[var(--a-fg)]">
      <p>
        每单预计赚{' '}
        <strong className="text-[var(--a-primary-text)]">{estimatedProfit(earning)}</strong>
      </p>
      {quote && (
        <details className="rounded-lg border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-3">
          <summary className="cursor-pointer text-[var(--a-fg-muted)]">查看收益计算</summary>
          <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-[var(--a-fg-muted)]">
            <dt>单品基础分成比例</dt>
            <dd className="tabular-nums text-[var(--a-fg)]">{percent(quote.rate)}</dd>
            <dt>基础结算价</dt>
            <dd className="tabular-nums text-[var(--a-fg)]">{yen(quote.floor)}</dd>
            <dt>高于参考价的金额</dt>
            <dd className="tabular-nums text-[var(--a-fg)]">{yen(quote.premium_amount)}</dd>
            <dt>溢价服务费（{percent(quote.premium_fee_rate)}）</dt>
            <dd className="tabular-nums text-[var(--a-fg)]">{yen(quote.premium_fee)}</dd>
            {earning.is_second_level_site && (
              <>
                <dt>按份额分账前收益</dt>
                <dd className="tabular-nums text-[var(--a-fg)]">{yen(quote.commission)}</dd>
              </>
            )}
          </dl>
        </details>
      )}
      {earning.is_second_level_site && (
        <p className="text-xs text-[var(--a-fg-muted)]">预计金额已按你的实际份额计算。</p>
      )}
      {earning.with_invite && (
        <p className="text-xs text-[var(--a-fg-muted)]">
          {earning.with_invite.rejected
            ? '有邀请返现时可能无法成交。'
            : `有邀请返现时预计赚 ${yen(earning.with_invite.mine)}。`}
        </p>
      )}
    </div>
  );
}

export function PriceDialog({
  siteId,
  revision,
  row,
  editable,
  targetEnabled,
  locked,
  input,
  onChange,
  onClose,
  onError,
  onSave,
}: Actions & {
  row: SitePackage;
  editable: boolean;
  targetEnabled: boolean;
  input: PriceDraft;
  onChange: (draft: PriceDraft) => void;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<{ price: string | null; earning: PackageEarning }>();
  const { mode, value } = input;
  const target = mode === 'target';
  const price = mode === 'follow' ? null : value;
  const amount = cents(value);
  const validation = target
    ? amount === null || amount < BigInt(0)
      ? '请输入非负、最多两位小数的目标收益。'
      : ''
    : priceError(row, price);
  const change = (nextMode: PriceDraft['mode'], nextValue = '') => {
    if (nextMode === input.mode && nextValue === input.value) return;
    setResult(undefined);
    setError('');
    onChange({ ...input, mode: nextMode, value: nextValue });
  };
  const [retry, setRetry] = useState(0);
  const report = useRef(onError);
  report.current = onError;

  useEffect(() => {
    if (!editable || validation || locked || (target && !targetEnabled)) return;
    let active = true;
    const timer = window.setTimeout(async () => {
      setError('');
      try {
        const inputs: QuoteInput[] = [
          {
            package_id: row.package_id,
            ...(target
              ? { target_profit: decimal(amount!) }
              : { price: price === null ? null : decimal(amount!) }),
          },
        ];
        const item = (await fetchPriceEstimates(siteId, revision, inputs)).get(row.package_id);
        if (!active) return;
        const issue = item?.error || quoteError(row, item?.price ?? null, item?.earning);
        if (issue) setError(issue);
        else if (item?.earning) setResult({ price: item.price, earning: item.earning });
      } catch (caught) {
        if (active) setError(report.current(caught));
      }
    }, 250);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [siteId, revision, row, editable, validation, locked, target, targetEnabled, amount, price, retry]);

  const publish = async () => {
    if (!result || pending || locked || samePrice(row.custom_price, result.price)) return;
    setPending(true);
    setError('');
    try {
      const failure = await onSave([{ package_id: row.package_id, custom_price: result.price }]);
      if (failure) setError(failure);
    } finally {
      setPending(false);
    }
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !pending) onClose();
      }}
    >
      <DialogContent
        size="md"
        hideClose={pending}
        onInteractOutside={(event) => {
          if (pending) event.preventDefault();
        }}
        onEscapeKeyDown={(event) => {
          if (pending) event.preventDefault();
        }}
      >
        <DialogHeader>
          <DialogTitle>
            {row.name} · {editable ? '设置售价' : '收益明细'}
          </DialogTitle>
        </DialogHeader>
        <DialogBody className="space-y-3">
          <p className="text-sm text-[var(--a-fg-muted)]">
            参考价 {yen(row.main_price)} · 可售范围 {yen(row.min_price)} 至{' '}
            {row.max_price === null ? '不限' : yen(row.max_price)}
          </p>
          <p className="text-sm text-[var(--a-fg)]">
            当前售价 <span className="font-medium tabular-nums">{yen(row.custom_price ?? row.main_price)}</span>
          </p>
          {editable && (
            <>
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant={mode === 'follow' ? 'primary' : 'secondary'}
                  aria-pressed={mode === 'follow'}
                  disabled={pending}
                  onClick={() => change('follow')}
                >
                  跟随参考价
                </Button>
                <Button
                  size="sm"
                  variant={mode === 'fixed' ? 'primary' : 'secondary'}
                  aria-pressed={mode === 'fixed'}
                  disabled={pending}
                  onClick={() => change('fixed', row.custom_price ?? row.main_price)}
                >
                  固定售价
                </Button>
                {(targetEnabled || target) && (
                  <Button
                    size="sm"
                    variant={target ? 'primary' : 'secondary'}
                    aria-pressed={target}
                    disabled={pending || !targetEnabled}
                    onClick={() => change('target', target ? value : '')}
                  >
                    按目标收益定价
                  </Button>
                )}
              </div>
              {mode !== 'follow' && (
                <div>
                  <FieldLabel htmlFor="price-dialog-input">
                    {target ? '每单目标收益（元）' : '我的售价（元）'}
                  </FieldLabel>
                  <Input
                    id="price-dialog-input"
                    inputMode="decimal"
                    value={value}
                    disabled={pending}
                    aria-invalid={Boolean(value && validation)}
                    className={value && validation ? 'border-[var(--a-danger)]' : undefined}
                    onChange={(event) => change(mode, event.target.value)}
                  />
                </div>
              )}
              {target && (
                <p className="text-xs text-[var(--a-fg-muted)]">
                  根据你的实际分成，计算达到目标收益的最低售价。
                </p>
              )}
              {!target && (
                <div className="flex flex-wrap gap-2" aria-label="快捷定价">
                  <Button
                    size="xs"
                    variant="secondary"
                    disabled={pending}
                    onClick={() => change('fixed', row.min_price)}
                  >
                    最低价
                  </Button>
                  {row.max_price !== null && (
                    <Button
                      size="xs"
                      variant="secondary"
                      disabled={pending}
                      onClick={() => change('fixed', row.max_price!)}
                    >
                      最高价
                    </Button>
                  )}
                  <Button
                    size="xs"
                    variant="secondary"
                    disabled={pending}
                    onClick={() => change('fixed', fromReference(row, BigInt(2000)))}
                  >
                    参考价 +20%
                  </Button>
                </div>
              )}
              {validation && (mode === 'follow' || value) && (
                <p className="text-sm text-[var(--a-danger)]" role="alert">
                  {validation}
                </p>
              )}
            </>
          )}
          {result ? (
            <>
              <p className="text-sm font-medium text-[var(--a-fg)]">
                {target ? '建议售价' : '试算售价'}{' '}
                <span className="tabular-nums">{yen(result.price ?? row.main_price)}</span>
                {result.price === null && '（跟随参考价）'}
              </p>
              <EarningDetails earning={result.earning} />
              {samePrice(row.custom_price, result.price) && (
                <p className="text-xs text-[var(--a-fg-muted)]">售价及定价方式与当前一致，无需保存。</p>
              )}
            </>
          ) : (
            !editable && row.earning && <EarningDetails earning={row.earning} />
          )}
          {locked && <Alert tone="warning" title="请关闭此窗口并刷新商品后重新试算。草稿已保留。" />}
          {error && <Alert tone="danger" title={error} />}
        </DialogBody>
        <DialogFooter className="max-sm:pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <Button variant="secondary" disabled={pending} onClick={onClose}>
            {editable ? '关闭' : '返回'}
          </Button>
          {editable &&
            (error && !locked ? (
              <Button
                variant="primary"
                onClick={() => {
                  setError('');
                  setResult(undefined);
                  setRetry((n) => n + 1);
                }}
              >
                重新试算
              </Button>
            ) : (
              <Button
                variant="primary"
                disabled={
                  locked ||
                  !result ||
                  Boolean(validation) ||
                  samePrice(row.custom_price, result?.price ?? null)
                }
                loading={pending}
                onClick={() => void publish()}
              >
                {result ? '保存并发布' : validation || locked ? '保存售价' : '正在试算…'}
              </Button>
            ))}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const operations: Record<BatchOperation, string> = {
  follow: '跟随参考价',
  percentUp: '按参考价上浮百分比',
  percentDown: '按参考价下调百分比',
  fixedUp: '按当前售价增加金额',
  fixedDown: '按当前售价减少金额',
  min: '设为最低可售价',
  target: '按目标收益定价',
};

const labels = { normal: '正常', corrected: '超限修正', skipped: '跳过', failed: '失败' };
const styles = {
  normal: 'text-[var(--a-success)]',
  corrected: 'text-[var(--a-warning)]',
  skipped: 'text-[var(--a-fg-muted)]',
  failed: 'text-[var(--a-danger)]',
};

interface Candidate {
  id: number;
  row?: SitePackage;
  requested?: string | null;
  price?: string | null;
  status: keyof typeof labels;
  detail?: string;
  earning?: PackageEarning;
}

export function BatchPriceDialog({
  siteId,
  revision,
  products,
  scopes,
  input,
  targetEnabled,
  locked,
  onChange,
  onClose,
  onError,
  onSave,
}: Actions & {
  products: Map<number, SitePackage>;
  scopes: Record<BatchScope, SitePackage[]>;
  input: BatchDraft;
  targetEnabled: boolean;
  onChange: (draft: BatchDraft) => void;
}) {
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [previewed, setPreviewed] = useState(false);
  const [includeCorrected, setIncludeCorrected] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const { scope, operation, value, ids } = input;
  const target = operation === 'target';
  const usesPercent = operation === 'percentUp' || operation === 'percentDown';
  const needsInput = target || usesPercent || operation === 'fixedUp' || operation === 'fixedDown';
  const offset = cents(value);
  const ready =
    ids.length > 0 &&
    (!target || targetEnabled) &&
    (!needsInput || (offset !== null && (target ? offset >= BigInt(0) : offset > BigInt(0))));

  const preview = async () => {
    if (!ready || pending || locked) return;
    setPending(true);
    setError('');
    const quotes: QuoteInput[] = [];
    const rows: Candidate[] = ids.map((id) => {
      const row = products.get(id);
      if (!row || !row.allowed || !row.enabled) {
        return { id, row, status: 'skipped', detail: '商品已下架或不再授权。' };
      }
      if (target) {
        quotes.push({ package_id: id, target_profit: decimal(offset!) });
        return { id, row, status: 'normal' };
      }
      let requested: string | null = null;
      if (operation === 'min') requested = row.min_price;
      if (usesPercent) requested = fromReference(row, operation === 'percentUp' ? offset! : -offset!);
      if (operation === 'fixedUp' || operation === 'fixedDown') {
        const base = cents(row.custom_price ?? row.main_price)!;
        requested = decimal(operation === 'fixedUp' ? base + offset! : base - offset!);
      }
      const limit = priceError(row, requested);
      const price = limit ? clampedPrice(row, requested) : requested;
      const invalid = priceError(row, price);
      if (invalid) return { id, row, requested, status: 'failed', detail: invalid };
      if (samePrice(row.custom_price, price)) {
        return {
          id,
          row,
          requested,
          price,
          status: 'skipped',
          detail: limit ? '按限价修正后，售价及定价方式不变。' : '售价及定价方式不变。',
        };
      }
      quotes.push({ package_id: id, price });
      return { id, row, requested, price, status: limit ? 'corrected' : 'normal', detail: limit || undefined };
    });
    if (quotes.length > 100) {
      setError('每次最多试算 100 项，请缩小筛选或选择范围，或切换调整范围。');
      setPending(false);
      return;
    }
    try {
      if (quotes.length) {
        const results = await fetchPriceEstimates(siteId, revision, quotes);
        for (const entry of rows) {
          if (entry.status !== 'normal' && entry.status !== 'corrected') continue;
          const item = results.get(entry.id);
          const issue = item?.error || quoteError(entry.row!, item?.price ?? null, item?.earning);
          if (issue) {
            entry.status = 'failed';
            entry.detail = issue;
          } else if (item?.earning) {
            entry.price = item.price;
            entry.earning = item.earning;
            if (samePrice(entry.row!.custom_price, item.price)) {
              entry.status = 'skipped';
              entry.detail = '售价及定价方式不变。';
            }
          }
        }
      }
    } catch (caught) {
      const failure = onError(caught);
      setError(failure);
      for (const entry of rows) {
        if (entry.status === 'normal' || entry.status === 'corrected') {
          entry.status = 'failed';
          entry.detail = failure;
        }
      }
    } finally {
      setCandidates(rows);
      setIncludeCorrected(false);
      setPreviewed(true);
      setPending(false);
    }
  };

  const patches = candidates.flatMap((entry) =>
    (entry.status === 'normal' || (includeCorrected && entry.status === 'corrected')) &&
    entry.price !== undefined
      ? [{ package_id: entry.id, custom_price: entry.price }]
      : [],
  );

  const publish = async () => {
    if (!patches.length || pending || locked) return;
    setPending(true);
    setError('');
    try {
      const failure = await onSave(patches);
      if (failure) setError(`本次未发布：${failure}`);
    } finally {
      setPending(false);
    }
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !pending) onClose();
      }}
    >
      <DialogContent
        size="lg"
        hideClose={pending}
        onInteractOutside={(event) => {
          if (pending) event.preventDefault();
        }}
        onEscapeKeyDown={(event) => {
          if (pending) event.preventDefault();
        }}
      >
        <DialogHeader>
          <DialogTitle>批量调价{previewed && '预览'}</DialogTitle>
        </DialogHeader>
        <DialogBody className="space-y-4">
          {!previewed ? (
            <>
              <div>
                <FieldLabel>调整范围</FieldLabel>
                <Select
                  value={scope}
                  disabled={pending}
                  onValueChange={(next) => {
                    if (!next) return;
                    const nextScope = next as BatchScope;
                    onChange({
                      ...input,
                      scope: nextScope,
                      ids: scopes[nextScope].map((row) => row.package_id),
                    });
                  }}
                >
                  <SelectTrigger aria-label="调整范围">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="selected">{`已选择（${scopes.selected.length}）`}</SelectItem>
                    <SelectItem value="filtered">{`当前筛选（${scopes.filtered.length}）`}</SelectItem>
                    <SelectItem value="all">{`全部授权且上架（${scopes.all.length}）`}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <FieldLabel>调价方式</FieldLabel>
                <Select
                  value={operation}
                  disabled={pending}
                  onValueChange={(next) => {
                    if (!next) return;
                    onChange({ ...input, operation: next as BatchOperation, value: '' });
                  }}
                >
                  <SelectTrigger aria-label="调价方式">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(operations)
                      .filter(([key]) => key !== 'target' || targetEnabled || target)
                      .map(([key, label]) => (
                        <SelectItem key={key} value={key}>
                          {label}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>
              {needsInput && (
                <div>
                  <FieldLabel htmlFor="batch-price-input">
                    {target
                      ? '每单目标收益（元）'
                      : usesPercent
                        ? '调整百分比（%）'
                        : '调整金额（元）'}
                  </FieldLabel>
                  <Input
                    id="batch-price-input"
                    inputMode="decimal"
                    disabled={pending}
                    value={value}
                    onChange={(event) => onChange({ ...input, value: event.target.value })}
                  />
                  <p className="mt-1 text-xs text-[var(--a-fg-subtle)]">
                    {target ? '请输入非负金额，最多两位小数。' : '请输入正数，最多两位小数。'}
                  </p>
                </div>
              )}
              <p className="text-sm text-[var(--a-fg-muted)]">
                草稿范围：{ids.length} 项。仅发布仍获授权且已上架的商品；每次最多试算 100 项。
                {target && '建议售价按无邀请返现时的实际分成反推。'}
              </p>
            </>
          ) : (
            <>
              <p className="text-sm text-[var(--a-fg)]">
                {Object.entries(labels)
                  .map(
                    ([key, label]) =>
                      `${label} ${candidates.filter((entry) => entry.status === key).length} 项`,
                  )
                  .join(' · ')}
              </p>
              {candidates.some((row) => row.status === 'corrected') && (
                <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-[var(--a-fg)]">
                  <Checkbox
                    checked={includeCorrected}
                    disabled={pending}
                    onCheckedChange={(checked) => setIncludeCorrected(checked === true)}
                  />
                  <span>同时发布按限价修正的商品（默认只发布正常项）</span>
                </label>
              )}
              <ul className="space-y-2 text-sm">
                {candidates.map(({ id, row, requested, price, status, detail, earning }) => (
                  <li
                    key={id}
                    className="space-y-1 rounded-lg border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-3"
                  >
                    <p className="font-medium text-[var(--a-fg)]">
                      {row?.name ?? `商品 #${id}`} ·{' '}
                      <span className={styles[status]}>{labels[status]}</span>
                    </p>
                    {row && price !== undefined && (
                      <p className="tabular-nums text-[var(--a-fg-muted)]">
                        售价 {yen(row.custom_price ?? row.main_price)} →{' '}
                        {yen(price ?? row.main_price)}（
                        {price === null ? '跟随参考价' : '固定售价'}）
                      </p>
                    )}
                    {status === 'corrected' && row && (
                      <p className="text-[var(--a-warning)]">
                        原计划售价 {yen(requested ?? row.main_price)}，已按限价修正。
                      </p>
                    )}
                    {detail && <p className={styles[status]}>{detail}</p>}
                    {earning && (
                      <p className="tabular-nums text-[var(--a-fg-muted)]">
                        每单预计赚 {estimatedProfit(row?.earning)} → {estimatedProfit(earning)}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            </>
          )}
          {locked && <Alert tone="warning" title="请关闭此窗口并刷新商品后重新预览。草稿已保留。" />}
          {error && <Alert tone="danger" title={error} />}
        </DialogBody>
        <DialogFooter className="max-sm:pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <Button variant="secondary" disabled={pending} onClick={onClose}>
            关闭
          </Button>
          {previewed ? (
            <>
              <Button
                variant="ghost"
                disabled={pending}
                onClick={() => {
                  setPreviewed(false);
                  setError('');
                }}
              >
                返回调整
              </Button>
              <Button
                variant="primary"
                disabled={locked || !patches.length}
                loading={pending}
                onClick={() => void publish()}
              >
                发布 {patches.length} 项
              </Button>
            </>
          ) : (
            <Button
              variant="primary"
              disabled={locked || !ready}
              loading={pending}
              onClick={() => void preview()}
            >
              预览调价
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
