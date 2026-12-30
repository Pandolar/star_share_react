import React, { useEffect, useState } from 'react';
import { useLocation, useOutletContext, useSearchParams } from 'react-router-dom';
import dayjs from 'dayjs';
import { X } from 'lucide-react';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  VeynodeLoadingLine,
} from '../../admin/ui';
import { ErrorState, FormField } from '../../admin/components';
import { DataTablePagination } from '../../admin/components/data/DataTablePagination';
import distributorApi from '../../services/distributorApi';
import type {
  DistributorCdk,
  DistributorCdkStats,
  DistributorGenerateResponse,
  DistributorInfo,
} from '../../services/distributorApi';
import { siteData } from '../../services/siteApi';
import { showToast } from '../../components/Toast';
import { copyToClipboard } from '../../utils/weChatUtils';

const PAGE_SIZE = 10;
const statusLabels = { unused: '未使用', used: '已使用', disabled: '已停用' };
const statusTones = { unused: 'success', used: 'neutral', disabled: 'danger' } as const;
const dateTime = (value: string) => dayjs(value).format('YYYY-MM-DD HH:mm');
const csvCell = (value: string) =>
  `"${(/^[=+@\-\t\r\n]/.test(value) ? `'${value}` : value).replace(/"/g, '""')}"`;

function download(content: string, filename: string, mime: string) {
  const url = URL.createObjectURL(new Blob([content], { type: `${mime};charset=utf-8` }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function DistributorCdksPage() {
  const [params, setParams] = useSearchParams();
  const owner = useOutletContext<DistributorInfo | null>();
  const { state } = useLocation();
  const batch = (params.get('batch_id') || '').trim();
  const generated = (state as { generatedCdkBatch?: DistributorGenerateResponse } | null)
    ?.generatedCdkBatch;
  const domain = owner?.primary_domain || '';
  const redeemUrl = domain ? `https://${domain}/redeem` : '/redeem';
  const setBatch = (id: string) =>
    setParams((current) => {
      const next = new URLSearchParams(current);
      if (id.trim()) next.set('batch_id', id.trim());
      else next.delete('batch_id');
      return next;
    });
  return (
    <Inventory
      key={`${owner?.id ?? ''}:${batch}`}
      batch={batch}
      setBatch={setBatch}
      redeemUrl={redeemUrl}
      generated={generated?.batch_id === batch ? generated : undefined}
    />
  );
}

function Inventory({
  batch,
  setBatch,
  redeemUrl,
  generated,
}: {
  batch: string;
  setBatch: (batch: string) => void;
  redeemUrl: string;
  generated?: DistributorGenerateResponse;
}) {
  const [batchInput, setBatchInput] = useState(batch);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<DistributorCdk['status'] | 'all'>('all');
  const [page, setPage] = useState(1);
  const [revision, refresh] = useState(0);
  const [statsRevision, refreshStats] = useState(0);
  const [stats, setStats] = useState<DistributorCdkStats | null>(null);
  const [statsError, setStatsError] = useState('');
  const [rows, setRows] = useState<DistributorCdk[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [delivery, setDelivery] = useState<'copy' | 'txt' | 'csv' | null>(null);

  useEffect(() => {
    let active = true;
    setStats(null);
    setStatsError('');
    distributorApi
      .getCdkStats(batch || undefined)
      .then((result) => {
        if (active) setStats(siteData(result));
      })
      .catch((err) => {
        if (active) setStatsError(err instanceof Error ? err.message : '卡密统计加载失败');
      });
    return () => {
      active = false;
    };
  }, [batch, statsRevision]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    distributorApi
      .getCdks({
        current_page: page,
        page_size: PAGE_SIZE,
        batch_id: batch || undefined,
        querystring: search || undefined,
        status: status === 'all' ? undefined : status,
      })
      .then((result) => {
        const data = siteData(result);
        if (!active) return;
        const count = result.total ?? 0;
        const lastPage = Math.max(1, Math.ceil(count / PAGE_SIZE));
        if (page > lastPage) setPage(lastPage);
        setRows(data);
        setTotal(count);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : '卡密列表加载失败');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [batch, search, status, page, revision]);

  const copy = async (text: string) => {
    const copied = await copyToClipboard(text);
    if (copied) showToast('卡密已复制', 'success');
    else showToast('复制失败，请手动选择卡密或下载批次文件', 'error');
  };

  const deliver = async (format: NonNullable<typeof delivery>) => {
    if (!batch || delivery) return;
    setDelivery(format);
    try {
      let count = 0;
      const fetchCodes = async () => {
        const codes = siteData(await distributorApi.getCdkDelivery(batch));
        count = codes.length;
        return codes;
      };
      if (
        format === 'copy' &&
        window.isSecureContext &&
        typeof ClipboardItem !== 'undefined' &&
        navigator.clipboard?.write
      ) {
        let fetchedCodes: string[] = [];
        const content = fetchCodes().then((codes) => {
          if (!codes.length) throw new Error('该批次没有可交付卡密');
          fetchedCodes = codes;
          return new Blob([codes.join('\n')], { type: 'text/plain' });
        });
        try {
          await navigator.clipboard.write([new ClipboardItem({ 'text/plain': content })]);
        } catch {
          await content;
          const copied = await copyToClipboard(fetchedCodes.join('\n'));
          if (!copied) throw new Error('交付失败，请重试或下载文件');
        }
      } else {
        const codes = await fetchCodes();
        if (!codes.length) throw new Error('该批次没有可交付卡密');
        if (format === 'copy') {
          const copied = await copyToClipboard(codes.join('\n'));
          if (!copied) throw new Error('交付失败，请重试或下载文件');
        }
        if (format === 'txt') download(codes.join('\n') + '\n', `cdk-${batch}.txt`, 'text/plain');
        if (format === 'csv')
          download(
            `\uFEFF卡密,兑换地址\r\n${codes
              .map((code) => `${csvCell(code)},${csvCell(redeemUrl)}`)
              .join('\r\n')}`,
            `cdk-${batch}.csv`,
            'text/csv',
          );
      }
      showToast(`${format === 'copy' ? '已复制' : '已下载'}本批次 ${count} 个可交付卡密`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '交付失败，请重试或下载文件', 'error');
    } finally {
      setDelivery(null);
      refreshStats((value) => value + 1);
    }
  };

  return (
    <section className="min-w-0 space-y-5">
      <header>
        <h1 className="text-[21px] font-bold tracking-[-0.015em] text-[var(--a-fg)]">我的卡密</h1>
        <p className="mt-1 text-sm text-[var(--a-fg-muted)]">
          卡密交付给客户后，请引导客户到{' '}
          <a
            href={redeemUrl}
            className="font-medium text-[var(--a-primary-text)] underline underline-offset-2"
          >
            兑换页
          </a>{' '}
          使用。
        </p>
      </header>

      {generated && (
        <Alert
          tone="success"
          title={generated.replayed ? '已找回原生成批次' : '卡密已生成，下面是本次批次'}
        >
          {`${generated.count} 张 · 本次扣款 ¥${generated.total_cost.toFixed(2)} · 扣款后余额 ¥${generated.balance_after.toFixed(2)}`}
        </Alert>
      )}

      <Card>
        <CardContent className="space-y-4">
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              setBatch(batchInput);
            }}
          >
            <FormField label="批次号（精确匹配）" className="min-w-52 flex-1">
              <Input
                value={batchInput}
                maxLength={64}
                onChange={(event) => setBatchInput(event.target.value)}
                placeholder="输入完整批次号"
              />
            </FormField>
            <Button type="submit" variant="primary" disabled={!batchInput.trim() || !!delivery}>
              查看批次
            </Button>
            {batch && (
              <Button variant="secondary" disabled={!!delivery} onClick={() => setBatch('')}>
                全部批次
              </Button>
            )}
          </form>

          <h2 className="break-all text-[15px] font-semibold text-[var(--a-fg)]">
            {batch ? `批次 ${batch}` : '全部卡密统计'}
          </h2>

          {statsError ? (
            <ErrorState message={statsError} onRetry={() => refreshStats((value) => value + 1)} />
          ) : stats ? (
            <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-5">
              {(
                [
                  ['总数', stats.total],
                  ['可交付', stats.deliverable],
                  ['已使用', stats.used],
                  ['已过期', stats.expired],
                  ['已停用', stats.total - stats.used - stats.unused],
                ] as const
              ).map(([label, value]) => (
                <div
                  key={label}
                  className="rounded-lg border border-[var(--a-border)] bg-[var(--a-surface-subtle)] px-3 py-2.5"
                >
                  <dt className="text-xs text-[var(--a-fg-muted)]">{label}</dt>
                  <dd className="mt-0.5 text-lg font-bold tabular-nums text-[var(--a-fg)]">
                    {value}
                  </dd>
                </div>
              ))}
            </dl>
          ) : (
            <VeynodeLoadingLine label="正在统计卡密" />
          )}

          {batch && (
            <div className="space-y-3 border-t border-[var(--a-border)] pt-3">
              <p className="text-sm text-[var(--a-fg-muted)]">
                交付包含本批次所有未使用、未过期的可用卡密，不受下方搜索、状态及分页影响。
              </p>
              <div className="flex flex-wrap gap-2">
                {(['copy', 'txt', 'csv'] as const).map((format) => (
                  <Button
                    key={format}
                    variant={format === 'copy' ? 'primary' : 'secondary'}
                    disabled={!!delivery || !stats?.deliverable}
                    loading={delivery === format}
                    onClick={() => void deliver(format)}
                  >
                    {format === 'copy' ? '复制本批次可用卡密' : `下载 ${format.toUpperCase()}`}
                  </Button>
                ))}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <Card className="overflow-hidden">
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[15px] font-semibold text-[var(--a-fg)]">卡密列表</h2>
            <span className="text-sm tabular-nums text-[var(--a-fg-muted)]">共 {total} 条</span>
          </div>

          <form
            className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_12rem_auto] sm:items-end"
            onSubmit={(event) => {
              event.preventDefault();
              setSearch(searchInput.trim());
              setPage(1);
              refresh((value) => value + 1);
            }}
          >
            <FormField label="搜索卡密、批次或备注">
              <Input
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                placeholder="输入关键词"
                endIcon={
                  searchInput ? (
                    <button
                      type="button"
                      aria-label="清空搜索"
                      onClick={() => {
                        setSearchInput('');
                        setSearch('');
                        setPage(1);
                      }}
                      className="inline-flex h-5 w-5 items-center justify-center rounded text-[var(--a-fg-subtle)] hover:text-[var(--a-fg)]"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  ) : undefined
                }
              />
            </FormField>

            <FormField label="卡密状态">
              <Select
                value={status}
                onValueChange={(value) => {
                  setStatus((value as typeof status) || 'all');
                  setPage(1);
                }}
              >
                <SelectTrigger aria-label="卡密状态">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">全部状态</SelectItem>
                  <SelectItem value="unused">未使用（含已过期）</SelectItem>
                  <SelectItem value="used">已使用</SelectItem>
                  <SelectItem value="disabled">已停用</SelectItem>
                </SelectContent>
              </Select>
            </FormField>

            <Button type="submit" variant="secondary">
              查询
            </Button>
          </form>

          {error ? (
            <ErrorState message={error} onRetry={() => refresh((value) => value + 1)} />
          ) : loading ? (
            <div className="py-4">
              <VeynodeLoadingLine label="加载卡密中" />
            </div>
          ) : !rows.length ? (
            <p className="text-sm text-[var(--a-fg-muted)]">没有符合条件的卡密</p>
          ) : (
            <ul className="divide-y divide-[var(--a-border)]">
              {rows.map((row) => {
                const expired =
                  row.status === 'unused' &&
                  !!row.expires_at &&
                  dayjs(row.expires_at).isBefore(dayjs());
                const deliverable =
                  row.status === 'unused' &&
                  !expired &&
                  (row.use_count ?? 0) === 0 &&
                  (row.max_uses ?? 1) > 0;
                return (
                  <li
                    key={row.id}
                    className="grid min-w-0 gap-2 py-3 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_auto] md:items-center"
                  >
                    <div className="min-w-0">
                      <code className="select-all break-all font-mono text-sm text-[var(--a-fg)]">
                        {row.cdk}
                      </code>
                      <p className="mt-0.5 text-xs text-[var(--a-fg-muted)]">
                        {row.package_name || `套餐 #${row.package_id}`} · 使用 {row.use_count ?? 0}/
                        {row.max_uses ?? 1}
                      </p>
                    </div>
                    <div>
                      <Badge tone={expired ? 'warning' : statusTones[row.status]}>
                        {expired ? '已过期' : statusLabels[row.status]}
                      </Badge>
                      <p className="mt-1 text-xs text-[var(--a-fg-muted)]">
                        {row.expires_at ? `有效至 ${dateTime(row.expires_at)}` : '永不过期'}
                      </p>
                    </div>
                    <div className="min-w-0 text-xs text-[var(--a-fg-muted)]">
                      {row.batch_id &&
                        (batch ? (
                          <span className="break-all">批次 {row.batch_id}</span>
                        ) : (
                          <button
                            type="button"
                            className="break-all text-left font-medium text-[var(--a-primary-text)] underline underline-offset-2"
                            onClick={() => setBatch(row.batch_id!)}
                          >
                            批次 {row.batch_id}
                          </button>
                        ))}
                      {row.created_at && <p>创建于 {dateTime(row.created_at)}</p>}
                    </div>
                    {deliverable && (
                      <Button
                        className="justify-self-start"
                        variant="secondary"
                        size="xs"
                        onClick={() => void copy(row.cdk)}
                      >
                        复制卡密
                      </Button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
        {total > PAGE_SIZE && (
          <DataTablePagination
            page={page}
            pageSize={PAGE_SIZE}
            totalCount={total}
            pageSizeOptions={[PAGE_SIZE]}
            loading={loading}
            onPageChange={setPage}
          />
        )}
      </Card>
    </section>
  );
}
