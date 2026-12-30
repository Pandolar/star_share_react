import React, { useEffect, useState } from 'react';
import dayjs from 'dayjs';
import { RefreshCw } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import {
  Alert,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  VeynodeLoadingLine,
} from '../../admin/ui';
import { DataTablePagination } from '../../admin/components/data/DataTablePagination';
import distributorApi from '../../services/distributorApi';
import type { BalanceLog } from '../../services/distributorApi';
import { siteData } from '../../services/siteApi';

const PAGE_SIZE = 10;
const labels: Record<string, string> = {
  admin_recharge: '管理员充值',
  admin_deduct: '管理员扣减',
  generate_cdk: '卡密采购',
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
    distributorApi
      .getMyBalance({ current_page: page, page_size: PAGE_SIZE })
      .then(siteData)
      .then((data) => {
        if (!active) return;
        setRows(data.logs);
        setTotal(data.total);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : '进货流水加载失败');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [page, retry, revision]);

  const batchHref = (id: string) => {
    const next = new URLSearchParams({ tab: 'cdks', batch_id: id });
    const site = params.get('site');
    if (site) next.set('site', site);
    return `/distributor/cards?${next}`;
  };

  return (
    <Card className="overflow-hidden">
      <CardHeader className="items-center">
        <CardTitle>进货余额流水</CardTitle>
        <Button
          size="xs"
          variant="secondary"
          onClick={() => refresh((value) => value + 1)}
          disabled={loading}
        >
          <RefreshCw className="h-3.5 w-3.5" />
          刷新
        </Button>
      </CardHeader>
      <CardContent className="space-y-3">
        {error ? (
          <Alert tone="danger" title={error} />
        ) : loading ? (
          <div className="py-4">
            <VeynodeLoadingLine label="正在读取进货流水" />
          </div>
        ) : !rows.length ? (
          <p className="text-sm text-[var(--a-fg-muted)]">暂无进货余额流水</p>
        ) : (
          <ul className="divide-y divide-[var(--a-border)]">
            {rows.map((log) => (
              <li
                key={log.id}
                className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 py-3 text-sm first:pt-0 last:pb-0"
              >
                <div className="min-w-0">
                  <p className="font-medium text-[var(--a-fg)]">{labels[log.type] || '余额变动'}</p>
                  <p className="text-xs text-[var(--a-fg-muted)]">
                    {dayjs(log.created_at).format('YYYY-MM-DD HH:mm')}
                  </p>
                  {log.remarks && (
                    <p className="break-words text-xs text-[var(--a-fg-muted)]">{log.remarks}</p>
                  )}
                  {log.batch_id && (
                    <a
                      className="text-xs font-medium text-[var(--a-primary-text)] underline underline-offset-2"
                      href={batchHref(log.batch_id)}
                    >
                      查看卡密批次
                    </a>
                  )}
                </div>
                <div className="text-right tabular-nums">
                  <strong
                    className={
                      log.change_amount >= 0 ? 'text-[var(--a-success)]' : 'text-[var(--a-danger)]'
                    }
                  >
                    {log.change_amount >= 0 ? '+' : '−'}¥{Math.abs(log.change_amount).toFixed(2)}
                  </strong>
                  <p className="text-xs text-[var(--a-fg-muted)]">
                    余额 ¥{Number(log.balance_after).toFixed(2)}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
      {total > PAGE_SIZE && (
        <DataTablePagination
          page={page}
          pageSize={PAGE_SIZE}
          totalCount={total}
          pageSizeOptions={[PAGE_SIZE]}
          loading={loading}
          onPageChange={setPage}
        />
      )}
    </Card>
  );
}
