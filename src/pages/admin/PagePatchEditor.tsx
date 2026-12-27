import React, { useEffect, useState } from 'react';
import { Button, Card, CardBody, Input, Textarea } from '@heroui/react';
import AdminConfirmDialog, { type ConfirmRequest } from '../../admin/ConfirmDialog';
import adminApiService, { type PagePatchState } from '../../services/adminApi';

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
    adminApiService.getPagePatch(controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      if (result.code !== 20000) throw new Error(result.msg);
      accept(result.data);
    }).catch((err: unknown) => {
      if (!controller.signal.aborted) setError(err instanceof Error ? err.message : '读取失败');
    }).finally(() => {
      if (!controller.signal.aborted) setBusy(false);
    });
    return () => controller.abort();
  }, [load]);

  const active = Boolean(state?.active.selectors.length);
  const submit = async (action: Action) => {
    if (!state || busy) return;
    const description = action === 'publish' ? `发布到 ${state.host}${path}？` : action === 'disable' ? '停用当前屏蔽规则？' : '恢复上一版本的规则？';
    setConfirm({ title: '确认页面屏蔽操作', description, danger: action === 'disable', onConfirm: async () => {
      setBusy(true); setMessage(''); setError('');
      try {
        const result = await adminApiService.updatePagePatch(state, action, path, source);
        if (result.code !== 20000) throw new Error(result.msg);
        accept(result.data); setMessage(result.msg);
      } catch (err) { setError(err instanceof Error ? err.message : '更新失败'); }
      finally { setBusy(false); }
    }});
  };

  return (
    <>
      <details>
      <summary className="cursor-pointer font-semibold">前端临时屏蔽（JS）</summary>
      <Card className="mt-3">
        <CardBody className="gap-4">
          {state && <p>{state.host} · 版本 {state.revision} · {active ? `生效中：${state.active.path}` : '未启用'}</p>}
          <p className="text-sm text-default-600">只支持 hide(&quot;CSS 选择器&quot;); 和 // 注释，不执行通用 JavaScript。规则只影响当前域名的指定前台页面，不改变接口权限；已打开的页面约 30 秒内更新。</p>
          <Input label="页面路径" placeholder="/user-center" value={path} onValueChange={setPath} isDisabled={!state || busy} maxLength={200} />
          <Textarea label="屏蔽脚本" placeholder={'hide(".example-banner");'} value={source} onValueChange={setSource} isDisabled={!state || busy} maxLength={4096} minRows={4} classNames={{ input: 'font-mono' }} />
          <div className="flex flex-wrap gap-2">
            <Button color="primary" isDisabled={!state || busy || !source.trim() || !path.trim()} onPress={() => void submit('publish')}>发布屏蔽</Button>
            <Button color="danger" variant="flat" isDisabled={!active || busy} onPress={() => void submit('disable')}>停用</Button>
            <Button variant="flat" isDisabled={!state?.previous || busy} onPress={() => void submit('rollback')}>恢复上一版</Button>
            <Button variant="light" isDisabled={busy} onPress={() => setLoad((value) => value + 1)}>重新载入</Button>
          </div>
          {message && <p role="status">{message}</p>}
          {error && <p role="alert" className="text-danger">{error}</p>}
        </CardBody>
      </Card>
    </details>
    <AdminConfirmDialog request={confirm} onClose={() => setConfirm(null)} />
    </>
  );
}
