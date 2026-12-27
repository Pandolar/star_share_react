import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Button, Checkbox, Chip, Input, Modal, ModalBody, ModalContent, ModalFooter, ModalHeader, Pagination, Select, SelectItem, Spinner, Textarea } from '@heroui/react';
import api, { BatchAction, KnowledgeBackfillReport, KnowledgeSources, WorkbenchData, WorkbenchDetail, WorkbenchTab } from '../../services/csKnowledgeApi';
import csProductApi, { CsProduct } from '../../services/csProductApi';
import { useAdminAuth } from '../../contexts/AdminAuthContext';
import CsPolicyRevisionDialog from './CsPolicyRevisionDialog';
import { date, errorText, KnowledgeReview, KnowledgeSettings, label } from './CsKnowledgeReview';

type Props = { selectedConversationIds: number[]; selectedProductId?: number; initialMessageId?: number | null; onOpenConversation?: (id: number) => void };
type Scope = Pick<Props, 'selectedConversationIds' | 'onOpenConversation'> & { pid: number; name: string; writable: boolean; sources?: KnowledgeSources };
const tabs: [WorkbenchTab, string][] = [['decisions','今日决策'], ['risks','风险'], ['observing','观察中'], ['library','知识库'], ['archive','归档'], ['activity','全部动态']];
const empty: Record<WorkbenchTab, string> = {
  decisions: '今天没有需要人工决策的知识。低频咨询会继续观察。', eligible: '暂无满足决策条件的知识。', risks: '暂无需核查的风险或同步异常。',
  observing: '暂无观察中的问题。', library: '尚无生效知识。', archive: '暂无归档或屏蔽的知识。', activity: '暂无知识动态。',
};
const batches: Record<BatchAction, string> = { approve: '批准', reject: '拒绝答案', retry: '重试同步', merge: '合并' };
function Choice({ title, value, options, onChange, className = 'w-40' }: {
  title: string; value: string; options: [string, string][]; onChange: (value: string) => void; className?: string;
}) {
  return <Select size="sm" className={className} label={title} disallowEmptySelection selectedKeys={[value]}
    onSelectionChange={keys => onChange(String(Array.from(keys)[0]))}>
    {options.map(([key, text]) => <SelectItem key={key}>{text}</SelectItem>)}
  </Select>;
}
const initialFilters = { query: '', min_frequency: '', source: '' };

type Tool = 'new' | 'policy' | 'settings' | 'mine' | 'backfill' | 'batch';
function ProductWorkbench({ pid, name, writable, selectedConversationIds, onOpenConversation, sources }: Scope) {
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
  const refresh = useCallback(() => setEpoch(value => value + 1), []);
  useEffect(() => {
    let ignore = false;
    setData(undefined); setListError(''); setSelected([]);
    api.workbench({ product_id: pid, tab, query: filters.query || undefined, min_frequency: filters.min_frequency || undefined,
      source: filters.source || undefined, current_page: page, page_size: size }).then(result => {
      if (ignore) return;
      const count = result.total ?? result.data.rows.length;
      if (page > 1 && count <= (page - 1) * size) { setPage(Math.max(1, Math.ceil(count / size))); return; }
      setData(result.data); setTotal(count);
    }).catch(e => { if (!ignore) setListError(errorText(e)); });
    return () => { ignore = true; };
  }, [pid, tab, filters, page, size, epoch]);
  const run = async (work: () => Promise<void>) => {
    if (busy) return;
    setBusy(true); setError(''); setNotice('');
    try { await work(); } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };
  const open = (id: number) => run(async () => setDetail((await api.detail(pid, id)).data));
  const nextId = detail && data?.rows.find((_, index, rows) => rows[index - 1]?.id === detail.row.id)?.id;
  const done = (message: string) => { setTool(undefined); setDetail(undefined); setNotice(message); refresh(); };
  const choose = (key: WorkbenchTab) => { setTab(key); setPage(1); setNotice(''); };
  const loadJobs = async () => setJobs((await api.jobs(pid)).data.jobs);
  const show = (value: Tool) => run(async () => {
    if (value === 'mine') await loadJobs();
    if (value === 'backfill') setBackfill((await api.backfill(pid)).data);
    if (value === 'new') { setQuestion(''); setAnswer(''); }
    setTool(value);
  });
  const rows = data?.rows || [];
  const manage = writable && !!data?.ready;
  const selectable = rows.filter(r => !r.command && !['queued','indexing'].includes(r.publication_status || '') && !r.blocked && (['pending','needs_answer','error'].includes(r.status) || r.publication_status === 'error'));
  const checked = selectable.filter(r => selected.includes(r.id));
  const mergeTarget = rows.find(r => r.id === target);
  const submit = () => run(async () => {
    if (tool === 'new') {
      const result = await api.add(pid, question.trim(), answer.trim());
      done(`已保存知识 #${result.data.id}，尚未发布。`);
      setDetail((await api.detail(pid, result.data.id)).data);
    } else if (tool === 'mine') {
      const result = await api.mine(pid, selectedConversationIds.length ? selectedConversationIds : undefined);
      done(`已加入 ${result.data.job.limit} 个已结束会话。学习结果先进入观察，不直接生效。`);
    } else if (tool === 'backfill' && backfill) {
      const result = await api.backfill(pid, backfill.token);
      done(`已合并 ${result.data.merged} 条，归档 ${result.data.archived} 条。`);
    } else if (tool === 'batch') {
      const { data: result } = await api.batch(pid, batch, checked, batch === 'merge' ? mergeTarget : undefined);
      done(`已完成 ${result.succeeded} 条，失败 ${result.failed} 条。${result.results.filter(i => i.error).map(i => `#${i.id} ${i.error}`).join('；')}`);
    }
  });
  const filtered = !!(filters.query || filters.source || filters.min_frequency);
  const metrics = data?.metrics;
  const daily = tab === 'decisions' || tab === 'eligible';
  return <>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        {data?.ready && <Chip size="sm" variant="flat" color={data.settings.active ? 'success' : 'default'}>{data.settings.active ? '治理已启用' : '影子模式'} · 自动发布{data.settings.auto_publish ? '开' : '关'}</Chip>}
        {metrics && <span className="text-xs text-default-500">近 7 天自动处理 {metrics.auto_7d} · 同步异常 {metrics.sync_errors}</span>}
      </div>
      <div className="flex flex-wrap gap-2">
        {manage && <><Button size="sm" variant="flat" isDisabled={busy} onPress={() => void show('new')}>新增知识</Button>
          <Button size="sm" variant="flat" isDisabled={busy} onPress={() => void show('policy')}>修订口径</Button>
          <Button size="sm" variant="flat" isDisabled={busy} onPress={() => void show('mine')}>历史学习</Button>
          <Button size="sm" variant="flat" isDisabled={busy} onPress={() => void show('backfill')}>整理重复项</Button>
          <Button size="sm" color="primary" variant={data?.settings.active ? 'flat' : 'solid'} isDisabled={busy} onPress={() => void show('settings')}>{data?.settings.active ? '治理设置' : '预览与启用'}</Button></>}
        <Button size="sm" variant="light" isDisabled={busy || (!data && !listError)} onPress={refresh}>刷新知识列表</Button>
      </div>
    </div>
    {sources && <section className="rounded-xl border border-divider p-3 text-sm"><b>答复 #{sources.message_id} · 知识溯源</b>
      <p className="my-2 whitespace-pre-wrap break-words">{sources.answer}</p>
      {sources.citations.map((c, i) => <details key={i}><summary className="cursor-pointer">{c.document_name || c.document_id || '引用片段'}</summary><p className="whitespace-pre-wrap break-words">{c.content}</p></details>)}
      {!sources.citations.length && '该答复没有引用记录。'}{sources.candidate_ids.map(id => <Button key={id} size="sm" variant="flat" isDisabled={!data?.ready || busy} onPress={() => void open(id)}>查看知识 #{id}</Button>)}
    </section>}
    {listError && <Alert color="danger" title="知识列表加载失败" description={listError} />}
    {error && !tool && <Alert color="danger" title="知识操作未完成" description={error} />}
    {notice && <Alert color="primary" title={notice} />}
    {data && !data.ready && <Alert color="warning" title="知识治理表尚未迁移" description="工作台暂不可用，现有知识不受影响。请先完成数据库迁移。" />}
    {data?.ready && !data.settings.active && <p className="rounded-xl bg-default-100 px-3 py-2 text-sm text-default-600">当前仅预估分流，不执行自动治理。{manage ? '请先预览历史证据，再决定是否启用。' : '请联系有知识管理权限的管理员启用。'}</p>}
    <nav aria-label="知识栏目" className="flex flex-wrap gap-2 border-b border-divider pb-3">{tabs.map(([key, title]) => {
      const active = key === tab || (key === 'decisions' && daily);
      return <Button size="sm" aria-pressed={active} key={key} variant={active ? 'solid' : 'light'} color={active ? 'primary' : key === 'risks' && metrics?.risks ? 'warning' : 'default'} onPress={() => choose(key)}>{title} {metrics?.[key] ?? '—'}</Button>;
    })}</nav>
    <form className="flex flex-wrap items-center gap-2" onSubmit={e => { e.preventDefault(); setFilters({ ...input, query: input.query.trim() }); setPage(1); }}>
      <Input label="搜索知识" size="sm" placeholder="问题、答案或知识 ID" maxLength={200} className="min-w-48 flex-1" value={input.query} onValueChange={query => setInput({ ...input, query })} />
      <Choice title="知识来源" value={input.source || 'all'} onChange={source => setInput({ ...input, source: source === 'all' ? '' : source })}
        options={['all','manual','history','miss','draft_edited','incident'].map(s => [s, s === 'all' ? '所有来源' : label(s)])} />
      <Input type="number" size="sm" min={1} label="最少记录次数" value={input.min_frequency} onValueChange={min_frequency => setInput({ ...input, min_frequency })} className="w-32" />
      <Button size="sm" type="submit" variant="flat">筛选</Button>{filtered && <Button size="sm" variant="light" onPress={() => { setInput(initialFilters); setFilters(initialFilters); setPage(1); }}>清空</Button>}
    </form>
    {daily && data?.ready && <div className="flex flex-wrap items-center justify-between gap-1 text-sm"><span className="text-default-500">{tab === 'eligible' ? '所有达到决策门槛的知识，不受每日推荐数量限制。' : '只推荐多人反复咨询、影响较大且需要纠正或补充的知识。'}</span><Button size="sm" variant="light" color="primary" onPress={() => choose(tab === 'eligible' ? 'decisions' : 'eligible')}>{tab === 'eligible' ? '返回今日决策' : `全部达标 ${metrics?.eligible}`}</Button></div>}
    {manage && selectable.length > 0 && <div className="flex flex-wrap items-center gap-2"><Checkbox size="sm" isSelected={checked.length === selectable.length} isIndeterminate={!!checked.length && checked.length !== selectable.length} onValueChange={all => setSelected(all ? selectable.map(r => r.id) : [])}>选择本页候选（{checked.length}）</Checkbox>
      {!!checked.length && (Object.keys(batches) as BatchAction[]).map(action => <Button key={action} size="sm" variant="flat" isDisabled={busy} onPress={() => { setBatch(action); setTarget(0); void show('batch'); }}>{batches[action]}</Button>)}
    </div>}
    {!data && !listError ? <Spinner size="sm" label="正在加载知识列表…" /> : busy && !tool ? <Spinner size="sm" label="正在处理知识操作…" /> : null}
    {data?.ready && !rows.length && <div className="rounded-xl border border-dashed border-divider px-4 py-10 text-center text-sm text-default-500">{filtered ? '当前栏目没有符合筛选条件的知识。' : empty[tab]}</div>}
    <div className="divide-y divide-divider">{rows.map(r => <article key={r.id} className="flex items-start gap-3 py-4">
      {manage && selectable.includes(r) && <Checkbox aria-label={`选择知识 ${r.id}`} isSelected={selected.includes(r.id)} onValueChange={v => setSelected(ids => v ? [...ids, r.id] : ids.filter(i => i !== r.id))} />}
      <div className="min-w-0 flex-1 space-y-2"><div className="flex flex-wrap items-center gap-2 text-xs text-default-500">
        <span>#{r.id} · {r.category}</span>{r.task && <Chip size="sm" variant="flat" color="primary">{label(r.task)}</Chip>}
        {r.risk !== 'normal' && <Chip size="sm" variant="flat" color="warning">{label(r.risk)}</Chip>}
        {r.conflict_kind && <span className="text-warning-700">{label(r.conflict_kind)}</span>}
        <span>{r.blocked ? `已屏蔽 · 命中 ${r.block_hits} 次` : label(r.status)}{r.publication_status && r.publication_status !== r.status ? ` · ${label(r.publication_status)}` : ''}</span>
        {tab === 'activity' && <span>{label(r.last_event)} · {date(r.updated_at)}</span>}
      </div>
      <h3 className="break-words font-semibold">{r.question}</h3>
      {r.answer && <p className="line-clamp-2 whitespace-pre-wrap break-words text-sm text-default-600">{r.answer}</p>}
      <p className="text-sm">{r.reason}{r.snoozed_until && ` · 至 ${date(r.snoozed_until)}`}</p>
      {r.last_error && <p className="break-words text-sm text-danger">{r.last_error}</p>}
      <p className="text-xs text-default-500">14 天 {r.stats.u14} 人 / {r.stats.d14} 天 · 30 天 {r.stats.consultations} 次咨询 · 转人工 {r.stats.handoffs} · 纠正 {r.stats.edits} · 负反馈 {r.stats.negative} · {r.answer_variant_count} 种答案</p></div>
      <div className="flex flex-col items-end gap-2"><Button size="sm" color={daily ? 'primary' : 'default'} variant="flat" isDisabled={busy} onPress={() => void open(r.id)}>{manage && r.task ? '核对处理' : '查看详情'}</Button>{daily && <small className="text-default-500">优先级 {r.score}</small>}</div>
    </article>)}</div>
    {data?.ready && total > 0 && <div className="flex flex-wrap items-center justify-between gap-2 text-sm"><span>共 {total} 条</span>{total > size && <Pagination showControls size="sm" total={Math.ceil(total / size)} page={page} onChange={setPage} />}
      <Choice title="每页条数" value={String(size)} onChange={value => { setSize(Number(value)); setPage(1); }} options={[10,20,50,100].map(n => [String(n), n + ' 条 / 页'])} /></div>}
    {detail && data?.ready && <KnowledgeReview key={detail.row.id} detail={detail} data={data} canManage={manage} hasNext={!!nextId} onOpenConversation={onOpenConversation} onClose={() => setDetail(undefined)} onDone={next => { done('已记录处理结果。'); if (next && nextId) void open(nextId); }} />}
    {writable && tool === 'policy' && <CsPolicyRevisionDialog productId={pid} productName={name} onClose={() => setTool(undefined)} onChanged={refresh} />}
    {manage && tool === 'settings' && data && <KnowledgeSettings data={data} productName={name} onClose={() => setTool(undefined)} onSaved={() => done('治理设置已更新。')} />}
    {tool && tool !== 'policy' && tool !== 'settings' && <Modal isOpen size="3xl" scrollBehavior="inside" onClose={() => setTool(undefined)} isDismissable={!busy} isKeyboardDismissDisabled={busy} hideCloseButton={busy}><ModalContent>
      <ModalHeader>{({ new: '新增知识', mine: '历史学习', backfill: '整理重复项', batch: `批量${batches[batch]}` })[tool]} · {name}</ModalHeader>
      <ModalBody>{error && <Alert color="danger" title="知识操作未完成" description={error} />}
        {tool === 'new' && <><Input label="标准问题" maxLength={2000} value={question} onValueChange={setQuestion} isDisabled={busy} /><Textarea minRows={5} label="完整答复" maxLength={8000} value={answer} onValueChange={setAnswer} isDisabled={busy} /><p className="text-sm text-default-500">保存为候选后再核对适用条件及发布内容。</p></>}
        {tool === 'mine' && <><p>仅学习本产品{selectedConversationIds.length ? `已选的 ${selectedConversationIds.length} 个会话中` : ''}已结束的会话，每次最多 100 条。</p><Button size="sm" variant="flat" isDisabled={busy} onPress={() => void run(loadJobs)}>刷新进度</Button>{!jobs.length && !busy && !error && <p className="text-sm text-default-500">暂无历史学习任务。</p>}{jobs.map(j => <p key={j.id} className="text-sm">{date(j.created_at)} · {j.status === 'done' ? '完成' : label(j.status)} · {j.processed}/{j.limit} · {j.candidates} 条候选 {j.error}</p>)}</>}
        {tool === 'backfill' && backfill && <><p>扫描 {backfill.scanned} 条，可合并 {backfill.merged} 条，存在差异 {backfill.conflicts} 条，归档 {backfill.archived} 条。</p>{backfill.examples.map(item => <div key={item.target_id} className="border-t border-divider pt-2 text-sm"><b>#{item.target_id} {item.target_question}</b>{item.absorbed.map(c => <p key={c.id}>← #{c.id} {c.question}</p>)}</div>)}<Alert color="warning" title="确认后改写所预览的记录，保留来源及处理记录，不会自动屏蔽问法。" /></>}
        {tool === 'batch' && <><Alert color="warning" title={`请逐条核对所选 ${checked.length} 条知识${batch === 'reject' ? '，只拒绝答案，不屏蔽问法' : ''}`} />{checked.map(r => <div className="border-b border-divider py-2 text-sm" key={r.id}><b>#{r.id} {r.question}</b><p className="whitespace-pre-wrap break-words">{r.answer}</p></div>)}
          {batch === 'merge' && <Choice title="选择合并目标" className="w-full" value={String(target)} onChange={id => setTarget(Number(id))}
            options={[['0','选择本页未勾选的目标'], ...rows.filter(r => !selected.includes(r.id) && !r.blocked && !r.command && ['pending','synced'].includes(r.status)).map((r): [string,string] => [String(r.id), '#' + r.id + ' ' + r.question])]} />}</>}
      </ModalBody><ModalFooter><Button variant="light" isDisabled={busy} onPress={() => setTool(undefined)}>取消</Button>
        <Button color="primary" isLoading={busy} isDisabled={busy || !manage || (tool === 'new' && (!question.trim() || !answer.trim())) || (tool === 'batch' && (!checked.length || (batch === 'merge' && !mergeTarget))) || (tool === 'backfill' && !backfill?.token)} onPress={() => void submit()}>{tool === 'new' ? '保存并核对' : tool === 'mine' ? '开始学习' : '确认执行'}</Button>
      </ModalFooter></ModalContent></Modal>}
  </>;
}

export const CsKnowledgeWorkspace: React.FC<Props> = ({ selectedProductId, initialMessageId, ...props }) => {
  const { can } = useAdminAuth();
  const [products, setProducts] = useState<CsProduct[]>([]);
  const [pid, setPid] = useState(selectedProductId ?? 0);
  const [sources, setSources] = useState<KnowledgeSources>();
  const [warning, setWarning] = useState('');
  useEffect(() => {
    let ignore = false;
    csProductApi.list().then(result => { if (!ignore) setProducts(result.data); }).catch(e => { if (!ignore) setWarning(errorText(e)); });
    return () => { ignore = true; };
  }, []);
  useEffect(() => {
    let ignore = false;
    setPid(selectedProductId ?? 0); setSources(undefined);
    if (initialMessageId) api.messageSources(initialMessageId).then(({ data }) => {
      if (!ignore) { setPid(data.product_id); setSources(data); }
    }).catch(e => { if (!ignore) setWarning(errorText(e)); });
    return () => { ignore = true; };
  }, [selectedProductId, initialMessageId]);
  const product = products.find(p => p.id === pid);
  const name = product?.name || (pid ? `产品 #${pid}` : '默认产品');
  return <section className="admin-panel space-y-3">
    <header className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-semibold">知识管理</h2>
      <Choice title="当前知识产品" className="w-52" value={String(pid)} onChange={value => { setPid(Number(value)); setSources(undefined); }} options={[
        ...(!products.some(p => !p.id) ? [['0','默认产品'] as [string,string]] : []), ...(pid && !product ? [[String(pid), name] as [string,string]] : []),
        ...products.map((p): [string,string] => [String(p.id), p.name + (p.status === 'disabled' ? '（停用）' : '')]),
      ]} />
    </header>
    {warning && <Alert color="warning" title={warning} />}
    <ProductWorkbench key={pid} pid={pid} name={name} writable={can('customer_service.knowledge.manage') && (!pid || product?.status === 'active')} sources={sources} {...props} />
  </section>;
};
export default CsKnowledgeWorkspace;
