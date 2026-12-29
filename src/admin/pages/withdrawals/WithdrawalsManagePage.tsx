import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import { RefreshCw } from 'lucide-react';
import adminWalletApi, { type WithdrawalStatus } from '../../../services/adminWalletApi';
import type { Withdrawal } from '../../../services/walletApi';
import {
  DataTable,
  FilterBar,
  FormField,
  PageHeader,
  RowActions,
  type AdminColumnMeta,
} from '../../components';
import { formatCompactDateTime, formatCurrency } from '../../lib/format';
import {
  adminToast,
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../ui';

const STATUS_LABELS: Record<WithdrawalStatus, string> = {
  pending: '待审核',
  processing: '处理中',
  paid: '已付款',
  rejected: '已驳回',
};

const statusTone = (status: WithdrawalStatus): 'success' | 'warning' | 'danger' | 'neutral' => {
  if (status === 'paid') return 'success';
  if (status === 'rejected') return 'danger';
  return 'warning';
};

const recipientLabel = (row: Withdrawal) => (row.recipient_type === 'alipay' ? '支付宝' : '微信');

const WithdrawalsManagePage: React.FC = () => {
  const [rows, setRows] = useState<Withdrawal[]>([]);
  const [status, setStatus] = useState<WithdrawalStatus | ''>('pending');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [total, setTotal] = useState(0);
  const [selected, setSelected] = useState<Withdrawal | null>(null);
  const [nextStatus, setNextStatus] = useState<'processing' | 'paid' | 'rejected' | null>(null);
  const [reference, setReference] = useState('');
  const [rejectReason, setRejectReason] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [listError, setListError] = useState('');
  const [reviewError, setReviewError] = useState('');
  const requestId = useRef(0);

  const load = useCallback(async () => {
    const id = ++requestId.current;
    setLoading(true);
    setListError('');
    try {
      const response = await adminWalletApi.list({ status, current_page: page, page_size: pageSize });
      if (id !== requestId.current) return;
      setRows(response.data || []);
      setTotal(Number(response.total || 0));
    } catch (caught) {
      if (id === requestId.current) {
        setListError(caught instanceof Error ? caught.message : '提现列表加载失败');
      }
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, [page, pageSize, status]);

  useEffect(() => {
    void load();
  }, [load]);

  const openReview = useCallback(
    (row: Withdrawal, action: 'processing' | 'paid' | 'rejected') => {
      setSelected(row);
      setNextStatus(action);
      setReference('');
      setRejectReason('');
      setReviewError('');
    },
    [],
  );

  const submit = async () => {
    if (saving || !selected || !nextStatus || (nextStatus === 'rejected' && !rejectReason.trim())) return;
    setSaving(true);
    setReviewError('');
    try {
      await adminWalletApi.update({
        id: selected.id,
        status: nextStatus,
        payment_reference: reference.trim() || undefined,
        reject_reason: rejectReason.trim() || undefined,
      });
      adminToast.success(
        nextStatus === 'processing'
          ? '已开始处理提现申请'
          : nextStatus === 'paid'
            ? '已确认付款'
            : '已驳回提现申请',
      );
      setSelected(null);
      setNextStatus(null);
      await load();
    } catch (caught) {
      setReviewError(caught instanceof Error ? caught.message : '提现状态更新失败');
    } finally {
      setSaving(false);
    }
  };

  const close = () => {
    if (!saving) {
      setSelected(null);
      setNextStatus(null);
    }
  };

  const columns = useMemo<ColumnDef<Withdrawal, unknown>[]>(
    () => [
      {
        id: 'id',
        header: '申请编号',
        size: 130,
        enableHiding: false,
        cell: ({ row }) => (
          <div>
            <div className="font-medium text-[var(--a-fg)] tabular-nums">#{row.original.id}</div>
            <div className="mt-0.5 text-xs tabular-nums text-[var(--a-fg-muted)]">
              分销商 #{row.original.distributor_id}
            </div>
          </div>
        ),
      },
      {
        id: 'amount',
        header: '提现金额',
        size: 130,
        meta: { align: 'right', label: '提现金额' } as AdminColumnMeta,
        cell: ({ row }) => (
          <span className="font-semibold tabular-nums text-[var(--a-fg)]">
            {formatCurrency(Number(row.original.amount || 0))}
          </span>
        ),
      },
      {
        id: 'recipient',
        header: '收款方式与账号',
        size: 240,
        meta: { label: '收款方式与账号' } as AdminColumnMeta,
        cell: ({ row }) => (
          <div className="min-w-[180px]">
            <div className="flex items-center gap-1.5">
              <Badge tone="neutral">{recipientLabel(row.original)}</Badge>
              <span className="truncate text-[13px] font-medium text-[var(--a-fg)]">
                {row.original.recipient_snapshot?.name || '—'}
              </span>
            </div>
            <div className="mt-0.5 truncate font-mono text-xs text-[var(--a-fg-muted)]">
              {row.original.recipient_snapshot?.account || '—'}
            </div>
          </div>
        ),
      },
      {
        id: 'status',
        header: '状态',
        size: 100,
        meta: { label: '状态' } as AdminColumnMeta,
        cell: ({ row }) => (
          <Badge tone={statusTone(row.original.status)}>{STATUS_LABELS[row.original.status]}</Badge>
        ),
      },
      {
        id: 'createdAt',
        header: '申请时间',
        size: 140,
        meta: { label: '申请时间' } as AdminColumnMeta,
        cell: ({ row }) => (
          <span className="whitespace-nowrap text-[13px] tabular-nums text-[var(--a-fg-muted)]">
            {formatCompactDateTime(row.original.created_at)}
          </span>
        ),
      },
      {
        id: 'actions',
        header: '操作',
        size: 132,
        enableHiding: false,
        meta: {
          align: 'right',
          stickyRight: true,
          label: '操作',
          mobileHideIfEmpty: (w: Withdrawal) =>
            w.status !== 'pending' && w.status !== 'processing',
        } as AdminColumnMeta,
        cell: ({ row }) => {
          const w = row.original;
          if (w.status !== 'pending' && w.status !== 'processing') {
            return <span className="text-xs text-[var(--a-fg-subtle)]">—</span>;
          }
          return (
            <RowActions
              menuAriaLabel={`提现 #${w.id} 更多操作`}
              primary={
                w.status === 'pending'
                  ? { label: '开始处理', onClick: () => openReview(w, 'processing') }
                  : { label: '确认付款', onClick: () => openReview(w, 'paid') }
              }
              items={[
                {
                  key: 'reject',
                  label: '驳回申请',
                  danger: true,
                  onSelect: () => openReview(w, 'rejected'),
                },
              ]}
            />
          );
        },
      },
    ],
    [openReview],
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        title="提现审核"
        count={total}
        description="审核分销商提现申请并记录付款凭证。"
      />

      <FilterBar className="justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <div className="w-40">
            <Select
              value={status || 'all'}
              onValueChange={(value) => {
                setStatus(value === 'all' ? '' : (value as WithdrawalStatus));
                setPage(1);
              }}
            >
              <SelectTrigger aria-label="按提现状态筛选">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">全部状态</SelectItem>
                {Object.entries(STATUS_LABELS).map(([key, label]) => (
                  <SelectItem key={key} value={key}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <Button
          variant="outline"
          size="icon"
          aria-label="刷新提现申请"
          disabled={loading}
          onClick={() => void load()}
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
        </Button>
      </FilterBar>

      <DataTable
        columns={columns}
        data={rows}
        loading={loading}
        error={listError}
        onRetry={() => void load()}
        emptyTitle="当前筛选暂无提现申请"
        heightMode="viewport"
        enableColumnVisibility
        columnVisibilityStorageKey="star_admin_withdrawals_columns_v1"
        getRowId={(row) => String(row.id)}
        page={page}
        pageSize={pageSize}
        total={total}
        onPageChange={setPage}
        onPageSizeChange={(size) => {
          setPageSize(size);
          setPage(1);
        }}
      />

      <Dialog open={Boolean(selected)} onOpenChange={(open) => !open && close()}>
        <DialogContent size="md">
          <DialogHeader>
            <DialogTitle>
              {nextStatus === 'processing'
                ? '确认开始处理提现'
                : nextStatus === 'paid'
                  ? '确认提现已付款'
                  : '驳回提现申请'}
            </DialogTitle>
          </DialogHeader>
          <DialogBody className="space-y-3.5">
            {reviewError && (
              <Alert tone="danger" title="提现状态未更新">
                {reviewError}
              </Alert>
            )}
            {selected && (
              <>
                <div className="rounded-xl border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-3.5 text-sm">
                  <div className="flex items-center justify-between gap-2 text-xs text-[var(--a-fg-muted)]">
                    <span>
                      申请 #{selected.id} · 分销商 #{selected.distributor_id}
                    </span>
                    <Badge tone="neutral">{recipientLabel(selected)}</Badge>
                  </div>
                  <p className="mt-1.5 text-xl font-semibold tabular-nums text-[var(--a-fg)]">
                    ¥{selected.amount}
                  </p>
                  <div className="mt-2.5 space-y-1 border-t border-[var(--a-border)] pt-2 text-xs text-[var(--a-fg-muted)]">
                    <p className="break-all">
                      收款账号：<span className="font-mono text-[var(--a-fg)]">{selected.recipient_snapshot?.account || '—'}</span>
                    </p>
                    <p>
                      收款姓名：<span className="text-[var(--a-fg)]">{selected.recipient_snapshot?.name || '—'}</span>
                    </p>
                  </div>
                </div>

                {nextStatus === 'paid' && (
                  <>
                    <p className="text-xs text-[var(--a-fg-muted)]">
                      请核对收款人和金额，在实际转账完成后再确认。
                    </p>
                    <FormField label="付款凭证号（可选）" htmlFor="wd-ref">
                      <Input
                        id="wd-ref"
                        value={reference}
                        onChange={(e) => setReference(e.target.value)}
                        readOnly={saving}
                        placeholder="输入转账单号或凭证号"
                      />
                    </FormField>
                  </>
                )}

                {nextStatus === 'rejected' && (
                  <FormField label="驳回原因" htmlFor="wd-reason" required>
                    <Input
                      id="wd-reason"
                      value={rejectReason}
                      onChange={(e) => setRejectReason(e.target.value)}
                      readOnly={saving}
                      placeholder="请输入驳回原因"
                    />
                  </FormField>
                )}
              </>
            )}
          </DialogBody>
          <DialogFooter>
            <Button variant="ghost" disabled={saving} onClick={close}>
              取消
            </Button>
            <Button
              variant={nextStatus === 'rejected' ? 'danger' : 'primary'}
              loading={saving}
              disabled={saving || (nextStatus === 'rejected' && !rejectReason.trim())}
              onClick={() => void submit()}
            >
              {nextStatus === 'processing'
                ? '开始处理'
                : nextStatus === 'paid'
                  ? '确认已付款'
                  : '确认驳回'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default WithdrawalsManagePage;
