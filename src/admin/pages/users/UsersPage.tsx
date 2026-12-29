import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, RefreshCw, RotateCcw, Search, X, Zap } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import adminApiService from '../../../services/adminApi';
import type { User, UserQueryParams } from '../../../types/admin';
import { useAdminAuth } from '../../../contexts/AdminAuthContext';
import {
  DataTable,
  ExactSearchPopover,
  FilterBar,
  PageHeader,
} from '../../components';
import {
  adminToast,
  Button,
  ConfirmDialog,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  type ConfirmRequest,
} from '../../ui';
import { ClearLimitDialog } from './ClearLimitDialog';
import { buildUserColumns } from './columns';
import { CompensationDialog } from './CompensationDialog';
import { CreateUserDialog } from './CreateUserDialog';
import { type DetailTabKey, UserDetailSheet } from './UserDetailSheet';
import { UserOwnershipDialog } from './UserOwnershipDialog';
import { UserPasswordResetDialog } from './UserPasswordResetDialog';

const UsersPage: React.FC = () => {
  const queryClient = useQueryClient();
  const { can } = useAdminAuth();
  const canCreate = can('user.create');
  const canUpdate = can('user.update');
  const canChangeOwner = can('user.ownership.update');
  const canDelete = can('user.delete');
  const canChangeStatus = can('user.status.update');
  const canResetLimit = can('user.limit.reset');
  const canRefreshPackages = can('user.package_cache.refresh');
  const canGrantCompensation = can('user.compensation.grant');
  const canReadPackages = can('package.read');
  const canResetPassword = can('user.password.reset');

  const [urlParams, setUrlParams] = useSearchParams();
  const linkedEmail = urlParams.get('email')?.trim() || '';
  const initialQuery = urlParams.get('query')?.trim() || linkedEmail;

  const [searchInput, setSearchInput] = useState(initialQuery);
  const [searchQuery, setSearchQuery] = useState(initialQuery);
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'disabled'>('all');
  const [exactDraft, setExactDraft] = useState<Record<string, string>>({});
  const [exactFilters, setExactFilters] = useState<Record<string, string>>({});
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  const [refreshingPackageUserId, setRefreshingPackageUserId] = useState<number | null>(null);
  const [clearLimitBusy, setClearLimitBusy] = useState(false);

  const [createOpen, setCreateOpen] = useState(false);
  const [quickClearOpen, setQuickClearOpen] = useState(false);
  const [detailUser, setDetailUser] = useState<User | null>(null);
  const [detailTab, setDetailTab] = useState<DetailTabKey>('profile');
  const [ownershipUser, setOwnershipUser] = useState<User | null>(null);
  const [passwordResetUser, setPasswordResetUser] = useState<User | null>(null);
  const [compensationUser, setCompensationUser] = useState<User | null>(null);
  const [confirmReq, setConfirmReq] = useState<ConfirmRequest | null>(null);

  useEffect(() => {
    const linked = urlParams.get('query')?.trim() || urlParams.get('email')?.trim() || '';
    if (!linked) return;
    setSearchInput(linked);
    setSearchQuery(linked);
    setPage(1);
  }, [urlParams]);

  const queryParams: UserQueryParams = useMemo(() => {
    const params: UserQueryParams = { current_page: page, page_size: pageSize };
    if (linkedEmail && searchQuery === linkedEmail && !urlParams.get('query')) {
      params.email = linkedEmail;
    } else if (searchQuery.trim()) {
      params.querystring = searchQuery.trim();
    }
    if (statusFilter !== 'all') {
      params.status = statusFilter === 'active' ? 1 : 0;
    }
    if (exactFilters.id) params.id = Number(exactFilters.id);
    if (exactFilters.email) params.email = exactFilters.email;
    if (exactFilters.username) params.username = exactFilters.username;
    return params;
  }, [page, pageSize, linkedEmail, searchQuery, statusFilter, exactFilters, urlParams]);

  const {
    data: usersResult,
    isLoading,
    isFetching,
    error: usersError,
    refetch,
  } = useQuery({
    queryKey: ['admin', 'users', 'list', queryParams],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const resp = await adminApiService.getUsers(queryParams);
      if (resp.code !== 20000) throw new Error(resp.msg || '获取用户列表失败');
      return {
        rows: Array.isArray(resp.data) ? resp.data : [],
        total: Number(resp.total) || 0,
      };
    },
  });

  const users = useMemo(() => usersResult?.rows ?? [], [usersResult]);
  const total = usersResult?.total ?? 0;

  useEffect(() => {
    const maxPage = Math.max(1, Math.ceil(total / pageSize));
    if (total > 0 && page > maxPage) setPage(maxPage);
  }, [total, pageSize, page]);

  const userIdsKey = useMemo(() => users.map((u) => u.id).join(','), [users]);

  const { data: usageByUser = {} } = useQuery<
    Record<string, { questions: number; quota_cost: number; last_used_at: string | null }>
  >({
    queryKey: ['admin', 'users', 'usage-batch', userIdsKey],
    enabled: users.length > 0,
    queryFn: async () => {
      const res = await adminApiService.getUsageBatch(
        users.map((u) => u.id),
        7,
      );
      return res?.items || {};
    },
  });

  const { data: packageLevels = [] } = useQuery<Array<{ level: string; category: string }>>({
    queryKey: ['admin', 'packages', 'levels'],
    enabled: canGrantCompensation && canReadPackages,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const resp = await adminApiService.getPackages({ page_size: 1000 });
      if (resp.code !== 20000 || !Array.isArray(resp.data)) return [];
      const seen = new Set<string>();
      const list: Array<{ level: string; category: string }> = [];
      resp.data.forEach((p) => {
        const key = `${p.level}|${p.category}`;
        if (p.level && p.category && !seen.has(key)) {
          seen.add(key);
          list.push({ level: p.level, category: p.category });
        }
      });
      return list;
    },
  });

  const invalidateUsers = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: ['admin', 'users'] });
  }, [queryClient]);

  const handleSearch = () => {
    const next = searchInput.trim();
    if (page === 1 && searchQuery === next) {
      void refetch();
      return;
    }
    if (linkedEmail && next !== linkedEmail) setUrlParams({}, { replace: true });
    setPage(1);
    setSearchQuery(next);
  };

  const handleReset = () => {
    if (linkedEmail) setUrlParams({}, { replace: true });
    setSearchInput('');
    setSearchQuery('');
    setStatusFilter('all');
    setExactDraft({});
    setExactFilters({});
    setPage(1);
  };

  const executeClearLimit = useCallback(
    async (user: User): Promise<boolean> => {
      if (clearLimitBusy) return false;
      setClearLimitBusy(true);
      try {
        const resp = await adminApiService.clearUserLimit(user.id);
        if (resp.code === 20000) {
          const d = resp.data || {};
          const parts: string[] = ['限速已清除'];
          if (d.unban === 'done') parts.push('已解封');
          else if (d.unban === 'skipped') parts.push('未封禁');
          else if (typeof d.unban === 'string' && (d.unban.startsWith('failed') || d.unban.startsWith('error')))
            parts.push('解封失败');
          if (d.whitelist === 'done') parts.push('已加白');
          else if (d.whitelist === 'skipped') parts.push('已在白名单');
          else if (
            typeof d.whitelist === 'string' &&
            (d.whitelist.startsWith('failed') || d.whitelist.startsWith('error'))
          )
            parts.push('加白失败');
          adminToast.success(parts.join(' · '));
          return true;
        }
        adminToast.error(resp.msg || '解除限速失败');
      } catch {
        adminToast.error('解除限速失败');
      } finally {
        setClearLimitBusy(false);
      }
      return false;
    },
    [clearLimitBusy],
  );

  const handleRefreshPackages = useCallback(
    async (user: User) => {
      if (refreshingPackageUserId !== null) return;
      setRefreshingPackageUserId(user.id);
      try {
        const resp = await adminApiService.refreshUserPackages(user.id);
        if (resp.code !== 20000) throw new Error(resp.msg || '刷新用户套餐失败');
        adminToast.success(`用户 #${user.id} 套餐信息已刷新到 Redis`);
        await invalidateUsers();
      } catch (err) {
        adminToast.error(err instanceof Error ? err.message : '刷新用户套餐失败');
      } finally {
        setRefreshingPackageUserId(null);
      }
    },
    [invalidateUsers, refreshingPackageUserId],
  );

  const openClearLimitConfirm = useCallback(
    (user: User) => {
      setConfirmReq({
        title: '确认解除限速',
        confirmLabel: '确认解除',
        description: `将为用户 ${user.username || user.email}（#${user.id}）同步执行：清除限速 + 解封 + 加入白名单。`,
        onConfirm: async () => {
          await executeClearLimit(user);
        },
      });
    },
    [executeClearLimit],
  );

  const openDeleteConfirm = useCallback(
    (user: User) => {
      setConfirmReq({
        title: '确认删除用户',
        danger: true,
        confirmLabel: '确认删除',
        description: `确定要删除用户 ${user.username || user.email}（#${user.id}）吗？\n\n删除后不可恢复，请谨慎确认。`,
        onConfirm: async () => {
          const resp = await adminApiService.deleteUser(user.id);
          if (resp.code === 20000) {
            adminToast.success('删除用户成功');
            await invalidateUsers();
          } else {
            adminToast.error(resp.msg || '删除用户失败');
          }
        },
      });
    },
    [invalidateUsers],
  );

  const columns = useMemo(
    () =>
      buildUserColumns({
        usageByUser,
        refreshingPackageUserId,
        canUpdate,
        canChangeOwner,
        canDelete,
        canResetLimit,
        canRefreshPackages,
        canGrantCompensation,
        canResetPassword,
        onOpenProfile: (user, tab = 'profile') => {
          setDetailTab(tab);
          setDetailUser(user);
        },
        onChangeOwner: (user) => setOwnershipUser(user),
        onResetPassword: (user) => setPasswordResetUser(user),
        onClearLimit: openClearLimitConfirm,
        onRefreshPackages: (user) => void handleRefreshPackages(user),
        onOpenCompensation: (user) => setCompensationUser(user),
        onDelete: openDeleteConfirm,
      }),
    [
      usageByUser,
      refreshingPackageUserId,
      canUpdate,
      canChangeOwner,
      canDelete,
      canResetLimit,
      canRefreshPackages,
      canGrantCompensation,
      canResetPassword,
      openClearLimitConfirm,
      handleRefreshPackages,
      openDeleteConfirm,
    ],
  );

  const hasFilters = Boolean(
    searchInput.trim() ||
      searchQuery.trim() ||
      statusFilter !== 'all' ||
      Object.values(exactFilters).some(Boolean),
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        title="用户管理"
        count={total}
        description="管理账号归属、会员套餐与近期活跃情况"
        actions={
          <>
            {canResetLimit && (
              <Button variant="outline" size="sm" onClick={() => setQuickClearOpen(true)}>
                <Zap className="h-3.5 w-3.5" />
                解除限速
              </Button>
            )}
            {canCreate && (
              <Button variant="primary" size="sm" onClick={() => setCreateOpen(true)}>
                <Plus className="h-3.5 w-3.5" />
                添加用户
              </Button>
            )}
          </>
        }
      />

      {/* Uniform-height, uniform-border DataTable Toolbar */}
      <FilterBar className="justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <div className="w-full sm:w-72">
            <Input
              id="users-search-input"
              name="q"
              aria-label="搜索用户名、邮箱或 ID"
              placeholder="搜索邮箱、用户名或 ID…"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
              startIcon={<Search className="h-3.5 w-3.5" />}
              endIcon={
                searchInput ? (
                  <button
                    type="button"
                    aria-label="清空搜索"
                    onClick={() => {
                      setSearchInput('');
                      setSearchQuery('');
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

          <div className="w-[calc(50%-0.25rem)] sm:w-32">
            <Select
              value={statusFilter}
              onValueChange={(val) => {
                setStatusFilter(val as 'all' | 'active' | 'disabled');
                setPage(1);
              }}
            >
              <SelectTrigger aria-label="按账号状态筛选">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">全部状态</SelectItem>
                <SelectItem value="active">正常</SelectItem>
                <SelectItem value="disabled">禁用</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <ExactSearchPopover
            fields={[
              { key: 'id', label: '用户 ID', type: 'number', placeholder: '精确用户 ID' },
              { key: 'email', label: '邮箱', type: 'email', placeholder: '完整邮箱地址' },
              { key: 'username', label: '用户名', placeholder: '精确用户名' },
            ]}
            values={exactDraft}
            onChange={(key, value) => setExactDraft((prev) => ({ ...prev, [key]: value }))}
            onApply={() => {
              if (linkedEmail) {
                setUrlParams({}, { replace: true });
                setSearchInput('');
                setSearchQuery('');
              }
              setExactFilters({ ...exactDraft });
              setPage(1);
            }}
            onClear={() => {
              setExactDraft({});
              setExactFilters({});
              setPage(1);
            }}
          />

          <Button variant="secondary" size="sm" onClick={handleSearch}>
            搜索
          </Button>

          {hasFilters && (
            <Button variant="ghost" size="sm" onClick={handleReset}>
              <RotateCcw className="h-3.5 w-3.5" />
              重置
            </Button>
          )}
        </div>

        <Button
          variant="outline"
          size="icon"
          aria-label="刷新用户列表"
          title="刷新用户列表"
          onClick={() => void refetch()}
          disabled={isFetching}
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} />
        </Button>
      </FilterBar>

      <DataTable
        columns={columns}
        data={users}
        loading={isLoading || isFetching}
        error={usersError instanceof Error ? usersError.message : ''}
        onRetry={() => void refetch()}
        emptyTitle="暂无匹配的用户"
        emptyDescription="可尝试调整筛选条件或清空搜索关键词。"
        heightMode="viewport"
        enableSorting
        enableColumnVisibility
        columnVisibilityStorageKey="star_admin_users_columns_v1"
        highlightQuery={[searchQuery, exactFilters.id, exactFilters.email, exactFilters.username]
          .filter(Boolean)
          .join(' ')}
        getRowId={(row) => String(row.id)}
        onRowDoubleClick={(user) => {
          setDetailTab('profile');
          setDetailUser(user);
        }}
        getRowContextActions={(user) => [
          {
            key: 'profile',
            label: '查看用户档案',
            onSelect: () => {
              setDetailTab('profile');
              setDetailUser(user);
            },
          },
          {
            key: 'usage',
            label: '查看近 7 天用量',
            onSelect: () => {
              setDetailTab('usage');
              setDetailUser(user);
            },
          },
          {
            key: 'copy-email',
            label: '复制邮箱 / ID',
            onSelect: () => {
              const text = user.email || String(user.id);
              void navigator.clipboard.writeText(text).then(
                () => adminToast.success(`已复制 ${text}`),
                () => adminToast.error('复制失败'),
              );
            },
          },
          {
            key: 'owner',
            label: '修改归属',
            hidden: !(canChangeOwner && !user.deleted_at && user.membership_version != null),
            dividerBefore: true,
            onSelect: () => setOwnershipUser(user),
          },
          {
            key: 'reset-pwd',
            label: '重置密码',
            disabled: !canResetPassword,
            onSelect: () => setPasswordResetUser(user),
          },
          {
            key: 'clear-limit',
            label: '清除限速',
            disabled: !canResetLimit,
            onSelect: () => openClearLimitConfirm(user),
          },
          {
            key: 'delete',
            label: '删除用户',
            disabled: !canDelete,
            danger: true,
            onSelect: () => openDeleteConfirm(user),
          },
        ]}
        page={page}
        pageSize={pageSize}
        total={total}
        pageSizeOptions={[10, 20, 50, 100]}
        onPageChange={setPage}
        onPageSizeChange={(nextSize) => {
          setPageSize(nextSize);
          setPage(1);
        }}
      />

      <CreateUserDialog open={createOpen} onOpenChange={setCreateOpen} onCreated={invalidateUsers} />

      <ClearLimitDialog
        open={quickClearOpen}
        onOpenChange={setQuickClearOpen}
        onExecuteClearLimit={executeClearLimit}
        busy={clearLimitBusy}
      />

      <UserDetailSheet
        user={detailUser}
        initialTab={detailTab}
        canUpdate={canUpdate}
        canChangeStatus={canChangeStatus}
        canRefreshPackages={canRefreshPackages}
        refreshingPackages={refreshingPackageUserId === detailUser?.id}
        onRefreshPackages={handleRefreshPackages}
        onRequestConfirm={setConfirmReq}
        onUpdated={invalidateUsers}
        onClose={() => setDetailUser(null)}
      />

      <CompensationDialog
        user={compensationUser}
        packageLevels={packageLevels}
        onClose={() => setCompensationUser(null)}
        onGranted={invalidateUsers}
      />

      {canChangeOwner && (
        <UserOwnershipDialog
          user={ownershipUser}
          onClose={() => setOwnershipUser(null)}
          onChanged={invalidateUsers}
        />
      )}

      <UserPasswordResetDialog
        user={passwordResetUser}
        canReset={canResetPassword}
        onClose={() => setPasswordResetUser(null)}
      />

      <ConfirmDialog request={confirmReq} onClose={() => setConfirmReq(null)} />
    </div>
  );
};

export default UsersPage;
