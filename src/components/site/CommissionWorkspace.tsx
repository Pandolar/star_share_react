import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Button, Card, CardBody, Input, Modal, ModalBody, ModalContent, ModalFooter, ModalHeader, Pagination, Select, SelectItem, Tab, Tabs, Textarea } from '@heroui/react';
import { ChevronLeft, ChevronRight, Clipboard, Download, RefreshCw } from 'lucide-react';
import siteApi, { siteData } from '../../services/siteApi';
import type { CommissionLedger, CommissionSummary, DistributorSite, PageQuery, SiteOrder } from '../../types/site';
import { useAdminAuth } from '../../contexts/AdminAuthContext';
import { showToast } from '../Toast';
import AdminDistributorSelect from './AdminDistributorSelect';

const emptySummary: CommissionSummary = { timezone: 'Asia/Shanghai', period_start: '', period_end: '', as_of: '', distributor_id: null, distributor_name: null, site_id: null, sales_order_count: 0, sales_amount: '0.00', sales_scope: null, opening_net_commission: '0.00', period_commission: '0.00', period_refund_commission: '0.00', period_refund_amount: '0.00', period_net_commission: '0.00', closing_net_commission: '0.00', lifetime_net_commission: '0.00', transferred_total: '0.00', available_to_transfer: '0.00', reconciliation_text: '' };
/** 管理员端保留会计口径的全部指标 */
const adminSummaryLabels: Record<string, string> = { sales_amount: '本期现金销售额', transferred_total: '累计已划转至余额', available_to_transfer: '可划转净佣金', opening_net_commission: '期初累计净佣金', period_commission: '本期新增佣金', period_refund_commission: '本期佣金冲减', period_net_commission: '本期净佣金', closing_net_commission: '期末累计净佣金', lifetime_net_commission: '截至统计时间累计净佣金', period_refund_amount: '本期登记现金退款' };
/** 代理端折叠区里的口径说明 */
const distributorDetailLabels: Record<string, string> = { opening_net_commission: '期初累计净收益', transferred_total: '累计已划转至余额', closing_net_commission: '期末累计净收益', lifetime_net_commission: '截至现在累计净收益', period_refund_amount: '本期登记的现金退款' };
const statuses: Record<string, string> = { pending: '待支付', paid: '已支付', failed: '失败', cancelled: '已取消', accrual: '收益入账', refund: '退款扣回', sub_accrual: '二级收益入账', sub_refund: '二级退款扣回', transfer_out: '划转至进货余额' };
const adminStatuses: Record<string, string> = { ...statuses, pending: '待处理', accrual: '计提', refund: '退款冲减', sub_accrual: '二级佣金计提', sub_refund: '二级佣金退款冲减', transfer_out: '划转至进货余额' };
type Section = 'orders' | 'ledger';
interface Props { distributor?: boolean; fixedSiteId?: number; initialSiteId?: number | null; }

const shanghaiMonth = () => { const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit' }).formatToParts(new Date()); const year = parts.find((part) => part.type === 'year')?.value || '1970'; const month = parts.find((part) => part.type === 'month')?.value || '01'; return `${year}-${month}`; };
const shiftMonth = (month: string, delta: number) => { const [year, mon] = month.split('-').map(Number); const date = new Date(Date.UTC(year, mon - 1 + delta, 1)); return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`; };
const monthLabel = (month: string) => { const [year, mon] = month.split('-'); return `${year}年${Number(mon)}月`; };
const shortTime = (value?: string | null) => (value ? value.replace('T', ' ').slice(0, 16) : '-');

/** CSV 中文列名；未列出的字段按原字段名导出 */
const orderColumns: Array<[string, string]> = [['order_id', '订单号'], ['id', '记录ID'], ['site_id', '站点ID'], ['seller_distributor_username', '销售代理'], ['seller_is_sub_distributor', '是否二级代理'], ['source_domain', '成交域名'], ['status', '状态'], ['paid_amount', '实付金额'], ['commission_amount', '总收益'], ['sub_commission_amount', '二级收益'], ['my_commission', '我的收益'], ['commission_mode', '分成方式'], ['commission_rate', '分成比例'], ['created_at', '下单时间'], ['paid_at', '支付时间']];
const ledgerColumns: Array<[string, string]> = [['id', '流水ID'], ['order_id', '订单记录ID'], ['site_id', '站点ID'], ['distributor_id', '代理ID'], ['kind', '类型'], ['amount', '收益变动'], ['refund_amount', '现金退款'], ['basis_amount', '计算基数'], ['created_at', '时间'], ['remark', '备注']];
const csvCell = (value: unknown) => {
  let text = typeof value === 'object' && value !== null ? JSON.stringify(value) : String(value ?? '');
  if (/^[=+@\-\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
};
const readable = (key: string, value: unknown, names: Record<string, string>) => {
  if (key === 'status' || key === 'kind') return names[String(value)] || value;
  if (key === 'seller_is_sub_distributor') return value ? '是' : '否';
  if (key === 'commission_mode') return value === 'margin' ? '成本价模式' : value === 'rate' ? '比例分成' : value;
  if (key === 'commission_rate') return value === null || value === undefined || value === '' ? value : `${Number((Number(value) * 100).toFixed(2))}%`;
  return value;
};
function downloadCsv(rows: Array<Record<string, unknown>>, filename: string, columns: Array<[string, string]> | null, names: Record<string, string>) {
  const keys = columns ? columns.map(([key]) => key).filter((key) => rows.some((row) => key in row)) : Object.keys(rows[0]);
  const header = columns ? keys.map((key) => columns.find(([name]) => name === key)?.[1] || key) : keys;
  const body = rows.map((row) => keys.map((key) => csvCell(columns ? readable(key, row[key], names) : row[key])).join(','));
  const url = URL.createObjectURL(new Blob(['\uFEFF', [header.map(csvCell).join(','), ...body].join('\r\n')], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a'); link.href = url; link.download = filename; link.click(); URL.revokeObjectURL(url);
}

export default function CommissionWorkspace({ distributor = false, fixedSiteId, initialSiteId = null }: Props) {
  const { can } = useAdminAuth();
  const [tab, setTab] = useState<Section>('orders'); const [page, setPage] = useState(1); const [total, setTotal] = useState(0);
  const [owner, setOwner] = useState<number | null>(null); const [siteId, setSiteId] = useState(initialSiteId ? String(initialSiteId) : ''); const [status, setStatus] = useState('');
  const [month, setMonth] = useState(shanghaiMonth); const [customRange, setCustomRange] = useState(false); const [fromDate, setFromDate] = useState(''); const [toDate, setToDate] = useState('');
  const [summary, setSummary] = useState<CommissionSummary>(emptySummary); const [orders, setOrders] = useState<SiteOrder[]>([]); const [ledger, setLedger] = useState<CommissionLedger[]>([]);
  const [sites, setSites] = useState<DistributorSite[]>([]);
  const [loading, setLoading] = useState(false); const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const [refundOpen, setRefundOpen] = useState(false); const [orderId, setOrderId] = useState(''); const [amount, setAmount] = useState(''); const [remark, setRemark] = useState(''); const [requestKey, setRequestKey] = useState('');
  const requestSequence = useRef(0);
  const [loadedScope, setLoadedScope] = useState('');
  const names = distributor ? statuses : adminStatuses;
  const rangeActive = customRange && Boolean(fromDate && toDate);

  // 代理端用站点名称下拉代替手填站点 ID
  useEffect(() => {
    if (!distributor || fixedSiteId) return;
    let active = true;
    void siteApi.listDistributorSites({ current_page: 1, page_size: 100 }).then((response) => { if (active && response.code === 20000 && Array.isArray(response.data)) setSites(response.data); }).catch(() => undefined);
    return () => { active = false; };
  }, [distributor, fixedSiteId]);

  const range = useMemo(() => (rangeActive ? { from_date: fromDate, to_date: toDate } : { month }), [rangeActive, month, fromDate, toDate]);
  const query = useCallback((): PageQuery => ({ ...range, distributor_id: !distributor && owner ? owner : undefined, site_id: fixedSiteId ?? (siteId ? Number(siteId) : undefined) }), [range, distributor, owner, fixedSiteId, siteId]);
  const scope = JSON.stringify(query());
  const load = useCallback(async () => {
    const sequence = ++requestSequence.current;
    setLoading(true); setError(''); setLoadedScope(''); setSummary(emptySummary);
    try {
      const filter = query();
      const params = { ...filter, current_page: page, page_size: 20, status: status || undefined };
      const [summaryResponse, listResponse] = await Promise.all([
        siteApi.summary(filter, distributor),
        tab === 'orders' ? siteApi.orders(params, distributor) : siteApi.ledger(params, distributor),
      ]);
      const nextSummary = siteData(summaryResponse);
      if (listResponse.code !== 20000 || !Array.isArray(listResponse.data)) throw new Error(listResponse.msg || '明细加载失败');
      if (requestSequence.current !== sequence) return;
      setSummary(nextSummary); setLoadedScope(JSON.stringify(filter));
      if (tab === 'orders') setOrders(listResponse.data as SiteOrder[]);
      else setLedger(listResponse.data as CommissionLedger[]);
      setTotal(listResponse.total || 0);
    } catch (caught) {
      if (requestSequence.current !== sequence) return;
      setError(caught instanceof Error ? caught.message : '账务数据加载失败');
      setSummary(emptySummary); setOrders([]); setLedger([]); setTotal(0);
    } finally { if (requestSequence.current === sequence) setLoading(false); }
  }, [query, page, status, tab, distributor]);
  useEffect(() => { void load(); return () => { requestSequence.current += 1; }; }, [load]);

  const exportData = async (raw: boolean) => {
    setBusy(true);
    try {
      const result: Array<Record<string, unknown>> = [];
      const filter = { ...query(), status: status || undefined };
      let current = 1; let count = Infinity;
      while (result.length < count) {
        const params = { ...filter, current_page: current, page_size: 100 };
        const response = tab === 'orders' ? await siteApi.orders(params, distributor) : await siteApi.ledger(params, distributor);
        if (response.code !== 20000 || !Array.isArray(response.data)) throw new Error(response.msg || '导出失败');
        for (const row of response.data) result.push({ ...row });
        count = response.total ?? result.length;
        if (!response.data.length) break;
        current += 1;
      }
      if (!result.length) { showToast('当前筛选没有数据', 'warning'); return; }
      const period = rangeActive ? `${fromDate}_${toDate}` : month;
      const label = tab === 'orders' ? '订单明细' : (distributor ? '收益流水' : '佣金流水');
      downloadCsv(result, raw ? `${tab}-${period}.csv` : `${label}-${period}.csv`, raw ? null : tab === 'orders' ? orderColumns : ledgerColumns, names);
    } catch (caught) { showToast(caught instanceof Error ? caught.message : '导出失败', 'error'); }
    finally { setBusy(false); }
  };
  const submitRefund = async () => { setBusy(true); try { siteData(await siteApi.registerRefund({ order_id: Number(orderId), refund_amount: amount, request_key: requestKey, remark })); setRefundOpen(false); showToast('退款冲减已登记', 'success'); await load(); } catch (caught) { showToast(caught instanceof Error ? caught.message : '退款登记失败', 'error'); } finally { setBusy(false); } };
  const copySummary = async () => {
    if (loading || error || loadedScope !== scope || !summary.reconciliation_text) return;
    try { await navigator.clipboard.writeText(summary.reconciliation_text); showToast('对账摘要已复制', 'success'); }
    catch { showToast('无法访问剪贴板，请在安全浏览器环境重试', 'error'); }
  };
  const statusOptions = tab === 'orders' ? ['pending', 'paid', 'failed'] : ['accrual', 'refund'];
  const ready = !loading && !error && loadedScope === scope;
  const provisional = summary.period_end && Date.parse(summary.period_end) > Date.parse(summary.as_of);
  const resetPage = () => setPage(1);

  const periodPicker = <div className="flex flex-wrap items-end gap-3">
    {!customRange ? <div className="flex items-center gap-1 rounded-xl border border-default-200 p-1">
      <Button isIconOnly size="sm" variant="light" aria-label="上个月" onPress={() => { setMonth((value) => shiftMonth(value, -1)); resetPage(); }}><ChevronLeft size={16} /></Button>
      <span className="min-w-28 text-center font-medium tabular-nums">{monthLabel(month)}</span>
      <Button isIconOnly size="sm" variant="light" aria-label="下个月" isDisabled={month >= shanghaiMonth()} onPress={() => { setMonth((value) => shiftMonth(value, 1)); resetPage(); }}><ChevronRight size={16} /></Button>
    </div> : <>
      <Input size="sm" className="w-40" label="开始日期" labelPlacement="outside" type="date" value={fromDate} onValueChange={(value) => { setFromDate(value); resetPage(); }} />
      <Input size="sm" className="w-40" label="结束日期" labelPlacement="outside" type="date" value={toDate} onValueChange={(value) => { setToDate(value); resetPage(); }} />
    </>}
    <Button size="sm" variant="light" onPress={() => { setCustomRange((value) => !value); setFromDate(''); setToDate(''); resetPage(); }}>{customRange ? '恢复按月' : '自定义区间'}</Button>
    {customRange && !rangeActive && <span className="text-xs text-default-500">起止日期都填写后生效，当前仍显示 {monthLabel(month)}</span>}
  </div>;

  const filters = <div className="flex flex-wrap items-end gap-3">
    {!distributor && <div className="w-64"><AdminDistributorSelect value={owner} label="代理" emptyLabel="全部代理" description="" onChange={(value) => { setOwner(value); resetPage(); }} /></div>}
    {!fixedSiteId && (distributor
      ? <Select size="sm" className="w-56" label="站点" selectedKeys={[siteId || 'all']} onChange={(event) => { setSiteId(event.target.value === 'all' ? '' : event.target.value); resetPage(); }}>{[<SelectItem key="all">全部站点</SelectItem>, ...sites.map((site) => <SelectItem key={String(site.id)}>{site.name}</SelectItem>)]}</Select>
      : <Input size="sm" className="w-40" label="站点 ID" type="number" value={siteId} onValueChange={(value) => { setSiteId(value); resetPage(); }} />)}
    <Select size="sm" className="w-40" label="明细状态" selectedKeys={[status || 'all']} onChange={(event) => { setStatus(event.target.value === 'all' ? '' : event.target.value); resetPage(); }}>{['all', ...statusOptions].map((value) => <SelectItem key={value}>{value === 'all' ? '全部' : names[value]}</SelectItem>)}</Select>
  </div>;

  const actions = <div className="flex flex-wrap gap-2">
    <Button size="sm" variant="flat" startContent={<RefreshCw size={16} />} isLoading={loading} onPress={() => void load()}>刷新</Button>
    <Button size="sm" variant="flat" startContent={<Clipboard size={16} />} isDisabled={!ready || !summary.reconciliation_text} onPress={() => void copySummary()}>复制对账摘要</Button>
    <Button size="sm" variant="flat" startContent={<Download size={16} />} isDisabled={busy || !ready} onPress={() => void exportData(false)}>导出表格</Button>
    <Button size="sm" variant="light" isDisabled={busy || !ready} onPress={() => void exportData(true)}>导出原始字段</Button>
    {!distributor && can('commission.refund') && <Button size="sm" variant="flat" color="warning" isDisabled={busy} onPress={() => { setRequestKey(crypto.randomUUID()); setOrderId(''); setAmount(''); setRemark(''); setRefundOpen(true); }}>登记已完成退款</Button>}
  </div>;

  return <div className="space-y-5">
    {periodPicker}
    {distributor ? <>
      <div className="grid gap-4 sm:grid-cols-3">
        <Card shadow="sm"><CardBody className="gap-1 p-5"><p className="text-sm text-default-500">本期收益</p><p className="text-2xl font-semibold tabular-nums">¥{summary.period_commission}</p><p className="text-xs text-default-400">已支付订单入账</p></CardBody></Card>
        <Card shadow="sm"><CardBody className="gap-1 p-5"><p className="text-sm text-default-500">本期扣回</p><p className={`text-2xl font-semibold tabular-nums ${Number(summary.period_refund_commission) > 0 ? 'text-warning-600' : ''}`}>¥{summary.period_refund_commission}</p><p className="text-xs text-default-400">退款冲减，按登记月份计</p></CardBody></Card>
        <Card shadow="sm" className="border border-primary-200"><CardBody className="gap-1 p-5"><p className="text-sm text-default-500">本期净收益</p><p className="text-2xl font-semibold tabular-nums text-primary">¥{summary.period_net_commission}</p><p className="text-xs text-default-400">{summary.sales_order_count} 笔订单 · 销售额 ¥{summary.sales_amount}{summary.sales_scope === 'self_and_direct_children' ? '（含直属二级）' : ''}</p></CardBody></Card>
      </div>
      <details className="rounded-xl border border-default-200 px-4 py-3 text-sm">
        <summary className="cursor-pointer text-default-600">对账口径说明（期初、期末、累计）</summary>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{Object.entries(distributorDetailLabels).map(([key, label]) => <div key={key}><p className="text-xs text-default-500">{label}</p><p className="font-semibold tabular-nums">{summary[key as keyof CommissionSummary] == null ? '—' : `¥${summary[key as keyof CommissionSummary] as string}`}</p></div>)}</div>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-xs text-default-500">
          <li>本期净收益 = 期末累计净收益 − 期初累计净收益；退款按实际登记的月份扣回。</li>
          <li>收益只统计你本人入账的部分{summary.sales_scope === 'self_and_direct_children' ? '；销售额与订单数包含直属二级代理' : ''}。</li>
          <li>统计不代表已打款，线下打款不会清零累计值。{provisional ? '本期尚未结束，当前为截至现在的临时数据。' : ''}</li>
          {summary.as_of && <li>统计区间：{shortTime(summary.period_start)} 至 {shortTime(summary.period_end)}（北京时间，不含终点）；统计时间 {shortTime(summary.as_of)}。</li>}
        </ul>
      </details>
    </> : <>
      <Alert color="warning" title="统计不代表已打款，线下转账不清零累计值" description={provisional ? '统计周期尚未截止，当前显示截至统计时间的临时读数。' : '本期净佣金 = 期末累计净佣金 − 期初累计净佣金；退款按实际登记月份冲减。'} />
      {summary.as_of && <p className="text-xs text-default-500">北京时间区间：{summary.period_start} 至 {summary.period_end}（不含终点）；统计时间：{summary.as_of}</p>}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{Object.entries(adminSummaryLabels).map(([key, label]) => <Card key={key} shadow="sm"><CardBody className="gap-2 p-4"><p className="text-xs text-default-500">{label}</p><p className="text-xl font-semibold tabular-nums">{summary[key as keyof CommissionSummary] == null ? '—' : `¥${summary[key as keyof CommissionSummary] as string}`}</p></CardBody></Card>)}<Card shadow="sm"><CardBody className="gap-2 p-4"><p className="text-xs text-default-500">销售订单数</p><p className="text-xl font-semibold tabular-nums">{summary.sales_order_count}</p></CardBody></Card></div>
    </>}
    <Card shadow="none" className="border border-default-200"><CardBody className="gap-4 p-4">{filters}{actions}<p className="text-xs text-default-500">汇总不受明细状态筛选影响；选择某个站点时，摘要只代表该站点。</p></CardBody></Card>
    {error && <Alert color="danger" title="数据未加载" description={error} />}
    <Tabs aria-label="账务明细分类" selectedKey={tab} onSelectionChange={(key) => { setTab(String(key) as Section); setStatus(''); resetPage(); }} variant="underlined"><Tab key="orders" title="订单明细" /><Tab key="ledger" title={distributor ? '收益流水' : '佣金流水'} /></Tabs>
    <div className="overflow-x-auto rounded-xl border border-default-200"><table className="w-full min-w-[960px] text-left text-sm">
      {tab === 'orders' ? <>
        <thead className="bg-default-50"><tr><th className="p-3">订单</th><th className="p-3">销售代理</th><th className="p-3">成交域名</th><th className="p-3">实付</th>{distributor ? <><th className="p-3">我的收益</th><th className="p-3">二级收益</th></> : <th className="p-3">佣金</th>}<th className="p-3">状态</th><th className="p-3">支付时间</th></tr></thead>
        <tbody>{orders.map((order) => <tr key={order.id} className="border-t border-default-100 align-top">
          <td className="p-3"><p className="font-medium">{order.order_id}</p><p className="text-xs text-default-500">{sites.find((site) => site.id === order.site_id)?.name || `${order.seller_is_sub_distributor ? '二级站点' : '站点'} #${order.site_id ?? '-'}`}</p></td>
          <td className="p-3"><p className="font-medium">{order.seller_distributor_username || (order.seller_distributor_id ? `代理 #${order.seller_distributor_id}` : '未关联代理')}</p>{order.seller_distributor_id && <p className="text-xs text-default-500">{order.seller_is_sub_distributor ? '二级代理' : '一级代理'}</p>}</td>
          <td className="p-3"><code className="break-all text-xs">{order.source_domain || '历史记录 / 未知来源'}</code></td>
          <td className="p-3 tabular-nums">¥{order.paid_amount}</td>
          {distributor ? <>
            <td className="p-3 font-medium tabular-nums text-primary">¥{order.my_commission ?? order.commission_amount}{order.status !== 'paid' && <p className="text-xs font-normal text-default-400">支付后入账</p>}</td>
            <td className="p-3 tabular-nums text-default-500">{Number(order.sub_commission_amount || 0) > 0 ? `¥${order.sub_commission_amount}` : '—'}</td>
          </> : <td className="p-3 tabular-nums">¥{order.commission_amount}{order.commission_mode && <p className="text-xs text-default-500">{order.commission_mode === 'margin' ? '差价归代理（等效比例仅供参考）' : `分成比例 ${(Number(order.commission_rate || 0) * 100).toFixed(2).replace(/\.?0+$/, '')}%`}</p>}{Number(order.sub_commission_amount || 0) > 0 && <p className="text-xs text-default-500">其中二级 ¥{order.sub_commission_amount}</p>}</td>}
          <td className="p-3">{names[order.status] || order.status}</td><td className="p-3 text-default-500">{shortTime(order.paid_at)}</td>
        </tr>)}</tbody>
      </> : <>
        <thead className="bg-default-50"><tr><th className="p-3">流水 / 订单</th><th className="p-3">类型</th><th className="p-3">{distributor ? '收益变动' : '佣金变动'}</th><th className="p-3">现金退款</th><th className="p-3">时间 / 备注</th></tr></thead>
        <tbody>{ledger.map((entry) => <tr key={entry.id} className="border-t border-default-100"><td className="p-3">#{entry.id} / 订单记录 #{entry.order_id}</td><td className="p-3">{names[entry.kind]}</td><td className={`p-3 tabular-nums ${Number(entry.amount) < 0 ? 'text-warning-600' : ''}`}>¥{entry.amount}</td><td className="p-3 tabular-nums">¥{entry.refund_amount}</td><td className="p-3">{shortTime(entry.created_at)}<p className="text-xs text-default-500">{entry.remark}</p></td></tr>)}</tbody>
      </>}
    </table></div>
    {!total && !loading && <p className="py-5 text-center text-default-500">当前筛选暂无记录</p>}<Pagination page={page} total={Math.max(1, Math.ceil(total / 20))} onChange={setPage} />
    <Modal isOpen={refundOpen} onClose={() => !busy && setRefundOpen(false)} isDismissable={!busy}><ModalContent><ModalHeader>登记已完成退款</ModalHeader><ModalBody><Alert color="warning" title="此操作不会向支付渠道退款" description="仅登记已完成的现金退款并冲减佣金；请求幂等键不可重复用于其他金额或订单。" /><Input label="订单记录 ID" type="number" value={orderId} onValueChange={setOrderId} /><Input label="本次现金退款金额" type="number" min="0.01" step="0.01" value={amount} onValueChange={setAmount} /><Textarea label="完成退款的原因 / 凭证（必填）" value={remark} onValueChange={setRemark} maxLength={500} /></ModalBody><ModalFooter><Button variant="flat" isDisabled={busy} onPress={() => setRefundOpen(false)}>返回</Button><Button color="primary" isLoading={busy} isDisabled={!orderId || !Number.isFinite(Number(amount)) || Number(amount) <= 0 || !remark.trim()} onPress={() => void submitRefund()}>确认保存</Button></ModalFooter></ModalContent></Modal>
  </div>;
}
