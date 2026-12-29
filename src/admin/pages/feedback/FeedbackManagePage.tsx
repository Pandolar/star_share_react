import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import { RefreshCw, RotateCcw, Search, X } from 'lucide-react';
import adminApiService from '../../../services/adminApi';
import type { WorkOrder, WorkOrderMessage } from '../../../types/admin';
import { useAdminAuth } from '../../../contexts/AdminAuthContext';
import {
  DataTable,
  FilterBar,
  FormField,
  PageHeader,
  UserIdentityCell,
  type AdminColumnMeta,
} from '../../components';
import { formatCompactDateTime, formatFullDateTime } from '../../lib/format';
import { openAdminImageViewer } from '../../lib/imageViewer';
import {
  adminToast,
  Badge,
  Button,
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
} from '../../ui';

const STATUSES = [
  { key: 'open', label: '待处理' },
  { key: 'processing', label: '处理中' },
  { key: 'resolved', label: '已解决' },
  { key: 'closed', label: '已关闭' },
] as const;

const STATUS_TONES: Record<string, 'warning' | 'success' | 'danger' | 'neutral'> = {
  open: 'warning',
  processing: 'warning',
  resolved: 'success',
  closed: 'danger',
};

const getStatusLabel = (status: string): string =>
  STATUSES.find((item) => item.key === status)?.label || status;

const FeedbackManagePage: React.FC = () => {
  const { can } = useAdminAuth();
  const canUpdate = can('feedback.update');
  const canReadAttachments = can('feedback.attachment.read');

  const [rows, setRows] = useState<WorkOrder[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [queryInput, setQueryInput] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  const [selected, setSelected] = useState<WorkOrder | null>(null);
  const [reply, setReply] = useState('');
  const [internalRemark, setInternalRemark] = useState('');
  const [nextStatus, setNextStatus] = useState('open');
  const [saving, setSaving] = useState(false);

  const [attachmentUrls, setAttachmentUrls] = useState<Record<string, string>>({});
  const [attachmentsLoading, setAttachmentsLoading] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(queryInput.trim());
    }, 300);
    return () => window.clearTimeout(timer);
  }, [queryInput]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await adminApiService.getFeedbackTickets({
        querystring: debouncedQuery || undefined,
        status: statusFilter === 'all' ? undefined : statusFilter,
      });
      if (response.code !== 20000) throw new Error(response.msg || '获取反馈工单失败');
      setRows(Array.isArray(response.data) ? response.data : []);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '获取反馈工单失败';
      setError(msg);
      adminToast.error(msg);
    } finally {
      setLoading(false);
    }
  }, [debouncedQuery, statusFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  const messages = useMemo<WorkOrderMessage[]>(() => selected?.messages || [], [selected]);

  useEffect(() => {
    if (!selected || !canReadAttachments) {
      setAttachmentUrls({});
      setAttachmentsLoading(false);
      return;
    }

    const attachments = messages.flatMap((message) => message.attachments || []);
    if (attachments.length === 0) {
      setAttachmentUrls({});
      setAttachmentsLoading(false);
      return;
    }

    let cancelled = false;
    setAttachmentsLoading(true);
    Promise.all(
      attachments.map(async (attachment) => {
        try {
          const response = await adminApiService.getFeedbackAttachment(attachment.id);
          return response.code === 20000
            ? ([attachment.id, `data:${response.data.mime_type};base64,${response.data.data_base64}`] as const)
            : null;
        } catch {
          return null;
        }
      }),
    )
      .then((entries) => {
        if (cancelled) return;
        const next: Record<string, string> = {};
        entries.forEach((entry) => {
          if (entry) next[entry[0]] = entry[1];
        });
        setAttachmentUrls(next);
      })
      .finally(() => {
        if (!cancelled) setAttachmentsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [canReadAttachments, selected, messages]);

  const openTicket = useCallback((ticket: WorkOrder) => {
    setSelected(ticket);
    setReply('');
    setNextStatus(ticket.status || 'open');
    const rawRemark = ticket.extra_data?.internal_remark;
    setInternalRemark(typeof rawRemark === 'string' ? rawRemark : '');
  }, []);

  const handleSave = async () => {
    if (!selected || !canUpdate) return;
    setSaving(true);
    try {
      const response = await adminApiService.updateFeedbackTicket({
        id: selected.id,
        status: nextStatus,
        reply: reply.trim() || undefined,
        internal_remark: internalRemark,
      });
      if (response.code !== 20000) throw new Error(response.msg || '保存失败');
      setSelected(null);
      adminToast.success('工单已更新');
      await load();
    } catch (err) {
      adminToast.error(err instanceof Error ? err.message : '保存失败');
    } finally {
      setSaving(false);
    }
  };

  const handleSearch = () => {
    const trimmed = queryInput.trim();
    if (trimmed === debouncedQuery) {
      void load();
      return;
    }
    setDebouncedQuery(trimmed);
  };

  const handleReset = () => {
    setQueryInput('');
    setDebouncedQuery('');
    setStatusFilter('all');
  };

  const columns = useMemo<ColumnDef<WorkOrder, unknown>[]>(
    () => [
      {
        id: 'id',
        header: '编号',
        size: 92,
        enableSorting: true,
        enableHiding: false,
        accessorFn: (row) => row.id,
        meta: { label: '编号' } as AdminColumnMeta,
        cell: ({ row }) => (
          <span className="font-mono text-[13px] font-medium tabular-nums text-[var(--a-fg)]">
            #{row.original.id}
          </span>
        ),
      },
      {
        id: 'status',
        header: '状态',
        size: 110,
        enableSorting: true,
        accessorFn: (row) => row.status,
        meta: { label: '状态' } as AdminColumnMeta,
        cell: ({ row }) => (
          <Badge tone={STATUS_TONES[row.original.status] || 'neutral'} dot>
            {getStatusLabel(row.original.status)}
          </Badge>
        ),
      },
      {
        id: 'category_id',
        header: '分类',
        size: 130,
        enableSorting: true,
        accessorFn: (row) => row.category_id || '',
        meta: { label: '分类' } as AdminColumnMeta,
        cell: ({ row }) => (
          <span className="text-[13px] text-[var(--a-fg-muted)]">
            {row.original.category_id || '—'}
          </span>
        ),
      },
      {
        id: 'title',
        header: '标题',
        size: 320,
        enableSorting: true,
        enableHiding: false,
        accessorFn: (row) => row.title,
        meta: { label: '标题' } as AdminColumnMeta,
        cell: ({ row }) => {
          const ticket = row.original;
          return (
            <div className="min-w-[180px] max-w-[380px]">
              <div
                className="truncate text-[13.5px] font-medium text-[var(--a-fg)]"
                title={ticket.title}
              >
                {ticket.title}
              </div>
              {ticket.content && (
                <div
                  className="mt-0.5 truncate text-[12px] text-[var(--a-fg-muted)]"
                  title={ticket.content}
                >
                  {ticket.content}
                </div>
              )}
            </div>
          );
        },
      },
      {
        id: 'user_id',
        header: '用户',
        size: 145,
        enableSorting: true,
        accessorFn: (row) => row.user_id,
        meta: { label: '用户' } as AdminColumnMeta,
        cell: ({ row }) => (
          <UserIdentityCell size="sm" userId={row.original.user_id} showId={false} />
        ),
      },
      {
        id: 'updated_at',
        header: '更新时间',
        size: 150,
        enableSorting: true,
        accessorFn: (row) => (row.updated_at ? new Date(row.updated_at).getTime() || 0 : 0),
        meta: { label: '更新时间' } as AdminColumnMeta,
        cell: ({ row }) => (
          <span
            className="whitespace-nowrap text-[13px] tabular-nums text-[var(--a-fg-muted)]"
            title={formatFullDateTime(row.original.updated_at)}
          >
            {formatCompactDateTime(row.original.updated_at)}
          </span>
        ),
      },
      {
        id: 'actions',
        header: '操作',
        size: 96,
        enableSorting: false,
        enableHiding: false,
        meta: { align: 'right', stickyRight: true, label: '操作' } as AdminColumnMeta,
        cell: ({ row }) => (
          <div className="inline-flex items-center justify-end gap-1.5 whitespace-nowrap">
            <Button
              variant="outline"
              size="xs"
              onClick={(event) => {
                event.stopPropagation();
                openTicket(row.original);
              }}
            >
              {canUpdate ? '处理' : '查看'}
            </Button>
          </div>
        ),
      },
    ],
    [canUpdate, openTicket],
  );

  const hasFilters = Boolean(queryInput.trim() || debouncedQuery || statusFilter !== 'all');

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        title="用户反馈工单"
        count={rows.length}
        description="查看与回复用户提交的问题反馈与截图附件"
      />

      <FilterBar className="justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <div className="w-full sm:w-72">
            <Input
              id="feedback-search-input"
              name="q"
              aria-label="搜索用户、标题或描述"
              placeholder="搜索用户、标题或描述…"
              value={queryInput}
              onChange={(event) => setQueryInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') handleSearch();
              }}
              startIcon={<Search className="h-3.5 w-3.5" />}
              endIcon={
                queryInput ? (
                  <button
                    type="button"
                    aria-label="清空搜索"
                    onClick={() => {
                      setQueryInput('');
                      setDebouncedQuery('');
                    }}
                    className="rounded p-0.5 text-[var(--a-fg-muted)] hover:text-[var(--a-fg)]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                ) : undefined
              }
            />
          </div>

          <div className="w-[calc(50%-0.25rem)] sm:w-36">
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger aria-label="按工单状态筛选">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">全部状态</SelectItem>
                {STATUSES.map((item) => (
                  <SelectItem key={item.key} value={item.key}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <Button variant="secondary" size="sm" onClick={handleSearch}>
            搜索
          </Button>

          {hasFilters && (
            <Button variant="ghost" size="sm" onClick={handleReset}>
              <RotateCcw className="h-3.5 w-3.5" />
              重置
            </Button>
          )}
        </div>

        <Button
          variant="outline"
          size="icon"
          aria-label="刷新反馈工单"
          title="刷新反馈工单"
          onClick={() => void load()}
          disabled={loading}
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
        </Button>
      </FilterBar>

      <DataTable
        columns={columns}
        data={rows}
        highlightQuery={debouncedQuery}
        loading={loading}
        error={error}
        onRetry={() => void load()}
        emptyTitle="暂无反馈工单"
        emptyDescription="可尝试调整筛选条件或稍后刷新。"
        heightMode="viewport"
        enableSorting
        enableColumnVisibility
        columnVisibilityStorageKey="star_admin_feedback_columns_v1"
        getRowId={(row) => String(row.id)}
        onRowDoubleClick={openTicket}
      />

      <Dialog
        open={Boolean(selected)}
        onOpenChange={(open) => {
          if (!open && !saving) setSelected(null);
        }}
      >
        <DialogContent size="xl">
          <DialogHeader>
            <DialogTitle className="flex flex-wrap items-center gap-2">
              <span>{canUpdate ? '处理反馈工单' : '查看反馈工单'} #{selected?.id}</span>
              {selected && (
                <Badge tone={STATUS_TONES[selected.status] || 'neutral'} dot>
                  {getStatusLabel(selected.status)}
                </Badge>
              )}
            </DialogTitle>
            {selected && (
              <DialogDescription>
                用户 #{selected.user_id}
                {selected.category_id ? ` · 分类：${selected.category_id}` : ''}
                {selected.updated_at ? ` · 更新于 ${formatFullDateTime(selected.updated_at)}` : ''}
              </DialogDescription>
            )}
          </DialogHeader>

          <DialogBody className="space-y-4">
            {selected && (
              <>
                <div className="rounded-xl border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-4">
                  <div className="text-[14px] font-semibold text-[var(--a-fg)]">
                    {selected.title}
                  </div>
                  {selected.content && (
                    <div className="mt-2 whitespace-pre-wrap text-[13px] leading-relaxed text-[var(--a-fg-muted)]">
                      {selected.content}
                    </div>
                  )}
                </div>

                {messages.length > 0 && (
                  <div className="space-y-2.5">
                    <div className="text-xs font-medium text-[var(--a-fg-muted)]">
                      沟通记录（{messages.length}）
                    </div>
                    {messages.map((message) => {
                      const isAdmin = message.role === 'admin';
                      return (
                        <div
                          key={message.id}
                          className={
                            isAdmin
                              ? 'rounded-xl border border-[var(--a-primary-soft-border)] bg-[var(--a-primary-soft)] p-3.5 text-[13px]'
                              : 'rounded-xl border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-3.5 text-[13px]'
                          }
                        >
                          <div className="mb-1.5 flex items-center justify-between gap-2">
                            <Badge tone={isAdmin ? 'primary' : 'neutral'}>
                              {isAdmin ? '管理员' : '用户'}
                            </Badge>
                            {message.created_at && (
                              <span className="text-[11.5px] tabular-nums text-[var(--a-fg-subtle)]">
                                {formatFullDateTime(message.created_at)}
                              </span>
                            )}
                          </div>
                          {message.content && (
                            <div className="whitespace-pre-wrap leading-relaxed text-[var(--a-fg)]">
                              {message.content}
                            </div>
                          )}
                          {message.attachments.length > 0 && (
                            <div className="mt-2.5 flex flex-wrap gap-2">
                              {message.attachments.map((attachment) => {
                                const url = attachmentUrls[attachment.id];
                                if (url) {
                                  return (
                                    <button
                                      key={attachment.id}
                                      type="button"
                                      onClick={() => openAdminImageViewer(url, '用户上传截图')}
                                      className="group overflow-hidden rounded-lg border border-[var(--a-border)] bg-[var(--a-surface)] transition-colors hover:border-[var(--a-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--a-primary)]"
                                    >
                                      <img
                                        src={url}
                                        alt="用户上传截图"
                                        className="max-h-40 max-w-[260px] object-contain"
                                      />
                                    </button>
                                  );
                                }
                                if (!canReadAttachments) {
                                  return (
                                    <Badge key={attachment.id} tone="neutral">
                                      无附件查看权限
                                    </Badge>
                                  );
                                }
                                return (
                                  <Badge
                                    key={attachment.id}
                                    tone={attachmentsLoading ? 'neutral' : 'warning'}
                                  >
                                    {attachmentsLoading ? '截图加载中…' : '截图加载失败'}
                                  </Badge>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="space-y-3.5 pt-1">
                  <FormField htmlFor="feedback-status-select" label="状态">
                    <Select
                      value={nextStatus}
                      onValueChange={setNextStatus}
                      disabled={!canUpdate}
                    >
                      <SelectTrigger id="feedback-status-select" aria-label="选择工单状态">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {STATUSES.map((item) => (
                          <SelectItem key={item.key} value={item.key}>
                            {item.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </FormField>

                  <FormField htmlFor="feedback-public-reply" label="公开回复（用户可见）">
                    <Textarea
                      id="feedback-public-reply"
                      value={reply}
                      onChange={(event) => setReply(event.target.value)}
                      rows={4}
                      readOnly={!canUpdate}
                      placeholder={canUpdate ? '输入对用户的公开回复内容（留空则仅更新状态与备注）…' : '无回复权限'}
                    />
                  </FormField>

                  <FormField htmlFor="feedback-internal-remark" label="内部备注（用户不可见）">
                    <Textarea
                      id="feedback-internal-remark"
                      value={internalRemark}
                      onChange={(event) => setInternalRemark(event.target.value)}
                      rows={3}
                      readOnly={!canUpdate}
                      placeholder={canUpdate ? '仅管理员可见的内部处理备注…' : '暂无内部备注'}
                    />
                  </FormField>
                </div>
              </>
            )}
          </DialogBody>

          <DialogFooter>
            <Button variant="ghost" disabled={saving} onClick={() => setSelected(null)}>
              关闭
            </Button>
            {canUpdate && (
              <Button variant="primary" loading={saving} onClick={() => void handleSave()}>
                保存
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default FeedbackManagePage;
