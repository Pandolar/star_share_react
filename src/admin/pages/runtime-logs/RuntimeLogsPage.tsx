import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw, Search, X } from 'lucide-react';
import adminApiService from '../../../services/adminApi';
import { CardsSkeleton, ErrorState, FilterBar, PageHeader } from '../../components';
import {
  Badge,
  Button,
  CodeBlock,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../ui';

interface RuntimeLogFile {
  name: string;
  bytes: number;
  modified_at: number;
}

const LEVELS = ['ALL', 'DEBUG', 'INFO', 'WARNING', 'ERROR', 'CRITICAL'];

const formatBytes = (bytes: number): string =>
  bytes < 1024 * 1024 ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;

const RuntimeLogsPage: React.FC = () => {
  const [file, setFile] = useState('app');
  const [level, setLevel] = useState('');
  const [lines, setLines] = useState<string[]>([]);
  const [files, setFiles] = useState<RuntimeLogFile[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [tail, fileList] = await Promise.all([
        adminApiService.getRuntimeLogs({ file, level, lines: 300 }),
        adminApiService.getRuntimeLogFiles(),
      ]);
      if (tail.code !== 20000) throw new Error(tail.msg || '运行日志加载失败');
      if (fileList.code !== 20000) throw new Error(fileList.msg || '日志文件列表加载失败');
      setLines(Array.isArray(tail.data?.lines) ? tail.data.lines : []);
      setFiles(Array.isArray(fileList.data?.files) ? fileList.data.files : []);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '运行日志加载失败');
    } finally {
      setLoading(false);
    }
  }, [file, level]);

  const visibleLines = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return needle ? lines.filter((line) => line.toLowerCase().includes(needle)) : lines;
  }, [lines, search]);

  useEffect(() => {
    void load();
  }, [load]);

  const logText =
    visibleLines.join('\n') || (search ? '当前尾部日志中没有匹配项' : '暂无运行日志');

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        title="运行日志"
        description="只读查看当前 app / access 日志尾部；业务审计仍在「审计日志」。"
        actions={
          <Button variant="outline" size="sm" loading={loading} onClick={() => void load()}>
            <RefreshCw className="h-3.5 w-3.5" />
            刷新
          </Button>
        }
      />

      <FilterBar>
        <div className="w-40">
          <Select value={file} onValueChange={setFile}>
            <SelectTrigger aria-label="日志文件">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="app">应用运行日志</SelectItem>
              <SelectItem value="access">HTTP 访问日志</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="w-36">
          <Select
            value={level || 'ALL'}
            onValueChange={(selected) => setLevel(selected === 'ALL' ? '' : selected)}
          >
            <SelectTrigger aria-label="日志级别">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {LEVELS.map((item) => (
                <SelectItem key={item} value={item}>
                  {item === 'ALL' ? '全部级别' : item}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="w-full sm:w-72">
          <Input
            aria-label="筛选已加载日志"
            placeholder="仅筛选当前尾部 300 行…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            startIcon={<Search className="h-3.5 w-3.5" />}
            endIcon={
              search ? (
                <button
                  type="button"
                  aria-label="清除筛选"
                  onClick={() => setSearch('')}
                  className="rounded p-0.5 text-[var(--a-fg-muted)] hover:text-[var(--a-fg)]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              ) : undefined
            }
          />
        </div>
      </FilterBar>

      <div className="flex min-h-0 flex-1 flex-col gap-3 px-4 pb-4 md:px-6">
        {files.length > 0 && (
          <div className="flex shrink-0 flex-wrap gap-1.5">
            {files.slice(0, 12).map((item) => (
              <Badge key={item.name} tone="neutral" className="tabular-nums">
                {item.name} · {formatBytes(item.bytes)}
              </Badge>
            ))}
          </div>
        )}

        {loading && lines.length === 0 ? (
          <CardsSkeleton compact rows={6} label="正在读取日志…" />
        ) : error ? (
          <ErrorState message={error} onRetry={() => void load()} />
        ) : (
          <CodeBlock
            code={logText}
            language="bash"
            title={`${file}.log · 最近 ${visibleLines.length} 行`}
            maxHeight="calc(100dvh - 280px)"
          />
        )}

        <p className="shrink-0 text-xs text-[var(--a-fg-subtle)]">
          最多显示最后 300 行。查询不会读取请求体、Token、密码或附件内容。
        </p>
      </div>
    </div>
  );
};

export default RuntimeLogsPage;
