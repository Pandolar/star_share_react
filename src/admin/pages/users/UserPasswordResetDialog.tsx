import React, { useEffect, useRef, useState } from 'react';
import { Check, Copy, Eye, EyeOff, KeyRound } from 'lucide-react';
import resetUserPassword, { type PasswordResetResult } from '../../../services/userPasswordApi';
import { cn } from '../../lib/cn';
import {
  Alert,
  Button,
  Checkbox,
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  FieldLabel,
  Input,
} from '../../ui';

const extractError = (err: unknown): string => {
  if (err && typeof err === 'object' && 'response' in err) {
    const data = (err as { response?: { data?: { msg?: string } } }).response?.data;
    if (data && typeof data.msg === 'string' && data.msg) return data.msg;
  }
  return err instanceof Error ? err.message : '密码重置失败';
};

interface Props {
  user: { id: number; email?: string | null; username?: string | null } | null;
  canReset: boolean;
  onClose: () => void;
  onComplete?: (result: PasswordResetResult) => void;
}

export const UserPasswordResetDialog: React.FC<Props> = ({ user, canReset, onClose, onComplete }) => {
  const [mode, setMode] = useState<'generated' | 'custom'>('generated');
  const [password, setPassword] = useState('');
  const [sendEmail, setSendEmail] = useState(false);
  const [result, setResult] = useState<PasswordResetResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [visible, setVisible] = useState(false);
  const busyRef = useRef(false);

  const resetState = () => {
    setMode('generated');
    setPassword('');
    setSendEmail(false);
    setResult(null);
    setError('');
    setCopied(false);
    setVisible(false);
  };

  useEffect(() => {
    resetState();
  }, [user?.id]);

  const handleClose = () => {
    if (busyRef.current) return;
    resetState();
    onClose();
  };

  const handleSubmit = async () => {
    if (!user || !canReset || busyRef.current) return;
    if (mode === 'custom' && (password.length < 8 || password.length > 128)) {
      setError('自定义密码必须为 8–128 位');
      return;
    }
    busyRef.current = true;
    setBusy(true);
    setError('');
    try {
      const resp = await resetUserPassword(user.id, {
        mode,
        password: mode === 'custom' ? password : undefined,
        send_email: sendEmail,
      });
      setResult(resp);
      setPassword('');
      onComplete?.(resp);
    } catch (e) {
      setError(extractError(e));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const handleCopy = async () => {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(result.password);
      setCopied(true);
    } catch {
      setError('复制失败，请手动选中复制');
    }
  };

  return (
    <Dialog open={Boolean(user)} onOpenChange={(open) => !open && handleClose()}>
      <DialogContent size="sm" hideClose={busy}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-[var(--a-primary-text)]" />
            重置用户密码
          </DialogTitle>
          <DialogDescription>
            用户 #{user?.id} · {user?.email || '未设置邮箱'}
          </DialogDescription>
        </DialogHeader>
        <DialogBody className="space-y-4">
          {error && <Alert tone="danger">{error}</Alert>}

          {!result ? (
            <>
              <div>
                <FieldLabel>密码生成方式</FieldLabel>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      ['generated', '系统生成（12 位）'],
                      ['custom', '自定义密码'],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      disabled={busy}
                      onClick={() => setMode(val)}
                      className={cn(
                        'rounded-lg border px-3 py-2 text-xs font-medium transition-colors',
                        mode === val
                          ? 'border-[var(--a-primary)] bg-[var(--a-primary-soft)] text-[var(--a-primary-text)]'
                          : 'border-[var(--a-border)] bg-[var(--a-surface)] text-[var(--a-fg-muted)] hover:border-[var(--a-border-strong)]',
                      )}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {mode === 'custom' && (
                <div>
                  <FieldLabel htmlFor="reset-custom-pwd" required>新密码（8–128 位）</FieldLabel>
                  <Input
                    id="reset-custom-pwd"
                    masked
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    disabled={busy}
                  />
                </div>
              )}

              <label className="flex items-center gap-2 text-[13.5px] text-[var(--a-fg)] cursor-pointer select-none">
                <Checkbox
                  checked={sendEmail}
                  disabled={busy}
                  onCheckedChange={(checked) => setSendEmail(checked === true)}
                />
                <span>同时将新密码发送到用户邮箱</span>
              </label>
            </>
          ) : (
            <div className="space-y-3">
              <div>
                <FieldLabel>新密码（仅展示一次，请及时保存）</FieldLabel>
                <div className="flex items-center gap-2">
                  <Input
                    readOnly
                    masked={!visible}
                    value={result.password}
                    className="font-mono"
                    endIcon={
                      <button
                        type="button"
                        aria-label={visible ? '隐藏密码' : '显示密码'}
                        onClick={() => setVisible((v) => !v)}
                        className="text-[var(--a-fg-muted)] hover:text-[var(--a-fg)]"
                      >
                        {visible ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                      </button>
                    }
                  />
                  <Button variant="secondary" size="sm" onClick={() => void handleCopy()}>
                    {copied ? <Check className="h-3.5 w-3.5 text-[var(--a-success)]" /> : <Copy className="h-3.5 w-3.5" />}
                    {copied ? '已复制' : '复制'}
                  </Button>
                </div>
              </div>
              <div className="space-y-1 rounded-lg border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-3 text-xs text-[var(--a-fg-muted)]">
                <p>
                  邮件通知：
                  {result.email_requested ? (result.email_sent ? '已发送' : result.email_error || '发送失败') : '未请求'}
                </p>
                <p>
                  旧会话：
                  {result.sessions_revoked ? '已全部撤销' : result.session_revocation_warning || '撤销失败'}
                </p>
              </div>
            </div>
          )}
        </DialogBody>
        <DialogFooter>
          <Button variant="ghost" disabled={busy} onClick={handleClose}>
            关闭
          </Button>
          {!result && (
            <Button variant="primary" loading={busy} disabled={!canReset} onClick={() => void handleSubmit()}>
              确认重置
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
