import React, { useState } from 'react';
import api, {
  Decision,
  KnowledgePreview,
  WorkbenchData,
  WorkbenchDetail,
  WorkbenchSettings,
} from '../../../../services/csKnowledgeApi';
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
} from '../../../ui';
import { CollapsibleCard } from './CollapsibleCard';

const labels: Record<string, string> = {
  new: '新增知识',
  revise: '修订口径',
  answer: '补充答案',
  conflict: '待裁决',
  risk: '风险保护',
  paused: '暂停引用',
  draft_only: '仅供草稿',
  normal: '正常',
  watch: '观察中',
  expired: '已到期',
  pending: '候选',
  approved: '待同步',
  synced: '已同步',
  disabled: '已停用',
  rejected: '已拒绝',
  needs_answer: '待补答案',
  active: '当前版本',
  staged: '待切换',
  queued: '排队中',
  indexing: '索引中',
  superseded: '历史版本',
  cancelled: '已取消',
  unhealthy: '校验异常',
  retiring: '正在撤下',
  retired: '已撤下',
  error: '同步失败',
  check_error: '核对异常',
  retire_error: '撤下失败',
  history: '历史学习',
  manual: '人工录入',
  draft_edited: '人工修订',
  miss: '知识缺口',
  incident: '临时事件',
  raw: '用户咨询',
  equivalent: '表达不同',
  complement: '内容互补',
  conditional: '适用条件差异',
  version: '版本差异',
  case: '个案例外',
  contradiction: '事实矛盾',
  uncertain: '待核实差异',
  observed: '新增观察',
  created: '新增记录',
  kb_stage: '已送审发布',
  kb_published: '版本已切换',
  kb_cancel: '取消发布',
  kb_rollback: '版本回滚',
  auto_archived: '自动归档',
  auto_approved: '自动批准',
  answer_conflict: '记录答案差异',
  unanswered_demand: '发现高频未答需求',
  sync_synced: '已同步生效',
  sync_disabled: '已停用',
  sync_error: '同步失败',
  sync_indexing: '同步中',
  policy_revision: '统一修订',
  publish: '发布',
  keep: '保留现有答案',
  snooze: '暂缓',
  archive: '归档',
  ignore: '忽略本次',
  reject: '拒绝答案',
  block: '屏蔽问法',
  restore: '恢复观察',
  pause: '暂停引用',
  resume: '解除人工限制',
  disable: '停用知识',
  retry: '重试同步',
  rollback: '回滚版本',
  merge: '并入知识',
  split: '拆出问法',
};

export const label = (value?: string | null) => (value ? labels[value] || value : '—');
export const date = (value?: string | null) => (value ? value.replace('T', ' ').slice(0, 16) : '—');
export const errorText = (e: unknown) =>
  e instanceof Error ? e.message : '操作失败，请稍后重试';

const numericFields: [keyof WorkbenchSettings, string, number, number][] = [
  ['users14', '14 天独立用户', 3, 500],
  ['days14', '14 天活跃天数', 2, 14],
  ['users30', '30 天独立用户', 3, 1000],
  ['burst24', '24 小时突增人数', 3, 500],
  ['min_score', '最低决策分', 0, 100],
  ['archive_days', '低频归档天数', 14, 365],
  ['budget', '每日推荐总量', 1, 20],
  ['product_budget', '产品优先席位', 1, 20],
];

interface SettingsProps {
  data: WorkbenchData;
  productName: string;
  onClose: () => void;
  onSaved: () => void;
}

export function KnowledgeSettings({ data, productName, onClose, onSaved }: SettingsProps) {
  const [draft, setDraft] = useState(data.settings);
  const [preview, setPreview] = useState<KnowledgePreview>();
  const [stop, setStop] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const dirty = JSON.stringify(draft) !== JSON.stringify(data.settings);

  const apply = async (action: 'settings' | 'preview' | 'activate' | 'deactivate') => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      if (action === 'preview') setPreview((await api.preview(data.product_id)).data);
      else {
        await api.settings(
          data.product_id,
          action,
          data.settings.revision,
          action === 'settings' ? draft : undefined,
          preview?.token,
        );
        onSaved();
      }
    } catch (e) {
      setError(errorText(e));
      if (action === 'activate') setPreview(undefined);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent
        size="lg"
        hideClose={busy}
        onInteractOutside={(event) => {
          if (busy) event.preventDefault();
        }}
        onEscapeKeyDown={(event) => {
          if (busy) event.preventDefault();
        }}
      >
        <DialogHeader>
          <DialogTitle>知识治理设置 · {productName}</DialogTitle>
        </DialogHeader>

        <DialogBody className="space-y-4">
          {error && (
            <Alert tone="danger" title="知识治理设置操作未完成">
              {error}
            </Alert>
          )}

          {stop ? (
            <Alert tone="warning" title="停用自动治理？">
              停止推荐与低风险自动发布，保留版本、证据和人工限制。不会撤回已经发布的知识。
            </Alert>
          ) : preview ? (
            <div className="space-y-3">
              <h3 className="text-sm font-semibold text-[var(--a-fg)]">
                历史回放预览 · 尚未启用
              </h3>
              <div className="grid grid-cols-2 gap-2 md:grid-cols-3">
                {Object.entries(preview.counts).map(([k, v]) => (
                  <div
                    key={k}
                    className="rounded-xl border border-[var(--a-border)] bg-[var(--a-surface-subtle)] px-3 py-2 text-sm text-[var(--a-fg)]"
                  >
                    <span className="text-[var(--a-fg-muted)]">{k}</span>{' '}
                    <b className="tabular-nums">{v}</b>
                  </div>
                ))}
              </div>
              {preview.warnings.map((w) => (
                <p key={w} className="text-sm text-[var(--a-warning)]">
                  {w}
                </p>
              ))}
              {!preview.examples.length && (
                <p className="text-sm text-[var(--a-fg-muted)]">
                  此次回放没有可展示的历史样例。
                </p>
              )}
              {preview.examples.map((e) => (
                <div
                  key={e.id}
                  className="border-t border-[var(--a-border)] pt-2 text-sm text-[var(--a-fg)]"
                >
                  <b>
                    #{e.id} {e.question}
                  </b>
                  <p className="mt-0.5 text-[var(--a-fg-muted)]">{e.reason}</p>
                </div>
              ))}
              <p className="text-xs text-[var(--a-fg-subtle)]">
                预览 30 分钟内有效，仅当前账号可确认。内容变化后需要重新预览。
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <Alert
                tone={draft.active ? 'success' : 'info'}
                title={
                  draft.active
                    ? '已启用 · 每 5 分钟刷新证据和风险'
                    : '影子模式 · 尚未启用自动治理'
                }
              >
                先保存阈值，再回放历史。频次基于独立用户，转人工和检索命中不直接视为答错。
              </Alert>

              <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                {numericFields.map(([key, title, min, max]) => (
                  <div key={key}>
                    <FieldLabel htmlFor={`kb-set-${key}`}>{title}</FieldLabel>
                    <Input
                      id={`kb-set-${key}`}
                      type="number"
                      value={String(draft[key])}
                      min={min}
                      max={max}
                      disabled={busy || (key === 'budget' && data.product_id !== 0)}
                      onChange={(e) => setDraft({ ...draft, [key]: Number(e.target.value) })}
                    />
                  </div>
                ))}
              </div>

              <p className="text-xs leading-5 text-[var(--a-fg-muted)]">
                达到 14 天人数和天数，或 30 天达标且跨天、近期仍活跃，或 24
                小时突增，再判断重要程度和质量缺口。每日总量由默认产品设置，空余名额自动补位，严重风险单独处理。
              </p>

              <label className="flex cursor-pointer items-center gap-2 text-[13.5px] text-[var(--a-fg)]">
                <Checkbox
                  checked={draft.small_product}
                  disabled={busy}
                  onCheckedChange={(checked) =>
                    setDraft({ ...draft, small_product: checked === true })
                  }
                />
                <span>低流量产品：14 天门槛降低到 3 名独立用户</span>
              </label>

              <div className="space-y-1">
                <label className="flex cursor-pointer items-center gap-2 text-[13.5px] text-[var(--a-fg)]">
                  <Checkbox
                    checked={draft.auto_publish}
                    disabled={busy || !draft.active}
                    onCheckedChange={(checked) =>
                      setDraft({ ...draft, auto_publish: checked === true })
                    }
                  />
                  <span>允许经多来源验证的低风险操作说明自动发布</span>
                </label>
                <p className="pl-6 text-xs text-[var(--a-fg-muted)]">
                  默认关闭。仅适用通用操作，至少 8 名用户、3 天、2
                  名独立客服；资金、权益、政策及动态信息不允许自动发布。
                </p>
              </div>
            </div>
          )}
        </DialogBody>

        <DialogFooter className="flex-wrap">
          <Button variant="ghost" disabled={busy} onClick={onClose}>
            取消
          </Button>
          {stop ? (
            <Button
              variant="danger"
              loading={busy}
              disabled={busy}
              onClick={() => void apply('deactivate')}
            >
              确认停用
            </Button>
          ) : preview ? (
            <>
              <Button variant="secondary" disabled={busy} onClick={() => setPreview(undefined)}>
                返回设置
              </Button>
              <Button
                variant="primary"
                loading={busy}
                disabled={busy}
                onClick={() => void apply('activate')}
              >
                确认启用治理
              </Button>
            </>
          ) : (
            <>
              {draft.active && (
                <Button variant="dangerSoft" disabled={busy} onClick={() => setStop(true)}>
                  停用治理
                </Button>
              )}
              {dirty && (
                <Button
                  variant="primary"
                  loading={busy}
                  disabled={busy}
                  onClick={() => void apply('settings')}
                >
                  保存设置
                </Button>
              )}
              {!draft.active && (
                <Button
                  variant="primary"
                  loading={busy}
                  disabled={busy || dirty}
                  onClick={() => void apply('preview')}
                >
                  预览历史回放
                </Button>
              )}
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

interface ReviewProps {
  detail: WorkbenchDetail;
  data: WorkbenchData;
  canManage: boolean;
  hasNext: boolean;
  onOpenConversation?: (id: number) => void;
  onClose: () => void;
  onDone: (next: boolean) => void;
}

export function KnowledgeReview({
  detail,
  data,
  canManage,
  hasNext,
  onOpenConversation,
  onClose,
  onDone,
}: ReviewProps) {
  const { row, versions, examples, similar_published: similar } = detail;
  const [answer, setAnswer] = useState(row.proposal || row.answer);
  const [question, setQuestion] = useState(row.question);
  const [conditions, setConditions] = useState(row.conditions);
  const [decision, setDecision] = useState<Decision>();
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const live = row.status === 'synced';
  const retired = row.blocked || row.status === 'rejected' || row.status === 'disabled';
  const editable = canManage && !row.command;
  const inFlight =
    ['approved', 'indexing'].includes(row.status) ||
    ['queued', 'indexing'].includes(row.publication_status || '');
  const retry =
    row.status === 'error' ||
    ['error', 'check_error', 'retire_error'].includes(row.publication_status || '');
  const needsReason = decision && ['block', 'pause', 'draft_only'].includes(decision.action);

  const confirm = (value: Decision) => {
    setError('');
    setReason('');
    setDecision(value);
  };

  const submit = async (next: boolean) => {
    if (!decision || busy) return;
    setBusy(true);
    setError('');
    try {
      await api.decision(row, { ...decision, reason: reason.trim() });
      onDone(next);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const stats = row.stats;
  const publish = () =>
    confirm({
      action: 'publish',
      question: question.trim(),
      answer: answer.trim(),
      conditions,
    });

  const actionButton = (action: Decision['action'], text = label(action), days?: number) => (
    <Button key={`${action}-${days ?? ''}`} size="xs" variant="secondary" onClick={() => confirm({ action, days })}>
      {text}
    </Button>
  );

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent
        size="xl"
        hideClose={busy}
        onInteractOutside={(event) => {
          if (busy) event.preventDefault();
        }}
        onEscapeKeyDown={(event) => {
          if (busy) event.preventDefault();
        }}
      >
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2">
            <span>知识 #{row.id}</span>
            <Badge tone="neutral">{label(row.status)}</Badge>
            {row.conflict_kind && <Badge tone="warning">{label(row.conflict_kind)}</Badge>}
          </DialogTitle>
        </DialogHeader>

        <DialogBody className="space-y-4">
          {error && (
            <Alert tone="danger" title="知识审核操作未完成">
              {error}
            </Alert>
          )}

          <div>
            <h3 className="break-words text-base font-semibold text-[var(--a-fg)]">
              {row.question}
            </h3>
            <p className="mt-1 text-sm text-[var(--a-fg-muted)]">{row.reason}</p>
          </div>

          {decision ? (
            <div className="space-y-3">
              <Alert
                tone={
                  ['block', 'reject', 'disable', 'pause', 'rollback'].includes(decision.action)
                    ? 'warning'
                    : 'info'
                }
                title={`确认${label(decision.action)}${decision.days ? ` ${decision.days} 天` : ''}？`}
              >
                {decision.action === 'publish'
                  ? '提交后先验证新版本，成功后切换。确认已核对所有事实差异及适用条件。'
                  : decision.action === 'reject'
                    ? '只拒绝该答案，不拉黑用户问法。'
                    : decision.action === 'block'
                      ? '仅屏蔽该产品的问法，不会封禁用户。'
                      : '修改将记录操作人和原因。'}
              </Alert>

              {decision.action === 'publish' && (
                <div className="rounded-xl border border-[var(--a-primary-soft-border)] bg-[var(--a-primary-soft)] p-4">
                  <b className="text-[var(--a-fg)]">{decision.question}</b>
                  <p className="mt-2 whitespace-pre-wrap break-words text-sm text-[var(--a-fg)]">
                    {decision.answer}
                  </p>
                  <p className="mt-2 text-xs text-[var(--a-fg-muted)]">
                    {Object.entries(conditions)
                      .filter(([, v]) => v)
                      .map(([k, v]) => `${data.conditions_schema[k]}：${v}`)
                      .join(' · ') || '本产品通用'}
                  </p>
                </div>
              )}

              {decision.action === 'rollback' && (
                <p className="whitespace-pre-wrap break-words text-sm text-[var(--a-fg)]">
                  将以历史版本 r{decision.rollback_revision} 的答案及条件创建新版本：
                  {versions.find((v) => v.revision === decision.rollback_revision)?.answer}
                </p>
              )}

              {decision.action === 'merge' && (
                <p className="text-sm text-[var(--a-fg)]">
                  并入 #{decision.target_id} ·{' '}
                  {similar.find((r) => r.id === decision.target_id)?.question}
                </p>
              )}

              {decision.question_index !== undefined && (
                <p className="text-sm text-[var(--a-fg)]">
                  拆出：{row.questions[decision.question_index].question}
                </p>
              )}

              {decision.action === 'block' && (
                <div>
                  <FieldLabel>屏蔽期限</FieldLabel>
                  <Select
                    value={String(decision.days ?? 0)}
                    disabled={busy || !data.settings.active}
                    onValueChange={(value) => setDecision({ ...decision, days: Number(value) })}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="7">7 天</SelectItem>
                      <SelectItem value="30">30 天</SelectItem>
                      <SelectItem value="0">永久</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}

              <div>
                <FieldLabel htmlFor="kb-review-reason" required={Boolean(needsReason)}>
                  {needsReason ? '原因（必填）' : '处理说明（可选）'}
                </FieldLabel>
                <Textarea
                  id="kb-review-reason"
                  value={reason}
                  disabled={busy}
                  onChange={(e) => setReason(e.target.value)}
                  maxLength={500}
                  rows={2}
                />
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {row.last_error && <Alert tone="danger" title={row.last_error} />}
              {row.command && (
                <Alert tone="info" title="由指令台管理，请在指令台修改有效期或撤销。" />
              )}

              <div className="grid grid-cols-2 gap-2 text-xs text-[var(--a-fg-muted)] sm:grid-cols-4">
                {[
                  `近 14 天 · ${stats.u14} 人 / ${stats.d14} 天`,
                  `近 30 天 · ${stats.consultations} 次咨询`,
                  `转人工 ${stats.handoffs} · 追问 ${stats.repeats}`,
                  `人工修订 ${stats.edits} · 负反馈 ${stats.negative}`,
                  `检索 ${stats.exposures} · 采纳 ${stats.adopted}`,
                  `自动答复 ${stats.auto_sent}`,
                  `独立客服 ${stats.operators}`,
                  `优先级 ${row.score} / 100`,
                ].map((statText) => (
                  <span
                    className="rounded-lg border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-2 tabular-nums"
                    key={statText}
                  >
                    {statText}
                  </span>
                ))}
              </div>

              <div className="grid gap-3 md:grid-cols-2">
                <div className="rounded-xl border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-4">
                  <h4 className="mb-2 text-sm font-semibold text-[var(--a-fg)]">
                    {live ? '当前口径' : '候选答案'}
                  </h4>
                  <p className="whitespace-pre-wrap break-words text-sm text-[var(--a-fg)]">
                    {row.answer || '尚无可信答案'}
                  </p>
                  {Object.entries(row.conditions).map(([k, v]) => (
                    <p key={k} className="mt-2 break-words text-xs text-[var(--a-fg-muted)]">
                      {data.conditions_schema[k]}：{v}
                    </p>
                  ))}
                </div>

                <div className="space-y-3 rounded-xl border border-[var(--a-primary-soft-border)] bg-[var(--a-primary-soft)] p-3.5">
                  <div>
                    <FieldLabel htmlFor="kb-review-q">标准问题</FieldLabel>
                    <Input
                      id="kb-review-q"
                      value={question}
                      onChange={(e) => setQuestion(e.target.value)}
                      readOnly={!editable}
                      maxLength={2000}
                    />
                  </div>
                  <div>
                    <FieldLabel htmlFor="kb-review-a">拟发布口径</FieldLabel>
                    <Textarea
                      id="kb-review-a"
                      value={answer}
                      onChange={(e) => setAnswer(e.target.value)}
                      rows={4}
                      maxLength={8000}
                      readOnly={!editable}
                      placeholder="无可靠结论，请核实后填写"
                    />
                  </div>
                </div>
              </div>

              {(row.answers.length > 1 || row.conflict_kind) && (
                <section className="space-y-2">
                  <h4 className="text-sm font-semibold text-[var(--a-fg)]">对照不同答案</h4>
                  {row.answers.map((item, i) => (
                    <div
                      key={i}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-3 text-sm"
                    >
                      <p className="min-w-0 flex-1 whitespace-pre-wrap break-words text-[var(--a-fg)]">
                        {item.answer}
                        <small className="ml-2 text-[var(--a-fg-muted)]">
                          {item.count} 次记录 ·{' '}
                          {item.state === 'conflict'
                            ? '存在差异'
                            : item.state === 'chosen'
                              ? '当前答案'
                              : '备选'}
                        </small>
                      </p>
                      {editable && (
                        <Button size="xs" variant="secondary" onClick={() => setAnswer(item.answer)}>
                          填入草稿
                        </Button>
                      )}
                    </div>
                  ))}
                </section>
              )}

              <CollapsibleCard
                title="适用范围与实时数据"
                description="留空为本产品通用。使用实时核对时，仅由后端生成事实回复，无法验证则不自动发送。时间按北京时间填写。"
                defaultOpen={Boolean(Object.keys(conditions).length)}
              >
                <div className="grid gap-3 sm:grid-cols-2">
                  {Object.entries(data.conditions_schema)
                    .filter(([key]) =>
                      data.product_id
                        ? !['feature', 'invoice_status', 'channel'].includes(key)
                        : key !== 'client',
                    )
                    .map(([key, title]) => (
                      <div key={key}>
                        <FieldLabel htmlFor={`kb-cond-${key}`}>{title}</FieldLabel>
                        {key.endsWith('_at') ? (
                          <div className="flex items-center gap-1.5">
                            <Input
                              id={`kb-cond-${key}`}
                              type="datetime-local"
                              aria-label={title}
                              value={conditions[key] || ''}
                              readOnly={!editable}
                              disabled={!editable}
                              onChange={(e) =>
                                setConditions({ ...conditions, [key]: e.target.value })
                              }
                            />
                            {editable && conditions[key] && (
                              <Button
                                size="xs"
                                variant="ghost"
                                onClick={() => setConditions({ ...conditions, [key]: '' })}
                              >
                                清空
                              </Button>
                            )}
                          </div>
                        ) : (
                          <Input
                            id={`kb-cond-${key}`}
                            maxLength={128}
                            value={conditions[key] || ''}
                            readOnly={!editable}
                            onChange={(e) =>
                              setConditions({ ...conditions, [key]: e.target.value })
                            }
                          />
                        )}
                      </div>
                    ))}
                </div>
              </CollapsibleCard>

              <section className="space-y-2">
                <h4 className="text-sm font-semibold text-[var(--a-fg)]">代表性证据</h4>
                {!examples.length && (
                  <p className="text-sm text-[var(--a-fg-muted)]">
                    暂无可核验的原始提问，不推算人数。
                  </p>
                )}
                {examples.map((item, i) => (
                  <div key={i} className="flex items-start gap-2 text-sm">
                    <div className="min-w-0 flex-1">
                      <p className="whitespace-pre-wrap break-words text-[var(--a-fg)]">
                        {item.quote}
                      </p>
                      <small className="text-[var(--a-fg-muted)]">
                        {date(item.at)} · {label(item.source)}
                      </small>
                    </div>
                    {item.conversation_id && onOpenConversation && (
                      <Button
                        variant="ghost"
                        size="xs"
                        onClick={() => onOpenConversation(item.conversation_id!)}
                      >
                        原会话
                      </Button>
                    )}
                  </div>
                ))}
              </section>

              {Boolean(row.questions.length) && (
                <CollapsibleCard
                  title="相似问法"
                  badge={<Badge tone="neutral">{row.questions.length}</Badge>}
                >
                  <div className="space-y-2">
                    {row.questions.map((q, i) => (
                      <div key={i} className="flex flex-wrap items-center gap-2 text-sm">
                        <span className="min-w-0 flex-1 break-words text-[var(--a-fg)]">
                          {q.question}
                        </span>
                        {editable && (
                          <>
                            <Button
                              size="xs"
                              variant="ghost"
                              onClick={() => setQuestion(q.question)}
                            >
                              设为草稿问题
                            </Button>
                            <Button
                              size="xs"
                              variant="ghost"
                              onClick={() => confirm({ action: 'split', question_index: i })}
                            >
                              拆出
                            </Button>
                          </>
                        )}
                      </div>
                    ))}
                  </div>
                </CollapsibleCard>
              )}

              {Boolean(similar.length) && (
                <section className="space-y-2">
                  <h4 className="text-sm font-semibold text-[var(--a-fg)]">相近的正式口径</h4>
                  {similar.map((r) => (
                    <div key={r.id} className="flex items-center gap-2 text-sm">
                      <span className="flex-1 text-[var(--a-fg)]">
                        #{r.id} {r.question} · {Math.round(r.similarity * 100)}%
                      </span>
                      {editable && !live && (
                        <Button
                          size="xs"
                          variant="secondary"
                          onClick={() =>
                            confirm({
                              action: 'merge',
                              target_id: r.id,
                              target_revision: r.revision,
                            })
                          }
                        >
                          并入该条
                        </Button>
                      )}
                    </div>
                  ))}
                </section>
              )}

              <CollapsibleCard
                title="版本与处理记录"
                badge={<Badge tone="neutral">{versions.length} 个版本</Badge>}
              >
                <div>
                  {versions.map((v) => (
                    <div
                      key={v.revision}
                      className="space-y-1 border-b border-[var(--a-border)] py-3 first:pt-0 text-sm"
                    >
                      <b className="text-[var(--a-fg)]">
                        r{v.revision} · {label(v.status)} · {label(v.publication_status)}
                      </b>
                      <p className="text-xs text-[var(--a-fg-muted)]">
                        {date(v.created_at)} · {v.actor}
                      </p>
                      <p className="whitespace-pre-wrap break-words text-[var(--a-fg)]">
                        {v.answer}
                      </p>
                      {v.last_error && (
                        <p className="text-xs text-[var(--a-danger)]">{v.last_error}</p>
                      )}
                      {editable && v.status === 'superseded' && (
                        <Button
                          size="xs"
                          variant="secondary"
                          onClick={() =>
                            confirm({ action: 'rollback', rollback_revision: v.revision })
                          }
                        >
                          回滚至此版本
                        </Button>
                      )}
                    </div>
                  ))}
                  {row.audit
                    .slice()
                    .reverse()
                    .map((a, i) => (
                      <p key={i} className="mt-1.5 text-xs text-[var(--a-fg-muted)]">
                        {date(a.at)} · {label(a.action)} · {a.actor || '系统'}
                      </p>
                    ))}
                </div>
              </CollapsibleCard>

              {editable && (
                <div className="flex flex-wrap gap-2 border-t border-[var(--a-border)] pt-3">
                  {retry && actionButton('retry')}
                  {live && (
                    <>
                      {!inFlight && actionButton('keep')}
                      {actionButton('draft_only')}
                      {actionButton('pause')}
                      {row.manual_risk && actionButton('resume')}
                      {actionButton('disable')}
                    </>
                  )}
                  {['pending', 'needs_answer'].includes(row.status) && !retired && !inFlight && (
                    <>
                      {actionButton('reject')}
                      {actionButton('block', '屏蔽问法', data.settings.active ? 7 : 0)}
                      {data.settings.active && (
                        <>
                          {actionButton('ignore')}
                          {actionButton('archive')}
                        </>
                      )}
                    </>
                  )}
                  {(retired ||
                    row.snoozed_until ||
                    ['archived', 'ignored'].includes(row.state)) &&
                    actionButton('restore')}
                  {data.settings.active && !retired && !inFlight && row.task !== 'risk' && (
                    <>
                      {actionButton('snooze', '暂缓 7 天', 7)}
                      {actionButton('snooze', '暂缓 30 天', 30)}
                    </>
                  )}
                </div>
              )}
            </div>
          )}
        </DialogBody>

        <DialogFooter className="flex-wrap">
          <Button
            variant="ghost"
            disabled={busy}
            onClick={() => (decision ? setDecision(undefined) : onClose())}
          >
            {decision ? '返回核对' : '关闭'}
          </Button>
          {decision ? (
            <>
              <Button
                variant="primary"
                loading={busy}
                disabled={busy || (Boolean(needsReason) && !reason.trim())}
                onClick={() => void submit(false)}
              >
                确认{label(decision.action)}
              </Button>
              {hasNext && (
                <Button
                  variant="secondary"
                  disabled={busy || (Boolean(needsReason) && !reason.trim())}
                  onClick={() => void submit(true)}
                >
                  确认并处理下一条
                </Button>
              )}
            </>
          ) : (
            editable &&
            !retired &&
            row.status !== 'error' && (
              <Button
                variant="primary"
                disabled={inFlight || !answer.trim() || !question.trim()}
                onClick={publish}
              >
                {inFlight ? '版本同步中' : '预览发布'}
              </Button>
            )
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
