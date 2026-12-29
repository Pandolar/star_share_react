import React, { useMemo } from 'react';
import { Plus, Trash2, UsersRound } from 'lucide-react';
import { FormField } from '../../../components';
import {
  Alert,
  Button,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
} from '../../../ui';

interface PackageOption {
  id: number;
  package_name: string;
  category: string;
  level: string;
}

interface TeamPlan {
  package_id: number;
  min_seats: number;
  max_seats: number;
  discount_rate: number;
}

interface TeamPlanConfig {
  enabled: boolean;
  min_seats: number;
  max_seats: number;
  plans: TeamPlan[];
}

interface Props {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  packages: PackageOption[];
}

const EMPTY_CONFIG: TeamPlanConfig = { enabled: false, min_seats: 2, max_seats: 200, plans: [] };
const newPlan = (): TeamPlan => ({ package_id: 0, min_seats: 2, max_seats: 5, discount_rate: 0.85 });

const parseConfig = (value: string): { config: TeamPlanConfig; error: string } => {
  try {
    const parsed = JSON.parse(value || '{}');
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.plans)) {
      return { config: EMPTY_CONFIG, error: '现有配置结构无效，请重新保存。' };
    }
    return {
      config: {
        enabled: parsed.enabled === true,
        min_seats: Number.isInteger(parsed.min_seats) ? parsed.min_seats : 2,
        max_seats: Number.isInteger(parsed.max_seats) ? parsed.max_seats : 200,
        plans: parsed.plans.map((plan: Partial<TeamPlan>) => ({ ...newPlan(), ...plan })),
      },
      error: '',
    };
  } catch {
    return { config: EMPTY_CONFIG, error: '现有配置不是合法 JSON，请重新保存。' };
  }
};

export const TeamPlanConfigEditor: React.FC<Props> = ({ value, onChange, disabled = false, packages }) => {
  const parsed = useMemo(() => parseConfig(value), [value]);
  const config = parsed.config;
  const emit = (next: TeamPlanConfig) => onChange(JSON.stringify(next, null, 2));
  const updatePlan = (index: number, patch: Partial<TeamPlan>) =>
    emit({
      ...config,
      plans: config.plans.map((plan, planIndex) => (planIndex === index ? { ...plan, ...patch } : plan)),
    });
  const selectedPackageIds = new Set(config.plans.map((plan) => plan.package_id).filter(Boolean));
  const invalidGlobalSeats =
    config.min_seats < 2 || config.max_seats > 200 || config.min_seats > config.max_seats;

  return (
    <div className="space-y-4">
      {parsed.error && (
        <Alert tone="danger" title="团队套餐配置需要修复">
          {parsed.error}
        </Alert>
      )}

      <div className="flex flex-col gap-3 rounded-xl border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2 text-[14px] font-medium text-[var(--a-fg)]">
            <UsersRound className="h-4 w-4 text-[var(--a-primary-text)]" />
            允许新增团队
          </div>
          <p className="mt-1 text-xs leading-relaxed text-[var(--a-fg-muted)]">
            关闭后隐藏新建入口，后端同时拒绝首次团队订单；存量团队权益、成员管理、续费和套餐调整不受影响。
          </p>
        </div>
        <Switch
          aria-label="是否允许新增团队"
          checked={config.enabled}
          onCheckedChange={(enabled) => emit({ ...config, enabled })}
          disabled={disabled}
        />
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <FormField
          label="全局最小席位数"
          error={invalidGlobalSeats ? '须为2-200，且不大于最大席位数' : undefined}
        >
          <Input
            type="number"
            min={2}
            max={200}
            step={1}
            value={String(config.min_seats)}
            onChange={(event) => emit({ ...config, min_seats: Math.trunc(Number(event.target.value) || 0) })}
            disabled={disabled}
            aria-invalid={invalidGlobalSeats}
            className={invalidGlobalSeats ? 'border-[var(--a-danger)]' : undefined}
          />
        </FormField>
        <FormField
          label="全局最大席位数"
          error={invalidGlobalSeats ? '须为2-200，且不小于最小席位数' : undefined}
        >
          <Input
            type="number"
            min={2}
            max={200}
            step={1}
            value={String(config.max_seats)}
            onChange={(event) => emit({ ...config, max_seats: Math.trunc(Number(event.target.value) || 0) })}
            disabled={disabled}
            aria-invalid={invalidGlobalSeats}
            className={invalidGlobalSeats ? 'border-[var(--a-danger)]' : undefined}
          />
        </FormField>
      </div>

      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-[13.5px] font-medium text-[var(--a-fg)]">可购买团队套餐</p>
          <p className="text-xs text-[var(--a-fg-muted)]">每个套餐只能配置一次，席位范围必须落在全局范围内。</p>
        </div>
        <Button
          size="sm"
          variant="secondary"
          onClick={() => emit({ ...config, plans: [...config.plans, newPlan()] })}
          disabled={disabled || config.plans.length >= packages.length}
        >
          <Plus className="h-3.5 w-3.5" />
          新增套餐
        </Button>
      </div>

      {config.plans.length === 0 && (
        <Alert tone={config.enabled ? 'warning' : 'info'} title="暂未配置团队套餐">
          启用团队订阅前，至少需要新增一个套餐规则。
        </Alert>
      )}

      {config.plans.map((plan, index) => {
        const duplicate =
          plan.package_id > 0 &&
          config.plans.some((item, itemIndex) => itemIndex !== index && item.package_id === plan.package_id);
        const invalidSeats =
          plan.min_seats < config.min_seats ||
          plan.max_seats > config.max_seats ||
          plan.min_seats > plan.max_seats;
        const invalidRate = !(plan.discount_rate > 0 && plan.discount_rate <= 1);
        const packageError = duplicate ? '同一套餐只能配置一次' : !plan.package_id ? '请选择套餐' : undefined;

        return (
          <div key={index} className="space-y-4 rounded-xl border border-[var(--a-border)] bg-[var(--a-surface)] p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[13.5px] font-medium text-[var(--a-fg)]">团队套餐 {index + 1}</span>
              <Button
                size="iconSm"
                variant="ghost"
                className="text-[var(--a-danger)] hover:bg-[var(--a-danger-soft)] hover:text-[var(--a-danger)]"
                aria-label={`删除团队套餐 ${index + 1}`}
                onClick={() =>
                  emit({
                    ...config,
                    plans: config.plans.filter((_, itemIndex) => itemIndex !== index),
                  })
                }
                disabled={disabled}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
            <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
              <FormField label="套餐" error={packageError}>
                <Select
                  value={plan.package_id ? String(plan.package_id) : ''}
                  onValueChange={(nextValue) => updatePlan(index, { package_id: Number(nextValue || 0) })}
                  disabled={disabled}
                >
                  <SelectTrigger
                    aria-label={`团队套餐 ${index + 1} 套餐`}
                    className={packageError ? 'border-[var(--a-danger)]' : undefined}
                  >
                    <SelectValue placeholder="请选择套餐" />
                  </SelectTrigger>
                  <SelectContent>
                    {packages.map((item) => (
                      <SelectItem
                        key={item.id}
                        value={String(item.id)}
                        disabled={selectedPackageIds.has(item.id) && item.id !== plan.package_id}
                      >
                        {item.package_name} · {item.category}/{item.level}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FormField>

              <FormField
                label="最小席位"
                error={invalidSeats ? '须在全局范围内且不大于最大席位' : undefined}
              >
                <Input
                  type="number"
                  min={config.min_seats}
                  max={config.max_seats}
                  step={1}
                  value={String(plan.min_seats)}
                  onChange={(event) =>
                    updatePlan(index, { min_seats: Math.trunc(Number(event.target.value) || 0) })
                  }
                  disabled={disabled}
                  aria-invalid={invalidSeats}
                  className={invalidSeats ? 'border-[var(--a-danger)]' : undefined}
                />
              </FormField>

              <FormField
                label="最大席位"
                error={invalidSeats ? '须在全局范围内且不小于最小席位' : undefined}
              >
                <Input
                  type="number"
                  min={config.min_seats}
                  max={config.max_seats}
                  step={1}
                  value={String(plan.max_seats)}
                  onChange={(event) =>
                    updatePlan(index, { max_seats: Math.trunc(Number(event.target.value) || 0) })
                  }
                  disabled={disabled}
                  aria-invalid={invalidSeats}
                  className={invalidSeats ? 'border-[var(--a-danger)]' : undefined}
                />
              </FormField>

              <FormField
                label="折扣率"
                hint="0.85 表示 85 折"
                error={invalidRate ? '须大于0且不超过1' : undefined}
              >
                <Input
                  type="number"
                  step="0.01"
                  value={String(plan.discount_rate)}
                  onChange={(event) => updatePlan(index, { discount_rate: Number(event.target.value) })}
                  disabled={disabled}
                  aria-invalid={invalidRate}
                  className={invalidRate ? 'border-[var(--a-danger)]' : undefined}
                />
              </FormField>
            </div>
          </div>
        );
      })}
    </div>
  );
};
