import { useLocation, useNavigate } from 'react-router-dom';
import { Button } from '../../admin/ui';
import { adminDistributorCustomerApi, distributorCustomerApi } from '../../services/distributorCustomerApi';
import type { SellerOrder } from '../../services/distributorCustomerApi';
import { orderStatuses, positiveId, SalesDrawer, SalesFilters, SalesRows, SalesStats, useSalesList, useSalesView } from './DistributorSalesView';
import type { SalesReturn } from './DistributorSalesView';

const statusLabels = Object.fromEntries(orderStatuses);
const kindLabels = { cash: '现金购买', cdk: 'CDK 兑换' };

function OrderDetail({ order, admin }: { order: SellerOrder; admin: boolean }) {
  const { quote, income } = order;
  return (
    <>
      <p className="break-all font-medium text-[var(--a-fg)]">{order.order_id}</p>
      <dl className="grid grid-cols-2 gap-3 text-[13px]">
        <div><dt className="text-xs text-[var(--a-fg-muted)]">客户</dt><dd className="text-[var(--a-fg)]">{order.user_id ? `${order.username || '客户'} #${order.user_id}` : '未关联客户'}</dd></div>
        <div><dt className="text-xs text-[var(--a-fg-muted)]">站点</dt><dd className="text-[var(--a-fg)]">{order.site_name || order.site_id || '—'}</dd></div>
        <div><dt className="text-xs text-[var(--a-fg-muted)]">套餐</dt><dd className="text-[var(--a-fg)]">{order.package_name || '—'}</dd></div>
        <div><dt className="text-xs text-[var(--a-fg-muted)]">来源</dt><dd className="text-[var(--a-fg)]">{kindLabels[order.kind]}</dd></div>
        <div><dt className="text-xs text-[var(--a-fg-muted)]">金额</dt><dd className="tabular-nums text-[var(--a-fg)]">{order.kind === 'cash' ? `¥${order.amount}` : '—'}</dd></div>
        <div><dt className="text-xs text-[var(--a-fg-muted)]">状态</dt><dd className="text-[var(--a-fg)]">{statusLabels[order.status] || order.status}</dd></div>
        <div><dt className="text-xs text-[var(--a-fg-muted)]">创建时间</dt><dd className="tabular-nums text-[var(--a-fg)]">{order.created_at?.slice(0, 16).replace('T', ' ') || '—'}</dd></div>
        <div><dt className="text-xs text-[var(--a-fg-muted)]">支付时间</dt><dd className="tabular-nums text-[var(--a-fg)]">{order.paid_at?.slice(0, 16).replace('T', ' ') || '—'}</dd></div>
      </dl>
      <section className="space-y-2 border-t border-[var(--a-border)] pt-3 text-[13px]">
        <h2 className="text-[14px] font-semibold text-[var(--a-fg)]">{admin ? '分销收益' : '我的收益'}</h2>
        <p className="text-base font-semibold tabular-nums text-[var(--a-success)]">{income ? `¥${income}` : '—'}</p>
        {income && quote && (
          <div className="space-y-1 leading-5 text-[var(--a-fg)]">
            <p>成交价 ¥{quote.price} · 参考价 ¥{quote.main_price}</p>
            <p>结算价 ¥{quote.floor}</p>
            {Number(quote.premium_fee) > 0 && (
              <p>超额服务费 ¥{quote.premium_fee}（¥{quote.premium_amount} × {Number((Number(quote.premium_fee_rate) * 100).toFixed(4))}%）</p>
            )}
            {admin && <p>平台收入 ¥{quote.platform} · 分销收益 ¥{quote.commission}</p>}
            {admin && Number(order.sub_income) > 0 && <p>含二级收益 ¥{order.sub_income}</p>}
            <p className="text-xs text-[var(--a-fg-muted)]">按下单时的规则计算，后续调价不影响本单。</p>
          </div>
        )}
      </section>
    </>
  );
}

export default function DistributorOrdersPage({ admin = false }: { admin?: boolean }) {
  const view = useSalesView(admin, true);
  const { data, loading, error, refresh } = useSalesList(view, (admin ? adminDistributorCustomerApi : distributorCustomerApi).orders);
  const detailId = positiveId(view.params.get('detail'));
  const selected = data?.items.find(order => order.id === detailId);
  const navigate = useNavigate();
  const location = useLocation();
  const salesReturn: SalesReturn | undefined = location.state?.salesReturn;

  return (
    <main className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-semibold text-[var(--a-fg)]">订单</h1>
          <p className="mt-1 text-[13px] text-[var(--a-fg-muted)]">
            明细仅显示当前代理销售的订单，CDK 订单不展示兑换码。
          </p>
        </div>
        {salesReturn && (
          <Button
            variant="ghost"
            onClick={() => navigate(salesReturn.to, {
              state: { restoreSalesScroll: salesReturn.y }, replace: true,
            })}
          >
            返回客户列表
          </Button>
        )}
      </header>
      <SalesFilters view={view} sites={data?.sites || []} loading={loading} refresh={refresh} />
      {data && (
        <>
          {data.scope === 'team' && (
            <p className="text-[13px] text-[var(--a-fg-muted)]">
              以下统计包含本人及直属二级代理；订单明细仅显示本人销售。
            </p>
          )}
          <SalesStats values={[
            ['订单总数', data.summary.orders], ['已支付现金订单', data.summary.cash],
            ['现金销售额', `¥${data.summary.cash_amount ?? '0.00'}`], ['CDK 订单', data.summary.cdk],
          ]} />
        </>
      )}
      <SalesRows
        view={view}
        loading={loading}
        error={error}
        caption="销售订单"
        empty="暂无本人销售订单"
        items={data?.items}
        total={data?.total ?? 0}
        columns={[
          { label: '订单号', cell: order => <span className="break-all">{order.order_id}</span> },
          { label: '客户', cell: order => order.user_id ? (order.username || `客户 #${order.user_id}`) : '未关联客户' },
          { label: '站点', cell: order => order.site_name || order.site_id || '—' },
          { label: '套餐', cell: order => order.package_name || '—' },
          { label: '来源', cell: order => kindLabels[order.kind] },
          { label: '金额', cell: order => <span className="tabular-nums">{order.kind === 'cash' ? `¥${order.amount}` : '—'}</span> },
          { label: admin ? '分销收益' : '我的收益', cell: order => <span className="tabular-nums">{order.income ? `¥${order.income}` : '—'}</span> },
          { label: '状态', cell: order => statusLabels[order.status] || order.status },
          { label: '时间', cell: order => <span className="whitespace-nowrap tabular-nums">{(order.paid_at || order.created_at)?.slice(0, 16).replace('T', ' ') || '—'}</span> },
          {
            label: '操作',
            cell: order => (
              <Button
                size="xs"
                variant="secondary"
                disabled={loading}
                onClick={() => view.update({ detail: String(order.id) }, true)}
              >
                详情
              </Button>
            ),
          },
        ]}
      />
      <SalesDrawer open={Boolean(selected)} title="订单详情" onClose={() => view.update({ detail: '' }, true)}>
        {selected && <OrderDetail order={selected} admin={admin} />}
      </SalesDrawer>
    </main>
  );
}
