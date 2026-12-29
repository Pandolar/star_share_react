import React, { useEffect, useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import adminApiService from '../../../services/adminApi';
import type { User, UserOwnerOption } from '../../../types/admin';
import { cn } from '../../lib/cn';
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
import { FieldLabel, Input, Textarea } from '../../ui/input';
import { adminToast } from '../../ui/toaster';
import { ownershipLabel } from './helpers';

interface Props {
  user: User | null;
  onClose: () => void;
  onChanged: () => Promise<void> | void;
}

export const UserOwnershipDialog: React.FC<Props> = ({ user, onClose, onChanged }) => {
  const [owners, setOwners] = useState<UserOwnerOption[] | null>(null);
  const [filterText, setFilterText] = useState('');
  const [target, setTarget] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!user) {
      setTarget(null);
      setReason('');
      setFilterText('');
      setError('');
      return;
    }
    let active = true;
    setOwners(null);
    setError('');
    adminApiService
      .getUserOwners()
      .then((resp) => {
        if (!active) return;
        if (resp.code !== 20000) setError(resp.msg || '无法获取可分配的分销商');
        else setOwners(resp.data || []);
      })
      .catch(() => {
        if (active) setError('分销商加载失败，请关闭后重试');
      });
    return () => {
      active = false;
    };
  }, [user]);

  const options = useMemo(() => {
    if (!user) return [];
    const list = (owners ?? [])
      .filter((o) => o.id !== user.owner_distributor_id)
      .map((o) => ({
        key: String(o.id),
        label: `${o.username} #${o.id} · ${o.parent_distributor_id ? '二级' : '一级'} · ${o.hostname}`,
      }));
    if (user.membership_type !== 'standard') {
      list.unshift({ key: 'self', label: '自营' });
    }
    return list;
  }, [owners, user]);

  const filteredOptions = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    if (!q) return options;
    return options.filter((o) => o.label.toLowerCase().includes(q));
  }, [options, filterText]);

  const selected = options.find((o) => o.key === target);

  const submit = async () => {
    if (!user || !selected || !reason.trim() || saving || user.membership_version == null) return;
    setSaving(true);
    setError('');
    try {
      const resp = await adminApiService.changeUserOwner({
        id: user.id,
        membership_version: user.membership_version,
        owner_distributor_id: selected.key === 'self' ? null : Number(selected.key),
        reason: reason.trim(),
      });
      if (resp.code !== 20000) {
        setError(resp.msg || '修改归属失败');
        return;
      }
      adminToast.success(resp.msg || '用户归属已修改');
      onClose();
      await onChanged();
    } catch {
      setError('未能确认修改结果，请刷新用户列表后核对。');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={Boolean(user)} onOpenChange={(open) => !open && !saving && onClose()}>
      <DialogContent size="md" hideClose={saving}>
        <DialogHeader>
          <DialogTitle>修改用户归属</DialogTitle>
          <DialogDescription>用户需在新归属对应站点重新登录，已有订单分佣与套餐权益不变。</DialogDescription>
        </DialogHeader>
        <DialogBody className="space-y-4">
          {user && (
            <div className="rounded-lg border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-3 text-xs">
              <div className="font-medium text-[var(--a-fg)] break-all">
                {user.email || user.username || '未设置邮箱'} · #{user.id}
              </div>
              <div className="mt-1 text-[var(--a-fg-muted)]">当前归属：{ownershipLabel(user)}</div>
            </div>
          )}

          <div>
            <FieldLabel htmlFor="owner-search" required>选择新归属</FieldLabel>
            <Input
              id="owner-search"
              placeholder="搜索自营、分销商账号、编号或域名"
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              startIcon={<Search className="h-3.5 w-3.5" />}
              disabled={!owners || saving}
            />
            <div className="mt-2 max-h-40 overflow-y-auto rounded-lg border border-[var(--a-border)] bg-[var(--a-surface)] p-1">
              {!owners && !error ? (
                <div className="py-4 text-center text-xs text-[var(--a-fg-muted)]">正在加载可用归属…</div>
              ) : filteredOptions.length === 0 ? (
                <div className="py-4 text-center text-xs text-[var(--a-fg-muted)]">没有匹配的可用分销商</div>
              ) : (
                filteredOptions.map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    disabled={saving}
                    onClick={() => setTarget(item.key)}
                    className={cn(
                      'flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-left text-xs transition-colors',
                      target === item.key
                        ? 'bg-[var(--a-primary-soft)] font-medium text-[var(--a-primary-text)]'
                        : 'text-[var(--a-fg)] hover:bg-[var(--a-surface-hover)]',
                    )}
                  >
                    <span className="truncate">{item.label}</span>
                  </button>
                ))
              )}
            </div>
          </div>

          <div>
            <FieldLabel htmlFor="owner-reason" required>修改原因</FieldLabel>
            <Textarea
              id="owner-reason"
              rows={2}
              maxLength={500}
              placeholder="例如：核实注册渠道后纠正误分配"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              disabled={saving}
            />
          </div>

          {selected && (
            <p className="text-xs text-[var(--a-fg-muted)]">
              将转至：<strong className="text-[var(--a-fg)]">{selected.label}</strong>
            </p>
          )}
          {error && (
            <p role="alert" className="text-xs text-[var(--a-danger)]">
              {error}
            </p>
          )}
        </DialogBody>
        <DialogFooter>
          <Button variant="ghost" disabled={saving} onClick={onClose}>
            取消
          </Button>
          <Button
            variant="primary"
            loading={saving}
            disabled={!selected || !reason.trim()}
            onClick={() => void submit()}
          >
            确认修改归属
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
