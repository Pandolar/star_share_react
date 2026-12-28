import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Button, Input, Modal, ModalBody, ModalContent, ModalFooter, ModalHeader, Select, SelectItem } from '@heroui/react';
import { WalletCards } from 'lucide-react';
import adminWalletApi, { WithdrawalStatus } from '../../services/adminWalletApi';
import type { Withdrawal } from '../../services/walletApi';
import { AdminPageTitle, EmptyBlock, ErrorBlock, LoadingBlock, Panel, StatusChip } from '../../admin/ui';

const labels: Record<WithdrawalStatus, string> = { pending: '待审核', processing: '处理中', paid: '已付款', rejected: '已驳回' };
const recipientLabel = (row: Withdrawal) => row.recipient_type === 'alipay' ? '支付宝' : '微信';
const pageSize = 20;

export default function WithdrawalsManagePage() {
  const [rows, setRows] = useState<Withdrawal[]>([]);
  const [status, setStatus] = useState<WithdrawalStatus | ''>('pending');
  const [page, setPage] = useState(1);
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
    setLoading(true); setListError('');
    try {
      const response = await adminWalletApi.list({ status, current_page: page, page_size: pageSize });
      if (id !== requestId.current) return;
      setRows(response.data || []); setTotal(Number(response.total || 0));
    } catch (caught) { if (id === requestId.current) setListError(caught instanceof Error ? caught.message : '提现列表加载失败'); }
    finally { if (id === requestId.current) setLoading(false); }
  }, [page, status]);
  useEffect(() => { void load(); }, [load]);

  const openReview = (row: Withdrawal, action: 'processing' | 'paid' | 'rejected') => {
    setSelected(row); setNextStatus(action); setReference(''); setRejectReason(''); setReviewError('');
  };
  const submit = async () => {
    if (saving || !selected || !nextStatus || (nextStatus === 'rejected' && !rejectReason.trim())) return;
    setSaving(true); setReviewError('');
    try {
      await adminWalletApi.update({ id: selected.id, status: nextStatus, payment_reference: reference.trim() || undefined, reject_reason: rejectReason.trim() || undefined });
      setSelected(null); setNextStatus(null); await load();
    } catch (caught) { setReviewError(caught instanceof Error ? caught.message : '提现状态更新失败'); }
    finally { setSaving(false); }
  };
  const close = () => { if (!saving) { setSelected(null); setNextStatus(null); } };
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return <div className="admin-page space-y-5">
    <AdminPageTitle title="提现审核" description="审核提现申请并记录付款凭证。" icon={<WalletCards className="h-5 w-5 text-default-500" />} />
    <Panel>
      <div className="admin-filter-bar">
        <Select size="sm" className="w-48" label="状态" selectedKeys={[status || 'all']} onChange={event => { setStatus(event.target.value === 'all' ? '' : event.target.value as WithdrawalStatus); setPage(1); }}>
          {Object.entries({all: '全部', ...labels}).map(([key, label]) => <SelectItem key={key}>{label}</SelectItem>)}
        </Select>
        <Button size="sm" variant="flat" onPress={() => void load()} isLoading={loading}>刷新</Button>
      </div>
      {loading ? <LoadingBlock label="正在加载提现申请…" /> : listError ? <ErrorBlock error={listError} onRetry={load} /> : rows.length === 0 ? <EmptyBlock text="当前筛选暂无提现申请" /> : <div className="admin-list-rows">{rows.map((row) => <div className="admin-list-row" key={row.id}><div><strong>提现申请 #{row.id} · <span className="tabular-nums">¥{row.amount}</span></strong><small>{recipientLabel(row)} · <StatusChip tone={row.status === 'paid' ? 'success' : row.status === 'rejected' ? 'danger' : 'warning'}>{labels[row.status]}</StatusChip> · {row.created_at ? new Date(row.created_at).toLocaleString('zh-CN') : '-'}</small></div><div><div className="flex flex-wrap justify-end gap-2">{row.status === 'pending' && <Button size="sm" color="primary" onPress={() => openReview(row, 'processing')}>查看并开始处理</Button>}{row.status === 'processing' && <Button size="sm" color="primary" onPress={() => openReview(row, 'paid')}>确认付款</Button>}</div></div></div>)}</div>}
      <div className="admin-pager">
        <span>第 {page} / {totalPages} 页</span>
        <Button size="sm" variant="flat" isDisabled={page <= 1 || loading} onPress={() => setPage((value) => value - 1)}>上一页</Button>
        <Button size="sm" variant="flat" isDisabled={page >= totalPages || loading} onPress={() => setPage((value) => value + 1)}>下一页</Button>
      </div>
    </Panel>
    <Modal isOpen={Boolean(selected)} onClose={close} isDismissable={!saving}>
      <ModalContent>
        <ModalHeader>{nextStatus === 'processing' ? '确认开始处理提现' : nextStatus === 'paid' ? '确认提现已付款' : '驳回提现申请'}</ModalHeader>
        <ModalBody className="space-y-3">
          {reviewError && <Alert color="danger" title="提现状态未更新" description={reviewError} />}
          {selected && <>
            <div className="rounded border p-3">
              <p>申请 #{selected.id} · 分销商 #{selected.distributor_id}</p>
              <p className="text-xl font-semibold tabular-nums">¥{selected.amount}</p>
              <p className="text-sm text-default-500">{recipientLabel(selected)}</p>
              <p className="mt-2 break-all">收款账号：{selected.recipient_snapshot?.account || '-'}</p>
              <p>收款姓名：{selected.recipient_snapshot?.name || '-'}</p>
            </div>
            {nextStatus === 'paid' && <><p className="text-sm text-default-500">请核对收款人和金额，在实际转账完成后再确认。</p><Input label="付款凭证号（可选）" value={reference} onValueChange={setReference} isReadOnly={saving} /></>}
            {nextStatus === 'rejected' && <Input label="驳回原因" isRequired value={rejectReason} onValueChange={setRejectReason} isReadOnly={saving} />}
          </>}
        </ModalBody>
        <ModalFooter>
          <Button variant="flat" onPress={close} isDisabled={saving}>取消</Button>
          <Button color={nextStatus === 'rejected' ? 'danger' : 'primary'} onPress={() => void submit()} isLoading={saving} isDisabled={saving || (nextStatus === 'rejected' && !rejectReason.trim())}>{nextStatus === 'processing' ? '开始处理' : nextStatus === 'paid' ? '确认已付款' : '确认驳回'}</Button>
        </ModalFooter>
      </ModalContent>
    </Modal>
  </div>;
}
