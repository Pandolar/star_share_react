import React, { useEffect, useState } from 'react';
import { Alert, Button, Card, CardBody, CardHeader, Pagination, Spinner } from '@heroui/react';
import dayjs from 'dayjs';
import { useSearchParams } from 'react-router-dom';
import distributorApi from '../../services/distributorApi';
import type { BalanceLog } from '../../services/distributorApi';
import { siteData } from '../../services/siteApi';

const PAGE_SIZE = 10;
const labels: Record<string, string> = {
    admin_recharge: '管理员充值', admin_deduct: '管理员扣减', generate_cdk: '卡密采购',
    commission_transfer: '收益划转',
};

export default function DistributorBalanceHistory({ revision = 0 }: { revision?: number }) {
    const [params] = useSearchParams();
    const [page, setPage] = useState(1);
    const [retry, refresh] = useState(0);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [rows, setRows] = useState<BalanceLog[]>([]);
    const [total, setTotal] = useState(0);
    useEffect(() => {
        let active = true;
        setLoading(true);
        setError('');
        distributorApi.getMyBalance({ current_page: page, page_size: PAGE_SIZE }).then(siteData).then(data => {
            if (!active) return;
            setRows(data.logs);
            setTotal(data.total);
        }).catch(error => {
            if (active) setError(error instanceof Error ? error.message : '进货流水加载失败');
        }).finally(() => { if (active) setLoading(false); });
        return () => { active = false; };
    }, [page, retry, revision]);
    const batchHref = (id: string) => {
        const next = new URLSearchParams({ tab: 'cdks', batch_id: id });
        const site = params.get('site');
        if (site) next.set('site', site);
        return `/distributor/cards?${next}`;
    };

    return <Card shadow="sm">
        <CardHeader className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold">进货余额流水</h2>
            <Button size="sm" variant="flat" onPress={() => refresh(value => value + 1)} isDisabled={loading}>刷新</Button>
        </CardHeader>
        <CardBody className="gap-3">
            {error ? <Alert color="danger" title={error} /> : loading ? <Spinner label="正在读取进货流水" /> : !rows.length ?
                <p className="text-sm text-default-500">暂无进货余额流水</p> :
                <ul className="divide-y divide-divider">
                    {rows.map(log => <li key={log.id} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 py-3 text-sm">
                        <div className="min-w-0">
                            <p className="font-medium">{labels[log.type] || '余额变动'}</p>
                            <p className="text-xs text-default-500">{dayjs(log.created_at).format('YYYY-MM-DD HH:mm')}</p>
                            {log.remarks && <p className="break-words text-xs text-default-500">{log.remarks}</p>}
                            {log.batch_id && <a className="text-xs text-primary underline" href={batchHref(log.batch_id)}>查看卡密批次</a>}
                        </div>
                        <div className="text-right tabular-nums">
                            <strong className={log.change_amount >= 0 ? 'text-success' : 'text-danger'}>{log.change_amount >= 0 ? '+' : '−'}¥{Math.abs(log.change_amount).toFixed(2)}</strong>
                            <p className="text-xs text-default-500">余额 ¥{Number(log.balance_after).toFixed(2)}</p>
                        </div>
                    </li>)}
                </ul>}
            {total > PAGE_SIZE && <Pagination page={page} total={Math.ceil(total / PAGE_SIZE)} onChange={setPage} showControls size="sm" />}
        </CardBody>
    </Card>;
}
