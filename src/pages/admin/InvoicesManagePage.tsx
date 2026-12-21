import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Button, Card, CardBody, Checkbox, Chip, Input, Modal, ModalBody, ModalContent,
  ModalFooter, ModalHeader, Pagination, Select, SelectItem, Spinner, Table, TableBody,
  TableCell, TableColumn, TableHeader, TableRow, Textarea, useDisclosure,
} from '@heroui/react';
import { Copy, Download, FileText, RefreshCw, Search } from 'lucide-react';
import adminApiService from '../../services/adminApi';
import type { InvoiceQueryParams, InvoiceRecord, InvoiceTarget } from '../../types/admin';
import { showToast } from '../../components/Toast';
import { useAdminAuth } from '../../contexts/AdminAuthContext';

const statusLabels: Record<string, string> = {
  awaiting_payment: '待支付',
  pending_issue: '待开票',
  processing: '开票中',
  on_hold: '暂缓开票',
  issued: '已开票',
  cancelled: '已取消',
  payment_exception: '异常到账',
};

const actions: Record<InvoiceTarget, {
  label: string;
  color: 'primary' | 'success' | 'warning' | 'danger';
  from: string[];
  hint: string;
}> = {
  processing: { label: '开始开票', color: 'primary', from: ['pending_issue'], hint: '确认将这些申请移入开票中？' },
  issued: { label: '标记已开票', color: 'success', from: ['processing'], hint: '请确认财务已实际开具发票。标记后不可撤回。' },
  on_hold: { label: '暂缓开票', color: 'warning', from: ['pending_issue', 'processing'], hint: '保留申请，移出开票队列，需手动恢复。已交给财务的资料请另行通知暂停。' },
  pending_issue: { label: '恢复开票', color: 'primary', from: ['on_hold'], hint: '恢复后回到待开票队列，不会直接开始开票。' },
  cancelled: { label: '取消开票', color: 'danger', from: ['pending_issue', 'processing', 'on_hold'], hint: '取消后不可恢复。如只需延期，请选择暂缓开票。' },
};
const targets = Object.keys(actions) as InvoiceTarget[];
const canTransition = (row: InvoiceRecord, target: InvoiceTarget) =>
  row.order_status === 'paid' && !row.invoice_issued_at && actions[target].from.includes(row.invoice_status);
const holdReasons = ['用户要求延期开票', '等待用户确认', '开票资料需要核实', '管理员误操作'];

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
  return records.map((record) => (
    `抬头：${record[titleIndex] || '-'}，税号：${record[taxNumberIndex] || '-'}，金额：${record[amountIndex] || '-'}，邮箱：${record[emailIndex] || '-'}`
  )).join('\n');
};



const InvoicesManagePage: React.FC = () => {
  const { can } = useAdminAuth();
  const canUpdate = can('invoice.update');
  const canExport = can('invoice.export');
  const [rows, setRows] = useState<InvoiceRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [copying, setCopying] = useState(false);
  const [change, setChange] = useState<{ target: InvoiceTarget; records: InvoiceRecord[]; batch: boolean } | null>(null);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [queryInput, setQueryInput] = useState('');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('pending_issue');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [total, setTotal] = useState(0);
  const [selectedRows, setSelectedRows] = useState<Map<number, InvoiceRecord>>(new Map());
  const [invoiceSummaryPreview, setInvoiceSummaryPreview] = useState('');
  const copyModal = useDisclosure();
  const [amountTarget, setAmountTarget] = useState<InvoiceRecord | null>(null);
  const [amountValue, setAmountValue] = useState('');
  const [amountSaving, setAmountSaving] = useState(false);

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const selectedOnPage = rows.reduce((count, row) => count + Number(selectedRows.has(row.id)), 0);
  const allOnPageSelected = rows.length > 0 && selectedOnPage === rows.length;
  const someOnPageSelected = selectedOnPage > 0 && !allOnPageSelected;
  const selected = useMemo(() => Array.from(selectedRows.values()), [selectedRows]);
  const historyOnly = status === 'on_hold';
  const exportIds = useMemo(() => selected
    .filter((row) => historyOnly || row.invoice_status !== 'on_hold')
    .map((row) => row.id), [selected, historyOnly]);
  const nothingExportable = selected.length > 0 && !exportIds.length;
  const exportParams = {
    ...(query ? { querystring: query } : {}),
    ...(status !== 'all' ? { invoice_status: status } : {}),
    ...(exportIds.length ? { ids: exportIds.join(',') } : {}),
  };

  const queryParams = useCallback((): InvoiceQueryParams => ({
    current_page: page,
    page_size: pageSize,
    ...(query ? { querystring: query } : {}),
    ...(status !== 'all' ? { invoice_status: status } : {}),
  }), [page, pageSize, query, status]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await adminApiService.getInvoices(queryParams());
      if (response.code !== 20000) throw new Error(response.msg || '获取开票订单失败');
      const list = Array.isArray(response.data) ? response.data : [];
      const nextTotal = Number(response.total) || 0;
      const nextPages = Math.max(1, Math.ceil(nextTotal / pageSize));
      setRows(list);
      setTotal(nextTotal);
      if (page > nextPages) setPage(nextPages);
    } catch (error) {
      setRows([]);
      setTotal(0);
      showToast(error instanceof Error ? error.message : '获取开票订单失败', 'error');
    } finally {
      setLoading(false);
    }
  }, [page, pageSize, queryParams]);

  useEffect(() => { void load(); }, [load]);

  const applySearch = () => {
    setSelectedRows(new Map());
    const next = queryInput.trim();
    if (page === 1 && query === next) void load();
    else { setPage(1); setQuery(next); }
  };

  const togglePage = (selected: boolean) => setSelectedRows((current) => {
    const next = new Map(current);
    rows.forEach((row) => selected ? next.set(row.id, row) : next.delete(row.id));
    return next;
  });
  const toggleRow = (row: InvoiceRecord, selected: boolean) => setSelectedRows((current) => {
    const next = new Map(current);
    if (selected) next.set(row.id, row); else next.delete(row.id);
    return next;
  });

  const openAmountEditor = (record: InvoiceRecord) => {
    setAmountTarget(record);
    setAmountValue(String(record.invoice_base_amount ?? record.payable_amount ?? ''));
  };

  const submitAmount = async () => {
    if (!amountTarget || amountSaving) return;
    setAmountSaving(true);
    try {
      await adminApiService.updateInvoiceAmount({ id: amountTarget.id, amount: amountValue.trim() });
      showToast('开票金额已更新', 'success');
      setAmountTarget(null);
      await load();
    } catch (error) {
      showToast(error instanceof Error ? error.message : '修改开票金额失败', 'error');
    } finally {
      setAmountSaving(false);
    }
  };

  const confirmChange = (target: InvoiceTarget, records: InvoiceRecord[], batch: boolean) => {
    setReason('');
    setChange({ target, records, batch });
  };

  const submitChange = async () => {
    if (!change || saving) return;
    const { target, records, batch } = change;
    const remarks = reason.trim() || undefined;
    if (target === 'on_hold' && !remarks) return;
    setSaving(true);
    try {
      const ids = records.map((row) => row.id);
      const response = batch
        ? await adminApiService.updateInvoiceStatuses(ids, target, remarks)
        : await adminApiService.updateInvoiceStatus(ids[0], target, remarks);
      if (response.code !== 20000) throw new Error(response.msg || '更新开票状态失败');
      showToast(response.msg || `${actions[target].label}成功`, 'success');
      setSelectedRows((current) => {
        const next = new Map(current);
        ids.forEach((id) => next.delete(id));
        return next;
      });
      setChange(null);
      await load();
    } catch (error) {
      showToast(error instanceof Error ? error.message : '更新开票状态失败', 'error');
    } finally {
      setSaving(false);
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
      anchor.download = `${historyOnly ? '暂缓开票记录-请勿开具' : 'invoice-orders'}-${new Date().toISOString().slice(0, 10)}.csv`;
      anchor.click();
      URL.revokeObjectURL(url);
    } catch {
      showToast('导出开票订单失败', 'error');
    } finally {
      setExporting(false);
    }
  };

  const openCopy = async () => {
    setCopying(true);
    try {
      const blob = await adminApiService.exportInvoices(exportParams);
      const preview = invoiceSummaryFromCsv(await blob.text());
      if (!preview) { showToast('没有可复制的开票记录', 'warning'); return; }
      setInvoiceSummaryPreview(preview);
      copyModal.onOpen();
    } catch {
      showToast('生成复制文本失败', 'error');
    } finally {
      setCopying(false);
    }
  };

  const copyText = async (text: string, successMessage: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast(successMessage, 'success');
    } catch {
      showToast('复制失败，请在编辑框中手动复制', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div className="flex items-center gap-3">
          <FileText className="h-7 w-7 text-primary" />
          <div><h1 className="text-2xl font-bold">开票管理</h1><p className="text-sm text-default-500">处理开票申请，并按筛选或选中记录导出财务明细</p></div>
        </div>
        <div className="flex flex-wrap gap-2">
          {canUpdate && targets.map((target) => {
            const action = actions[target];
            if (status !== 'all' && !action.from.includes(status)) return null;
            const eligible = selected.filter((row) => canTransition(row, target));
            return (
              <Button key={target} color={action.color} variant="flat" isDisabled={!eligible.length || saving}
                onPress={() => confirmChange(target, eligible, true)}>
                批量{action.label}{eligible.length ? `（${eligible.length}）` : ''}
              </Button>
            );
          })}
          {canExport && !historyOnly && <Button startContent={<Copy size={16} />} onPress={openCopy} isLoading={copying} isDisabled={nothingExportable}>复制文本{selected.length ? `（${exportIds.length}）` : ''}</Button>}
          {canExport && <Button startContent={<Download size={16} />} onPress={exportCsv} isLoading={exporting} isDisabled={nothingExportable}>
            {historyOnly ? '导出暂缓记录' : '导出'}{selected.length ? `（${exportIds.length}）` : historyOnly ? '' : '当前筛选'}
          </Button>}
        </div>
      </div>

      <Card><CardBody className="flex flex-col gap-3 sm:flex-row">
        <Input value={queryInput} onValueChange={setQueryInput} onKeyDown={(event) => event.key === 'Enter' && applySearch()} placeholder="搜索订单号、用户名、邮箱、抬头或税号" startContent={<Search size={16} />} />
        <Select className="sm:max-w-44" selectedKeys={[status]} onSelectionChange={(keys) => { setStatus(String(Array.from(keys)[0] || 'all')); setPage(1); setSelectedRows(new Map()); }} aria-label="开票状态">
          <SelectItem key="all">全部开票状态</SelectItem><SelectItem key="awaiting_payment">待支付</SelectItem>
          <SelectItem key="pending_issue">待开票</SelectItem><SelectItem key="processing">开票中</SelectItem>
          <SelectItem key="on_hold">暂缓开票</SelectItem>
          <SelectItem key="issued">已开票</SelectItem><SelectItem key="cancelled">已取消</SelectItem>
          <SelectItem key="payment_exception">异常到账</SelectItem>
        </Select>
        <Button color="primary" onPress={applySearch}>搜索</Button>
        <Button isIconOnly variant="flat" onPress={load} aria-label="刷新"><RefreshCw size={16} /></Button>
      </CardBody></Card>

      <div className="flex items-center gap-2 text-sm text-default-600">
        <span>共 {total} 条</span>{selected.length > 0 && <Chip color="primary" variant="flat" size="sm">已选 {selected.length} 条</Chip>}
        {historyOnly && <span className="text-warning-700">仅供核对，暂缓记录请勿开具。恢复后将回到待开票。</span>}
        {status === 'all' && canExport && <span>复制和导出自动排除暂缓记录</span>}
      </div>

      <Table aria-label="开票订单列表" classNames={{ wrapper: 'overflow-x-auto', table: 'min-w-[1120px]' }}>
        <TableHeader>
          <TableColumn width={56}><Checkbox aria-label="选择当前页全部开票记录" isSelected={allOnPageSelected} isIndeterminate={someOnPageSelected} onValueChange={togglePage} /></TableColumn>
          <TableColumn>订单 / 用户</TableColumn><TableColumn>开票主体</TableColumn><TableColumn>金额</TableColumn>
          <TableColumn>状态</TableColumn><TableColumn>时间</TableColumn><TableColumn>操作</TableColumn>
        </TableHeader>
        <TableBody emptyContent="没有符合条件的开票订单" isLoading={loading} loadingContent={<Spinner />}>
          {rows.map((record) => (
            <TableRow key={record.id}>
              <TableCell><Checkbox aria-label={`选择开票记录 ${record.order_id}`} isSelected={selectedRows.has(record.id)} onValueChange={(selected) => toggleRow(record, selected)} /></TableCell>
              <TableCell><div className="space-y-1"><code className="text-xs">{record.order_id}</code><p className="text-xs text-default-500">#{record.user_id} {record.user_email}</p><div className="flex flex-wrap items-center gap-1"><p className="text-xs">{record.package_name}</p>{record.pricing_type === 'team' && <Chip size="sm" color="secondary" variant="flat">团队 #{record.team_id}</Chip>}</div></div></TableCell>
              <TableCell><div className="space-y-1"><p>{record.title}</p><code className="text-xs text-default-500">{record.tax_number}</code></div></TableCell>
              <TableCell><div className="space-y-1 text-sm"><p>实付 ¥{record.paid_amount ?? record.payable_amount}</p><p className="text-default-500">{record.pricing_type === 'team' ? '席位原价' : '套餐原价'} ¥{record.original_amount ?? record.base_amount}</p>{Number(record.discount_amount || 0) > 0 && <p className="text-success">{record.pricing_type === 'team' ? '团队折扣' : `优惠码 ${record.promotion_code || ''}`}：-¥{Number(record.discount_amount).toFixed(2)}</p>}{Number(record.cashback_credit_amount || 0) > 0 && <p className="text-success">返现抵扣：-¥{Number(record.cashback_credit_amount).toFixed(2)}</p>}{Number(record.invoice_base_amount || 0) > 0 && <p className="text-default-500">开票计价基数 ¥{Number(record.invoice_base_amount).toFixed(2)}</p>}{Number(record.surcharge_amount || 0) > 0 && <p className="text-warning">开票加价 +¥{Number(record.surcharge_amount).toFixed(2)}</p>}</div></TableCell>
              <TableCell>
                <Chip size="sm" color={record.invoice_status === 'issued' ? 'success' : record.invoice_status === 'processing' ? 'primary' : record.invoice_status === 'pending_issue' || record.invoice_status === 'on_hold' ? 'warning' : 'default'} variant="flat">{statusLabels[record.invoice_status]}</Chip>
                {record.invoice_status === 'on_hold' && (
                  <div className="mt-1 min-w-28 max-w-56 break-words text-xs text-default-600">
                    <p>{record.invoice_status_history?.at(-1)?.reason}</p>
                    <p className="text-default-500">操作人：{record.invoice_status_history?.at(-1)?.by}</p>
                  </div>
                )}
              </TableCell>
              <TableCell><div className="text-xs"><p>支付：{record.paid_at || '-'}</p><p>开票：{record.invoice_issued_at || '-'}</p>{record.invoice_status_history?.length ? <p className="text-default-500">最近流转：{record.invoice_status_history.at(-1)?.at}</p> : null}</div></TableCell>
              <TableCell>
                {canUpdate && canTransition(record, 'cancelled') ? (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {targets.map((target) => canTransition(record, target) && (
                      <Button key={target} size="sm" color={actions[target].color} isDisabled={saving}
                        variant={target === 'cancelled' ? 'light' : 'flat'} onPress={() => confirmChange(target, [record], false)}>
                        {actions[target].label}
                      </Button>
                    ))}
                    {record.invoice_status !== 'on_hold' && <Button size="sm" variant="light" onPress={() => openAmountEditor(record)}>修改金额</Button>}
                  </div>
                ) : '-'}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>

      <div className="flex flex-col items-center justify-between gap-3 sm:flex-row">
        <div className="flex items-center gap-2 text-sm text-default-600"><span>每页</span><Select aria-label="每页数量" selectedKeys={[String(pageSize)]} onSelectionChange={(keys) => { setPageSize(Number(Array.from(keys)[0] || 20)); setPage(1); }} className="w-24"><SelectItem key="10">10</SelectItem><SelectItem key="20">20</SelectItem><SelectItem key="50">50</SelectItem><SelectItem key="100">100</SelectItem></Select><span>条，共 {total} 条</span></div>
        <Pagination page={page} total={totalPages} onChange={setPage} showControls color="primary" />
      </div>

      <Modal isOpen={copyModal.isOpen} onClose={copyModal.onClose} size="4xl" scrollBehavior="inside">
        <ModalContent><ModalHeader>开票信息简版</ModalHeader><ModalBody><div className="space-y-2"><p className="text-sm text-default-500">开票信息简版，每条记录一行。</p><Textarea aria-label="开票信息简版文本" value={invoiceSummaryPreview} onValueChange={setInvoiceSummaryPreview} minRows={12} /></div></ModalBody><ModalFooter><Button variant="light" onPress={copyModal.onClose}>关闭</Button><Button color="primary" startContent={<Copy size={16} />} onPress={() => copyText(invoiceSummaryPreview, '开票信息简版已复制')}>复制开票信息</Button></ModalFooter></ModalContent>
      </Modal>

      <Modal isOpen={change !== null} onOpenChange={(open) => { if (!open && !saving) setChange(null); }} size="md" placement="center">
        <ModalContent>
          {change && <>
            <ModalHeader>确认{change.batch ? '批量' : ''}{actions[change.target].label}</ModalHeader>
            <ModalBody className="gap-3">
              <p className="text-sm">{change.batch
                ? `已选 ${selected.length} 条，本次处理 ${change.records.length} 条`
                : `${change.records[0].order_id} · ${change.records[0].title}`}
                {' · 实付合计 ¥'}{(change.records.reduce((sum, row) => sum + Math.round(row.paid_amount * 100), 0) / 100).toFixed(2)}
              </p>
              <p className="text-sm text-default-600">{actions[change.target].hint}</p>
              {change.target === 'on_hold' && <>
                <div className="flex flex-wrap gap-2">
                  {holdReasons.map((preset) => <Button key={preset} size="sm" variant="flat" onPress={() => setReason(preset)}>{preset}</Button>)}
                </div>
                <Textarea label="暂缓原因（仅后台可见）" isRequired maxLength={200} value={reason} onValueChange={setReason}
                  minRows={2} placeholder="选择上方原因或自行填写，可补充备注" />
              </>}
              {change.target === 'cancelled' && <Textarea label="取消原因（选填）" value={reason} onValueChange={setReason} minRows={2} placeholder="例：用户重复申请 / 抬头填写错误" />}
            </ModalBody>
            <ModalFooter>
              <Button variant="light" isDisabled={saving} onPress={() => setChange(null)}>返回</Button>
              <Button color={actions[change.target].color} isLoading={saving} isDisabled={change.target === 'on_hold' && !reason.trim()} onPress={submitChange}>
                确认{actions[change.target].label}
              </Button>
            </ModalFooter>
          </>}
        </ModalContent>
      </Modal>

      <Modal isOpen={amountTarget !== null} onOpenChange={(open) => { if (!open && !amountSaving) setAmountTarget(null); }} size="sm" placement="center">
        <ModalContent>
          <ModalHeader>修改开票金额</ModalHeader>
          <ModalBody className="gap-3">
            <p className="text-xs text-default-500">
              订单 {amountTarget?.order_id} · {amountTarget?.title}；仅待开票/开票中可改，修改会记入状态流转历史。
            </p>
            <Input
              label="最终开票金额（元）"
              type="number"
              value={amountValue}
              onValueChange={setAmountValue}
              min={0.01}
              step={0.01}
              isRequired
              autoFocus
            />
          </ModalBody>
          <ModalFooter>
            <Button variant="light" isDisabled={amountSaving} onPress={() => setAmountTarget(null)}>取消</Button>
            <Button color="primary" isLoading={amountSaving} isDisabled={!amountValue.trim() || Number(amountValue) <= 0} onPress={() => void submitAmount()}>确认修改</Button>
          </ModalFooter>
        </ModalContent>
      </Modal>
    </div>
  );
};

export default InvoicesManagePage;
