import { useEffect, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { FormField } from '../../../components';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  ConfirmDialog,
  Input,
  Textarea,
  type ConfirmRequest,
} from '../../../ui';
import adminApiService, { type PagePatchState } from '../../../../services/adminApi';

type Action = 'publish' | 'disable' | 'rollback';

export default function PagePatchEditor() {
  const [state, setState] = useState<PagePatchState | null>(null);
  const [path, setPath] = useState('');
  const [source, setSource] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [load, setLoad] = useState(0);
  const [confirm, setConfirm] = useState<ConfirmRequest | null>(null);

  const accept = (next: PagePatchState) => {
    setState(next);
    setPath(next.active.path);
    setSource(next.active.source);
  };

  useEffect(() => {
    const controller = new AbortController();
    setBusy(true);
    setError('');
    adminApiService
      .getPagePatch(controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        if (result.code !== 20000) throw new Error(result.msg);
        accept(result.data);
      })
      .catch((err: unknown) => {
        if (!controller.signal.aborted) setError(err instanceof Error ? err.message : '读取失败');
      })
      .finally(() => {
        if (!controller.signal.aborted) setBusy(false);
      });
    return () => controller.abort();
  }, [load]);

  const active = Boolean(state?.active.selectors.length);

  const submit = (action: Action) => {
    if (!state || busy) return;
    const description =
      action === 'publish'
        ? `发布到 ${state.host}${path}？`
        : action === 'disable'
          ? '停用当前屏蔽规则？'
          : '恢复上一版本的规则？';
    setConfirm({
      title: '确认页面屏蔽操作',
      description,
      danger: action === 'disable',
      onConfirm: async () => {
        setBusy(true);
        setMessage('');
        setError('');
        try {
          const result = await adminApiService.updatePagePatch(state, action, path, source);
          if (result.code !== 20000) throw new Error(result.msg);
          accept(result.data);
          setMessage(result.msg);
        } catch (err) {
          setError(err instanceof Error ? err.message : '更新失败');
        } finally {
          setBusy(false);
        }
      },
    });
  };

  return (
    <>
      <details className="group rounded-xl border border-[var(--a-border)] bg-[var(--a-surface)]">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 text-[13.5px] font-semibold text-[var(--a-fg)] select-none">
          <span className="inline-flex items-center gap-2">
            <ChevronRight className="h-4 w-4 text-[var(--a-fg-muted)] transition-transform group-open:rotate-90" />
            <span>前端临时屏蔽（JS）</span>
            {state && (
              <Badge tone={active ? 'success' : 'neutral'}>
                {active ? `生效中：${state.active.path}` : '未启用'}
              </Badge>
            )}
          </span>
          {state && (
            <span className="text-xs font-normal text-[var(--a-fg-muted)]">
              {state.host} · 版本 {state.revision}
            </span>
          )}
        </summary>
        <Card className="rounded-none rounded-b-xl border-x-0 border-b-0 border-t border-[var(--a-border)]">
          <CardContent className="space-y-4">
            {state && (
              <p className="text-xs text-[var(--a-fg-muted)]">
                {state.host} · 版本 {state.revision} ·{' '}
                {active ? `生效中：${state.active.path}` : '未启用'}
              </p>
            )}
            <p className="text-xs leading-relaxed text-[var(--a-fg-muted)]">
              只支持 hide(&quot;CSS 选择器&quot;); 和 // 注释，不执行通用 JavaScript。规则只影响当前域名的指定前台页面，不改变接口权限；已打开的页面约 30 秒内更新。
            </p>
            <FormField label="页面路径">
              <Input
                placeholder="/user-center"
                value={path}
                onChange={(e) => setPath(e.target.value)}
                disabled={!state || busy}
                maxLength={200}
              />
            </FormField>
            <FormField label="屏蔽脚本">
              <Textarea
                placeholder={'hide(".example-banner");'}
                value={source}
                onChange={(e) => setSource(e.target.value)}
                disabled={!state || busy}
                maxLength={4096}
                rows={4}
                className="font-mono text-xs"
              />
            </FormField>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="primary"
                disabled={!state || busy || !source.trim() || !path.trim()}
                onClick={() => submit('publish')}
              >
                发布屏蔽
              </Button>
              <Button
                variant="dangerSoft"
                disabled={!active || busy}
                onClick={() => submit('disable')}
              >
                停用
              </Button>
              <Button
                variant="secondary"
                disabled={!state?.previous || busy}
                onClick={() => submit('rollback')}
              >
                恢复上一版
              </Button>
              <Button
                variant="ghost"
                disabled={busy}
                onClick={() => setLoad((value) => value + 1)}
              >
                重新载入
              </Button>
            </div>
            {message && (
              <p role="status" className="text-xs text-[var(--a-success)]">
                {message}
              </p>
            )}
            {error && <Alert tone="danger">{error}</Alert>}
          </CardContent>
        </Card>
      </details>
      <ConfirmDialog request={confirm} onClose={() => setConfirm(null)} />
    </>
  );
}
