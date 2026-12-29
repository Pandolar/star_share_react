import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import dayjs from 'dayjs';
import {
  Eye,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  UserMinus,
  X,
  XCircle,
} from 'lucide-react';
import adminApiService from '../../../services/adminApi';
import type {
  AdminTeamDetailData,
  AdminTeamMember,
  AdminTeamOrder,
  AdminTeamQueryParams,
  AdminTeamRecord,
  AdminTeamStatus,
  Package,
} from '../../../types/admin';
import { useAdminAuth } from '../../../contexts/AdminAuthContext';
import {
  DataTable,
  DetailListSkeleton,
  FilterBar,
  MetricStrip,
  PackageIdentityCell,
  PageHeader,
  UserIdentityCell,
  type AdminColumnMeta,
} from '../../components';
import { formatCurrency } from '../../lib/format';
import {
  adminToast,
  Alert,
  Badge,
  Button,
  ConfirmDialog,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  type BadgeProps,
  type ConfirmRequest,
} from '../../ui';

type MemberAction = 'suspend' | 'resume' | 'remove' | 'revoke';

const TEAM_STATUS: Record<AdminTeamStatus, { label: string; tone: BadgeProps['tone'] }> = {
  pending: { label: '待支付', tone: 'warning' },
  active: { label: '生效中', tone: 'success' },
  expired: { label: '已到期', tone: 'danger' },
  cancelled: { label: '已取消', tone: 'danger' },
};

const MEMBER_STATUS: Record<
  AdminTeamMember['status'],
  { label: string; tone: BadgeProps['tone'] }
> = {
  invited: { label: '待接受', tone: 'warning' },
  active: { label: '正常', tone: 'success' },
  suspended: { label: '已暂停', tone: 'warning' },
  removed: { label: '已移除', tone: 'danger' },
  left: { label: '已退出', tone: 'neutral' },
};

const ORDER_STATUS: Record<
  AdminTeamOrder['status'],
  { label: string; tone: BadgeProps['tone'] }
> = {
  pending: { label: '待支付', tone: 'warning' },
  paid: { label: '已支付', tone: 'success' },
  failed: { label: '失败', tone: 'danger' },
};

const ORDER_TYPE: Record<AdminTeamOrder['order_type'], string> = {
  team_initial: '首次购买',
  team_change: '套餐调整',
  team_renewal: '团队续费',
};

const ACTION_TEXT: Record<
  MemberAction,
  { title: string; button: string; description: string; danger: boolean }
> = {
  suspend: {
    title: '暂停团队成员',
    button: '确认暂停',
    description: '暂停后该成员将立即失去团队套餐权益，恢复后可重新使用。',
    danger: false,
  },
  resume: {
    title: '恢复团队成员',
    button: '确认恢复',
    description: '恢复后该成员将重新占用席位并获得团队套餐权益。',
    danger: false,
  },
  remove: {
    title: '移除团队成员',
    button: '确认移除',
    description: '移除后该成员退出团队并释放席位，此操作不会删除用户账号。',
    danger: true,
  },
  revoke: {
    title: '撤销团队邀请',
    button: '确认撤销',
    description: '撤销后邀请立即失效并释放预留席位。',
    danger: true,
  },
};

const formatDate = (value?: string | null) =>
  value ? dayjs(value).format('YYYY-MM-DD HH:mm') : '-';

const memberName = (member: AdminTeamMember) =>
  member.username || member.email || `用户 #${member.user_id}`;

const TeamsManagePage: React.FC = () => {
  const { can } = useAdminAuth();
  const canManageMembers = can('team.member.manage');
  const canCancelPending = can('team.cancel_pending');

  const [teams, setTeams] = useState<AdminTeamRecord[]>([]);
  const [packages, setPackages] = useState<Package[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<'all' | AdminTeamStatus>('active');
  const [packageId, setPackageId] = useState('all');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [total, setTotal] = useState(0);

  const [detailOpen, setDetailOpen] = useState(false);
  const [detailTab, setDetailTab] = useState<'members' | 'orders'>('members');
  const [selectedTeam, setSelectedTeam] = useState<AdminTeamRecord | null>(null);
  const [detail, setDetail] = useState<AdminTeamDetailData | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [confirmReq, setConfirmReq] = useState<ConfirmRequest | null>(null);

  const pageSummary = useMemo(
    () => ({
      active: teams.filter((team) => team.status === 'active').length,
      pending: teams.filter((team) => team.status === 'pending').length,
      occupied: teams.reduce(
        (sum, team) => sum + team.member_counts.active + team.member_counts.suspended,
        0,
      ),
    }),
    [teams],
  );

  const packageOptions = useMemo(
    () => [
      { key: 'all', label: '全部套餐' },
      ...packages.map((item) => ({
        key: String(item.id),
        label: `${item.package_name} · ${item.level}`,
      })),
    ],
    [packages],
  );

  const loadTeams = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const params: AdminTeamQueryParams = {
        current_page: page,
        page_size: pageSize,
        ...(query ? { querystring: query } : {}),
        ...(status !== 'all' ? { status } : {}),
        ...(packageId !== 'all' ? { package_id: Number(packageId) } : {}),
      };
      const response = await adminApiService.getTeams(params);
      if (response.code !== 20000) throw new Error(response.msg || '获取团队列表失败');
      const rows = Array.isArray(response.data) ? response.data : [];
      const nextTotal = Number(response.total) || 0;
      const nextPages = Math.max(1, Math.ceil(nextTotal / pageSize));
      setTeams(rows);
      setTotal(nextTotal);
      if (page > nextPages) setPage(nextPages);
    } catch (error) {
      const message = error instanceof Error ? error.message : '获取团队列表失败';
      setTeams([]);
      setTotal(0);
      setLoadError(message);
    } finally {
      setLoading(false);
    }
  }, [packageId, page, pageSize, query, status]);

  const loadDetail = useCallback(async (teamId: number) => {
    setDetailLoading(true);
    try {
      const response = await adminApiService.getTeamDetail(teamId);
      if (response.code !== 20000 || !response.data) {
        throw new Error(response.msg || '获取团队详情失败');
      }
      setDetail(response.data);
      setSelectedTeam(response.data.team);
    } catch (error) {
      setDetail(null);
      adminToast.error(error instanceof Error ? error.message : '获取团队详情失败');
    } finally {
      setDetailLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadTeams();
  }, [loadTeams]);

  useEffect(() => {
    void adminApiService
      .getPackages({ current_page: 1, page_size: 100 })
      .then((response) => {
        if (response.code === 20000 && Array.isArray(response.data)) {
          setPackages(response.data);
        }
      })
      .catch(() => undefined);
  }, []);

  const applySearch = () => {
    const next = searchInput.trim();
    if (page === 1 && query === next) {
      void loadTeams();
    } else {
      setPage(1);
      setQuery(next);
    }
  };

  const resetFilters = () => {
    setSearchInput('');
    setQuery('');
    setStatus('active');
    setPackageId('all');
    setPage(1);
  };

  const openDetail = useCallback(
    (team: AdminTeamRecord) => {
      setSelectedTeam(team);
      setDetail(null);
      setDetailTab('members');
      setDetailOpen(true);
      void loadDetail(team.id);
    },
    [loadDetail],
  );

  const requestMemberAction = useCallback(
    (action: MemberAction, member: AdminTeamMember) => {
      if (!selectedTeam) return;
      const cfg = ACTION_TEXT[action];
      const teamId = selectedTeam.id;
      setConfirmReq({
        title: cfg.title,
        confirmLabel: cfg.button,
        cancelLabel: '返回',
        danger: cfg.danger,
        description: `${cfg.description}\n\n操作成员：${memberName(member)}`,
        onConfirm: async () => {
          try {
            const response = await adminApiService.manageTeamMember(teamId, member.id, action);
            if (response.code !== 20000) throw new Error(response.msg || '操作失败');
            adminToast.success(response.msg || '操作成功');
            await Promise.all([loadTeams(), loadDetail(teamId)]);
          } catch (error) {
            adminToast.error(error instanceof Error ? error.message : '操作失败');
          }
        },
      });
    },
    [loadDetail, loadTeams, selectedTeam],
  );

  const requestCancelTeam = useCallback(
    (team: AdminTeamRecord) => {
      setConfirmReq({
        title: '取消待支付团队',
        confirmLabel: '确认取消团队',
        cancelLabel: '返回',
        danger: true,
        description: `该操作会使支付二维码立即失效。\n\n确定取消团队「${team.team_name}」吗？所有待支付订单将标记失败，所有者成员关系将解除。`,
        onConfirm: async () => {
          try {
            const response = await adminApiService.cancelPendingTeam(team.id);
            if (response.code !== 20000) throw new Error(response.msg || '操作失败');
            adminToast.success(response.msg || '操作成功');
            await Promise.all([loadTeams(), loadDetail(team.id)]);
          } catch (error) {
            adminToast.error(error instanceof Error ? error.message : '操作失败');
          }
        },
      });
    },
    [loadDetail, loadTeams],
  );

  const teamColumns = useMemo<ColumnDef<AdminTeamRecord, unknown>[]>(
    () => [
      {
        id: 'team',
        header: '团队',
        size: 220,
        enableSorting: false,
        enableHiding: false,
        meta: { label: '团队' } as AdminColumnMeta,
        cell: ({ row }) => {
          const team = row.original;
          return (
            <div className="min-w-[170px]">
              <p className="truncate text-[14px] font-medium text-[var(--a-fg)]" title={team.team_name}>
                {team.team_name}
              </p>
              <p className="mt-0.5 text-[12px] tabular-nums text-[var(--a-fg-muted)]">
                团队 #{team.id}
              </p>
            </div>
          );
        },
      },
      {
        id: 'owner',
        header: '所有者',
        size: 210,
        enableSorting: false,
        meta: { label: '所有者' } as AdminColumnMeta,
        cell: ({ row }) => {
          const owner = row.original.owner;
          return (
            <UserIdentityCell
              className="min-w-[190px]"
              userId={owner?.id}
              username={owner?.username}
              email={owner?.email}
            />
          );
        },
      },
      {
        id: 'package',
        header: '套餐',
        size: 215,
        enableSorting: false,
        meta: { label: '套餐' } as AdminColumnMeta,
        cell: ({ row }) => {
          const team = row.original;
          return (
            <PackageIdentityCell
              className="min-w-[165px]"
              name={team.package?.package_name}
              packageId={team.package?.id ?? team.pending_package_id}
              level={team.package?.level}
            />
          );
        },
      },
      {
        id: 'status',
        header: '状态',
        size: 100,
        enableSorting: false,
        meta: { label: '状态' } as AdminColumnMeta,
        cell: ({ row }) => {
          const cfg = TEAM_STATUS[row.original.status];
          return (
            <Badge tone={cfg.tone} dot>
              {cfg.label}
            </Badge>
          );
        },
      },
      {
        id: 'seats',
        header: '席位',
        size: 120,
        enableSorting: true,
        accessorFn: (row) => row.member_counts.active + row.member_counts.suspended,
        meta: { label: '席位' } as AdminColumnMeta,
        cell: ({ row }) => {
          const team = row.original;
          const used = team.member_counts.active + team.member_counts.suspended;
          return (
            <div className="whitespace-nowrap tabular-nums">
              <span className="font-medium text-[var(--a-fg)]">{used}</span>
              <span className="text-[var(--a-fg-muted)]"> / {team.seat_count}</span>
              {team.member_counts.invited > 0 && (
                <p className="mt-0.5 text-[12px] text-[var(--a-warning)]">
                  {team.member_counts.invited} 个邀请
                </p>
              )}
            </div>
          );
        },
      },
      {
        id: 'members',
        header: '成员',
        size: 160,
        enableSorting: false,
        meta: { label: '成员' } as AdminColumnMeta,
        cell: ({ row }) => {
          const counts = row.original.member_counts;
          return (
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge tone="success">正常 {counts.active}</Badge>
              {counts.suspended > 0 && <Badge tone="warning">暂停 {counts.suspended}</Badge>}
            </div>
          );
        },
      },
      {
        id: 'expires_at',
        header: '有效期',
        size: 165,
        enableSorting: true,
        accessorFn: (row) => (row.expires_at ? new Date(row.expires_at).getTime() : 0),
        meta: { label: '有效期' } as AdminColumnMeta,
        cell: ({ row }) => {
          const team = row.original;
          return (
            <div className="whitespace-nowrap tabular-nums">
              <p className="text-[13px] text-[var(--a-fg)]">{formatDate(team.expires_at)}</p>
              {team.pending_effective_at && (
                <p className="mt-0.5 text-[12px] text-[var(--a-primary-text)]">
                  待变更 {formatDate(team.pending_effective_at)}
                </p>
              )}
            </div>
          );
        },
      },
      {
        id: 'created_at',
        header: '创建时间',
        size: 150,
        enableSorting: true,
        accessorFn: (row) => (row.created_at ? new Date(row.created_at).getTime() : 0),
        meta: { label: '创建时间' } as AdminColumnMeta,
        cell: ({ row }) => (
          <span className="whitespace-nowrap text-[13px] tabular-nums text-[var(--a-fg-muted)]">
            {formatDate(row.original.created_at)}
          </span>
        ),
      },
      {
        id: 'actions',
        header: '操作',
        size: 96,
        enableSorting: false,
        enableHiding: false,
        meta: { align: 'right', stickyRight: true, label: '操作' } as AdminColumnMeta,
        cell: ({ row }) => (
          <div className="flex justify-end">
            <Button variant="outline" size="xs" onClick={() => openDetail(row.original)}>
              <Eye className="h-3.5 w-3.5" />
              详情
            </Button>
          </div>
        ),
      },
    ],
    [openDetail],
  );

  const memberColumns = useMemo<ColumnDef<AdminTeamMember, unknown>[]>(
    () => [
      {
        id: 'member',
        header: '成员',
        size: 220,
        enableSorting: false,
        meta: { label: '成员' } as AdminColumnMeta,
        cell: ({ row }) => {
          const member = row.original;
          const inviterLabel = member.inviter?.username || member.inviter?.email;
          return (
            <UserIdentityCell
              className="min-w-[190px]"
              userId={member.user_id}
              username={memberName(member)}
              email={member.email}
              footnote={inviterLabel ? `邀请人：${inviterLabel}` : undefined}
            />
          );
        },
      },
      {
        id: 'role',
        header: '角色',
        size: 90,
        enableSorting: false,
        meta: { label: '角色' } as AdminColumnMeta,
        cell: ({ row }) =>
          row.original.role === 'owner' ? (
            <Badge tone="primary">所有者</Badge>
          ) : (
            <span className="text-[13px] text-[var(--a-fg-muted)]">成员</span>
          ),
      },
      {
        id: 'status',
        header: '状态',
        size: 95,
        enableSorting: false,
        meta: { label: '状态' } as AdminColumnMeta,
        cell: ({ row }) => {
          const cfg = MEMBER_STATUS[row.original.status];
          return (
            <Badge tone={cfg.tone} dot>
              {cfg.label}
            </Badge>
          );
        },
      },
      {
        id: 'joined_or_invited',
        header: '邀请/加入时间',
        size: 165,
        enableSorting: false,
        meta: { label: '邀请/加入时间' } as AdminColumnMeta,
        cell: ({ row }) => {
          const member = row.original;
          return (
            <div className="whitespace-nowrap tabular-nums">
              <p className="text-[13px] text-[var(--a-fg)]">
                {member.status === 'invited'
                  ? formatDate(member.invited_at)
                  : formatDate(member.joined_at)}
              </p>
              {member.status === 'invited' && (
                <p className="mt-0.5 text-[12px] text-[var(--a-fg-muted)]">
                  到期 {formatDate(member.invite_expires_at)}
                </p>
              )}
            </div>
          );
        },
      },
      {
        id: 'left_at',
        header: '离开时间',
        size: 145,
        enableSorting: false,
        meta: {
          label: '离开时间',
          mobileHideIfEmpty: (member: AdminTeamMember) => !member.left_at,
        } as AdminColumnMeta,
        cell: ({ row }) => (
          <span className="whitespace-nowrap text-[13px] tabular-nums text-[var(--a-fg-muted)]">
            {formatDate(row.original.left_at)}
          </span>
        ),
      },
      {
        id: 'actions',
        header: '管理',
        size: 190,
        enableSorting: false,
        meta: {
          align: 'right',
          stickyRight: true,
          label: '管理',
          mobileHideIfEmpty: (member: AdminTeamMember) => {
            const activeTeam = detail?.team ?? selectedTeam;
            if (!canManageMembers || member.role === 'owner' || activeTeam?.status !== 'active') {
              return true;
            }
            return !['active', 'suspended', 'invited'].includes(member.status);
          },
        } as AdminColumnMeta,
        cell: ({ row }) => {
          const member = row.original;
          const activeTeam = detail?.team ?? selectedTeam;
          if (!canManageMembers || member.role === 'owner' || activeTeam?.status !== 'active') {
            return <span className="text-xs text-[var(--a-fg-subtle)]">-</span>;
          }
          if (!['active', 'suspended', 'invited'].includes(member.status)) {
            return <span className="text-xs text-[var(--a-fg-subtle)]">历史记录</span>;
          }
          return (
            <div className="flex flex-wrap justify-end gap-1.5">
              {member.status === 'active' && (
                <Button
                  size="xs"
                  variant="warningSoft"
                  onClick={() => requestMemberAction('suspend', member)}
                >
                  <PauseCircle className="h-3.5 w-3.5" />
                  暂停
                </Button>
              )}
              {member.status === 'suspended' && (
                <Button
                  size="xs"
                  variant="outline"
                  onClick={() => requestMemberAction('resume', member)}
                >
                  <PlayCircle className="h-3.5 w-3.5 text-[var(--a-success)]" />
                  恢复
                </Button>
              )}
              {(member.status === 'active' || member.status === 'suspended') && (
                <Button
                  size="xs"
                  variant="dangerSoft"
                  onClick={() => requestMemberAction('remove', member)}
                >
                  <UserMinus className="h-3.5 w-3.5" />
                  移除
                </Button>
              )}
              {member.status === 'invited' && (
                <Button
                  size="xs"
                  variant="dangerSoft"
                  onClick={() => requestMemberAction('revoke', member)}
                >
                  <XCircle className="h-3.5 w-3.5" />
                  撤销邀请
                </Button>
              )}
            </div>
          );
        },
      },
    ],
    [canManageMembers, detail?.team, requestMemberAction, selectedTeam],
  );

  const orderColumns = useMemo<ColumnDef<AdminTeamOrder, unknown>[]>(
    () => [
      {
        id: 'order',
        header: '订单',
        size: 210,
        enableSorting: false,
        meta: { label: '订单' } as AdminColumnMeta,
        cell: ({ row }) => {
          const order = row.original;
          return (
            <div className="min-w-[160px]">
              <p className="font-mono text-[12px] text-[var(--a-fg)]">{order.order_id}</p>
              <p className="mt-0.5 text-[12px] text-[var(--a-fg-muted)]">记录 #{order.id}</p>
            </div>
          );
        },
      },
      {
        id: 'order_type',
        header: '类型',
        size: 105,
        enableSorting: false,
        meta: { label: '类型' } as AdminColumnMeta,
        cell: ({ row }) => (
          <span className="whitespace-nowrap text-[13px] text-[var(--a-fg)]">
            {ORDER_TYPE[row.original.order_type]}
          </span>
        ),
      },
      {
        id: 'status',
        header: '状态',
        size: 95,
        enableSorting: false,
        meta: { label: '状态' } as AdminColumnMeta,
        cell: ({ row }) => {
          const cfg = ORDER_STATUS[row.original.status];
          return (
            <Badge tone={cfg.tone} dot>
              {cfg.label}
            </Badge>
          );
        },
      },
      {
        id: 'change',
        header: '套餐/席位变化',
        size: 185,
        enableSorting: false,
        meta: { label: '套餐/席位变化' } as AdminColumnMeta,
        cell: ({ row }) => {
          const order = row.original;
          return (
            <div className="whitespace-nowrap tabular-nums">
              <p className="text-[13px] text-[var(--a-fg)]">
                套餐 {order.old_package_id || '-'} → {order.new_package_id || order.package_id}
              </p>
              <p className="mt-0.5 text-[12px] text-[var(--a-fg-muted)]">
                席位 {order.old_seat_count || '-'} → {order.new_seat_count || '-'}
              </p>
            </div>
          );
        },
      },
      {
        id: 'amount',
        header: '金额',
        size: 110,
        enableSorting: false,
        meta: { align: 'right', label: '金额' } as AdminColumnMeta,
        cell: ({ row }) => {
          const order = row.original;
          return (
            <span className="font-medium tabular-nums text-[var(--a-fg)]">
              {formatCurrency(order.paid_amount ?? order.payable_amount ?? 0)}
            </span>
          );
        },
      },
      {
        id: 'time',
        header: '时间',
        size: 165,
        enableSorting: false,
        meta: { label: '时间' } as AdminColumnMeta,
        cell: ({ row }) => {
          const order = row.original;
          return (
            <div className="whitespace-nowrap tabular-nums">
              <p className="text-[13px] text-[var(--a-fg)]">{formatDate(order.created_at)}</p>
              {order.paid_at && (
                <p className="mt-0.5 text-[12px] text-[var(--a-success)]">
                  支付 {formatDate(order.paid_at)}
                </p>
              )}
            </div>
          );
        },
      },
    ],
    [],
  );

  const hasFilters = Boolean(
    searchInput.trim() || query.trim() || status !== 'active' || packageId !== 'all',
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        title="团队管理"
        count={total}
        description="查看全部团队、成员、邀请和团队订单。"
      />

      <div className="px-4 pb-3.5 md:px-6 md:pb-4">
        <MetricStrip
          columns={4}
          items={[
            { label: '团队总数', value: total },
            { label: '本页生效团队', value: pageSummary.active, tone: 'success' },
            { label: '本页待支付', value: pageSummary.pending, tone: 'warning' },
            { label: '本页占用席位', value: pageSummary.occupied, tone: 'primary' },
          ]}
        />
      </div>

      <FilterBar className="justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <div className="w-full sm:w-80">
            <Input
              aria-label="搜索团队名称、编号、所有者邮箱或用户名"
              placeholder="团队名称、编号、所有者邮箱或用户名"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && applySearch()}
              startIcon={<Search className="h-3.5 w-3.5" />}
              endIcon={
                searchInput ? (
                  <button
                    type="button"
                    aria-label="清空搜索"
                    onClick={() => {
                      setSearchInput('');
                      setQuery('');
                      setPage(1);
                    }}
                    className="rounded p-0.5 text-[var(--a-fg-muted)] hover:text-[var(--a-fg)]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                ) : undefined
              }
            />
          </div>

          <div className="w-[calc(50%-0.25rem)] sm:w-36">
            <Select
              value={status}
              onValueChange={(val) => {
                setStatus(val as 'all' | AdminTeamStatus);
                setPage(1);
              }}
            >
              <SelectTrigger aria-label="团队状态">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">全部状态</SelectItem>
                <SelectItem value="pending">待支付</SelectItem>
                <SelectItem value="active">生效中</SelectItem>
                <SelectItem value="expired">已到期</SelectItem>
                <SelectItem value="cancelled">已取消</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="w-[calc(50%-0.25rem)] sm:w-52">
            <Select
              value={packageId}
              onValueChange={(val) => {
                setPackageId(val);
                setPage(1);
              }}
            >
              <SelectTrigger aria-label="团队套餐">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {packageOptions.map((item) => (
                  <SelectItem key={item.key} value={item.key}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <Button variant="secondary" size="sm" onClick={applySearch}>
            搜索
          </Button>

          {hasFilters && (
            <Button variant="ghost" size="sm" onClick={resetFilters}>
              <RotateCcw className="h-3.5 w-3.5" />
              重置
            </Button>
          )}
        </div>

        <Button
          variant="outline"
          size="icon"
          aria-label="刷新团队列表"
          title="刷新团队列表"
          onClick={() => void loadTeams()}
          disabled={loading}
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
        </Button>
      </FilterBar>

      <DataTable
        columns={teamColumns}
        data={teams}
        highlightQuery={query}
        loading={loading}
        error={loadError}
        onRetry={() => void loadTeams()}
        emptyTitle="暂无符合条件的团队"
        emptyDescription="可尝试切换状态、套餐或清空搜索关键词。"
        heightMode="viewport"
        enableSorting
        enableColumnVisibility
        columnVisibilityStorageKey="star_admin_teams_columns_v1"
        getRowId={(row) => String(row.id)}
        onRowDoubleClick={openDetail}
        page={page}
        pageSize={pageSize}
        total={total}
        pageSizeOptions={[10, 20, 50]}
        onPageChange={setPage}
        onPageSizeChange={(nextSize) => {
          setPageSize(nextSize);
          setPage(1);
        }}
      />

      <Sheet
        open={detailOpen}
        onOpenChange={(open) => {
          setDetailOpen(open);
          if (!open) {
            setSelectedTeam(null);
            setDetail(null);
          }
        }}
      >
        <SheetContent side="right" widthClassName="w-full sm:max-w-[920px]">
          <SheetHeader>
            <div className="flex flex-wrap items-center gap-2">
              <SheetTitle>{selectedTeam?.team_name || '团队详情'}</SheetTitle>
              {selectedTeam && (
                <span className="text-xs tabular-nums text-[var(--a-fg-muted)]">
                  团队 #{selectedTeam.id}
                </span>
              )}
              {selectedTeam && (
                <Badge tone={TEAM_STATUS[selectedTeam.status].tone} dot>
                  {TEAM_STATUS[selectedTeam.status].label}
                </Badge>
              )}
            </div>
            <SheetDescription>
              查看团队套餐席位、成员管理、待接受邀请及历史订单记录
            </SheetDescription>
          </SheetHeader>

          <SheetBody className="space-y-5">
            {detailLoading && !detail ? (
              <DetailListSkeleton rows={5} />
            ) : detail ? (
              <>
                <MetricStrip
                  columns={4}
                  items={[
                    {
                      label: '所有者',
                      value: detail.team.owner?.username || detail.team.owner?.email || '-',
                      hint:
                        detail.team.owner?.email &&
                        detail.team.owner.email !== detail.team.owner.username
                          ? detail.team.owner.email
                          : detail.team.owner?.id
                            ? `用户 #${detail.team.owner.id}`
                            : undefined,
                    },
                    {
                      label: '当前套餐',
                      value: detail.team.package?.package_name || '-',
                      hint: detail.team.package?.level || '-',
                    },
                    {
                      label: '席位使用',
                      value: `${detail.team.member_counts.active + detail.team.member_counts.suspended} / ${detail.team.seat_count}`,
                      hint: `待接受邀请 ${detail.team.member_counts.invited}`,
                    },
                    {
                      label: '有效期',
                      value: formatDate(detail.team.expires_at),
                      hint: detail.team.created_at
                        ? `创建 ${formatDate(detail.team.created_at)}`
                        : undefined,
                    },
                  ]}
                />

                {detail.team.pending_package_id && (
                  <Alert tone="info" title="已安排下周期变更">
                    {`${detail.pending_package?.package_name || `套餐 #${detail.team.pending_package_id}`} · ${detail.team.pending_seat_count || detail.team.seat_count} 席 · ${formatDate(detail.team.pending_effective_at)} 生效`}
                  </Alert>
                )}

                {detail.team.status === 'pending' && (
                  <Alert tone="warning" title="团队尚未付款生效">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <span>
                        {canCancelPending
                          ? '管理员可取消该团队并使待支付订单失效。'
                          : '当前账号没有取消待支付团队的权限。'}
                      </span>
                      {canCancelPending && (
                        <Button
                          size="xs"
                          variant="dangerSoft"
                          onClick={() => requestCancelTeam(detail.team)}
                        >
                          <ShieldAlert className="h-3.5 w-3.5" />
                          取消待支付团队
                        </Button>
                      )}
                    </div>
                  </Alert>
                )}

                <Tabs
                  value={detailTab}
                  onValueChange={(v) => setDetailTab(v as 'members' | 'orders')}
                >
                  <TabsList>
                    <TabsTrigger value="members">
                      成员与邀请
                      <span className="rounded-full bg-[var(--a-surface-hover)] px-1.5 text-[11px] tabular-nums text-[var(--a-fg-muted)]">
                        {detail.members.length}
                      </span>
                    </TabsTrigger>
                    <TabsTrigger value="orders">
                      团队订单
                      <span className="rounded-full bg-[var(--a-surface-hover)] px-1.5 text-[11px] tabular-nums text-[var(--a-fg-muted)]">
                        {detail.orders.length}
                      </span>
                    </TabsTrigger>
                  </TabsList>

                  <TabsContent value="members">
                    <div className="overflow-hidden rounded-xl border border-[var(--a-border)]">
                      <DataTable
                        columns={memberColumns}
                        data={detail.members}
                        loading={detailLoading}
                        emptyTitle="暂无成员记录"
                        heightMode="auto"
                        maxHeight="360px"
                        getRowId={(row) => String(row.id)}
                      />
                    </div>
                  </TabsContent>

                  <TabsContent value="orders">
                    <div className="overflow-hidden rounded-xl border border-[var(--a-border)]">
                      <DataTable
                        columns={orderColumns}
                        data={detail.orders}
                        loading={detailLoading}
                        emptyTitle="暂无团队订单"
                        heightMode="auto"
                        maxHeight="360px"
                        getRowId={(row) => String(row.id)}
                      />
                    </div>
                  </TabsContent>
                </Tabs>
              </>
            ) : (
              <Alert tone="danger" title="无法加载团队详情">
                请关闭抽屉后重试，或点击下方重新加载按钮。
              </Alert>
            )}
          </SheetBody>

          <SheetFooter>
            {selectedTeam && (
              <Button
                variant="outline"
                size="sm"
                loading={detailLoading}
                onClick={() => void loadDetail(selectedTeam.id)}
              >
                <RefreshCw className="h-3.5 w-3.5" />
                刷新详情
              </Button>
            )}
            <Button variant="ghost" size="sm" onClick={() => setDetailOpen(false)}>
              关闭
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      <ConfirmDialog request={confirmReq} onClose={() => setConfirmReq(null)} />
    </div>
  );
};

export default TeamsManagePage;
