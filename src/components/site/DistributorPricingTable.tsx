import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Badge,
  Button,
  Checkbox,
  FieldLabel,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
} from '../../admin/ui';
import type { DistributorSite, SitePackage, SitePackagePatch } from '../../types/site';
import { BatchPriceDialog, PriceDialog } from './DistributorPriceDialogs';
import {
  estimatedProfit,
  percent,
  priceError,
  readPricingDraft,
  storePricingDraft,
  yen,
} from './distributorPricing';
import type { BatchDraft, BatchScope, PriceDraft, PricingDraft } from './distributorPricing';

interface Props {
  site: DistributorSite;
  items: SitePackage[];
  busy: boolean;
  locked: boolean;
  draftKey: string;
  refresh: number;
  cdkPrices: Record<number, number>;
  onError: (error: unknown) => string;
  onSave: (items: SitePackagePatch[]) => Promise<number | string>;
}

type Filter = 'all' | 'available' | 'disabled' | 'unavailable';
const filters: Record<Filter, string> = {
  all: '全部',
  available: '在售',
  disabled: '已下架',
  unavailable: '已上架但不可售',
};

function EarningRule({ site }: { site: DistributorSite }) {
  const description =
    site.sales_mode === 'cdk'
      ? '纯卡密站点没有在线收益，生成卡密时扣除进货价。'
      : !site.commission_enabled
        ? '本站未开启在线收益，售价只影响买家支付的金额。'
        : site.commission_mode === 'spread'
          ? `基础分成比例 ${percent(site.commission_rate)}，用于确定每个商品的基础结算价。单品比例可能不同。最低可售价通常包含 ${yen(site.min_profit_amount ?? '1.00')} 的最低收益（不超过参考价与基础结算价的差额），也受商品限价约束。高于参考价的部分按 ${percent(site.premium_fee_rate ?? '0.15')} 收取溢价服务费。每单预计赚＝我的售价减基础结算价及溢价服务费，再按我的实际份额计算。`
          : '按本站分成设置及我的实际份额试算每单收益。';

  return (
    <details className="rounded-lg border border-[var(--a-border)] bg-[var(--a-surface-subtle)] px-3 py-2 text-sm">
      <summary className="cursor-pointer font-medium text-[var(--a-fg)]">我的收益规则</summary>
      <p className="mt-2 leading-relaxed text-[var(--a-fg-muted)]">{description}</p>
    </details>
  );
}

export default function DistributorPricingTable({
  site,
  items,
  busy,
  locked,
  draftKey,
  refresh,
  cdkPrices,
  onError,
  onSave,
}: Props) {
  const [draft, setDraft] = useState(() => readPricingDraft(draftKey, site.revision));
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [activeEditor, setActiveEditor] = useState<number | 'batch'>();
  const [statusError, setStatusError] = useState('');

  const online = site.sales_mode !== 'cdk';
  const canPrice = online && site.permissions.edit_prices === true;
  const canToggle = site.permissions.edit_packages === true;
  const targetEnabled =
    site.kind === 'agent' &&
    site.commission_enabled &&
    site.rule_version === 2 &&
    site.commission_mode === 'spread';
  const frozen = busy || locked;
  const products = useMemo(() => new Map(items.map((item) => [item.package_id, item])), [items]);
  const statusIds = Object.keys(draft.status);
  const dirty = statusIds.length > 0 || Boolean(draft.editor);
  const staleStatus = statusIds.length > 0 && draft.revision !== site.revision;

  const updateDraft = (next: PricingDraft) => {
    storePricingDraft(draftKey, next);
    setDraft(next);
  };

  useEffect(() => {
    if (!dirty && !busy) return;
    const protect = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', protect);
    return () => window.removeEventListener('beforeunload', protect);
  }, [dirty, busy]);

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    return items.filter(
      (row) =>
        row.allowed &&
        `${row.name} ${row.category}`.toLowerCase().includes(term) &&
        (filter === 'all' ||
          (filter === 'available' && row.available) ||
          (filter === 'disabled' && !row.enabled) ||
          (filter === 'unavailable' && row.enabled && !row.available)),
    );
  }, [items, search, filter]);

  const allEligible = items.filter(
    (row) => row.allowed && row.enabled && draft.status[row.package_id] !== false,
  );
  const scopes = {
    all: allEligible,
    filtered: visible.filter((row) => row.enabled && draft.status[row.package_id] !== false),
    selected: allEligible.filter((row) => selected.has(row.package_id)),
  };

  const statusChanges = statusIds.flatMap((id) => {
    const row = products.get(Number(id));
    const enabled = draft.status[Number(id)];
    return canToggle && row?.allowed && row.enabled !== enabled ? [{ row, enabled }] : [];
  });

  const statusIssues = statusChanges.flatMap(({ row, enabled }) =>
    !enabled
      ? []
      : [
          priceError(row, row.custom_price) ||
            (online && row.earning?.without_invite.rejected ? '此售价无法成交。' : ''),
        ]
          .filter(Boolean)
          .map((issue) => `${row.name}：${issue}`),
  );

  const missingStatuses = statusIds.filter((id) => !products.get(Number(id))?.allowed).length;

  const changeStatus = (rows: SitePackage[], enabled: boolean) => {
    const status = { ...draft.status };
    for (const row of rows) {
      if (row.enabled === enabled) delete status[row.package_id];
      else status[row.package_id] = enabled;
    }
    updateDraft({ ...draft, revision: site.revision, status });
    setStatusError('');
  };

  const saveStatuses = async () => {
    if (frozen || staleStatus || statusIssues.length || !statusChanges.length) return;
    setStatusError('');
    const result = await onSave(
      statusChanges.map(({ row, enabled }) => ({ package_id: row.package_id, enabled })),
    );
    if (typeof result === 'string') setStatusError(result);
    else updateDraft({ ...draft, revision: result, status: {} });
  };

  const toggleSelected = (id: number, checked: boolean) =>
    setSelected((previous) => {
      const next = new Set(previous);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });

  const openSingle = (row: SitePackage) => {
    if (
      canPrice &&
      draft.editor &&
      (draft.editor.kind !== 'single' || draft.editor.packageId !== row.package_id)
    ) {
      return;
    }
    setActiveEditor(row.package_id);
  };

  const openBatch = () => {
    if (!draft.editor) {
      const scope: BatchScope = scopes.selected.length
        ? 'selected'
        : scopes.filtered.length
          ? 'filtered'
          : 'all';
      updateDraft({
        ...draft,
        editor: {
          kind: 'batch',
          scope,
          operation: 'follow',
          value: '',
          ids: scopes[scope].map((row) => row.package_id),
        },
      });
    }
    setActiveEditor('batch');
  };

  const editorRow = typeof activeEditor === 'number' ? products.get(activeEditor) : undefined;
  const priceInput: PriceDraft | undefined =
    editorRow &&
    (draft.editor?.kind === 'single' && draft.editor.packageId === editorRow.package_id
      ? draft.editor
      : {
          kind: 'single',
          packageId: editorRow.package_id,
          mode: editorRow.custom_price === null ? 'follow' : 'fixed',
          value: editorRow.custom_price ?? '',
        });
  const batchInput =
    activeEditor === 'batch' && draft.editor?.kind === 'batch' ? draft.editor : undefined;
  const editPrice = (editor: PriceDraft | BatchDraft) => updateDraft({ ...draft, editor });

  const savePrice = async (patches: SitePackagePatch[]) => {
    const result = await onSave(patches);
    if (typeof result === 'string') return result;
    // Our own pricing write does not replace any pending status changes.
    updateDraft({
      ...draft,
      revision: staleStatus ? draft.revision : result,
      editor: undefined,
    });
    setActiveEditor(undefined);
    return null;
  };

  const actions = {
    siteId: site.id,
    revision: site.revision,
    locked: frozen,
    onError,
    onSave: savePrice,
    onClose: () => setActiveEditor(undefined),
  };
  const draftRow = draft.editor?.kind === 'single' ? products.get(draft.editor.packageId) : undefined;

  return (
    <div className="space-y-4">
      <EarningRule site={site} />

      <div className="flex flex-wrap items-end gap-2.5">
        <div className="w-full sm:max-w-xs">
          <FieldLabel htmlFor="distributor-pricing-search">搜索商品</FieldLabel>
          <Input
            id="distributor-pricing-search"
            type="search"
            placeholder="输入商品名称或分类…"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>

        <div className="w-full sm:w-44">
          <FieldLabel>销售状态</FieldLabel>
          <Select
            value={filter}
            onValueChange={(value) => {
              if (value) setFilter(value as Filter);
            }}
          >
            <SelectTrigger aria-label="销售状态">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Object.entries(filters).map(([key, label]) => (
                <SelectItem key={key} value={key}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {canPrice && (
          <Button
            size="sm"
            variant="secondary"
            disabled={frozen || Boolean(draft.editor) || !allEligible.length}
            onClick={openBatch}
          >
            批量调价{scopes.selected.length ? `（已选 ${scopes.selected.length}）` : ''}
          </Button>
        )}

        {canToggle && (
          <>
            <Button
              size="sm"
              variant="secondary"
              disabled={
                frozen ||
                staleStatus ||
                !visible.some((row) => !(draft.status[row.package_id] ?? row.enabled))
              }
              onClick={() => changeStatus(visible, true)}
            >
              上架筛选项
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={
                frozen ||
                staleStatus ||
                !visible.some((row) => draft.status[row.package_id] ?? row.enabled)
              }
              onClick={() => changeStatus(visible, false)}
            >
              下架筛选项
            </Button>
          </>
        )}
      </div>

      {draft.editor && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-2.5 text-sm text-[var(--a-fg)]">
          <span>
            {draft.editor.kind === 'batch'
              ? '批量调价草稿'
              : `${draftRow?.name ?? '商品已取消授权'} · 定价草稿`}
          </span>
          <Button
            size="xs"
            variant="secondary"
            disabled={
              frozen || !canPrice || (draft.editor.kind === 'single' && !draftRow?.allowed)
            }
            onClick={() =>
              setActiveEditor(draft.editor?.kind === 'batch' ? 'batch' : draftRow?.package_id)
            }
          >
            继续编辑
          </Button>
          <Button
            size="xs"
            variant="ghost"
            disabled={busy}
            onClick={() => {
              updateDraft({ ...draft, editor: undefined });
              setActiveEditor(undefined);
            }}
          >
            放弃调价草稿
          </Button>
        </div>
      )}

      {staleStatus && (
        <Alert tone="warning" title="站点已有新版本，上下架草稿已保留">
          <p>请核对卡片中的当前状态和待发布状态，再确认使用这份草稿。</p>
          <div className="mt-2">
            <Button
              size="xs"
              variant="outline"
              disabled={frozen || !canToggle}
              onClick={() => updateDraft({ ...draft, revision: site.revision })}
            >
              已核对，保留草稿
            </Button>
          </div>
        </Alert>
      )}

      {statusIssues.length > 0 && (
        <Alert tone="danger" title="请先修正商品售价再上架">
          {statusIssues.join(' ')}
        </Alert>
      )}

      {statusError && <Alert tone="danger" title={statusError} />}

      <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {visible.map((row) => {
          const draftStatus = draft.status[row.package_id];
          const cdkPrice = cdkPrices[row.package_id];
          const issue = online
            ? priceError(row, row.custom_price) ||
              (row.earning?.without_invite.rejected ? '此售价无法成交。' : '')
            : '';
          const status = row.available
            ? '在售'
            : !row.enabled
              ? '已下架'
              : row.unavailable_reason?.replace('主套餐已下架', '商品已停售') || '不可售';

          return (
            <li
              key={row.package_id}
              className="space-y-2.5 rounded-xl border border-[var(--a-border)] bg-[var(--a-surface)] p-3.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2.5">
                  {canPrice && (
                    <Checkbox
                      className="mt-0.5"
                      aria-label={`选择 ${row.name}`}
                      checked={selected.has(row.package_id)}
                      disabled={frozen || (!row.enabled && !selected.has(row.package_id))}
                      onCheckedChange={(checked) =>
                        toggleSelected(row.package_id, checked === true)
                      }
                    />
                  )}
                  <div>
                    <h3 className="font-medium text-[var(--a-fg)]">{row.name}</h3>
                    <p className="text-xs text-[var(--a-fg-muted)]">{row.duration} 天</p>
                  </div>
                </div>
                <Switch
                  aria-label={`${row.name}上架`}
                  checked={draftStatus ?? row.enabled}
                  disabled={!canToggle || frozen || staleStatus}
                  onCheckedChange={(enabled) => changeStatus([row], enabled)}
                />
              </div>

              {online && (
                <dl className="grid grid-cols-2 gap-2 text-sm tabular-nums">
                  <div>
                    <dt className="text-[var(--a-fg-muted)]">我的售价</dt>
                    <dd className="font-medium text-[var(--a-fg)]">
                      {yen(row.custom_price ?? row.main_price)}
                    </dd>
                    <dd className="text-xs text-[var(--a-fg-muted)]">
                      {row.custom_price === null ? '跟随参考价' : '固定售价'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[var(--a-fg-muted)]">每单预计赚</dt>
                    <dd className="font-semibold text-[var(--a-primary-text)]">
                      {issue ? '—' : estimatedProfit(row.earning)}
                    </dd>
                  </div>
                </dl>
              )}

              {issue && <p className="text-xs text-[var(--a-danger)]">{issue}</p>}

              {site.sales_mode !== 'online' && (
                <p className="text-sm text-[var(--a-fg)]">
                  卡密进货价{' '}
                  <span className="font-medium tabular-nums">
                    {cdkPrice === undefined ? '未授权' : yen(String(cdkPrice))}
                  </span>
                </p>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <Badge tone={row.available ? 'success' : 'neutral'}>{status}</Badge>
                {draftStatus !== undefined && (
                  <Badge tone="warning">{draftStatus ? '待上架' : '待下架'}</Badge>
                )}
                {online && (
                  <Button
                    size="xs"
                    variant="secondary"
                    className="ml-auto"
                    disabled={
                      frozen ||
                      (canPrice && Boolean(draft.editor) && draftRow?.package_id !== row.package_id)
                    }
                    onClick={() => openSingle(row)}
                  >
                    {canPrice ? '定价与收益' : '收益明细'}
                  </Button>
                )}
                {cdkPrice !== undefined && site.sales_mode !== 'online' && (
                  <Button asChild size="xs" variant="secondary">
                    <a href={`/distributor/cards?package_id=${row.package_id}`}>卡密进货</a>
                  </Button>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      {!visible.length && (
        <p className="py-5 text-center text-sm text-[var(--a-fg-muted)]">
          {search || filter !== 'all' ? '没有匹配的商品' : '管理员尚未给本站授权商品'}
        </p>
      )}

      {!canPrice && online && (
        <p className="text-xs text-[var(--a-fg-muted)]">
          当前没有改价权限，如需调整售价请联系管理员。
        </p>
      )}

      {statusIds.length > 0 && (
        <div className="sticky bottom-0 z-10 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--a-border)] bg-[var(--a-surface)] p-3 shadow-[var(--a-shadow-float)] max-sm:pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <p className="text-sm text-[var(--a-fg)]">
            {statusChanges.length} 项上下架待发布
            {missingStatuses > 0 && ` · ${missingStatuses} 项已取消授权`}
          </p>
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={() => {
                updateDraft({ ...draft, status: {} });
                setStatusError('');
              }}
            >
              放弃上下架草稿
            </Button>
            <Button
              size="sm"
              variant="primary"
              disabled={frozen || staleStatus || Boolean(statusIssues.length) || !statusChanges.length}
              loading={busy}
              onClick={() => void saveStatuses()}
            >
              保存上下架
            </Button>
          </div>
        </div>
      )}

      {editorRow && priceInput && (
        <PriceDialog
          key={`${site.revision}:${refresh}`}
          {...actions}
          row={editorRow}
          input={priceInput}
          editable={canPrice}
          targetEnabled={targetEnabled && editorRow.category !== 'reset'}
          onChange={editPrice}
        />
      )}

      {batchInput && canPrice && (
        <BatchPriceDialog
          key={`${site.revision}:${refresh}`}
          {...actions}
          input={batchInput}
          products={products}
          scopes={scopes}
          targetEnabled={targetEnabled}
          onChange={editPrice}
        />
      )}
    </div>
  );
}
