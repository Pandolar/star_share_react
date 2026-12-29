import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import {
  Eye,
  FileClock,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Settings2,
  X,
} from 'lucide-react';
import adminApiService from '../../../services/adminApi';
import type {
  AuditLogCatalogItem,
  AuditLogRecord,
  AuditLogRetentionMode,
  AuditLogRetentionPolicy,
} from '../../../types/admin';
import { useAdminAuth } from '../../../contexts/AdminAuthContext';
import {
  DataTable,
  FilterBar,
  InfoGrid,
  PageHeader,
  type AdminColumnMeta,
} from '../../components';
import { cn } from '../../lib/cn';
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
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SimpleTooltip,
  type BadgeProps,
} from '../../ui';

const RETENTION_OPTIONS: Array<{ key: AuditLogRetentionMode; label: string }> = [
  { key: 'forever', label: '永久保留' },
  { key: 'days', label: '按时间保留' },
  { key: 'count', label: '按最新条数保留' },
];

const retentionMode = (
  policy: AuditLogRetentionPolicy,
  logType: string,
): AuditLogRetentionMode => policy[logType]?.mode || 'forever';

const retentionLabel = (policy: AuditLogRetentionPolicy, logType: string): string => {
  const rule = policy[logType];
  if (!rule) return '永久保留';
  return rule.mode === 'days'
    ? `保留近 ${rule.value} 天`
    : `保留最新 ${rule.value.toLocaleString('zh-CN')} 条`;
};

const RESULT_LABELS: Record<string, string> = {
  success: '成功',
  invalid_credentials: '账密错误',
  disabled: '账号禁用',
  login_forbidden: '禁止登录',
  logout: '退出登录',
  admin_recharge: '管理员充值',
  login: '登录',
  admin_deduct: '管理员扣减',
  generate_cdk: '生成卡密扣款',
  create: '新增',
  update: '修改',
  rename: '改名',
  publish: '发布',
  unpublish: '撤回',
  delete: '删除',
};

const TYPE_TONES: Record<string, BadgeProps['tone']> = {
  distributor_auth: 'warning',
  user_session: 'primary',
  distributor_balance: 'success',
  cdk_usage: 'primary',
  article_management: 'primary',
};

const formatValue = (value: unknown): string => {
  if (value === null || value === undefined || value === '') return '-';
  if (typeof value === 'object') return JSON.stringify(value, null, 2);
  if (typeof value === 'boolean') return value ? '是' : '否';
  return String(value);
};

const describeLog = (record: AuditLogRecord): string => {
  const data = record.data;
  if (record.type === 'distributor_auth') {
    return `${data.username || '未知账号'} · ${RESULT_LABELS[String(data.result || '')] || data.result || '未知结果'}`;
  }
  if (record.type === 'user_session') {
    return `用户 #${record.user_id ?? '-'} · ${RESULT_LABELS[String(data.action || '')] || data.action || '会话变更'}${data.deleted ? ' · 已清理服务端缓存' : ''}`;
  }
  if (record.type === 'distributor_balance') {
    const amount = Number(data.change_amount || 0);
    return `${RESULT_LABELS[String(data.action || '')] || data.action || '余额变动'} · ${amount >= 0 ? '+' : ''}${amount.toFixed(2)} 元`;
  }
  if (record.type === 'cdk_usage') {
    return `兑换 ${data.cdk_code || `CDK #${record.ref_id ?? '-'}`} · 套餐 #${data.package_id ?? '-'}`;
  }
  if (record.type === 'article_management') {
    const action = RESULT_LABELS[String(data.action || '')] || data.action || '内容变更';
    return `${action}文章 ${data.title || data.identifier || '-'} · /star/doc/${data.identifier || '-'}`;
  }
  return (
    Object.entries(data)
      .slice(0, 2)
      .map(([key, value]) => `${key}: ${formatValue(value)}`)
      .join(' · ') || '无附加信息'
  );
};

const resultTone = (record: AuditLogRecord): BadgeProps['tone'] => {
  const result = String(record.data.result || record.data.action || '');
  if (result === 'success' || result === 'admin_recharge') return 'success';
  if (result === 'invalid_credentials' || result === 'disabled' || result === 'login_forbidden') {
    return 'danger';
  }
  if (result === 'admin_deduct' || result === 'generate_cdk') return 'warning';
  return 'neutral';
};

interface AuditDetailFieldRow {
  key: string;
  value: unknown;
}

const AuditLogsPage: React.FC = () => {
  const { can } = useAdminAuth();
  const canUpdateRetention = can('audit.retention.update');

  const [rows, setRows] = useState<AuditLogRecord[]>([]);
  const [catalog, setCatalog] = useState<AuditLogCatalogItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [total, setTotal] = useState(0);
  const [type, setType] = useState('all');
  const [queryInput, setQueryInput] = useState('');
  const [query, setQuery] = useState('');
  const [userIdInput, setUserIdInput] = useState('');
  const [refIdInput, setRefIdInput] = useState('');
  const [userId, setUserId] = useState<number | undefined>();
  const [refId, setRefId] = useState<number | undefined>();

  const [selected, setSelected] = useState<AuditLogRecord | null>(null);
  const [retention, setRetention] = useState<AuditLogRetentionPolicy>({});
  const [retentionDraft, setRetentionDraft] = useState<AuditLogRetentionPolicy>({});
  const [retentionOpen, setRetentionOpen] = useState(false);
  const [retentionSaving, setRetentionSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const response = await adminApiService.getAuditLogs({
        current_page: page,
        page_size: pageSize,
        ...(type !== 'all' ? { type } : {}),
        ...(query ? { querystring: query } : {}),
        ...(userId !== undefined ? { user_id: userId } : {}),
        ...(refId !== undefined ? { ref_id: refId } : {}),
      });
      if (response.code !== 20000 || !response.data) {
        const message = response.msg || '获取审计日志失败';
        setLoadError(message);
        adminToast.error(message);
        return;
      }
      setRows(Array.isArray(response.data.list) ? response.data.list : []);
      setCatalog(Array.isArray(response.data.catalog) ? response.data.catalog : []);
      setTotal(Number(response.total) || 0);
      const nextRetention = response.data.retention || {};
      setRetention(nextRetention);
      if (!retentionOpen) setRetentionDraft(nextRetention);
    } catch (error: unknown) {
      const errObj = error as { response?: { data?: { msg?: string } }; message?: string };
      const message = errObj?.response?.data?.msg || errObj?.message || '获取审计日志失败';
      setLoadError(message);
      adminToast.error(message);
    } finally {
      setLoading(false);
    }
  }, [page, pageSize, query, refId, retentionOpen, type, userId]);

  useEffect(() => {
    void load();
  }, [load]);

  const totalAcrossTypes = useMemo(
    () => catalog.reduce((sum, item) => sum + Number(item.count || 0), 0),
    [catalog],
  );

  const typeOptions = useMemo(
    () => [
      {
        type: 'all',
        label: '全部日志',
        group: '全部',
        description: '查看全部类型的审计和业务日志。',
        count: totalAcrossTypes,
      },
      ...catalog,
    ],
    [catalog, totalAcrossTypes],
  );

  const applyFilters = () => {
    const parsedUserId = userIdInput.trim() ? Number(userIdInput) : undefined;
    const parsedRefId = refIdInput.trim() ? Number(refIdInput) : undefined;
    if (parsedUserId !== undefined && (!Number.isInteger(parsedUserId) || parsedUserId < 1)) {
      adminToast.warning('用户ID必须是正整数');
      return;
    }
    if (parsedRefId !== undefined && (!Number.isInteger(parsedRefId) || parsedRefId < 1)) {
      adminToast.warning('关联ID必须是正整数');
      return;
    }
    const nextQuery = queryInput.trim();
    if (page === 1 && query === nextQuery && userId === parsedUserId && refId === parsedRefId) {
      void load();
      return;
    }
    setPage(1);
    setQuery(nextQuery);
    setUserId(parsedUserId);
    setRefId(parsedRefId);
  };

  const resetFilters = () => {
    setPage(1);
    setType('all');
    setQueryInput('');
    setQuery('');
    setUserIdInput('');
    setRefIdInput('');
    setUserId(undefined);
    setRefId(undefined);
  };

  const openRetention = () => {
    setRetentionDraft(retention);
    setRetentionOpen(true);
  };

  const setRetentionModeValue = (logType: string, mode: AuditLogRetentionMode) => {
    setRetentionDraft((current) => {
      if (mode === 'forever') {
        const next = { ...current };
        delete next[logType];
        return next;
      }
      return {
        ...current,
        [logType]: { mode, value: mode === 'days' ? 30 : 10000 },
      };
    });
  };

  const setRetentionNumberValue = (logType: string, value: string) => {
    setRetentionDraft((current) => {
      const rule = current[logType];
      if (!rule) return current;
      return { ...current, [logType]: { ...rule, value: Number(value) } };
    });
  };

  const saveRetention = async () => {
    for (const [logType, rule] of Object.entries(retentionDraft)) {
      const maximum = rule.mode === 'days' ? 3650 : 10000000;
      if (!Number.isInteger(rule.value) || rule.value < 1 || rule.value > maximum) {
        adminToast.warning(
          `${catalog.find((item) => item.type === logType)?.label || logType}的保留数值必须是 1-${maximum.toLocaleString('zh-CN')} 的整数`,
        );
        return;
      }
    }
    setRetentionSaving(true);
    try {
      const response = await adminApiService.updateAuditLogRetention(retentionDraft);
      if (response.code !== 20000) {
        adminToast.error(response.msg || '保存日志保留策略失败');
        return;
      }
      const nextRetention = response.data.retention || {};
      setRetention(nextRetention);
      setRetentionDraft(nextRetention);
      setRetentionOpen(false);
      adminToast.success(
        `保留策略已保存，本次清理 ${Number(response.data.deleted || 0).toLocaleString('zh-CN')} 条历史日志`,
      );
      await load();
    } catch (error: unknown) {
      const errObj = error as { response?: { data?: { msg?: string } }; message?: string };
      adminToast.error(errObj?.response?.data?.msg || errObj?.message || '保存日志保留策略失败');
    } finally {
      setRetentionSaving(false);
    }
  };

  const logColumns = useMemo<ColumnDef<AuditLogRecord, unknown>[]>(
    () => [
      {
        id: 'time_type',
        header: '时间 / 类型',
        size: 190,
        enableSorting: true,
        enableHiding: false,
        accessorFn: (row) => (row.created_at ? new Date(row.created_at).getTime() : 0),
        meta: { label: '时间 / 类型' } as AdminColumnMeta,
        cell: ({ row }) => {
          const record = row.original;
          return (
            <div className="space-y-1">
              <p className="whitespace-nowrap text-[13px] tabular-nums text-[var(--a-fg)]">
                {record.created_at || '-'}
              </p>
              <Badge tone={TYPE_TONES[record.type] || 'neutral'}>{record.type_label}</Badge>
            </div>
          );
        },
      },
      {
        id: 'target',
        header: '对象',
        size: 175,
        enableSorting: true,
        accessorFn: (row) => row.id,
        meta: { label: '对象' } as AdminColumnMeta,
        cell: ({ row }) => {
          const record = row.original;
          return (
            <div className="space-y-0.5 text-[12.5px] tabular-nums">
              <p className="font-medium text-[var(--a-fg)]">日志 #{record.id}</p>
              <p className="text-[var(--a-fg-muted)]">
                用户 {record.user_id ?? '-'} · 关联 {record.ref_id ?? '-'}
              </p>
            </div>
          );
        },
      },
      {
        id: 'summary',
        header: '摘要',
        size: 360,
        enableSorting: false,
        meta: { label: '摘要' } as AdminColumnMeta,
        cell: ({ row }) => {
          const record = row.original;
          const resultKey = String(record.data.result || record.data.action || '');
          return (
            <div className="max-w-md space-y-1">
              <p className="text-[13.5px] text-[var(--a-fg)]">{describeLog(record)}</p>
              {Boolean(resultKey) && (
                <Badge tone={resultTone(record)}>{RESULT_LABELS[resultKey] || resultKey}</Badge>
              )}
            </div>
          );
        },
      },
      {
        id: 'source',
        header: '来源',
        size: 210,
        enableSorting: false,
        meta: { label: '来源' } as AdminColumnMeta,
        cell: ({ row }) => {
          const record = row.original;
          const ipText = String(record.data.ip || record.data.ip_address || '-');
          const agentText = String(record.data.operator || record.data.user_agent || '-');
          return (
            <div className="max-w-[210px] space-y-0.5 text-[12px]">
              <p className="truncate font-mono text-[var(--a-fg)]" title={ipText}>
                {ipText}
              </p>
              <p className="truncate text-[var(--a-fg-muted)]" title={agentText}>
                {agentText}
              </p>
            </div>
          );
        },
      },
      {
        id: 'actions',
        header: '详情',
        size: 84,
        enableSorting: false,
        enableHiding: false,
        meta: { align: 'right', stickyRight: true, label: '详情' } as AdminColumnMeta,
        cell: ({ row }) => (
          <div className="flex justify-end">
            <Button
              variant="outline"
              size="iconSm"
              aria-label={`查看日志 ${row.original.id} 详情`}
              title="查看详情"
              onClick={() => setSelected(row.original)}
            >
              <Eye className="h-3.5 w-3.5" />
            </Button>
          </div>
        ),
      },
    ],
    [],
  );

  const detailFieldRows = useMemo<AuditDetailFieldRow[]>(() => {
    if (!selected) return [];
    return Object.entries(selected.data).map(([key, value]) => ({ key, value }));
  }, [selected]);

  const detailFieldColumns = useMemo<ColumnDef<AuditDetailFieldRow, unknown>[]>(
    () => [
      {
        id: 'key',
        header: '字段',
        size: 180,
        enableSorting: false,
        meta: { label: '字段' } as AdminColumnMeta,
        cell: ({ row }) => (
          <code className="rounded bg-[var(--a-surface-subtle)] px-1.5 py-0.5 font-mono text-[12px] text-[var(--a-fg)]">
            {row.original.key}
          </code>
        ),
      },
      {
        id: 'value',
        header: '内容',
        enableSorting: false,
        meta: { label: '内容' } as AdminColumnMeta,
        cell: ({ row }) => {
          const formatted = formatValue(row.original.value);
          const isMultiline = formatted.includes('\n');
          return (
            <pre
              className={cn(
                'whitespace-pre-wrap break-all text-[13px] text-[var(--a-fg)]',
                isMultiline ? 'font-mono text-[12px]' : 'font-sans',
              )}
            >
              {formatted}
            </pre>
          );
        },
      },
    ],
    [],
  );

  const hasFilters = Boolean(
    type !== 'all' ||
      queryInput.trim() ||
      query.trim() ||
      userIdInput.trim() ||
      refIdInput.trim() ||
      userId !== undefined ||
      refId !== undefined,
  );

  const selectedResultKey = selected
    ? String(selected.data.result || selected.data.action || '')
    : '';

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        title="审计日志"
        count={total}
        description="统一查看安全审计、资金流水和关键业务记录"
        actions={
          canUpdateRetention ? (
            <SimpleTooltip content="按日志类型设置永久、按天或按最新条数保留" side="bottom">
              <Button variant="outline" size="sm" onClick={openRetention}>
                <Settings2 className="h-3.5 w-3.5" />
                保留策略
              </Button>
            </SimpleTooltip>
          ) : undefined
        }
      />

      {typeOptions.length > 0 && (
        <div className="grid grid-cols-1 gap-2.5 px-4 pb-3.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 md:px-6 md:pb-4">
          {typeOptions.map((item) => {
            const active = type === item.type;
            return (
              <button
                key={item.type}
                type="button"
                onClick={() => {
                  setType(item.type);
                  setPage(1);
                }}
                className={cn(
                  'min-w-0 cursor-pointer rounded-xl border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--a-primary)]',
                  active
                    ? 'border-[var(--a-primary)] bg-[var(--a-primary-soft)]'
                    : 'border-[var(--a-border)] bg-[var(--a-surface-subtle)] hover:border-[var(--a-border-strong)] hover:bg-[var(--a-surface-hover)]',
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-[13px] font-semibold text-[var(--a-fg)]">
                    {item.label}
                  </span>
                  <Badge tone={active ? 'primary' : 'neutral'}>
                    {Number(item.count || 0).toLocaleString('zh-CN')}
                  </Badge>
                </div>
                <p className="mt-1 line-clamp-2 text-[11.5px] leading-relaxed text-[var(--a-fg-muted)]">
                  {item.description}
                </p>
                <p className="mt-2 text-[11px] font-medium text-[var(--a-primary-text)]">
                  {retentionLabel(retention, item.type)}
                </p>
              </button>
            );
          })}
        </div>
      )}

      <FilterBar className="justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <div className="w-full sm:w-80">
            <Input
              aria-label="搜索账号、IP、卡密、操作人或日志内容"
              placeholder="搜索账号、IP、卡密、操作人或日志内容"
              value={queryInput}
              onChange={(e) => setQueryInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') applyFilters();
              }}
              startIcon={<Search className="h-3.5 w-3.5" />}
              endIcon={
                queryInput ? (
                  <button
                    type="button"
                    aria-label="清空搜索"
                    onClick={() => {
                      setQueryInput('');
                      setQuery('');
                      setPage(1);
                    }}
                    className="rounded p-0.5 text-[var(--a-fg-muted)] hover:text-[var(--a-fg)]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                ) : undefined
              }
            />
          </div>

          <div className="w-[calc(50%-0.25rem)] sm:w-40">
            <Select
              value={type}
              onValueChange={(val) => {
                setType(val);
                setPage(1);
              }}
            >
              <SelectTrigger aria-label="日志类型">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {typeOptions.map((item) => (
                  <SelectItem key={item.type} value={item.type}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="w-[calc(50%-0.25rem)] sm:w-28">
            <Input
              aria-label="用户ID"
              inputMode="numeric"
              placeholder="用户ID"
              value={userIdInput}
              onChange={(e) => setUserIdInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') applyFilters();
              }}
            />
          </div>

          <div className="w-[calc(50%-0.25rem)] sm:w-28">
            <Input
              aria-label="关联ID"
              inputMode="numeric"
              placeholder="关联ID"
              value={refIdInput}
              onChange={(e) => setRefIdInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') applyFilters();
              }}
            />
          </div>

          <Button variant="secondary" size="sm" onClick={applyFilters}>
            查询
          </Button>

          {hasFilters && (
            <Button variant="ghost" size="sm" onClick={resetFilters}>
              <RotateCcw className="h-3.5 w-3.5" />
              重置
            </Button>
          )}
        </div>

        <Button
          variant="outline"
          size="icon"
          aria-label="刷新审计日志"
          title="刷新审计日志"
          onClick={() => void load()}
          disabled={loading}
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
        </Button>
      </FilterBar>

      <DataTable
        columns={logColumns}
        data={rows}
        highlightQuery={query}
        loading={loading}
        error={loadError}
        onRetry={() => void load()}
        emptyTitle="没有符合条件的日志"
        emptyDescription="可尝试切换日志类型或放宽检索条件。"
        heightMode="viewport"
        enableSorting
        enableColumnVisibility
        columnVisibilityStorageKey="star_admin_audit_logs_columns_v1"
        getRowId={(row) => String(row.id)}
        onRowDoubleClick={(record) => setSelected(record)}
        page={page}
        pageSize={pageSize}
        total={total}
        pageSizeOptions={[10, 20, 50, 100]}
        onPageChange={setPage}
        onPageSizeChange={(nextSize) => {
          setPageSize(nextSize);
          setPage(1);
        }}
      />

      <Dialog open={retentionOpen} onOpenChange={setRetentionOpen}>
        <DialogContent size="lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Settings2 className="h-4 w-4 text-[var(--a-primary-text)]" />
              审计日志保留策略
            </DialogTitle>
            <DialogDescription>
              每种日志独立设置。保存后立即清理一次，系统每天 03:20 自动执行；永久保留不会删除历史数据。
            </DialogDescription>
          </DialogHeader>

          <DialogBody className="space-y-3">
            {catalog.map((item) => {
              const mode = retentionMode(retentionDraft, item.type);
              const rule = retentionDraft[item.type];
              return (
                <div
                  key={item.type}
                  className="grid grid-cols-1 items-center gap-3 rounded-xl border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-3.5 sm:grid-cols-[minmax(0,1.4fr)_150px_130px]"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-[13.5px] font-medium text-[var(--a-fg)]">{item.label}</p>
                      <Badge tone="neutral">
                        当前 {item.count.toLocaleString('zh-CN')} 条
                      </Badge>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-[var(--a-fg-muted)]">
                      {item.description}
                    </p>
                  </div>

                  <Select
                    value={mode}
                    disabled={item.type === 'site_management'}
                    onValueChange={(val) =>
                      setRetentionModeValue(item.type, val as AuditLogRetentionMode)
                    }
                  >
                    <SelectTrigger aria-label={`${item.label}保留方式`}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {RETENTION_OPTIONS.map((option) => (
                        <SelectItem key={option.key} value={option.key}>
                          {option.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>

                  {mode === 'forever' ? (
                    <p className="text-xs text-[var(--a-fg-muted)]">不自动删除</p>
                  ) : (
                    <Input
                      type="number"
                      min={1}
                      max={mode === 'days' ? 3650 : 10000000}
                      value={String(rule?.value || '')}
                      onChange={(e) => setRetentionNumberValue(item.type, e.target.value)}
                      endIcon={
                        <span className="whitespace-nowrap text-xs text-[var(--a-fg-subtle)]">
                          {mode === 'days' ? '天' : '条'}
                        </span>
                      }
                      aria-label={`${item.label}保留${mode === 'days' ? '天数' : '条数'}`}
                    />
                  )}
                </div>
              );
            })}
          </DialogBody>

          <DialogFooter>
            <Button
              variant="ghost"
              size="sm"
              disabled={retentionSaving}
              onClick={() => setRetentionOpen(false)}
            >
              取消
            </Button>
            {canUpdateRetention && (
              <Button
                variant="primary"
                size="sm"
                loading={retentionSaving}
                onClick={() => void saveRetention()}
              >
                <Save className="h-3.5 w-3.5" />
                保存并立即清理
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Sheet open={Boolean(selected)} onOpenChange={(open) => !open && setSelected(null)}>
        <SheetContent side="right" widthClassName="w-full sm:max-w-[700px]">
          <SheetHeader>
            <div className="flex flex-wrap items-center gap-2">
              <FileClock className="h-4 w-4 text-[var(--a-primary-text)]" />
              <SheetTitle>日志详情 #{selected?.id}</SheetTitle>
              {selected && (
                <Badge tone={TYPE_TONES[selected.type] || 'neutral'}>{selected.type_label}</Badge>
              )}
              {selected && selectedResultKey && (
                <Badge tone={resultTone(selected)}>
                  {RESULT_LABELS[selectedResultKey] || selectedResultKey}
                </Badge>
              )}
            </div>
            {selected && <SheetDescription>{describeLog(selected)}</SheetDescription>}
          </SheetHeader>

          {selected && (
            <SheetBody className="space-y-5">
              <InfoGrid
                items={[
                  { label: '类型', value: `${selected.type_label}（${selected.type}）` },
                  { label: '发生时间', value: selected.created_at || '-' },
                  { label: '用户 ID', value: selected.user_id ?? '-', mono: true },
                  { label: '关联 ID', value: selected.ref_id ?? '-', mono: true },
                ]}
              />

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-[13px] font-semibold text-[var(--a-fg)]">附加字段明细</h3>
                  <span className="text-xs tabular-nums text-[var(--a-fg-muted)]">
                    共 {detailFieldRows.length} 项
                  </span>
                </div>
                <div className="overflow-hidden rounded-xl border border-[var(--a-border)]">
                  <DataTable
                    columns={detailFieldColumns}
                    data={detailFieldRows}
                    emptyTitle="无附加字段"
                    heightMode="auto"
                    maxHeight="360px"
                    getRowId={(row) => row.key}
                  />
                </div>
              </div>
            </SheetBody>
          )}

          <SheetFooter>
            <Button variant="primary" size="sm" onClick={() => setSelected(null)}>
              关闭
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </div>
  );
};

export default AuditLogsPage;
