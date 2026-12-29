import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import { useAdminAuth } from '../../../../contexts/AdminAuthContext';
import api, {
  BatchAction,
  KnowledgeBackfillReport,
  KnowledgeSources,
  WorkbenchData,
  WorkbenchDetail,
  WorkbenchRow,
  WorkbenchTab,
} from '../../../../services/csKnowledgeApi';
import csProductApi, { CsProduct } from '../../../../services/csProductApi';
import {
  DataTable,
  ErrorState,
  LoadingState,
  SegmentedControl,
  type AdminColumnMeta,
} from '../../../components';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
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
import { date, errorText, KnowledgeReview, KnowledgeSettings, label } from './CsKnowledgeReview';
import CsPolicyRevisionDialog from './CsPolicyRevisionDialog';

type Props = {
  selectedConversationIds: number[];
  selectedProductId?: number;
  initialMessageId?: number | null;
  onOpenConversation?: (id: number) => void;
};
type Scope = Pick<Props, 'selectedConversationIds' | 'onOpenConversation'> & {
  pid: number;
  name: string;
  writable: boolean;
  sources?: KnowledgeSources;
};

const tabs: [WorkbenchTab, string][] = [
  ['decisions', '今日决策'],
  ['risks', '风险'],
  ['observing', '观察中'],
  ['library', '知识库'],
  ['archive', '归档'],
  ['activity', '全部动态'],
];

const empty: Record<WorkbenchTab, string> = {
  decisions: '今天没有需要人工决策的知识。低频咨询会继续观察。',
  eligible: '暂无满足决策条件的知识。',
  risks: '暂无需核查的风险或同步异常。',
  observing: '暂无观察中的问题。',
  library: '尚无生效知识。',
  archive: '暂无归档或屏蔽的知识。',
  activity: '暂无知识动态。',
};

const batches: Record<BatchAction, string> = {
  approve: '批准',
  reject: '拒绝答案',
  retry: '重试同步',
  merge: '合并',
};

function Choice({
  title,
  value,
  options,
  onChange,
  className = 'w-40',
}: {
  title: string;
  value: string;
  options: [string, string][];
  onChange: (value: string) => void;
  className?: string;
}) {
  return (
    <div className={className}>
      <FieldLabel>{title}</FieldLabel>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map(([key, optionText]) => (
            <SelectItem key={key} value={key}>
              {optionText}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

const initialFilters = { query: '', min_frequency: '', source: '' };

type Tool = 'new' | 'policy' | 'settings' | 'mine' | 'backfill' | 'batch';

function ProductWorkbench({
  pid,
  name,
  writable,
  selectedConversationIds,
  onOpenConversation,
  sources,
}: Scope) {
  const [tab, setTab] = useState<WorkbenchTab>('decisions');
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(20);
  const [input, setInput] = useState(initialFilters);
  const [filters, setFilters] = useState(initialFilters);
  const [data, setData] = useState<WorkbenchData>();
  const [total, setTotal] = useState(0);
  const [epoch, setEpoch] = useState(0);
  const [error, setError] = useState('');
  const [listError, setListError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [detail, setDetail] = useState<WorkbenchDetail>();
  const [selected, setSelected] = useState<number[]>([]);
  const [batch, setBatch] = useState<BatchAction>('reject');
  const [target, setTarget] = useState(0);
  const [tool, setTool] = useState<Tool>();
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const [backfill, setBackfill] = useState<KnowledgeBackfillReport>();
  const [jobs, setJobs] = useState<Awaited<ReturnType<typeof api.jobs>>['data']['jobs']>([]);

  const refresh = useCallback(() => setEpoch((value) => value + 1), []);

  useEffect(() => {
    let ignore = false;
    setData(undefined);
    setListError('');
    setSelected([]);
    api
      .workbench({
        product_id: pid,
        tab,
        query: filters.query || undefined,
        min_frequency: filters.min_frequency || undefined,
        source: filters.source || undefined,
        current_page: page,
        page_size: size,
      })
      .then((result) => {
        if (ignore) return;
        const count = result.total ?? result.data.rows.length;
        if (page > 1 && count <= (page - 1) * size) {
          setPage(Math.max(1, Math.ceil(count / size)));
          return;
        }
        setData(result.data);
        setTotal(count);
      })
      .catch((e) => {
        if (!ignore) setListError(errorText(e));
      });
    return () => {
      ignore = true;
    };
  }, [pid, tab, filters, page, size, epoch]);

  const run = useCallback(
    async (work: () => Promise<void>) => {
      if (busy) return;
      setBusy(true);
      setError('');
      setNotice('');
      try {
        await work();
      } catch (e) {
        setError(errorText(e));
      } finally {
        setBusy(false);
      }
    },
    [busy],
  );

  const open = useCallback(
    (id: number) => run(async () => setDetail((await api.detail(pid, id)).data)),
    [pid, run],
  );

  const nextId =
    detail && data?.rows.find((_, index, list) => list[index - 1]?.id === detail.row.id)?.id;
  const done = (message: string) => {
    setTool(undefined);
    setDetail(undefined);
    setNotice(message);
    refresh();
  };
  const choose = (key: WorkbenchTab) => {
    setTab(key);
    setPage(1);
    setNotice('');
  };
  const loadJobs = async () => setJobs((await api.jobs(pid)).data.jobs);
  const show = (value: Tool) =>
    run(async () => {
      if (value === 'mine') await loadJobs();
      if (value === 'backfill') setBackfill((await api.backfill(pid)).data);
      if (value === 'new') {
        setQuestion('');
        setAnswer('');
      }
      setTool(value);
    });

  const rows = useMemo(() => data?.rows || [], [data?.rows]);
  const manage = writable && Boolean(data?.ready);
  const selectable = useMemo(
    () =>
      rows.filter(
        (r) =>
          !r.command &&
          !['queued', 'indexing'].includes(r.publication_status || '') &&
          !r.blocked &&
          (['pending', 'needs_answer', 'error'].includes(r.status) ||
            r.publication_status === 'error'),
      ),
    [rows],
  );
  const selectableIds = useMemo(() => new Set(selectable.map((r) => r.id)), [selectable]);
  const checked = useMemo(
    () => selectable.filter((r) => selected.includes(r.id)),
    [selectable, selected],
  );
  const mergeTarget = rows.find((r) => r.id === target);

  const submit = () =>
    run(async () => {
      if (tool === 'new') {
        const result = await api.add(pid, question.trim(), answer.trim());
        done(`已保存知识 #${result.data.id}，尚未发布。`);
        setDetail((await api.detail(pid, result.data.id)).data);
      } else if (tool === 'mine') {
        const result = await api.mine(
          pid,
          selectedConversationIds.length ? selectedConversationIds : undefined,
        );
        done(`已加入 ${result.data.job.limit} 个已结束会话。学习结果先进入观察，不直接生效。`);
      } else if (tool === 'backfill' && backfill) {
        const result = await api.backfill(pid, backfill.token);
        done(`已合并 ${result.data.merged} 条，归档 ${result.data.archived} 条。`);
      } else if (tool === 'batch') {
        const { data: result } = await api.batch(
          pid,
          batch,
          checked,
          batch === 'merge' ? mergeTarget : undefined,
        );
        done(
          `已完成 ${result.succeeded} 条，失败 ${result.failed} 条。${result.results
            .filter((i) => i.error)
            .map((i) => `#${i.id} ${i.error}`)
            .join('；')}`,
        );
      }
    });

  const filtered = Boolean(filters.query || filters.source || filters.min_frequency);
  const metrics = data?.metrics;
  const daily = tab === 'decisions' || tab === 'eligible';

  const columns = useMemo<ColumnDef<WorkbenchRow, unknown>[]>(() => {
    const base: ColumnDef<WorkbenchRow, unknown>[] = [];
    if (manage && selectable.length > 0) {
      base.push({
        id: 'select',
        size: 42,
        enableResizing: false,
        meta: { align: 'center', stickyLeft: true, label: '选择' } as AdminColumnMeta,
        header: () => (
          <div className="flex items-center justify-center">
            <Checkbox
              aria-label="全选本页候选"
              checked={
                checked.length === selectable.length
                  ? true
                  : checked.length > 0
                    ? 'indeterminate'
                    : false
              }
              className="data-[state=indeterminate]:border-[var(--a-primary)] data-[state=indeterminate]:bg-[var(--a-primary)]"
              onCheckedChange={(all) =>
                setSelected(all === true ? selectable.map((r) => r.id) : [])
              }
            />
          </div>
        ),
        cell: ({ row }) =>
          selectableIds.has(row.original.id) ? (
            <div className="flex items-center justify-center" onClick={(e) => e.stopPropagation()}>
              <Checkbox
                aria-label={`选择知识 ${row.original.id}`}
                checked={selected.includes(row.original.id)}
                onCheckedChange={(v) =>
                  setSelected((ids) =>
                    v === true
                      ? [...ids, row.original.id]
                      : ids.filter((i) => i !== row.original.id),
                  )
                }
              />
            </div>
          ) : null,
      });
    }

    base.push(
      {
        id: 'question',
        header: '标准问题与摘要',
        size: 380,
        cell: ({ row }) => {
          const r = row.original;
          return (
            <div className="min-w-0 space-y-1 py-0.5">
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--a-fg-muted)]">
                <span className="font-mono">#{r.id}</span>
                <span>· {r.category}</span>
                {tab === 'activity' && (
                  <span>
                    · {label(r.last_event)} · {date(r.updated_at)}
                  </span>
                )}
              </div>
              <div className="break-words text-[13.5px] font-semibold text-[var(--a-fg)]">
                {r.question}
              </div>
              {r.answer && (
                <p className="line-clamp-2 whitespace-pre-wrap break-words text-xs text-[var(--a-fg-muted)]">
                  {r.answer}
                </p>
              )}
              <p className="text-xs text-[var(--a-fg)]">
                {r.reason}
                {r.snoozed_until && ` · 至 ${date(r.snoozed_until)}`}
              </p>
              {r.last_error && (
                <p className="break-words text-xs text-[var(--a-danger)]">{r.last_error}</p>
              )}
            </div>
          );
        },
      },
      {
        id: 'status',
        header: '状态与风险',
        size: 170,
        cell: ({ row }) => {
          const r = row.original;
          return (
            <div className="flex flex-col items-start gap-1">
              <div className="flex flex-wrap items-center gap-1">
                {r.task && <Badge tone="primary">{label(r.task)}</Badge>}
                {r.risk !== 'normal' && <Badge tone="warning">{label(r.risk)}</Badge>}
              </div>
              <span className="text-xs text-[var(--a-fg-muted)]">
                {r.blocked ? `已屏蔽 · 命中 ${r.block_hits} 次` : label(r.status)}
                {r.publication_status && r.publication_status !== r.status
                  ? ` · ${label(r.publication_status)}`
                  : ''}
              </span>
              {r.conflict_kind && (
                <span className="text-[11px] text-[var(--a-warning)]">{label(r.conflict_kind)}</span>
              )}
            </div>
          );
        },
      },
      {
        id: 'stats',
        header: '证据统计',
        size: 210,
        cell: ({ row }) => {
          const r = row.original;
          return (
            <div className="space-y-0.5 text-xs tabular-nums text-[var(--a-fg-muted)]">
              <div>
                14 天 {r.stats.u14} 人 / {r.stats.d14} 天 · 30 天 {r.stats.consultations} 次
              </div>
              <div>
                转人工 {r.stats.handoffs} · 纠正 {r.stats.edits} · 负反馈 {r.stats.negative}
              </div>
              <div className="text-[var(--a-fg-subtle)]">{r.answer_variant_count} 种答案</div>
            </div>
          );
        },
      },
      {
        id: 'score',
        header: '优先级',
        size: 84,
        meta: { align: 'right' } as AdminColumnMeta,
        cell: ({ row }) => (
          <span className="text-xs font-semibold tabular-nums text-[var(--a-fg)]">
            {row.original.score}
          </span>
        ),
      },
      {
        id: 'actions',
        header: '操作',
        size: 112,
        meta: { align: 'right', stickyRight: true, disableHighlight: true } as AdminColumnMeta,
        cell: ({ row }) => {
          const r = row.original;
          return (
            <Button
              size="xs"
              variant={daily ? 'primary' : 'secondary'}
              disabled={busy}
              onClick={() => void open(r.id)}
            >
              {manage && r.task ? '核对处理' : '查看详情'}
            </Button>
          );
        },
      },
    );

    return base;
  }, [manage, selectable, selectableIds, checked.length, selected, tab, daily, busy, open]);

  return (
    <div className="space-y-4">
      {/* Status & Actions Card */}
      <Card>
        <CardContent className="space-y-4 py-4">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              {data?.ready && (
                <Badge tone={data.settings.active ? 'success' : 'neutral'}>
                  {data.settings.active ? '治理已启用' : '影子模式'} · 自动发布
                  {data.settings.auto_publish ? '开' : '关'}
                </Badge>
              )}
              {metrics && (
                <span className="text-xs text-[var(--a-fg-muted)]">
                  近 7 天自动处理 {metrics.auto_7d} · 同步异常 {metrics.sync_errors}
                </span>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              {manage && (
                <>
                  <Button
                    size="xs"
                    variant="secondary"
                    disabled={busy}
                    onClick={() => void show('new')}
                  >
                    新增知识
                  </Button>
                  <Button
                    size="xs"
                    variant="secondary"
                    disabled={busy}
                    onClick={() => void show('policy')}
                  >
                    修订口径
                  </Button>
                  <Button
                    size="xs"
                    variant="secondary"
                    disabled={busy}
                    onClick={() => void show('mine')}
                  >
                    历史学习
                  </Button>
                  <Button
                    size="xs"
                    variant="secondary"
                    disabled={busy}
                    onClick={() => void show('backfill')}
                  >
                    整理重复项
                  </Button>
                  <Button
                    size="xs"
                    variant={data?.settings.active ? 'secondary' : 'primary'}
                    disabled={busy}
                    onClick={() => void show('settings')}
                  >
                    {data?.settings.active ? '治理设置' : '预览与启用'}
                  </Button>
                </>
              )}
              <Button
                size="xs"
                variant="ghost"
                disabled={busy || (!data && !listError)}
                onClick={refresh}
              >
                刷新知识列表
              </Button>
            </div>
          </div>

          {/* Segmented Control for 6 Knowledge Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--a-border)] pt-3">
            <SegmentedControl
              ariaLabel="知识栏目"
              value={daily ? 'decisions' : tab}
              onChange={(key) => choose(key as WorkbenchTab)}
              items={tabs.map(([key, title]) => ({
                key,
                label: title,
                count: metrics ? metrics[key] : undefined,
              }))}
            />
            {daily && data?.ready && (
              <Button
                size="xs"
                variant="ghost"
                onClick={() => choose(tab === 'eligible' ? 'decisions' : 'eligible')}
              >
                {tab === 'eligible' ? '返回今日决策' : `全部达标 ${metrics?.eligible ?? 0}`}
              </Button>
            )}
          </div>

          {/* Filter Form */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setFilters({ ...input, query: input.query.trim() });
              setPage(1);
            }}
          >
            <div className="flex flex-wrap items-end gap-3">
              <div className="min-w-48 flex-1">
                <FieldLabel htmlFor="kb-ws-query">搜索知识</FieldLabel>
                <Input
                  id="kb-ws-query"
                  placeholder="问题、答案或知识 ID"
                  maxLength={200}
                  value={input.query}
                  onChange={(e) => setInput({ ...input, query: e.target.value })}
                />
              </div>
              <Choice
                title="知识来源"
                value={input.source || 'all'}
                onChange={(source) =>
                  setInput({ ...input, source: source === 'all' ? '' : source })
                }
                options={['all', 'manual', 'history', 'miss', 'draft_edited', 'incident'].map(
                  (s) => [s, s === 'all' ? '所有来源' : label(s)],
                )}
              />
              <div className="w-32">
                <FieldLabel htmlFor="kb-ws-min-freq">最少记录次数</FieldLabel>
                <Input
                  id="kb-ws-min-freq"
                  type="number"
                  min={1}
                  value={input.min_frequency}
                  onChange={(e) => setInput({ ...input, min_frequency: e.target.value })}
                />
              </div>
              <Button size="sm" type="submit" variant="primary">
                筛选
              </Button>
              {filtered && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setInput(initialFilters);
                    setFilters(initialFilters);
                    setPage(1);
                  }}
                >
                  清空
                </Button>
              )}
            </div>
          </form>
        </CardContent>
      </Card>

      {sources && (
        <Card>
          <CardHeader>
            <CardTitle>答复 #{sources.message_id} · 知识溯源</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <p className="whitespace-pre-wrap break-words text-[var(--a-fg)]">{sources.answer}</p>
            <div className="space-y-2">
              {sources.citations.map((c, i) => (
                <CollapsibleCard
                  key={i}
                  title={c.document_name || c.document_id || '引用片段'}
                >
                  <p className="whitespace-pre-wrap break-words text-xs text-[var(--a-fg)]">
                    {c.content}
                  </p>
                </CollapsibleCard>
              ))}
            </div>
            {!sources.citations.length && (
              <p className="text-xs text-[var(--a-fg-muted)]">该答复没有引用记录。</p>
            )}
            {sources.candidate_ids.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {sources.candidate_ids.map((id) => (
                  <Button
                    key={id}
                    size="xs"
                    variant="secondary"
                    disabled={!data?.ready || busy}
                    onClick={() => void open(id)}
                  >
                    查看知识 #{id}
                  </Button>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {listError && <ErrorState message={listError} onRetry={refresh} />}
      {error && !tool && (
        <Alert tone="danger" title="知识操作未完成">
          {error}
        </Alert>
      )}
      {notice && <Alert tone="info" title={notice} />}
      {data && !data.ready && (
        <Alert tone="warning" title="知识治理表尚未迁移">
          工作台暂不可用，现有知识不受影响。请先完成数据库迁移。
        </Alert>
      )}
      {data?.ready && !data.settings.active && (
        <Alert tone="info" title="当前处于影子模式">
          当前仅预估分流，不执行自动治理。
          {manage ? '请先预览历史证据，再决定是否启用。' : '请联系有知识管理权限的管理员启用。'}
        </Alert>
      )}

      {daily && data?.ready && (
        <p className="px-1 text-xs text-[var(--a-fg-muted)]">
          {tab === 'eligible'
            ? '所有达到决策门槛的知识，不受每日推荐数量限制。'
            : '只推荐多人反复咨询、影响较大且需要纠正或补充的知识。'}
        </p>
      )}

      {busy && !tool && <LoadingState label="正在处理知识操作…" />}

      {(!data || data.ready) && (
        <DataTable
          columns={columns}
          data={rows}
          loading={!data && !listError}
          heightMode="auto"
          maxHeight="560px"
          emptyTitle={filtered ? '当前栏目没有符合筛选条件的知识。' : empty[tab]}
          highlightQuery={filters.query}
          page={page}
          pageSize={size}
          total={total}
          onPageChange={setPage}
          onPageSizeChange={(next) => {
            setSize(next);
            setPage(1);
          }}
          storageKey={`cs_kb_workbench_${tab}`}
          getRowId={(r) => String(r.id)}
          toolbarStart={
            manage && checked.length > 0 ? (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium text-[var(--a-fg)]">
                  已选 {checked.length} 条候选
                </span>
                {(Object.keys(batches) as BatchAction[]).map((action) => (
                  <Button
                    key={action}
                    size="xs"
                    variant="secondary"
                    disabled={busy}
                    onClick={() => {
                      setBatch(action);
                      setTarget(0);
                      void show('batch');
                    }}
                  >
                    {batches[action]}
                  </Button>
                ))}
                <Button size="xs" variant="ghost" onClick={() => setSelected([])}>
                  取消选择
                </Button>
              </div>
            ) : undefined
          }
        />
      )}

      {detail && data?.ready && (
        <KnowledgeReview
          key={detail.row.id}
          detail={detail}
          data={data}
          canManage={manage}
          hasNext={Boolean(nextId)}
          onOpenConversation={onOpenConversation}
          onClose={() => setDetail(undefined)}
          onDone={(next) => {
            done('已记录处理结果。');
            if (next && nextId) void open(nextId);
          }}
        />
      )}

      {writable && tool === 'policy' && (
        <CsPolicyRevisionDialog
          productId={pid}
          productName={name}
          onClose={() => setTool(undefined)}
          onChanged={refresh}
        />
      )}

      {manage && tool === 'settings' && data && (
        <KnowledgeSettings
          data={data}
          productName={name}
          onClose={() => setTool(undefined)}
          onSaved={() => done('治理设置已更新。')}
        />
      )}

      {tool && tool !== 'policy' && tool !== 'settings' && (
        <Dialog open onOpenChange={(isOpen) => !isOpen && !busy && setTool(undefined)}>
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
              <DialogTitle>
                {
                  {
                    new: '新增知识',
                    mine: '历史学习',
                    backfill: '整理重复项',
                    batch: `批量${batches[batch]}`,
                  }[tool]
                }{' '}
                · {name}
              </DialogTitle>
            </DialogHeader>
            <DialogBody className="space-y-3">
              {error && (
                <Alert tone="danger" title="知识操作未完成">
                  {error}
                </Alert>
              )}

              {tool === 'new' && (
                <>
                  <div>
                    <FieldLabel htmlFor="kb-new-question">标准问题</FieldLabel>
                    <Input
                      id="kb-new-question"
                      maxLength={2000}
                      value={question}
                      onChange={(e) => setQuestion(e.target.value)}
                      disabled={busy}
                    />
                  </div>
                  <div>
                    <FieldLabel htmlFor="kb-new-answer">完整答复</FieldLabel>
                    <Textarea
                      id="kb-new-answer"
                      rows={5}
                      maxLength={8000}
                      value={answer}
                      onChange={(e) => setAnswer(e.target.value)}
                      disabled={busy}
                    />
                  </div>
                  <p className="text-xs text-[var(--a-fg-muted)]">
                    保存为候选后再核对适用条件及发布内容。
                  </p>
                </>
              )}

              {tool === 'mine' && (
                <>
                  <p className="text-sm text-[var(--a-fg)]">
                    仅学习本产品
                    {selectedConversationIds.length
                      ? `已选的 ${selectedConversationIds.length} 个会话中`
                      : ''}
                    已结束的会话，每次最多 100 条。
                  </p>
                  <div>
                    <Button
                      size="xs"
                      variant="secondary"
                      disabled={busy}
                      onClick={() => void run(loadJobs)}
                    >
                      刷新进度
                    </Button>
                  </div>
                  {!jobs.length && !busy && !error && (
                    <p className="text-sm text-[var(--a-fg-muted)]">暂无历史学习任务。</p>
                  )}
                  <div className="space-y-1.5">
                    {jobs.map((j) => (
                      <p key={j.id} className="text-xs text-[var(--a-fg)]">
                        {date(j.created_at)} · {j.status === 'done' ? '完成' : label(j.status)} ·{' '}
                        {j.processed}/{j.limit} · {j.candidates} 条候选 {j.error}
                      </p>
                    ))}
                  </div>
                </>
              )}

              {tool === 'backfill' && backfill && (
                <>
                  <p className="text-sm text-[var(--a-fg)]">
                    扫描 {backfill.scanned} 条，可合并 {backfill.merged} 条，存在差异{' '}
                    {backfill.conflicts} 条，归档 {backfill.archived} 条。
                  </p>
                  {backfill.examples.map((item) => (
                    <div
                      key={item.target_id}
                      className="border-t border-[var(--a-border)] pt-2 text-sm text-[var(--a-fg)]"
                    >
                      <b>
                        #{item.target_id} {item.target_question}
                      </b>
                      {item.absorbed.map((c) => (
                        <p key={c.id} className="text-[var(--a-fg-muted)]">
                          ← #{c.id} {c.question}
                        </p>
                      ))}
                    </div>
                  ))}
                  <Alert
                    tone="warning"
                    title="确认后改写所预览的记录，保留来源及处理记录，不会自动屏蔽问法。"
                  />
                </>
              )}

              {tool === 'batch' && (
                <>
                  <Alert
                    tone="warning"
                    title={`请逐条核对所选 ${checked.length} 条知识${batch === 'reject' ? '，只拒绝答案，不屏蔽问法' : ''}`}
                  />
                  {checked.map((r) => (
                    <div
                      className="border-b border-[var(--a-border)] py-2 text-sm text-[var(--a-fg)]"
                      key={r.id}
                    >
                      <b>
                        #{r.id} {r.question}
                      </b>
                      <p className="mt-0.5 whitespace-pre-wrap break-words text-[var(--a-fg-muted)]">
                        {r.answer}
                      </p>
                    </div>
                  ))}
                  {batch === 'merge' && (
                    <Choice
                      title="选择合并目标"
                      className="w-full"
                      value={String(target)}
                      onChange={(id) => setTarget(Number(id))}
                      options={[
                        ['0', '选择本页未勾选的目标'],
                        ...rows
                          .filter(
                            (r) =>
                              !selected.includes(r.id) &&
                              !r.blocked &&
                              !r.command &&
                              ['pending', 'synced'].includes(r.status),
                          )
                          .map((r): [string, string] => [String(r.id), `#${r.id} ${r.question}`]),
                      ]}
                    />
                  )}
                </>
              )}
            </DialogBody>
            <DialogFooter>
              <Button variant="ghost" disabled={busy} onClick={() => setTool(undefined)}>
                取消
              </Button>
              <Button
                variant="primary"
                loading={busy}
                disabled={
                  busy ||
                  !manage ||
                  (tool === 'new' && (!question.trim() || !answer.trim())) ||
                  (tool === 'batch' && (!checked.length || (batch === 'merge' && !mergeTarget))) ||
                  (tool === 'backfill' && !backfill?.token)
                }
                onClick={() => void submit()}
              >
                {tool === 'new' ? '保存并核对' : tool === 'mine' ? '开始学习' : '确认执行'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

export const CsKnowledgeWorkspace: React.FC<Props> = ({
  selectedProductId,
  initialMessageId,
  ...props
}) => {
  const { can } = useAdminAuth();
  const [products, setProducts] = useState<CsProduct[]>([]);
  const [pid, setPid] = useState(selectedProductId ?? 0);
  const [sources, setSources] = useState<KnowledgeSources>();
  const [warning, setWarning] = useState('');

  useEffect(() => {
    let ignore = false;
    csProductApi
      .list()
      .then((result) => {
        if (!ignore) setProducts(result.data);
      })
      .catch((e) => {
        if (!ignore) setWarning(errorText(e));
      });
    return () => {
      ignore = true;
    };
  }, []);

  useEffect(() => {
    let ignore = false;
    setPid(selectedProductId ?? 0);
    setSources(undefined);
    if (initialMessageId) {
      api
        .messageSources(initialMessageId)
        .then(({ data }) => {
          if (!ignore) {
            setPid(data.product_id);
            setSources(data);
          }
        })
        .catch((e) => {
          if (!ignore) setWarning(errorText(e));
        });
    }
    return () => {
      ignore = true;
    };
  }, [selectedProductId, initialMessageId]);

  const product = products.find((p) => p.id === pid);
  const name = product?.name || (pid ? `产品 #${pid}` : '默认产品');

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h3 className="text-[15px] font-semibold text-[var(--a-fg)]">产品知识库 · {name}</h3>
          <p className="mt-0.5 text-xs text-[var(--a-fg-muted)]">
            按产品隔离知识治理阈值、自动发布策略与审核队列
          </p>
        </div>
        <Choice
          title="当前知识产品"
          className="w-56"
          value={String(pid)}
          onChange={(value) => {
            setPid(Number(value));
            setSources(undefined);
          }}
          options={[
            ...(!products.some((p) => !p.id) ? ([['0', '默认产品']] as [string, string][]) : []),
            ...(pid && !product ? ([[String(pid), name]] as [string, string][]) : []),
            ...products.map((p): [string, string] => [
              String(p.id),
              p.name + (p.status === 'disabled' ? '（停用）' : ''),
            ]),
          ]}
        />
      </div>

      {warning && <Alert tone="warning" title={warning} />}

      <ProductWorkbench
        key={pid}
        pid={pid}
        name={name}
        writable={can('customer_service.knowledge.manage') && (!pid || product?.status === 'active')}
        sources={sources}
        {...props}
      />
    </section>
  );
};

export default CsKnowledgeWorkspace;
