import React, { useMemo } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import dayjs from 'dayjs';
import {
  Ban,
  CheckCircle,
  Copy,
  Edit,
  Eye,
  Gift,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import type {
  CDK,
  Package as PackageType,
  UpdateCDKRequest,
} from '../../../types/admin';
import {
  DataTable,
  FormField,
  InfoGrid,
  UserIdentityCell,
  type AdminColumnMeta,
  type InfoItem,
} from '../../components';
import {
  Alert,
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
  Separator,
  Textarea,
  type BadgeProps,
} from '../../ui';

export interface CDKUsageRecord {
  id?: number;
  created_at?: string;
  user_id?: number;
  user_email_masked?: string;
  source_domain?: string | null;
  ip_address?: string | null;
  user_agent?: string | null;
  [key: string]: unknown;
}

export interface CDKCreateFormState {
  number: string;
  expires_days: string;
  package_id?: number;
  distributor_id: number | null;
  redeem_scope: 'platform' | 'public_white' | 'distributor' | '';
  remarks: string;
}

export const getCDKDisplayStatus = (
  cdk: CDK,
): 'unused' | 'used' | 'disabled' | 'expired' => {
  if (
    cdk.status === 'unused' &&
    cdk.expires_at &&
    dayjs(cdk.expires_at).isBefore(dayjs())
  ) {
    return 'expired';
  }
  return cdk.status;
};

const STATUS_TONE_MAP: Record<string, BadgeProps['tone']> = {
  unused: 'success',
  used: 'neutral',
  expired: 'danger',
  disabled: 'danger',
};

const STATUS_LABEL_MAP: Record<string, string> = {
  unused: '未使用',
  used: '已使用',
  expired: '已过期',
  disabled: '已停用',
};

export function renderCDKStatusBadge(cdk: CDK): React.ReactNode {
  const status = getCDKDisplayStatus(cdk);
  return (
    <Badge tone={STATUS_TONE_MAP[status] || 'neutral'} dot>
      {STATUS_LABEL_MAP[status] || status}
    </Badge>
  );
}

const digitsOnly = (value: string) => value.replace(/[^0-9]/g, '');

export interface CDKCreateDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  form: CDKCreateFormState;
  setForm: React.Dispatch<React.SetStateAction<CDKCreateFormState>>;
  packages: PackageType[];
  packagesLoading: boolean;
  packagesError: string;
  onReloadPackages: () => void;
  distributors: Array<{ id: number; username: string }>;
  submitting: boolean;
  onSubmit: () => void;
}

export const CDKCreateDialog: React.FC<CDKCreateDialogProps> = ({
  open,
  onOpenChange,
  form,
  setForm,
  packages,
  packagesLoading,
  packagesError,
  onReloadPackages,
  distributors,
  submitting,
  onSubmit,
}) => (
  <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent size="lg">
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <Gift className="h-4 w-4 text-[var(--a-primary-text)]" />
          批量生成 CDK
        </DialogTitle>
        <DialogDescription>
          按套餐、有效期和使用范围批量生成兑换卡密。
        </DialogDescription>
      </DialogHeader>

      <DialogBody className="space-y-4">
        {packagesError && (
          <Alert tone="warning" title="套餐选项不可用">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>{packagesError}</span>
              <Button
                size="xs"
                variant="outline"
                onClick={onReloadPackages}
                loading={packagesLoading}
              >
                <RefreshCw className="h-3 w-3" />
                重新加载
              </Button>
            </div>
          </Alert>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FormField label="生成数量" required htmlFor="cdk-create-number">
            <Input
              id="cdk-create-number"
              inputMode="numeric"
              placeholder="请输入生成数量（1-10000）"
              value={form.number}
              onChange={(e) =>
                setForm((current) => ({
                  ...current,
                  number: digitsOnly(e.target.value),
                }))
              }
            />
          </FormField>

          <FormField
            label="有效期（天）"
            hint="0 或留空表示永不过期，从生成时起算"
            htmlFor="cdk-create-expires"
          >
            <Input
              id="cdk-create-expires"
              inputMode="numeric"
              placeholder="0 或留空 = 永不过期"
              value={form.expires_days}
              onChange={(e) =>
                setForm((current) => ({
                  ...current,
                  expires_days: digitsOnly(e.target.value),
                }))
              }
            />
          </FormField>
        </div>

        <FormField label="使用范围">
          <Select
            value={form.redeem_scope || 'platform'}
            onValueChange={(value) =>
              setForm((current) => ({
                ...current,
                redeem_scope: value as CDKCreateFormState['redeem_scope'],
                distributor_id:
                  value === 'distributor' ? current.distributor_id : null,
              }))
            }
          >
            <SelectTrigger aria-label="使用范围">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="platform">平台自营</SelectItem>
              <SelectItem value="public_white">通用白牌</SelectItem>
              <SelectItem value="distributor">分销商官方站</SelectItem>
            </SelectContent>
          </Select>
        </FormField>

        <FormField label="关联套餐" required>
          <Select
            value={form.package_id ? String(form.package_id) : ''}
            onValueChange={(value) =>
              setForm((current) => ({
                ...current,
                package_id: value ? Number(value) : undefined,
              }))
            }
            disabled={!packages.length || packagesLoading}
          >
            <SelectTrigger aria-label="关联套餐">
              <SelectValue
                placeholder={
                  packagesLoading
                    ? '正在加载套餐…'
                    : packages.length
                      ? '选择关联套餐'
                      : '暂无可用套餐'
                }
              />
            </SelectTrigger>
            <SelectContent>
              {packages.map((pkg) => (
                <SelectItem key={pkg.id} value={String(pkg.id)}>
                  {pkg.package_name} - ¥{pkg.price}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FormField>

        {form.redeem_scope === 'distributor' && (
          <FormField label="归属分销商" required>
            <Select
              value={form.distributor_id ? String(form.distributor_id) : ''}
              onValueChange={(value) =>
                setForm((current) => ({
                  ...current,
                  distributor_id: value ? Number(value) : null,
                }))
              }
            >
              <SelectTrigger aria-label="归属分销商">
                <SelectValue placeholder="选择归属分销商" />
              </SelectTrigger>
              <SelectContent>
                {distributors.map((d) => (
                  <SelectItem key={d.id} value={String(d.id)}>
                    {d.username}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>
        )}

        <FormField label="备注" htmlFor="cdk-create-remarks">
          <Textarea
            id="cdk-create-remarks"
            rows={2}
            placeholder="请输入备注信息（可选）"
            value={form.remarks}
            onChange={(e) =>
              setForm((current) => ({ ...current, remarks: e.target.value }))
            }
          />
        </FormField>
      </DialogBody>

      <DialogFooter>
        <Button
          variant="ghost"
          disabled={submitting}
          onClick={() => onOpenChange(false)}
        >
          取消
        </Button>
        <Button
          variant="primary"
          loading={submitting}
          disabled={packagesLoading || !packages.length}
          onClick={onSubmit}
        >
          生成
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
);

export interface CDKEditDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  cdk: CDK | null;
  form: Partial<UpdateCDKRequest>;
  setForm: React.Dispatch<React.SetStateAction<Partial<UpdateCDKRequest>>>;
  extendDaysInput: string;
  setExtendDaysInput: React.Dispatch<React.SetStateAction<string>>;
  submitting: boolean;
  onSubmit: () => void;
}

export const CDKEditDialog: React.FC<CDKEditDialogProps> = ({
  open,
  onOpenChange,
  cdk,
  form,
  setForm,
  extendDaysInput,
  setExtendDaysInput,
  submitting,
  onSubmit,
}) => (
  <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent size="md">
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <Edit className="h-4 w-4 text-[var(--a-primary-text)]" />
          编辑 CDK
        </DialogTitle>
        {cdk && (
          <DialogDescription className="font-mono">{cdk.cdk}</DialogDescription>
        )}
      </DialogHeader>

      <DialogBody className="space-y-4">
        <FormField label="CDK 状态">
          <Select
            value={form.status || 'unused'}
            onValueChange={(value) =>
              setForm((current) => ({
                ...current,
                status: value as 'used' | 'unused' | 'disabled',
              }))
            }
          >
            <SelectTrigger aria-label="CDK 状态">
              <SelectValue placeholder="选择 CDK 状态" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="used">已使用</SelectItem>
              <SelectItem value="unused">未使用</SelectItem>
              <SelectItem value="disabled">已停用</SelectItem>
            </SelectContent>
          </Select>
        </FormField>

        <FormField
          label="延期天数"
          hint="留空表示不修改到期时间，正数延长、负数缩短"
          htmlFor="cdk-edit-extend-days"
        >
          <Input
            id="cdk-edit-extend-days"
            type="number"
            step={1}
            placeholder="输入正数延长有效期，负数缩短有效期"
            value={extendDaysInput}
            onChange={(e) => {
              const raw = e.target.value;
              setExtendDaysInput(raw);
              if (raw.trim() === '') {
                setForm((current) => ({
                  ...current,
                  expires_days_extend: undefined,
                }));
              } else {
                const parsed = Number(raw);
                setForm((current) => ({
                  ...current,
                  expires_days_extend: Number.isNaN(parsed)
                    ? undefined
                    : parsed,
                }));
              }
            }}
          />
        </FormField>

        <FormField label="备注" htmlFor="cdk-edit-remarks">
          <Textarea
            id="cdk-edit-remarks"
            rows={3}
            placeholder="请输入备注信息"
            value={form.remarks || ''}
            onChange={(e) =>
              setForm((current) => ({ ...current, remarks: e.target.value }))
            }
          />
        </FormField>
      </DialogBody>

      <DialogFooter>
        <Button
          variant="ghost"
          disabled={submitting}
          onClick={() => onOpenChange(false)}
        >
          取消
        </Button>
        <Button variant="primary" loading={submitting} onClick={onSubmit}>
          保存
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
);

export interface CDKDetailDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  cdk: CDK | null;
  packages: PackageType[];
  usageLogs: CDKUsageRecord[];
  usageLoading: boolean;
  canUpdate: boolean;
  canDelete: boolean;
  onCopy: (code: string) => void;
  onToggleStatus: (cdk: CDK, status: 'unused' | 'disabled') => void;
  onEdit: (cdk: CDK) => void;
  onDelete: (cdk: CDK) => void;
}

export const CDKDetailDialog: React.FC<CDKDetailDialogProps> = ({
  open,
  onOpenChange,
  cdk,
  packages,
  usageLogs,
  usageLoading,
  canUpdate,
  canDelete,
  onCopy,
  onToggleStatus,
  onEdit,
  onDelete,
}) => {
  const usageColumns = useMemo<ColumnDef<CDKUsageRecord, unknown>[]>(
    () => [
      {
        id: 'created_at',
        header: '兑换时间',
        size: 168,
        meta: { label: '兑换时间' } as AdminColumnMeta,
        cell: ({ row }) => (
          <span className="whitespace-nowrap font-mono text-xs text-[var(--a-fg-muted)]">
            {row.original.created_at
              ? dayjs(row.original.created_at).format('YYYY-MM-DD HH:mm:ss')
              : '—'}
          </span>
        ),
      },
      {
        id: 'user',
        header: '用户',
        meta: { label: '用户' } as AdminColumnMeta,
        cell: ({ row }) =>
          row.original.user_id || row.original.user_email_masked ? (
            <UserIdentityCell
              size="sm"
              userId={row.original.user_id}
              email={row.original.user_email_masked}
            />
          ) : (
            <span className="text-[13px] text-[var(--a-fg-subtle)]">—</span>
          ),
      },
      {
        id: 'source_domain',
        header: '来源域名',
        meta: { label: '来源域名' } as AdminColumnMeta,
        cell: ({ row }) => (
          <span className="break-all text-[13px] text-[var(--a-fg-muted)]">
            {row.original.source_domain || '—'}
          </span>
        ),
      },
      {
        id: 'ip_address',
        header: 'IP',
        size: 140,
        meta: { label: 'IP' } as AdminColumnMeta,
        cell: ({ row }) => (
          <span className="font-mono text-xs text-[var(--a-fg-muted)]">
            {row.original.ip_address || '—'}
          </span>
        ),
      },
    ],
    [],
  );

  const infoItems = useMemo<InfoItem[]>(() => {
    if (!cdk) return [];
    const packageName =
      cdk.package_name ||
      packages.find((p) => p.id === cdk.package_id)?.package_name ||
      `套餐ID: ${cdk.package_id}`;
    const isExpired = Boolean(
      cdk.expires_at && dayjs(cdk.expires_at).isBefore(dayjs()),
    );

    const items: InfoItem[] = [
      { label: 'CDK ID', value: cdk.id, mono: true },
      { label: '关联套餐', value: packageName },
      {
        label: '所属代理',
        value: cdk.distributor_id
          ? cdk.distributor_name || `代理#${cdk.distributor_id}`
          : '自营',
      },
      { label: '批次', value: cdk.batch_id || '—', mono: Boolean(cdk.batch_id) },
      {
        label: '创建时间',
        value: dayjs(cdk.created_at).format('YYYY-MM-DD HH:mm:ss'),
        mono: true,
      },
      {
        label: '有效期',
        value: cdk.expires_at ? (
          <span className="font-mono">
            {dayjs(cdk.expires_at).format('YYYY-MM-DD HH:mm:ss')}
            {isExpired && (
              <span className="ml-2 font-sans text-xs text-[var(--a-danger)]">
                (已过期)
              </span>
            )}
          </span>
        ) : (
          <span className="text-[var(--a-fg-subtle)]">永不过期</span>
        ),
      },
      {
        label: '使用次数',
        value: `${cdk.use_count || 0} / ${cdk.max_uses || 1}`,
        mono: true,
      },
      {
        label: '最近兑换来源',
        value: cdk.latest_source_domain || '历史记录 / 未知来源',
      },
    ];

    if (cdk.used_at) {
      items.push({
        label: '最近使用时间',
        value: dayjs(cdk.used_at).format('YYYY-MM-DD HH:mm:ss'),
        mono: true,
      });
    }

    if (cdk.user_id) {
      items.push({
        label: '使用用户',
        value: (
          <span>
            {cdk.user_username || cdk.user_email || `ID: ${cdk.user_id}`}
            {cdk.user_username && cdk.user_email && (
              <span className="ml-1.5 text-[var(--a-fg-muted)]">
                ({cdk.user_email})
              </span>
            )}
          </span>
        ),
      });
    }

    return items;
  }, [cdk, packages]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Eye className="h-4 w-4 text-[var(--a-primary-text)]" />
            CDK 详情
          </DialogTitle>
        </DialogHeader>

        <DialogBody className="space-y-4">
          {cdk && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--a-border)] bg-[var(--a-surface-subtle)] px-3.5 py-2.5">
                <div className="flex min-w-0 items-center gap-2">
                  <code className="break-all font-mono text-[13.5px] font-semibold text-[var(--a-fg)]">
                    {cdk.cdk}
                  </code>
                  <Button
                    size="iconSm"
                    variant="ghost"
                    aria-label="复制 CDK"
                    title="复制 CDK"
                    onClick={() => onCopy(cdk.cdk)}
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </Button>
                </div>
                {renderCDKStatusBadge(cdk)}
              </div>

              <InfoGrid items={infoItems} />

              {cdk.remarks && (
                <Alert tone="info" title="备注">
                  {cdk.remarks}
                </Alert>
              )}

              <Separator />

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[13px] font-semibold text-[var(--a-fg)]">
                    兑换记录
                  </span>
                  <span className="text-xs tabular-nums text-[var(--a-fg-muted)]">
                    累计 {cdk.redemption_count || usageLogs.length} 次
                  </span>
                </div>

                <div className="overflow-hidden rounded-xl border border-[var(--a-border)]">
                  <DataTable
                    columns={usageColumns}
                    data={usageLogs}
                    loading={usageLoading}
                    heightMode="auto"
                    maxHeight="360px"
                    emptyTitle="暂无兑换记录"
                    skeletonRows={3}
                    getRowId={(row, index) => String(row.id ?? index)}
                  />
                </div>
              </div>
            </>
          )}
        </DialogBody>

        <DialogFooter className="flex-wrap">
          {canUpdate && cdk && (
            <Button
              variant={cdk.status === 'disabled' ? 'outline' : 'warningSoft'}
              onClick={() =>
                onToggleStatus(
                  cdk,
                  cdk.status === 'disabled' ? 'unused' : 'disabled',
                )
              }
            >
              {cdk.status === 'disabled' ? (
                <>
                  <CheckCircle className="h-3.5 w-3.5 text-[var(--a-success)]" />
                  启用
                </>
              ) : (
                <>
                  <Ban className="h-3.5 w-3.5" />
                  停用
                </>
              )}
            </Button>
          )}
          {canUpdate && cdk && (
            <Button
              variant="outline"
              onClick={() => {
                onOpenChange(false);
                onEdit(cdk);
              }}
            >
              <Edit className="h-3.5 w-3.5" />
              编辑
            </Button>
          )}
          {canDelete && cdk && (
            <Button
              variant="dangerSoft"
              onClick={() => {
                onOpenChange(false);
                onDelete(cdk);
              }}
            >
              <Trash2 className="h-3.5 w-3.5" />
              删除
            </Button>
          )}
          <Button variant="primary" onClick={() => onOpenChange(false)}>
            关闭
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
