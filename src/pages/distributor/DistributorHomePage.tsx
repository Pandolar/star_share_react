import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Button, Card, CardBody, Chip, Spinner } from '@heroui/react';
import { AlertTriangle, ArrowRight, RefreshCw, Users, ShoppingCart } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import siteApi, { siteData } from '../../services/siteApi';
import { useOutletContext } from 'react-router-dom';
import type { DistributorInfo } from '../../services/distributorApi';
import walletApi, { WalletSummary } from '../../services/walletApi';
import { showToast } from '../../components/Toast';
import { distributorCustomerApi } from '../../services/distributorCustomerApi';
import type { DistributorOverview, DistributorTodo, PriceNotice } from '../../types/site';

const statusLabels: Record<string, { label: string; color: 'success' | 'warning' | 'default' }> = {
    active: { label: '生效', color: 'success' },
    paused: { label: '暂停', color: 'default' },
    pending_approval: { label: '待审批', color: 'warning' },
};

/** 待办点击后去哪里处理 */
const todoTarget = (todo: DistributorTodo) => (
    todo.kind === 'sub_site_pending' ? '/distributor/sub-accounts' : `/distributor/sites?site=${todo.site_id}`
);

const Stat: React.FC<{ label: string; value: string; hint?: string; tone?: 'primary' | 'warning' }> = ({ label, value, hint, tone }) => (
    <Card shadow="sm"><CardBody className="gap-1 p-5">
        <p className="text-sm text-default-500">{label}</p>
        <p className={`text-2xl font-semibold tabular-nums ${tone === 'primary' ? 'text-primary' : tone === 'warning' ? 'text-warning-600' : ''}`}>{value}</p>
        {hint && <p className="text-xs text-default-400">{hint}</p>}
    </CardBody></Card>
);

/** 代理控制台首页：这个月赚了多少、各站点表现、需要处理的事 */
const DistributorHomePage: React.FC = () => {
    const navigate = useNavigate();
    const [data, setData] = useState<DistributorOverview | null>(null);
    const [customerSummary, setCustomerSummary] = useState<{customers:number;active:number;paid_customers?:number;redeemed_customers?:number} | null>(null);
    const [orderSummary, setOrderSummary] = useState<{orders:number;cash:number;cdk:number;cash_amount?:string} | null>(null);
    const info = useOutletContext<DistributorInfo | null>();
    const [wallet, setWallet] = useState<WalletSummary | null>(null);
    const online = info?.sales_modes?.some(mode => mode !== 'cdk');
    const url = info?.primary_domain ? `https://${info.primary_domain}` : '';
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [unreadNotices, setUnreadNotices] = useState<PriceNotice[]>([]);
    const [noticeError, setNoticeError] = useState('');

    const load = useCallback(async () => {
        setLoading(true); setError('');
        setNoticeError('');
        const notices = siteApi.getPriceNotices().then((response) => {
            setUnreadNotices(siteData(response).filter((notice) => !notice.read));
        }).catch((caught) => setNoticeError(caught instanceof Error ? caught.message : '调价通知加载失败'));
        try {
            const [overview, customers, orders, funds] = await Promise.all([siteApi.getDistributorOverview(), distributorCustomerApi.list({page_size:1}), distributorCustomerApi.orders({page_size:1}), walletApi.wallet()]);
            setWallet(siteData(funds));
            setData(siteData(overview)); setCustomerSummary(customers.summary); setOrderSummary(orders.summary);
        } catch (caught) { setError(caught instanceof Error ? caught.message : '首页数据加载失败'); }
        finally { await notices; setLoading(false); }
    }, []);
    useEffect(() => { void load(); }, [load]);

    const [year, month] = (data?.month || '').split('-');
    return <main className="space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-4">
            <div>
                <h1 className="text-2xl font-semibold">工作台</h1>
                <p className="mt-1 text-sm text-default-500">{data ? `${year}年${Number(month)}月（北京时间），本月数据实时更新` : '本月经营概况'}</p>
            </div>
            <Button variant="flat" startContent={<RefreshCw size={16} />} isLoading={loading} onPress={() => void load()}>刷新</Button>
        </header>
        {error && <Alert color="danger" title="数据未加载" description={error} endContent={<Button size="sm" variant="flat" onPress={() => void load()}>重试</Button>} />}
        {noticeError && <Alert color="warning" title="调价通知未加载" description={noticeError} />}
        {unreadNotices.length > 0 && <Card shadow="none" className="border border-warning-200 bg-warning-50/40">
            <CardBody className="gap-2 p-5">
                <h2 className="flex items-center gap-2 font-semibold"><AlertTriangle size={18} className="text-warning-600" />未读调价通知（{unreadNotices.length}）</h2>
                <ul className="divide-y divide-warning-100">
                    {unreadNotices.map((notice) => <li key={notice.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                        <span>{notice.site_name} · {notice.changes.length} 项变更</span>
                        <Button size="sm" variant="light" color="warning" endContent={<ArrowRight size={14} />} onPress={() => navigate(`/distributor/products?site=${notice.site_id}&notice=${notice.id}`)}>查看通知</Button>
                    </li>)}
                </ul>
            </CardBody>
        </Card>}
        {loading && !data ? <Spinner label="正在加载…" /> : data && <>
            <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {online && <Stat label="本月收益" value={`¥${data.month_net}`} hint="在线支付成功后入账" tone="primary" />}
                {wallet?.can_withdraw && online && <Stat label="可提现收益" value={`¥${wallet.available}`} hint={`待打款 ¥${wallet.pending}`} />}
                {info?.can_generate_cdk && <Stat label="进货余额" value={`¥${wallet?.balance || '0.00'}`} />}
                {online && <Stat label="本月在线销售" value={`¥${data.month_sales}`} hint={`${data.month_orders} 笔${data.sales_scope === 'self_and_direct_children' ? '（含直属二级）' : ''}`} />}
            </section>

            {customerSummary && orderSummary && <>
                <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                    <Stat label="专属客户" value={String(customerSummary.customers)} hint={`当前有效 ${customerSummary.active}`} />
                    <Stat label="付费客户" value={String(customerSummary.paid_customers || 0)} hint="去重后的现金购买客户" />
                    <Stat label="现金销售额" value={`¥${orderSummary.cash_amount || '0'}`} hint={`${orderSummary.cash} 笔在线支付`} tone="primary" />
                    <Stat label="卡密兑换" value={String(orderSummary.cdk)} hint="已记录的兑换订单" />
                </section>
                <div className="flex flex-wrap gap-2">
                    <Button color="primary" startContent={<Users size={16} />} onPress={() => navigate('/distributor/customers')}>查看客户</Button>
                    <Button variant="flat" startContent={<ShoppingCart size={16} />} onPress={() => navigate('/distributor/orders')}>查看订单</Button>
                    {info?.can_generate_cdk && <Button variant="flat" onPress={() => navigate('/distributor/cards')}>生成 CDK</Button>}
                    <Button variant="flat" onPress={() => navigate('/distributor/earnings')}>我的钱包</Button>
                    {url ? <Button variant="bordered" onPress={() => void navigator.clipboard.writeText(url).then(() => showToast('已复制站点地址', 'success'), () => showToast(url, 'warning'))}>复制站点链接</Button> : <Button color="primary" onPress={() => navigate('/distributor/sites')}>完善品牌并绑定域名</Button>}
                </div>
            </>}
            {data.todos.length > 0 && <Card shadow="none" className="border border-warning-200 bg-warning-50/40"><CardBody className="gap-2 p-5">
                <h2 className="flex items-center gap-2 font-semibold"><AlertTriangle size={18} className="text-warning-600" />需要处理（{data.todos.length}）</h2>
                <ul className="divide-y divide-warning-100">
                    {data.todos.map((todo, index) => <li key={`${todo.kind}-${todo.site_id}-${todo.package_id ?? index}`} className="flex items-center justify-between gap-3 py-2 text-sm">
                        <span>{todo.text}</span>
                        <Button size="sm" variant="light" color="warning" endContent={<ArrowRight size={14} />} onPress={() => navigate(todoTarget(todo))}>去处理</Button>
                    </li>)}
                </ul>
            </CardBody></Card>}

            <section className="space-y-3">
                <div className="flex items-center justify-between"><h2 className="text-lg font-semibold">我的站点</h2><Button size="sm" variant="light" endContent={<ArrowRight size={14} />} onPress={() => navigate('/distributor/products')}>商品管理</Button></div>
                {data.sites.length ? <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                    {data.sites.map((site) => <Card key={site.site_id} isPressable shadow="sm" onPress={() => navigate(`/distributor/sites?site=${site.site_id}`)}>
                        <CardBody className="gap-3 p-4">
                            <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0"><p className="truncate font-medium">{site.name}</p><p className="truncate text-xs text-default-500">{site.domains.join('、') || '未绑定域名'}</p></div>
                                <Chip size="sm" variant="flat" color={statusLabels[site.status]?.color || 'default'}>{statusLabels[site.status]?.label || site.status}</Chip>
                            </div>
                            <div className="grid grid-cols-3 gap-2 text-center">
                                <div><p className="text-xs text-default-500">本月收益</p><p className="font-semibold tabular-nums text-primary">¥{site.month_earning}</p></div>
                                <div><p className="text-xs text-default-500">订单</p><p className="font-semibold tabular-nums">{site.month_orders}</p></div>
                                <div><p className="text-xs text-default-500">销售额</p><p className="font-semibold tabular-nums">¥{site.month_sales}</p></div>
                            </div>
                        </CardBody>
                    </Card>)}
                </div> : <p className="text-sm text-default-500">尚未分配站点，请在「我的站点」查看开通进度。</p>}
            </section>
        </>}
    </main>;
};

export default DistributorHomePage;
