import React, { useEffect, useState } from 'react';
import { Alert, Button, Checkbox, Input, Modal, ModalBody, ModalContent, ModalFooter, ModalHeader, Textarea } from '@heroui/react';
import csKnowledgeApi from '../../services/csKnowledgeApi';
import type { PolicyRevisionCandidate, PolicyRevisionJob } from '../../services/csKnowledgeApi';
import { StatusChip } from '../../admin/ui';

const statusLabels: Record<PolicyRevisionJob['items'][number]['status'], string> = {
  retiring: '正在停用旧版',
  indexing: '新版待生效',
  synced: '已生效',
  error: '同步失败',
  superseded: '已被后续操作替代',
};

interface Props {
  productId: number;
  productName: string;
  onClose: () => void;
  onChanged: () => void;
}

export default function CsPolicyRevisionDialog({ productId, productName, onClose, onChanged }: Props) {
  const [keyword, setKeyword] = useState('');
  const [answer, setAnswer] = useState('');
  const [results, setResults] = useState<{ items: PolicyRevisionCandidate[]; truncated: boolean } | null>(null);
  const [selected, setSelected] = useState<Record<number, boolean>>({});
  const [overrides, setOverrides] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState<'search' | 'publish' | null>(null);
  const [error, setError] = useState('');
  const [statusError, setStatusError] = useState('');
  const [job, setJob] = useState<PolicyRevisionJob | null>(null);
  const [showProgress, setShowProgress] = useState(false);

  useEffect(() => {
    let active = true;
    csKnowledgeApi.policyRevisionStatus(productId).then(({ data: { job: recent } }) => {
      if (active) setJob((current) => current ?? recent);
    }).catch(() => { if (active) setStatusError('最近一次修订的进度暂时无法加载。'); });
    return () => { active = false; };
  }, [productId]);

  const jobId = job?.id;
  const done = job?.done;
  useEffect(() => {
    if (!jobId || done) return;
    let active = true;
    let timer: number;
    const poll = async () => {
      try {
        const { data: { job: updated } } = await csKnowledgeApi.policyRevisionStatus(productId, jobId);
        if (!active) return;
        setStatusError('');
        setJob(updated);
        if (updated?.done) {
          onChanged();
          return;
        }
      } catch {
        if (active) setStatusError('进度暂时无法刷新，稍后会自动重试。');
      }
      if (active) timer = window.setTimeout(poll, 3000);
    };
    timer = window.setTimeout(poll, 3000);
    return () => { active = false; window.clearTimeout(timer); };
  }, [productId, jobId, done, onChanged]);

  const selectedRows = results?.items.filter((row) => selected[row.id]) ?? [];
  const canPublish = selectedRows.length > 0 && selectedRows.every((row) => {
    const next = (overrides[row.id] ?? answer).trim();
    return next.length > 0 && next !== row.answer;
  });

  const search = async () => {
    if (busy || !keyword.trim()) return;
    setBusy('search');
    setError('');
    setResults(null);
    setSelected({});
    setOverrides({});
    try {
      const { data } = await csKnowledgeApi.policyRevisionCandidates(productId, keyword.trim());
      setResults(data);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '查找已生效知识失败，请重试。');
    } finally {
      setBusy(null);
    }
  };

  const publish = async () => {
    if (busy || !canPublish) return;
    setBusy('publish');
    setError('');
    try {
      const result = await csKnowledgeApi.publishPolicyRevision(productId, selectedRows.map((row) => ({
        id: row.id, revision: row.revision, answer: (overrides[row.id] ?? answer).trim(),
      })));
      setJob(result.data.job);
      setStatusError('');
      setShowProgress(true);
      setResults(null);
      setSelected({});
      setOverrides({});
      onChanged();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '提交口径修订失败，请重试。');
    } finally {
      setBusy(null);
    }
  };

  return <Modal isOpen onClose={onClose} size="5xl" scrollBehavior="inside" isDismissable={!busy} isKeyboardDismissDisabled={Boolean(busy)} hideCloseButton={Boolean(busy)}>
    <ModalContent>
      <ModalHeader>修订口径 · {productName}</ModalHeader>
      <ModalBody className="gap-4">
        {error && <Alert color="danger" title="口径修订操作未完成" description={error} />}
        {statusError && <Alert color="warning" title="暂时无法刷新修订进度" description={statusError} />}
        {busy && <p role="status" className="text-sm text-default-500">{busy === 'search' ? '正在查找已生效知识…' : '正在提交已选口径修订…'}</p>}
        {showProgress && job ? <>
          <p className="text-sm">{job.items.filter((item) => item.status === 'synced').length} / {job.items.length} 条已生效</p>
          {job.items.map((item) => <section key={item.id} className="rounded-lg border border-divider p-3 text-sm">
            <div className="flex items-start justify-between gap-3">
              <p className="font-medium">#{item.id} {item.question}</p>
              <StatusChip tone={item.status === 'synced' ? 'success' : item.status === 'error' ? 'danger' : 'neutral'}>{statusLabels[item.status]}</StatusChip>
            </div>
            {item.status === 'error' && <p className="mt-2 text-danger">{item.error || '知识库同步失败'}。可在「风险」中打开详情重试同步。</p>}
            {item.previous_answer !== undefined && <details className="mt-2">
              <summary className="cursor-pointer text-default-600">查看旧答案</summary>
              <p className="mt-2 whitespace-pre-wrap break-words">{item.previous_answer}</p>
            </details>}
          </section>)}
        </> : <>
          {job && <Button className="self-start" size="sm" variant="flat" onPress={() => setShowProgress(true)}>查看最近一次修订</Button>}
          <Textarea label="统一的新答案" description="填写可直接发给客户的完整答复。勾选条目后也可以单独调整。" value={answer}
            onValueChange={setAnswer} minRows={3} maxLength={8000} isDisabled={Boolean(busy)} />
          <form className="admin-filter-bar" onSubmit={(event) => { event.preventDefault(); if (!busy && keyword.trim()) void search(); }}>
            <Input label="关键词或知识 ID" placeholder="例如：发票" value={keyword} onValueChange={setKeyword} maxLength={200} isDisabled={Boolean(busy)} />
            <Button type="submit" color="primary" isLoading={busy === 'search'} isDisabled={Boolean(busy) || !keyword.trim()}>查找已生效知识</Button>
          </form>
          {results?.truncated && <Alert color="warning" title="仅显示最常出现的 40 条。可缩小关键词范围，或按知识 ID 查找。" />}
          {results?.items.length === 0 && <p className="text-sm text-default-500">当前产品没有匹配的已生效知识。请尝试其他关键词或知识 ID。</p>}
          {results?.items.map((row) => <section key={row.id} className="rounded-lg border border-divider p-3">
            <Checkbox isSelected={Boolean(selected[row.id])} isDisabled={Boolean(busy)} onValueChange={(checked) => setSelected((current) => ({ ...current, [row.id]: checked }))}>
              #{row.id} {row.question}
            </Checkbox>
            <div className={`mt-3 grid gap-3 ${selected[row.id] ? 'sm:grid-cols-2' : ''}`}>
              <div className="rounded-lg bg-default-100 p-3 text-small">
                <p className="font-medium">当前答案</p>
                <p className="mt-1 whitespace-pre-wrap break-words">{row.answer}</p>
              </div>
              {selected[row.id] && <Textarea label={`新答案 #${row.id}`} value={overrides[row.id] ?? answer}
                onValueChange={(value) => setOverrides((current) => ({ ...current, [row.id]: value }))}
                isDisabled={Boolean(busy)} maxLength={8000} minRows={3}
                description={((overrides[row.id] ?? answer).trim() === row.answer) ? '答案未修改' : undefined} />}
            </div>
          </section>)}
          {selectedRows.length > 0 && <Alert color="warning" title="确认后将提交所选知识的修订。已启用治理的产品在新版验证通过后切换，未接管的旧知识可能在同步期间暂停引用。" />}
        </>}
      </ModalBody>
      <ModalFooter>
        <Button variant="light" isDisabled={Boolean(busy)} onPress={onClose}>关闭</Button>
        {showProgress ? <Button variant="flat" onPress={() => setShowProgress(false)}>返回修订</Button> :
          <Button color="primary" isDisabled={!canPublish || Boolean(busy)} isLoading={busy === 'publish'} onPress={() => void publish()}>
            确认并发布（{selectedRows.length}）
          </Button>}
      </ModalFooter>
    </ModalContent>
  </Modal>;
}
