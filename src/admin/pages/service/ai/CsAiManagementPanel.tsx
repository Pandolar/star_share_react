import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import { Plus, X } from 'lucide-react';
import { useAdminAuth } from '../../../../contexts/AdminAuthContext';
import adminApiService from '../../../../services/adminApi';
import {
  DataTable,
  ErrorState,
  LoadingState,
  MetricStrip,
  SegmentedControl,
  type MetricItem,
} from '../../../components';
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
import { CsAiConnectionsPanel } from './CsAiConnectionsPanel';
import { CsCommandPanel } from './CsCommandPanel';
import { CsKnowledgeWorkspace } from './CsKnowledgeWorkspace';

type Data = Record<string, unknown>;
const object = (value: unknown): Data =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Data) : {};
const text = (value: unknown) => (typeof value === 'string' ? value : '');
const number = (value: unknown) => (typeof value === 'number' ? value : 0);
const strings = (value: unknown) => (Array.isArray(value) ? value.map(String) : []);
const records = (value: unknown) => (Array.isArray(value) ? value.map(object) : []);
const csv = (value: string) =>
  value
    .split(/[,，\n]/)
    .map((part) => part.trim())
    .filter(Boolean);

const STAT_LABELS: Record<string, { label: string; hint: string }> = {
  auto_replies: { label: 'AI 自动回复', hint: '直接发给用户的回复' },
  drafts: { label: '生成建议', hint: '先给客服看的草稿' },
  adopted: { label: '建议直接采纳', hint: '未修改就发送' },
  edited: { label: '编辑后发送', hint: '客服改过才发送' },
  rejected: { label: '建议被驳回', hint: '质量不达标被拒绝' },
  handoffs: { label: '转人工会话', hint: '周期内交给人工的会话' },
};

const AUDIT_META: Record<string, { label: string; tone: 'success' | 'danger' | 'warning' }> = {
  correct: { label: '回答正确', tone: 'success' },
  incorrect: { label: '回答错误', tone: 'danger' },
  tone: { label: '语气问题', tone: 'warning' },
};

const QUEUE_LABELS: Record<string, string> = {
  waiting: '等待处理',
  running: 'AI 正在处理',
  draft_pending: '建议待确认',
  human: '人工处理中',
};

const HANDOFF_LABELS: Record<string, string> = {
  user_requested_human: '用户要求人工',
  sensitive_request: '敏感话题',
  ai_disabled: '自动处理已关闭',
  human_takeover: '客服主动接管',
  draft_rejected: '建议被驳回',
  draft_timeout: '建议超时未确认',
  worker_timeout: '模型响应超时',
  provider_unavailable: '模型服务不可用',
  ai_queue_overloaded: 'AI 排队超时',
  incident_followup: '事故话术后追问',
  takeover_expired: '接管闲置交还',
  unknown: '其他原因',
};

const StepBadge: React.FC<{ step: string }> = ({ step }) => (
  <span className="inline-flex h-5 items-center rounded-md border border-[var(--a-primary-soft-border)] bg-[var(--a-primary-soft)] px-1.5 text-[11px] font-semibold text-[var(--a-primary-text)]">
    {step}
  </span>
);

const SwitchTile: React.FC<{
  checked: boolean;
  disabled?: boolean;
  onCheckedChange: (checked: boolean) => void;
  title: string;
  description: string;
  className?: string;
}> = ({ checked, disabled, onCheckedChange, title, description, className }) => (
  <label
    className={`flex cursor-pointer items-start justify-between gap-3 rounded-xl border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-3.5 transition-colors hover:border-[var(--a-border-strong)] ${className || ''}`}
  >
    <div className="min-w-0 flex-1 space-y-1">
      <div className="text-[13.5px] font-medium text-[var(--a-fg)]">{title}</div>
      <p className="text-xs leading-relaxed text-[var(--a-fg-muted)]">{description}</p>
    </div>
    <div className="pt-0.5">
      <Switch checked={checked} disabled={disabled} onCheckedChange={onCheckedChange} />
    </div>
  </label>
);

// 纯 CSS 每日对比柱：自动回复 vs 建议采纳/驳回，悬浮可见精确数字，无图表库依赖。
const DailyBars: React.FC<{ days: Data[] }> = ({ days }) => {
  const max = Math.max(
    1,
    ...days.map((day) => Math.max(number(day.auto_replies), number(day.drafts))),
  );
  if (!days.length) return <p className="text-xs text-[var(--a-fg-subtle)]">本周期暂无 AI 消息。</p>;
  return (
    <div className="flex items-end gap-2 overflow-x-auto pb-1">
      {days.map((day) => (
        <div
          key={text(day.date)}
          className="flex min-w-9 flex-col items-center gap-1"
          title={`${text(day.date)}：自动回复 ${number(day.auto_replies)} · 建议 ${number(day.drafts)}（采纳 ${number(day.adopted)} / 改后发 ${number(day.edited)} / 驳回 ${number(day.rejected)}）`}
        >
          <div className="flex h-24 items-end gap-0.5">
            <div
              className="w-3 rounded-t"
              style={{
                height: `${Math.max(2, (number(day.auto_replies) / max) * 96)}px`,
                backgroundColor: 'var(--a-primary)',
                opacity: 0.8,
              }}
            />
            <div
              className="w-3 rounded-t"
              style={{
                height: `${Math.max(2, (number(day.drafts) / max) * 96)}px`,
                backgroundColor: 'var(--a-success)',
                opacity: 0.8,
              }}
            />
          </div>
          <span className="text-[10px] tabular-nums text-[var(--a-fg-subtle)]">
            {text(day.date)}
          </span>
        </div>
      ))}
    </div>
  );
};

const KeywordInput: React.FC<{
  label: string;
  value: string[];
  onChange: (next: string[]) => void;
  disabled?: boolean;
  description?: string;
}> = ({ label, value, onChange, disabled, description }) => {
  const joined = value.join(',');
  const emitted = useRef(joined);
  const [val, setVal] = useState(joined);
  useEffect(() => {
    if (joined !== emitted.current) {
      setVal(joined);
      emitted.current = joined;
    }
  }, [joined]);
  const handle = (next: string) => {
    setVal(next);
    const parsed = csv(next);
    emitted.current = parsed.join(',');
    onChange(parsed);
  };
  return (
    <div className="space-y-1">
      <FieldLabel>{label}</FieldLabel>
      <Input value={val} onChange={(e) => handle(e.target.value)} disabled={disabled} />
      {description && <p className="text-xs leading-relaxed text-[var(--a-fg-muted)]">{description}</p>}
    </div>
  );
};

type Props = {
  selectedConversationIds: number[];
  selectedProductId?: number;
  onClose?: () => void;
  knowledgeMessageId?: number | null;
  onOpenConversation?: (id: number) => void;
};

export const CsAiManagementPanel: React.FC<Props> = ({
  selectedConversationIds,
  selectedProductId,
  onClose,
  knowledgeMessageId,
  onOpenConversation,
}) => {
  const { can } = useAdminAuth();
  const [settings, setSettings] = useState<Data>({});
  const [ai, setAi] = useState<Data>({});
  const [learning, setLearning] = useState<Data>({});
  const [sla, setSla] = useState<Data>({});
  const [groups, setGroups] = useState<Data[]>([]);
  const [stats, setStats] = useState<Data>({});
  const [statsDays, setStatsDays] = useState(7);
  const [statsLoading, setStatsLoading] = useState(false);
  const [statsError, setStatsError] = useState('');
  const statsRequest = useRef(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [auditId, setAuditId] = useState('');
  const [auditComment, setAuditComment] = useState('');
  const canReadConfig = can('customer_service.runtime_config.read');
  const canReadConversation = can('customer_service.conversation.read');
  const canManageAI = can('customer_service.ai.manage');
  const [activeTab, setActiveTab] = useState(
    knowledgeMessageId || !canManageAI ? 'knowledge' : 'config',
  );

  useEffect(() => {
    if (knowledgeMessageId) setActiveTab('knowledge');
  }, [knowledgeMessageId]);

  const loadSettings = useCallback(async () => {
    if (!canReadConfig) return;
    const value = await adminApiService.getCsAiConfig();
    setSettings(value);
    setAi(object(value.ai));
    setLearning(object(value.learning));
    setSla(object(value.sla));
    setGroups(records(value.groups));
  }, [canReadConfig]);

  const refreshStats = useCallback(async () => {
    const request = ++statsRequest.current;
    setStatsLoading(true);
    setStatsError('');
    try {
      const value = await adminApiService.getCsAiStats(statsDays, selectedProductId);
      if (request === statsRequest.current) setStats(value);
    } catch (e) {
      if (request === statsRequest.current) {
        setStatsError(e instanceof Error ? e.message : '请稍后刷新统计。');
      }
    } finally {
      if (request === statsRequest.current) setStatsLoading(false);
    }
  }, [statsDays, selectedProductId]);

  const run = async (operation: () => Promise<void>, success = '操作成功') => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await operation();
      if (success) adminToast.success(success);
    } catch (e) {
      setError(e instanceof Error ? e.message : '操作失败');
    } finally {
      setBusy(false);
    }
  };

  const stopAi = () =>
    run(async () => {
      await adminApiService.stopCsAi();
      await loadSettings();
    });

  useEffect(() => {
    if (canManageAI && canReadConfig) void run(loadSettings, '');
  }, [canManageAI, canReadConfig, loadSettings]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (activeTab !== 'audit' || !canReadConversation) return;
    setStats({});
    void refreshStats();
    return () => {
      statsRequest.current += 1;
    };
  }, [activeTab, canReadConversation, refreshStats]);

  const recentAudits = useMemo(() => records(stats.recent_audits), [stats.recent_audits]);

  const auditColumns = useMemo<ColumnDef<Data, unknown>[]>(
    () => [
      {
        id: 'score',
        header: '质检结果',
        size: 110,
        cell: ({ row }) => {
          const meta = AUDIT_META[text(row.original.score)] || {
            label: text(row.original.score),
            tone: 'neutral' as const,
          };
          return <Badge tone={meta.tone}>{meta.label}</Badge>;
        },
      },
      {
        id: 'target',
        header: '会话 / 消息',
        size: 180,
        cell: ({ row }) => (
          <span className="font-mono text-xs text-[var(--a-fg)]">
            会话 #{number(row.original.conversation_id)} · 消息 #{number(row.original.message_id)}
          </span>
        ),
      },
      {
        id: 'actor',
        header: '操作人 / 时间',
        size: 180,
        cell: ({ row }) => (
          <div className="text-xs text-[var(--a-fg-muted)]">
            <span className="font-medium text-[var(--a-fg)]">{text(row.original.actor) || '—'}</span>
            <span className="ml-1.5 tabular-nums">
              {text(row.original.at).slice(0, 16).replace('T', ' ')}
            </span>
          </div>
        ),
      },
      {
        id: 'comment',
        header: '质检备注',
        size: 240,
        cell: ({ row }) => (
          <span className="text-xs text-[var(--a-fg)]">{text(row.original.comment) || '—'}</span>
        ),
      },
    ],
    [],
  );

  const manualAssist = !can('customer_service.assist.generate') && (
    <Alert tone="warning" title="未获授权使用人工 AI 助手">
      人工 AI 助手在会话中按需生成回复草稿，需要单独授予「AI 辅助生成」权限；此权限与 AI
      代答和知识管理权限独立。
    </Alert>
  );

  if (!canManageAI) {
    return (
      <div className="mx-auto w-full max-w-6xl space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[var(--a-fg)]">知识管理</h2>
            <p className="mt-0.5 text-xs text-[var(--a-fg-muted)]">
              查看、核对和维护客服知识库与引用溯源
            </p>
          </div>
          {onClose && (
            <Button size="sm" variant="secondary" onClick={onClose}>
              <X className="h-3.5 w-3.5" />
              返回会话
            </Button>
          )}
        </div>
        {manualAssist}
        {canReadConversation && (
          <CsKnowledgeWorkspace
            selectedConversationIds={selectedConversationIds}
            selectedProductId={selectedProductId}
            initialMessageId={knowledgeMessageId}
            onOpenConversation={onOpenConversation}
          />
        )}
      </div>
    );
  }

  const publishedAi = object(settings.ai);
  const strategyDirty =
    JSON.stringify(ai) !== JSON.stringify(publishedAi) ||
    JSON.stringify(learning) !== JSON.stringify(object(settings.learning)) ||
    JSON.stringify(sla) !== JSON.stringify(object(settings.sla));

  const overviewItems: MetricItem[] = Object.entries(STAT_LABELS).map(([key, meta]) => ({
    label: meta.label,
    value: number(stats[key]),
    hint: meta.hint,
    tone:
      key === 'rejected' && number(stats.rejected) > 0
        ? 'warning'
        : key === 'auto_replies'
          ? 'primary'
          : 'default',
  }));

  const decidedCount = number(stats.adopted) + number(stats.edited) + number(stats.rejected);
  const totalAiReplies = number(stats.auto_replies) + number(stats.drafts);
  const auditObj = object(stats.audit);
  const ratioItems: MetricItem[] = [
    {
      label: '建议采纳率',
      value: decidedCount
        ? `${Math.round(((number(stats.adopted) + number(stats.edited)) / decidedCount) * 100)}%`
        : '—',
      hint: '采纳+改后发 ÷ 全部已处理建议',
      tone: 'success',
    },
    {
      label: '原样采纳占比',
      value: decidedCount ? `${Math.round((number(stats.adopted) / decidedCount) * 100)}%` : '—',
      hint: '不改一字直接发送的比例',
    },
    {
      label: 'AI 处理占比',
      value: totalAiReplies
        ? `${Math.round((number(stats.auto_replies) / totalAiReplies) * 100)}%`
        : '—',
      hint: '自动直接回复 ÷ AI 全部回复',
    },
    {
      label: '质检评分',
      value: `${number(auditObj.correct)}/${number(auditObj.incorrect)}/${number(auditObj.tone)}`,
      hint: '正确 / 错误 / 语气问题',
      tone: number(auditObj.incorrect) > 0 ? 'danger' : 'success',
    },
  ];

  const queueObj = object(stats.queue);
  const queueItems: MetricItem[] = Object.entries(QUEUE_LABELS).map(([key, label]) => ({
    label,
    value: number(queueObj[key]),
    tone: key === 'draft_pending' && number(queueObj.draft_pending) > 0 ? 'warning' : 'default',
  }));

  const knowledgeObj = object(stats.knowledge);
  const knowledgeItems: MetricItem[] = [
    {
      label: '已同步知识',
      value: number(knowledgeObj.synced),
      tone: 'success',
      hint: '引用前仍需核对风险和适用条件',
    },
    {
      label: '待处理',
      value: number(knowledgeObj.pending),
      tone: number(knowledgeObj.pending) > 0 ? 'warning' : 'default',
      hint: '启用知识治理后只统计今日推荐',
    },
    {
      label: '同步失败',
      value: number(knowledgeObj.error),
      tone: number(knowledgeObj.error) > 0 ? 'danger' : 'default',
      hint: '需重试同步',
    },
    {
      label: '本周期新增',
      value: number(knowledgeObj.mined_in_period),
      hint: '学习+手动录入合计',
    },
  ];

  const topTabs = [
    { key: 'config', label: '处理策略' },
    { key: 'knowledge', label: '知识管理' },
    { key: 'command', label: '命令中心' },
    { key: 'connections', label: '模型连接' },
    { key: 'audit', label: '统计质检' },
  ];

  return (
    <div className="mx-auto w-full max-w-6xl space-y-5 pb-8">
      {/* Top Header + Unified SegmentedControl */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--a-border)] pb-4">
        <div className="min-w-0">
          <h2 className="text-[16px] font-semibold tracking-tight text-[var(--a-fg)]">
            客服自动化与知识管理
          </h2>
          <p className="mt-0.5 text-xs text-[var(--a-fg-muted)]">
            统一管理 AI 代答策略、产品知识治理、客服指令台、模型连接与回复质检
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <SegmentedControl
            ariaLabel="客服管理功能"
            items={topTabs}
            value={activeTab}
            onChange={setActiveTab}
          />
          {onClose && (
            <Button size="sm" variant="secondary" onClick={onClose}>
              <X className="h-3.5 w-3.5" />
              返回会话
            </Button>
          )}
        </div>
      </div>

      {/* Shared Permission / Error Alerts */}
      {(manualAssist || !canReadConfig || !canReadConversation || error) && (
        <div className={activeTab === 'config' || activeTab === 'connections' ? 'mx-auto w-full max-w-5xl space-y-3' : 'space-y-3'}>
          {manualAssist}
          {!canReadConfig && (
            <Alert tone="warning" title="处理策略不可读">
              当前账号缺少“读取客服运行配置”权限；模型连接和已获授权的命令操作仍可使用。
            </Alert>
          )}
          {!canReadConversation && (
            <Alert tone="warning" title="会话数据不可读">
              当前账号缺少“查看客服会话”权限；知识审核、统计和命令任务记录不会加载。
            </Alert>
          )}
          {error && (
            <Alert tone="danger" title="客服自动化操作未完成">
              {error}
            </Alert>
          )}
        </div>
      )}

      {/* Tab 1: 处理策略 (Constrained max-w-5xl + Stepped Cards + CollapsibleCard) */}
      {activeTab === 'config' && (
        <div className="mx-auto w-full max-w-5xl space-y-4">
          {!canReadConfig ? (
            <Alert tone="warning" title="处理策略不可用">
              需要“读取客服运行配置”权限才能读取当前值并安全修改 AI 策略。
            </Alert>
          ) : !Object.keys(settings).length ? (
            error ? (
              <Card>
                <CardContent className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={busy}
                    onClick={() => void run(loadSettings, '')}
                  >
                    重新加载处理策略
                  </Button>
                  <Button
                    size="sm"
                    variant="dangerSoft"
                    disabled={busy}
                    onClick={() => void stopAi()}
                  >
                    立即停止全部 AI
                  </Button>
                </CardContent>
              </Card>
            ) : (
              <Card>
                <CardContent>
                  <LoadingState label="正在加载当前处理策略…" />
                </CardContent>
              </Card>
            )
          ) : (
            <>
              <Alert
                tone={publishedAi.enabled ? 'success' : 'info'}
                title={
                  publishedAi.enabled
                    ? `已生效：AI 代答（${publishedAi.mode === 'auto' ? '有依据时自动发送' : '先生成建议，人工确认'}）`
                    : '已生效：人工模式，AI 代答关闭'
                }
              >
                外部依赖：
                {Object.entries(object(settings.integrations))
                  .map(
                    ([key, value]) =>
                      `${({ chat: '对客回复', command: '指令理解', mining: '知识提炼', knowledge: '知识库', vision: '图片识别' } as Record<string, string>)[key] || key} ${value ? '已配置' : '未配置'}`,
                  )
                  .join(' · ')}
                。修改下方表单需要保存后才生效；保存失败会保留原运行设置。
              </Alert>

              {strategyDirty && (
                <Alert tone="warning" title="表单有尚未保存的修改">
                  上方状态条显示的是当前线上已生效的策略；确认无误后请点击底部「保存策略」。
                </Alert>
              )}

              {/* Step 1 Card */}
              <Card>
                <CardHeader>
                  <div className="flex items-center gap-2">
                    <StepBadge step="第 1 步" />
                    <CardTitle>打开需要的开关</CardTitle>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid gap-3 md:grid-cols-2">
                    <SwitchTile
                      checked={ai.enabled === true}
                      disabled={!canManageAI}
                      onCheckedChange={(enabled) => setAi({ ...ai, enabled })}
                      title="启用 AI 代答"
                      description="总开关。关闭时全部人工。建议知识库有一定数量且验收过再开。"
                    />
                    <SwitchTile
                      checked={learning.enabled === true}
                      disabled={!canManageAI}
                      onCheckedChange={(enabled) => setLearning({ ...learning, enabled })}
                      title="自动学习已解决会话"
                      description="从有效人工答复提炼候选。是否允许低风险知识自动发布，在知识管理中按产品单独设置。"
                    />
                    <SwitchTile
                      checked={sla.enabled === true}
                      disabled={!canManageAI}
                      onCheckedChange={(enabled) => setSla({ ...sla, enabled })}
                      title="开启 SLA 超时提醒（默认关闭）"
                      description="开启后人工超时未回复的会话自动升级到「主管待处理」组；不会回溯标记历史会话。"
                      className="md:col-span-2"
                    />
                  </div>

                  <div className="grid gap-4 md:grid-cols-2">
                    {Boolean(sla.enabled) && (
                      <div>
                        <FieldLabel htmlFor="cs-ai-sla-first">人工首次回复时限（秒）</FieldLabel>
                        <Input
                          id="cs-ai-sla-first"
                          type="number"
                          step={30}
                          value={String(number(sla.first_response_seconds))}
                          disabled={!canManageAI}
                          onChange={(e) =>
                            setSla({ ...sla, first_response_seconds: Number(e.target.value) })
                          }
                        />
                      </div>
                    )}
                    <div className={sla.enabled ? '' : 'md:col-span-2 max-w-xl'}>
                      <FieldLabel htmlFor="cs-ai-takeover-expire">
                        接管后多久没回复就交还 AI（分钟，0=不自动交还）
                      </FieldLabel>
                      <Input
                        id="cs-ai-takeover-expire"
                        type="number"
                        step={5}
                        value={String(number(ai.takeover_expire_minutes))}
                        disabled={!canManageAI}
                        onChange={(e) =>
                          setAi({ ...ai, takeover_expire_minutes: Number(e.target.value) })
                        }
                      />
                      <p className="mt-1 text-xs leading-relaxed text-[var(--a-fg-muted)]">
                        从客服最后一次回复开始计时：超过该时长没再回复，自动取消接管，未处理的用户消息交回
                        AI（若 AI 已开启）。敏感话题（退款、投诉等）的会话不会被自动交还。客服一回复就重新计时。
                      </p>
                    </div>
                  </div>
                </CardContent>
              </Card>

              {/* Step 2 Card */}
              <Card>
                <CardHeader>
                  <div className="flex items-center gap-2">
                    <StepBadge step="第 2 步" />
                    <CardTitle>AI 怎么回复（先小范围试用）</CardTitle>
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="grid gap-4 md:grid-cols-2">
                    <div className="space-y-1">
                      <FieldLabel>回复策略</FieldLabel>
                      <Select
                        value={text(ai.mode) || 'draft'}
                        disabled={!canManageAI}
                        onValueChange={(mode) => setAi({ ...ai, mode })}
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="draft">
                            先生成建议，客服确认后发送（推荐起步）
                          </SelectItem>
                          <SelectItem value="auto">评分和证据都达标才自动发送</SelectItem>
                        </SelectContent>
                      </Select>
                      <p className="text-xs leading-relaxed text-[var(--a-fg-muted)]">
                        「建议」模式：AI 只给客服看草稿，点确认才发给用户；「自动」模式仍保留评分+真实知识库引用双门槛。
                      </p>
                    </div>

                    <KeywordInput
                      label="试用分类（分类ID，逗号分隔，留空=全部）"
                      value={strings(ai.only_categories)}
                      onChange={(next) => setAi({ ...ai, only_categories: next })}
                      disabled={!canManageAI}
                      description="先填一个咨询量大的分类试运行，满意后清空放开全部。"
                    />

                    <div className="space-y-1">
                      <FieldLabel htmlFor="cs-ai-auto-threshold">自动发送门槛（0-1）</FieldLabel>
                      <Input
                        id="cs-ai-auto-threshold"
                        type="number"
                        step={0.05}
                        value={String(number(ai.auto_threshold))}
                        disabled={!canManageAI}
                        onChange={(e) => setAi({ ...ai, auto_threshold: Number(e.target.value) })}
                      />
                      <p className="text-xs leading-relaxed text-[var(--a-fg-muted)]">
                        AI 自评把握达到该分数、且知识库确有命中，才允许自动发送。建议 0.85-0.95。
                      </p>
                    </div>

                    <div className="space-y-1">
                      <FieldLabel htmlFor="cs-ai-draft-threshold">生成建议门槛（0-1）</FieldLabel>
                      <Input
                        id="cs-ai-draft-threshold"
                        type="number"
                        step={0.05}
                        value={String(number(ai.draft_threshold))}
                        disabled={!canManageAI}
                        onChange={(e) => setAi({ ...ai, draft_threshold: Number(e.target.value) })}
                      />
                      <p className="text-xs leading-relaxed text-[var(--a-fg-muted)]">
                        低于该分数连建议都不生成，直接转人工。
                      </p>
                    </div>
                  </div>
                </CardContent>
              </Card>

              {/* Step 3 Card */}
              <Card>
                <CardHeader>
                  <div>
                    <div className="flex items-center gap-2">
                      <StepBadge step="第 3 步" />
                      <CardTitle>哪些消息必须交给人工</CardTitle>
                    </div>
                    <CardDescription className="mt-1">
                      命中任一词就整条转人工并推送通知；匹配不区分大小写，消息里包含该词即算命中。留空表示不启用该层。
                    </CardDescription>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="grid gap-4 md:grid-cols-2">
                    <KeywordInput
                      label="用户要人工的词（如：转人工、找客服）"
                      value={strings(ai.handoff_keywords)}
                      onChange={(next) => setAi({ ...ai, handoff_keywords: next })}
                      disabled={!canManageAI}
                      description="用户明确想找人时立刻转人工，不再让 AI 接话。"
                    />
                    <KeywordInput
                      label="敏感话题词（如：退款、投诉、发票）"
                      value={strings(ai.forbidden_keywords)}
                      onChange={(next) => setAi({ ...ai, forbidden_keywords: next })}
                      disabled={!canManageAI}
                      description="涉及资金、纠纷、账号处置的话题永远不由 AI 处理。"
                    />
                  </div>
                  <p className="rounded-lg border border-[var(--a-border)] bg-[var(--a-surface-subtle)] px-3 py-2 text-xs leading-relaxed text-[var(--a-fg-muted)]">
                    除关键词外，系统还会自动转人工：AI 没把握、知识库没有依据、图片识别不了、模型连续失败、超出每会话每日调用上限、建议长时间无人确认，以及模型自己判断用户情绪激动或反复未解决。
                  </p>
                </CardContent>
              </Card>

              {/* Notification Card */}
              <Card>
                <CardHeader>
                  <div>
                    <CardTitle>通知</CardTitle>
                    <CardDescription>
                      Bark / 邮件 / Webhook 接收端在「系统配置 → 在线客服 →
                      管理员通知」设置；推送只带会话编号和原因，不含订单和聊天内容。
                    </CardDescription>
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="grid gap-3 md:grid-cols-2">
                    <SwitchTile
                      checked={ai.notify_handoff === true}
                      onCheckedChange={(value) => setAi({ ...ai, notify_handoff: value })}
                      title="有人工交接时通知我"
                      description="会话触发关键词或兜底规则转交人工时发送提醒。"
                    />
                    <SwitchTile
                      checked={ai.notify_draft === true}
                      onCheckedChange={(value) => setAi({ ...ai, notify_draft: value })}
                      title="有建议待确认时通知我"
                      description="AI 生成待审核草稿且等待客服确认时发送提醒。"
                    />
                  </div>
                </CardContent>
              </Card>

              {/* Collapsible Advanced Parameters */}
              <CollapsibleCard
                title="高级参数（一般不用改）"
                description="消息合并防抖、模型响应超时与每日调用上限控制"
              >
                <div className="grid gap-4 md:grid-cols-2">
                  <div className="space-y-1">
                    <FieldLabel htmlFor="cs-ai-debounce">静默等待（秒）</FieldLabel>
                    <Input
                      id="cs-ai-debounce"
                      type="number"
                      value={String(number(ai.debounce_seconds))}
                      disabled={!canManageAI}
                      onChange={(e) => setAi({ ...ai, debounce_seconds: Number(e.target.value) })}
                    />
                    <p className="text-xs text-[var(--a-fg-muted)]">
                      用户连发多条时先等这几秒合并成一个问题再处理。
                    </p>
                  </div>
                  <div className="space-y-1">
                    <FieldLabel htmlFor="cs-ai-max-wait">最长合并等待（秒）</FieldLabel>
                    <Input
                      id="cs-ai-max-wait"
                      type="number"
                      value={String(number(ai.max_wait_seconds))}
                      disabled={!canManageAI}
                      onChange={(e) => setAi({ ...ai, max_wait_seconds: Number(e.target.value) })}
                    />
                    <p className="text-xs text-[var(--a-fg-muted)]">
                      用户一直在发消息时，最多等这么久必须开始处理。
                    </p>
                  </div>
                  <div className="space-y-1">
                    <FieldLabel htmlFor="cs-ai-timeout">模型响应超时（秒）</FieldLabel>
                    <Input
                      id="cs-ai-timeout"
                      type="number"
                      value={String(number(ai.timeout_seconds))}
                      disabled={!canManageAI}
                      onChange={(e) => setAi({ ...ai, timeout_seconds: Number(e.target.value) })}
                    />
                    <p className="text-xs text-[var(--a-fg-muted)]">
                      超过该时间未返回就放弃并转人工。
                    </p>
                  </div>
                  <div className="space-y-1">
                    <FieldLabel htmlFor="cs-ai-max-calls">每会话每日 AI 调用上限</FieldLabel>
                    <Input
                      id="cs-ai-max-calls"
                      type="number"
                      value={String(number(ai.max_daily_calls))}
                      disabled={!canManageAI}
                      onChange={(e) => setAi({ ...ai, max_daily_calls: Number(e.target.value) })}
                    />
                    <p className="text-xs text-[var(--a-fg-muted)]">
                      防止异常会话无限消耗模型额度，超出后当天转人工。
                    </p>
                  </div>
                </div>
              </CollapsibleCard>

              {/* Collapsible Group & Category Routing */}
              <CollapsibleCard
                title="分组与分类路由"
                description="配置客服会话分组名称与匹配的咨询分类 ID"
                badge={<Badge tone="neutral">{groups.length} 个分组</Badge>}
              >
                <div className="space-y-3">
                  {groups.map((group, index) => (
                    <div
                      key={text(group.id)}
                      className="grid gap-3 rounded-xl border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-3 md:grid-cols-3"
                    >
                      <div>
                        <FieldLabel>分组ID</FieldLabel>
                        <Input value={text(group.id)} readOnly />
                      </div>
                      <div>
                        <FieldLabel>名称</FieldLabel>
                        <Input
                          value={text(group.name)}
                          onChange={(e) =>
                            setGroups(
                              groups.map((g, i) =>
                                i === index ? { ...g, name: e.target.value } : g,
                              ),
                            )
                          }
                        />
                      </div>
                      <KeywordInput
                        label="匹配分类ID"
                        value={strings(group.category_ids)}
                        onChange={(next) =>
                          setGroups(
                            groups.map((g, i) =>
                              i === index ? { ...g, category_ids: next } : g,
                            ),
                          )
                        }
                      />
                    </div>
                  ))}
                  <div>
                    <Button
                      size="xs"
                      variant="secondary"
                      onClick={() =>
                        setGroups([
                          ...groups,
                          {
                            id: `group_${Date.now()}`,
                            name: '新分组',
                            category_ids: [],
                            enabled: true,
                          },
                        ])
                      }
                    >
                      <Plus className="h-3.5 w-3.5" />
                      添加分组
                    </Button>
                  </div>
                </div>
              </CollapsibleCard>

              {/* Bottom Action Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--a-border)] bg-[var(--a-surface)] px-5 py-3.5">
                <span className="text-xs text-[var(--a-fg-muted)]">
                  {strategyDirty ? '检测到未保存修改，点击右侧按钮立即生效。' : '当前表单与线上生效配置一致。'}
                </span>
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="dangerSoft"
                    disabled={busy || !canManageAI}
                    onClick={() => void stopAi()}
                  >
                    立即停止全部 AI
                  </Button>
                  <Button
                    variant="primary"
                    loading={busy}
                    disabled={busy || !canManageAI}
                    onClick={() =>
                      void run(async () => {
                        const value = await adminApiService.updateCsAiConfig({
                          revision: settings.revision,
                          ai,
                          learning,
                          sla,
                          groups,
                        });
                        setSettings(value);
                        setAi(object(value.ai));
                        setLearning(object(value.learning));
                        setSla(object(value.sla));
                      }, '策略已保存')
                    }
                  >
                    保存策略
                  </Button>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* Tab 2: 知识管理 */}
      {activeTab === 'knowledge' && (
        <CsKnowledgeWorkspace
          selectedConversationIds={selectedConversationIds}
          selectedProductId={selectedProductId}
          initialMessageId={knowledgeMessageId}
          onOpenConversation={onOpenConversation}
        />
      )}

      {/* Tab 3: 命令中心 */}
      {activeTab === 'command' && (
        <CsCommandPanel selectedConversationIds={selectedConversationIds} />
      )}

      {/* Tab 4: 模型连接 */}
      {activeTab === 'connections' && <CsAiConnectionsPanel />}

      {/* Tab 5: 统计质检 */}
      {activeTab === 'audit' && (
        <div className="space-y-4">
          <Card>
            <CardContent className="flex flex-wrap items-end justify-between gap-3 py-3.5">
              <div className="flex flex-wrap items-end gap-2.5">
                <div className="w-36">
                  <FieldLabel>统计周期</FieldLabel>
                  <Select
                    value={String(statsDays)}
                    disabled={busy}
                    onValueChange={(value) => setStatsDays(Number(value || 7))}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {[7, 14, 30, 90].map((days) => (
                        <SelectItem key={String(days)} value={String(days)}>
                          近 {days} 天
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  loading={statsLoading && canReadConversation}
                  disabled={statsLoading || !canReadConversation}
                  onClick={() => void refreshStats()}
                >
                  刷新统计
                </Button>
              </div>
              {Object.keys(stats).length > 0 && (
                <span className="text-xs text-[var(--a-fg-muted)]">
                  统计窗口：近 {number(stats.period_days) || statsDays} 天
                </span>
              )}
            </CardContent>
          </Card>

          {canReadConversation && statsLoading && (
            <Card>
              <CardContent>
                <LoadingState label="正在加载 AI 回复统计…" />
              </CardContent>
            </Card>
          )}

          {canReadConversation && statsError && (
            <ErrorState message={statsError} onRetry={() => void refreshStats()} />
          )}

          {canReadConversation && Object.keys(stats).length > 0 && (
            <>
              <Card>
                <CardHeader>
                  <CardTitle>回复概览（近 {number(stats.period_days) || statsDays} 天）</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  <MetricStrip items={overviewItems} columns={3} />
                  <MetricStrip items={ratioItems} columns={4} />
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <div>
                    <CardTitle>每日回复量</CardTitle>
                    <CardDescription>蓝=自动回复，绿=生成建议（悬停查看每日明细）</CardDescription>
                  </div>
                </CardHeader>
                <CardContent>
                  <DailyBars days={records(stats.daily)} />
                </CardContent>
              </Card>

              <div className="grid gap-4 lg:grid-cols-2">
                <Card>
                  <CardHeader>
                    <div>
                      <CardTitle>当前队列</CardTitle>
                      <CardDescription>
                        「建议待确认」是需要客服点发送的草稿；积压时先处理这些。
                      </CardDescription>
                    </div>
                  </CardHeader>
                  <CardContent>
                    <MetricStrip items={queueItems} columns={2} />
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>转人工原因 TOP10</CardTitle>
                  </CardHeader>
                  <CardContent>
                    {Object.keys(object(stats.handoff_reasons)).length === 0 ? (
                      <p className="text-xs text-[var(--a-fg-subtle)]">本周期没有转人工。</p>
                    ) : (
                      <div className="space-y-2">
                        {Object.entries(object(stats.handoff_reasons)).map(([reason, count]) => {
                          const total = Math.max(1, number(stats.handoffs));
                          return (
                            <div key={reason} className="flex items-center gap-2.5 text-xs">
                              <span className="w-32 shrink-0 truncate text-[var(--a-fg)]">
                                {HANDOFF_LABELS[reason] || reason}
                              </span>
                              <div className="h-2 flex-1 rounded-full bg-[var(--a-surface-subtle)]">
                                <div
                                  className="h-2 rounded-full"
                                  style={{
                                    width: `${(Number(count) / total) * 100}%`,
                                    backgroundColor: 'var(--a-warning)',
                                    opacity: 0.8,
                                  }}
                                />
                              </div>
                              <span className="w-8 text-right tabular-nums text-[var(--a-fg-muted)]">
                                {Number(count)}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </CardContent>
                </Card>
              </div>

              <Card>
                <CardHeader>
                  <CardTitle>知识库健康</CardTitle>
                </CardHeader>
                <CardContent>
                  <MetricStrip items={knowledgeItems} columns={4} />
                </CardContent>
              </Card>
            </>
          )}

          <div className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
            {canReadConversation && Object.keys(stats).length > 0 && (
              <Card>
                <CardHeader>
                  <CardTitle>最近质检记录</CardTitle>
                </CardHeader>
                <CardContent>
                  <DataTable
                    columns={auditColumns}
                    data={recentAudits}
                    heightMode="auto"
                    maxHeight="340px"
                    emptyTitle="所选周期内暂无 AI 回复质检记录"
                    storageKey="cs_ai_recent_audits"
                    getRowId={(row, idx) =>
                      `${number(row.conversation_id)}-${number(row.message_id)}-${idx}`
                    }
                  />
                </CardContent>
              </Card>
            )}

            <Card>
              <CardHeader>
                <div>
                  <CardTitle>给 AI 回复打分</CardTitle>
                  <CardDescription>
                    在会话里把鼠标放到 AI 回复上可看到消息ID；错误/语气问题会进入模型改进依据。
                  </CardDescription>
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                <div>
                  <FieldLabel htmlFor="cs-ai-audit-id">质检消息ID</FieldLabel>
                  <Input
                    id="cs-ai-audit-id"
                    value={auditId}
                    onChange={(e) => setAuditId(e.target.value)}
                  />
                </div>
                <div>
                  <FieldLabel htmlFor="cs-ai-audit-comment">质检备注（可选）</FieldLabel>
                  <Textarea
                    id="cs-ai-audit-comment"
                    value={auditComment}
                    onChange={(e) => setAuditComment(e.target.value)}
                    rows={3}
                  />
                </div>
                <div className="flex flex-wrap gap-2 pt-1">
                  {(['correct', 'incorrect', 'tone'] as const).map((score) => (
                    <Button
                      key={score}
                      size="xs"
                      variant={
                        score === 'incorrect'
                          ? 'dangerSoft'
                          : score === 'tone'
                            ? 'warningSoft'
                            : 'secondary'
                      }
                      disabled={busy || !Number(auditId) || !can('customer_service.ai.audit')}
                      onClick={() =>
                        void run(async () => {
                          await adminApiService.postCsAiAudit({
                            message_id: Number(auditId),
                            score,
                            comment: auditComment,
                          });
                          setAuditId('');
                          setAuditComment('');
                          await refreshStats();
                        }, '质检已记录')
                      }
                    >
                      {AUDIT_META[score].label}
                    </Button>
                  ))}
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
};
