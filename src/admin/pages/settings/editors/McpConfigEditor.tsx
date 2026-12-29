import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { FormField } from '../../../components';
import {
  Button,
  CodeBlock,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
} from '../../../ui';
import adminApiService from '../../../../services/adminApi';
import type { AdminPermission, AdministratorAccount } from '../../../../types/admin';

type Agent = {
  id: string;
  name: string;
  enabled: boolean;
  owner_admin_id: number;
  permissions: string[];
  token?: string;
  token_configured?: boolean;
};

type Config = { enabled: boolean; agents: Agent[] };

const parse = (value: string): Config => {
  try {
    const data = JSON.parse(value || '{}');
    return { enabled: data.enabled === true, agents: Array.isArray(data.agents) ? data.agents : [] };
  } catch {
    return { enabled: false, agents: [] };
  }
};

export const McpConfigEditor: React.FC<{
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}> = ({ value, onChange, disabled }) => {
  const config = useMemo(() => parse(value), [value]);
  const [accounts, setAccounts] = useState<AdministratorAccount[]>([]);
  const [permissions, setPermissions] = useState<AdminPermission[]>([]);

  useEffect(() => {
    if (disabled) return;
    void Promise.all([
      adminApiService.getAdministratorAccounts({ page_size: 100 }),
      adminApiService.getAdministratorPermissions(),
    ])
      .then(([accountResult, permissionResult]) => {
        if (accountResult.code === 20000) setAccounts(accountResult.data || []);
        if (permissionResult.code === 20000) setPermissions(permissionResult.data || []);
      })
      .catch(() => {
        setAccounts([]);
        setPermissions([]);
      });
  }, [disabled]);

  const emit = (next: Config) => onChange(JSON.stringify(next, null, 2));

  const patchAgent = (index: number, patch: Partial<Agent>) =>
    emit({
      ...config,
      agents: config.agents.map((agent, position) =>
        position === index ? { ...agent, ...patch } : agent,
      ),
    });

  return (
    <div className="space-y-4">
      <label className="inline-flex items-center gap-2.5 text-[13.5px] font-medium text-[var(--a-fg)]">
        <Switch
          checked={config.enabled}
          onCheckedChange={(enabled) => emit({ ...config, enabled })}
          disabled={disabled}
        />
        <span>启用 MCP 网关</span>
      </label>

      <p className="text-xs leading-relaxed text-[var(--a-fg-muted)]">
        默认关闭。每个 Agent 使用独立令牌，实际工具权限为授权列表与绑定管理员当前角色权限的交集；禁用账号或移除角色后即时收窄。令牌保存后仅保留摘要，不会回显。
      </p>

      <div className="flex items-center justify-between">
        <h3 className="text-[13.5px] font-semibold text-[var(--a-fg)]">第三方 Agent</h3>
        <Button
          size="sm"
          variant="secondary"
          disabled={disabled || config.agents.length >= 100}
          onClick={() =>
            emit({
              ...config,
              agents: [
                ...config.agents,
                { id: '', name: '', enabled: false, owner_admin_id: 0, permissions: [], token: '' },
              ],
            })
          }
        >
          <Plus className="h-3.5 w-3.5" />
          新增 Agent
        </Button>
      </div>

      {config.agents.map((agent, index) => (
        <div
          key={`${agent.id}-${index}`}
          className="space-y-3 rounded-xl border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-3.5"
        >
          <div className="grid gap-3 md:grid-cols-3">
            <FormField label="Agent ID（字母开头，3–64 位）">
              <Input
                value={agent.id}
                onChange={(e) => patchAgent(index, { id: e.target.value })}
                disabled={disabled}
              />
            </FormField>
            <FormField label="名称">
              <Input
                value={agent.name}
                onChange={(e) => patchAgent(index, { name: e.target.value })}
                disabled={disabled}
              />
            </FormField>
            <FormField label="绑定管理员">
              <Select
                value={agent.owner_admin_id ? String(agent.owner_admin_id) : ''}
                onValueChange={(val) => patchAgent(index, { owner_admin_id: Number(val) || 0 })}
                disabled={disabled}
              >
                <SelectTrigger aria-label="绑定管理员">
                  <SelectValue placeholder="选择管理员" />
                </SelectTrigger>
                <SelectContent>
                  {accounts.map((account) => (
                    <SelectItem key={String(account.id)} value={String(account.id)}>
                      {account.display_name || account.username}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>
            <FormField
              label={agent.token_configured ? '轮换令牌（留空保持原令牌）' : '令牌（32–512 位）'}
              className="md:col-span-2"
            >
              <Input
                masked
                value={agent.token || ''}
                onChange={(e) => patchAgent(index, { token: e.target.value })}
                disabled={disabled}
              />
            </FormField>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="inline-flex items-center gap-2 text-[13px] text-[var(--a-fg)]">
              <Switch
                checked={agent.enabled}
                onCheckedChange={(enabled) => patchAgent(index, { enabled })}
                disabled={disabled}
              />
              <span>启用此 Agent</span>
            </label>
            <Button
              size="xs"
              variant="dangerSoft"
              disabled={disabled}
              onClick={() =>
                emit({
                  ...config,
                  agents: config.agents.filter((_, position) => position !== index),
                })
              }
            >
              <Trash2 className="h-3.5 w-3.5" />
              移除 Agent
            </Button>
          </div>

          <div className="max-h-48 overflow-y-auto rounded-lg border border-[var(--a-border)] bg-[var(--a-surface)] p-3">
            <p className="mb-2 text-xs font-medium text-[var(--a-fg-muted)]">
              允许权限（还需绑定账号当前拥有该权限）
            </p>
            <div className="grid gap-2 md:grid-cols-2">
              {permissions
                .filter((permission) => {
                  const owner = accounts.find((account) => account.id === agent.owner_admin_id);
                  const key = permission.permission_key;
                  const restricted =
                    key.startsWith('administrator.') ||
                    key.startsWith('mcp.') ||
                    [
                      'config.read',
                      'config.update',
                      'config.secret.write',
                      'config.runtime.reload',
                      'runtime_log.read',
                      'audit.read',
                      'audit.retention.update',
                    ].includes(key);
                  return !restricted && (owner?.is_superadmin || owner?.permissions.includes(key));
                })
                .map((permission) => (
                  <label
                    key={permission.permission_key}
                    className="inline-flex items-center gap-2 text-xs text-[var(--a-fg)]"
                  >
                    <Switch
                      checked={agent.permissions?.includes(permission.permission_key) || false}
                      onCheckedChange={(checked) =>
                        patchAgent(index, {
                          permissions: checked
                            ? [...(agent.permissions || []), permission.permission_key]
                            : (agent.permissions || []).filter(
                                (key) => key !== permission.permission_key,
                              ),
                        })
                      }
                      disabled={disabled}
                    />
                    <span className="truncate">
                      {permission.label} · {permission.permission_key}
                    </span>
                  </label>
                ))}
            </div>
          </div>
        </div>
      ))}

      <div className="space-y-2 rounded-xl border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-3.5 text-xs leading-relaxed text-[var(--a-fg-muted)]">
        <p className="text-[13px] font-semibold text-[var(--a-fg)]">MCP 调用格式</p>
        <p>
          地址：<code className="font-mono text-[var(--a-fg)]">POST /star/mcp</code>；请求头：
          <code className="font-mono text-[var(--a-fg)]">
            Authorization: Bearer &lt;Agent 令牌&gt;
          </code>
          、<code className="font-mono text-[var(--a-fg)]">Content-Type: application/json</code>、
          <code className="font-mono text-[var(--a-fg)]">
            Accept: application/json, text/event-stream
          </code>
          。GET/DELETE 返回 405（无 SSE、无服务端会话）。
        </p>
        <p>
          先发送 <code className="font-mono text-[var(--a-fg)]">initialize</code>
          （protocolVersion:{' '}
          <code className="font-mono text-[var(--a-fg)]">2025-06-18</code>），再发送{' '}
          <code className="font-mono text-[var(--a-fg)]">notifications/initialized</code> 和{' '}
          <code className="font-mono text-[var(--a-fg)]">tools/list</code> 获取当前 Agent
          可见工具；调用 <code className="font-mono text-[var(--a-fg)]">tools/call</code>，name
          为工具名，arguments 与对应后台接口参数一致。每次请求都必须携带 Bearer 令牌；服务端不保留
          MCP 会话。
        </p>
        <CodeBlock
          language="json"
          title="MCP tools/call 示例"
          code={JSON.stringify(
            {
              jsonrpc: '2.0',
              id: 1,
              method: 'tools/call',
              params: {
                name: 'admin_get_star_cs_conversations',
                arguments: { current_page: 1, page_size: 20 },
              },
            },
            null,
            2,
          )}
        />
      </div>
    </div>
  );
};
