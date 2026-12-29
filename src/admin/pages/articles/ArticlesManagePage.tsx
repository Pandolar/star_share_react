import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FC, ReactNode } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import {
  Bold,
  ChevronDown,
  Code2,
  Copy,
  ExternalLink,
  FileCode2,
  FilePlus2,
  FileText,
  Heading2,
  Image as ImageIcon,
  Italic,
  Link as LinkIcon,
  List,
  ListOrdered,
  Maximize2,
  Minimize2,
  Quote,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Table2,
  Trash2,
  X,
} from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import rehypeRaw from 'rehype-raw';
import rehypeSanitize from 'rehype-sanitize';
import remarkGfm from 'remark-gfm';
import adminApiService from '../../../services/adminApi';
import type { ArticleStatus, ArticleSummary, SaveArticleRequest } from '../../../types/admin';
import { useAdminAuth } from '../../../contexts/AdminAuthContext';
import {
  CardsSkeleton,
  DataTable,
  FilterBar,
  FormField,
  PageHeader,
  RowActions,
  SegmentedControl,
  type AdminColumnMeta,
} from '../../components';
import { formatCompactDateTime, formatFullDateTime } from '../../lib/format';
import {
  adminToast,
  Alert,
  Button,
  ConfirmDialog,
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
  SimpleTooltip,
  StatusDot,
  Textarea,
  type ConfirmRequest,
} from '../../ui';

const EMPTY_ARTICLE: SaveArticleRequest = {
  identifier: '',
  title: '',
  description: '',
  content: '',
  status: 'draft',
};

type EditorMode = 'write' | 'split' | 'preview';

type MarkdownInsertion = {
  label: string;
  icon: ReactNode;
  before: string;
  after?: string;
  fallback?: string;
};

const MARKDOWN_TOOLS: MarkdownInsertion[] = [
  { label: '二级标题', icon: <Heading2 className="h-3.5 w-3.5" />, before: '## ', fallback: '标题' },
  { label: '粗体', icon: <Bold className="h-3.5 w-3.5" />, before: '**', after: '**', fallback: '粗体文字' },
  { label: '斜体', icon: <Italic className="h-3.5 w-3.5" />, before: '*', after: '*', fallback: '斜体文字' },
  { label: '无序列表', icon: <List className="h-3.5 w-3.5" />, before: '- ', fallback: '列表项' },
  { label: '有序列表', icon: <ListOrdered className="h-3.5 w-3.5" />, before: '1. ', fallback: '列表项' },
  { label: '引用', icon: <Quote className="h-3.5 w-3.5" />, before: '> ', fallback: '引用内容' },
  {
    label: '链接',
    icon: <LinkIcon className="h-3.5 w-3.5" />,
    before: '[',
    after: '](https://example.com)',
    fallback: '链接文字',
  },
  {
    label: '图片',
    icon: <ImageIcon className="h-3.5 w-3.5" />,
    before: '![',
    after: '](https://example.com/image.png)',
    fallback: '图片说明',
  },
  { label: '行内代码', icon: <Code2 className="h-3.5 w-3.5" />, before: '`', after: '`', fallback: 'code' },
  {
    label: '代码块',
    icon: <FileCode2 className="h-3.5 w-3.5" />,
    before: '```text\n',
    after: '\n```',
    fallback: '代码',
  },
  {
    label: '表格',
    icon: <Table2 className="h-3.5 w-3.5" />,
    before: '| 列一 | 列二 |\n| --- | --- |\n| 内容 | 内容 |\n',
  },
];

const publicUrl = (identifier: string): string => `${window.location.origin}/star/doc/${identifier}`;

const MarkdownPreview: FC<{
  article: Pick<SaveArticleRequest, 'title' | 'description' | 'content'>;
}> = ({ article }) => (
  <div className="min-h-0 flex-1 overflow-y-auto rounded-lg border border-[var(--a-border)] bg-[var(--a-surface)] p-5 sm:p-7">
    <div className="mb-5 border-b border-[var(--a-border)] pb-4">
      <h1 className="text-2xl font-bold leading-tight text-[var(--a-fg)]">
        {article.title || '未命名文章'}
      </h1>
      {article.description && (
        <p className="mt-1.5 text-sm text-[var(--a-fg-muted)]">{article.description}</p>
      )}
    </div>
    <div className="space-y-3.5 text-[14px] leading-7 text-[var(--a-fg-secondary)] [&_a]:text-[var(--a-primary-text)] [&_a]:underline [&_blockquote]:rounded-r-md [&_blockquote]:border-l-4 [&_blockquote]:border-[var(--a-primary)] [&_blockquote]:bg-[var(--a-surface-subtle)] [&_blockquote]:px-4 [&_blockquote]:py-2 [&_blockquote]:text-[var(--a-fg-muted)] [&_code]:rounded [&_code]:bg-[var(--a-surface-subtle)] [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-[12.5px] [&_code]:text-[var(--a-fg)] [&_h1]:text-2xl [&_h1]:font-bold [&_h1]:text-[var(--a-fg)] [&_h2]:border-b [&_h2]:border-[var(--a-border)] [&_h2]:pb-1.5 [&_h2]:text-xl [&_h2]:font-semibold [&_h2]:text-[var(--a-fg)] [&_h3]:text-base [&_h3]:font-semibold [&_h3]:text-[var(--a-fg)] [&_hr]:border-[var(--a-border)] [&_img]:max-w-full [&_img]:rounded-lg [&_li]:ml-5 [&_ol]:list-decimal [&_pre]:overflow-x-auto [&_pre]:rounded-lg [&_pre]:border [&_pre]:border-[var(--a-border)] [&_pre]:bg-[var(--a-surface-subtle)] [&_pre]:p-3.5 [&_pre_code]:bg-transparent [&_pre_code]:p-0 [&_strong]:text-[var(--a-fg)] [&_table]:w-full [&_table]:border-collapse [&_td]:border [&_td]:border-[var(--a-border)] [&_td]:px-2.5 [&_td]:py-1.5 [&_th]:border [&_th]:border-[var(--a-border)] [&_th]:bg-[var(--a-surface-subtle)] [&_th]:px-2.5 [&_th]:py-1.5 [&_th]:text-left [&_th]:font-semibold [&_th]:text-[var(--a-fg)] [&_ul]:list-disc">
      <ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeRaw, rehypeSanitize]}>
        {article.content || '*开始输入 Markdown 正文，预览会实时显示在这里。*'}
      </ReactMarkdown>
    </div>
  </div>
);

const ArticlesManagePage: FC = () => {
  const { can } = useAdminAuth();
  const canCreate = can('article.create');
  const canUpdate = can('article.update');
  const canPublish = can('article.publish');
  const canDelete = can('article.delete');

  const [rows, setRows] = useState<ArticleSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [queryInput, setQueryInput] = useState('');
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | ArticleStatus>('all');

  const [editorOpen, setEditorOpen] = useState(false);
  const [editorFullWidth, setEditorFullWidth] = useState(true);
  const [metaExpanded, setMetaExpanded] = useState(true);
  const [editorMode, setEditorMode] = useState<EditorMode>('split');
  const [editorLoading, setEditorLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusBusyId, setStatusBusyId] = useState<string | null>(null);
  const [currentIdentifier, setCurrentIdentifier] = useState<string | null>(null);
  const [form, setForm] = useState<SaveArticleRequest>(EMPTY_ARTICLE);
  const [confirmReq, setConfirmReq] = useState<ConfirmRequest | null>(null);
  const editorRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setQuery(queryInput.trim());
    }, 300);
    return () => window.clearTimeout(timer);
  }, [queryInput]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await adminApiService.getArticles();
      if (response.code !== 20000) throw new Error(response.msg || '获取文章失败');
      setRows(Array.isArray(response.data) ? response.data : []);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '获取文章失败';
      setRows([]);
      setError(msg);
      adminToast.error(msg);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const filteredRows = useMemo(() => {
    const needle = query.toLowerCase();
    return rows.filter((row) => {
      if (statusFilter !== 'all' && row.status !== statusFilter) return false;
      if (!needle) return true;
      return (
        row.title.toLowerCase().includes(needle) ||
        row.identifier.toLowerCase().includes(needle)
      );
    });
  }, [query, rows, statusFilter]);

  const openCreate = () => {
    setCurrentIdentifier(null);
    setForm({ ...EMPTY_ARTICLE });
    setEditorMode('split');
    setMetaExpanded(true);
    setEditorOpen(true);
  };

  const openEdit = useCallback(async (identifier: string) => {
    setEditorOpen(true);
    setEditorLoading(true);
    setEditorMode('split');
    try {
      const response = await adminApiService.getArticle(identifier);
      if (response.code !== 20000) throw new Error(response.msg || '获取文章详情失败');
      setCurrentIdentifier(identifier);
      setForm(response.data);
    } catch (err) {
      setEditorOpen(false);
      adminToast.error(err instanceof Error ? err.message : '获取文章详情失败');
    } finally {
      setEditorLoading(false);
    }
  }, []);

  const insertMarkdown = (tool: MarkdownInsertion) => {
    if (editorMode === 'preview') setEditorMode('split');
    const editor = editorRef.current;
    const start = editor?.selectionStart ?? form.content.length;
    const end = editor?.selectionEnd ?? form.content.length;
    const selected = form.content.slice(start, end) || tool.fallback || '';
    const addition = `${tool.before}${selected}${tool.after || ''}`;
    const nextContent = `${form.content.slice(0, start)}${addition}${form.content.slice(end)}`;
    setForm((current) => ({ ...current, content: nextContent }));
    window.setTimeout(() => {
      const nextCursor = start + tool.before.length + selected.length;
      editorRef.current?.focus();
      editorRef.current?.setSelectionRange(nextCursor, nextCursor);
    }, 0);
  };

  const validateForm = (): boolean => {
    const identifier = form.identifier.trim().toLowerCase();
    if (!/^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/.test(identifier)) {
      adminToast.warning('标识符仅支持小写字母、数字和中划线，长度1-64位');
      return false;
    }
    if (!form.title.trim()) {
      adminToast.warning('请填写文章标题');
      return false;
    }
    if (
      form.title.trim().length > 120 ||
      (form.description || '').trim().length > 300 ||
      form.content.length > 50000
    ) {
      adminToast.warning('标题、摘要或正文超过允许长度');
      return false;
    }
    return true;
  };

  const handleSave = async () => {
    if (!validateForm()) return;
    setSaving(true);
    const payload: SaveArticleRequest = {
      ...form,
      identifier: form.identifier.trim().toLowerCase(),
      title: form.title.trim(),
      description: (form.description || '').trim(),
    };
    try {
      const response = currentIdentifier
        ? await adminApiService.updateArticle(currentIdentifier, payload)
        : await adminApiService.createArticle(payload);
      if (response.code !== 20000) throw new Error(response.msg || '保存文章失败');
      const wasEditing = Boolean(currentIdentifier);
      setCurrentIdentifier(response.data.identifier);
      setForm(response.data);
      adminToast.success(wasEditing ? '文章保存成功' : '文章创建成功');
      await load();
    } catch (err) {
      adminToast.error(err instanceof Error ? err.message : '保存文章失败');
    } finally {
      setSaving(false);
    }
  };

  const changeStatus = useCallback(
    async (row: ArticleSummary, status: ArticleStatus) => {
      setSaving(true);
      setStatusBusyId(row.identifier);
      try {
        const detail = await adminApiService.getArticle(row.identifier);
        if (detail.code !== 20000) throw new Error(detail.msg || '获取文章详情失败');
        const response = await adminApiService.updateArticle(row.identifier, {
          ...detail.data,
          status,
        });
        if (response.code !== 20000) throw new Error(response.msg || '更新文章状态失败');
        adminToast.success(status === 'published' ? '文章已发布' : '文章已撤回为草稿');
        await load();
      } catch (err) {
        adminToast.error(err instanceof Error ? err.message : '更新文章状态失败');
      } finally {
        setSaving(false);
        setStatusBusyId(null);
      }
    },
    [load],
  );

  const openDeleteConfirm = useCallback(
    (row: ArticleSummary) => {
      setConfirmReq({
        title: '确认删除文章',
        danger: true,
        confirmLabel: '确认删除',
        description: `确定要删除“${row.title}”吗？\n\n删除后 /star/doc/${row.identifier} 将立即返回 404，且无法从系统配置恢复。`,
        onConfirm: async () => {
          try {
            const response = await adminApiService.deleteArticle(row.identifier, row.revision);
            if (response.code !== 20000) throw new Error(response.msg || '删除文章失败');
            adminToast.success('文章已删除');
            if (currentIdentifier === row.identifier) setEditorOpen(false);
            await load();
          } catch (err) {
            adminToast.error(err instanceof Error ? err.message : '删除文章失败');
          }
        },
      });
    },
    [currentIdentifier, load],
  );

  const copyLink = useCallback(async (identifier: string) => {
    try {
      await navigator.clipboard.writeText(publicUrl(identifier));
      adminToast.success('文章链接已复制');
    } catch {
      adminToast.error('复制失败，请手动复制文章链接');
    }
  }, []);

  const applySearch = () => setQuery(queryInput.trim());

  const handleReset = () => {
    setQueryInput('');
    setQuery('');
    setStatusFilter('all');
  };

  const columns = useMemo<ColumnDef<ArticleSummary, unknown>[]>(
    () => [
      {
        id: 'article',
        header: '文章',
        size: 320,
        enableSorting: true,
        enableHiding: false,
        accessorFn: (row) => row.title,
        meta: { label: '文章' } as AdminColumnMeta,
        cell: ({ row }) => {
          const article = row.original;
          return (
            <div className="min-w-[180px] max-w-[380px]">
              <div
                className="truncate text-[13.5px] font-medium text-[var(--a-fg)]"
                title={article.title}
              >
                {article.title}
              </div>
              <div
                className="mt-0.5 truncate text-[12px] text-[var(--a-fg-muted)]"
                title={article.description || '无摘要'}
              >
                {article.description || '无摘要'}
              </div>
            </div>
          );
        },
      },
      {
        id: 'identifier',
        header: '公开地址',
        size: 220,
        enableSorting: true,
        accessorFn: (row) => row.identifier,
        meta: { label: '公开地址' } as AdminColumnMeta,
        cell: ({ row }) => (
          <code className="rounded bg-[var(--a-surface-subtle)] px-1.5 py-0.5 font-mono text-xs text-[var(--a-fg)]">
            /star/doc/{row.original.identifier}
          </code>
        ),
      },
      {
        id: 'status',
        header: '状态',
        size: 100,
        enableSorting: true,
        accessorFn: (row) => row.status,
        meta: { label: '状态' } as AdminColumnMeta,
        cell: ({ row }) => (
          <StatusDot tone={row.original.status === 'published' ? 'success' : 'neutral'}>
            {row.original.status === 'published' ? '已发布' : '草稿'}
          </StatusDot>
        ),
      },
      {
        id: 'updated_at',
        header: '更新时间',
        size: 155,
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
        size: 112,
        enableSorting: false,
        enableHiding: false,
        meta: { align: 'right', stickyRight: true, label: '操作' } as AdminColumnMeta,
        cell: ({ row }) => {
          const article = row.original;
          const isPublished = article.status === 'published';
          const isStatusBusy = statusBusyId === article.identifier;

          return (
            <RowActions
              menuAriaLabel={`文章 ${article.title} 更多操作`}
              primary={
                canUpdate
                  ? {
                      label: '编辑',
                      onClick: () => void openEdit(article.identifier),
                    }
                  : {
                      label: '复制链接',
                      onClick: () => void copyLink(article.identifier),
                    }
              }
              items={[
                ...(canUpdate
                  ? [
                      {
                        key: 'copy',
                        label: '复制链接',
                        icon: <Copy className="h-3.5 w-3.5 text-[var(--a-fg-muted)]" />,
                        onSelect: () => void copyLink(article.identifier),
                      },
                    ]
                  : []),
                {
                  key: 'open',
                  label: '打开公开页',
                  icon: <ExternalLink className="h-3.5 w-3.5 text-[var(--a-fg-muted)]" />,
                  disabled: !isPublished,
                  onSelect: () =>
                    window.open(publicUrl(article.identifier), '_blank', 'noopener,noreferrer'),
                },
                {
                  key: 'publish',
                  label: isPublished ? '撤回为草稿' : '立即发布',
                  icon: <FileText className="h-3.5 w-3.5 text-[var(--a-fg-muted)]" />,
                  hidden: !canPublish,
                  disabled: saving || isStatusBusy,
                  onSelect: () =>
                    void changeStatus(article, isPublished ? 'draft' : 'published'),
                },
                {
                  key: 'delete',
                  label: '删除文章',
                  icon: <Trash2 className="h-3.5 w-3.5" />,
                  hidden: !canDelete,
                  danger: true,
                  onSelect: () => openDeleteConfirm(article),
                },
              ]}
            />
          );
        },
      },
    ],
    [canDelete, canPublish, canUpdate, changeStatus, copyLink, openDeleteConfirm, openEdit, saving, statusBusyId],
  );

  const hasFilters = Boolean(queryInput.trim() || query || statusFilter !== 'all');
  const canSaveEditor =
    !editorLoading &&
    (currentIdentifier ? canUpdate : canCreate) &&
    !(form.status === 'published' && !canPublish);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        title="文章管理"
        count={filteredRows.length}
        description="维护独立 Markdown 单页，不展示分类或其他文章"
        actions={
          canCreate ? (
            <Button variant="primary" size="sm" onClick={openCreate}>
              <FilePlus2 className="h-3.5 w-3.5" />
              新增文章
            </Button>
          ) : undefined
        }
      />

      <div className="px-4 pb-3 md:px-6">
        <Alert tone="info" title="公开地址规则">
          文章发布后通过 <code className="font-mono text-xs">/star/doc/标识符</code> 访问；草稿、撤回或删除后该地址返回 404。图片请使用可公开访问的 HTTPS 地址。
        </Alert>
      </div>

      <FilterBar className="justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <div className="w-full sm:w-72">
            <Input
              id="articles-search-input"
              name="q"
              aria-label="搜索标题或标识符"
              placeholder="搜索标题或标识符…"
              value={queryInput}
              onChange={(event) => setQueryInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') applySearch();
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
                    }}
                    className="rounded p-0.5 text-[var(--a-fg-muted)] hover:text-[var(--a-fg)]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                ) : undefined
              }
            />
          </div>

          <div className="w-[calc(50%-0.25rem)] sm:w-32">
            <Select
              value={statusFilter}
              onValueChange={(val) => setStatusFilter(val as 'all' | ArticleStatus)}
            >
              <SelectTrigger aria-label="按发布状态筛选">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">全部状态</SelectItem>
                <SelectItem value="published">已发布</SelectItem>
                <SelectItem value="draft">草稿</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <Button variant="secondary" size="sm" onClick={applySearch}>
            查询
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
          aria-label="刷新文章列表"
          title="刷新文章列表"
          onClick={() => void load()}
          disabled={loading}
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
        </Button>
      </FilterBar>

      <DataTable
        columns={columns}
        data={filteredRows}
        highlightQuery={query}
        loading={loading}
        error={error}
        onRetry={() => void load()}
        emptyTitle="暂无文章"
        emptyDescription={
          hasFilters ? '没有匹配当前筛选条件的文章，可尝试重置筛选。' : '点击右上角“新增文章”创建独立 Markdown 单页。'
        }
        heightMode="viewport"
        enableSorting
        enableColumnVisibility
        columnVisibilityStorageKey="star_admin_articles_columns_v1"
        getRowId={(row) => row.identifier}
        onRowDoubleClick={(row) => {
          if (canUpdate) void openEdit(row.identifier);
        }}
      />

      <Dialog
        open={editorOpen}
        onOpenChange={(open) => {
          if (!open && !saving) setEditorOpen(false);
        }}
      >
        <DialogContent size={editorFullWidth ? 'full' : 'wide'}>
          <DialogHeader className="flex-row items-center justify-between gap-3 py-3 pr-12">
            <div className="min-w-0">
              <DialogTitle className="flex items-center gap-2">
                <FileText className="h-4 w-4 shrink-0 text-[var(--a-primary-text)]" />
                <span className="truncate">
                  {currentIdentifier ? `编辑文章：${form.title || currentIdentifier}` : '新增文章'}
                </span>
              </DialogTitle>
              <DialogDescription className="truncate">
                支持 Markdown 语法与实时分屏预览 · {form.content.length.toLocaleString('zh-CN')} / 50,000 字符
              </DialogDescription>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              <Button
                variant="outline"
                size="xs"
                onClick={() => setMetaExpanded((prev) => !prev)}
              >
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform duration-150 ${
                    metaExpanded ? '' : '-rotate-90'
                  }`}
                />
                {metaExpanded ? '收起文章属性' : '展开文章属性'}
              </Button>
              <SimpleTooltip content={editorFullWidth ? '退出全宽' : '全宽显示'}>
                <Button
                  variant="outline"
                  size="xs"
                  onClick={() => setEditorFullWidth((prev) => !prev)}
                >
                  {editorFullWidth ? (
                    <>
                      <Minimize2 className="h-3.5 w-3.5" />
                      退出全宽
                    </>
                  ) : (
                    <>
                      <Maximize2 className="h-3.5 w-3.5" />
                      全宽
                    </>
                  )}
                </Button>
              </SimpleTooltip>
            </div>
          </DialogHeader>

          <DialogBody className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden py-3.5">
            {editorLoading ? (
              <CardsSkeleton compact rows={5} label="加载文章详情中…" />
            ) : (
              <>
                {metaExpanded && (
                  <div className="shrink-0 space-y-3 rounded-xl border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-3.5">
                    <div className="grid gap-3 md:grid-cols-12">
                      <FormField
                        htmlFor="article-title-input"
                        label="文章标题"
                        required
                        className="md:col-span-5"
                      >
                        <Input
                          id="article-title-input"
                          value={form.title}
                          onChange={(event) =>
                            setForm((current) => ({ ...current, title: event.target.value }))
                          }
                          maxLength={120}
                          placeholder="输入文章标题"
                        />
                      </FormField>

                      <FormField
                        htmlFor="article-identifier-input"
                        label="页面标识符"
                        required
                        className="md:col-span-4"
                        hint={`公开地址：/star/doc/${form.identifier || '标识符'}`}
                      >
                        <Input
                          id="article-identifier-input"
                          value={form.identifier}
                          onChange={(event) =>
                            setForm((current) => ({
                              ...current,
                              identifier: event.target.value.toLowerCase(),
                            }))
                          }
                          placeholder="getting-started"
                          maxLength={64}
                        />
                      </FormField>

                      <FormField
                        htmlFor="article-status-select"
                        label="发布状态"
                        className="md:col-span-3"
                      >
                        <Select
                          value={form.status}
                          onValueChange={(value) =>
                            setForm((current) => ({
                              ...current,
                              status: (value || 'draft') as ArticleStatus,
                            }))
                          }
                          disabled={!canPublish}
                        >
                          <SelectTrigger id="article-status-select" aria-label="选择发布状态">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="draft">草稿（公开页 404）</SelectItem>
                            <SelectItem value="published">已发布（公开可访问）</SelectItem>
                          </SelectContent>
                        </Select>
                      </FormField>
                    </div>

                    <FormField
                      htmlFor="article-description-input"
                      label={`SEO 摘要（${(form.description || '').length}/300）`}
                    >
                      <Textarea
                        id="article-description-input"
                        value={form.description || ''}
                        onChange={(event) =>
                          setForm((current) => ({ ...current, description: event.target.value }))
                        }
                        maxLength={300}
                        rows={1}
                        placeholder="简短描述文章内容（可选）"
                        className="min-h-[38px]"
                      />
                    </FormField>
                  </div>
                )}

                {currentIdentifier && currentIdentifier !== form.identifier && (
                  <Alert tone="warning" title="标识符已修改" className="shrink-0">
                    保存后旧地址 <code className="font-mono text-xs">/star/doc/{currentIdentifier}</code> 将立即失效，新地址为 <code className="font-mono text-xs">/star/doc/{form.identifier}</code>。
                  </Alert>
                )}

                <div className="flex shrink-0 flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1">
                    {MARKDOWN_TOOLS.map((tool) => (
                      <SimpleTooltip key={tool.label} content={tool.label} side="top">
                        <Button
                          variant="outline"
                          size="iconSm"
                          aria-label={tool.label}
                          onClick={() => insertMarkdown(tool)}
                        >
                          {tool.icon}
                        </Button>
                      </SimpleTooltip>
                    ))}
                  </div>

                  <SegmentedControl
                    value={editorMode}
                    onChange={(next) => setEditorMode(next as EditorMode)}
                    ariaLabel="编辑器视图"
                    items={[
                      { key: 'write', label: '编辑' },
                      { key: 'split', label: '分屏' },
                      { key: 'preview', label: '预览' },
                    ]}
                  />
                </div>

                <div
                  className={
                    editorMode === 'split'
                      ? 'grid min-h-0 flex-1 gap-3 lg:grid-cols-2'
                      : 'flex min-h-0 flex-1 flex-col'
                  }
                >
                  {editorMode !== 'preview' && (
                    <Textarea
                      ref={editorRef}
                      aria-label="Markdown 正文"
                      value={form.content}
                      onChange={(event) =>
                        setForm((current) => ({ ...current, content: event.target.value }))
                      }
                      maxLength={50000}
                      placeholder={'# 正文标题\n\n在这里输入 Markdown 内容...'}
                      className="h-full min-h-[360px] resize-none font-mono text-[13.5px] leading-6"
                    />
                  )}
                  {editorMode !== 'write' && <MarkdownPreview article={form} />}
                </div>
              </>
            )}
          </DialogBody>

          <DialogFooter>
            <Button variant="ghost" disabled={saving} onClick={() => setEditorOpen(false)}>
              关闭
            </Button>
            {currentIdentifier && form.status === 'published' && (
              <Button
                variant="outline"
                onClick={() =>
                  window.open(publicUrl(form.identifier), '_blank', 'noopener,noreferrer')
                }
              >
                <ExternalLink className="h-3.5 w-3.5" />
                打开公开页
              </Button>
            )}
            <Button
              variant="primary"
              loading={saving}
              disabled={!canSaveEditor}
              onClick={() => void handleSave()}
            >
              <Save className="h-3.5 w-3.5" />
              保存文章
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog request={confirmReq} onClose={() => setConfirmReq(null)} />
    </div>
  );
};

export default ArticlesManagePage;
