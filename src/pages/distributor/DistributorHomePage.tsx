import React, { useEffect, useState } from 'react';
import { Alert, Button, Card, CardBody, Chip, Spinner } from '@heroui/react';
import { AlertTriangle, ArrowRight, RefreshCw } from 'lucide-react';
import { useNavigate, useOutletContext, useSearchParams } from 'react-router-dom';
import siteApi, { siteData } from '../../services/siteApi';
import type { DistributorInfo } from '../../services/distributorApi';
import type { DistributorDashboard, DistributorOverviewPeriod, DistributorOverviewScope } from '../../types/site';
import { showToast } from '../../components/Toast';

const periods: Record<DistributorOverviewPeriod, string> = { today: '今天', yesterday: '昨天', week: '近七天', month: '本月' };
const statusLabels = { active: '经营中', paused: '已暂停', pending_approval: '待审批' };

function Stat({ label, value, hint, onPress }: { label: string; value: string | number; hint?: string; onPress: () => void }) {
    return <Card isPressable shadow="sm" onPress={onPress} className="w-full text-left">
        <CardBody className="gap-1 p-4">
            <p className="flex items-center justify-between gap-3 text-sm text-default-600">{label}<ArrowRight size={14} /></p>
            <p className="text-2xl font-semibold tabular-nums">{value}</p>
            {hint && <p className="text-xs text-default-500">{hint}</p>}
        </CardBody>
    </Card>;
}

export default function DistributorHomePage() {
    const navigate = useNavigate();
    const info = useOutletContext<DistributorInfo | null>();
    const [params, setParams] = useSearchParams();
    const periodParam = params.get('period');
    const period: DistributorOverviewPeriod = periodParam === 'today' || periodParam === 'yesterday' || periodParam === 'week' ? periodParam : 'month';
    const requestedScope = params.get('scope');
    const teamOnly = info?.sales_modes?.length === 0 && Boolean(info.child_sites?.length);
    const scope: DistributorOverviewScope = !info?.parent_distributor_id
        && (requestedScope === 'team' || (requestedScope === null && teamOnly)) ? 'team' : 'self';
    const siteParam = Number(params.get('site'));
    const siteId = Number.isInteger(siteParam) && siteParam > 0 && siteParam <= 2147483647 ? siteParam : undefined;
    const [refresh, setRefresh] = useState(0);
    const [result, setResult] = useState<{ key: string; data?: DistributorDashboard; error?: string } | null>(null);
    const [lastDashboard, setLastDashboard] = useState<DistributorDashboard | null>(null);
    const key = [period, scope, siteId, refresh].join(':');
    const data = result?.key === key ? result.data : undefined;
    const error = result?.key === key ? result.error : undefined;
    const loading = result?.key !== key;

    useEffect(() => {
        let active = true;
        void siteApi.getDistributorOverview({ period, scope, site_id: siteId }).then((response) => {
            if (!active) return;
            const summary = siteData(response);
            setResult({ key, data: summary });
            setLastDashboard(summary);
        }).catch((caught) => {
            if (active) setResult({ key, error: caught instanceof Error ? caught.message : '工作台加载失败' });
        });
        return () => { active = false; };
    }, [key, period, scope, siteId]);

    function changeFilters(changes: Record<string, string | null>) {
        setParams((previous) => {
            const next = new URLSearchParams(previous);
            for (const [name, value] of Object.entries(changes)) {
                if (value === null) next.delete(name);
                else next.set(name, value);
            }
            return next;
        });
    }

    const sites = lastDashboard?.sites.filter((site) => scope === 'team' || site.owned) ?? [];
    const selected = sites.find((site) => site.site_id === siteId);
    const relevantSites = selected ? [selected] : sites;
    const online = relevantSites.some((site) => site.sales_mode !== 'cdk') || Boolean(data?.metrics.cash_orders);
    const cdk = relevantSites.some((site) => site.sales_mode !== 'online') || Boolean(data?.metrics.cdk_orders);
    const domain = selected ? (selected.status === 'active' ? selected.domains[0] : undefined) : info?.primary_domain;
    const selectedChild = selected?.owned === false;
    const open = (page: string, filters: Record<string, string> = {}, includeSite = true) => {
        const query = new URLSearchParams(filters);
        if (includeSite && siteId !== undefined) query.set('site', String(siteId));
        const suffix = query.toString();
        navigate('/distributor/' + page + (suffix ? '?' + suffix : ''));
    };
    const reload = () => { setRefresh((version) => version + 1); window.dispatchEvent(new Event('distributor:settings-changed')); };
    const orderFilters = data ? { from_date: data.from_date, to_date: data.to_date, scope: data.scope, status: 'paid' } : undefined;
    const customerFilters = data ? { from_date: data.from_date, to_date: data.to_date } : undefined;

    return <main className="space-y-5">
        <header className="flex flex-wrap items-center justify-between gap-3">
            <div><h1 className="text-2xl font-semibold">工作台</h1><p className="mt-1 text-sm text-default-500">{data ? data.from_date + (data.from_date === data.to_date ? '' : ' 至 ' + data.to_date) + '（北京时间）' : '经营概况 · 北京时间'}</p></div>
            <Button variant="flat" startContent={<RefreshCw size={16} />} isLoading={loading} onPress={reload}>刷新</Button>
        </header>
        {info?.business_status === 'paused' && <Alert color="warning" title="账号已暂停经营" description="可查看历史经营数据，恢复经营请联系上级或管理员。" />}
        <div className="flex flex-wrap items-center gap-3">
            <div className="flex flex-wrap gap-1" role="group" aria-label="统计周期">{(Object.keys(periods) as DistributorOverviewPeriod[]).map((value) =>
                <Button key={value} size="sm" variant={value === period ? 'solid' : 'flat'} color={value === period ? 'primary' : 'default'} aria-pressed={value === period} onPress={() => changeFilters({ period: value })}>{periods[value]}</Button>)}</div>
            {(lastDashboard?.has_team || scope === 'team') && <label className="flex items-center gap-2 text-sm">经营范围
                <select className="rounded-medium border border-default-200 bg-content1 px-2 py-1.5" value={scope} onChange={(event) => changeFilters({ scope: event.target.value, site: selected && !selected.owned ? null : params.get('site') })}>
                    <option value="self">本人</option><option value="team">本人及直属二级</option>
                </select>
            </label>}
            {(sites.length > 0 || siteId !== undefined) && <label className="flex items-center gap-2 text-sm">站点
                <select className="max-w-52 rounded-medium border border-default-200 bg-content1 px-2 py-1.5" value={siteId ?? ''} onChange={(event) => changeFilters({ site: event.target.value || null })}>
                    <option value="">全部站点</option>
                    {siteId !== undefined && !selected && <option value={siteId}>当前站点</option>}
                    {sites.map((site) => <option key={site.site_id} value={site.site_id}>{site.name}{site.owned ? '' : '（直属二级）'}</option>)}
                </select>
            </label>}
        </div>
        {error && <Alert color="danger" title="无法加载经营数据" description={error} endContent={<Button size="sm" variant="flat" onPress={siteId === undefined ? reload : () => changeFilters({ site: null })}>{siteId === undefined ? '重试' : '查看全部站点'}</Button>} />}
        {loading && <Spinner label="正在加载工作台" />}
        {data && <>
            <section className="grid grid-cols-2 gap-3 xl:grid-cols-4" aria-label="经营数字">
                {online && <Stat label="现金销售额" value={'¥' + data.metrics.cash_sales} hint={data.metrics.cash_orders + ' 笔在线支付'} onPress={() => open('orders', { ...orderFilters, kind: 'cash' })} />}
                {cdk && <Stat label="卡密兑换" value={data.metrics.cdk_orders} hint="已完成兑换" onPress={() => open('orders', { ...orderFilters, kind: 'cdk' })} />}
                {online && <Stat label="我的收益" value={'¥' + data.metrics.net_earning} hint="所选时段实际入账" onPress={() => open('earnings', { ...customerFilters, scope: data.scope })} />}
                <Stat label="新增专属客户" value={data.metrics.new_customers} hint={'本人 · 有效 ' + data.metrics.active_customers} onPress={() => open('customers', customerFilters, !selectedChild)} />
                {online && <Stat label="新增客户中已付费" value={data.metrics.paid_customers} hint="本人 · 按客户去重" onPress={() => open('customers', { ...customerFilters, paid: 'paid' }, !selectedChild)} />}
            </section>
            {(data.wallet.can_withdraw || info?.can_generate_cdk) && <section className="space-y-2" aria-label="钱包余额">
                <h2 className="text-sm font-semibold text-default-600">我的钱包 · 全部站点</h2>
                <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
                    {data.wallet.can_withdraw && <Stat label="可提现收益" value={'¥' + data.wallet.available} hint={'待打款 ¥' + data.wallet.pending} onPress={() => open('earnings', {}, false)} />}
                    {info?.can_generate_cdk && <Stat label="进货余额" value={'¥' + data.wallet.balance} onPress={() => open('cards', {}, false)} />}
                </div>
            </section>}
            {Boolean(data.notices.unread || data.todos.length) && <Card shadow="none" className="border border-warning-200 bg-warning-50/40"><CardBody className="gap-3 p-4">
                <h2 className="flex items-center gap-2 font-semibold"><AlertTriangle size={18} className="text-warning-600" />待办与通知</h2>
                {data.notices.unread > 0 && <div>
                    <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm font-medium">未读调价通知（{data.notices.unread}）</p>
                        {data.notices.unread > data.notices.items.length && <Button size="sm" variant="light" onPress={() => open('products', {}, false)}>查看全部调价通知</Button>}
                    </div>
                    {data.notices.items.map((notice) => <div key={notice.id} className="flex items-center justify-between gap-3 text-sm">
                        <span>{notice.site_name} · {notice.change_count} 项变更</span>
                        <Button size="sm" variant="light" color="warning" onPress={() => open('products', { site: String(notice.site_id), notice: String(notice.id) }, false)}>查看通知</Button>
                    </div>)}
                </div>}
                {data.todos.map((todo) => <div key={todo.kind + '-' + todo.site_id + '-' + todo.package_id} className="flex items-center justify-between gap-3 text-sm">
                    <span>{todo.text}</span><Button size="sm" variant="light" color="warning" onPress={() => todo.kind === 'sub_site_pending' ? open('sub-accounts', {}, false) : open('products', { site: String(todo.site_id) }, false)}>去处理</Button>
                </div>)}
            </CardBody></Card>}
            <section className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-semibold">经营站点</h2>
                    <div className="flex flex-wrap gap-2">
                        {domain && <Button size="sm" variant="flat" onPress={() => {
                            const url = 'https://' + domain;
                            void navigator.clipboard.writeText(url).then(() => showToast('已复制站点地址', 'success'), () => showToast(url, 'warning'));
                        }}>复制站点链接</Button>}
                        {data.sites.some((site) => site.owned) && <Button size="sm" variant="flat" onPress={() => open('products', {}, selected?.owned !== false)}>商品管理</Button>}
                    </div>
                </div>
                {data.sites.length ? <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{data.sites.map((site) => <Card key={site.site_id} shadow="none" className="border border-default-200"><CardBody className="gap-2 p-4">
                    <div className="flex items-start justify-between gap-2"><p className="min-w-0 break-words font-medium">{site.name}{!site.owned && <span className="ml-1 text-xs text-default-500">· 直属二级</span>}</p><Chip size="sm" variant="flat">{statusLabels[site.status] || site.status}</Chip></div>
                    <p className="break-all text-xs text-default-500">{site.domains.join('、') || '未绑定域名'}</p>
                    <div className="flex flex-wrap gap-2">
                        <Button size="sm" variant="flat" aria-pressed={site.site_id === siteId} onPress={() => changeFilters({ scope, site: site.site_id === siteId ? null : String(site.site_id) })}>{site.site_id === siteId ? '取消筛选' : '查看经营数据'}</Button>
                        {site.owned && <Button size="sm" variant="light" onPress={() => open('sites', { site: String(site.site_id) }, false)}>{site.domains.length ? '管理站点' : '完善品牌与域名'}</Button>}
                    </div>
                </CardBody></Card>)}</div> : data.has_team && scope === 'self' ? (
                    <Alert color="default" title="本人名下暂无站点" description="切换到团队范围查看直属二级代理的经营站点。"
                        endContent={<Button size="sm" variant="flat" onPress={() => changeFilters({ scope: 'team', site: null })}>查看团队站点</Button>} />
                ) : <Alert color="warning" title="暂无经营站点" description={data.is_first_level ? '请联系管理员分配站点。开通后可完善品牌、域名和商品。' : '请联系你的上级代理开通站点。'} endContent={<Button variant="flat" size="sm" onPress={() => open('guide', {}, false)}>查看开通指引</Button>} />}
            </section>
        </>}
    </main>;
}
