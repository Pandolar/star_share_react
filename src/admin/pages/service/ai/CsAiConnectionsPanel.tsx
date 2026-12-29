import React, { useEffect, useRef, useState } from 'react';
import { useAdminAuth } from '../../../../contexts/AdminAuthContext';
import csCommandApi from '../../../../services/csCommandApi';
import type { ConnectionProfile, ConnectionState } from '../../../../types/csCommand';
import { ErrorState, LoadingState } from '../../../components';
import {
  Alert,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  FieldLabel,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
} from '../../../ui';

const secretFields = [
  {
    flag: 'app_key_configured',
    field: 'app_key',
    label: '对客回复应用密钥',
    hint: 'Dify 客服对话应用的 Service API Key，用于回答普通咨询。',
  },
  {
    flag: 'command_app_key_configured',
    field: 'command_app_key',
    label: '指令理解工作流密钥',
    hint: '独立的指令工作流 Key，负责解析管理员安排、区分问题；不能直接执行操作。',
  },
  {
    flag: 'mine_app_key_configured',
    field: 'mine_app_key',
    label: '知识提炼工作流密钥',
    hint: '从已解决的人工会话提炼知识候选，仍需审核。',
  },
  {
    flag: 'dataset_key_configured',
    field: 'dataset_key',
    label: '共享知识库密钥',
    hint: '用于访问 Dify 知识库，需同时填写知识库 ID。',
  },
] as const;

export const CsAiConnectionsPanel: React.FC = () => {
  const { can } = useAdminAuth();
  const canWrite = can('config.update') && can('customer_service.ai.manage');
  const [state, setState] = useState<ConnectionState | null>(null);
  const [profile, setProfile] = useState<ConnectionProfile>({});
  const [secrets, setSecrets] = useState<Record<string, string>>({});
  const [clears, setClears] = useState<string[]>([]);
  const [tested, setTested] = useState('');
  const [historyRevision, setHistoryRevision] = useState('none');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const mounted = useRef(true);

  const accept = (next: ConnectionState) => {
    setState(next);
    setProfile(next.profile);
    setSecrets({});
    setClears([]);
    setTested('');
  };

  useEffect(() => {
    mounted.current = true;
    void csCommandApi
      .getConnections()
      .then((next) => {
        if (mounted.current) accept(next);
      })
      .catch((caught) => {
        if (mounted.current) {
          setError(caught instanceof Error ? caught.message : '模型连接加载失败');
        }
      });
    return () => {
      mounted.current = false;
    };
  }, []);

  const run = async (operation: () => Promise<unknown>) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await operation();
    } catch (caught) {
      if (mounted.current) {
        setError(caught instanceof Error ? caught.message : '连接操作未完成');
      }
    } finally {
      busyRef.current = false;
      if (mounted.current) setBusy(false);
    }
  };

  const payload = {
    revision: state?.revision,
    profile: { ...profile, ...secrets },
    clear_fields: clears,
  };

  if (!state) {
    return (
      <div className="mx-auto w-full max-w-5xl space-y-3">
        {error ? (
          <ErrorState
            message={error}
            onRetry={() =>
              void run(async () => {
                accept(await csCommandApi.getConnections());
              })
            }
          />
        ) : (
          <Card>
            <CardContent>
              <LoadingState label="正在读取模型连接与密钥配置状态…" />
            </CardContent>
          </Card>
        )}
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-5xl min-w-0 space-y-4">
      <Alert
        tone={state.effective_source === 'unconfigured' ? 'warning' : 'info'}
        title={
          state.active
            ? '当前使用已测试并启用的连接'
            : state.effective_source === 'environment'
              ? '当前使用服务器环境配置'
              : '尚未配置可用连接'
        }
      >
        正在使用的地址：{state.active_base_url || state.environment?.base_url || '未设置'}
        。仅保存草稿不会切换正在工作的连接，也不会开启自动接待。
      </Alert>

      {state.draft_differs && (
        <Alert tone="warning" title="有尚未启用的连接草稿">
          当前接待仍使用上方显示的连接。核对并测试后，再明确切换。
        </Alert>
      )}
      {state.encryption_ready === false && (
        <Alert tone="warning" title="服务器尚未准备好密钥加密保护">
          运维需要先设置 CS_AI_ENCRYPTION_KEY，才能把密钥加密保存到后台；已有环境连接仍可继续使用。配置主密钥的方法见配套部署说明，不要把主密钥粘贴在这里。
        </Alert>
      )}
      {!canWrite && (
        <Alert tone="info" title="你可以查看连接状态">
          更改密钥、测试或切换连接需要系统配置权限，请联系系统管理员。
        </Alert>
      )}
      {error && (
        <Alert tone="danger" title="未完成连接操作">
          {error}
        </Alert>
      )}
      {notice && !error && <Alert tone="success" title={notice} />}

      <Card>
        <CardHeader>
          <div>
            <CardTitle>填写 Dify 服务连接</CardTitle>
            <CardDescription>
              这里填写 Dify 的应用和知识库凭据。上游大模型的供应商、模型名和调用 Key 在 Dify
              的“模型供应商”中设置，两者不要混填。
            </CardDescription>
          </div>
        </CardHeader>

        <CardContent className="space-y-5">
          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <FieldLabel htmlFor="cs-conn-base-url">Dify 服务 API 地址</FieldLabel>
              <Input
                id="cs-conn-base-url"
                value={profile.base_url || ''}
                disabled={busy || !canWrite}
                onChange={(e) => {
                  setProfile({ ...profile, base_url: e.target.value });
                  setTested('');
                }}
                placeholder="https://dify.example.com/v1"
              />
              <p className="mt-1 text-xs text-[var(--a-fg-subtle)]">
                通常以 /v1 结尾；允许的服务主机：
                {state.allowed_hosts?.join('、') || '由服务器运维配置'}。
              </p>
            </div>

            <div>
              <FieldLabel htmlFor="cs-conn-timeout">单次模型请求超时（秒）</FieldLabel>
              <Input
                id="cs-conn-timeout"
                type="number"
                min={1}
                max={120}
                step={1}
                value={String(profile.timeout_seconds || 45)}
                disabled={busy || !canWrite}
                onChange={(e) => {
                  const value = Number(e.target.value);
                  setProfile({
                    ...profile,
                    timeout_seconds: Math.max(1, Math.trunc(Number.isFinite(value) ? value : 1)),
                  });
                  setTested('');
                }}
              />
            </div>

            <div>
              <FieldLabel htmlFor="cs-conn-dataset">共享知识库 ID</FieldLabel>
              <Input
                id="cs-conn-dataset"
                value={profile.dataset_id || ''}
                disabled={busy || !canWrite}
                onChange={(e) => {
                  setProfile({ ...profile, dataset_id: e.target.value });
                  setTested('');
                }}
              />
              <p className="mt-1 text-xs text-[var(--a-fg-subtle)]">
                知识库标识不是密钥；限定站点的标准答复不会上传到共享知识库。
              </p>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            {secretFields.map((item) => {
              const clearing = clears.includes(item.field);
              return (
                <div
                  key={item.field}
                  className="space-y-2.5 rounded-xl border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-3.5"
                >
                  <div>
                    <FieldLabel htmlFor={`cs-secret-${item.field}`}>{item.label}</FieldLabel>
                    <Input
                      id={`cs-secret-${item.field}`}
                      masked
                      value={secrets[item.field] || ''}
                      disabled={busy || !canWrite || clearing}
                      placeholder={
                        profile[item.flag]
                          ? '已有密钥，留空保留，不会显示原文'
                          : '填写 Dify Service API Key'
                      }
                      onChange={(e) => {
                        setSecrets({ ...secrets, [item.field]: e.target.value });
                        setTested('');
                      }}
                    />
                    <p className="mt-1 text-xs text-[var(--a-fg-subtle)]">{item.hint}</p>
                  </div>
                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[var(--a-fg-muted)]">
                    <Switch
                      checked={clearing}
                      disabled={busy || !canWrite}
                      onCheckedChange={(selected) => {
                        setClears((current) =>
                          selected
                            ? [...current.filter((field) => field !== item.field), item.field]
                            : current.filter((field) => field !== item.field),
                        );
                        setTested('');
                      }}
                    />
                    <span>在草稿中清除此密钥</span>
                  </label>
                </div>
              );
            })}
          </div>

          <p className="text-xs text-[var(--a-fg-muted)]">
            更换服务地址时，需要重新填写或明确清除已有密钥，防止把旧凭据发给另一个服务。清除草稿中的密钥也需测试并切换后才影响正在工作的连接。
          </p>

          {busy && (
            <p role="status" className="text-xs text-[var(--a-fg-muted)]">
              正在处理连接配置，不会发送客户消息或更新正式知识。
            </p>
          )}
        </CardContent>

        <CardFooter className="flex-wrap justify-start">
          <Button
            variant="secondary"
            loading={busy}
            disabled={busy || !canWrite}
            onClick={() =>
              void run(async () => {
                const result = await csCommandApi.testConnections(payload);
                setTested(result.ok ? result.fingerprint : '');
                if (result.ok) setNotice(result.message || '连接草稿测试通过');
                else setError(result.message || '连接草稿测试未通过，请检查地址和凭据。');
              })
            }
          >
            测试这份连接草稿
          </Button>
          <Button
            variant="outline"
            disabled={busy || !canWrite || state.encryption_ready === false}
            onClick={() =>
              void run(async () => {
                accept(await csCommandApi.saveConnections({ ...payload, active: false }));
                setNotice('仅保存了加密草稿，当前连接没有切换。');
              })
            }
          >
            仅保存草稿，不切换
          </Button>
          <Button
            variant="primary"
            disabled={busy || !canWrite || !tested || state.encryption_ready === false}
            onClick={() =>
              void run(async () => {
                accept(await csCommandApi.saveConnections({ ...payload, active: true }));
                setNotice('连接已重新验证并切换，自动接待开关保持原状。');
              })
            }
          >
            确认切换到已测试连接
          </Button>
        </CardFooter>
      </Card>

      <Card>
        <CardHeader>
          <div>
            <CardTitle>需要回退时</CardTitle>
            <CardDescription>
              切换前的连接会保留加密备份，最多 10 份。回退也会先重新测试，不会盲目启用失效密钥。
            </CardDescription>
          </div>
        </CardHeader>

        <CardContent className="space-y-3">
          {!state.history?.length && (
            <p className="text-sm text-[var(--a-fg-muted)]">暂无可回退的历史连接。</p>
          )}
          <div className="max-w-md">
            <FieldLabel>历史生效连接备份</FieldLabel>
            <Select
              value={historyRevision}
              disabled={busy || !canWrite}
              onValueChange={setHistoryRevision}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">请选择历史版本</SelectItem>
                {(state.history || []).map((item) => (
                  <SelectItem key={String(item.revision)} value={String(item.revision)}>
                    版本 {item.revision} · {item.base_url}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </CardContent>

        <CardFooter className="flex-wrap justify-start">
          <Button
            variant="secondary"
            disabled={
              busy || !canWrite || historyRevision === 'none' || state.encryption_ready === false
            }
            onClick={() =>
              void run(async () => {
                accept(
                  await csCommandApi.saveConnections({
                    revision: state.revision,
                    action: 'restore',
                    restore_revision: Number(historyRevision),
                    active: true,
                  }),
                );
                setHistoryRevision('none');
                setNotice('历史连接已通过测试并重新启用。');
              })
            }
          >
            重新测试并切回所选版本
          </Button>
          <Button
            variant="ghost"
            disabled={busy || !canWrite || !state.active}
            onClick={() =>
              void run(async () => {
                accept(
                  await csCommandApi.saveConnections({
                    revision: state.revision,
                    action: 'use_environment',
                  }),
                );
                setNotice('已明确切回服务器环境连接，后台草稿仍保留。');
              })
            }
          >
            明确切回服务器环境配置
          </Button>
        </CardFooter>
      </Card>
    </div>
  );
};
