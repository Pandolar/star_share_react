import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Button, Card, CardBody, Input, Pagination, Select, SelectItem, Spinner, Table, TableBody, TableCell, TableColumn, TableHeader, TableRow } from '@heroui/react';
import { useSearchParams } from 'react-router-dom';
import { distributorCustomerApi, adminDistributorCustomerApi, Customer } from '../../services/distributorCustomerApi';

const statusOptions = [{ key: 'all', label: '全部状态' }, { key: 'paid', label: '已付费' }, { key: 'unpaid', label: '未付费' }, { key: 'redeemed', label: '已兑换' }, { key: 'active', label: '有效权益' }, { key: 'expired', label: '已过期' }];
const pageSize = 20;
const DistributorCustomersPage: React.FC<{ admin?: boolean }> = ({ admin = false }) => {
  const [params] = useSearchParams();
  const [items, setItems] = useState<Customer[]>([]); const [summary, setSummary] = useState({ customers: 0, active: 0, today: 0, paid_customers: 0 });
  const [search, setSearch] = useState(''); const [status, setStatus] = useState('all'); const [site, setSite] = useState(''); const [fromDate, setFromDate] = useState(''); const [toDate, setToDate] = useState(''); const [page, setPage] = useState(1); const [total, setTotal] = useState(0); const [loading, setLoading] = useState(true); const [error, setError] = useState(''); const [selected, setSelected] = useState<Customer | null>(null);
  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const request = admin ? adminDistributorCustomerApi : distributorCustomerApi;
      const d = await request.list({current_page: page, page_size: pageSize, search: search || undefined,
        paid: status === 'all' ? undefined : status, site_id: site ? Number(site) : undefined,
        from_date: fromDate || undefined, to_date: toDate || undefined,
        distributor_id: admin ? Number(params.get('distributor_id')) || undefined : undefined});
      setItems(d.items);
      setSummary({customers: d.summary.customers || 0, active: d.summary.active || 0, today: d.summary.today || 0, paid_customers: d.summary.paid_customers || 0});
      setTotal(d.total || 0);
    } catch (e) { setError(e instanceof Error ? e.message : '加载失败'); }
    finally { setLoading(false); }
  }, [admin, page, search, status, site, fromDate, toDate, params]);
  useEffect(() => { void load(); }, [load]);
  const reset = () => { setPage(1); setSearch(''); setStatus('all'); setSite(''); setFromDate(''); setToDate(''); };
  return <main className="space-y-5"><header className="flex flex-wrap items-end justify-between gap-3"><div><h1 className="text-2xl font-semibold">客户</h1><p className="text-sm text-default-500">仅显示当前代理名下的专属注册客户，联系方式已保护</p></div><Button variant="flat" onPress={reset}>重置筛选</Button></header>
    <Card><CardBody className="grid gap-3 md:grid-cols-3 xl:grid-cols-6"><Input label="搜索" placeholder="用户名、邮箱或手机" value={search} onValueChange={v => { setSearch(v); setPage(1); }} /><Select label="客户状态" selectedKeys={[status]} onSelectionChange={keys => { setStatus(String(Array.from(keys)[0] || 'all')); setPage(1); }}>{statusOptions.map(o => <SelectItem key={o.key}>{o.label}</SelectItem>)}</Select><Input label="站点 ID" type="number" value={site} onValueChange={v => { setSite(v); setPage(1); }} /><Input label="开始日期" type="date" value={fromDate} onValueChange={v => { setFromDate(v); setPage(1); }} /><Input label="结束日期" type="date" value={toDate} onValueChange={v => { setToDate(v); setPage(1); }} /><Button color="primary" className="self-end" onPress={() => { setPage(1); void load(); }} isLoading={loading}>查询</Button></CardBody></Card>
    {error && <Alert color="danger" title={error} />}
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4"><Card><CardBody><span className="text-sm text-default-500">客户总数</span><strong className="text-2xl">{summary.customers}</strong></CardBody></Card><Card><CardBody><span className="text-sm text-default-500">今日新增</span><strong className="text-2xl">{summary.today}</strong></CardBody></Card><Card><CardBody><span className="text-sm text-default-500">付费客户</span><strong className="text-2xl">{summary.paid_customers}</strong></CardBody></Card><Card><CardBody><span className="text-sm text-default-500">有效权益</span><strong className="text-2xl">{summary.active}</strong></CardBody></Card></div>
    {loading ? <Spinner label="加载中…" /> : <><Table aria-label="客户列表"><TableHeader><TableColumn>客户</TableColumn><TableColumn>站点</TableColumn><TableColumn>付费金额</TableColumn><TableColumn>现金 / CDK</TableColumn><TableColumn>注册时间</TableColumn><TableColumn>权益</TableColumn><TableColumn>操作</TableColumn></TableHeader><TableBody emptyContent="暂无客户">{items.map(c => <TableRow key={c.id}><TableCell>{c.username || `客户 #${c.id}`}</TableCell><TableCell>{c.site_name || c.registration_site_id || '—'}</TableCell><TableCell>¥{c.paid_total || '0.00'}</TableCell><TableCell>{c.paid_count || 0} / {c.redeemed_count || 0}</TableCell><TableCell>{c.created_at?.slice(0, 10) || '—'}</TableCell><TableCell>{c.packages.filter(p => p.status === 'active').map(p => `${p.package_name || '套餐'}${p.expires_at ? `（至 ${p.expires_at.slice(0, 10)}）` : ''}`).join('、') || '—'}</TableCell><TableCell><Button size="sm" variant="light" onPress={() => setSelected(c)}>详情</Button></TableCell></TableRow>)}</TableBody></Table><div className="flex justify-center"><Pagination showControls page={page} total={Math.max(1, Math.ceil(total / pageSize))} onChange={setPage} /></div></>}
    {selected && <Card><CardBody className="gap-2"><div className="flex justify-between"><h2 className="text-lg font-semibold">客户详情：{selected.username || `客户 #${selected.id}`}</h2><Button size="sm" variant="light" onPress={() => setSelected(null)}>关闭</Button></div><p className="text-sm text-default-500">站点：{selected.site_name || selected.registration_site_id || '—'}　付费总额：¥{selected.paid_total || '0.00'}　现金订单：{selected.paid_count || 0}　CDK兑换：{selected.redeemed_count || 0}</p><div className="divide-y divide-divider">{selected.packages.map(p => <div className="py-2 text-sm" key={p.id}>{p.package_name || '套餐'} · {p.way === 'exchange' ? 'CDK兑换' : '在线购买'} · {p.status}{p.expires_at ? ` · 到期 ${p.expires_at}` : ' · 永不过期'}</div>)}</div></CardBody></Card>}
  </main>;
};
export default DistributorCustomersPage;
