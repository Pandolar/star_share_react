import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import { useAdminAuth } from '../../../../contexts/AdminAuthContext';
import csCommandApi from '../../../../services/csCommandApi';
import type {
  Batch,
  BatchItem,
  CommandSettings,
  Directive,
  DirectivePlan,
  ScopeKind,
  Task,
  TaskScope,
} from '../../../../types/csCommand';
import { DataTable, LoadingState, RowActions, SegmentedControl, type AdminColumnMeta } from '../../../components';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Checkbox,
  FieldLabel,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
  Textarea,
} from '../../../ui';
import { CollapsibleCard } from './CollapsibleCard';

interface ScopeOptions {
  sites?: Array<{ id: number; name: string; domains: string[] }>;
  distributors?: Array<{ id: number; username: string; status: number }>;
  products?: Array<{ id: number; key: string; name: string; status: string }>;
}

const statusLabels: Record<string, string> = {
  draft: '草稿',
  applied: '已应用',
  active: '生效中',
  needs_review: '待核实',
  paused: '已暂停',
  resolved: '已恢复 / 已结束',
  retired: '已归档',
  preview: '待确认预览',
  running: '处理中',
  completed: '本轮完成',
  cancelled: '已取消',
  failed: '失败',
  pending: '等待处理',
  sent: '已发送',
  skipped: '已跳过',
  indexing: '知识索引中',
  synced: '已可检索',
};

const actionLabels: Record<string, string> = {
  publish: '发布生效',
  pause: '暂停',
  resume: '重新启用',
  resolve: '确认恢复 / 结束',
  retire: '归档',
  confirm: '确认处理本轮',
  cancel: '取消剩余处理',
  retry_failed: '只重试失败项',
};

const actions = [
  { id: 'clarify', name: '补充信息，暂不执行' },
  { id: 'create_incident', name: '新建临时故障' },
  { id: 'create_knowledge', name: '新增长期标准答复' },
  { id: 'update_task', name: '更新已有任务' },
  { id: 'resolve_task', name: '确认已有故障恢复' },
  { id: 'pause_task', name: '暂停已有任务' },
  { id: 'resume_task', name: '重新启用已有任务' },
  { id: 'retire_task', name: '归档已有任务' },
  { id: 'prepare_batch', name: '预览积压咨询' },
  { id: 'status', name: '查看任务进展' },
];

const scopeKinds: Array<{ id: ScopeKind; name: string }> = [
  { id: 'self', name: '只用于自营站点' },
  { id: 'sites', name: '指定站点' },
  { id: 'distributors', name: '指定代理的站点' },
  { id: 'domains', name: '指定访问域名' },
  { id: 'all', name: '全部已核实来源（明确选择）' },
];

const fields: Record<string, string> = {
  scope: '适用范围',
  title: '标题',
  feature_key: '功能名称',
  reply: '对外答复',
  expires_at: '话术到期时间',
  review_at: '进展核实时间',
  task_id: '对应任务',
  plan: '指令内容',
};

const reasonLabels: Record<string, string> = {
  commands_disabled: '自动任务已关闭',
  task_or_authorization_changed: '任务或操作权限已变化',
  stale_or_ineligible: '用户补充了消息，或客服已经接管',
  stale_before_publish: '发送前状态已变化',
  retry_limit: '重试次数已达上限',
  no_enabled_task_context: '没有匹配的生效任务',
  command_evidence_rejected: '任务已更新，需要重新判断',
  command_response_failed: '模型暂时不可用',
  task_reply_staged: '已生成待确认回复',
  not_currently_eligible: '当前不在处理范围',
};

const batchActions: Record<string, string[]> = {
  preview: ['confirm', 'cancel'],
  running: ['pause', 'cancel'],
  paused: ['resume', 'cancel', 'retry_failed'],
  completed: ['retry_failed'],
  cancelled: [],
};

const splitWords = (value: string) =>
  value
    .split(/[,，\n]/)
    .map((part) => part.trim())
    .filter(Boolean);

const keyForRequest = () =>
  `cs-command-${globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`}`;

const displayTime = (value?: string | null) =>
  value
    ? new Date(value).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false })
    : '未设置';

const inputTime = (value?: string | null) => {
  if (!value) return '';
  const date = new Date(
    value.includes('Z') || /[+-]\d{2}:\d{2}$/.test(value) ? value : `${value}+08:00`,
  );
  if (!Number.isFinite(date.getTime())) return '';
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
    .format(date)
    .replace(' ', 'T');
};

const transportTime = (value: string) => (value ? `${value}:00+08:00` : null);

const tone = (status: string): 'neutral' | 'success' | 'warning' | 'danger' => {
  if (['active', 'sent', 'synced', 'completed'].includes(status)) return 'success';
  if (['needs_review', 'paused', 'pending', 'running'].includes(status)) return 'warning';
  return ['failed', 'cancelled'].includes(status) ? 'danger' : 'neutral';
};

interface MultiSelectBoxProps {
  label: string;
  description?: string;
  emptyText: string;
  disabled?: boolean;
  items: Array<{ id: number; label: string }>;
  selectedIds: number[];
  onChange: (nextIds: number[]) => void;
}

const MultiSelectBox: React.FC<MultiSelectBoxProps> = ({
  label,
  description,
  emptyText,
  disabled,
  items,
  selectedIds,
  onChange,
}) => {
  const toggle = (id: number, checked: boolean) => {
    const next = checked
      ? Array.from(new Set([...selectedIds, id]))
      : selectedIds.filter((item) => item !== id);
    onChange(next);
  };
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <FieldLabel className="mb-0">{label}</FieldLabel>
        <span className="text-[11px] tabular-nums text-[var(--a-fg-subtle)]">
          已选 {selectedIds.length} 项
        </span>
      </div>
      <div className="max-h-40 space-y-1.5 overflow-y-auto rounded-lg border border-[var(--a-input-border)] bg-[var(--a-surface-subtle)] p-2.5">
        {items.length === 0 ? (
          <p className="text-xs text-[var(--a-fg-subtle)]">{emptyText}</p>
        ) : (
          items.map((item) => {
            const isChecked = selectedIds.includes(item.id);
            return (
              <label
                key={item.id}
                className="flex cursor-pointer items-center gap-2 rounded-md px-1.5 py-1 text-[13px] text-[var(--a-fg)] hover:bg-[var(--a-surface-hover)]"
              >
                <Checkbox
                  checked={isChecked}
                  disabled={disabled}
                  onCheckedChange={(val) => toggle(item.id, val === true)}
                />
                <span className="truncate">{item.label}</span>
              </label>
            );
          })
        )}
      </div>
      {description && <p className="mt-1 text-xs text-[var(--a-fg-subtle)]">{description}</p>}
    </div>
  );
};

export const CsCommandPanel: React.FC<{ selectedConversationIds: number[] }> = ({
  selectedConversationIds,
}) => {
  const { can } = useAdminAuth();
  const [settings, setSettings] = useState<CommandSettings | null>(null);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [directives, setDirectives] = useState<Directive[]>([]);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [directive, setDirective] = useState<Directive | null>(null);
  const [detail, setDetail] = useState<Task | null>(null);
  const [batch, setBatch] = useState<Batch | null>(null);
  const [command, setCommand] = useState('');
  const [contextId, setContextId] = useState<string>('none');
  const [tab, setTab] = useState('console');
  const [thread, setThread] = useState<Directive | null>(null);
  const [taskPage, setTaskPage] = useState(1);
  const [taskStatus, setTaskStatus] = useState('all');
  const [taskKind, setTaskKind] = useState('all');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [loadErrors, setLoadErrors] = useState<
    Partial<Record<'settings' | 'tasks' | 'directives' | 'batches', string>>
  >({});
  const [notice, setNotice] = useState('');
  const requestKey = useRef(keyForRequest());
  const busyRef = useRef(false);
  const loadSequence = useRef(0);
  const mounted = useRef(true);
  const canManage = can('customer_service.ai.manage');
  const canReadConfig = can('customer_service.runtime_config.read');
  const canReadConversation = can('customer_service.conversation.read');
  const installed = settings?.schema_ready !== false;
  const options = (settings?.scope_options || {}) as ScopeOptions;
  const plan = directive?.plan;
  const scope = plan?.scope;
  const hasTaskFields = ['create_incident', 'create_knowledge', 'update_task'].includes(
    plan?.action || '',
  );
  const incidentScope =
    plan?.action === 'create_incident' ||
    (plan?.action === 'update_task' &&
      (plan?.kind === 'incident' ||
        tasks.find((task) => task.id === plan.task_id)?.kind === 'incident'));
  const requiresTarget = [
    'update_task',
    'resolve_task',
    'pause_task',
    'resume_task',
    'retire_task',
    'prepare_batch',
  ].includes(plan?.action || '');
  const canTask = useCallback(
    (task: Task) =>
      canManage &&
      can(
        task.kind === 'incident'
          ? 'customer_service.incident.manage'
          : 'customer_service.knowledge.manage',
      ),
    [canManage, can],
  );

  const load = useCallback(async () => {
    const sequence = ++loadSequence.current;
    setLoading(true);
    const requests: Array<Promise<unknown>> = [];
    if (canReadConfig) requests.push(csCommandApi.getSettings());
    if (canReadConversation) {
      requests.push(
        csCommandApi.listTasks({
          current_page: taskPage,
          page_size: 30,
          status: taskStatus === 'all' ? undefined : taskStatus,
          kind: taskKind === 'all' ? undefined : taskKind,
        }),
      );
      requests.push(csCommandApi.listDirectives({ page_size: 100 }));
      requests.push(csCommandApi.listBatches({ page_size: 50 }));
    }
    const results = await Promise.allSettled(requests);
    if (!mounted.current || sequence !== loadSequence.current) return;
    let index = 0;
    const failures: typeof loadErrors = {};
    if (canReadConfig) {
      const result = results[index++];
      if (result.status === 'fulfilled') setSettings(result.value as CommandSettings);
      else failures.settings = '运行设置';
    }
    if (canReadConversation) {
      const tasksResult = results[index++];
      const directivesResult = results[index++];
      const batchesResult = results[index];
      if (tasksResult.status === 'fulfilled') setTasks(tasksResult.value as Task[]);
      else failures.tasks = '任务列表';
      if (directivesResult.status === 'fulfilled')
        setDirectives(directivesResult.value as Directive[]);
      else failures.directives = '交代记录';
      if (batchesResult.status === 'fulfilled') setBatches(batchesResult.value as Batch[]);
      else failures.batches = '接待批次';
    }
    setLoadErrors(failures);
    if (mounted.current && sequence === loadSequence.current) setLoading(false);
  }, [canReadConfig, canReadConversation, taskPage, taskStatus, taskKind]);

  useEffect(() => {
    mounted.current = true;
    void load();
    return () => {
      mounted.current = false;
      loadSequence.current += 1;
    };
  }, [load]);

  const batchId = batch?.id;
  const batchStatus = batch?.status;
  useEffect(() => {
    if (!batchId || !batchStatus || !['preview', 'running', 'paused'].includes(batchStatus)) return;
    let active = true;
    let requesting = false;
    const ident = batchId;
    const timer = window.setInterval(() => {
      if (requesting || busyRef.current) return;
      requesting = true;
      void csCommandApi
        .getBatch(ident)
        .then((next) => {
          if (active) {
            setBatch((current) =>
              current?.id === next.id && next.revision >= current.revision ? next : current,
            );
          }
        })
        .catch((caught) => {
          if (active)
            setError(caught instanceof Error ? caught.message : '处理进度暂时不可用，稍后重试');
        })
        .finally(() => {
          requesting = false;
        });
    }, 4000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [batchId, batchStatus]);

  const run = useCallback(async (operation: () => Promise<unknown>) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await operation();
    } catch (caught) {
      if (mounted.current) {
        setError(caught instanceof Error ? caught.message : '操作失败，请核对当前状态后重试');
      }
    } finally {
      busyRef.current = false;
      if (mounted.current) setBusy(false);
    }
  }, []);

  const changePlan = (patch: Partial<DirectivePlan>) =>
    setDirective((current) =>
      current ? { ...current, plan: { ...current.plan, ...patch } } : null,
    );

  const changeScope = (patch: Partial<TaskScope>) =>
    changePlan({
      scope: {
        kind: 'self',
        site_ids: [],
        distributor_ids: [],
        domains: [],
        product_ids: [],
        ...scope,
        ...patch,
      },
    });

  const createDraft = async () => {
    if (!command.trim()) throw new Error('请先输入要交代客服的事情');
    const next = await csCommandApi.createDirective({
      text: command.trim(),
      request_key: requestKey.current,
      parent_directive_id: thread?.id,
      selected_task_id: contextId === 'none' ? undefined : Number(contextId),
      conversation_ids: selectedConversationIds.length ? selectedConversationIds : undefined,
    });
    setDirective(next);
    setThread((current) => {
      if (!current || current.thread_id !== next.thread_id) return next;
      return {
        ...current,
        ...next,
        chat_history: [...(current.chat_history || []), ...(next.chat_history || []).slice(-2)],
      };
    });
    setCommand('');
    requestKey.current = keyForRequest();
    await load();
  };

  const newConversation = () => {
    setThread(null);
    setDirective(null);
    setCommand('');
    requestKey.current = keyForRequest();
  };

  const restoreConversation = async (item: Directive) => {
    const rows = item.thread_id
      ? await csCommandApi.listDirectives({ thread_id: item.thread_id, page_size: 100 })
      : [item];
    const latest = rows[0] || item;
    const history: NonNullable<Directive['chat_history']> = [...rows].reverse().flatMap((row) => [
      { role: 'user' as const, content: row.input_text },
      {
        role: 'assistant' as const,
        content:
          row.plan.question ||
          row.plan.explanation ||
          row.chat_history?.slice(-1)[0]?.content ||
          '请核对这轮安排。',
      },
    ]);
    setThread({ ...latest, chat_history: history });
    setDirective(latest);
    setTab('console');
  };

  const manualDraft = useCallback(
    async (
      kind: 'incident' | 'knowledge',
      target?: Task,
      preset: Partial<DirectivePlan> = {},
    ) => {
      const value: DirectivePlan = target
        ? {
            ...target,
            action: 'update_task',
            task_id: target.id,
            expected_task_revision: target.revision,
          }
        : {
            action: kind === 'incident' ? 'create_incident' : 'create_knowledge',
            title: '',
            feature_key: '',
            scope:
              kind === 'incident'
                ? {
                    kind: 'products',
                    site_ids: [],
                    distributor_ids: [],
                    domains: [],
                    product_ids: [],
                  }
                : null,
            keywords: [],
            excluded_keywords: [],
            reply: '',
            fallback_reply: '',
            internal_note: '',
            estimated_recovery_at: null,
            review_at: null,
            expires_at: null,
            missing_fields: [],
            explanation: '手工完善草稿，不调用模型，也不会自动生效。',
            ...preset,
          };
      const next = await csCommandApi.createDirective({
        text: target
          ? `手工修改任务 #${target.id}`
          : `手工创建${kind === 'incident' ? '故障' : '知识'}草稿`,
        request_key: keyForRequest(),
        manual: true,
        plan: value,
      });
      setDirective(next);
      setTab('console');
      await load();
    },
    [load],
  );

  const saveDraft = async () => {
    if (!directive) throw new Error('没有待保存的草稿');
    const saved = await csCommandApi.updateDirective(
      directive.id,
      directive.revision,
      directive.plan,
    );
    setDirective(saved);
    return saved;
  };

  const applyDraft = async () => {
    const saved = await saveDraft();
    const result = await csCommandApi.applyDirective(saved.id, saved.revision);
    setDirective(result.directive);
    setThread((current) =>
      current
        ? { ...current, ...result.directive, chat_history: current.chat_history }
        : result.directive,
    );
    if (result.task) {
      if (canReadConversation) setDetail(await csCommandApi.getTask(result.task.id));
      setContextId(String(result.task.id));
      setTab('console');
      setNotice(
        result.task.status === 'draft'
          ? '任务草稿已保存。核对后点击“发布生效”，才会用于接待。'
          : '任务已按预览更新。',
      );
    } else if (result.batch) {
      if (canReadConversation) {
        setBatch(await csCommandApi.getBatch(result.batch.id));
        setTab('batches');
      } else {
        setNotice('批次已创建；需要“查看客服会话”权限才能查看处理进度。');
      }
    } else {
      setNotice('状态查询完成，没有修改任务或发送消息。');
    }
    await load();
  };

  const previewBatch = useCallback(
    async (task: Task, afterId?: number) => {
      const created = await csCommandApi.createBatch({
        task_id: task.id,
        task_revision: task.revision,
        conversation_ids:
          !afterId && selectedConversationIds.length ? selectedConversationIds : undefined,
        after_id: afterId,
      });
      setBatch(await csCommandApi.getBatch(created.id));
      setTab('batches');
      await load();
    },
    [selectedConversationIds, load],
  );

  const canBatchSend = can('customer_service.message.batch_send');

  const taskColumns = useMemo<ColumnDef<Task, unknown>[]>(
    () => [
      {
        id: 'title',
        header: '任务与答复内容',
        size: 360,
        cell: ({ row }) => {
          const task = row.original;
          return (
            <div className="min-w-0 space-y-1 py-0.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-mono text-xs text-[var(--a-fg-muted)]">#{task.id}</span>
                <span className="text-[13.5px] font-semibold text-[var(--a-fg)]">{task.title}</span>
              </div>
              <p className="text-xs text-[var(--a-fg-muted)]">
                {task.kind === 'incident' ? '临时故障' : '长期标准答复'} · 版本 {task.revision} ·{' '}
                {task.scope_label}
              </p>
              <p className="line-clamp-2 whitespace-pre-wrap text-xs text-[var(--a-fg)]">
                {task.reply}
              </p>
              {task.kind === 'incident' && (
                <p className="text-[11px] text-[var(--a-fg-subtle)]">
                  预计：{displayTime(task.estimated_recovery_at)} · 下次核实：
                  {displayTime(task.review_at)} · 话术到期：{displayTime(task.expires_at)}
                </p>
              )}
              {task.kind === 'knowledge' && (
                <p className="text-[11px] text-[var(--a-fg-subtle)]">
                  {task.status === 'draft'
                    ? '草稿尚未发布'
                    : task.knowledge_delivery === 'local'
                      ? '限定范围的本地标准答复，不上传共享知识库'
                      : '全站知识同步情况可在“知识审核”或版本详情中查看'}
                </p>
              )}
            </div>
          );
        },
      },
      {
        id: 'status',
        header: '状态',
        size: 112,
        cell: ({ row }) => (
          <Badge tone={tone(row.original.status)}>
            {statusLabels[row.original.status] || row.original.status}
          </Badge>
        ),
      },
      {
        id: 'actions',
        header: '操作',
        size: 132,
        meta: { align: 'right', stickyRight: true, disableHighlight: true, label: '操作' } as AdminColumnMeta,
        cell: ({ row }) => {
          const task = row.original;
          const transitions = task.available_actions || [];
          const primaryAction = transitions.includes('publish')
            ? 'publish'
            : transitions[0];
          const restTransitions = transitions.filter((a) => a !== primaryAction);
          const triggerTransition = (action: string) =>
            void run(async () => {
              const next = await csCommandApi.transitionTask(
                task.id,
                task.revision,
                action,
              );
              setDetail(await csCommandApi.getTask(next.id));
              await load();
              setNotice(
                action === 'publish'
                  ? '任务已发布，自动发送仍受全局开关和人工接管限制。'
                  : '任务状态已更新。',
              );
            });

          return (
            <RowActions
              menuAriaLabel={`任务 #${task.id} 更多操作`}
              primary={
                primaryAction
                  ? {
                      label: actionLabels[primaryAction] || primaryAction,
                      disabled: busy || !canTask(task),
                      onClick: () => triggerTransition(primaryAction),
                    }
                  : {
                      label: '版本记录',
                      disabled: busy,
                      onClick: () =>
                        void run(async () => {
                          setDetail(await csCommandApi.getTask(task.id));
                        }),
                    }
              }
              items={[
                ...restTransitions.map((action) => ({
                  key: `tr-${action}`,
                  label: actionLabels[action] || action,
                  disabled: busy || !canTask(task),
                  danger: action === 'retire',
                  onSelect: () => triggerTransition(action),
                })),
                {
                  key: 'edit',
                  label: '修改内容',
                  disabled:
                    busy || !canTask(task) || ['resolved', 'retired'].includes(task.status),
                  dividerBefore: restTransitions.length > 0,
                  onSelect: () => void run(() => manualDraft(task.kind, task)),
                },
                ...(primaryAction
                  ? [
                      {
                        key: 'versions',
                        label: '版本记录',
                        disabled: busy,
                        onSelect: () =>
                          void run(async () => {
                            setDetail(await csCommandApi.getTask(task.id));
                          }),
                      },
                    ]
                  : []),
                {
                  key: 'preview-batch',
                  label: '预览积压',
                  disabled:
                    busy ||
                    !canBatchSend ||
                    !canTask(task) ||
                    !['active', 'needs_review'].includes(task.status),
                  onSelect: () => void run(() => previewBatch(task)),
                },
              ]}
            />
          );
        },
      },
    ],
    [busy, canBatchSend, canTask, load, manualDraft, previewBatch, run],
  );

  const batchItemColumns = useMemo<ColumnDef<BatchItem, unknown>[]>(
    () => [
      {
        id: 'conversation_id',
        header: '会话',
        size: 110,
        cell: ({ row }) => (
          <span className="font-mono text-xs text-[var(--a-fg)]">
            #{row.original.conversation_id}
          </span>
        ),
      },
      {
        id: 'status',
        header: '状态',
        size: 100,
        cell: ({ row }) => (
          <Badge tone={tone(row.original.status)}>
            {statusLabels[row.original.status] || row.original.status}
          </Badge>
        ),
      },
      {
        id: 'reply',
        header: '回复 / 说明',
        size: 360,
        cell: ({ row }) => (
          <div className="space-y-0.5 text-xs">
            {row.original.reason && (
              <p className="text-[var(--a-fg-muted)]">
                {reasonLabels[row.original.reason] || '处理条件已变化，可查看会话的最新消息。'}
              </p>
            )}
            {row.original.reply && (
              <p className="whitespace-pre-wrap text-[var(--a-fg)]">{row.original.reply}</p>
            )}
          </div>
        ),
      },
      {
        id: 'attempts',
        header: '尝试 / 消息',
        size: 140,
        meta: { align: 'right' } as AdminColumnMeta,
        cell: ({ row }) => (
          <span className="text-xs tabular-nums text-[var(--a-fg-muted)]">
            {row.original.attempts} 次
            {row.original.message_id ? ` · #${row.original.message_id}` : ''}
          </span>
        ),
      },
    ],
    [],
  );

  const taskItems = [
    { id: 'none', name: '不关联已有任务' },
    ...tasks.map((task) => ({
      id: String(task.id),
      name: `#${task.id} ${task.title} · ${statusLabels[task.status] || task.status}`,
    })),
  ];

  if (loading && !settings && (canReadConfig || canReadConversation)) {
    return (
      <Card>
        <CardContent>
          <LoadingState label="正在加载客服指令台…" />
        </CardContent>
      </Card>
    );
  }

  const failedSections = Object.values(loadErrors);

  return (
    <div className="min-w-0 space-y-4">
      {Boolean(failedSections.length) && (
        <Alert tone="danger" title="部分指令台数据加载失败">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>{failedSections.join('、')}未能加载，请刷新后重试。</span>
            <Button
              size="xs"
              variant="secondary"
              disabled={loading || busy}
              onClick={() => void load()}
            >
              重新加载
            </Button>
          </div>
        </Alert>
      )}
      {!canReadConfig && (
        <Alert tone="warning" title="运行设置不可读">
          当前账号缺少“读取客服运行配置”权限；仍可使用已获授权的指令草稿操作。
        </Alert>
      )}
      {!canReadConversation && (
        <Alert tone="warning" title="任务和会话记录不可读">
          当前账号缺少“查看客服会话”权限；不能选择、查看或处理现有任务和批次。
        </Alert>
      )}
      {error && (
        <Alert tone="danger" title="指令台操作未完成">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>{error}</span>
            <Button
              size="xs"
              variant="secondary"
              disabled={loading || busy}
              onClick={() => {
                setError('');
                void load();
              }}
            >
              刷新状态
            </Button>
          </div>
        </Alert>
      )}
      {notice && <Alert tone="success" title={notice} />}
      {!installed && (
        <Alert tone="warning" title="请先安装指令台数据库迁移">
          现有人工客服继续可用。执行配套增量迁移并重启新版后端后，再配置此功能；不会自动修改数据库。
        </Alert>
      )}

      <div>
        <SegmentedControl
          ariaLabel="客服指令台功能"
          value={tab}
          onChange={setTab}
          items={[
            { key: 'console', label: '交代客服' },
            { key: 'tasks', label: '任务与进展', count: tasks.length || undefined },
            { key: 'batches', label: '积压接待', count: batches.length || undefined },
            { key: 'settings', label: '运行开关' },
          ]}
        />
      </div>

      {/* Sub-tab 1: 交代客服 */}
      {tab === 'console' && (
        <div className="space-y-4">
          <Card>
            <CardContent className="space-y-4 py-4">
              <div className="grid gap-4 lg:grid-cols-[232px_minmax(0,1fr)]">
                <div className="space-y-2 rounded-xl border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-2.5">
                  <div className="flex items-center justify-between">
                    <b className="text-xs font-semibold text-[var(--a-fg)]">交代记录</b>
                    <Button size="xs" variant="secondary" disabled={busy} onClick={newConversation}>
                      新对话
                    </Button>
                  </div>
                  <div className="max-h-96 space-y-1 overflow-y-auto">
                    {Array.from(
                      new Map(
                        [...directives]
                          .reverse()
                          .map((item) => [item.thread_id || `legacy-${item.id}`, item]),
                      ).values(),
                    )
                      .reverse()
                      .slice(0, 30)
                      .map((item) => (
                        <button
                          key={item.thread_id || item.id}
                          type="button"
                          disabled={busy}
                          onClick={() => void run(() => restoreConversation(item))}
                          className="w-full rounded-lg px-2 py-1.5 text-left text-xs text-[var(--a-fg)] transition-colors hover:bg-[var(--a-surface-hover)] disabled:opacity-50"
                        >
                          {item.chat_history?.find((turn) => turn.role === 'user')?.content?.slice(
                            0,
                            32,
                          ) || item.input_text.slice(0, 32)}
                        </button>
                      ))}
                    {!directives.length && canReadConversation && !loadErrors.directives && (
                      <p className="py-2 text-xs text-[var(--a-fg-subtle)]">
                        {loading ? '正在加载交代记录…' : '暂无交代记录。发送后会保存，可随时继续。'}
                      </p>
                    )}
                  </div>
                </div>

                <div className="min-w-0 space-y-4">
                  <div className="rounded-xl border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-3.5">
                    <p className="mb-3 text-xs text-[var(--a-fg-muted)]">
                      像交代真人客服一样说明事情，可以继续补充和纠正。所有变更仍需核对确认。
                    </p>
                    <div
                      className="max-h-80 min-h-36 space-y-3 overflow-y-auto"
                      aria-label="交代客服对话记录"
                    >
                      {(thread?.chat_history || []).map((turn, index) => (
                        <div
                          key={`${thread?.id}-${index}`}
                          className={`flex ${turn.role === 'user' ? 'justify-end' : 'justify-start'}`}
                        >
                          <div
                            className={`max-w-[90%] whitespace-pre-wrap rounded-2xl px-3.5 py-2 text-sm ${
                              turn.role === 'user'
                                ? 'bg-[var(--a-primary)] text-[var(--a-primary-fg)]'
                                : 'border border-[var(--a-border)] bg-[var(--a-surface)] text-[var(--a-fg)]'
                            }`}
                          >
                            <p className="mb-1 text-[11px] opacity-75">
                              {turn.role === 'user' ? '你的交代' : '客服助手'}
                            </p>
                            {turn.content}
                          </div>
                        </div>
                      ))}
                      {!thread && (
                        <p className="py-6 text-center text-sm text-[var(--a-fg-subtle)]">
                          先说要处理什么、适用于哪里；信息不足时助手会继续问你。
                        </p>
                      )}
                      {busy && (
                        <p role="status" className="text-sm text-[var(--a-fg-muted)]">
                          正在处理指令台操作…
                        </p>
                      )}
                    </div>
                  </div>

                  <div>
                    <FieldLabel htmlFor="cs-cmd-input">想让客服做什么</FieldLabel>
                    <Textarea
                      id="cs-cmd-input"
                      rows={3}
                      value={command}
                      disabled={busy || !canManage || !installed}
                      placeholder="例如：自营站的文件导出有故障，预计半天修复，期间只给问导出的用户解释正在处理，其他问题正常回答。"
                      onChange={(e) => {
                        const value = e.target.value;
                        if (value !== command) requestKey.current = keyForRequest();
                        setCommand(value);
                      }}
                      onKeyDown={(event) => {
                        if (
                          event.key === 'Enter' &&
                          !event.shiftKey &&
                          !event.nativeEvent.isComposing
                        ) {
                          event.preventDefault();
                          if (!busy && canManage && installed && command.trim())
                            void run(createDraft);
                        }
                      }}
                    />
                    <p className="mt-1 text-xs text-[var(--a-fg-subtle)]">
                      Enter 发送，Shift+Enter 换行；请勿填写密钥和密码。
                    </p>
                  </div>

                  <div className="max-w-lg">
                    <FieldLabel>这句话对应哪件事</FieldLabel>
                    <Select
                      value={contextId}
                      disabled={busy || !canReadConversation}
                      onValueChange={(value) => {
                        setContextId(value);
                        requestKey.current = keyForRequest();
                      }}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {taskItems.map((item) => (
                          <SelectItem key={item.id} value={item.id}>
                            {item.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <p className="mt-1 text-xs text-[var(--a-fg-subtle)]">
                      说“恢复了”“再延迟两小时”前先选任务；未选择且有多个可能对象时，系统会要求澄清。
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="primary"
                      loading={busy}
                      disabled={busy || !canManage || !installed || !command.trim()}
                      onClick={() => void run(createDraft)}
                    >
                      发送交代
                    </Button>
                    <Button
                      variant="secondary"
                      disabled={busy || !canManage || !installed}
                      onClick={() => void run(() => manualDraft('incident'))}
                    >
                      手工填写故障
                    </Button>
                    <Button
                      variant="warningSoft"
                      disabled={busy || !canManage || !installed}
                      onClick={() =>
                        void run(() =>
                          manualDraft('incident', undefined, {
                            reply:
                              '当前功能出现临时故障，工程师正在处理，请稍后再试；如急需可直接联系我们。',
                          }),
                        )
                      }
                    >
                      快速登记故障
                    </Button>
                    <Button
                      variant="secondary"
                      disabled={busy || !canManage || !installed}
                      onClick={() => void run(() => manualDraft('knowledge'))}
                    >
                      手工填写长期答复
                    </Button>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          {directive && (
            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-center gap-2">
                  <CardTitle>指令 #{directive.id}</CardTitle>
                  <Badge tone={tone(directive.status)}>
                    {statusLabels[directive.status] || directive.status}
                  </Badge>
                  <span className="text-xs text-[var(--a-fg-muted)]">
                    版本 {directive.revision}
                  </span>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <p className="whitespace-pre-wrap text-sm text-[var(--a-fg-muted)]">
                  {directive.input_text}
                </p>
                {directive.last_error && (
                  <Alert tone="warning" title="尚未解析完成，生效任务没有改变">
                    {directive.last_error}
                  </Alert>
                )}
                {plan?.explanation && (
                  <p className="text-sm text-[var(--a-fg)]">{plan.explanation}</p>
                )}
                {plan?.question && (
                  <Alert tone="warning" title="还需要确认">
                    {plan.question}
                  </Alert>
                )}
                {(plan?.missing_fields || []).length > 0 && (
                  <p className="text-sm text-[var(--a-warning)]">
                    解析时待补充：
                    {plan?.missing_fields?.map((field) => fields[field] || field).join('、')}
                    。填写后以服务端核对结果为准。
                  </p>
                )}

                <CollapsibleCard title="核对与调整具体安排" defaultOpen={hasTaskFields}>
                  <div className="space-y-3">
                    <div className="max-w-md">
                      <FieldLabel>准备执行什么</FieldLabel>
                      <Select
                        value={plan?.action || 'clarify'}
                        disabled={busy || directive.status !== 'draft' || !canManage}
                        onValueChange={(next) => {
                          changePlan(
                            next === 'create_incident' && scope?.kind !== 'products'
                              ? {
                                  action: next,
                                  scope: {
                                    kind: 'products',
                                    site_ids: [],
                                    distributor_ids: [],
                                    domains: [],
                                    product_ids: [],
                                  },
                                }
                              : { action: next },
                          );
                        }}
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {actions.map((item) => (
                            <SelectItem key={item.id} value={item.id}>
                              {item.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    {requiresTarget && (
                      <div className="max-w-lg">
                        <FieldLabel>对应任务</FieldLabel>
                        <Select
                          value={plan?.task_id ? String(plan.task_id) : ''}
                          disabled={busy || directive.status !== 'draft'}
                          onValueChange={(val) => {
                            const task = tasks.find((item) => String(item.id) === val);
                            if (task)
                              changePlan({
                                task_id: task.id,
                                expected_task_revision: task.revision,
                              });
                          }}
                        >
                          <SelectTrigger>
                            <SelectValue placeholder="请选择要修改或结束的任务" />
                          </SelectTrigger>
                          <SelectContent>
                            {tasks.map((item) => (
                              <SelectItem key={String(item.id)} value={String(item.id)}>
                                #{item.id} {item.title} · 版本 {item.revision}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    )}

                    {hasTaskFields && (
                      <>
                        <div className="grid gap-3 md:grid-cols-2">
                          <div>
                            <FieldLabel htmlFor="cs-cmd-title">内部任务名称（可留空）</FieldLabel>
                            <Input
                              id="cs-cmd-title"
                              placeholder="留空自动生成"
                              value={plan?.title || ''}
                              maxLength={255}
                              disabled={busy || directive.status !== 'draft'}
                              onChange={(e) => changePlan({ title: e.target.value })}
                            />
                          </div>
                          <div>
                            <FieldLabel htmlFor="cs-cmd-feature">对应功能（可留空）</FieldLabel>
                            <Input
                              id="cs-cmd-feature"
                              placeholder="默认 general"
                              value={plan?.feature_key || ''}
                              maxLength={128}
                              disabled={busy || directive.status !== 'draft'}
                              onChange={(e) => changePlan({ feature_key: e.target.value })}
                            />
                            <p className="mt-1 text-xs text-[var(--a-fg-subtle)]">
                              同一功能保持同一个名称，用于发现重复或矛盾话术。
                            </p>
                          </div>
                        </div>

                        {incidentScope ? (
                          <div className="space-y-1">
                            <MultiSelectBox
                              label="产品范围（必选，可多选）"
                              emptyText="暂无可选产品"
                              disabled={busy || directive.status !== 'draft'}
                              items={(options.products || []).map((item) => ({
                                id: item.id,
                                label: `${item.name}${item.id === 0 ? '（主站）' : ''}`,
                              }))}
                              selectedIds={scope?.product_ids || []}
                              onChange={(product_ids) =>
                                changeScope({ kind: 'products', product_ids })
                              }
                              description="故障话术只对所选产品的会话生效；不选不能发布。默认产品=主站与未分配产品的会话。"
                            />
                            {!(scope?.product_ids || []).length && (
                              <p className="text-xs text-[var(--a-warning)]">
                                请选择至少一个产品，故障不会默认全站。
                              </p>
                            )}
                          </div>
                        ) : (
                          <>
                            <div className="max-w-md">
                              <FieldLabel>适用范围</FieldLabel>
                              <Select
                                value={scope?.kind || ''}
                                disabled={busy || directive.status !== 'draft'}
                                onValueChange={(kind) => changeScope({ kind: kind as ScopeKind })}
                              >
                                <SelectTrigger>
                                  <SelectValue placeholder="必须明确选择，不会默认为全站" />
                                </SelectTrigger>
                                <SelectContent>
                                  {scopeKinds.map((item) => (
                                    <SelectItem key={item.id} value={item.id}>
                                      {item.name}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </div>

                            {scope?.kind === 'sites' && (
                              <MultiSelectBox
                                label="选择站点"
                                emptyText="暂无可选站点"
                                disabled={busy || directive.status !== 'draft'}
                                items={(options.sites || []).map((item) => ({
                                  id: item.id,
                                  label: `${item.name} · ${item.domains.join('、')}`,
                                }))}
                                selectedIds={scope.site_ids}
                                onChange={(site_ids) => changeScope({ site_ids })}
                              />
                            )}

                            {scope?.kind === 'distributors' && (
                              <MultiSelectBox
                                label="选择代理"
                                emptyText="暂无可选代理"
                                disabled={busy || directive.status !== 'draft'}
                                items={(options.distributors || []).map((item) => ({
                                  id: item.id,
                                  label: `${item.username} · #${item.id}`,
                                }))}
                                selectedIds={scope.distributor_ids}
                                onChange={(distributor_ids) => changeScope({ distributor_ids })}
                              />
                            )}

                            {scope?.kind === 'domains' && (
                              <div>
                                <FieldLabel htmlFor="cs-cmd-domains">指定域名</FieldLabel>
                                <Textarea
                                  id="cs-cmd-domains"
                                  value={scope.domains.join('\n')}
                                  disabled={busy || directive.status !== 'draft'}
                                  onChange={(e) =>
                                    changeScope({ domains: splitWords(e.target.value) })
                                  }
                                  rows={3}
                                />
                                <p className="mt-1 text-xs text-[var(--a-fg-subtle)]">
                                  每行一个域名。按实际消息来源核对，不接受用户自报站点。
                                </p>
                              </div>
                            )}
                          </>
                        )}

                        <div className="grid gap-3 md:grid-cols-2">
                          <div>
                            <FieldLabel htmlFor="cs-cmd-kw">相关功能关键词</FieldLabel>
                            <Input
                              id="cs-cmd-kw"
                              value={(plan?.keywords || []).join('，')}
                              disabled={busy || directive.status !== 'draft'}
                              onChange={(e) => changePlan({ keywords: splitWords(e.target.value) })}
                            />
                            <p className="mt-1 text-xs text-[var(--a-fg-subtle)]">
                              帮助识别话题，命中关键词不代表整段问题都属于故障。
                            </p>
                          </div>
                          <div>
                            <FieldLabel htmlFor="cs-cmd-exkw">排除词</FieldLabel>
                            <Input
                              id="cs-cmd-exkw"
                              value={(plan?.excluded_keywords || []).join('，')}
                              disabled={busy || directive.status !== 'draft'}
                              onChange={(e) =>
                                changePlan({ excluded_keywords: splitWords(e.target.value) })
                              }
                            />
                            <p className="mt-1 text-xs text-[var(--a-fg-subtle)]">
                              明确不应使用这份话术的问题。
                            </p>
                          </div>
                        </div>

                        <div>
                          <FieldLabel htmlFor="cs-cmd-reply">用户可以看到的标准答复</FieldLabel>
                          <Textarea
                            id="cs-cmd-reply"
                            rows={3}
                            value={plan?.reply || ''}
                            maxLength={8000}
                            disabled={busy || directive.status !== 'draft'}
                            onChange={(e) => changePlan({ reply: e.target.value })}
                          />
                          <p className="mt-1 text-xs text-[var(--a-fg-subtle)]">
                            只填写已经核实的事实。预计时间不能写成保证。
                          </p>
                        </div>

                        {(plan?.action === 'create_incident' ||
                          (plan?.action === 'update_task' &&
                            tasks.find((task) => task.id === plan.task_id)?.kind ===
                              'incident')) && (
                          <>
                            <div className="grid gap-3 md:grid-cols-3">
                              <div>
                                <FieldLabel htmlFor="cs-cmd-recovery">
                                  预计恢复（北京时间）
                                </FieldLabel>
                                <Input
                                  id="cs-cmd-recovery"
                                  type="datetime-local"
                                  aria-label="预计恢复（北京时间）"
                                  value={inputTime(plan?.estimated_recovery_at)}
                                  disabled={busy || directive.status !== 'draft'}
                                  onChange={(e) =>
                                    changePlan({
                                      estimated_recovery_at: transportTime(e.target.value),
                                    })
                                  }
                                />
                              </div>
                              <div>
                                <FieldLabel htmlFor="cs-cmd-review">下次核实（可留空）</FieldLabel>
                                <Input
                                  id="cs-cmd-review"
                                  type="datetime-local"
                                  aria-label="下次核实（可留空）"
                                  value={inputTime(plan?.review_at)}
                                  disabled={busy || directive.status !== 'draft'}
                                  onChange={(e) =>
                                    changePlan({ review_at: transportTime(e.target.value) })
                                  }
                                />
                                <p className="mt-1 text-xs text-[var(--a-fg-subtle)]">
                                  留空自动 30 分钟后核实
                                </p>
                              </div>
                              <div>
                                <FieldLabel htmlFor="cs-cmd-expires">
                                  旧话术到期（可留空）
                                </FieldLabel>
                                <Input
                                  id="cs-cmd-expires"
                                  type="datetime-local"
                                  aria-label="旧话术到期（可留空）"
                                  value={inputTime(plan?.expires_at)}
                                  disabled={busy || directive.status !== 'draft'}
                                  onChange={(e) =>
                                    changePlan({ expires_at: transportTime(e.target.value) })
                                  }
                                />
                                <p className="mt-1 text-xs text-[var(--a-fg-subtle)]">
                                  留空自动 2 小时后到期；到期只停止话术，不会宣称已恢复
                                </p>
                              </div>
                            </div>

                            <div>
                              <FieldLabel htmlFor="cs-cmd-fallback">
                                到点仍未确认恢复时怎么说
                              </FieldLabel>
                              <Textarea
                                id="cs-cmd-fallback"
                                value={plan?.fallback_reply || ''}
                                maxLength={2000}
                                rows={2}
                                disabled={busy || directive.status !== 'draft'}
                                onChange={(e) => changePlan({ fallback_reply: e.target.value })}
                              />
                              <p className="mt-1 text-xs text-[var(--a-fg-subtle)]">
                                留空则转人工。到期不会自动宣称恢复，也不会继续引用过时的预计时间。
                              </p>
                            </div>
                          </>
                        )}

                        <div>
                          <FieldLabel htmlFor="cs-cmd-note">内部备注（客户看不到）</FieldLabel>
                          <Textarea
                            id="cs-cmd-note"
                            value={plan?.internal_note || ''}
                            maxLength={4000}
                            rows={2}
                            disabled={busy || directive.status !== 'draft'}
                            onChange={(e) => changePlan({ internal_note: e.target.value })}
                          />
                        </div>
                      </>
                    )}
                  </div>
                </CollapsibleCard>

                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="secondary"
                    disabled={busy || !canManage || directive.status !== 'draft'}
                    onClick={() =>
                      void run(async () => {
                        await saveDraft();
                        setNotice('仅保存了草稿，任务尚未生效。');
                      })
                    }
                  >
                    仅保存草稿
                  </Button>
                  <Button
                    variant="primary"
                    disabled={
                      busy ||
                      !canManage ||
                      directive.status !== 'draft' ||
                      plan?.action === 'clarify' ||
                      (incidentScope && !(scope?.product_ids || []).length)
                    }
                    onClick={() => void run(applyDraft)}
                  >
                    {plan?.action?.startsWith('create_')
                      ? '确认保存为任务草稿'
                      : '确认执行已预览操作'}
                  </Button>
                </div>

                {directive.status === 'applied' && (
                  <p className="text-xs text-[var(--a-fg-muted)]">
                    这条指令已处理，不会重复执行。后续修改请生成新的草稿。
                  </p>
                )}
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {/* Sub-tab 2: 任务与进展 */}
      {tab === 'tasks' && (
        <div className="space-y-4">
          <Card>
            <CardContent className="space-y-3 py-4">
              <div className="flex flex-wrap items-end gap-3">
                <div className="w-44">
                  <FieldLabel>任务状态</FieldLabel>
                  <Select
                    value={taskStatus}
                    onValueChange={(value) => {
                      setTaskStatus(value);
                      setTaskPage(1);
                    }}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">全部状态</SelectItem>
                      {['draft', 'active', 'needs_review', 'paused', 'resolved', 'retired'].map(
                        (id) => (
                          <SelectItem key={id} value={id}>
                            {statusLabels[id]}
                          </SelectItem>
                        ),
                      )}
                    </SelectContent>
                  </Select>
                </div>
                <div className="w-44">
                  <FieldLabel>任务类型</FieldLabel>
                  <Select
                    value={taskKind}
                    onValueChange={(value) => {
                      setTaskKind(value);
                      setTaskPage(1);
                    }}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">全部任务</SelectItem>
                      <SelectItem value="incident">临时故障</SelectItem>
                      <SelectItem value="knowledge">长期标准答复</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <Button
                  variant="secondary"
                  loading={loading}
                  disabled={loading || busy || !canReadConversation}
                  onClick={() => void load()}
                >
                  刷新任务
                </Button>
              </div>
              <p className="text-xs text-[var(--a-fg-muted)]">
                结束故障只停止旧话术，不会自动关闭客户会话，也不会自动群发“已恢复”。
              </p>
            </CardContent>
          </Card>

          {canReadConversation && (
            <DataTable
              columns={taskColumns}
              data={tasks}
              loading={loading}
              heightMode="auto"
              maxHeight="520px"
              emptyTitle="当前筛选没有任务。可以先在“交代客服”里生成草稿。"
              storageKey="cs_command_tasks"
              getRowId={(r) => String(r.id)}
            />
          )}

          <div className="flex items-center justify-between gap-2">
            <Button
              size="xs"
              variant="secondary"
              disabled={taskPage === 1 || loading}
              onClick={() => setTaskPage(taskPage - 1)}
            >
              上一页
            </Button>
            <span className="text-xs tabular-nums text-[var(--a-fg-muted)]">第 {taskPage} 页</span>
            <Button
              size="xs"
              variant="secondary"
              disabled={tasks.length < 30 || loading}
              onClick={() => setTaskPage(taskPage + 1)}
            >
              下一页
            </Button>
          </div>

          {detail && (
            <Card>
              <CardHeader>
                <CardTitle>#{detail.id} 版本记录</CardTitle>
                <Button size="xs" variant="ghost" onClick={() => setDetail(null)}>
                  收起
                </Button>
              </CardHeader>
              <CardContent className="space-y-3">
                {detail.knowledge_status && (
                  <p className="text-sm text-[var(--a-fg)]">
                    共享知识库：{statusLabels[detail.knowledge_status] || detail.knowledge_status}
                    {detail.knowledge_error ? ` · ${detail.knowledge_error}` : ''}
                  </p>
                )}
                <div className="space-y-2">
                  {(detail.versions || []).map((version) => (
                    <CollapsibleCard
                      key={version.revision}
                      title={`版本 ${version.revision} · ${displayTime(version.created_at)}`}
                      badge={
                        <Badge tone={tone(String(version.payload?.status || ''))}>
                          {statusLabels[String(version.payload?.status)] ||
                            String(version.payload?.status || '')}
                        </Badge>
                      }
                    >
                      <p className="whitespace-pre-wrap text-sm text-[var(--a-fg)]">
                        {String(version.payload?.reply || '')}
                      </p>
                    </CollapsibleCard>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {/* Sub-tab 3: 积压接待 */}
      {tab === 'batches' && (
        <div className="space-y-4">
          <Alert tone="info" title="先固定范围，再确认处理">
            左侧已勾选 {selectedConversationIds.length} 个会话。未勾选时按任务范围预览当前待回复咨询；只处理确认时的固定消息，新增消息会跳过并重新交给客服。
          </Alert>

          {batch && (
            <Card>
              <CardHeader>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <CardTitle>批次 #{batch.id}</CardTitle>
                    <Badge tone={tone(batch.status)}>
                      {statusLabels[batch.status] || batch.status}
                    </Badge>
                  </div>
                  <CardDescription className="mt-1">
                    任务 #{batch.task_id} · 任务版本 {batch.task_revision} · 本轮消息截止 #
                    {batch.cutoff_message_id}
                  </CardDescription>
                </div>
                <div className="flex flex-wrap gap-2">
                  {(batchActions[batch.status] || []).map((action) => (
                    <Button
                      key={action}
                      size="xs"
                      variant={action === 'confirm' ? 'primary' : 'secondary'}
                      disabled={busy || !canBatchSend}
                      onClick={() =>
                        void run(async () => {
                          const next = await csCommandApi.actBatch(
                            batch.id,
                            batch.revision,
                            action,
                          );
                          setBatch(await csCommandApi.getBatch(next.id));
                        })
                      }
                    >
                      {actionLabels[action]}
                    </Button>
                  ))}
                  <Button
                    size="xs"
                    variant="ghost"
                    disabled={busy}
                    onClick={() =>
                      void run(async () => {
                        setBatch(await csCommandApi.getBatch(batch.id));
                      })
                    }
                  >
                    刷新进度
                  </Button>
                  {batch.summary?.has_more === true && (
                    <Button
                      size="xs"
                      variant="secondary"
                      disabled={busy || !canBatchSend}
                      onClick={() =>
                        void run(async () => {
                          const task = await csCommandApi.getTask(batch.task_id);
                          await previewBatch(task, Number(batch.summary?.next_cursor));
                        })
                      }
                    >
                      预览下一批
                    </Button>
                  )}
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                <p className="text-sm text-[var(--a-fg)]">
                  {Object.entries(batch.counts || {})
                    .map(([key, count]) => `${statusLabels[key] || key} ${count}`)
                    .join(' · ')}
                </p>
                <p className="text-xs text-[var(--a-fg-muted)]">
                  自动发送关闭时，本轮只生成待人工确认的回复。人工接管、任务变化或失效的会话会跳过。
                </p>
                <DataTable
                  columns={batchItemColumns}
                  data={batch.items || []}
                  heightMode="auto"
                  maxHeight="420px"
                  emptyTitle="本轮没有符合条件的待回复咨询，不会发送消息。"
                  storageKey="cs_command_batch_items"
                  getRowId={(r) => String(r.id)}
                />
              </CardContent>
            </Card>
          )}

          <CollapsibleCard
            title="最近的接待批次"
            badge={<Badge tone="neutral">{batches.length} 条</Badge>}
            defaultOpen={!batch}
          >
            <div className="flex flex-wrap gap-2">
              {batches.map((item) => (
                <Button
                  key={item.id}
                  size="xs"
                  variant="secondary"
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      setBatch(await csCommandApi.getBatch(item.id));
                    })
                  }
                >
                  #{item.id} · {statusLabels[item.status] || item.status}
                </Button>
              ))}
              {!batches.length && canReadConversation && !loadErrors.batches && (
                <p className="text-sm text-[var(--a-fg-muted)]">
                  {loading
                    ? '正在加载接待批次…'
                    : '尚未创建批次，请从任务列表点击“预览积压”。'}
                </p>
              )}
            </div>
          </CollapsibleCard>
        </div>
      )}

      {/* Sub-tab 4: 运行开关 */}
      {tab === 'settings' && (
        <div className="mx-auto w-full max-w-5xl space-y-4">
          {!canReadConfig ? (
            <Alert tone="warning" title="运行设置不可读">
              需要“读取客服运行配置”权限才能查看或修改任务接待开关。
            </Alert>
          ) : (
            settings && (
              <>
                <Alert
                  tone={settings.enabled ? 'warning' : 'info'}
                  title={settings.enabled ? '任务接待已开启' : '任务接待默认关闭'}
                >
                  指令解析和保存草稿不会开启自动接待。实际发送还需要原有 AI
                  代答开关、自动模式和这里的自动发送许可同时满足。
                </Alert>

                <Card>
                  <CardHeader>
                    <CardTitle>任务接待运行开关</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="grid gap-3 md:grid-cols-2">
                      <label className="flex cursor-pointer items-start justify-between gap-3 rounded-xl border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-3.5">
                        <div className="space-y-0.5">
                          <div className="text-sm font-medium text-[var(--a-fg)]">
                            启用已发布任务参与客服接待
                          </div>
                          <p className="text-xs text-[var(--a-fg-muted)]">
                            总开关，关闭后所有指令任务不参与对客接待。
                          </p>
                        </div>
                        <Switch
                          checked={settings.enabled}
                          disabled={busy || !canManage || !installed}
                          onCheckedChange={(enabled) =>
                            setSettings({
                              ...settings,
                              enabled,
                              auto_send: enabled ? settings.auto_send : false,
                            })
                          }
                        />
                      </label>

                      <label className="flex cursor-pointer items-start justify-between gap-3 rounded-xl border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-3.5">
                        <div className="space-y-0.5">
                          <div className="text-sm font-medium text-[var(--a-fg)]">
                            允许发送任务回复
                          </div>
                          <p className="text-xs text-[var(--a-fg-muted)]">
                            默认关闭；关闭时仅生成待人工确认的建议。
                          </p>
                        </div>
                        <Switch
                          checked={settings.auto_send}
                          disabled={busy || !canManage || !installed || !settings.enabled}
                          onCheckedChange={(auto_send) => setSettings({ ...settings, auto_send })}
                        />
                      </label>
                    </div>

                    <div className="grid gap-4 md:grid-cols-2">
                      <div>
                        <FieldLabel htmlFor="cs-cmd-max-calls">
                          每天最多调用指令 / 分类模型多少次
                        </FieldLabel>
                        <Input
                          id="cs-cmd-max-calls"
                          type="number"
                          min={1}
                          max={10000}
                          value={String(settings.max_daily_calls)}
                          disabled={busy || !canManage}
                          onChange={(e) => {
                            const value = Number(e.target.value);
                            setSettings({
                              ...settings,
                              max_daily_calls: Math.max(
                                1,
                                Math.trunc(Number.isFinite(value) ? value : 1),
                              ),
                            });
                          }}
                        />
                      </div>
                      <div>
                        <FieldLabel htmlFor="cs-cmd-max-batch">每轮最多处理多少个会话</FieldLabel>
                        <Input
                          id="cs-cmd-max-batch"
                          type="number"
                          min={1}
                          max={1000}
                          value={String(settings.max_batch_size)}
                          disabled={busy || !canManage}
                          onChange={(e) => {
                            const value = Number(e.target.value);
                            setSettings({
                              ...settings,
                              max_batch_size: Math.max(
                                1,
                                Math.trunc(Number.isFinite(value) ? value : 1),
                              ),
                            });
                          }}
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2 pt-1">
                      <Button
                        variant="primary"
                        disabled={busy || !canManage || !installed}
                        onClick={() =>
                          void run(async () => {
                            setSettings(await csCommandApi.saveSettings(settings));
                            setNotice('运行设置已保存。');
                          })
                        }
                      >
                        保存运行设置
                      </Button>
                      <Button
                        variant="dangerSoft"
                        disabled={busy || !canManage || !installed}
                        onClick={() =>
                          void run(async () => {
                            const current = await csCommandApi.getSettings();
                            setSettings(
                              await csCommandApi.saveSettings({
                                ...current,
                                enabled: false,
                                auto_send: false,
                              }),
                            );
                            setNotice('任务接待已停止，待发送结果会重新核验。');
                          })
                        }
                      >
                        立即停止任务接待
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              </>
            )
          )}
        </div>
      )}
    </div>
  );
};
