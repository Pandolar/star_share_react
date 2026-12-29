import React, { useMemo, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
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
  Separator,
  Textarea,
  adminToast,
} from '../../../ui';

interface ModelGroup {
  name: string;
  models: string[];
}

interface LevelRule {
  group_limits: Record<string, string>;
  model_limits: Record<string, string>;
  default: string;
}

interface LimitConfig {
  version: 2;
  model_costs: Record<string, number>;
  model_groups: Record<string, ModelGroup>;
  rules: Record<string, LevelRule>;
  messages: Record<string, string>;
}

interface Props {
  value: string;
  onChange: (value: string) => void;
  onDraftChange: (dirty: boolean) => void;
  disabled?: boolean;
  legacyType?: string;
  packageLevels?: string[];
}

interface LimitParts {
  count: number;
  duration: number;
  unit: string;
  mode: 'fixed' | 'sliding';
}

const FALLBACK: LimitConfig = {
  version: 2,
  model_costs: {},
  model_groups: {},
  rules: { default: { group_limits: {}, model_limits: {}, default: '0/1min|fixed' } },
  messages: {},
};

const MESSAGE_LABELS: Record<string, string> = {
  zero_limit: '无权限提示语',
  group_limit: '模型分组超限提示语',
  model_limit: '单模型超限提示语',
  default_limit: '默认超限提示语',
};

const UNITS: Record<string, string> = {
  second: '秒',
  min: '分钟',
  hour: '小时',
  day: '天',
  week: '周',
  month: '月',
  year: '年',
};

const UNIT_SUFFIX: Record<string, string> = {
  second: '',
  min: 'min',
  hour: 'hour',
  day: 'day',
  week: 'week',
  month: 'month',
  year: 'year',
};

const parseLimit = (value: string): LimitParts => {
  const [rawLimit = '0/1min', rawMode = 'sliding'] = String(value || '').split('|');
  const [rawCount = '0', rawDuration = '1min'] = rawLimit.split('/');
  const unit =
    Object.entries(UNIT_SUFFIX).find(([, suffix]) => suffix && rawDuration.endsWith(suffix))?.[0] ||
    'second';
  const suffix = UNIT_SUFFIX[unit];
  const durationText = suffix ? rawDuration.slice(0, -suffix.length) : rawDuration;
  return {
    count: Math.max(0, Number.parseInt(rawCount, 10) || 0),
    duration: Math.max(1, Number.parseInt(durationText, 10) || 1),
    unit,
    mode: rawMode === 'fixed' ? 'fixed' : 'sliding',
  };
};

const formatLimit = (parts: LimitParts) =>
  `${Math.max(0, Math.trunc(parts.count))}/${Math.max(1, Math.trunc(parts.duration))}${UNIT_SUFFIX[parts.unit] || ''}|${parts.mode}`;

const emptyRule = (limit = '30/1hour|sliding'): LevelRule => ({
  group_limits: {},
  model_limits: {},
  default: limit,
});

const normalizeConfig = (value: string, legacyType: string) => {
  try {
    const source = JSON.parse(value || '{}');
    if (source && Number(source.version) === 2) {
      const sourceRules =
        source.rules && typeof source.rules === 'object'
          ? (source.rules as Record<string, Partial<LevelRule>>)
          : {};
      const rules = Object.fromEntries(
        Object.entries(sourceRules).map(([level, rule]) => [
          level,
          {
            group_limits:
              rule.group_limits && typeof rule.group_limits === 'object' ? rule.group_limits : {},
            model_limits:
              rule.model_limits && typeof rule.model_limits === 'object' ? rule.model_limits : {},
            default:
              typeof rule.default === 'string' && rule.default.trim()
                ? rule.default
                : level === 'default'
                  ? '0/1min|fixed'
                  : '30/1hour|sliding',
          },
        ]),
      ) as Record<string, LevelRule>;
      if (!rules.default) rules.default = emptyRule('0/1min|fixed');
      return {
        config: {
          ...FALLBACK,
          ...source,
          model_costs: source.model_costs || {},
          model_groups: source.model_groups || {},
          rules,
          messages: source.messages || {},
        } as LimitConfig,
        legacy: false,
        error: '',
      };
    }
    const rules: Record<string, LevelRule> = {};
    if (legacyType === 'detailed') {
      Object.entries(source?.detailed || {}).forEach(([level, rawModels]) => {
        const entries =
          rawModels && typeof rawModels === 'object'
            ? Object.entries(rawModels as Record<string, unknown>)
            : [];
        const model_limits: Record<string, string> = {};
        let defaultLimit = '30/1hour|sliding';
        entries.forEach(([model, limit]) => {
          if (model === 'default') defaultLimit = `${limit}|sliding`;
          else model_limits[model] = `${limit}|sliding`;
        });
        rules[level] = { group_limits: {}, model_limits, default: defaultLimit };
      });
    } else {
      Object.entries(source?.fixed || {}).forEach(([level, limit]) => {
        rules[level] = emptyRule(`${limit}|sliding`);
      });
    }
    if (!rules.default) rules.default = emptyRule('0/1min|fixed');
    return { config: { ...FALLBACK, rules }, legacy: true, error: '' };
  } catch {
    return {
      config: FALLBACK,
      legacy: false,
      error: '现有计费限速规则不是合法JSON，请重新保存。',
    };
  }
};

// Keep separators, blank lines and partial IDs intact while typing. Only rebuild
// the rule tree once the field is committed, not on each keystroke.
const ModelField: React.FC<{
  value: string;
  multiline?: boolean;
  disabled?: boolean;
  onCommit: (text: string) => void;
  onDraftChange: (dirty: boolean) => void;
  existingIds?: Record<string, number>;
}> = ({ value, multiline, disabled, onCommit, onDraftChange, existingIds }) => {
  const [draft, setDraft] = useState<string | null>(null);
  const text = draft ?? value;
  const id = text.trim();
  const error =
    existingIds &&
    (!id
      ? '模型 ID 不能为空'
      : id !== value && Object.prototype.hasOwnProperty.call(existingIds, id)
        ? '该模型 ID 已存在'
        : '');

  const handleChange = (next: string) => {
    setDraft(next);
    if ((text !== value) !== (next !== value)) onDraftChange(next !== value);
  };

  const handleBlur = () => {
    if (draft === null) return;
    setDraft(null);
    onDraftChange(false);
    if (error) adminToast.warning(`${error}，已保留原模型 ID`);
    else if (text !== value) onCommit(multiline ? text : id);
  };

  if (multiline) {
    return (
      <FormField label="组内模型">
        <Textarea
          rows={3}
          value={text}
          disabled={disabled}
          onChange={(event) => handleChange(event.target.value)}
          onBlur={handleBlur}
        />
      </FormField>
    );
  }

  return (
    <FormField label="模型ID" error={error || undefined}>
      <Input
        value={text}
        disabled={disabled}
        aria-invalid={Boolean(error)}
        className={error ? 'border-[var(--a-danger)]' : undefined}
        onChange={(event) => handleChange(event.target.value)}
        onBlur={handleBlur}
      />
    </FormField>
  );
};

const LimitValueEditor: React.FC<{
  label: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}> = ({ label, value, onChange, disabled }) => {
  const parts = parseLimit(value);
  const update = (patch: Partial<LimitParts>) => onChange(formatLimit({ ...parts, ...patch }));

  return (
    <div className="grid gap-2.5 rounded-xl border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-3 sm:grid-cols-[minmax(8rem,1.2fr)_7rem_7rem_8.5rem]">
      <FormField label={label} hint="0 表示禁止访问">
        <Input
          type="number"
          min={0}
          step={1}
          value={String(parts.count)}
          onChange={(event) =>
            update({ count: Math.max(0, Math.trunc(Number(event.target.value) || 0)) })
          }
          disabled={disabled}
        />
      </FormField>
      <FormField label="时间窗口">
        <Input
          type="number"
          min={1}
          step={1}
          value={String(parts.duration)}
          onChange={(event) =>
            update({ duration: Math.max(1, Math.trunc(Number(event.target.value) || 1)) })
          }
          disabled={disabled}
        />
      </FormField>
      <FormField label="单位">
        <Select
          value={parts.unit}
          onValueChange={(unit) => update({ unit: unit || 'min' })}
          disabled={disabled}
        >
          <SelectTrigger aria-label={`${label} 单位`}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {Object.entries(UNITS).map(([key, text]) => (
              <SelectItem key={key} value={key}>
                {text}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </FormField>
      <FormField label="计数方式">
        <Select
          value={parts.mode}
          onValueChange={(mode) => update({ mode: (mode || 'sliding') as 'fixed' | 'sliding' })}
          disabled={disabled}
        >
          <SelectTrigger aria-label={`${label} 计数方式`}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="fixed">固定窗口</SelectItem>
            <SelectItem value="sliding">滑动窗口</SelectItem>
          </SelectContent>
        </Select>
      </FormField>
    </div>
  );
};

export const BillRuleConfigEditor: React.FC<Props> = ({
  value,
  onChange,
  onDraftChange,
  disabled,
  legacyType = 'fixed',
  packageLevels = [],
}) => {
  const [newLevel, setNewLevel] = useState('');
  const parsed = useMemo(() => normalizeConfig(value, legacyType), [value, legacyType]);
  const config = parsed.config;
  const emit = (patch: Partial<LimitConfig>) =>
    onChange(JSON.stringify({ ...config, ...patch, version: 2 }, null, 2));
  const updateGroups = (model_groups: Record<string, ModelGroup>) => emit({ model_groups });
  const updateRules = (rules: Record<string, LevelRule>) => emit({ rules });
  const nextGroupKey = () => {
    for (const char of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
      if (!(char in config.model_groups)) return char;
    }
    let index = 1;
    while (`group_${index}` in config.model_groups) index += 1;
    return `group_${index}`;
  };
  const renameModel = (model: string, next: string) => {
    if (model === next) return;
    emit({
      model_costs: Object.fromEntries(
        Object.entries(config.model_costs).map(([key, cost]) => [key === model ? next : key, cost]),
      ),
    });
  };
  const addLevel = () => {
    const level = newLevel.trim();
    if (!level || level in config.rules) return;
    updateRules({ ...config.rules, [level]: emptyRule() });
    setNewLevel('');
  };

  return (
    <div className="space-y-5">
      {parsed.error && (
        <Alert tone="danger" title="计费限速规则需要修复">
          {parsed.error}
        </Alert>
      )}

      <Alert tone="info" title="规则优先级">
        单模型限额优先于模型分组限额；两者都未命中时使用套餐等级的默认限额。模型权重表示一次请求消耗多少次配额。修改配置后先保存，再点击刷新限速器使运行中的服务重新加载。
      </Alert>

      <section className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h4 className="text-[13.5px] font-medium text-[var(--a-fg)]">模型消耗权重</h4>
            <p className="text-xs text-[var(--a-fg-muted)]">未单独列出的模型每次请求消耗1次</p>
          </div>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              let key = 'new-model';
              let i = 2;
              while (key in config.model_costs) key = `new-model-${i++}`;
              emit({ model_costs: { ...config.model_costs, [key]: 2 } });
            }}
            disabled={disabled}
          >
            <Plus className="h-3.5 w-3.5" />
            新增模型
          </Button>
        </div>

        {Object.entries(config.model_costs).map(([model, cost], index) => (
          <div key={index} className="grid items-end gap-2.5 sm:grid-cols-[minmax(0,1fr)_10rem_auto]">
            <ModelField
              value={model}
              existingIds={config.model_costs}
              onDraftChange={onDraftChange}
              onCommit={(next) => renameModel(model, next)}
              disabled={disabled}
            />
            <FormField label="每次消耗">
              <Input
                type="number"
                min={1}
                step={1}
                value={String(Number(cost))}
                onChange={(event) =>
                  emit({
                    model_costs: {
                      ...config.model_costs,
                      [model]: Math.max(1, Math.trunc(Number(event.target.value) || 1)),
                    },
                  })
                }
                disabled={disabled}
              />
            </FormField>
            <Button
              size="iconSm"
              variant="ghost"
              className="mb-0.5 text-[var(--a-danger)] hover:bg-[var(--a-danger-soft)] hover:text-[var(--a-danger)]"
              aria-label={`删除模型${model}的消耗权重`}
              onClick={() => {
                const next = { ...config.model_costs };
                delete next[model];
                emit({ model_costs: next });
              }}
              disabled={disabled}
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        ))}

        {Object.keys(config.model_costs).length === 0 && (
          <p className="rounded-xl border border-dashed border-[var(--a-border)] p-3 text-center text-xs text-[var(--a-fg-muted)]">
            所有模型当前都按每次1次配额计算
          </p>
        )}
      </section>

      <Separator />

      <section className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h4 className="text-[13.5px] font-medium text-[var(--a-fg)]">模型分组</h4>
            <p className="text-xs text-[var(--a-fg-muted)]">
              组内模型共享同一个计数器；模型 ID 可用换行或中英文逗号分隔，__default__ 表示未归组模型
            </p>
          </div>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              const key = nextGroupKey();
              updateGroups({ ...config.model_groups, [key]: { name: `模型分组 ${key}`, models: [] } });
            }}
            disabled={disabled}
          >
            <Plus className="h-3.5 w-3.5" />
            新增分组
          </Button>
        </div>

        {Object.entries(config.model_groups).map(([key, group]) => (
          <div key={key} className="space-y-3 rounded-xl border border-[var(--a-border)] bg-[var(--a-surface)] p-3.5">
            <div className="grid items-start gap-2.5 sm:grid-cols-[8rem_minmax(0,1fr)_auto]">
              <FormField label="分组标识" hint="供套餐规则引用">
                <Input value={key} readOnly className="bg-[var(--a-surface-subtle)] font-mono" />
              </FormField>
              <FormField label="显示名称">
                <Input
                  value={group.name}
                  onChange={(event) =>
                    updateGroups({ ...config.model_groups, [key]: { ...group, name: event.target.value } })
                  }
                  disabled={disabled}
                />
              </FormField>
              <Button
                size="iconSm"
                variant="ghost"
                className="mt-6 text-[var(--a-danger)] hover:bg-[var(--a-danger-soft)] hover:text-[var(--a-danger)]"
                aria-label={`删除模型分组${key}`}
                onClick={() => {
                  const nextGroups = { ...config.model_groups };
                  delete nextGroups[key];
                  const nextRules = Object.fromEntries(
                    Object.entries(config.rules).map(([level, rule]) => {
                      const limits = { ...rule.group_limits };
                      delete limits[key];
                      return [level, { ...rule, group_limits: limits }];
                    }),
                  );
                  emit({ model_groups: nextGroups, rules: nextRules });
                }}
                disabled={disabled}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
            <ModelField
              multiline
              value={(group.models || []).join('\n')}
              disabled={disabled}
              onDraftChange={onDraftChange}
              onCommit={(text) => {
                const models = text
                  .split(/[\n,，]+/)
                  .map((item) => item.trim())
                  .filter(Boolean);
                updateGroups({ ...config.model_groups, [key]: { ...group, models } });
              }}
            />
          </div>
        ))}

        {Object.keys(config.model_groups).length === 0 && (
          <p className="rounded-xl border border-dashed border-[var(--a-border)] p-3 text-center text-xs text-[var(--a-fg-muted)]">
            当前未配置共享计数器的模型分组
          </p>
        )}
      </section>

      <Separator />

      <section className="space-y-4">
        <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
          <div>
            <h4 className="text-[13.5px] font-medium text-[var(--a-fg)]">套餐等级限速</h4>
            <p className="text-xs text-[var(--a-fg-muted)]">
              等级名称必须与套餐的 level 字段一致，default 是未匹配套餐的兜底
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Input
              aria-label="新套餐等级"
              placeholder="例如 Plus"
              value={newLevel}
              onChange={(event) => setNewLevel(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  addLevel();
                }
              }}
              list="bill-rule-levels"
              className="w-44"
              disabled={disabled}
            />
            <datalist id="bill-rule-levels">
              {packageLevels
                .filter((level) => !(level in config.rules))
                .map((level) => (
                  <option key={level} value={level} />
                ))}
            </datalist>
            <Button
              size="sm"
              variant="secondary"
              onClick={addLevel}
              disabled={disabled || !newLevel.trim()}
            >
              <Plus className="h-3.5 w-3.5" />
              添加等级
            </Button>
          </div>
        </div>

        {Object.entries(config.rules).map(([level, rule]) => {
          const availableGroupKeys = Object.keys(config.model_groups).filter(
            (key) => !(key in (rule.group_limits || {})),
          );

          return (
            <div
              key={level}
              className="space-y-3 rounded-xl border border-[var(--a-border)] bg-[var(--a-surface)] p-4"
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-[13.5px] font-medium text-[var(--a-fg)]">
                    {level === 'default' ? '兜底等级 (default)' : level}
                  </p>
                  <p className="text-xs text-[var(--a-fg-muted)]">优先级：单模型 → 模型分组 → 默认限额</p>
                </div>
                {level !== 'default' && (
                  <Button
                    size="iconSm"
                    variant="ghost"
                    className="text-[var(--a-danger)] hover:bg-[var(--a-danger-soft)] hover:text-[var(--a-danger)]"
                    aria-label={`删除套餐等级${level}`}
                    onClick={() => {
                      const next = { ...config.rules };
                      delete next[level];
                      updateRules(next);
                    }}
                    disabled={disabled}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                )}
              </div>

              <LimitValueEditor
                label="默认请求次数"
                value={rule.default}
                onChange={(defaultLimit) =>
                  updateRules({ ...config.rules, [level]: { ...rule, default: defaultLimit } })
                }
                disabled={disabled}
              />

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[13px] font-medium text-[var(--a-fg)]">分组限额</p>
                  <div className="w-44">
                    <Select
                      value=""
                      onValueChange={(groupKey) => {
                        if (groupKey) {
                          updateRules({
                            ...config.rules,
                            [level]: {
                              ...rule,
                              group_limits: { ...rule.group_limits, [groupKey]: rule.default },
                            },
                          });
                        }
                      }}
                      disabled={disabled || availableGroupKeys.length === 0}
                    >
                      <SelectTrigger aria-label={`${level}新增分组限额`}>
                        <SelectValue placeholder="选择模型分组" />
                      </SelectTrigger>
                      <SelectContent>
                        {availableGroupKeys.map((key) => (
                          <SelectItem key={key} value={key}>
                            {config.model_groups[key].name || key}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {Object.entries(rule.group_limits || {}).map(([groupKey, limit]) => (
                  <div key={groupKey} className="grid items-center gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
                    <LimitValueEditor
                      label={`${config.model_groups[groupKey]?.name || groupKey}请求次数`}
                      value={limit}
                      onChange={(nextLimit) =>
                        updateRules({
                          ...config.rules,
                          [level]: {
                            ...rule,
                            group_limits: { ...rule.group_limits, [groupKey]: nextLimit },
                          },
                        })
                      }
                      disabled={disabled}
                    />
                    <Button
                      size="iconSm"
                      variant="ghost"
                      className="text-[var(--a-danger)] hover:bg-[var(--a-danger-soft)] hover:text-[var(--a-danger)]"
                      aria-label={`删除${groupKey}分组限额`}
                      onClick={() => {
                        const next = { ...rule.group_limits };
                        delete next[groupKey];
                        updateRules({ ...config.rules, [level]: { ...rule, group_limits: next } });
                      }}
                      disabled={disabled}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                ))}
              </div>

              <ModelLimitsEditor
                limits={rule.model_limits || {}}
                defaultLimit={rule.default}
                onChange={(model_limits) =>
                  updateRules({ ...config.rules, [level]: { ...rule, model_limits } })
                }
                disabled={disabled}
              />
            </div>
          );
        })}
      </section>

      <Separator />

      <section className="space-y-3">
        <div>
          <h4 className="text-[13.5px] font-medium text-[var(--a-fg)]">限速提示语</h4>
          <p className="text-xs text-[var(--a-fg-muted)]">
            支持变量：{'{user_id}'} {'{group_name}'} {'{model}'} {'{max_requests}'} {'{window}'}{' '}
            {'{wait_time}'}
          </p>
        </div>
        <div className="space-y-3">
          {Object.entries(MESSAGE_LABELS).map(([key, label]) => (
            <FormField key={key} label={label}>
              <Textarea
                rows={2}
                value={config.messages[key] || ''}
                onChange={(event) =>
                  emit({ messages: { ...config.messages, [key]: event.target.value } })
                }
                disabled={disabled}
              />
            </FormField>
          ))}
        </div>
      </section>
    </div>
  );
};

const ModelLimitsEditor: React.FC<{
  limits: Record<string, string>;
  defaultLimit: string;
  onChange: (limits: Record<string, string>) => void;
  disabled?: boolean;
}> = ({ limits, defaultLimit, onChange, disabled }) => {
  const [model, setModel] = useState('');
  const add = () => {
    const key = model.trim();
    if (!key || key in limits) return;
    onChange({ ...limits, [key]: defaultLimit });
    setModel('');
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[13px] font-medium text-[var(--a-fg)]">单模型限额</p>
        <div className="flex items-center gap-2">
          <Input
            aria-label="新增单模型限额的模型ID"
            placeholder="模型ID"
            value={model}
            onChange={(event) => setModel(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                add();
              }
            }}
            className="w-52"
            disabled={disabled}
          />
          <Button size="sm" variant="secondary" onClick={add} disabled={disabled || !model.trim()}>
            <Plus className="h-3.5 w-3.5" />
            添加模型
          </Button>
        </div>
      </div>

      {Object.entries(limits).map(([modelId, limit]) => (
        <div key={modelId} className="grid items-center gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
          <LimitValueEditor
            label={`${modelId}请求次数`}
            value={limit}
            onChange={(nextLimit) => onChange({ ...limits, [modelId]: nextLimit })}
            disabled={disabled}
          />
          <Button
            size="iconSm"
            variant="ghost"
            className="text-[var(--a-danger)] hover:bg-[var(--a-danger-soft)] hover:text-[var(--a-danger)]"
            aria-label={`删除${modelId}单模型限额`}
            onClick={() => {
              const next = { ...limits };
              delete next[modelId];
              onChange(next);
            }}
            disabled={disabled}
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      ))}
    </div>
  );
};
