import React, { useEffect, useState } from 'react';
import { AlertTriangle, ArrowRight, RefreshCw } from 'lucide-react';
import { useNavigate, useOutletContext, useSearchParams } from 'react-router-dom';
import {
    Alert,
    Badge,
    Button,
    Card,
    CardContent,
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
    VeynodeLoadingLine,
} from '../../admin/ui';
import siteApi, { siteData } from '../../services/siteApi';
import type { DistributorInfo } from '../../services/distributorApi';
import type { DistributorDashboard, DistributorOverviewPeriod, DistributorOverviewScope } from '../../types/site';
import { showToast } from '../../components/Toast';

const periods: Record<DistributorOverviewPeriod, string> = { today: '今天', yesterday: '昨天', week: '近七天', month: '本月' };
const statusMeta: Record<string, { label: string; tone: 'success' | 'warning' | 'neutral' }> = {
    active: { label: '经营中', tone: 'success' },
    paused: { label: '已暂停', tone: 'neutral' },
    pending_approval: { label: '待审批', tone: 'warning' },
};

function Stat({ label, value, hint, onPress }: { label: string; value: string | number; hint?: string; onPress: () => void }) {
    return (
        <button
            type="button"
            onClick={onPress}
            className="group flex w-full cursor-pointer flex-col gap-1 rounded-xl border border-[var(--a-border)] bg-[var(--a-surface)] p-4 text-left shadow-[var(--a-shadow-inset)] transition-colors hover:border-[var(--a-border-strong)] hover:bg-[var(--a-surface-subtle)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--a-primary)]"
        >
            <span className="flex w-full items-center justify-between gap-3 text-[13px] font-medium text-[var(--a-fg-muted)]">
                {label}
                <ArrowRight className="h-3.5 w-3.5 text-[var(--a-fg-subtle)] transition-transform group-hover:translate-x-0.5" />
            </span>
            <span className="text-2xl font-semibold tabular-nums text-[var(--a-fg)]">{value}</span>
            {hint && <span className="text-xs text-[var(--a-fg-subtle)]">{hint}</span>}
        </button>
    );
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

    return (
        <main className="space-y-5">
            <header className="flex flex-wrap items-center justify-between gap-3">
                <div>
                    <h1 className="text-2xl font-semibold text-[var(--a-fg)]">工作台</h1>
                    <p className="mt-1 text-[13px] text-[var(--a-fg-muted)]">
                        {data ? data.from_date + (data.from_date === data.to_date ? '' : ' 至 ' + data.to_date) + '（北京时间）' : '经营概况 · 北京时间'}
                    </p>
                </div>
                <Button variant="secondary" loading={loading} onClick={reload}>
                    {!loading && <RefreshCw className="h-3.5 w-3.5" />}
                    刷新
                </Button>
            </header>

            {info?.business_status === 'paused' && (
                <Alert tone="warning" title="账号已暂停经营">
                    可查看历史经营数据，恢复经营请联系上级或管理员。
                </Alert>
            )}

            <div className="flex flex-wrap items-center gap-3">
                <div className="flex flex-wrap gap-1.5" role="group" aria-label="统计周期">
                    {(Object.keys(periods) as DistributorOverviewPeriod[]).map((value) => (
                        <Button
                            key={value}
                            size="sm"
                            variant={value === period ? 'primary' : 'secondary'}
                            aria-pressed={value === period}
                            onClick={() => changeFilters({ period: value })}
                        >
                            {periods[value]}
                        </Button>
                    ))}
                </div>

                {(lastDashboard?.has_team || scope === 'team') && (
                    <div className="flex items-center gap-2 text-[13px]">
                        <span className="shrink-0 font-medium text-[var(--a-fg-muted)]">经营范围</span>
                        <Select
                            value={scope}
                            onValueChange={(value) => changeFilters({
                                scope: value,
                                site: selected && !selected.owned ? null : params.get('site'),
                            })}
                        >
                            <SelectTrigger className="w-[156px]" aria-label="经营范围">
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="self">本人</SelectItem>
                                <SelectItem value="team">本人及直属二级</SelectItem>
                            </SelectContent>
                        </Select>
                    </div>
                )}

                {(sites.length > 0 || siteId !== undefined) && (
                    <div className="flex items-center gap-2 text-[13px]">
                        <span className="shrink-0 font-medium text-[var(--a-fg-muted)]">站点</span>
                        <Select
                            value={siteId !== undefined ? String(siteId) : '__all__'}
                            onValueChange={(value) => changeFilters({ site: value === '__all__' ? null : value })}
                        >
                            <SelectTrigger className="w-[208px]" aria-label="站点">
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="__all__">全部站点</SelectItem>
                                {siteId !== undefined && !selected && (
                                    <SelectItem value={String(siteId)}>当前站点</SelectItem>
                                )}
                                {sites.map((site) => (
                                    <SelectItem key={site.site_id} value={String(site.site_id)}>
                                        {site.name}{site.owned ? '' : '（直属二级）'}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>
                )}
            </div>

            {error && (
                <Alert tone="danger" title="无法加载经营数据">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <span>{error}</span>
                        <Button
                            size="xs"
                            variant="secondary"
                            onClick={siteId === undefined ? reload : () => changeFilters({ site: null })}
                        >
                            {siteId === undefined ? '重试' : '查看全部站点'}
                        </Button>
                    </div>
                </Alert>
            )}

            {loading && (
                <div className="py-2">
                    <VeynodeLoadingLine label="正在加载工作台" />
                </div>
            )}

            {data && (
                <>
                    <section className="grid grid-cols-2 gap-3 xl:grid-cols-4" aria-label="经营数字">
                        {online && (
                            <Stat
                                label="现金销售额"
                                value={'¥' + data.metrics.cash_sales}
                                hint={data.metrics.cash_orders + ' 笔在线支付'}
                                onPress={() => open('orders', { ...orderFilters, kind: 'cash' })}
                            />
                        )}
                        {cdk && (
                            <Stat
                                label="卡密兑换"
                                value={data.metrics.cdk_orders}
                                hint="已完成兑换"
                                onPress={() => open('orders', { ...orderFilters, kind: 'cdk' })}
                            />
                        )}
                        {online && (
                            <Stat
                                label="我的收益"
                                value={'¥' + data.metrics.net_earning}
                                hint="所选时段实际入账"
                                onPress={() => open('earnings', { ...customerFilters, scope: data.scope })}
                            />
                        )}
                        <Stat
                            label="新增专属客户"
                            value={data.metrics.new_customers}
                            hint={'本人 · 有效 ' + data.metrics.active_customers}
                            onPress={() => open('customers', customerFilters, !selectedChild)}
                        />
                        {online && (
                            <Stat
                                label="新增客户中已付费"
                                value={data.metrics.paid_customers}
                                hint="本人 · 按客户去重"
                                onPress={() => open('customers', { ...customerFilters, paid: 'paid' }, !selectedChild)}
                            />
                        )}
                    </section>

                    {(data.wallet.can_withdraw || info?.can_generate_cdk) && (
                        <section className="space-y-2" aria-label="钱包余额">
                            <h2 className="text-[13px] font-semibold text-[var(--a-fg-muted)]">我的钱包 · 全部站点</h2>
                            <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
                                {data.wallet.can_withdraw && (
                                    <Stat
                                        label="可提现收益"
                                        value={'¥' + data.wallet.available}
                                        hint={'待打款 ¥' + data.wallet.pending}
                                        onPress={() => open('earnings', {}, false)}
                                    />
                                )}
                                {info?.can_generate_cdk && (
                                    <Stat
                                        label="进货余额"
                                        value={'¥' + data.wallet.balance}
                                        onPress={() => open('cards', {}, false)}
                                    />
                                )}
                            </div>
                        </section>
                    )}

                    {Boolean(data.notices.unread || data.todos.length) && (
                        <Card className="border-[var(--a-warning-border)] bg-[var(--a-warning-soft)]">
                            <CardContent className="space-y-3 p-4">
                                <h2 className="flex items-center gap-2 text-[14.5px] font-semibold text-[var(--a-fg)]">
                                    <AlertTriangle className="h-4 w-4 text-[var(--a-warning)]" />
                                    待办与通知
                                </h2>
                                {data.notices.unread > 0 && (
                                    <div className="space-y-2">
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                            <p className="text-[13px] font-medium text-[var(--a-fg)]">
                                                未读调价通知（{data.notices.unread}）
                                            </p>
                                            {data.notices.unread > data.notices.items.length && (
                                                <Button size="xs" variant="ghost" onClick={() => open('products', {}, false)}>
                                                    查看全部调价通知
                                                </Button>
                                            )}
                                        </div>
                                        {data.notices.items.map((notice) => (
                                            <div key={notice.id} className="flex items-center justify-between gap-3 text-[13px] text-[var(--a-fg)]">
                                                <span>{notice.site_name} · {notice.change_count} 项变更</span>
                                                <Button
                                                    size="xs"
                                                    variant="warningSoft"
                                                    onClick={() => open('products', { site: String(notice.site_id), notice: String(notice.id) }, false)}
                                                >
                                                    查看通知
                                                </Button>
                                            </div>
                                        ))}
                                    </div>
                                )}
                                {data.todos.map((todo) => (
                                    <div key={todo.kind + '-' + todo.site_id + '-' + todo.package_id} className="flex items-center justify-between gap-3 text-[13px] text-[var(--a-fg)]">
                                        <span>{todo.text}</span>
                                        <Button
                                            size="xs"
                                            variant="warningSoft"
                                            onClick={() => todo.kind === 'sub_site_pending' ? open('sub-accounts', {}, false) : open('products', { site: String(todo.site_id) }, false)}
                                        >
                                            去处理
                                        </Button>
                                    </div>
                                ))}
                            </CardContent>
                        </Card>
                    )}

                    <section className="space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <h2 className="text-[16px] font-semibold text-[var(--a-fg)]">经营站点</h2>
                            <div className="flex flex-wrap gap-2">
                                {domain && (
                                    <Button
                                        size="xs"
                                        variant="secondary"
                                        onClick={() => {
                                            const url = 'https://' + domain;
                                            void navigator.clipboard.writeText(url).then(
                                                () => showToast('已复制站点地址', 'success'),
                                                () => showToast(url, 'warning'),
                                            );
                                        }}
                                    >
                                        复制站点链接
                                    </Button>
                                )}
                                {data.sites.some((site) => site.owned) && (
                                    <Button size="xs" variant="secondary" onClick={() => open('products', {}, selected?.owned !== false)}>
                                        商品管理
                                    </Button>
                                )}
                            </div>
                        </div>

                        {data.sites.length ? (
                            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                                {data.sites.map((site) => {
                                    const badge = statusMeta[site.status] ?? { label: site.status, tone: 'neutral' as const };
                                    return (
                                        <Card key={site.site_id}>
                                            <CardContent className="flex flex-col gap-2.5 p-4">
                                                <div className="flex items-start justify-between gap-2">
                                                    <p className="min-w-0 break-words font-medium text-[var(--a-fg)]">
                                                        {site.name}
                                                        {!site.owned && (
                                                            <span className="ml-1 text-xs text-[var(--a-fg-muted)]">· 直属二级</span>
                                                        )}
                                                    </p>
                                                    <Badge tone={badge.tone}>{badge.label}</Badge>
                                                </div>
                                                <p className="break-all text-xs text-[var(--a-fg-muted)]">
                                                    {site.domains.join('、') || '未绑定域名'}
                                                </p>
                                                <div className="flex flex-wrap gap-2 pt-0.5">
                                                    <Button
                                                        size="xs"
                                                        variant={site.site_id === siteId ? 'primary' : 'secondary'}
                                                        aria-pressed={site.site_id === siteId}
                                                        onClick={() => changeFilters({ scope, site: site.site_id === siteId ? null : String(site.site_id) })}
                                                    >
                                                        {site.site_id === siteId ? '取消筛选' : '查看经营数据'}
                                                    </Button>
                                                    {site.owned && (
                                                        <Button
                                                            size="xs"
                                                            variant="ghost"
                                                            onClick={() => open('sites', { site: String(site.site_id) }, false)}
                                                        >
                                                            {site.domains.length ? '管理站点' : '完善品牌与域名'}
                                                        </Button>
                                                    )}
                                                </div>
                                            </CardContent>
                                        </Card>
                                    );
                                })}
                            </div>
                        ) : data.has_team && scope === 'self' ? (
                            <Alert tone="info" title="本人名下暂无站点">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span>切换到团队范围查看直属二级代理的经营站点。</span>
                                    <Button size="xs" variant="secondary" onClick={() => changeFilters({ scope: 'team', site: null })}>
                                        查看团队站点
                                    </Button>
                                </div>
                            </Alert>
                        ) : (
                            <Alert tone="warning" title="暂无经营站点">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span>
                                        {data.is_first_level
                                            ? '请联系管理员分配站点。开通后可完善品牌、域名和商品。'
                                            : '请联系你的上级代理开通站点。'}
                                    </span>
                                    <Button size="xs" variant="secondary" onClick={() => open('guide', {}, false)}>
                                        查看开通指引
                                    </Button>
                                </div>
                            </Alert>
                        )}
                    </section>
                </>
            )}
        </main>
    );
}
