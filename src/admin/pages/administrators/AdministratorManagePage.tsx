import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import {
  Edit,
  Eye,
  KeyRound,
  MoreHorizontal,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import adminApiService from '../../../services/adminApi';
import { useAdminAuth } from '../../../contexts/AdminAuthContext';
import type {
  AdminPermission,
  AdminRole,
  AdministratorAccount,
  AdministratorAuditRecord,
  AdministratorSession,
} from '../../../types/admin';
import {
  DataTable,
  FilterBar,
  PageHeader,
  type AdminColumnMeta,
} from '../../components';
import { formatNumber } from '../../lib/format';
import {
  adminToast,
  Alert,
  Badge,
  Button,
  ConfirmDialog,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Input,
  SimpleTooltip,
  StatusDot,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  type ConfirmRequest,
} from '../../ui';
import {
  AccountFormDialog,
  AuditDetailDialog,
  ResetPasswordDialog,
  RoleDetailDialog,
  RoleEditDialog,
  type AccountFormState,
  type RoleEditFormState,
} from './AdministratorDialogs';

const EMPTY_ACCOUNT_FORM: AccountFormState = {
  username: '',
  display_name: '',
  email: '',
  password: '',
  status: 'active',
  role_codes: [],
  remarks: '',
};

const formatTime = (value?: string | null) =>
  value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '—';

const errorMessage = (error: unknown, fallback: string) =>
  error instanceof Error ? error.message : fallback;

function useDebouncedValue<T>(value: T, delay = 300): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delay);
    return () => window.clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

const AdministratorManagePage: React.FC = () => {
  const { can, principal } = useAdminAuth();

  const canReadAccounts = can('administrator.account.read');
  const canCreateAccounts = can('administrator.account.create');
  const canUpdateAccounts = can('administrator.account.update');
  const canDeleteAccounts = can('administrator.account.delete');
  const canReadRoles = can('administrator.role.read');
  const canReadSessions = can('administrator.session.read');
  const canRevokeSessions = can('administrator.session.revoke');
  const canReadAudit = can('administrator.audit.read');

  const availableTabs = useMemo(
    () =>
      [
        canReadAccounts && { key: 'accounts', title: '管理员账号' },
        canReadRoles && { key: 'roles', title: '固定角色' },
        canReadSessions && { key: 'sessions', title: '活跃会话' },
        canReadAudit && { key: 'audit', title: '安全审计' },
      ].filter(Boolean) as Array<{ key: string; title: string }>,
    [canReadAccounts, canReadRoles, canReadSessions, canReadAudit],
  );

  const [tab, setTab] = useState<string>(
    () => availableTabs[0]?.key || 'accounts',
  );

  useEffect(() => {
    if (
      availableTabs.length > 0 &&
      !availableTabs.some((item) => item.key === tab)
    ) {
      setTab(availableTabs[0].key);
    }
  }, [availableTabs, tab]);

  const [accounts, setAccounts] = useState<AdministratorAccount[]>([]);
  const [roles, setRoles] = useState<AdminRole[]>([]);
  const [permissions, setPermissions] = useState<AdminPermission[]>([]);
  const [sessions, setSessions] = useState<AdministratorSession[]>([]);
  const [audits, setAudits] = useState<AdministratorAuditRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');

  const [queryInput, setQueryInput] = useState('');
  const debouncedQuery = useDebouncedValue(queryInput.trim(), 300);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const pageSize = 20;

  // 弹窗状态
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [roleDetailOpen, setRoleDetailOpen] = useState(false);
  const [roleEditOpen, setRoleEditOpen] = useState(false);
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);
  const [auditDetailOpen, setAuditDetailOpen] = useState(false);

  const [selectedAccount, setSelectedAccount] =
    useState<AdministratorAccount | null>(null);
  const [selectedRole, setSelectedRole] = useState<AdminRole | null>(null);
  const [selectedAudit, setSelectedAudit] =
    useState<AdministratorAuditRecord | null>(null);

  const [accountForm, setAccountForm] =
    useState<AccountFormState>(EMPTY_ACCOUNT_FORM);
  const [newPassword, setNewPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmRequest, setConfirmRequest] = useState<ConfirmRequest | null>(
    null,
  );

  const [roleEditForm, setRoleEditForm] = useState<RoleEditFormState>({
    name: '',
    description: '',
    permissions: new Set(),
  });
  const [roleSaving, setRoleSaving] = useState(false);

  const permissionMap = useMemo(
    () =>
      new Map(
        permissions.map((permission) => [
          permission.permission_key,
          permission,
        ]),
      ),
    [permissions],
  );

  const permissionGroups = useMemo(() => {
    const groups = new Map<string, AdminPermission[]>();
    for (const permission of permissions) {
      const list = groups.get(permission.module) || [];
      list.push(permission);
      groups.set(permission.module, list);
    }
    return Array.from(groups.entries());
  }, [permissions]);

  const loadCatalog = useCallback(async () => {
    if (!canReadRoles) return;
    try {
      const [roleResponse, permissionResponse] = await Promise.all([
        adminApiService.getAdministratorRoles(),
        adminApiService.getAdministratorPermissions(),
      ]);
      if (roleResponse.code === 20000) setRoles(roleResponse.data || []);
      if (permissionResponse.code === 20000) {
        setPermissions(permissionResponse.data || []);
      }
    } catch (error) {
      adminToast.error(errorMessage(error, '获取固定角色失败'));
    }
  }, [canReadRoles]);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      if (tab === 'accounts') {
        const response = await adminApiService.getAdministratorAccounts({
          current_page: page,
          page_size: pageSize,
          querystring: debouncedQuery || undefined,
        });
        if (response.code !== 20000) {
          throw new Error(response.msg || '获取管理员失败');
        }
        setAccounts(response.data || []);
        setTotal(Number(response.total) || 0);
      } else if (tab === 'roles') {
        const response = await adminApiService.getAdministratorRoles();
        if (response.code !== 20000) {
          throw new Error(response.msg || '获取固定角色失败');
        }
        const list = response.data || [];
        setRoles(list);
        setTotal(list.length);
      } else if (tab === 'sessions') {
        const response = await adminApiService.getAdministratorSessions({
          active: true,
        });
        if (response.code !== 20000) {
          throw new Error(response.msg || '获取会话失败');
        }
        const list = response.data || [];
        setSessions(list);
        setTotal(list.length);
      } else if (tab === 'audit') {
        const response = await adminApiService.getAdministratorAuditLogs({
          current_page: page,
          page_size: pageSize,
          querystring: debouncedQuery || undefined,
        });
        if (response.code !== 20000) {
          throw new Error(response.msg || '获取管理员审计失败');
        }
        setAudits(response.data || []);
        setTotal(Number(response.total) || 0);
      }
    } catch (error) {
      const msg = errorMessage(error, '加载失败');
      setLoadError(msg);
      adminToast.error(msg);
    } finally {
      setLoading(false);
    }
  }, [page, debouncedQuery, tab]);

  useEffect(() => {
    void loadCatalog();
  }, [loadCatalog]);

  useEffect(() => {
    void load();
  }, [load]);

  // 账号新建与编辑
  const openCreateAccount = () => {
    setSelectedAccount(null);
    setAccountForm(EMPTY_ACCOUNT_FORM);
    setAccountModalOpen(true);
  };

  const openEditAccount = useCallback((account: AdministratorAccount) => {
    setSelectedAccount(account);
    setAccountForm({
      username: account.username,
      display_name: account.display_name,
      email: account.email || '',
      password: '',
      status: account.status,
      role_codes: account.role_codes,
      remarks: account.remarks || '',
    });
    setAccountModalOpen(true);
  }, []);

  const saveAccount = async () => {
    setSaving(true);
    try {
      const response = selectedAccount
        ? await adminApiService.updateAdministratorAccount({
            id: selectedAccount.id,
            display_name: accountForm.display_name,
            email: accountForm.email || null,
            status: accountForm.status,
            ...(selectedAccount.is_superadmin
              ? {}
              : { role_codes: accountForm.role_codes }),
            remarks: accountForm.remarks,
          })
        : await adminApiService.createAdministratorAccount({
            username: accountForm.username,
            display_name: accountForm.display_name,
            email: accountForm.email || undefined,
            password: accountForm.password,
            role_codes: accountForm.role_codes,
            remarks: accountForm.remarks,
          });
      if (response.code !== 20000) {
        throw new Error(response.msg || '保存管理员失败');
      }
      setAccountModalOpen(false);
      await load();
      adminToast.success(response.msg || '管理员已保存');
    } catch (error) {
      adminToast.error(errorMessage(error, '保存管理员失败'));
    } finally {
      setSaving(false);
    }
  };

  // 角色权限编辑与重置
  const openRoleEdit = useCallback((role: AdminRole) => {
    setSelectedRole(role);
    setRoleEditForm({
      name: role.name,
      description: role.description || '',
      permissions: new Set(role.permissions),
    });
    setRoleEditOpen(true);
  }, []);

  const saveRole = async () => {
    if (!selectedRole) return;
    setRoleSaving(true);
    try {
      const response = await adminApiService.updateAdministratorRole({
        code: selectedRole.code,
        name: roleEditForm.name.trim(),
        description: roleEditForm.description.trim(),
        permissions: Array.from(roleEditForm.permissions),
        revision: selectedRole.revision,
      });
      if (response.code !== 20000) {
        throw new Error(response.msg || '保存角色失败');
      }
      adminToast.success(
        `角色权限已更新${
          response.data?.affected_accounts
            ? `，${response.data.affected_accounts} 个账号会话已吊销需重新登录`
            : ''
        }`,
      );
      setRoleEditOpen(false);
      await load();
    } catch (error) {
      const msg = errorMessage(error, '保存角色失败');
      adminToast.error(msg);
      if (msg.includes('已被其他人修改')) await load();
    } finally {
      setRoleSaving(false);
    }
  };

  const confirmResetRole = useCallback(
    (role: AdminRole) => {
      setRoleEditOpen(false);
      setConfirmRequest({
        title: `恢复「${role.name}」为默认权限`,
        description: `将删除「${role.name}」的自定义覆盖并恢复为代码内置权限；该角色下 ${role.assigned_accounts} 个账号的会话会被吊销，需要重新登录。`,
        confirmLabel: '确认恢复',
        danger: true,
        onConfirm: async () => {
          try {
            const response = await adminApiService.resetAdministratorRole({
              code: role.code,
              revision: role.revision,
            });
            if (response.code !== 20000) {
              throw new Error(response.msg || '恢复默认失败');
            }
            adminToast.success('已恢复默认权限');
            await load();
          } catch (error) {
            adminToast.error(errorMessage(error, '恢复默认失败'));
          }
        },
      });
    },
    [load],
  );

  // 高危二次确认封装
  const askConfirm = useCallback(
    (
      title: string,
      description: string,
      run: () => Promise<void>,
      danger = true,
    ) => {
      setConfirmRequest({
        title,
        description,
        confirmLabel: '确认执行',
        danger,
        onConfirm: async () => {
          try {
            await run();
            await load();
          } catch (error) {
            adminToast.error(errorMessage(error, '操作失败'));
          }
        },
      });
    },
    [load],
  );

  const deleteAccount = useCallback(
    (account: AdministratorAccount) =>
      askConfirm(
        '删除管理员账号',
        `删除“${account.display_name}（${account.username}）”及其全部会话。该操作不可撤销。`,
        async () => {
          const response = await adminApiService.deleteAdministratorAccount(
            account.id,
          );
          if (response.code !== 20000) throw new Error(response.msg);
          adminToast.success('管理员已删除');
        },
        true,
      ),
    [askConfirm],
  );

  const resetMfa = useCallback(
    (account: AdministratorAccount) =>
      askConfirm(
        '重置管理员 MFA',
        `清除“${account.username}”的 MFA 并撤销其全部会话。`,
        async () => {
          const response = await adminApiService.resetAdministratorMfa(
            account.id,
          );
          if (response.code !== 20000) throw new Error(response.msg);
          adminToast.success('MFA 已重置');
        },
        true,
      ),
    [askConfirm],
  );

  const toggleStatus = useCallback(
    (account: AdministratorAccount) =>
      askConfirm(
        account.status === 'active' ? '禁用管理员' : '启用管理员',
        account.status === 'active'
          ? '禁用后该账号的全部会话立即失效。'
          : '启用后该账号可重新登录。',
        async () => {
          const response = await adminApiService.updateAdministratorAccount({
            id: account.id,
            status: account.status === 'active' ? 'disabled' : 'active',
          });
          if (response.code !== 20000) throw new Error(response.msg);
          adminToast.success(response.msg || '状态已更新');
        },
        account.status === 'active',
      ),
    [askConfirm],
  );

  const resetPassword = async () => {
    if (!selectedAccount || !newPassword) return;
    setSaving(true);
    try {
      const response = await adminApiService.resetAdministratorPassword(
        selectedAccount.id,
        newPassword,
      );
      if (response.code !== 20000) throw new Error(response.msg);
      setPasswordModalOpen(false);
      setNewPassword('');
      await load();
      adminToast.success('密码已重置；该账号下次登录必须修改密码');
    } catch (error) {
      adminToast.error(errorMessage(error, '重置密码失败'));
    } finally {
      setSaving(false);
    }
  };

  const revokeSession = useCallback(
    (session: AdministratorSession) =>
      askConfirm(
        '撤销管理员会话',
        `撤销 ${session.username || session.admin_id} 在 ${session.ip || '未知地址'} 的登录会话。`,
        async () => {
          const response = await adminApiService.revokeAdministratorSession(
            session.id,
          );
          if (response.code !== 20000) throw new Error(response.msg);
          adminToast.success('会话已撤销');
        },
        true,
      ),
    [askConfirm],
  );

  // 1. 管理员账号列定义
  const accountColumns = useMemo<ColumnDef<AdministratorAccount, unknown>[]>(
    () => [
      {
        id: 'account',
        header: '账号',
        size: 240,
        meta: { label: '账号' } as AdminColumnMeta,
        cell: ({ row }) => {
          const account = row.original;
          return (
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5 text-[13.5px] font-medium text-[var(--a-fg)]">
                <span>{account.display_name}</span>
                {account.is_superadmin && (
                  <Badge tone="primary">超级管理员</Badge>
                )}
              </div>
              <p className="mt-0.5 truncate text-xs text-[var(--a-fg-muted)]">
                {account.username}
                {account.email ? ` · ${account.email}` : ''}
              </p>
            </div>
          );
        },
      },
      {
        id: 'roles',
        header: '固定角色',
        size: 220,
        meta: { label: '固定角色' } as AdminColumnMeta,
        cell: ({ row }) => {
          const account = row.original;
          return (
            <div className="flex flex-wrap gap-1">
              {account.roles.length ? (
                account.roles.map((role) => (
                  <Badge key={role.code} tone="neutral">
                    {role.name}
                  </Badge>
                ))
              ) : (
                <span className="text-xs text-[var(--a-fg-subtle)]">
                  超级管理员无需角色
                </span>
              )}
            </div>
          );
        },
      },
      {
        id: 'security',
        header: '安全状态',
        size: 170,
        meta: { label: '安全状态' } as AdminColumnMeta,
        cell: ({ row }) => {
          const account = row.original;
          return (
            <div className="flex flex-wrap items-center gap-1">
              <Badge tone={account.mfa_enabled ? 'success' : 'neutral'}>
                MFA {account.mfa_enabled ? '已启用' : '未启用'}
              </Badge>
              {account.must_change_password && (
                <Badge tone="warning">待改密</Badge>
              )}
            </div>
          );
        },
      },
      {
        id: 'last_login',
        header: '最近登录',
        size: 175,
        meta: { label: '最近登录' } as AdminColumnMeta,
        cell: ({ row }) => {
          const account = row.original;
          return (
            <div className="tabular-nums">
              <p className="text-[13px] text-[var(--a-fg)]">
                {formatTime(account.last_login_at)}
              </p>
              <p className="font-mono text-xs text-[var(--a-fg-subtle)]">
                {account.last_login_ip || '—'}
              </p>
            </div>
          );
        },
      },
      {
        id: 'status',
        header: '状态',
        size: 95,
        meta: { label: '状态' } as AdminColumnMeta,
        cell: ({ row }) => (
          <StatusDot
            tone={row.original.status === 'active' ? 'success' : 'danger'}
          >
            {row.original.status === 'active' ? '启用' : '禁用'}
          </StatusDot>
        ),
      },
      {
        id: 'actions',
        header: '操作',
        size: 88,
        enableSorting: false,
        enableHiding: false,
        meta: {
          align: 'right',
          stickyRight: true,
          label: '操作',
        } as AdminColumnMeta,
        cell: ({ row }) => {
          const account = row.original;
          if (!canUpdateAccounts && !canDeleteAccounts) {
            return <span className="text-[var(--a-fg-subtle)]">—</span>;
          }
          return (
            <div
              className="inline-flex items-center justify-end"
              onClick={(event) => event.stopPropagation()}
            >
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    aria-label={`管理 ${account.username}`}
                    className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[var(--a-fg-muted)] transition-colors hover:bg-[var(--a-surface-hover)] hover:text-[var(--a-fg)]"
                  >
                    <MoreHorizontal className="h-4 w-4" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem
                    disabled={!canUpdateAccounts}
                    onSelect={() => openEditAccount(account)}
                  >
                    <Edit className="h-3.5 w-3.5 text-[var(--a-fg-muted)]" />
                    编辑账号与角色
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    disabled={!canUpdateAccounts}
                    onSelect={() => {
                      setSelectedAccount(account);
                      setNewPassword('');
                      setPasswordModalOpen(true);
                    }}
                  >
                    <KeyRound className="h-3.5 w-3.5 text-[var(--a-fg-muted)]" />
                    重置密码
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    disabled={account.is_superadmin || !canUpdateAccounts}
                    onSelect={() => resetMfa(account)}
                  >
                    <ShieldCheck className="h-3.5 w-3.5 text-[var(--a-fg-muted)]" />
                    重置 MFA
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    disabled={account.is_superadmin || !canUpdateAccounts}
                    onSelect={() => toggleStatus(account)}
                  >
                    <span
                      className={
                        account.status === 'active'
                          ? 'text-[var(--a-warning)]'
                          : 'text-[var(--a-success)]'
                      }
                    >
                      {account.status === 'active' ? '禁用账号' : '启用账号'}
                    </span>
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    danger
                    disabled={account.is_superadmin || !canDeleteAccounts}
                    onSelect={() => deleteAccount(account)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    删除账号
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          );
        },
      },
    ],
    [
      canUpdateAccounts,
      canDeleteAccounts,
      openEditAccount,
      resetMfa,
      toggleStatus,
      deleteAccount,
    ],
  );

  // 2. 固定角色列定义
  const roleColumns = useMemo<ColumnDef<AdminRole, unknown>[]>(
    () => [
      {
        id: 'role',
        header: '角色',
        meta: { label: '角色' } as AdminColumnMeta,
        cell: ({ row }) => {
          const role = row.original;
          return (
            <div>
              <div className="flex flex-wrap items-center gap-2 text-[13.5px] font-medium text-[var(--a-fg)]">
                <span>{role.name}</span>
                {role.customized && (
                  <Badge tone="warning">
                    已自定义{role.updated_by ? ` · ${role.updated_by}` : ''}
                  </Badge>
                )}
              </div>
              <p className="mt-0.5 text-xs text-[var(--a-fg-muted)]">
                <span className="font-mono">{role.code}</span> ·{' '}
                {role.description || '—'}
              </p>
            </div>
          );
        },
      },
      {
        id: 'permissions_count',
        header: '权限数',
        size: 100,
        meta: { align: 'right', label: '权限数' } as AdminColumnMeta,
        cell: ({ row }) => (
          <span className="tabular-nums text-[var(--a-fg)]">
            {row.original.permissions.length}
          </span>
        ),
      },
      {
        id: 'assigned_accounts',
        header: '已分配账号',
        size: 120,
        meta: { align: 'right', label: '已分配账号' } as AdminColumnMeta,
        cell: ({ row }) => (
          <span className="tabular-nums text-[var(--a-fg)]">
            {row.original.assigned_accounts}
          </span>
        ),
      },
      {
        id: 'actions',
        header: '权限详情',
        size: 150,
        enableSorting: false,
        enableHiding: false,
        meta: {
          align: 'right',
          stickyRight: true,
          label: '权限详情',
        } as AdminColumnMeta,
        cell: ({ row }) => {
          const role = row.original;
          return (
            <div className="inline-flex items-center justify-end gap-1.5">
              <SimpleTooltip content="查看权限" side="top">
                <Button
                  size="iconSm"
                  variant="ghost"
                  aria-label={`查看${role.name}权限`}
                  onClick={() => {
                    setSelectedRole(role);
                    setRoleDetailOpen(true);
                  }}
                >
                  <Eye className="h-3.5 w-3.5" />
                </Button>
              </SimpleTooltip>
              {principal?.is_superadmin && (
                <Button
                  size="xs"
                  variant="outline"
                  onClick={() => openRoleEdit(role)}
                >
                  编辑权限
                </Button>
              )}
            </div>
          );
        },
      },
    ],
    [principal?.is_superadmin, openRoleEdit],
  );

  // 3. 活跃会话列定义
  const sessionColumns = useMemo<ColumnDef<AdministratorSession, unknown>[]>(
    () => [
      {
        id: 'admin',
        header: '管理员',
        size: 180,
        meta: { label: '管理员' } as AdminColumnMeta,
        cell: ({ row }) => {
          const session = row.original;
          return (
            <div className="text-[13.5px] font-medium text-[var(--a-fg)]">
              {session.display_name || session.username || '—'}
              {session.admin_id != null && (
                <span className="ml-1.5 font-mono text-xs font-normal text-[var(--a-fg-subtle)]">
                  #{session.admin_id}
                </span>
              )}
            </div>
          );
        },
      },
      {
        id: 'device',
        header: '设备与地址',
        size: 320,
        meta: { label: '设备与地址' } as AdminColumnMeta,
        cell: ({ row }) => {
          const session = row.original;
          return (
            <div className="max-w-[300px]">
              <p
                className="truncate text-[13px] text-[var(--a-fg)]"
                title={session.user_agent || ''}
              >
                {session.user_agent || '—'}
              </p>
              <p className="mt-0.5 font-mono text-xs text-[var(--a-fg-subtle)]">
                {session.ip || '—'}
              </p>
            </div>
          );
        },
      },
      {
        id: 'last_seen_at',
        header: '最近活动',
        size: 170,
        meta: { label: '最近活动' } as AdminColumnMeta,
        cell: ({ row }) => (
          <span className="whitespace-nowrap text-[13px] tabular-nums text-[var(--a-fg-muted)]">
            {formatTime(row.original.last_seen_at)}
          </span>
        ),
      },
      {
        id: 'mfa',
        header: 'MFA',
        size: 100,
        meta: { label: 'MFA' } as AdminColumnMeta,
        cell: ({ row }) => (
          <Badge tone={row.original.mfa_verified ? 'success' : 'neutral'}>
            {row.original.mfa_verified ? '已验证' : '未启用'}
          </Badge>
        ),
      },
      {
        id: 'actions',
        header: '操作',
        size: 80,
        enableSorting: false,
        enableHiding: false,
        meta: {
          align: 'right',
          stickyRight: true,
          label: '操作',
        } as AdminColumnMeta,
        cell: ({ row }) =>
          canRevokeSessions ? (
            <SimpleTooltip content="撤销会话" side="top">
              <Button
                size="iconSm"
                variant="dangerSoft"
                aria-label="撤销会话"
                onClick={() => revokeSession(row.original)}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </SimpleTooltip>
          ) : (
            <span className="text-[var(--a-fg-subtle)]">—</span>
          ),
      },
    ],
    [canRevokeSessions, revokeSession],
  );

  // 4. 安全审计列定义
  const auditColumns = useMemo<ColumnDef<AdministratorAuditRecord, unknown>[]>(
    () => [
      {
        id: 'created_at',
        header: '时间',
        size: 170,
        meta: { label: '时间' } as AdminColumnMeta,
        cell: ({ row }) => (
          <span className="whitespace-nowrap text-[13px] tabular-nums text-[var(--a-fg-muted)]">
            {formatTime(row.original.created_at)}
          </span>
        ),
      },
      {
        id: 'admin',
        header: '管理员',
        size: 160,
        meta: { label: '管理员' } as AdminColumnMeta,
        cell: ({ row }) => {
          const record = row.original;
          return (
            <span className="text-[13px] text-[var(--a-fg)]">
              {record.admin_username || '匿名'}
              {record.admin_id != null && (
                <span className="ml-1 font-mono text-xs text-[var(--a-fg-subtle)]">
                  #{record.admin_id}
                </span>
              )}
            </span>
          );
        },
      },
      {
        id: 'action',
        header: '动作',
        size: 220,
        meta: { label: '动作' } as AdminColumnMeta,
        cell: ({ row }) => {
          const record = row.original;
          return (
            <div>
              <div className="text-[13.5px] font-medium text-[var(--a-fg)]">
                {record.action}
              </div>
              <p className="font-mono text-xs text-[var(--a-fg-subtle)]">
                {record.permission_key || '—'}
              </p>
            </div>
          );
        },
      },
      {
        id: 'result',
        header: '结果',
        size: 100,
        meta: { label: '结果' } as AdminColumnMeta,
        cell: ({ row }) => {
          const result = row.original.result;
          const tone =
            result === 'success'
              ? 'success'
              : result === 'denied'
                ? 'warning'
                : 'danger';
          return <Badge tone={tone}>{result}</Badge>;
        },
      },
      {
        id: 'source',
        header: '来源',
        size: 200,
        meta: { label: '来源' } as AdminColumnMeta,
        cell: ({ row }) => {
          const record = row.original;
          return (
            <div>
              <p className="font-mono text-[13px] text-[var(--a-fg)]">
                {record.ip || '—'}
              </p>
              <p
                className="max-w-[180px] truncate font-mono text-xs text-[var(--a-fg-subtle)]"
                title={record.request_id || ''}
              >
                {record.request_id || '—'}
              </p>
            </div>
          );
        },
      },
      {
        id: 'detail',
        header: '详情',
        size: 80,
        enableSorting: false,
        enableHiding: false,
        meta: {
          align: 'right',
          stickyRight: true,
          label: '详情',
        } as AdminColumnMeta,
        cell: ({ row }) => (
          <SimpleTooltip content="查看审计详情" side="top">
            <Button
              size="iconSm"
              variant="outline"
              aria-label="查看审计详情"
              onClick={() => {
                setSelectedAudit(row.original);
                setAuditDetailOpen(true);
              }}
            >
              <Eye className="h-3.5 w-3.5" />
            </Button>
          </SimpleTooltip>
        ),
      },
    ],
    [],
  );

  const handleTabChange = (nextTab: string) => {
    setTab(nextTab);
    setPage(1);
    setQueryInput('');
    setLoadError('');
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        title="管理员与角色"
        count={total}
        description="六个固定角色、独立会话与安全审计"
        actions={
          <>
            {tab === 'accounts' && canCreateAccounts && (
              <Button variant="primary" size="sm" onClick={openCreateAccount}>
                <Plus className="h-3.5 w-3.5" />
                创建管理员
              </Button>
            )}
            <Button
              variant="outline"
              size="icon"
              aria-label="刷新"
              title="刷新"
              disabled={loading}
              onClick={() => void load()}
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`}
              />
            </Button>
          </>
        }
      />

      <div className="px-4 pb-6 md:px-6">
        <div className="overflow-hidden rounded-xl border border-[var(--a-border)] bg-[var(--a-surface)]">
          <Tabs value={tab} onValueChange={handleTabChange}>
            <div className="px-4 pt-3 md:px-6">
              <TabsList>
                {availableTabs.map((item) => (
                  <TabsTrigger key={item.key} value={item.key}>
                    {item.title}
                  </TabsTrigger>
                ))}
              </TabsList>
            </div>

            {(tab === 'accounts' || tab === 'audit') && (
              <FilterBar className="pt-4 pb-3">
                <div className="w-full sm:w-80">
                  <Input
                    aria-label={
                      tab === 'accounts'
                        ? '搜索账号、姓名或邮箱'
                        : '搜索账号、动作、资源或请求编号'
                    }
                    placeholder={
                      tab === 'accounts'
                        ? '搜索账号、姓名或邮箱…'
                        : '搜索账号、动作、资源或请求编号…'
                    }
                    value={queryInput}
                    onChange={(e) => {
                      setQueryInput(e.target.value);
                      setPage(1);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') setPage(1);
                    }}
                    startIcon={<Search className="h-3.5 w-3.5" />}
                    endIcon={
                      queryInput ? (
                        <button
                          type="button"
                          aria-label="清空搜索"
                          onClick={() => {
                            setQueryInput('');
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
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => {
                    if (page === 1) {
                      void load();
                    } else {
                      setPage(1);
                    }
                  }}
                >
                  查询
                </Button>
                {queryInput && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setQueryInput('');
                      setPage(1);
                    }}
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    重置
                  </Button>
                )}
              </FilterBar>
            )}

            <TabsContent value="accounts" className="pt-0">
              <DataTable
                columns={accountColumns}
                data={accounts}
                highlightQuery={debouncedQuery}
                loading={loading}
                error={tab === 'accounts' ? loadError : ''}
                onRetry={() => void load()}
                emptyTitle="暂无管理员"
                heightMode="auto"
                maxHeight="360px"
                enableColumnVisibility
                columnVisibilityStorageKey="star_admin_administrators_accounts_columns_v1"
                getRowId={(row) => String(row.id)}
                page={page}
                pageSize={pageSize}
                total={total}
                onPageChange={setPage}
                toolbarStart={
                  <span className="text-xs tabular-nums text-[var(--a-fg-muted)]">
                    共 {formatNumber(total)} 个管理员
                  </span>
                }
              />
            </TabsContent>

            <TabsContent value="roles" className="pt-4">
              <div className="px-4 pb-3.5 md:px-6">
                <Alert tone="info" title="角色与权限">
                  固定六种角色。超级管理员可编辑每个角色的权限，改动立即生效并吊销该角色全部账号会话；任何修改都可一键恢复为代码默认。
                </Alert>
              </div>
              <DataTable
                columns={roleColumns}
                data={roles}
                loading={loading}
                error={tab === 'roles' ? loadError : ''}
                onRetry={() => void load()}
                emptyTitle="暂无角色"
                heightMode="auto"
                maxHeight="360px"
                getRowId={(row) => row.code}
              />
            </TabsContent>

            <TabsContent value="sessions" className="pt-0">
              <DataTable
                columns={sessionColumns}
                data={sessions}
                loading={loading}
                error={tab === 'sessions' ? loadError : ''}
                onRetry={() => void load()}
                emptyTitle="暂无活跃会话"
                heightMode="auto"
                maxHeight="360px"
                getRowId={(row) => row.id}
              />
            </TabsContent>

            <TabsContent value="audit" className="pt-0">
              <DataTable
                columns={auditColumns}
                data={audits}
                highlightQuery={debouncedQuery}
                loading={loading}
                error={tab === 'audit' ? loadError : ''}
                onRetry={() => void load()}
                emptyTitle="暂无安全审计"
                heightMode="auto"
                maxHeight="360px"
                enableColumnVisibility
                columnVisibilityStorageKey="star_admin_administrators_audit_columns_v1"
                getRowId={(row) => String(row.id)}
                page={page}
                pageSize={pageSize}
                total={total}
                onPageChange={setPage}
              />
            </TabsContent>
          </Tabs>
        </div>
      </div>

      {/* 弹窗 */}
      <AccountFormDialog
        open={accountModalOpen}
        onOpenChange={(open) => {
          if (!open && saving) return;
          setAccountModalOpen(open);
        }}
        selectedAccount={selectedAccount}
        form={accountForm}
        setForm={setAccountForm}
        roles={roles}
        saving={saving}
        onSave={() => void saveAccount()}
      />

      <RoleDetailDialog
        open={roleDetailOpen}
        onOpenChange={setRoleDetailOpen}
        role={selectedRole}
        permissionMap={permissionMap}
      />

      <RoleEditDialog
        open={roleEditOpen}
        onOpenChange={setRoleEditOpen}
        role={selectedRole}
        form={roleEditForm}
        setForm={setRoleEditForm}
        permissionGroups={permissionGroups}
        saving={roleSaving}
        onSave={() => void saveRole()}
        onRequestReset={confirmResetRole}
      />

      <ResetPasswordDialog
        open={passwordModalOpen}
        onOpenChange={setPasswordModalOpen}
        account={selectedAccount}
        password={newPassword}
        setPassword={setNewPassword}
        saving={saving}
        onConfirm={() => void resetPassword()}
      />

      <AuditDetailDialog
        open={auditDetailOpen}
        onOpenChange={setAuditDetailOpen}
        audit={selectedAudit}
      />

      <ConfirmDialog
        request={confirmRequest}
        onClose={() => setConfirmRequest(null)}
      />
    </div>
  );
};

export default AdministratorManagePage;
