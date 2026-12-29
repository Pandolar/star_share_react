import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import {
  Globe,
  KeyRound,
  LockKeyhole,
  LogOut,
  Monitor,
  RefreshCw,
  Smartphone,
  Tablet,
  Trash2,
} from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAdminAuth } from '../../../contexts/AdminAuthContext';
import { generateQRCodeDataUrl } from '../../../pages/user/tabs/subscription/qrCode';
import adminApiService from '../../../services/adminApi';
import type { AdministratorSession } from '../../../types/admin';
import {
  DataTable,
  FormField,
  PageHeader,
  SegmentedControl,
  type AdminColumnMeta,
} from '../../components';
import {
  adminToast,
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  CodeBlock,
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  SimpleTooltip,
} from '../../ui';

const formatTime = (value?: string | null) => {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
};

const formatRelativeTime = (value?: string | null) => {
  if (!value) return '—';
  const ms = new Date(value).getTime();
  if (Number.isNaN(ms)) return '—';
  const sec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (sec < 60) return '刚刚';
  if (sec < 3600) return `${Math.floor(sec / 60)} 分钟前`;
  if (sec < 86400) return `${Math.floor(sec / 3600)} 小时前`;
  const days = Math.floor(sec / 86400);
  if (days < 30) return `${days} 天前`;
  return formatTime(value).slice(0, 10);
};

interface ParsedDevice {
  browser: string;
  os: string;
  kind: 'desktop' | 'mobile' | 'tablet' | 'unknown';
}

const parseUserAgent = (raw?: string | null): ParsedDevice => {
  const ua = (raw || '').trim();
  if (!ua) return { browser: '未知客户端', os: '未知系统', kind: 'unknown' };

  let browser = '未知浏览器';
  const edge = ua.match(/Edg(?:A|iOS)?\/(\d+)/);
  const opr = ua.match(/(?:OPR|Opera)\/(\d+)/);
  const ff = ua.match(/Firefox\/(\d+)/);
  const chrome = ua.match(/(?:Chrome|CriOS)\/(\d+)/);
  const safari = ua.match(/Version\/(\d+).*Safari\//);
  if (/MicroMessenger/i.test(ua)) browser = '微信内置浏览器';
  else if (edge) browser = `Edge ${edge[1]}`;
  else if (opr) browser = `Opera ${opr[1]}`;
  else if (ff) browser = `Firefox ${ff[1]}`;
  else if (chrome) browser = `Chrome ${chrome[1]}`;
  else if (safari) browser = `Safari ${safari[1]}`;
  else if (/curl\//i.test(ua)) browser = 'cURL';
  else if (/Python|Go-http-client|axios|Postman/i.test(ua)) browser = 'API 客户端';

  let os = '未知系统';
  let kind: ParsedDevice['kind'] = 'desktop';
  if (/iPad|Tablet/i.test(ua)) {
    os = /iPad/i.test(ua) ? 'iPadOS' : 'Android 平板';
    kind = 'tablet';
  } else if (/iPhone|iPod/i.test(ua)) {
    os = 'iOS';
    kind = 'mobile';
  } else if (/Android/i.test(ua)) {
    os = 'Android';
    kind = 'mobile';
  } else if (/Windows NT 10\.0/i.test(ua)) {
    os = 'Windows';
  } else if (/Windows/i.test(ua)) {
    os = 'Windows';
  } else if (/Mac OS X|Macintosh/i.test(ua)) {
    os = 'macOS';
  } else if (/CrOS/i.test(ua)) {
    os = 'ChromeOS';
  } else if (/Linux/i.test(ua)) {
    os = 'Linux';
  } else {
    kind = 'unknown';
  }

  return { browser, os, kind };
};

const AdminSecurityPage: React.FC = () => {
  const { principal, refresh, clear } = useAdminAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordSaving, setPasswordSaving] = useState(false);

  const [mfaSetup, setMfaSetup] = useState<{ secret: string; otpauth_uri: string } | null>(null);
  const [mfaCode, setMfaCode] = useState('');
  const [mfaSaving, setMfaSaving] = useState(false);

  const [disableOpen, setDisableOpen] = useState(false);
  const [disablePassword, setDisablePassword] = useState('');
  const [disableCode, setDisableCode] = useState('');

  const [sessions, setSessions] = useState<AdministratorSession[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState(false);
  const [sessionFilter, setSessionFilter] = useState<'all' | 'active'>('active');
  const [revoking, setRevoking] = useState<string | null>(null);
  const [revokingOthers, setRevokingOthers] = useState(false);

  const forced = principal?.must_change_password || searchParams.get('forcePassword') === '1';
  const qrCode = useMemo(
    () => (mfaSetup ? generateQRCodeDataUrl(mfaSetup.otpauth_uri) : ''),
    [mfaSetup],
  );

  const loadSessions = useCallback(async () => {
    setSessionsLoading(true);
    try {
      const response = await adminApiService.getOwnSessions();
      if (response.code !== 20000) throw new Error(response.msg || '获取会话失败');
      setSessions(Array.isArray(response.data) ? response.data : []);
    } catch (error) {
      adminToast.error(error instanceof Error ? error.message : '获取会话失败');
    } finally {
      setSessionsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSessions();
  }, [loadSessions]);

  const changePassword = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!currentPassword || !newPassword) {
      adminToast.warning('请填写当前密码和新密码');
      return;
    }
    if (newPassword !== confirmPassword) {
      adminToast.warning('两次新密码不一致');
      return;
    }
    setPasswordSaving(true);
    try {
      const response = await adminApiService.changeOwnPassword(currentPassword, newPassword);
      if (response.code !== 20000) throw new Error(response.msg || '修改密码失败');
      adminToast.success(response.msg || '密码已修改，请重新登录');
      clear();
      navigate('/star-admin/login', { replace: true });
    } catch (error) {
      adminToast.error(error instanceof Error ? error.message : '修改密码失败');
    } finally {
      setPasswordSaving(false);
    }
  };

  const beginMfaSetup = async () => {
    setMfaSaving(true);
    try {
      const response = await adminApiService.setupMfa();
      if (response.code !== 20000) throw new Error(response.msg || '生成 MFA 密钥失败');
      setMfaSetup(response.data);
      setMfaCode('');
    } catch (error) {
      adminToast.error(error instanceof Error ? error.message : '生成 MFA 密钥失败');
    } finally {
      setMfaSaving(false);
    }
  };

  const enableMfa = async () => {
    if (!/^\d{6}$/.test(mfaCode)) {
      adminToast.warning('请输入 6 位动态验证码');
      return;
    }
    setMfaSaving(true);
    try {
      const response = await adminApiService.enableMfa(mfaCode);
      if (response.code !== 20000) throw new Error(response.msg || '启用 MFA 失败');
      setMfaSetup(null);
      setMfaCode('');
      await refresh();
      await loadSessions();
      adminToast.success('MFA 已启用');
    } catch (error) {
      adminToast.error(error instanceof Error ? error.message : '启用 MFA 失败');
    } finally {
      setMfaSaving(false);
    }
  };

  const disableMfa = async () => {
    if (!disablePassword || !/^\d{6}$/.test(disableCode)) {
      adminToast.warning('请输入密码和 6 位动态验证码');
      return;
    }
    setMfaSaving(true);
    try {
      const response = await adminApiService.disableMfa(disablePassword, disableCode);
      if (response.code !== 20000) throw new Error(response.msg || '关闭 MFA 失败');
      setDisableOpen(false);
      clear();
      navigate('/star-admin/login', { replace: true });
    } catch (error) {
      adminToast.error(error instanceof Error ? error.message : '关闭 MFA 失败');
    } finally {
      setMfaSaving(false);
    }
  };

  const revoke = useCallback(
    async (session: AdministratorSession) => {
      setRevoking(session.id);
      try {
        const response = await adminApiService.revokeOwnSession(session.id);
        if (response.code !== 20000) throw new Error(response.msg || '撤销会话失败');
        if (response.data.current) {
          clear();
          navigate('/star-admin/login', { replace: true });
          return;
        }
        await loadSessions();
        adminToast.success('会话已撤销');
      } catch (error) {
        adminToast.error(error instanceof Error ? error.message : '撤销会话失败');
      } finally {
        setRevoking(null);
      }
    },
    [clear, loadSessions, navigate],
  );

  const sortedSessions = useMemo(() => {
    const ts = (v?: string | null) => {
      if (!v) return 0;
      const n = new Date(v).getTime();
      return Number.isFinite(n) ? n : 0;
    };
    return [...sessions].sort(
      (a, b) =>
        Number(Boolean(b.current)) - Number(Boolean(a.current)) ||
        Number(Boolean(b.active)) - Number(Boolean(a.active)) ||
        ts(b.last_seen_at || b.created_at) - ts(a.last_seen_at || a.created_at),
    );
  }, [sessions]);

  const activeSessions = useMemo(
    () => sortedSessions.filter((s) => s.active),
    [sortedSessions],
  );
  const otherActiveSessions = useMemo(
    () => activeSessions.filter((s) => !s.current),
    [activeSessions],
  );
  const visibleSessions = useMemo(
    () => (sessionFilter === 'active' ? activeSessions : sortedSessions),
    [sessionFilter, activeSessions, sortedSessions],
  );

  const revokeOtherSessions = useCallback(async () => {
    if (!otherActiveSessions.length || revokingOthers) return;
    setRevokingOthers(true);
    try {
      let revokedCount = 0;
      for (const s of otherActiveSessions) {
        const res = await adminApiService.revokeOwnSession(s.id);
        if (res.code === 20000) revokedCount += 1;
      }
      await loadSessions();
      adminToast.success(`已撤销 ${revokedCount} 个其他活跃会话`);
    } catch (error) {
      adminToast.error(error instanceof Error ? error.message : '批量撤销会话失败');
    } finally {
      setRevokingOthers(false);
    }
  }, [otherActiveSessions, revokingOthers, loadSessions]);

  const sessionColumns = useMemo<ColumnDef<AdministratorSession, unknown>[]>(
    () => [
      {
        id: 'device',
        header: '设备与浏览器',
        cell: ({ row }) => {
          const session = row.original;
          const parsed = parseUserAgent(session.user_agent);
          const DeviceIcon =
            parsed.kind === 'mobile'
              ? Smartphone
              : parsed.kind === 'tablet'
                ? Tablet
                : parsed.kind === 'desktop'
                  ? Monitor
                  : Globe;
          return (
            <div className="flex min-w-0 items-center gap-3">
              <div
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${
                  session.current
                    ? 'border-[var(--a-primary-soft-border)] bg-[var(--a-primary-soft)] text-[var(--a-primary-text)]'
                    : session.active
                      ? 'border-[var(--a-border)] bg-[var(--a-surface-subtle)] text-[var(--a-fg)]'
                      : 'border-[var(--a-border)] bg-[var(--a-surface-subtle)] text-[var(--a-fg-subtle)]'
                }`}
              >
                <DeviceIcon className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span
                    className="truncate text-[13.5px] font-semibold text-[var(--a-fg)]"
                    title={session.user_agent || undefined}
                  >
                    {parsed.browser} · {parsed.os}
                  </span>
                </div>
                <p
                  className="mt-0.5 truncate text-xs tabular-nums text-[var(--a-fg-muted)]"
                  title={session.user_agent || undefined}
                >
                  登录于 {formatTime(session.created_at)}
                </p>
              </div>
            </div>
          );
        },
      },
      {
        id: 'ip',
        header: 'IP 地址',
        meta: { headerClassName: 'w-[152px]', cellClassName: 'w-[152px]' } as AdminColumnMeta,
        cell: ({ row }) => (
          <code className="inline-flex rounded-md bg-[var(--a-surface-subtle)] px-2 py-0.5 font-mono text-[12px] text-[var(--a-fg-muted)] ring-1 ring-inset ring-[var(--a-border)]">
            {row.original.ip || '—'}
          </code>
        ),
      },
      {
        id: 'lastSeen',
        header: '最近活动',
        meta: { headerClassName: 'w-[180px]', cellClassName: 'w-[180px]' } as AdminColumnMeta,
        cell: ({ row }) => (
          <div className="tabular-nums">
            <div className="text-[13px] font-medium text-[var(--a-fg)]">
              {formatRelativeTime(row.original.last_seen_at)}
            </div>
            <div className="text-[11.5px] text-[var(--a-fg-subtle)]">
              {formatTime(row.original.last_seen_at)}
            </div>
          </div>
        ),
      },
      {
        id: 'status',
        header: '状态',
        meta: { headerClassName: 'w-[104px]', cellClassName: 'w-[104px]' } as AdminColumnMeta,
        cell: ({ row }) => (
          <Badge
            tone={
              row.original.current
                ? 'primary'
                : row.original.active
                  ? 'success'
                  : 'neutral'
            }
          >
            {row.original.current ? '当前会话' : row.original.active ? '有效' : '已失效'}
          </Badge>
        ),
      },
      {
        id: 'actions',
        header: '操作',
        meta: {
          align: 'right',
          stickyRight: true,
          headerClassName: 'w-[92px]',
          cellClassName: 'w-[92px]',
        } as AdminColumnMeta,
        cell: ({ row }) =>
          row.original.active ? (
            <SimpleTooltip content={row.original.current ? '退出当前会话' : '撤销此设备会话'}>
              <Button
                variant="ghost"
                size="xs"
                aria-label={row.original.current ? '退出当前会话' : '撤销会话'}
                loading={revoking === row.original.id}
                onClick={() => void revoke(row.original)}
                className="text-[var(--a-danger)] hover:bg-[var(--a-danger-soft)] hover:text-[var(--a-danger)]"
              >
                {row.original.current ? (
                  <LogOut className="h-3.5 w-3.5" />
                ) : (
                  <Trash2 className="h-3.5 w-3.5" />
                )}
                <span>{row.original.current ? '退出' : '撤销'}</span>
              </Button>
            </SimpleTooltip>
          ) : (
            <span className="text-xs text-[var(--a-fg-subtle)]">—</span>
          ),
      },
    ],
    [revoke, revoking],
  );

  return (
    <div className="flex flex-col">
      <PageHeader
        title="账号安全"
        description={`${principal?.display_name ?? ''} · ${principal?.username ?? ''}`}
      />

      <div className="space-y-5 px-4 py-5 md:px-6">
        {forced && (
          <Alert tone="warning" title="首次登录必须修改密码">
            完成密码修改后，当前会话会立即撤销，请使用新密码重新登录。
          </Alert>
        )}

        {/* Password Card */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <LockKeyhole className="h-4 w-4 text-[var(--a-fg-muted)]" />
              修改密码
            </CardTitle>
            <CardDescription>
              至少 12 位，包含大写、小写、数字、特殊字符中的至少三类。
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={(e) => void changePassword(e)} className="space-y-4">
              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                <FormField label="当前密码" htmlFor="sec-cur-pwd" required>
                  <Input
                    id="sec-cur-pwd"
                    type="password"
                    autoComplete="current-password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                  />
                </FormField>
                <FormField label="新密码" htmlFor="sec-new-pwd" required>
                  <Input
                    id="sec-new-pwd"
                    type="password"
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                  />
                </FormField>
                <FormField label="确认新密码" htmlFor="sec-cfm-pwd" required>
                  <Input
                    id="sec-cfm-pwd"
                    type="password"
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                  />
                </FormField>
              </div>
              <div>
                <Button type="submit" variant="primary" size="sm" loading={passwordSaving}>
                  <KeyRound className="h-3.5 w-3.5" />
                  修改密码并退出全部会话
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        {/* TOTP MFA Card */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Smartphone className="h-4 w-4 text-[var(--a-fg-muted)]" />
                双重验证（TOTP）
              </CardTitle>
              <CardDescription>
                启用后，每次新登录都需要密码和 6 位动态验证码。
              </CardDescription>
            </div>
            <Badge tone={principal?.mfa_enabled ? 'success' : 'neutral'}>
              {principal?.mfa_enabled ? '已启用' : '未启用'}
            </Badge>
          </CardHeader>
          <CardContent>
            {principal?.mfa_enabled ? (
              <div className="space-y-3">
                <p className="text-[13px] text-[var(--a-fg-muted)]">
                  登录时必须输入身份验证器中的动态验证码。
                </p>
                <Button variant="danger" size="sm" onClick={() => setDisableOpen(true)}>
                  关闭 MFA
                </Button>
              </div>
            ) : mfaSetup ? (
              <div className="grid gap-5 md:grid-cols-[220px_minmax(0,1fr)]">
                <div className="flex items-center justify-center rounded-xl border border-[var(--a-border)] bg-white p-2">
                  <img src={qrCode} alt="MFA 配置二维码" className="h-[204px] w-[204px]" />
                </div>
                <div className="space-y-4">
                  <Alert tone="warning" title="请立即保存密钥">
                    密钥仅在本次配置流程中显示。用身份验证器扫描二维码后，输入当前动态验证码完成绑定。
                  </Alert>
                  <CodeBlock
                    code={mfaSetup.secret}
                    language="bash"
                    title="TOTP 密钥"
                    showLineNumbers={false}
                  />
                  <FormField label="动态验证码" htmlFor="sec-mfa-code" required>
                    <Input
                      id="sec-mfa-code"
                      value={mfaCode}
                      onChange={(e) => setMfaCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      inputMode="numeric"
                      placeholder="6 位数字验证码"
                      className="max-w-xs tracking-[0.2em] tabular-nums"
                    />
                  </FormField>
                  <div className="flex items-center gap-2">
                    <Button variant="outline" size="sm" onClick={() => setMfaSetup(null)}>
                      取消
                    </Button>
                    <Button
                      variant="primary"
                      size="sm"
                      loading={mfaSaving}
                      onClick={() => void enableMfa()}
                    >
                      验证并启用
                    </Button>
                  </div>
                </div>
              </div>
            ) : (
              <Button
                variant="primary"
                size="sm"
                loading={mfaSaving}
                onClick={() => void beginMfaSetup()}
              >
                设置 MFA
              </Button>
            )}
          </CardContent>
        </Card>

        {/* Sessions Table Card */}
        <Card className="overflow-hidden">
          <CardHeader className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <CardTitle>登录会话</CardTitle>
                <Badge tone="success">{activeSessions.length} 活跃</Badge>
              </div>
              <CardDescription>
                查看并管理当前管理员账号的所有设备会话，可随时注销其他设备。
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <SegmentedControl
                ariaLabel="会话状态筛选"
                value={sessionFilter}
                onChange={(k) => setSessionFilter(k as 'all' | 'active')}
                items={[
                  { key: 'active', label: `仅有效 (${activeSessions.length})` },
                  { key: 'all', label: `全部记录 (${sortedSessions.length})` },
                ]}
              />
              {otherActiveSessions.length > 0 && (
                <Button
                  variant="outline"
                  size="xs"
                  loading={revokingOthers}
                  onClick={() => void revokeOtherSessions()}
                  className="text-[var(--a-danger)] hover:border-[var(--a-danger-border)] hover:bg-[var(--a-danger-soft)] hover:text-[var(--a-danger)]"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  下线其他 ({otherActiveSessions.length})
                </Button>
              )}
              <SimpleTooltip content="刷新会话">
                <Button
                  variant="outline"
                  size="icon"
                  aria-label="刷新会话"
                  disabled={sessionsLoading}
                  onClick={() => void loadSessions()}
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${sessionsLoading ? 'animate-spin' : ''}`} />
                </Button>
              </SimpleTooltip>
            </div>
          </CardHeader>
          <DataTable
            columns={sessionColumns}
            data={visibleSessions}
            loading={sessionsLoading}
            heightMode="auto"
            hideToolbar
            emptyTitle={sessionFilter === 'active' ? '当前没有其他活跃会话' : '暂无会话记录'}
            getRowId={(row) => row.id}
            rowClassName={(row) => (!row.active ? 'opacity-60' : undefined)}
          />
        </Card>
      </div>

      {/* Disable MFA Dialog */}
      <Dialog
        open={disableOpen}
        onOpenChange={(open) => {
          if (!mfaSaving) setDisableOpen(open);
        }}
      >
        <DialogContent size="sm">
          <DialogHeader>
            <DialogTitle>关闭双重验证</DialogTitle>
          </DialogHeader>
          <DialogBody className="space-y-3.5">
            <Alert tone="danger" title="安全性将降低">
              关闭后会撤销全部会话，您需要重新登录。
            </Alert>
            <FormField label="当前密码" htmlFor="sec-dis-pwd" required>
              <Input
                id="sec-dis-pwd"
                type="password"
                autoComplete="current-password"
                value={disablePassword}
                onChange={(e) => setDisablePassword(e.target.value)}
              />
            </FormField>
            <FormField label="动态验证码" htmlFor="sec-dis-code" required>
              <Input
                id="sec-dis-code"
                autoComplete="one-time-code"
                value={disableCode}
                onChange={(e) => setDisableCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                inputMode="numeric"
                placeholder="6 位数字验证码"
              />
            </FormField>
          </DialogBody>
          <DialogFooter>
            <Button variant="ghost" disabled={mfaSaving} onClick={() => setDisableOpen(false)}>
              取消
            </Button>
            <Button variant="danger" loading={mfaSaving} onClick={() => void disableMfa()}>
              确认关闭
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default AdminSecurityPage;
