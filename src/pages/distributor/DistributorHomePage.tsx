import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Button, Card, CardBody, Chip, Spinner } from '@heroui/react';
import { AlertTriangle, ArrowRight, RefreshCw } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import siteApi, { siteData } from '../../services/siteApi';
import type { DistributorOverview, DistributorTodo } from '../../types/site';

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
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');

    const load = useCallback(async () => {
        setLoading(true); setError('');
        try { setData(siteData(await siteApi.getDistributorOverview())); }
        catch (caught) { setError(caught instanceof Error ? caught.message : '首页数据加载失败'); }
        finally { setLoading(false); }
    }, []);
    useEffect(() => { void load(); }, [load]);

    const [year, month] = (data?.month || '').split('-');
    return <main className="space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-4">
            <div>
                <h1 className="text-2xl font-semibold">首页总览</h1>
                <p className="mt-1 text-sm text-default-500">{data ? `${year}年${Number(month)}月（北京时间），本月数据实时更新` : '本月经营概况'}</p>
            </div>
            <Button variant="flat" startContent={<RefreshCw size={16} />} isLoading={loading} onPress={() => void load()}>刷新</Button>
        </header>
        {error && <Alert color="danger" title="数据未加载" description={error} endContent={<Button size="sm" variant="flat" onPress={() => void load()}>重试</Button>} />}
        {loading && !data ? <Spinner label="正在加载…" /> : data && <>
            <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <Stat label="本月净收益" value={`¥${data.month_net}`} hint="收益 − 退款扣回" tone="primary" />
                <Stat label="本月收益" value={`¥${data.month_earning}`} hint="已支付订单入账" />
                <Stat label="本月扣回" value={`¥${data.month_clawback}`} hint="退款冲减" tone={Number(data.month_clawback) > 0 ? 'warning' : undefined} />
                <Stat label="本月订单 / 销售额" value={`${data.month_orders} 笔`} hint={`¥${data.month_sales}${data.sales_scope === 'self_and_direct_children' ? '（含直属二级）' : ''}`} />
            </section>

            {data.todos.length > 0 && <Card shadow="none" className="border border-warning-200 bg-warning-50/40"><CardBody className="gap-2 p-5">
                <h2 className="flex items-center gap-2 font-semibold"><AlertTriangle size={18} className="text-warning-600" />需要处理（{data.todos.length}）</h2>
                <ul className="divide-y divide-warning-100">
                    {data.todos.map((todo, index) => <li key={`${todo.kind}-${todo.site_id}-${todo.package_id ?? index}`} className="flex items-center justify-between gap-3 py-2 text-sm">
                        <span>{todo.text}</span>
                        <Button size="sm" variant="light" color="warning" endContent={<ArrowRight size={14} />} onPress={() => navigate(todoTarget(todo))}>去处理</Button>
                    </li>)}
                </ul>
            </CardBody></Card>}

            <Card shadow="none" className="border border-divider"><CardBody className="gap-3 p-5">
                <div className="flex items-center justify-between"><h2 className="text-lg font-semibold">我的站点</h2><Button size="sm" variant="light" endContent={<ArrowRight size={14} />} onPress={() => navigate('/distributor/sites')}>站点与定价</Button></div>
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
                </div> : <p className="text-sm text-default-500">还没有站点。管理员分配站点后会显示在这里{data.is_first_level ? '' : '；也可以在「站点与定价」申请站点'}。</p>}
            </CardBody></Card>

            <p className="text-xs text-default-400">收益按入账时间统计，只算你本人入账的部分；统计不代表已打款，打款在线下与平台确认。详细明细见「收益与对账」。</p>
        </>}
    </main>;
};

export default DistributorHomePage;
