import React, { useEffect, useState } from 'react';
import { Alert, Button, Card, CardBody, Chip, Input, Pagination, Select, SelectItem, Spinner } from '@heroui/react';
import { useLocation, useOutletContext, useSearchParams } from 'react-router-dom';
import dayjs from 'dayjs';
import distributorApi from '../../services/distributorApi';
import type { DistributorCdk, DistributorCdkStats, DistributorGenerateResponse, DistributorInfo } from '../../services/distributorApi';
import { siteData } from '../../services/siteApi';
import { showToast } from '../../components/Toast';

const PAGE_SIZE = 10;
const statusLabels = { unused: '未使用', used: '已使用', disabled: '已停用' };
const statusColors = { unused: 'success', used: 'default', disabled: 'danger' } as const;
const dateTime = (value: string) => dayjs(value).format('YYYY-MM-DD HH:mm');
const csvCell = (value: string) => `"${(/^[=+@\-\t\r\n]/.test(value) ? `'${value}` : value).replace(/"/g, '""')}"`;

function download(content: string, filename: string, mime: string) {
    const url = URL.createObjectURL(new Blob([content], { type: `${mime};charset=utf-8` }));
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function DistributorCdksPage() {
    const [params, setParams] = useSearchParams();
    const owner = useOutletContext<DistributorInfo | null>();
    const { state } = useLocation();
    const batch = (params.get('batch_id') || '').trim();
    const generated = (state as { generatedCdkBatch?: DistributorGenerateResponse } | null)?.generatedCdkBatch;
    const domain = owner?.primary_domain || '';
    const redeemUrl = domain ? `https://${domain}/redeem` : '/redeem';
    const setBatch = (id: string) => setParams(current => {
        const next = new URLSearchParams(current);
        if (id.trim()) next.set('batch_id', id.trim());
        else next.delete('batch_id');
        return next;
    });
    return <Inventory key={`${owner?.id ?? ''}:${batch}`} batch={batch} setBatch={setBatch} redeemUrl={redeemUrl}
        generated={generated?.batch_id === batch ? generated : undefined} />;
}

function Inventory({ batch, setBatch, redeemUrl, generated }: {
    batch: string; setBatch: (batch: string) => void; redeemUrl: string; generated?: DistributorGenerateResponse;
}) {
    const [batchInput, setBatchInput] = useState(batch);
    const [searchInput, setSearchInput] = useState('');
    const [search, setSearch] = useState('');
    const [status, setStatus] = useState<DistributorCdk['status'] | 'all'>('all');
    const [page, setPage] = useState(1);
    const [revision, refresh] = useState(0);
    const [statsRevision, refreshStats] = useState(0);
    const [stats, setStats] = useState<DistributorCdkStats | null>(null);
    const [statsError, setStatsError] = useState('');
    const [rows, setRows] = useState<DistributorCdk[]>([]);
    const [total, setTotal] = useState(0);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [delivery, setDelivery] = useState<'copy' | 'txt' | 'csv' | null>(null);

    useEffect(() => {
        let active = true;
        setStats(null); setStatsError('');
        distributorApi.getCdkStats(batch || undefined).then(result => {
            if (active) setStats(siteData(result));
        }).catch(error => {
            if (active) setStatsError(error instanceof Error ? error.message : '卡密统计加载失败');
        });
        return () => { active = false; };
    }, [batch, statsRevision]);
    useEffect(() => {
        let active = true;
        setLoading(true); setError('');
        distributorApi.getCdks({ current_page: page, page_size: PAGE_SIZE, batch_id: batch || undefined,
            querystring: search || undefined, status: status === 'all' ? undefined : status }).then(result => {
            const data = siteData(result);
            if (!active) return;
            const count = result.total ?? 0;
            const lastPage = Math.max(1, Math.ceil(count / PAGE_SIZE));
            if (page > lastPage) setPage(lastPage);
            setRows(data); setTotal(count);
        }).catch(error => {
            if (active) setError(error instanceof Error ? error.message : '卡密列表加载失败');
        }).finally(() => { if (active) setLoading(false); });
        return () => { active = false; };
    }, [batch, search, status, page, revision]);

    const copy = async (text: string) => {
        try { await navigator.clipboard.writeText(text); showToast('卡密已复制', 'success'); }
        catch { showToast('复制失败，请手动选择卡密或下载批次文件', 'error'); }
    };
    const deliver = async (format: NonNullable<typeof delivery>) => {
        if (!batch || delivery) return;
        setDelivery(format);
        try {
            let count = 0;
            const fetchCodes = async () => {
                const codes = siteData(await distributorApi.getCdkDelivery(batch));
                count = codes.length;
                return codes;
            };
            if (format === 'copy' && typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
                const content = fetchCodes().then(codes => {
                    if (!codes.length) throw new Error('该批次没有可交付卡密');
                    return new Blob([codes.join('\n')], { type: 'text/plain' });
                });
                try { await navigator.clipboard.write([new ClipboardItem({ 'text/plain': content })]); }
                catch (error) { await content; throw error; }
            } else {
                const codes = await fetchCodes();
                if (!codes.length) throw new Error('该批次没有可交付卡密');
                if (format === 'copy') await navigator.clipboard.writeText(codes.join('\n'));
                if (format === 'txt') download(codes.join('\n') + '\n', `cdk-${batch}.txt`, 'text/plain');
                if (format === 'csv') download(`\uFEFF卡密,兑换地址\r\n${codes.map(code => `${csvCell(code)},${csvCell(redeemUrl)}`).join('\r\n')}`, `cdk-${batch}.csv`, 'text/csv');
            }
            showToast(`${format === 'copy' ? '已复制' : '已下载'}本批次 ${count} 个可交付卡密`, 'success');
        } catch (error) {
            showToast(error instanceof Error ? error.message : '交付失败，请重试或下载文件', 'error');
        } finally {
            setDelivery(null);
            refreshStats(value => value + 1);
        }
    };

    return <section className="min-w-0 space-y-5">
        <header>
            <h1 className="text-2xl font-semibold">我的卡密</h1>
            <p className="mt-1 text-sm text-default-500">卡密交付给客户后，请引导客户到 <a href={redeemUrl} className="text-primary underline">兑换页</a> 使用。</p>
        </header>
        {generated && <Alert color="success" title={generated.replayed ? '已找回原生成批次' : '卡密已生成，下面是本次批次'}
            description={`${generated.count} 张 · 本次扣款 ¥${generated.total_cost.toFixed(2)} · 扣款后余额 ¥${generated.balance_after.toFixed(2)}`} />}
        <Card shadow="sm"><CardBody className="gap-4">
            <form className="flex flex-wrap items-center gap-2" onSubmit={event => { event.preventDefault(); setBatch(batchInput); }}>
                <Input className="min-w-52 flex-1" label="批次号（精确匹配）" value={batchInput} maxLength={64} onValueChange={setBatchInput} />
                <Button type="submit" color="primary" isDisabled={!batchInput.trim() || !!delivery}>查看批次</Button>
                {batch && <Button variant="flat" isDisabled={!!delivery} onPress={() => setBatch('')}>全部批次</Button>}
            </form>
            <h2 className="break-all font-semibold">{batch ? `批次 ${batch}` : '全部卡密统计'}</h2>
            {statsError ? <Alert color="danger" title={statsError} endContent={<Button size="sm" onPress={() => refreshStats(value => value + 1)}>重试</Button>} /> :
                stats ? <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-5">
                    {([['总数', stats.total], ['可交付', stats.deliverable], ['已使用', stats.used], ['已过期', stats.expired], ['已停用', stats.total - stats.used - stats.unused]] as const).map(([label, value]) =>
                        <div key={label}><dt className="text-default-500">{label}</dt><dd className="text-lg font-semibold tabular-nums">{value}</dd></div>)}
                </dl> : <Spinner size="sm" label="正在统计卡密" />}
            {batch && <>
                <p className="text-sm text-default-500">交付包含本批次所有未使用、未过期的可用卡密，不受下方搜索、状态及分页影响。</p>
                <div className="flex flex-wrap gap-2">
                    {(['copy', 'txt', 'csv'] as const).map(format => <Button key={format} color="primary" variant={format === 'copy' ? 'solid' : 'flat'}
                        isDisabled={!!delivery || !stats?.deliverable} isLoading={delivery === format} onPress={() => void deliver(format)}>
                        {format === 'copy' ? '复制本批次可用卡密' : `下载 ${format.toUpperCase()}`}
                    </Button>)}
                </div>
            </>}
        </CardBody></Card>
        <Card shadow="sm"><CardBody className="gap-4">
            <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">卡密列表</h2><span className="text-sm text-default-500">共 {total} 条</span></div>
            <form className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_12rem_auto]" onSubmit={event => {
                event.preventDefault(); setSearch(searchInput.trim()); setPage(1); refresh(value => value + 1);
            }}>
                <Input label="搜索卡密、批次或备注" isClearable value={searchInput} onValueChange={setSearchInput} onClear={() => { setSearchInput(''); setSearch(''); setPage(1); }} />
                <Select label="卡密状态" selectedKeys={[status]} disallowEmptySelection onChange={event => { setStatus(event.target.value as typeof status || 'all'); setPage(1); }}>
                    <SelectItem key="all">全部状态</SelectItem>
                    <SelectItem key="unused">未使用（含已过期）</SelectItem>
                    <SelectItem key="used">已使用</SelectItem>
                    <SelectItem key="disabled">已停用</SelectItem>
                </Select>
                <Button type="submit" variant="flat" className="self-center">查询</Button>
            </form>
            {error ? <Alert color="danger" title={error} endContent={<Button size="sm" onPress={() => refresh(value => value + 1)}>重试</Button>} /> : loading ?
                <Spinner label="加载卡密中" /> : !rows.length ? <p className="text-sm text-default-500">没有符合条件的卡密</p> :
                <ul className="divide-y divide-divider">
                    {rows.map(row => {
                        const expired = row.status === 'unused' && !!row.expires_at && dayjs(row.expires_at).isBefore(dayjs());
                        const deliverable = row.status === 'unused' && !expired && (row.use_count ?? 0) === 0 && (row.max_uses ?? 1) > 0;
                        return <li key={row.id} className="grid min-w-0 gap-2 py-3 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_auto] md:items-center">
                            <div className="min-w-0">
                                <code className="select-all break-all text-sm">{row.cdk}</code>
                                <p className="text-xs text-default-500">{row.package_name || `套餐 #${row.package_id}`} · 使用 {row.use_count ?? 0}/{row.max_uses ?? 1}</p>
                            </div>
                            <div><Chip size="sm" variant="flat" color={expired ? 'warning' : statusColors[row.status]}>{expired ? '已过期' : statusLabels[row.status]}</Chip>
                                <p className="mt-1 text-xs text-default-500">{row.expires_at ? `有效至 ${dateTime(row.expires_at)}` : '永不过期'}</p></div>
                            <div className="min-w-0 text-xs text-default-500">
                                {row.batch_id && (batch ? <span className="break-all">批次 {row.batch_id}</span> : <button type="button" className="break-all text-left text-primary underline" onClick={() => setBatch(row.batch_id!)}>批次 {row.batch_id}</button>)}
                                {row.created_at && <p>创建于 {dateTime(row.created_at)}</p>}
                            </div>
                            {deliverable && <Button className="justify-self-start" variant="flat" size="sm" onPress={() => void copy(row.cdk)}>复制卡密</Button>}
                        </li>;
                    })}
                </ul>}
            {total > PAGE_SIZE && <Pagination size="sm" page={page} total={Math.ceil(total / PAGE_SIZE)} onChange={setPage} showControls />}
        </CardBody></Card>
    </section>;
}
