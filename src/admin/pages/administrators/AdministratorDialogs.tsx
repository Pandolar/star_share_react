import React, { useMemo } from 'react';
import { KeyRound, ShieldCheck, UserCog } from 'lucide-react';
import type {
  AdminPermission,
  AdminRole,
  AdministratorAccount,
  AdministratorAuditRecord,
} from '../../../types/admin';
import { FormField, InfoGrid, type InfoItem } from '../../components';
import {
  Alert,
  Badge,
  Button,
  Checkbox,
  CodeBlock,
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Separator,
  Textarea,
} from '../../ui';

export interface AccountFormState {
  username: string;
  display_name: string;
  email: string;
  password: string;
  status: 'active' | 'disabled';
  role_codes: string[];
  remarks: string;
}

export interface RoleEditFormState {
  name: string;
  description: string;
  permissions: Set<string>;
}

export interface AccountFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  selectedAccount: AdministratorAccount | null;
  form: AccountFormState;
  setForm: React.Dispatch<React.SetStateAction<AccountFormState>>;
  roles: AdminRole[];
  saving: boolean;
  onSave: () => void;
}

export const AccountFormDialog: React.FC<AccountFormDialogProps> = ({
  open,
  onOpenChange,
  selectedAccount,
  form,
  setForm,
  roles,
  saving,
  onSave,
}) => {
  const toggleRoleCode = (code: string, checked: boolean) => {
    setForm((current) => {
      const next = new Set(current.role_codes);
      if (checked) next.add(code);
      else next.delete(code);
      return { ...current, role_codes: Array.from(next) };
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <UserCog className="h-4 w-4 text-[var(--a-primary-text)]" />
            {selectedAccount
              ? `编辑管理员：${selectedAccount.username}`
              : '创建管理员'}
          </DialogTitle>
          <DialogDescription>
            {selectedAccount
              ? '修改管理员展示信息、备注及固定角色分配。'
              : '创建新的后台管理员账号并分配固定角色。'}
          </DialogDescription>
        </DialogHeader>

        <DialogBody className="space-y-4">
          {selectedAccount?.is_superadmin && (
            <Alert tone="warning" title="受保护的超级管理员">
              超级管理员无需分配普通角色，且不能被禁用或删除。
            </Alert>
          )}

          <div className="grid gap-4 md:grid-cols-2">
            <FormField label="登录账号" required htmlFor="admin-acc-username">
              <Input
                id="admin-acc-username"
                value={form.username}
                readOnly={Boolean(selectedAccount)}
                disabled={Boolean(selectedAccount)}
                placeholder="请输入登录账号"
                onChange={(e) =>
                  setForm((current) => ({
                    ...current,
                    username: e.target.value,
                  }))
                }
              />
            </FormField>

            <FormField label="展示名称" required htmlFor="admin-acc-display">
              <Input
                id="admin-acc-display"
                value={form.display_name}
                placeholder="请输入展示名称"
                onChange={(e) =>
                  setForm((current) => ({
                    ...current,
                    display_name: e.target.value,
                  }))
                }
              />
            </FormField>

            <FormField label="邮箱" htmlFor="admin-acc-email">
              <Input
                id="admin-acc-email"
                type="email"
                value={form.email}
                placeholder="可选，用于接收安全通知"
                onChange={(e) =>
                  setForm((current) => ({ ...current, email: e.target.value }))
                }
              />
            </FormField>

            {!selectedAccount && (
              <FormField
                label="初始密码"
                required
                hint="至少 12 位且包含至少三类字符；首次登录强制修改"
                htmlFor="admin-acc-password"
              >
                <Input
                  id="admin-acc-password"
                  masked
                  value={form.password}
                  placeholder="请输入初始密码"
                  onChange={(e) =>
                    setForm((current) => ({
                      ...current,
                      password: e.target.value,
                    }))
                  }
                />
              </FormField>
            )}
          </div>

          {!selectedAccount?.is_superadmin && (
            <FormField
              label="固定角色"
              required
              hint="至少选择一个角色；多个角色的权限取并集。"
            >
              <div className="grid gap-2 rounded-xl border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-3 sm:grid-cols-2">
                {roles.length === 0 ? (
                  <span className="text-xs text-[var(--a-fg-subtle)]">
                    暂无可选角色
                  </span>
                ) : (
                  roles.map((role) => {
                    const checked = form.role_codes.includes(role.code);
                    return (
                      <label
                        key={role.code}
                        className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-[var(--a-border)] bg-[var(--a-surface)] px-3 py-2 text-xs transition-colors hover:border-[var(--a-border-strong)]"
                      >
                        <Checkbox
                          className="mt-0.5"
                          checked={checked}
                          onCheckedChange={(val) =>
                            toggleRoleCode(role.code, val === true)
                          }
                        />
                        <div className="min-w-0 flex-1">
                          <div className="font-medium text-[var(--a-fg)]">
                            {role.name}
                          </div>
                          <div className="mt-0.5 truncate text-[11px] text-[var(--a-fg-muted)]">
                            {role.description || role.code}
                          </div>
                        </div>
                      </label>
                    );
                  })
                )}
              </div>
            </FormField>
          )}

          <FormField label="备注" htmlFor="admin-acc-remarks">
            <Textarea
              id="admin-acc-remarks"
              rows={2}
              value={form.remarks}
              placeholder="可选备注"
              onChange={(e) =>
                setForm((current) => ({ ...current, remarks: e.target.value }))
              }
            />
          </FormField>
        </DialogBody>

        <DialogFooter>
          <Button
            variant="ghost"
            disabled={saving}
            onClick={() => onOpenChange(false)}
          >
            取消
          </Button>
          <Button variant="primary" loading={saving} onClick={onSave}>
            保存
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export interface RoleDetailDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  role: AdminRole | null;
  permissionMap: Map<string, AdminPermission>;
}

export const RoleDetailDialog: React.FC<RoleDetailDialogProps> = ({
  open,
  onOpenChange,
  role,
  permissionMap,
}) => (
  <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent size="lg">
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-[var(--a-primary-text)]" />
          {role?.name}权限
        </DialogTitle>
      </DialogHeader>

      <DialogBody className="space-y-4">
        {role && (
          <>
            <Alert tone="info" title={role.code}>
              {role.description || '无角色描述'}
            </Alert>
            <div className="flex flex-wrap gap-2">
              {role.permissions.map((key) => {
                const perm = permissionMap.get(key);
                return (
                  <Badge
                    key={key}
                    tone={perm?.risk_level === 'critical' ? 'danger' : 'neutral'}
                    title={key}
                  >
                    {perm?.label || key}
                  </Badge>
                );
              })}
              {role.permissions.length === 0 && (
                <span className="text-xs text-[var(--a-fg-subtle)]">
                  该角色暂未分配权限
                </span>
              )}
            </div>
          </>
        )}
      </DialogBody>

      <DialogFooter>
        <Button variant="primary" onClick={() => onOpenChange(false)}>
          关闭
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
);

export interface RoleEditDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  role: AdminRole | null;
  form: RoleEditFormState;
  setForm: React.Dispatch<React.SetStateAction<RoleEditFormState>>;
  permissionGroups: Array<[string, AdminPermission[]]>;
  saving: boolean;
  onSave: () => void;
  onRequestReset: (role: AdminRole) => void;
}

export const RoleEditDialog: React.FC<RoleEditDialogProps> = ({
  open,
  onOpenChange,
  role,
  form,
  setForm,
  permissionGroups,
  saving,
  onSave,
  onRequestReset,
}) => (
  <Dialog
    open={open}
    onOpenChange={(nextOpen) => {
      if (!nextOpen && saving) return;
      onOpenChange(nextOpen);
    }}
  >
    <DialogContent size="xl">
      <DialogHeader>
        <DialogTitle>编辑「{role?.name}」权限</DialogTitle>
        <DialogDescription>
          权限仅允许从系统目录中选择，无法添加未声明权限键。
        </DialogDescription>
      </DialogHeader>

      <DialogBody className="space-y-4">
        <Alert tone="warning" title="改动立即生效">
          保存后「{role?.name}」下 {role?.assigned_accounts || 0} 个账号的会话会被吊销并需重新登录。权限只允许从目录中选择，无法任意添加。
        </Alert>

        <div className="grid gap-3 sm:grid-cols-2">
          <FormField label="角色名称" required htmlFor="role-edit-name">
            <Input
              id="role-edit-name"
              maxLength={64}
              value={form.name}
              onChange={(e) =>
                setForm((current) => ({ ...current, name: e.target.value }))
              }
            />
          </FormField>
          <FormField label="角色说明" htmlFor="role-edit-desc">
            <Input
              id="role-edit-desc"
              maxLength={255}
              value={form.description}
              onChange={(e) =>
                setForm((current) => ({
                  ...current,
                  description: e.target.value,
                }))
              }
            />
          </FormField>
        </div>

        <div className="space-y-3">
          {permissionGroups.map(([moduleName, group]) => {
            const selectedCount = group.filter((perm) =>
              form.permissions.has(perm.permission_key),
            ).length;
            return (
              <div
                key={moduleName}
                className="rounded-xl border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-3"
              >
                <div className="mb-2.5 flex items-center gap-2">
                  <span className="text-[13px] font-semibold text-[var(--a-fg)]">
                    {moduleName}
                  </span>
                  <span className="text-xs tabular-nums text-[var(--a-fg-muted)]">
                    {selectedCount}/{group.length}
                  </span>
                  <div className="ml-auto flex items-center gap-1">
                    <Button
                      size="xs"
                      variant="ghost"
                      onClick={() =>
                        setForm((current) => ({
                          ...current,
                          permissions: new Set([
                            ...Array.from(current.permissions),
                            ...group.map((p) => p.permission_key),
                          ]),
                        }))
                      }
                    >
                      全选
                    </Button>
                    <Button
                      size="xs"
                      variant="ghost"
                      onClick={() =>
                        setForm((current) => {
                          const next = new Set(current.permissions);
                          group.forEach((p) => next.delete(p.permission_key));
                          return { ...current, permissions: next };
                        })
                      }
                    >
                      清空
                    </Button>
                  </div>
                </div>

                <div className="grid gap-2 sm:grid-cols-2">
                  {group.map((permission) => {
                    const isChecked = form.permissions.has(
                      permission.permission_key,
                    );
                    return (
                      <label
                        key={permission.permission_key}
                        title={permission.permission_key}
                        className="flex cursor-pointer items-start gap-2 rounded-lg bg-[var(--a-surface)] px-2.5 py-1.5 text-[13px] transition-colors hover:bg-[var(--a-surface-hover)]"
                      >
                        <Checkbox
                          className="mt-0.5"
                          checked={isChecked}
                          onCheckedChange={(val) =>
                            setForm((current) => {
                              const next = new Set(current.permissions);
                              if (val === true) {
                                next.add(permission.permission_key);
                              } else {
                                next.delete(permission.permission_key);
                              }
                              return { ...current, permissions: next };
                            })
                          }
                        />
                        <span className="min-w-0 flex-1 leading-snug text-[var(--a-fg)]">
                          <span>{permission.label}</span>
                          {permission.risk_level === 'critical' && (
                            <Badge tone="danger" className="ml-1.5">
                              高危
                            </Badge>
                          )}
                          <span className="mt-0.5 block truncate text-[11px] text-[var(--a-fg-muted)]">
                            {permission.description ||
                              permission.permission_key}
                          </span>
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </DialogBody>

      <DialogFooter className="flex-wrap">
        <span className="mr-auto text-xs tabular-nums text-[var(--a-fg-muted)]">
          已选 {form.permissions.size} 项权限
        </span>
        {role?.customized && (
          <Button
            variant="warningSoft"
            disabled={saving}
            onClick={() => onRequestReset(role)}
          >
            恢复默认
          </Button>
        )}
        <Button
          variant="ghost"
          disabled={saving}
          onClick={() => onOpenChange(false)}
        >
          取消
        </Button>
        <Button
          variant="primary"
          loading={saving}
          disabled={!form.name.trim()}
          onClick={onSave}
        >
          保存权限
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
);

export interface ResetPasswordDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  account: AdministratorAccount | null;
  password: string;
  setPassword: (value: string) => void;
  saving: boolean;
  onConfirm: () => void;
}

export const ResetPasswordDialog: React.FC<ResetPasswordDialogProps> = ({
  open,
  onOpenChange,
  account,
  password,
  setPassword,
  saving,
  onConfirm,
}) => (
  <Dialog
    open={open}
    onOpenChange={(nextOpen) => {
      if (!nextOpen && saving) return;
      onOpenChange(nextOpen);
    }}
  >
    <DialogContent size="sm">
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <KeyRound className="h-4 w-4 text-[var(--a-warning)]" />
          重置 {account?.username} 的密码
        </DialogTitle>
      </DialogHeader>

      <DialogBody className="space-y-4">
        <Alert tone="warning" title="会话将全部撤销">
          账号下次登录必须修改此临时密码。
        </Alert>

        <FormField
          label="新临时密码"
          required
          hint="至少 12 位且包含至少三类字符"
          htmlFor="admin-reset-password"
        >
          <Input
            id="admin-reset-password"
            masked
            value={password}
            placeholder="请输入新临时密码"
            onChange={(e) => setPassword(e.target.value)}
          />
        </FormField>
      </DialogBody>

      <DialogFooter>
        <Button
          variant="ghost"
          disabled={saving}
          onClick={() => onOpenChange(false)}
        >
          取消
        </Button>
        <Button
          variant="danger"
          loading={saving}
          disabled={!password}
          onClick={onConfirm}
        >
          确认重置
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
);

export interface AuditDetailDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  audit: AdministratorAuditRecord | null;
}

export const AuditDetailDialog: React.FC<AuditDetailDialogProps> = ({
  open,
  onOpenChange,
  audit,
}) => {
  const infoItems = useMemo<InfoItem[]>(() => {
    if (!audit) return [];
    return [
      { label: '动作', value: audit.action, mono: true },
      { label: '结果', value: audit.result },
      {
        label: '路径',
        value: `${audit.method || ''} ${audit.path || ''}`.trim() || '—',
        mono: true,
      },
      { label: '请求编号', value: audit.request_id || '—', mono: true },
    ];
  }, [audit]);

  const beforeJson = useMemo(
    () => JSON.stringify(audit?.before_data || {}, null, 2),
    [audit],
  );
  const afterJson = useMemo(
    () => JSON.stringify(audit?.after_data || {}, null, 2),
    [audit],
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>安全审计 #{audit?.id}</DialogTitle>
          {audit?.permission_key && (
            <DialogDescription className="font-mono">
              {audit.permission_key}
            </DialogDescription>
          )}
        </DialogHeader>

        <DialogBody className="space-y-4">
          <InfoGrid items={infoItems} />

          <Separator />

          <FormField label="原因" htmlFor="audit-detail-reason">
            <Textarea
              id="audit-detail-reason"
              readOnly
              rows={2}
              value={audit?.reason || '-'}
            />
          </FormField>

          <div className="space-y-2">
            <CodeBlock
              title="变更前"
              language="json"
              code={beforeJson}
              maxHeight="220px"
            />
            <CodeBlock
              title="变更后"
              language="json"
              code={afterJson}
              maxHeight="220px"
            />
          </div>
        </DialogBody>

        <DialogFooter>
          <Button variant="primary" onClick={() => onOpenChange(false)}>
            关闭
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
