import React, { useMemo } from 'react';
import { ChevronDown, Plus, TicketPercent, Trash2, X } from 'lucide-react';
import { toLocalDateTimeInput } from '../../../../utils/localDateTime';
import { FormField } from '../../../components';
import {
  Alert,
  Badge,
  Button,
  Checkbox,
  Input,
  Popover,
  PopoverContent,
  PopoverTrigger,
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

interface PromotionRule {
  code: string;
  name: string;
  enabled: boolean;
  discount_type: 'rate' | 'fixed';
  discount_value: number;
  scope_type: 'all' | 'packages' | 'levels';
  package_ids: number[];
  levels: string[];
  starts_at: string | null;
  ends_at: string | null;
  max_uses: number;
  per_user_limit: number;
}

interface PromotionConfig {
  enabled: boolean;
  codes: PromotionRule[];
}

interface Props {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  packages: PackageOption[];
}

const EMPTY_CONFIG: PromotionConfig = { enabled: false, codes: [] };

const newRule = (): PromotionRule => ({
  code: '',
  name: '',
  enabled: true,
  discount_type: 'rate',
  discount_value: 8,
  scope_type: 'all',
  package_ids: [],
  levels: [],
  starts_at: null,
  ends_at: null,
  max_uses: 0,
  per_user_limit: 0,
});

const parseConfig = (value: string): { config: PromotionConfig; error: string } => {
  try {
    const parsed = JSON.parse(value || '{}');
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.codes)) {
      return { config: EMPTY_CONFIG, error: '现有配置结构无效，请重新保存。' };
    }
    return {
      config: {
        enabled: parsed.enabled === true,
        codes: parsed.codes.map((item: Partial<PromotionRule>) => ({ ...newRule(), ...item })),
      },
      error: '',
    };
  } catch {
    return { config: EMPTY_CONFIG, error: '现有配置不是合法 JSON，请重新保存。' };
  }
};

const inputDateTime = (value: string | null) => toLocalDateTimeInput(value);

interface MultiSelectOption {
  value: string;
  label: string;
}

const MultiSelectDropdown: React.FC<{
  ariaLabel: string;
  placeholder: string;
  options: MultiSelectOption[];
  selected: string[];
  onChange: (next: string[]) => void;
  disabled?: boolean;
  invalid?: boolean;
}> = ({ ariaLabel, placeholder, options, selected, onChange, disabled, invalid }) => {
  const selectedSet = useMemo(() => new Set(selected), [selected]);
  const selectedLabels = options.filter((opt) => selectedSet.has(opt.value)).map((opt) => opt.label);

  const toggleValue = (val: string) => {
    if (selectedSet.has(val)) {
      onChange(selected.filter((item) => item !== val));
    } else {
      onChange([...selected, val]);
    }
  };

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={ariaLabel}
          disabled={disabled}
          className={`inline-flex h-[var(--a-control-h,34px)] w-full items-center justify-between gap-2 rounded-lg border bg-[var(--a-input-bg)] px-2.5 text-[13.5px] transition-colors hover:border-[var(--a-input-border-hover)] focus:border-[var(--a-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--a-primary-ring)] disabled:cursor-not-allowed disabled:opacity-50 ${
            invalid ? 'border-[var(--a-danger)]' : 'border-[var(--a-input-border)]'
          }`}
        >
          <span
            className={`truncate ${
              selectedLabels.length > 0 ? 'text-[var(--a-fg)]' : 'text-[var(--a-fg-subtle)]'
            }`}
          >
            {selectedLabels.length === 0
              ? placeholder
              : selectedLabels.length <= 2
                ? selectedLabels.join('、')
                : `已选 ${selectedLabels.length} 项`}
          </span>
          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[var(--a-fg-muted)]" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 p-2">
        {options.length === 0 ? (
          <p className="px-2 py-3 text-center text-xs text-[var(--a-fg-muted)]">暂无可选项</p>
        ) : (
          <div className="max-h-60 space-y-1 overflow-y-auto">
            {options.map((opt) => {
              const checked = selectedSet.has(opt.value);
              return (
                <label
                  key={opt.value}
                  className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-[13px] text-[var(--a-fg)] hover:bg-[var(--a-surface-hover)]"
                >
                  <Checkbox
                    checked={checked}
                    disabled={disabled}
                    onCheckedChange={() => toggleValue(opt.value)}
                  />
                  <span className="min-w-0 flex-1 truncate">{opt.label}</span>
                </label>
              );
            })}
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
};

export const PromotionCodeConfigEditor: React.FC<Props> = ({
  value,
  onChange,
  disabled = false,
  packages,
}) => {
  const parsed = useMemo(() => parseConfig(value), [value]);
  const config = parsed.config;
  const levels = useMemo(
    () => Array.from(new Set(packages.map((item) => item.level).filter(Boolean))).sort(),
    [packages],
  );

  const packageSelectOptions = useMemo<MultiSelectOption[]>(
    () =>
      packages.map((item) => ({
        value: String(item.id),
        label: `${item.package_name} · ${item.category}/${item.level}`,
      })),
    [packages],
  );

  const levelSelectOptions = useMemo<MultiSelectOption[]>(
    () => levels.map((level) => ({ value: level, label: level })),
    [levels],
  );

  const emit = (next: PromotionConfig) => onChange(JSON.stringify(next, null, 2));
  const updateRule = (index: number, patch: Partial<PromotionRule>) => {
    const codes = config.codes.map((rule, ruleIndex) =>
      ruleIndex === index ? { ...rule, ...patch } : rule,
    );
    emit({ ...config, codes });
  };
  const removeRule = (index: number) =>
    emit({
      ...config,
      codes: config.codes.filter((_, ruleIndex) => ruleIndex !== index),
    });

  const duplicateCodes = new Set(
    config.codes
      .map((rule) => rule.code.trim().toUpperCase())
      .filter((code, index, all) => code && all.indexOf(code) !== index),
  );

  return (
    <div className="space-y-4">
      {parsed.error && (
        <Alert tone="danger" title="优惠码配置需要修复">
          {parsed.error}
        </Alert>
      )}

      <div className="flex flex-col gap-3 rounded-xl border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2 text-[14px] font-medium text-[var(--a-fg)]">
            <TicketPercent className="h-4 w-4 text-[var(--a-primary-text)]" />
            优惠码总开关
          </div>
          <p className="mt-1 text-xs text-[var(--a-fg-muted)]">
            关闭后前端不显示入口，后端也拒绝任何优惠码下单。
          </p>
        </div>
        <Switch
          aria-label="优惠码总开关"
          checked={config.enabled}
          onCheckedChange={(enabled) => emit({ ...config, enabled })}
          disabled={disabled}
        />
      </div>

      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-[13.5px] font-medium text-[var(--a-fg)]">优惠码规则</p>
          <p className="text-xs text-[var(--a-fg-muted)]">按代码逐条配置；一个优惠码只能命中一条规则。</p>
        </div>
        <Button
          size="sm"
          variant="secondary"
          onClick={() => emit({ ...config, codes: [...config.codes, newRule()] })}
          disabled={disabled || config.codes.length >= 200}
        >
          <Plus className="h-3.5 w-3.5" />
          新增优惠码
        </Button>
      </div>

      {config.codes.length === 0 && (
        <Alert tone="info" title="暂未配置优惠码">
          开启总开关前，请先新增至少一条可用规则。
        </Alert>
      )}

      {config.codes.map((rule, index) => {
        const normalizedCode = rule.code.trim().toUpperCase();
        const invalidCode = normalizedCode !== '' && !/^[A-Z0-9][A-Z0-9_-]{2,31}$/.test(normalizedCode);
        const duplicateCode = duplicateCodes.has(normalizedCode);
        const invalidDiscount =
          rule.discount_type === 'rate'
            ? !(rule.discount_value > 0 && rule.discount_value < 10)
            : !(rule.discount_value > 0 && rule.discount_value <= 100000);
        const missingScope =
          (rule.scope_type === 'packages' && rule.package_ids.length === 0) ||
          (rule.scope_type === 'levels' && rule.levels.length === 0);

        const startDateValue = inputDateTime(rule.starts_at);
        const endDateValue = inputDateTime(rule.ends_at);

        return (
          <div
            key={index}
            className="space-y-4 rounded-xl border border-[var(--a-border)] bg-[var(--a-surface)] p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Badge tone={rule.enabled ? 'success' : 'neutral'}>
                  {rule.enabled ? '启用' : '停用'}
                </Badge>
                <span className="text-[13.5px] font-medium text-[var(--a-fg)]">
                  {rule.name || normalizedCode || `优惠码 ${index + 1}`}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Switch
                  aria-label={`优惠码 ${normalizedCode || index + 1} 状态`}
                  checked={rule.enabled}
                  onCheckedChange={(enabled) => updateRule(index, { enabled })}
                  disabled={disabled}
                />
                <Button
                  size="iconSm"
                  variant="ghost"
                  className="text-[var(--a-danger)] hover:bg-[var(--a-danger-soft)] hover:text-[var(--a-danger)]"
                  aria-label={`删除优惠码 ${normalizedCode || index + 1}`}
                  onClick={() => removeRule(index)}
                  disabled={disabled}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            </div>

            <div className="grid gap-3 md:grid-cols-2">
              <FormField
                label="优惠码"
                required
                hint="用户输入时不区分大小写"
                error={
                  duplicateCode
                    ? '优惠码重复'
                    : invalidCode
                      ? '3-32位字母、数字、下划线或短横线'
                      : undefined
                }
              >
                <Input
                  placeholder="例如 SUMMER2026"
                  value={rule.code}
                  onChange={(event) => updateRule(index, { code: event.target.value.toUpperCase() })}
                  disabled={disabled}
                  aria-invalid={invalidCode || duplicateCode}
                  className={invalidCode || duplicateCode ? 'border-[var(--a-danger)]' : undefined}
                />
              </FormField>

              <FormField label="活动名称" required>
                <Input
                  placeholder="例如 暑期八折"
                  value={rule.name}
                  onChange={(event) => updateRule(index, { name: event.target.value })}
                  disabled={disabled}
                />
              </FormField>

              <FormField label="优惠方式">
                <Select
                  value={rule.discount_type}
                  onValueChange={(nextType) =>
                    updateRule(index, {
                      discount_type: (nextType || 'rate') as PromotionRule['discount_type'],
                    })
                  }
                  disabled={disabled}
                >
                  <SelectTrigger aria-label="优惠方式">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="rate">按折扣</SelectItem>
                    <SelectItem value="fixed">立减金额</SelectItem>
                  </SelectContent>
                </Select>
              </FormField>

              <FormField
                label={rule.discount_type === 'rate' ? '折扣（N折）' : '立减金额（元）'}
                hint={rule.discount_type === 'rate' ? '例如 8 表示八折' : '最终支付金额最低为 0.01 元'}
                error={
                  invalidDiscount
                    ? rule.discount_type === 'rate'
                      ? '须大于0且小于10'
                      : '须大于0且不超过100000'
                    : undefined
                }
              >
                <Input
                  type="number"
                  min={rule.discount_type === 'rate' ? 0.1 : 0.01}
                  max={rule.discount_type === 'rate' ? 9.9 : 100000}
                  step={rule.discount_type === 'rate' ? 0.1 : 1}
                  value={String(Number(rule.discount_value))}
                  onChange={(event) => {
                    const parsedVal = Number(event.target.value);
                    updateRule(index, { discount_value: Number.isNaN(parsedVal) ? 0 : parsedVal });
                  }}
                  disabled={disabled}
                  aria-invalid={invalidDiscount}
                  className={invalidDiscount ? 'border-[var(--a-danger)]' : undefined}
                />
              </FormField>

              <FormField label="适用范围">
                <Select
                  value={rule.scope_type}
                  onValueChange={(nextScope) =>
                    updateRule(index, {
                      scope_type: (nextScope || 'all') as PromotionRule['scope_type'],
                    })
                  }
                  disabled={disabled}
                >
                  <SelectTrigger aria-label="适用范围">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">全部在售套餐</SelectItem>
                    <SelectItem value="packages">指定一个或多个套餐</SelectItem>
                    <SelectItem value="levels">指定一个或多个套餐等级</SelectItem>
                  </SelectContent>
                </Select>
              </FormField>

              {rule.scope_type === 'packages' && (
                <FormField label="指定套餐" error={missingScope ? '至少选择一个套餐' : undefined}>
                  <MultiSelectDropdown
                    ariaLabel="指定套餐"
                    placeholder="请选择套餐"
                    options={packageSelectOptions}
                    selected={rule.package_ids.map(String)}
                    onChange={(nextKeys) =>
                      updateRule(index, {
                        package_ids: nextKeys
                          .map(Number)
                          .filter((id) => Number.isInteger(id) && id > 0),
                      })
                    }
                    disabled={disabled}
                    invalid={missingScope}
                  />
                </FormField>
              )}

              {rule.scope_type === 'levels' && (
                <FormField label="指定套餐等级" error={missingScope ? '至少选择一个等级' : undefined}>
                  <MultiSelectDropdown
                    ariaLabel="指定套餐等级"
                    placeholder="请选择等级"
                    options={levelSelectOptions}
                    selected={rule.levels}
                    onChange={(nextLevels) => updateRule(index, { levels: nextLevels })}
                    disabled={disabled}
                    invalid={missingScope}
                  />
                </FormField>
              )}
            </div>

            <div>
              <p className="mb-2 text-[13px] font-medium text-[var(--a-fg)]">有效期与次数限制</p>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <FormField label="开始时间" hint="留空表示立即生效">
                  <div className="flex items-center gap-1.5">
                    <Input
                      type="datetime-local"
                      aria-label="开始时间"
                      value={startDateValue}
                      onChange={(event) => updateRule(index, { starts_at: event.target.value || null })}
                      disabled={disabled}
                    />
                    {startDateValue && !disabled && (
                      <Button
                        size="iconSm"
                        variant="ghost"
                        aria-label="清空开始时间"
                        onClick={() => updateRule(index, { starts_at: null })}
                      >
                        <X className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </div>
                </FormField>

                <FormField label="结束时间" hint="留空表示长期有效">
                  <div className="flex items-center gap-1.5">
                    <Input
                      type="datetime-local"
                      aria-label="结束时间"
                      value={endDateValue}
                      onChange={(event) => updateRule(index, { ends_at: event.target.value || null })}
                      disabled={disabled}
                    />
                    {endDateValue && !disabled && (
                      <Button
                        size="iconSm"
                        variant="ghost"
                        aria-label="清空结束时间"
                        onClick={() => updateRule(index, { ends_at: null })}
                      >
                        <X className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </div>
                </FormField>

                <FormField label="总使用次数" hint="0 表示不限">
                  <Input
                    type="number"
                    min={0}
                    step={1}
                    value={String(Number(rule.max_uses || 0))}
                    onChange={(event) =>
                      updateRule(index, {
                        max_uses: Math.max(0, Math.trunc(Number(event.target.value) || 0)),
                      })
                    }
                    disabled={disabled}
                  />
                </FormField>

                <FormField label="单用户次数" hint="0 表示不限">
                  <Input
                    type="number"
                    min={0}
                    step={1}
                    value={String(Number(rule.per_user_limit || 0))}
                    onChange={(event) =>
                      updateRule(index, {
                        per_user_limit: Math.max(0, Math.trunc(Number(event.target.value) || 0)),
                      })
                    }
                    disabled={disabled}
                  />
                </FormField>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
};
