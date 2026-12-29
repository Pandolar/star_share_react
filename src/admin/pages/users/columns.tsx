import React from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import dayjs from 'dayjs';
import {
  Gift,
  KeyRound,
  RefreshCw,
  Trash2,
  UserCog,
  Zap,
} from 'lucide-react';
import type { User } from '../../../types/admin';
import {
  PackageIdentityCell,
  RowActions,
  UserIdentityCell,
  type AdminColumnMeta,
} from '../../components';
import { formatCompactDateTime, formatCurrency, formatNumber } from '../../lib/format';
import {
  Badge,
  StatusDot,
} from '../../ui';
import { ownershipShortTag } from './helpers';

export interface UserRowActions {
  usageByUser: Record<string, { questions: number; quota_cost: number; last_used_at: string | null }>;
  refreshingPackageUserId: number | null;
  canUpdate: boolean;
  canChangeOwner: boolean;
  canDelete: boolean;
  canResetLimit: boolean;
  canRefreshPackages: boolean;
  canGrantCompensation: boolean;
  canResetPassword: boolean;
  onOpenProfile: (user: User, tab?: 'profile' | 'usage') => void;
  onChangeOwner: (user: User) => void;
  onResetPassword: (user: User) => void;
  onClearLimit: (user: User) => void;
  onRefreshPackages: (user: User) => void;
  onOpenCompensation: (user: User) => void;
  onDelete: (user: User) => void;
}

export function buildUserColumns(ctx: UserRowActions): ColumnDef<User, unknown>[] {
  return [
    {
      id: 'user',
      header: '用户',
      size: 295,
      enableSorting: false,
      enableHiding: false,
      meta: { label: '用户' } as AdminColumnMeta,
      cell: ({ row }) => {
        const u = row.original;
        const ownerTag = ownershipShortTag(u);
        const showOwnerBadge = u.membership_type !== 'standard';

        return (
          <UserIdentityCell
            className="min-w-[220px] max-w-[300px]"
            userId={u.id}
            username={u.username}
            email={u.email}
            tel={u.tel}
            badge={
              showOwnerBadge ? (
                <Badge tone={ownerTag.tone} title={ownerTag.title}>
                  {ownerTag.label}
                </Badge>
              ) : undefined
            }
            extraMeta={!showOwnerBadge ? '自营' : undefined}
          />
        );
      },
    },
    {
      id: 'membership',
      header: '套餐与权益',
      size: 225,
      enableSorting: false,
      meta: { label: '套餐与权益' } as AdminColumnMeta,
      cell: ({ row }) => {
        const m = row.original.membership;
        if (!m || m.status === 'free') {
          return (
            <PackageIdentityCell
              className="min-w-[165px]"
              name="免费版"
              level="Free"
              subtitle="长期有效"
            />
          );
        }
        const expiryText =
          m.status === 'active' && m.expires_at
            ? `至 ${dayjs(m.expires_at).format('YYYY-MM-DD')}`
            : m.remaining_minutes
              ? `剩余 ${Math.max(1, Math.ceil(m.remaining_minutes / 1440))} 天`
              : '已冻结';
        return (
          <PackageIdentityCell
            className="min-w-[175px] max-w-[235px]"
            name={m.package_name || '—'}
            level={m.level}
            subtitle={expiryText}
          />
        );
      },
    },
    {
      id: 'usage7d',
      header: '7日提问',
      size: 114,
      enableSorting: true,
      accessorFn: (row) => ctx.usageByUser[String(row.id)]?.questions ?? -1,
      meta: { align: 'right', label: '7日提问' } as AdminColumnMeta,
      cell: ({ row }) => {
        const u = row.original;
        const count = ctx.usageByUser[String(u.id)]?.questions;
        return (
          <button
            type="button"
            onClick={() => ctx.onOpenProfile(u, 'usage')}
            title="查看近 7 天用量趋势"
            className="inline-flex h-7 min-w-[38px] items-center justify-end rounded-md px-2 text-[14px] font-medium tabular-nums text-[var(--a-fg)] transition-colors hover:bg-[var(--a-primary-soft)] hover:text-[var(--a-primary-text)]"
          >
            {count == null ? '—' : formatNumber(count)}
          </button>
        );
      },
    },
    {
      id: 'cash',
      header: '累计充值',
      size: 136,
      enableSorting: true,
      accessorFn: (row) => Number(row.cash_summary?.paid_amount || 0),
      meta: { align: 'right', label: '累计充值' } as AdminColumnMeta,
      cell: ({ row }) => {
        const paid = Number(row.original.cash_summary?.paid_amount || 0);
        const count = row.original.cash_summary?.paid_orders || 0;
        return (
          <div className="whitespace-nowrap leading-snug tabular-nums">
            <div
              className={
                paid > 0
                  ? 'text-[13.5px] font-medium text-[var(--a-fg)]'
                  : 'text-[13px] text-[var(--a-fg-muted)]'
              }
            >
              {formatCurrency(paid)}
            </div>
            <div className="text-[11.5px] text-[var(--a-fg-muted)]">{count} 笔</div>
          </div>
        );
      },
    },
    {
      id: 'inviter',
      header: '邀请人',
      size: 195,
      enableSorting: false,
      meta: { label: '邀请人' } as AdminColumnMeta,
      cell: ({ row }) => {
        const inv = row.original.inviter;
        if (!inv) return <span className="text-[var(--a-fg-muted)]">—</span>;
        return (
          <UserIdentityCell
            className="max-w-[190px]"
            size="sm"
            userId={inv.id}
            username={inv.username}
            email={inv.email}
          />
        );
      },
    },
    {
      id: 'status',
      header: '状态',
      size: 86,
      enableSorting: false,
      meta: { label: '状态' } as AdminColumnMeta,
      cell: ({ row }) => (
        <StatusDot tone={row.original.status === 1 ? 'success' : 'danger'} className="text-[13.5px]">
          {row.original.status === 1 ? '正常' : '禁用'}
        </StatusDot>
      ),
    },
    {
      id: 'createdAt',
      header: '注册时间',
      size: 120,
      enableSorting: true,
      accessorFn: (row) => new Date(row.created_at).getTime() || 0,
      meta: { label: '注册时间' } as AdminColumnMeta,
      cell: ({ row }) => (
        <span
          className="whitespace-nowrap text-[13px] tabular-nums text-[var(--a-fg-muted)]"
          title={dayjs(row.original.created_at).format('YYYY-MM-DD HH:mm:ss')}
        >
          {formatCompactDateTime(row.original.created_at)}
        </span>
      ),
    },
    {
      id: 'actions',
      header: '操作',
      size: 112,
      enableSorting: false,
      enableHiding: false,
      meta: { align: 'right', stickyRight: true, label: '操作' } as AdminColumnMeta,
      cell: ({ row }) => {
        const u = row.original;
        const isRefreshing = ctx.refreshingPackageUserId === u.id;
        return (
          <RowActions
            menuAriaLabel={`用户 #${u.id} 更多操作`}
            primary={{
              label: '档案',
              onClick: () => ctx.onOpenProfile(u, 'profile'),
            }}
            items={[
              {
                key: 'owner',
                label: '修改归属',
                icon: <UserCog className="h-3.5 w-3.5 text-[var(--a-fg-muted)]" />,
                hidden: !(ctx.canChangeOwner && !u.deleted_at && u.membership_version != null),
                onSelect: () => ctx.onChangeOwner(u),
              },
              {
                key: 'password',
                label: '重置密码',
                icon: <KeyRound className="h-3.5 w-3.5 text-[var(--a-fg-muted)]" />,
                disabled: !ctx.canResetPassword,
                onSelect: () => ctx.onResetPassword(u),
              },
              {
                key: 'limit',
                label: '清除限速',
                icon: <Zap className="h-3.5 w-3.5 text-[var(--a-fg-muted)]" />,
                disabled: !ctx.canResetLimit,
                onSelect: () => ctx.onClearLimit(u),
              },
              {
                key: 'refresh-pkg',
                label: '刷新用户套餐',
                icon: (
                  <RefreshCw
                    className={`h-3.5 w-3.5 text-[var(--a-fg-muted)] ${isRefreshing ? 'animate-spin' : ''}`}
                  />
                ),
                disabled: !ctx.canRefreshPackages,
                onSelect: () => ctx.onRefreshPackages(u),
              },
              {
                key: 'compensation',
                label: '补偿套餐',
                icon: <Gift className="h-3.5 w-3.5 text-[var(--a-fg-muted)]" />,
                disabled: !ctx.canGrantCompensation,
                onSelect: () => ctx.onOpenCompensation(u),
              },
              {
                key: 'delete',
                label: '删除用户',
                icon: <Trash2 className="h-3.5 w-3.5" />,
                disabled: !ctx.canDelete,
                danger: true,
                onSelect: () => ctx.onDelete(u),
              },
            ]}
          />
        );
      },
    },
  ];
}
