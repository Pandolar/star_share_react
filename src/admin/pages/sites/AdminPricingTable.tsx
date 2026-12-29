import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import { Search } from 'lucide-react';
import siteApi from '../../../services/siteApi';
import type { DistributorSite, SitePackage, SitePackagePatch } from '../../../types/site';
import { DataTable, FormField, type AdminColumnMeta } from '../../components';
import {
  Alert,
  Badge,
  Button,
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Switch,
} from '../../ui';
import {
  AdminLiveQuote,
  AdminQuoteResult,
  AdminRateInput,
  percent,
  useAdminPriceReview,
} from './adminSiteHelpers';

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
const overrideLabel = (row: SitePackage) =>
  row.commission_rate_override == null ? '继承站点' : percent(row.commission_rate_override);

export const AdminPricingTable: React.FC<Props> = ({
  site,
  items,
  canManage,
  canFinancial,
  busy,
  onSave,
}) => {
  const [draft, setDraft] = useState(items);
  const [search, setSearch] = useState('');
  const [confirm, setConfirm] = useState(false);
  const review = useAdminPriceReview();

  useEffect(() => {
    setDraft(items);
  }, [items]);

  const visible = useMemo(
    () =>
      draft.filter((row) =>
        `${row.name} ${row.category}`.toLowerCase().includes(search.trim().toLowerCase()),
      ),
    [draft, search],
  );

  const originals = useMemo(() => new Map(items.map((row) => [row.package_id, row])), [items]);

  const patches = useMemo<SitePackagePatch[]>(() => {
    const list: SitePackagePatch[] = [];
    for (const row of draft) {
      const original = originals.get(row.package_id);
      if (!original || original === row) continue;
      const patch: SitePackagePatch = { package_id: row.package_id };
      for (const field of [
        'allowed',
        'enabled',
        'custom_price',
        'max_price',
        'commission_rate_override',
      ] as const) {
        if (row[field] !== original[field]) Object.assign(patch, { [field]: row[field] });
      }
      if (limit(row) !== limit(original)) patch.min_price = limit(row);
      if (Object.keys(patch).length > 1) list.push(patch);
    }
    return list;
  }, [draft, originals]);

  const change = useCallback(
    (id: number, patch: Partial<SitePackage>) =>
      setDraft((rows) => rows.map((row) => (row.package_id === id ? { ...row, ...patch } : row))),
    [],
  );

  const bulk = (patch: Partial<SitePackage>, onlyAllowed = true) =>
    setDraft((rows) =>
      rows.map((row) =>
        visible.some((item) => item.package_id === row.package_id) &&
        (!onlyAllowed || row.allowed) &&
        Number(row.main_price) > 0
          ? { ...row, ...patch }
          : row,
      ),
    );

  const spread =
    site.commission_enabled && site.commission_mode === 'spread' && site.sales_mode !== 'cdk';
  const readOnly =
    !canFinancial || busy || site.sales_mode === 'cdk' || (site.commission_enabled && !spread);

  const columns = useMemo<ColumnDef<SitePackage, unknown>[]>(
    () => [
      {
        id: 'package',
        header: '套餐',
        size: 210,
        enableHiding: false,
        cell: ({ row }) => (
          <div>
            <p className="font-medium text-[var(--a-fg)]">{row.original.name}</p>
            <p className="mt-0.5 text-xs tabular-nums text-[var(--a-fg-muted)]">
              #{row.original.package_id} · {row.original.duration} 天 · 主站 ¥
              {row.original.main_price}
            </p>
          </div>
        ),
      },
      {
        id: 'allowed',
        header: '授权',
        size: 76,
        meta: { align: 'center' } as AdminColumnMeta,
        cell: ({ row }) => (
          <div className="flex justify-center">
            <Switch
              aria-label={`${row.original.name}授权`}
              checked={row.original.allowed}
              disabled={!canManage || busy || Number(row.original.main_price) <= 0}
              onCheckedChange={(allowed) =>
                change(row.original.package_id, {
                  allowed,
                  enabled: allowed ? row.original.enabled : false,
                })
              }
            />
          </div>
        ),
      },
      {
        id: 'enabled',
        header: '上架',
        size: 76,
        meta: { align: 'center' } as AdminColumnMeta,
        cell: ({ row }) => (
          <div className="flex justify-center">
            <Switch
              aria-label={`${row.original.name}上架`}
              checked={row.original.enabled}
              disabled={
                !canManage || busy || !row.original.allowed || Number(row.original.main_price) <= 0
              }
              onCheckedChange={(enabled) => change(row.original.package_id, { enabled })}
            />
          </div>
        ),
      },
      {
        id: 'custom_price',
        header: '本站售价',
        size: 170,
        meta: { align: 'right' } as AdminColumnMeta,
        cell: ({ row }) => (
          <div className="w-40 ml-auto">
            <Input
              aria-label={`${row.original.name}售价`}
              type="number"
              min="0.01"
              step="0.01"
              startIcon={<span className="text-xs text-[var(--a-fg-muted)]">¥</span>}
              className="text-right tabular-nums"
              value={row.original.custom_price ?? ''}
              placeholder={`跟随 ${row.original.main_price}`}
              readOnly={readOnly}
              onChange={(e) =>
                change(row.original.package_id, { custom_price: e.target.value || null })
              }
            />
          </div>
        ),
      },
      {
        id: 'rules',
        header: '单品规则',
        size: 210,
        cell: ({ row }) => {
          const item = row.original;
          return (
            <div className="w-48">
              <details className="space-y-2">
                <summary className="cursor-pointer select-none text-xs font-medium text-[var(--a-primary-text)]">
                  特殊规则 · {item.quote ? overrideLabel(item) : '价格边界'}
                </summary>
                <div className="mt-2 space-y-2">
                  {item.quote && (
                    <AdminRateInput
                      label="单品基础分成"
                      value={item.commission_rate_override ?? null}
                      inherit={site.commission_rate}
                      readOnly={readOnly}
                      onChange={(commission_rate_override) =>
                        change(item.package_id, { commission_rate_override })
                      }
                    />
                  )}
                  <FormField label={item.quote ? '额外下限' : '最低售价'}>
                    <Input
                      type="number"
                      min="0"
                      step="0.01"
                      className="text-right tabular-nums"
                      value={item.quote && limit(item) === '0.01' ? '' : limit(item)}
                      placeholder="自动计算"
                      readOnly={readOnly}
                      onChange={(e) =>
                        change(item.package_id, { extra_min_price: e.target.value || '0.01' })
                      }
                    />
                  </FormField>
                  <FormField label="最高售价">
                    <Input
                      type="number"
                      step="0.01"
                      className="text-right tabular-nums"
                      value={item.max_price ?? ''}
                      placeholder="不限"
                      readOnly={readOnly}
                      onChange={(e) =>
                        change(item.package_id, { max_price: e.target.value || null })
                      }
                    />
                  </FormField>
                </div>
              </details>
              <p className="mt-1 text-right text-xs tabular-nums text-[var(--a-fg-muted)]">
                {Number(limit(item)) > 0.01 && `额外下限 ¥${limit(item)} · `}
                {item.max_price ? `最高 ¥${item.max_price}` : '不限最高价'}
              </p>
            </div>
          );
        },
      },
      {
        id: 'quote',
        header: spread ? '每单分账试算' : '在线销售',
        size: 220,
        cell: ({ row }) => {
          const item = row.original;
          const original = originals.get(item.package_id);
          const recalculate =
            original &&
            (effective(item) !== effective(original) ||
              item.commission_rate_override !== original.commission_rate_override ||
              limit(item) !== limit(original) ||
              item.max_price !== original.max_price);

          return (
            <div className="max-w-[230px] text-xs text-[var(--a-fg-muted)]">
              {item.quote ? (
                recalculate ? (
                  <AdminLiveQuote
                    main_price={item.main_price}
                    price={effective(item)}
                    rate={item.commission_rate_override ?? site.commission_rate}
                    min_profit_amount={site.min_profit_amount ?? '1.00'}
                    premium_fee_rate={site.premium_fee_rate ?? '0.15'}
                    extra_min_price={limit(item)}
                    max_price={item.max_price}
                  />
                ) : (
                  <AdminQuoteResult quote={item.quote} />
                )
              ) : site.commission_enabled && !spread && site.sales_mode !== 'cdk' ? (
                '旧规则，迁移后可调价'
              ) : (
                '不参与在线分账'
              )}
            </div>
          );
        },
      },
    ],
    [busy, canManage, change, originals, readOnly, site, spread],
  );

  return (
    <div className="space-y-4">
      {spread && (
        <Alert
          tone="info"
          title={`基础分成 ${percent(site.commission_rate)} · 最低收益 ¥${site.min_profit_amount} · 超额服务费率 ${percent(site.premium_fee_rate ?? '0.15')}`}
        >
          单品比例留空时继承站点设置。额外下限只能提高最低可售价，留空恢复自动计算。售价留空则跟随参考价。
        </Alert>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <div className="w-60">
          <Input
            aria-label="搜索套餐"
            placeholder="搜索套餐名称或分类"
            startIcon={<Search className="h-3.5 w-3.5" />}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <Button
          size="sm"
          variant="secondary"
          disabled={!canManage || busy || site.sales_mode === 'cdk'}
          onClick={() => bulk({ enabled: true })}
        >
          开启筛选结果
        </Button>
        <Button
          size="sm"
          variant="ghost"
          disabled={!canManage || busy}
          onClick={() => bulk({ enabled: false })}
        >
          关闭筛选结果
        </Button>
        <Button
          size="sm"
          variant="ghost"
          disabled={!canManage || busy}
          onClick={() => bulk({ allowed: true }, false)}
        >
          授权筛选结果
        </Button>

        <div className="ml-auto flex flex-wrap items-center gap-2">
          {patches.length > 0 && <Badge tone="primary">有 {patches.length} 个套餐待发布</Badge>}
          <Button
            size="sm"
            variant="ghost"
            disabled={busy || !patches.length}
            onClick={() => setDraft(items)}
          >
            放弃修改
          </Button>
          <Button
            size="sm"
            variant="primary"
            disabled={busy || !patches.length}
            onClick={() => {
              review.start(() => siteApi.previewSitePackages(site.id, site.revision, patches));
              setConfirm(true);
            }}
          >
            发布修改{patches.length ? `（${patches.length}）` : ''}
          </Button>
        </div>
      </div>

      {spread && (
        <p className="text-xs text-[var(--a-fg-muted)]">
          试算随当前草稿更新；发布后才会改变新订单的分账。
        </p>
      )}

      <div className="overflow-hidden rounded-xl border border-[var(--a-border)]">
        <DataTable
          columns={columns}
          data={visible}
          heightMode="auto"
          maxHeight="560px"
          emptyTitle={search.trim() ? '没有匹配的套餐' : '还没有可配置的套餐'}
          getRowId={(row) => String(row.package_id)}
        />
      </div>

      <Dialog open={confirm} onOpenChange={(open) => !busy && !open && setConfirm(false)}>
        <DialogContent size="lg">
          <DialogHeader>
            <DialogTitle>确认发布 {patches.length} 项修改</DialogTitle>
          </DialogHeader>
          <DialogBody className="space-y-4 text-sm">
            <p className="font-medium text-[var(--a-fg)]">
              {site.name} · {site.domains.join('、') || '无域名'}
            </p>
            {review.content}
            <ul className="space-y-2 text-xs">
              {patches.map((patch) => {
                const row = draft.find((item) => item.package_id === patch.package_id)!;
                const original = items.find((item) => item.package_id === patch.package_id)!;
                const changes: string[] = [];
                if ('allowed' in patch) changes.push(patch.allowed ? '授权' : '取消授权');
                if ('enabled' in patch) changes.push(patch.enabled ? '上架' : '下架');
                if ('custom_price' in patch) {
                  changes.push(`售价 ¥${money(effective(original))} → ¥${money(effective(row))}`);
                }
                if ('min_price' in patch) {
                  changes.push(
                    `${row.quote ? '额外下限' : '最低售价'} ¥${money(limit(original))} → ¥${money(
                      limit(row),
                    )}`,
                  );
                }
                if ('max_price' in patch) {
                  changes.push(
                    `最高售价 ${
                      original.max_price === null ? '不限' : `¥${money(original.max_price)}`
                    } → ${row.max_price === null ? '不限' : `¥${money(row.max_price)}`}`,
                  );
                }
                if ('commission_rate_override' in patch) {
                  changes.push(
                    `单品基础分成 ${overrideLabel(original)} → ${overrideLabel(row)}`,
                  );
                }
                return (
                  <li
                    key={patch.package_id}
                    className="rounded-lg border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-3"
                  >
                    <p className="font-medium text-[var(--a-fg)]">{row.name}</p>
                    <p className="mt-0.5 text-[var(--a-fg-muted)]">{changes.join('，')}</p>
                  </li>
                );
              })}
            </ul>
            <p className="text-xs text-[var(--a-fg-muted)]">
              只影响之后的新订单；已下单、已售卡密和有效期内的订阅不受影响。
            </p>
          </DialogBody>
          <DialogFooter>
            <Button variant="ghost" disabled={busy} onClick={() => setConfirm(false)}>
              返回
            </Button>
            <Button
              variant="primary"
              loading={busy}
              disabled={busy || !patches.length || review.blocked}
              onClick={async () => {
                if (!busy && (await onSave(patches, review.token))) setConfirm(false);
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
