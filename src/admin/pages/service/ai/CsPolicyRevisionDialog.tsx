import React, { useEffect, useState } from 'react';
import csKnowledgeApi from '../../../../services/csKnowledgeApi';
import type { PolicyRevisionCandidate, PolicyRevisionJob } from '../../../../services/csKnowledgeApi';
import {
  Alert,
  Badge,
  Button,
  Checkbox,
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  FieldLabel,
  Input,
  Textarea,
} from '../../../ui';
import { CollapsibleCard } from './CollapsibleCard';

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

export default function CsPolicyRevisionDialog({
  productId,
  productName,
  onClose,
  onChanged,
}: Props) {
  const [keyword, setKeyword] = useState('');
  const [answer, setAnswer] = useState('');
  const [results, setResults] = useState<{
    items: PolicyRevisionCandidate[];
    truncated: boolean;
  } | null>(null);
  const [selected, setSelected] = useState<Record<number, boolean>>({});
  const [overrides, setOverrides] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState<'search' | 'publish' | null>(null);
  const [error, setError] = useState('');
  const [statusError, setStatusError] = useState('');
  const [job, setJob] = useState<PolicyRevisionJob | null>(null);
  const [showProgress, setShowProgress] = useState(false);

  useEffect(() => {
    let active = true;
    csKnowledgeApi
      .policyRevisionStatus(productId)
      .then(({ data: { job: recent } }) => {
        if (active) setJob((current) => current ?? recent);
      })
      .catch(() => {
        if (active) setStatusError('最近一次修订的进度暂时无法加载。');
      });
    return () => {
      active = false;
    };
  }, [productId]);

  const jobId = job?.id;
  const done = job?.done;
  useEffect(() => {
    if (!jobId || done) return;
    let active = true;
    let timer: number;
    const poll = async () => {
      try {
        const {
          data: { job: updated },
        } = await csKnowledgeApi.policyRevisionStatus(productId, jobId);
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
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [productId, jobId, done, onChanged]);

  const selectedRows = results?.items.filter((row) => selected[row.id]) ?? [];
  const canPublish =
    selectedRows.length > 0 &&
    selectedRows.every((row) => {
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
      const result = await csKnowledgeApi.publishPolicyRevision(
        productId,
        selectedRows.map((row) => ({
          id: row.id,
          revision: row.revision,
          answer: (overrides[row.id] ?? answer).trim(),
        })),
      );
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

  const isBusy = Boolean(busy);

  return (
    <Dialog open onOpenChange={(open) => !open && !isBusy && onClose()}>
      <DialogContent
        size="xl"
        hideClose={isBusy}
        onInteractOutside={(event) => {
          if (isBusy) event.preventDefault();
        }}
        onEscapeKeyDown={(event) => {
          if (isBusy) event.preventDefault();
        }}
        className="max-w-5xl"
      >
        <DialogHeader>
          <DialogTitle>修订口径 · {productName}</DialogTitle>
        </DialogHeader>

        <DialogBody className="space-y-4">
          {error && (
            <Alert tone="danger" title="口径修订操作未完成">
              {error}
            </Alert>
          )}
          {statusError && (
            <Alert tone="warning" title="暂时无法刷新修订进度">
              {statusError}
            </Alert>
          )}
          {busy && (
            <p role="status" className="text-sm text-[var(--a-fg-muted)]">
              {busy === 'search' ? '正在查找已生效知识…' : '正在提交已选口径修订…'}
            </p>
          )}

          {showProgress && job ? (
            <div className="space-y-3">
              <p className="text-sm text-[var(--a-fg)]">
                {job.items.filter((item) => item.status === 'synced').length} / {job.items.length}{' '}
                条已生效
              </p>
              {job.items.map((item) => (
                <section
                  key={item.id}
                  className="rounded-xl border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-3 text-sm"
                >
                  <div className="flex items-start justify-between gap-3">
                    <p className="font-medium text-[var(--a-fg)]">
                      #{item.id} {item.question}
                    </p>
                    <Badge
                      tone={
                        item.status === 'synced'
                          ? 'success'
                          : item.status === 'error'
                            ? 'danger'
                            : 'neutral'
                      }
                    >
                      {statusLabels[item.status]}
                    </Badge>
                  </div>
                  {item.status === 'error' && (
                    <p className="mt-2 text-[var(--a-danger)]">
                      {item.error || '知识库同步失败'}。可在「风险」中打开详情重试同步。
                    </p>
                  )}
                  {item.previous_answer !== undefined && (
                    <div className="mt-2">
                      <CollapsibleCard title="查看旧答案">
                        <p className="whitespace-pre-wrap break-words text-sm text-[var(--a-fg)]">
                          {item.previous_answer}
                        </p>
                      </CollapsibleCard>
                    </div>
                  )}
                </section>
              ))}
            </div>
          ) : (
            <div className="space-y-4">
              {job && (
                <div>
                  <Button size="xs" variant="secondary" onClick={() => setShowProgress(true)}>
                    查看最近一次修订
                  </Button>
                </div>
              )}

              <div>
                <FieldLabel htmlFor="policy-rev-answer">统一的新答案</FieldLabel>
                <Textarea
                  id="policy-rev-answer"
                  value={answer}
                  onChange={(e) => setAnswer(e.target.value)}
                  rows={3}
                  maxLength={8000}
                  disabled={isBusy}
                />
                <p className="mt-1 text-xs text-[var(--a-fg-subtle)]">
                  填写可直接发给客户的完整答复。勾选条目后也可以单独调整。
                </p>
              </div>

              <form
                className="flex flex-wrap items-end gap-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (!busy && keyword.trim()) void search();
                }}
              >
                <div className="min-w-[200px] flex-1">
                  <FieldLabel htmlFor="policy-rev-keyword">关键词或知识 ID</FieldLabel>
                  <Input
                    id="policy-rev-keyword"
                    placeholder="例如：发票"
                    value={keyword}
                    onChange={(e) => setKeyword(e.target.value)}
                    maxLength={200}
                    disabled={isBusy}
                  />
                </div>
                <Button
                  type="submit"
                  variant="primary"
                  loading={busy === 'search'}
                  disabled={isBusy || !keyword.trim()}
                >
                  查找已生效知识
                </Button>
              </form>

              {results?.truncated && (
                <Alert
                  tone="warning"
                  title="仅显示最常出现的 40 条。可缩小关键词范围，或按知识 ID 查找。"
                />
              )}

              {results?.items.length === 0 && (
                <p className="text-sm text-[var(--a-fg-muted)]">
                  当前产品没有匹配的已生效知识。请尝试其他关键词或知识 ID。
                </p>
              )}

              {results?.items.map((row) => {
                const isChecked = Boolean(selected[row.id]);
                const draftAnswer = overrides[row.id] ?? answer;
                const unchanged = draftAnswer.trim() === row.answer;
                return (
                  <section
                    key={row.id}
                    className="rounded-xl border border-[var(--a-border)] bg-[var(--a-surface)] p-3"
                  >
                    <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-[var(--a-fg)]">
                      <Checkbox
                        checked={isChecked}
                        disabled={isBusy}
                        onCheckedChange={(checked) =>
                          setSelected((current) => ({ ...current, [row.id]: checked === true }))
                        }
                      />
                      <span>
                        #{row.id} {row.question}
                      </span>
                    </label>
                    <div className={`mt-3 grid gap-3 ${isChecked ? 'sm:grid-cols-2' : ''}`}>
                      <div className="rounded-lg border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-3 text-sm">
                        <p className="text-xs font-medium text-[var(--a-fg-muted)]">当前答案</p>
                        <p className="mt-1 whitespace-pre-wrap break-words text-[var(--a-fg)]">
                          {row.answer}
                        </p>
                      </div>
                      {isChecked && (
                        <div>
                          <FieldLabel htmlFor={`policy-rev-row-${row.id}`}>
                            新答案 #{row.id}
                          </FieldLabel>
                          <Textarea
                            id={`policy-rev-row-${row.id}`}
                            value={draftAnswer}
                            onChange={(e) =>
                              setOverrides((current) => ({ ...current, [row.id]: e.target.value }))
                            }
                            disabled={isBusy}
                            maxLength={8000}
                            rows={3}
                          />
                          {unchanged && (
                            <p className="mt-1 text-xs text-[var(--a-warning)]">答案未修改</p>
                          )}
                        </div>
                      )}
                    </div>
                  </section>
                );
              })}

              {selectedRows.length > 0 && (
                <Alert
                  tone="warning"
                  title="确认后将提交所选知识的修订。已启用治理的产品在新版验证通过后切换，未接管的旧知识可能在同步期间暂停引用。"
                />
              )}
            </div>
          )}
        </DialogBody>

        <DialogFooter>
          <Button variant="ghost" disabled={isBusy} onClick={onClose}>
            关闭
          </Button>
          {showProgress ? (
            <Button variant="secondary" onClick={() => setShowProgress(false)}>
              返回修订
            </Button>
          ) : (
            <Button
              variant="primary"
              disabled={!canPublish || isBusy}
              loading={busy === 'publish'}
              onClick={() => void publish()}
            >
              确认并发布（{selectedRows.length}）
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
