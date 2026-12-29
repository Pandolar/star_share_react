import React, { useEffect, useState } from 'react';
import { Search, Zap } from 'lucide-react';
import adminApiService from '../../../services/adminApi';
import type { User } from '../../../types/admin';
import { formatFullDateTime } from '../../lib/format';
import { Button } from '../../ui/button';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../ui/dialog';
import { FieldLabel, Input } from '../../ui/input';
import { adminToast } from '../../ui/toaster';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onExecuteClearLimit: (user: User) => Promise<boolean>;
  busy: boolean;
}

export const ClearLimitDialog: React.FC<Props> = ({
  open,
  onOpenChange,
  onExecuteClearLimit,
  busy,
}) => {
  const [keyword, setKeyword] = useState('');
  const [candidates, setCandidates] = useState<User[]>([]);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    if (!open) {
      setKeyword('');
      setCandidates([]);
    }
  }, [open]);

  const handleSearch = async () => {
    const q = keyword.trim();
    if (!q) {
      adminToast.warning('请输入邮箱、用户名或用户 ID');
      return;
    }
    setSearching(true);
    try {
      const fuzzy = await adminApiService.getUsers({ current_page: 1, page_size: 10, querystring: q });
      if (fuzzy.code !== 20000) throw new Error(fuzzy.msg || '搜索用户失败');
      let list = Array.isArray(fuzzy.data) ? fuzzy.data : [];

      if (/^\d+$/.test(q)) {
        const exact = await adminApiService.getUsers({ current_page: 1, page_size: 1, id: Number(q) });
        if (exact.code === 20000 && Array.isArray(exact.data)) {
          const merged = [...list, ...exact.data];
          list = merged.filter((u, idx, arr) => arr.findIndex((item) => item.id === u.id) === idx);
        }
      }

      setCandidates(list.length > 1 ? list : []);
      if (list.length === 1) {
        onOpenChange(false);
        await onExecuteClearLimit(list[0]);
      } else if (list.length === 0) {
        adminToast.warning('未找到匹配用户，请检查输入内容');
      }
    } catch (err) {
      adminToast.error(err instanceof Error ? err.message : '搜索用户失败');
      setCandidates([]);
    } finally {
      setSearching(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Zap className="h-4 w-4 text-[var(--a-primary-text)]" />
            一键解除限速
          </DialogTitle>
          <DialogDescription>
            输入邮箱、用户名或用户 ID 搜索；若唯一命中则立即执行解除限速、解封并加白。
          </DialogDescription>
        </DialogHeader>
        <DialogBody className="space-y-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
            <div className="flex-1">
              <FieldLabel htmlFor="clear-limit-keyword">邮箱 / 用户名 / 用户 ID</FieldLabel>
              <Input
                id="clear-limit-keyword"
                placeholder="支持模糊搜索或输入精确 ID"
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && void handleSearch()}
                startIcon={<Search className="h-3.5 w-3.5" />}
              />
            </div>
            <Button variant="primary" loading={searching} onClick={() => void handleSearch()}>
              搜索用户
            </Button>
          </div>

          {candidates.length > 0 ? (
            <div className="space-y-2">
              <p className="text-xs text-[var(--a-fg-muted)]">
                找到 {candidates.length} 位候选用户，请确认目标账号：
              </p>
              <div className="divide-y divide-[var(--a-border)] rounded-xl border border-[var(--a-border)]">
                {candidates.map((u) => (
                  <div key={u.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-[13px] font-medium text-[var(--a-fg)]">
                        <span className="truncate">{u.username || '未设置用户名'}</span>
                        <span className="font-mono text-xs text-[var(--a-fg-subtle)]">#{u.id}</span>
                      </div>
                      <div className="truncate text-xs text-[var(--a-fg-muted)]">{u.email}</div>
                      <div className="mt-0.5 text-[11px] text-[var(--a-fg-subtle)]">
                        状态：{u.status === 1 ? '正常' : '禁用'} · 注册于 {formatFullDateTime(u.created_at)}
                      </div>
                    </div>
                    <Button
                      variant="primary"
                      size="xs"
                      disabled={busy}
                      onClick={() => {
                        onOpenChange(false);
                        void onExecuteClearLimit(u);
                      }}
                    >
                      确认解除
                    </Button>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-[var(--a-border)] bg-[var(--a-surface-subtle)] px-4 py-6 text-center text-xs text-[var(--a-fg-muted)]">
              输入关键词点击搜索；唯一匹配结果将直接执行，多项结果会在此列出供确认。
            </div>
          )}
        </DialogBody>
        <DialogFooter>
          <Button variant="ghost" disabled={busy} onClick={() => onOpenChange(false)}>
            关闭
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
