import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef, OnChangeFn, RowSelectionState } from '@tanstack/react-table';
import { Copy, Download, RefreshCw, RotateCcw, Search, X } from 'lucide-react';
import adminApiService from '../../../services/adminApi';
import type { InvoiceQueryParams, InvoiceRecord, InvoiceTarget } from '../../../types/admin';
import { useAdminAuth } from '../../../contexts/AdminAuthContext';
import { DataTable, FilterBar, PageHeader, RowActions, type AdminColumnMeta } from '../../components';
import {
  adminToast,
  Alert,
  Badge,
  Button,
  ConfirmDialog,
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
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
  Textarea,
  type BadgeProps,
  type ButtonProps,
  type ConfirmRequest,
} from '../../ui';

const STATUS_LABELS: Record<string, string> = {
  awaiting_payment: '待支付',
  pending_issue: '待开票',
  processing: '开票中',
  on_hold: '暂缓开票',
  issued: '已开票',
  cancelled: '已取消',
  payment_exception: '异常到账',
};

const INVOICE_ACTIONS: Record<
  InvoiceTarget,
  {
    label: string;
    buttonVariant: ButtonProps['variant'];
    from: string[];
    hint: string;
  }
> = {
  processing: {
    label: '开始开票',
    buttonVariant: 'primary',
    from: ['pending_issue'],
    hint: '确认将这些申请移入开票中？',
  },
  issued: {
    label: '标记已开票',
    buttonVariant: 'primary',
    from: ['processing'],
    hint: '请确认财务已实际开具发票。标记后不可撤回。',
  },
  on_hold: {
    label: '暂缓开票',
    buttonVariant: 'warningSoft',
    from: ['pending_issue', 'processing'],
    hint: '保留申请，移出开票队列，需手动恢复。已交给财务的资料请另行通知暂停。',
  },
  pending_issue: {
    label: '恢复开票',
    buttonVariant: 'secondary',
    from: ['on_hold'],
    hint: '恢复后回到待开票队列，不会直接开始开票。',
  },
  cancelled: {
    label: '取消开票',
    buttonVariant: 'dangerSoft',
    from: ['pending_issue', 'processing', 'on_hold'],
    hint: '取消后不可恢复。如只需延期，请选择暂缓开票。',
  },
};

const TARGETS = Object.keys(INVOICE_ACTIONS) as InvoiceTarget[];

const canTransition = (row: InvoiceRecord, target: InvoiceTarget) =>
  row.order_status === 'paid' &&
  !row.invoice_issued_at &&
  INVOICE_ACTIONS[target].from.includes(row.invoice_status);

const HOLD_REASONS = ['用户要求延期开票', '等待用户确认', '开票资料需要核实', '管理员误操作'];

const parseCsvRows = (text: string): string[][] => {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const source = text.replace(/^\uFEFF/, '');

  for (let index = 0; index < source.length; index += 1) {
    const character = source[index];
    if (quoted) {
      if (character === '"' && source[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else if (character === '"') {
        quoted = false;
      } else {
        cell += character;
      }
    } else if (character === '"') {
      quoted = true;
    } else if (character === ',') {
      row.push(cell);
      cell = '';
    } else if (character === '\r' || character === '\n') {
      if (character === '\r' && source[index + 1] === '\n') index += 1;
      row.push(cell);
      if (row.some((value) => value !== '')) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += character;
    }
  }
  if (cell || row.length) {
    row.push(cell);
    if (row.some((value) => value !== '')) rows.push(row);
  }
  return rows;
};

const invoiceSummaryFromCsv = (csv: string): string => {
  const [headers = [], ...records] = parseCsvRows(csv);
  const titleIndex = headers.indexOf('发票抬头');
  const taxNumberIndex = headers.indexOf('税号');
  const amountIndex = headers.indexOf('实付金额');
  const emailIndex = headers.indexOf('邮箱');
  if ([titleIndex, taxNumberIndex, amountIndex, emailIndex].some((index) => index < 0)) return '';
  return records
    .map(
      (record) =>
        `抬头：${record[titleIndex] || '-'}，税号：${record[taxNumberIndex] || '-'}，金额：${
          record[amountIndex] || '-'
        }，邮箱：${record[emailIndex] || '-'}`,
    )
    .join('\n');
};

function invoiceStatusTone(status: InvoiceRecord['invoice_status']): BadgeProps['tone'] {
  if (status === 'issued') return 'success';
  if (status === 'payment_exception') return 'danger';
  if (['awaiting_payment', 'pending_issue', 'processing', 'on_hold'].includes(status)) {
    return 'warning';
  }
  return 'neutral';
}

function sumPaidAmount(records: InvoiceRecord[]): string {
  const cents = records.reduce((sum, row) => sum + Math.round(Number(row.paid_amount || 0) * 100), 0);
  return (cents / 100).toFixed(2);
}

const InvoicesManagePage: React.FC = () => {
  const queryClient = useQueryClient();
  const { can } = useAdminAuth();
  const canUpdate = can('invoice.update');
  const canExport = can('invoice.export');

  const [queryInput, setQueryInput] = useState('');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('pending_issue');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  // Cross-page selected records map
  const [selectedMap, setSelectedMap] = useState<Map<number, InvoiceRecord>>(new Map());

  const [exporting, setExporting] = useState(false);
  const [copying, setCopying] = useState(false);
  const [copyDialogOpen, setCopyDialogOpen] = useState(false);
  const [invoiceSummaryPreview, setInvoiceSummaryPreview] = useState('');

  // Status transition dialog (for on_hold / cancelled which accept reason input)
  const [reasonChange, setReasonChange] = useState<{
    target: InvoiceTarget;
    records: InvoiceRecord[];
    batch: boolean;
  } | null>(null);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);

  // Pure confirm dialog (for processing / issued / pending_issue)
  const [confirmReq, setConfirmReq] = useState<ConfirmRequest | null>(null);

  // Amount editor dialog
  const [amountTarget, setAmountTarget] = useState<InvoiceRecord | null>(null);
  const [amountValue, setAmountValue] = useState('');
  const [amountSaving, setAmountSaving] = useState(false);

  const queryParams: InvoiceQueryParams = useMemo(
    () => ({
      current_page: page,
      page_size: pageSize,
      ...(query ? { querystring: query } : {}),
      ...(status !== 'all' ? { invoice_status: status } : {}),
    }),
    [page, pageSize, query, status],
  );

  const {
    data: invoicesResult,
    isLoading,
    isFetching,
    error: invoicesError,
    refetch,
  } = useQuery({
    queryKey: ['admin', 'invoices', 'list', queryParams],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const response = await adminApiService.getInvoices(queryParams);
      if (response.code !== 20000) throw new Error(response.msg || '获取开票订单失败');
      return {
        rows: Array.isArray(response.data) ? response.data : [],
        total: Number(response.total) || 0,
      };
    },
  });

  const rows = useMemo(() => invoicesResult?.rows ?? [], [invoicesResult]);
  const total = invoicesResult?.total ?? 0;

  useEffect(() => {
    const nextPages = Math.max(1, Math.ceil(total / pageSize));
    if (total > 0 && page > nextPages) setPage(nextPages);
  }, [total, pageSize, page]);

  const selected = useMemo(() => Array.from(selectedMap.values()), [selectedMap]);

  const rowSelection: RowSelectionState = useMemo(() => {
    const state: RowSelectionState = {};
    selectedMap.forEach((_, id) => {
      state[String(id)] = true;
    });
    return state;
  }, [selectedMap]);

  const handleRowSelectionChange: OnChangeFn<RowSelectionState> = useCallback(
    (updater) => {
      setSelectedMap((current) => {
        const prevState: RowSelectionState = {};
        current.forEach((_, id) => {
          prevState[String(id)] = true;
        });
        const nextState = typeof updater === 'function' ? updater(prevState) : updater;
        const next = new Map(current);
        for (const id of Array.from(next.keys())) {
          if (!nextState[String(id)]) {
            next.delete(id);
          }
        }
        for (const row of rows) {
          if (nextState[String(row.id)]) {
            next.set(row.id, row);
          }
        }
        return next;
      });
    },
    [rows],
  );

  const historyOnly = status === 'on_hold';
  const exportIds = useMemo(
    () =>
      selected
        .filter((row) => historyOnly || row.invoice_status !== 'on_hold')
        .map((row) => row.id),
    [selected, historyOnly],
  );
  const nothingExportable = selected.length > 0 && !exportIds.length;
  const exportParams = useMemo(
    () => ({
      ...(query ? { querystring: query } : {}),
      ...(status !== 'all' ? { invoice_status: status } : {}),
      ...(exportIds.length ? { ids: exportIds.join(',') } : {}),
    }),
    [query, status, exportIds],
  );

  const invalidateInvoices = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: ['admin', 'invoices'] });
  }, [queryClient]);

  const applySearch = () => {
    setSelectedMap(new Map());
    const next = queryInput.trim();
    if (page === 1 && query === next) {
      void refetch();
    } else {
      setPage(1);
      setQuery(next);
    }
  };

  const handleReset = () => {
    setSelectedMap(new Map());
    setQueryInput('');
    setQuery('');
    setStatus('pending_issue');
    setPage(1);
  };

  const executeTransition = useCallback(
    async (
      target: InvoiceTarget,
      records: InvoiceRecord[],
      batch: boolean,
      remarks?: string,
    ): Promise<boolean> => {
      const ids = records.map((row) => row.id);
      setSaving(true);
      try {
        const response = batch
          ? await adminApiService.updateInvoiceStatuses(ids, target, remarks)
          : await adminApiService.updateInvoiceStatus(ids[0], target, remarks);
        if (response.code !== 20000) throw new Error(response.msg || '更新开票状态失败');
        adminToast.success(response.msg || `${INVOICE_ACTIONS[target].label}成功`);
        setSelectedMap((current) => {
          const next = new Map(current);
          ids.forEach((id) => next.delete(id));
          return next;
        });
        await invalidateInvoices();
        return true;
      } catch (error) {
        adminToast.error(error instanceof Error ? error.message : '更新开票状态失败');
        return false;
      } finally {
        setSaving(false);
      }
    },
    [invalidateInvoices],
  );

  const requestChange = useCallback(
    (target: InvoiceTarget, records: InvoiceRecord[], batch: boolean) => {
      if (target === 'on_hold' || target === 'cancelled') {
        setReason('');
        setReasonChange({ target, records, batch });
        return;
      }

      const summaryPrefix = batch
        ? `已选 ${selected.length} 条，本次处理 ${records.length} 条`
        : `${records[0].order_id} · ${records[0].title}`;
      const description = `${summaryPrefix} · 实付合计 ¥${sumPaidAmount(records)}\n\n${
        INVOICE_ACTIONS[target].hint
      }`;

      setConfirmReq({
        title: `确认${batch ? '批量' : ''}${INVOICE_ACTIONS[target].label}`,
        description,
        confirmLabel: `确认${INVOICE_ACTIONS[target].label}`,
        cancelLabel: '返回',
        onConfirm: async () => {
          await executeTransition(target, records, batch);
        },
      });
    },
    [selected.length, executeTransition],
  );

  const submitReasonChange = async () => {
    if (!reasonChange || saving) return;
    const { target, records, batch } = reasonChange;
    const remarks = reason.trim() || undefined;
    if (target === 'on_hold' && !remarks) return;
    const ok = await executeTransition(target, records, batch, remarks);
    if (ok) {
      setReasonChange(null);
      setReason('');
    }
  };

  const openAmountEditor = useCallback((record: InvoiceRecord) => {
    setAmountTarget(record);
    setAmountValue(String(record.invoice_base_amount ?? record.payable_amount ?? ''));
  }, []);

  const submitAmount = async () => {
    if (!amountTarget || amountSaving) return;
    setAmountSaving(true);
    try {
      await adminApiService.updateInvoiceAmount({
        id: amountTarget.id,
        amount: amountValue.trim(),
      });
      adminToast.success('开票金额已更新');
      setAmountTarget(null);
      await invalidateInvoices();
    } catch (error) {
      adminToast.error(error instanceof Error ? error.message : '修改开票金额失败');
    } finally {
      setAmountSaving(false);
    }
  };

  const exportCsv = async () => {
    setExporting(true);
    try {
      const blob = await adminApiService.exportInvoices({
        ...exportParams,
        ...(historyOnly ? { export_mode: 'history' } : {}),
      });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `${
        historyOnly ? '暂缓开票记录-请勿开具' : 'invoice-orders'
      }-${new Date().toISOString().slice(0, 10)}.csv`;
      anchor.click();
      URL.revokeObjectURL(url);
    } catch {
      adminToast.error('导出开票订单失败');
    } finally {
      setExporting(false);
    }
  };

  const openCopy = async () => {
    setCopying(true);
    try {
      const blob = await adminApiService.exportInvoices(exportParams);
      const preview = invoiceSummaryFromCsv(await blob.text());
      if (!preview) {
        adminToast.warning('没有可复制的开票记录');
        return;
      }
      setInvoiceSummaryPreview(preview);
      setCopyDialogOpen(true);
    } catch {
      adminToast.error('生成复制文本失败');
    } finally {
      setCopying(false);
    }
  };

  const copyText = async (text: string, successMessage: string) => {
    try {
      await navigator.clipboard.writeText(text);
      adminToast.success(successMessage);
    } catch {
      adminToast.error('复制失败，请在编辑框中手动复制');
    }
  };

  const columns = useMemo<ColumnDef<InvoiceRecord, unknown>[]>(
    () => [
      {
        id: 'order_user',
        header: '订单 / 用户',
        size: 255,
        enableSorting: false,
        enableHiding: false,
        meta: { label: '订单 / 用户' } as AdminColumnMeta,
        cell: ({ row }) => {
          const record = row.original;
          return (
            <div className="min-w-[205px] space-y-1">
              <p className="break-all font-mono text-xs font-medium text-[var(--a-fg)]">
                {record.order_id}
              </p>
              <p className="font-sans text-xs tabular-nums text-[var(--a-fg-muted)]">
                #{record.user_id} {record.user_email}
              </p>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs text-[var(--a-fg)]">{record.package_name}</span>
                {record.pricing_type === 'team' && (
                  <Badge tone="primary">团队 #{record.team_id}</Badge>
                )}
              </div>
            </div>
          );
        },
      },
      {
        id: 'entity',
        header: '开票主体',
        size: 230,
        enableSorting: false,
        meta: { label: '开票主体' } as AdminColumnMeta,
        cell: ({ row }) => {
          const record = row.original;
          return (
            <div className="min-w-[180px] space-y-1">
              <p className="break-words text-[13.5px] font-medium text-[var(--a-fg)]">
                {record.title}
              </p>
              <p className="break-all font-mono text-xs text-[var(--a-fg-muted)]">
                {record.tax_number}
              </p>
            </div>
          );
        },
      },
      {
        id: 'amount',
        header: '金额',
        size: 215,
        enableSorting: true,
        accessorFn: (row) => Number(row.paid_amount ?? row.payable_amount ?? 0),
        meta: { label: '金额' } as AdminColumnMeta,
        cell: ({ row }) => {
          const record = row.original;
          return (
            <div className="space-y-0.5 font-sans text-[13px] tabular-nums">
              <p className="font-medium text-[var(--a-fg)]">
                实付 ¥{record.paid_amount ?? record.payable_amount}
              </p>
              <p className="text-xs text-[var(--a-fg-muted)]">
                {record.pricing_type === 'team' ? '席位原价' : '套餐原价'} ¥
                {record.original_amount ?? record.base_amount}
              </p>
              {Number(record.discount_amount || 0) > 0 && (
                <p className="text-xs text-[var(--a-success)]">
                  {record.pricing_type === 'team'
                    ? '团队折扣'
                    : `优惠码 ${record.promotion_code || ''}`}
                  ：-¥{Number(record.discount_amount).toFixed(2)}
                </p>
              )}
              {Number(record.cashback_credit_amount || 0) > 0 && (
                <p className="text-xs text-[var(--a-success)]">
                  返现抵扣：-¥{Number(record.cashback_credit_amount).toFixed(2)}
                </p>
              )}
              {Number(record.invoice_base_amount || 0) > 0 && (
                <p className="text-xs text-[var(--a-fg-muted)]">
                  开票计价基数 ¥{Number(record.invoice_base_amount).toFixed(2)}
                </p>
              )}
              {Number(record.surcharge_amount || 0) > 0 && (
                <p className="text-xs text-[var(--a-warning)]">
                  开票加价 +¥{Number(record.surcharge_amount).toFixed(2)}
                </p>
              )}
            </div>
          );
        },
      },
      {
        id: 'status',
        header: '状态',
        size: 165,
        enableSorting: false,
        meta: { label: '状态' } as AdminColumnMeta,
        cell: ({ row }) => {
          const record = row.original;
          const latestHistory = record.invoice_status_history?.at(-1);
          return (
            <div className="space-y-1">
              <Badge tone={invoiceStatusTone(record.invoice_status)}>
                {STATUS_LABELS[record.invoice_status] || record.invoice_status}
              </Badge>
              {record.invoice_status === 'on_hold' && latestHistory && (
                <div className="min-w-28 max-w-52 break-words text-xs text-[var(--a-fg-muted)]">
                  {latestHistory.reason && <p>{latestHistory.reason}</p>}
                  {latestHistory.by && (
                    <p className="text-[var(--a-fg-subtle)]">操作人：{latestHistory.by}</p>
                  )}
                </div>
              )}
            </div>
          );
        },
      },
      {
        id: 'time',
        header: '时间',
        size: 195,
        enableSorting: true,
        accessorFn: (row) => {
          const ts = row.paid_at || row.created_at;
          return ts ? new Date(ts).getTime() || 0 : 0;
        },
        meta: { label: '时间' } as AdminColumnMeta,
        cell: ({ row }) => {
          const record = row.original;
          const latestHistory = record.invoice_status_history?.at(-1);
          return (
            <div className="space-y-0.5 whitespace-nowrap font-sans text-xs tabular-nums text-[var(--a-fg-muted)]">
              <p>支付：{record.paid_at || '-'}</p>
              <p>开票：{record.invoice_issued_at || '-'}</p>
              {latestHistory?.at ? (
                <p className="text-[var(--a-fg-subtle)]">最近流转：{latestHistory.at}</p>
              ) : null}
            </div>
          );
        },
      },
      {
        id: 'actions',
        header: '操作',
        size: 132,
        enableSorting: false,
        enableHiding: false,
        meta: {
          align: 'right',
          stickyRight: true,
          label: '操作',
          mobileHideIfEmpty: (record: InvoiceRecord) =>
            !canUpdate || !canTransition(record, 'cancelled'),
        } as AdminColumnMeta,
        cell: ({ row }) => {
          const record = row.original;
          if (!canUpdate || !canTransition(record, 'cancelled')) {
            return <span className="text-xs text-[var(--a-fg-subtle)]">—</span>;
          }
          const availableTargets = TARGETS.filter((t) => canTransition(record, t));
          const primaryTarget = availableTargets.find((t) => t !== 'cancelled' && t !== 'on_hold');
          const menuTargets = availableTargets.filter((t) => t !== primaryTarget);

          return (
            <RowActions
              menuAriaLabel={`开票 #${record.id} 更多操作`}
              primary={
                primaryTarget
                  ? {
                      label: INVOICE_ACTIONS[primaryTarget].label,
                      disabled: saving,
                      onClick: () => requestChange(primaryTarget, [record], false),
                    }
                  : record.invoice_status !== 'on_hold'
                    ? {
                        label: '修改金额',
                        disabled: saving,
                        onClick: () => openAmountEditor(record),
                      }
                    : null
              }
              items={[
                ...(primaryTarget && record.invoice_status !== 'on_hold'
                  ? [
                      {
                        key: 'edit-amount',
                        label: '修改金额',
                        disabled: saving,
                        onSelect: () => openAmountEditor(record),
                      },
                    ]
                  : []),
                ...menuTargets.map((target) => ({
                  key: target,
                  label: INVOICE_ACTIONS[target].label,
                  disabled: saving,
                  danger: target === 'cancelled',
                  onSelect: () => requestChange(target, [record], false),
                })),
              ]}
            />
          );
        },
      },
    ],
    [canUpdate, saving, requestChange, openAmountEditor],
  );

  const hasFilters = Boolean(queryInput.trim() || query.trim() || status !== 'pending_issue');

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        title="开票管理"
        count={total}
        description="处理开票申请，并按筛选或选中记录导出财务明细。"
        actions={
          <>
            {canUpdate &&
              TARGETS.map((target) => {
                const action = INVOICE_ACTIONS[target];
                if (status !== 'all' && !action.from.includes(status)) return null;
                const eligible = selected.filter((row) => canTransition(row, target));
                return (
                  <Button
                    key={target}
                    size="sm"
                    variant={action.buttonVariant}
                    disabled={!eligible.length || saving}
                    onClick={() => requestChange(target, eligible, true)}
                  >
                    批量{action.label}
                    {eligible.length ? `（${eligible.length}）` : ''}
                  </Button>
                );
              })}
            {canExport && !historyOnly && (
              <Button
                size="sm"
                variant="outline"
                loading={copying}
                disabled={nothingExportable}
                onClick={() => void openCopy()}
              >
                <Copy className="h-3.5 w-3.5" />
                复制文本{selected.length ? `（${exportIds.length}）` : ''}
              </Button>
            )}
            {canExport && (
              <Button
                size="sm"
                variant="outline"
                loading={exporting}
                disabled={nothingExportable}
                onClick={() => void exportCsv()}
              >
                <Download className="h-3.5 w-3.5" />
                {historyOnly ? '导出暂缓记录' : '导出'}
                {selected.length ? `（${exportIds.length}）` : historyOnly ? '' : '当前筛选'}
              </Button>
            )}
          </>
        }
      />

      <FilterBar className="justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <div className="w-full sm:w-80">
            <Input
              id="invoices-search-input"
              name="q"
              aria-label="搜索订单号、用户名、邮箱、抬头或税号"
              placeholder="搜索订单号、用户名、邮箱、抬头或税号…"
              value={queryInput}
              onChange={(e) => setQueryInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && applySearch()}
              startIcon={<Search className="h-3.5 w-3.5" />}
              endIcon={
                queryInput ? (
                  <button
                    type="button"
                    aria-label="清空搜索"
                    onClick={() => {
                      setSelectedMap(new Map());
                      setQueryInput('');
                      setQuery('');
                      setPage(1);
                    }}
                    className="rounded p-0.5 text-[var(--a-fg-muted)] hover:text-[var(--a-fg)]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                ) : undefined
              }
            />
          </div>

          <div className="w-full sm:w-44">
            <Select
              value={status}
              onValueChange={(val) => {
                setStatus(val);
                setPage(1);
                setSelectedMap(new Map());
              }}
            >
              <SelectTrigger aria-label="开票状态">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">全部开票状态</SelectItem>
                <SelectItem value="awaiting_payment">待支付</SelectItem>
                <SelectItem value="pending_issue">待开票</SelectItem>
                <SelectItem value="processing">开票中</SelectItem>
                <SelectItem value="on_hold">暂缓开票</SelectItem>
                <SelectItem value="issued">已开票</SelectItem>
                <SelectItem value="cancelled">已取消</SelectItem>
                <SelectItem value="payment_exception">异常到账</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <Button variant="secondary" size="sm" onClick={applySearch}>
            搜索
          </Button>

          {hasFilters && (
            <Button variant="ghost" size="sm" onClick={handleReset}>
              <RotateCcw className="h-3.5 w-3.5" />
              重置
            </Button>
          )}
        </div>

        <Button
          variant="outline"
          size="icon"
          aria-label="刷新开票列表"
          title="刷新开票列表"
          onClick={() => void refetch()}
          disabled={isFetching}
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} />
        </Button>
      </FilterBar>

      <DataTable
        columns={columns}
        data={rows}
        highlightQuery={query}
        loading={isLoading || isFetching}
        error={invoicesError instanceof Error ? invoicesError.message : ''}
        onRetry={() => void refetch()}
        emptyTitle="没有符合条件的开票订单"
        emptyDescription="可尝试切换开票状态或清空搜索关键词。"
        heightMode="viewport"
        enableSorting
        enableRowSelection
        rowSelection={rowSelection}
        onRowSelectionChange={handleRowSelectionChange}
        enableColumnVisibility
        columnVisibilityStorageKey="star_admin_invoices_columns_v1"
        getRowId={(row) => String(row.id)}
        toolbarStart={
          <div className="flex flex-wrap items-center gap-2 font-sans text-xs tabular-nums text-[var(--a-fg-muted)]">
            <span>共 {new Intl.NumberFormat('zh-CN').format(total)} 条</span>
            {selected.length > 0 && (
              <span className="inline-flex items-center gap-1.5">
                <Badge tone="primary">已跨页选 {selected.length} 条</Badge>
                <button
                  type="button"
                  onClick={() => setSelectedMap(new Map())}
                  className="text-[var(--a-fg-muted)] transition-colors hover:text-[var(--a-fg)]"
                >
                  清空选择
                </button>
              </span>
            )}
            {historyOnly && (
              <span className="text-[var(--a-warning)]">
                仅供核对，暂缓记录请勿开具。恢复后将回到待开票。
              </span>
            )}
            {status === 'all' && canExport && <span>复制和导出自动排除暂缓记录</span>}
          </div>
        }
        batchActions={() => (
          <div className="flex flex-wrap items-center gap-1.5">
            {selected.length > 0 && (
              <span className="font-sans text-xs tabular-nums text-[var(--a-fg-muted)]">
                （累计跨页已选 {selected.length} 条）
              </span>
            )}
            {canUpdate &&
              TARGETS.map((target) => {
                const action = INVOICE_ACTIONS[target];
                if (status !== 'all' && !action.from.includes(status)) return null;
                const eligible = selected.filter((row) => canTransition(row, target));
                if (!eligible.length) return null;
                return (
                  <Button
                    key={target}
                    size="xs"
                    variant={action.buttonVariant}
                    disabled={saving}
                    onClick={() => requestChange(target, eligible, true)}
                  >
                    批量{action.label}（{eligible.length}）
                  </Button>
                );
              })}
          </div>
        )}
        page={page}
        pageSize={pageSize}
        total={total}
        pageSizeOptions={[10, 20, 50, 100]}
        onPageChange={setPage}
        onPageSizeChange={(nextSize) => {
          setPageSize(nextSize);
          setPage(1);
        }}
      />

      {/* 复制开票信息简版弹窗 */}
      <Dialog open={copyDialogOpen} onOpenChange={setCopyDialogOpen}>
        <DialogContent size="xl">
          <DialogHeader>
            <DialogTitle>开票信息简版</DialogTitle>
            <DialogDescription>开票信息简版，每条记录一行。</DialogDescription>
          </DialogHeader>
          <DialogBody>
            <Textarea
              aria-label="开票信息简版文本"
              rows={12}
              value={invoiceSummaryPreview}
              onChange={(e) => setInvoiceSummaryPreview(e.target.value)}
            />
          </DialogBody>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setCopyDialogOpen(false)}>
              关闭
            </Button>
            <Button
              variant="primary"
              onClick={() => void copyText(invoiceSummaryPreview, '开票信息简版已复制')}
            >
              <Copy className="h-3.5 w-3.5" />
              复制开票信息
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 暂缓 / 取消开票（带原因填写）弹窗 */}
      <Dialog
        open={reasonChange !== null}
        onOpenChange={(open) => {
          if (!open && !saving) {
            setReasonChange(null);
            setReason('');
          }
        }}
      >
        <DialogContent size="md">
          {reasonChange && (
            <>
              <DialogHeader>
                <DialogTitle>
                  确认{reasonChange.batch ? '批量' : ''}
                  {INVOICE_ACTIONS[reasonChange.target].label}
                </DialogTitle>
              </DialogHeader>
              <DialogBody className="space-y-3.5">
                <p className="font-sans text-[13px] tabular-nums text-[var(--a-fg)]">
                  {reasonChange.batch ? (
                    `已选 ${selected.length} 条，本次处理 ${reasonChange.records.length} 条`
                  ) : (
                    <>
                      <span className="font-mono">{reasonChange.records[0].order_id}</span>
                      {' · '}
                      {reasonChange.records[0].title}
                    </>
                  )}
                  {' · 实付合计 ¥'}
                  {sumPaidAmount(reasonChange.records)}
                </p>

                <Alert tone={reasonChange.target === 'cancelled' ? 'danger' : 'warning'}>
                  {INVOICE_ACTIONS[reasonChange.target].hint}
                </Alert>

                {reasonChange.target === 'on_hold' && (
                  <>
                    <div className="flex flex-wrap gap-1.5">
                      {HOLD_REASONS.map((preset) => (
                        <Button
                          key={preset}
                          size="xs"
                          variant={reason === preset ? 'primary' : 'secondary'}
                          onClick={() => setReason(preset)}
                        >
                          {preset}
                        </Button>
                      ))}
                    </div>
                    <div>
                      <FieldLabel htmlFor="invoice-hold-reason" required>
                        暂缓原因（仅后台可见）
                      </FieldLabel>
                      <Textarea
                        id="invoice-hold-reason"
                        rows={2}
                        maxLength={200}
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                        placeholder="选择上方原因或自行填写，可补充备注"
                      />
                    </div>
                  </>
                )}

                {reasonChange.target === 'cancelled' && (
                  <div>
                    <FieldLabel htmlFor="invoice-cancel-reason">取消原因（选填）</FieldLabel>
                    <Textarea
                      id="invoice-cancel-reason"
                      rows={2}
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      placeholder="例：用户重复申请 / 抬头填写错误"
                    />
                  </div>
                )}
              </DialogBody>
              <DialogFooter>
                <Button
                  variant="ghost"
                  disabled={saving}
                  onClick={() => {
                    setReasonChange(null);
                    setReason('');
                  }}
                >
                  返回
                </Button>
                <Button
                  variant={reasonChange.target === 'cancelled' ? 'danger' : 'warningSoft'}
                  loading={saving}
                  disabled={reasonChange.target === 'on_hold' && !reason.trim()}
                  onClick={() => void submitReasonChange()}
                >
                  确认{INVOICE_ACTIONS[reasonChange.target].label}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* 修改开票金额弹窗 */}
      <Dialog
        open={amountTarget !== null}
        onOpenChange={(open) => {
          if (!open && !amountSaving) setAmountTarget(null);
        }}
      >
        <DialogContent size="sm">
          <DialogHeader>
            <DialogTitle>修改开票金额</DialogTitle>
            {amountTarget && (
              <DialogDescription className="break-words">
                订单 <span className="font-mono">{amountTarget.order_id}</span> ·{' '}
                {amountTarget.title}；仅待开票/开票中可改，修改会记入状态流转历史。
              </DialogDescription>
            )}
          </DialogHeader>
          <DialogBody className="space-y-3">
            <div>
              <FieldLabel htmlFor="invoice-amount-input" required>
                最终开票金额（元）
              </FieldLabel>
              <Input
                id="invoice-amount-input"
                type="number"
                value={amountValue}
                onChange={(e) => setAmountValue(e.target.value)}
                min={0.01}
                step={0.01}
                autoFocus
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && amountValue.trim() && Number(amountValue) > 0) {
                    void submitAmount();
                  }
                }}
              />
            </div>
          </DialogBody>
          <DialogFooter>
            <Button
              variant="ghost"
              disabled={amountSaving}
              onClick={() => setAmountTarget(null)}
            >
              取消
            </Button>
            <Button
              variant="primary"
              loading={amountSaving}
              disabled={!amountValue.trim() || Number(amountValue) <= 0}
              onClick={() => void submitAmount()}
            >
              确认修改
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog request={confirmReq} onClose={() => setConfirmReq(null)} />
    </div>
  );
};

export default InvoicesManagePage;
