import { Button } from '@heroui/react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAdminAuth } from '../../contexts/AdminAuthContext';
import { adminDistributorCustomerApi, distributorCustomerApi } from '../../services/distributorCustomerApi';
import type { Customer } from '../../services/distributorCustomerApi';
import { positiveId, SalesDrawer, SalesFilters, SalesRows, SalesStats, useSalesList, useSalesReturn, useSalesView } from './DistributorSalesView';

const customerName = (customer: Customer) => customer.username || `客户 #${customer.id}`;
const siteName = (customer: Customer) => customer.site_name || (customer.registration_site_id ? `站点 #${customer.registration_site_id}` : '—');
const customerAmount = (customer: Customer) => `¥${customer.paid_total || '0.00'}`;
const activePackages = (customer: Customer) => customer.packages.filter(item => item.status === 'active').map(item => (
  `${item.package_name || '套餐'}${item.expires_at ? `（至 ${item.expires_at.slice(0, 10)}）` : ''}`
)).join('、') || '—';

export default function DistributorCustomersPage({ admin = false }: { admin?: boolean }) {
  const view = useSalesView(admin);
  const { data, loading, error, refresh } = useSalesList(view, (admin ? adminDistributorCustomerApi : distributorCustomerApi).list);
  const { can } = useAdminAuth();
  const detailId = positiveId(view.params.get('detail'));
  const selected = data?.items.find(customer => customer.id === detailId);
  const navigate = useNavigate();
  const location = useLocation();
  const rememberReturn = useSalesReturn(Boolean(data && !loading));
  const openOrders = (id: number) => {
    const next = new URLSearchParams({ customer_id: String(id) });
    if (view.query.site_id) next.set('site', String(view.query.site_id));
    if (view.query.distributor_id) next.set('distributor_id', String(view.query.distributor_id));
    // The customer date range applies to registration, not to that customer's orders.
    const salesReturn = rememberReturn(location.pathname + location.search);
    navigate(`${admin ? '/star-admin/distributor-orders' : '/distributor/orders'}?${next}`, { state: { salesReturn } });
  };
  const summary = data?.summary;
  return <main className="space-y-5">
    <header>
      <h1 className="text-2xl font-semibold">客户</h1>
      <p className="text-sm text-default-500">仅显示当前代理名下的专属注册客户，联系方式已脱敏。</p>
    </header>
    <SalesFilters view={view} sites={data?.sites || []} loading={loading} refresh={refresh} />
    {summary && <SalesStats values={[
      ['客户总数', summary.customers], ['今日新增', summary.today ?? 0],
      ['付费客户', summary.paid_customers ?? 0], ['有效权益', summary.active],
    ]} />}
    <SalesRows view={view} loading={loading} error={error} caption="客户列表" empty="暂无客户" items={data?.items} total={data?.total ?? 0}
      columns={[
        { label: '客户', cell: customerName },
        { label: '站点', cell: siteName },
        { label: '付费金额', cell: customerAmount },
        { label: '现金 / CDK', cell: customer => `${customer.paid_count ?? 0} / ${customer.redeemed_count ?? 0}` },
        { label: '注册时间', cell: customer => customer.created_at?.slice(0, 10) || '—' },
        { label: '有效权益', cell: activePackages },
        { label: '操作', cell: customer => <Button size="sm" variant="flat" isDisabled={loading}
          onPress={() => view.update({ detail: String(customer.id) }, true)}>详情</Button> },
      ]} />
    <SalesDrawer open={Boolean(selected)} onClose={() => view.update({ detail: '' }, true)} title="客户详情"
      footer={selected && (!admin || can('commission.read')) && <Button color="primary" onPress={() => openOrders(selected.id)}>查看该客户订单</Button>}>
      {selected && <>
        <section className="space-y-2">
          <h2 className="font-semibold">{customerName(selected)}</h2>
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <div><dt className="text-default-500">客户 ID</dt><dd>{selected.id}</dd></div>
            <div><dt className="text-default-500">邮箱</dt><dd className="break-all">{selected.email || '—'}</dd></div>
            <div><dt className="text-default-500">注册站点</dt><dd>{siteName(selected)}</dd></div>
            <div><dt className="text-default-500">付费金额</dt><dd>{customerAmount(selected)}</dd></div>
            <div><dt className="text-default-500">现金订单</dt><dd>{selected.paid_count ?? 0}</dd></div>
            <div><dt className="text-default-500">CDK 兑换</dt><dd>{selected.redeemed_count ?? 0}</dd></div>
          </dl>
        </section>
        <section className="space-y-2 border-t border-divider pt-3">
          <h3 className="font-medium">权益记录</h3>
          {selected.packages.length ? <ul className="divide-y divide-divider text-sm">
            {selected.packages.map(item => <li key={item.id} className="py-2">
              {item.package_name || '套餐'} · {item.way === 'exchange' ? 'CDK 兑换' : '在线购买'} · {item.status}
              {item.expires_at && ` · 到期 ${item.expires_at.slice(0, 10)}`}
            </li>)}
          </ul> : <p className="text-sm text-default-500">暂无权益记录</p>}
        </section>
      </>}
    </SalesDrawer>
  </main>;
}
