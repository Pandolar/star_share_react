import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import dayjs from 'dayjs';
import { RefreshCw, Search } from 'lucide-react';
import adminApiService from '../../../services/adminApi';
import type {
  InviteCashbackCampaign,
  InviteCashbackOverviewData,
  InviteCashbackUserRecord,
} from '../../../types/admin';
import {
  DataTable,
  EmptyState,
  FilterBar,
  LoadingState,
  MetricStrip,
  UserIdentityCell,
  type AdminColumnMeta,
  type MetricItem,
} from '../../components';
import { formatCurrency } from '../../lib/format';
import {
  adminToast,
  Badge,
  Button,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  SimpleTooltip,
  Switch,
} from '../../ui';

interface InviteCashbackDataCenterProps {
  campaigns: InviteCashbackCampaign[];
}

const PAGE_SIZE = 20;

export const InviteCashbackDataCenter: React.FC<InviteCashbackDataCenterProps> = ({
  campaigns,
}) => {
  const selectableCampaigns = useMemo(
    () => campaigns.filter((item) => Boolean(item.id)),
    [campaigns],
  );

  const [campaignId, setCampaignId] = useState('');
  const [overview, setOverview] = useState<InviteCashbackOverviewData | null>(null);
  const [users, setUsers] = useState<InviteCashbackUserRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [queryInput, setQueryInput] = useState('');
  const [query, setQuery] = useState('');
  const [rewardedOnly, setRewardedOnly] = useState(true);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);

  useEffect(() => {
    if (campaignId && selectableCampaigns.some((item) => item.id === campaignId)) return;
    const active = selectableCampaigns.find(
      (item) =>
        item.enabled &&
        dayjs().isAfter(dayjs(item.starts_at)) &&
        dayjs().isBefore(dayjs(item.ends_at)),
    );
    setCampaignId((active || selectableCampaigns[0])?.id || '');
  }, [campaignId, selectableCampaigns]);

  const load = useCallback(async () => {
    if (!campaignId) {
      setOverview(null);
      setUsers([]);
      setTotal(0);
      setError('');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const [overviewResponse, usersResponse] = await Promise.all([
        adminApiService.getInviteCashbackOverview(campaignId),
        adminApiService.getInviteCashbackUsers({
          campaign_id: campaignId,
          querystring: query || undefined,
          rewarded_only: rewardedOnly,
          current_page: page,
          page_size: PAGE_SIZE,
        }),
      ]);
      if (overviewResponse.code !== 20000) {
        throw new Error(overviewResponse.msg || '获取活动总览失败');
      }
      if (usersResponse.code !== 20000) {
        throw new Error(usersResponse.msg || '获取返现用户失败');
      }
      setOverview(overviewResponse.data || null);
      setUsers(Array.isArray(usersResponse.data) ? usersResponse.data : []);
      setTotal(Number(usersResponse.total) || 0);
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : '获取返现数据失败';
      setError(message);
      adminToast.error(message);
      setOverview(null);
      setUsers([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  }, [campaignId, page, query, rewardedOnly]);

  useEffect(() => {
    void load();
  }, [load]);

  const applySearch = () => {
    const trimmed = queryInput.trim();
    if (trimmed === query && page === 1) {
      void load();
      return;
    }
    setQuery(trimmed);
    setPage(1);
  };

  const summary = overview?.summary;

  const metrics = useMemo<MetricItem[]>(
    () => [
      {
        label: '自动参与用户',
        value: summary?.enrolled_users || 0,
      },
      {
        label: '有返现邀请人',
        value: summary?.rewarded_inviters || 0,
      },
      {
        label: '产生返现下级',
        value: summary?.rewarded_invitees || 0,
      },
      {
        label: '返现订单',
        value: summary?.reward_orders || 0,
      },
      {
        label: '返现基数',
        value: formatCurrency(summary?.cashback_basis_amount || 0),
      },
      {
        label: '累计返现',
        value: formatCurrency(summary?.reward_amount || 0),
        tone: 'success',
      },
      {
        label: '可用 / 支付提现预占',
        value: `${formatCurrency(summary?.available_amount || 0)} / ${formatCurrency(summary?.reserved_amount || 0)}`,
      },
      {
        label: '累计抵扣 / 已提现',
        value: `${formatCurrency(summary?.purchase_consumed_amount || 0)} / ${formatCurrency(summary?.withdraw_done_amount || 0)}`,
      },
    ],
    [summary],
  );

  const columns = useMemo<ColumnDef<InviteCashbackUserRecord, unknown>[]>(
    () => [
      {
        id: 'user',
        header: '用户',
        size: 260,
        enableHiding: false,
        cell: ({ row }) => (
          <UserIdentityCell
            className="min-w-[190px]"
            userId={row.original.user_id}
            username={row.original.username}
            email={row.original.email}
          />
        ),
      },
      {
        id: 'activated_at',
        header: '参与时间',
        size: 160,
        meta: { label: '参与时间' } as AdminColumnMeta,
        cell: ({ row }) => (
          <span className="whitespace-nowrap text-[13px] tabular-nums text-[var(--a-fg-muted)]">
            {row.original.activated_at
              ? dayjs(row.original.activated_at).format('YYYY-MM-DD HH:mm')
              : '—'}
          </span>
        ),
      },
      {
        id: 'invitees_orders',
        header: '返现下级 / 订单',
        size: 150,
        meta: { label: '返现下级 / 订单' } as AdminColumnMeta,
        cell: ({ row }) => (
          <span className="tabular-nums text-[13px] text-[var(--a-fg)]">
            {row.original.rewarded_invitees} 人 / {row.original.reward_orders} 单
          </span>
        ),
      },
      {
        id: 'cashback_basis_amount',
        header: '返现基数',
        size: 130,
        meta: { align: 'right', label: '返现基数' } as AdminColumnMeta,
        cell: ({ row }) => (
          <span className="tabular-nums text-[13px] text-[var(--a-fg)]">
            {formatCurrency(row.original.cashback_basis_amount)}
          </span>
        ),
      },
      {
        id: 'reward_amount',
        header: '累计返现',
        size: 130,
        meta: { align: 'right', label: '累计返现' } as AdminColumnMeta,
        cell: ({ row }) => (
          <Badge tone="success" className="tabular-nums">
            {formatCurrency(row.original.reward_amount)}
          </Badge>
        ),
      },
      {
        id: 'balance_state',
        header: '余额状态',
        size: 200,
        meta: { label: '余额状态' } as AdminColumnMeta,
        cell: ({ row }) => (
          <div className="space-y-0.5 text-xs leading-5 tabular-nums text-[var(--a-fg-muted)]">
            <div>
              可提 <span className="font-medium text-[var(--a-fg)]">{formatCurrency(row.original.available_amount)}</span>
            </div>
            <div>处理中 {formatCurrency(row.original.withdraw_pending_amount)}</div>
            <div>已提 {formatCurrency(row.original.withdraw_done_amount)}</div>
          </div>
        ),
      },
    ],
    [],
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <FilterBar className="justify-between">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="w-60">
            <Select
              value={campaignId || undefined}
              onValueChange={(value) => {
                setCampaignId(value);
                setPage(1);
              }}
              disabled={!selectableCampaigns.length}
            >
              <SelectTrigger aria-label="选择活动">
                <SelectValue placeholder="选择返现活动" />
              </SelectTrigger>
              <SelectContent>
                {selectableCampaigns.map((campaign) => (
                  <SelectItem key={campaign.id} value={campaign.id}>
                    {campaign.name || campaign.id}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <Input
            aria-label="搜索返现用户"
            placeholder="搜索用户 ID、用户名或邮箱"
            value={queryInput}
            onChange={(e) => setQueryInput(e.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                applySearch();
              }
            }}
            startIcon={<Search className="h-3.5 w-3.5" />}
            className="w-64"
          />

          <Button variant="secondary" size="sm" onClick={applySearch}>
            搜索
          </Button>

          <label className="inline-flex cursor-pointer items-center gap-2 pl-1 text-[13px] text-[var(--a-fg-muted)] select-none">
            <Switch
              checked={rewardedOnly}
              onCheckedChange={(checked) => {
                setRewardedOnly(checked);
                setPage(1);
              }}
            />
            <span>只看已有返现</span>
          </label>
        </div>

        <SimpleTooltip content="刷新返现活动数据">
          <Button
            variant="outline"
            size="icon"
            aria-label="刷新返现活动数据"
            disabled={loading || !campaignId}
            onClick={() => void load()}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          </Button>
        </SimpleTooltip>
      </FilterBar>

      {!campaignId ? (
        <div className="px-4 py-14 md:px-6">
          <EmptyState
            title="请先创建返现活动"
            description="在「返现活动配置」中新增并保存活动后，即可在此查看参与与返现数据。"
          />
        </div>
      ) : loading && !overview ? (
        <LoadingState label="加载活动数据…" />
      ) : (
        <>
          <div className="px-4 pb-4 md:px-6">
            <MetricStrip items={metrics} columns={4} />
          </div>

          <DataTable
            columns={columns}
            data={users}
            highlightQuery={query}
            loading={loading}
            error={error}
            onRetry={() => void load()}
            emptyTitle="暂无返现用户"
            emptyDescription="当前活动与筛选条件下暂无符合记录。"
            heightMode="viewport"
            enableColumnVisibility
            columnVisibilityStorageKey="star_admin_invite_cashback_users_columns_v1"
            getRowId={(row) => String(row.user_id)}
            page={page}
            pageSize={PAGE_SIZE}
            total={total}
            onPageChange={setPage}
          />
        </>
      )}
    </div>
  );
};
