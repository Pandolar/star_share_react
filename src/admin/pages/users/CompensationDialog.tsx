import React, { useEffect, useState } from 'react';
import { Gift } from 'lucide-react';
import adminApiService from '../../../services/adminApi';
import type { User } from '../../../types/admin';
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../ui/select';
import { adminToast } from '../../ui/toaster';

interface Props {
  user: User | null;
  packageLevels: Array<{ level: string; category: string }>;
  onClose: () => void;
  onGranted: () => Promise<void> | void;
}

export const CompensationDialog: React.FC<Props> = ({
  user,
  packageLevels,
  onClose,
  onGranted,
}) => {
  const [selectedLevel, setSelectedLevel] = useState('');
  const [days, setDays] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!user) {
      setSelectedLevel('');
      setDays('');
    }
  }, [user]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (!selectedLevel) {
      adminToast.warning('请选择补偿等级');
      return;
    }
    const numDays = parseInt(days, 10);
    if (!numDays || numDays <= 0) {
      adminToast.warning('请输入有效的补偿天数');
      return;
    }
    const [level, category] = selectedLevel.split('|');
    setSubmitting(true);
    try {
      const resp = await adminApiService.grantCompensation({
        user_id: user.id,
        level: level || '',
        days: numDays,
        category: category || 'GPT',
      });
      if (resp.code === 20000) {
        adminToast.success(resp.msg || '补偿成功');
        onClose();
        await onGranted();
      } else {
        adminToast.error(resp.msg || '补偿失败');
      }
    } catch (err: unknown) {
      const msg =
        err && typeof err === 'object' && 'response' in err
          ? ((err as { response?: { data?: { msg?: string } } }).response?.data?.msg || '补偿失败')
          : '补偿失败';
      adminToast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={Boolean(user)} onOpenChange={(open) => !open && !submitting && onClose()}>
      <DialogContent size="md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Gift className="h-4 w-4 text-[var(--a-warning)]" />
            补偿套餐
          </DialogTitle>
          <DialogDescription>补偿时长将作为该等级套餐排队，在现有套餐消耗完后自动生效。</DialogDescription>
        </DialogHeader>
        <form onSubmit={(e) => void handleSubmit(e)}>
          <DialogBody className="space-y-4">
            {user && (
              <div className="rounded-lg border border-[var(--a-border)] bg-[var(--a-surface-subtle)] px-3.5 py-2.5 text-xs">
                <div className="font-medium text-[var(--a-fg)]">
                  {user.username || user.email} <span className="font-mono text-[var(--a-fg-subtle)]">#{user.id}</span>
                </div>
                {user.email && <div className="mt-0.5 text-[var(--a-fg-muted)]">{user.email}</div>}
              </div>
            )}

            <div>
              <FieldLabel required>补偿等级</FieldLabel>
              <Select value={selectedLevel} onValueChange={setSelectedLevel}>
                <SelectTrigger aria-label="补偿等级">
                  <SelectValue placeholder="选择补偿的套餐等级" />
                </SelectTrigger>
                <SelectContent>
                  {packageLevels.map((pl) => (
                    <SelectItem key={`${pl.level}|${pl.category}`} value={`${pl.level}|${pl.category}`}>
                      {pl.level}（{pl.category}）
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="mt-1 text-[11px] text-[var(--a-fg-subtle)]">仅列出系统中存在套餐的等级</p>
            </div>

            <div>
              <FieldLabel htmlFor="comp-days" required>补偿天数</FieldLabel>
              <Input
                id="comp-days"
                type="number"
                min={1}
                step={1}
                placeholder="例如：3"
                value={days}
                onChange={(e) => setDays(e.target.value)}
                required
              />
            </div>
          </DialogBody>
          <DialogFooter>
            <Button variant="ghost" disabled={submitting} onClick={onClose}>
              取消
            </Button>
            <Button type="submit" variant="primary" loading={submitting}>
              确认补偿
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
