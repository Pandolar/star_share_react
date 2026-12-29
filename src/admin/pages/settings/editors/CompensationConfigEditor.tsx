import React, { useMemo } from 'react';
import { Gift, Plus, Trash2 } from 'lucide-react';
import { FormField } from '../../../components';
import {
  Button,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Separator,
  Switch,
} from '../../../ui';

/**
 * 补偿活动配置可视化编辑器
 * 接收 JSON 字符串 value，通过 onChange 回传新的 JSON 字符串，
 * 复用系统配置页原有的"变更检测 + 确认保存"流程。
 */

interface Campaign {
  id: string;
  title: string;
  enabled: boolean;
  days: number;
  level_mode: 'fixed' | 'follow';
  fixed_level: string;
  category: string;
  require_active_before: string;
  require_still_active: boolean;
  limit_per_user: number;
  expires_at: string;
}

interface CompensationConfig {
  enabled: boolean;
  campaigns: Campaign[];
}

interface Props {
  value: string;
  onChange: (jsonString: string) => void;
  disabled?: boolean;
  /** 系统中存在的套餐等级，用于固定等级下拉 */
  levelOptions?: Array<{ level: string; category: string }>;
}

const emptyCampaign = (): Campaign => ({
  id: `comp_${Date.now()}`,
  title: '',
  enabled: true,
  days: 1,
  level_mode: 'fixed',
  fixed_level: '',
  category: 'GPT',
  require_active_before: '',
  require_still_active: true,
  limit_per_user: 1,
  expires_at: '',
});

export const CompensationConfigEditor: React.FC<Props> = ({
  value,
  onChange,
  disabled,
  levelOptions = [],
}) => {
  const config: CompensationConfig = useMemo(() => {
    try {
      const parsed = JSON.parse(value || '{}');
      return {
        enabled: !!parsed.enabled,
        campaigns: Array.isArray(parsed.campaigns) ? parsed.campaigns : [],
      };
    } catch {
      return { enabled: false, campaigns: [] };
    }
  }, [value]);

  const emit = (next: CompensationConfig) => {
    onChange(JSON.stringify(next));
  };

  const updateConfig = (patch: Partial<CompensationConfig>) => {
    emit({ ...config, ...patch });
  };

  const updateCampaign = (index: number, patch: Partial<Campaign>) => {
    const campaigns = config.campaigns.map((c, i) => (i === index ? { ...c, ...patch } : c));
    emit({ ...config, campaigns });
  };

  const addCampaign = () => {
    emit({ ...config, campaigns: [...config.campaigns, emptyCampaign()] });
  };

  const removeCampaign = (index: number) => {
    emit({ ...config, campaigns: config.campaigns.filter((_, i) => i !== index) });
  };

  return (
    <div className="space-y-4">
      <div
        className={`flex flex-col gap-3 rounded-xl border px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between ${
          config.enabled
            ? 'border-[var(--a-success-border)] bg-[var(--a-success-soft)]'
            : 'border-[var(--a-border)] bg-[var(--a-surface-subtle)]'
        }`}
      >
        <div className="flex items-start gap-2.5">
          <Gift
            className={`mt-0.5 h-4 w-4 shrink-0 ${
              config.enabled ? 'text-[var(--a-success)]' : 'text-[var(--a-fg-muted)]'
            }`}
          />
          <div>
            <div className="text-[13.5px] font-semibold text-[var(--a-fg)]">补偿功能总开关</div>
            <p className="mt-0.5 text-xs text-[var(--a-fg-muted)]">
              关闭后所有补偿活动均不展示、不可领取。
            </p>
          </div>
        </div>
        <Switch
          aria-label="启用补偿功能"
          checked={config.enabled}
          onCheckedChange={(enabled) => updateConfig({ enabled })}
          disabled={disabled}
        />
      </div>

      {/* 活动列表 */}
      {config.campaigns.map((c, index) => (
        <div
          key={index}
          className="space-y-3.5 rounded-xl border border-[var(--a-border)] bg-[var(--a-surface)] p-4"
        >
          <div className="flex items-center justify-between gap-2">
            <label className="inline-flex cursor-pointer items-center gap-2 text-[13px] text-[var(--a-fg-muted)]">
              <Switch
                checked={c.enabled}
                onCheckedChange={(enabled) => updateCampaign(index, { enabled })}
                disabled={disabled}
              />
              <span>{c.enabled ? '已启用' : '已禁用'}</span>
            </label>
            <Button
              size="iconSm"
              variant="ghost"
              className="text-[var(--a-danger)] hover:bg-[var(--a-danger-soft)] hover:text-[var(--a-danger)]"
              onClick={() => removeCampaign(index)}
              disabled={disabled}
              aria-label={`删除补偿活动 ${c.title || index + 1}`}
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField label="活动标题/品相">
              <Input
                placeholder="如 20260628维护补偿"
                value={c.title}
                onChange={(event) => updateCampaign(index, { title: event.target.value })}
                disabled={disabled}
              />
            </FormField>

            <FormField label="活动ID（唯一）" hint="修改ID会重置已领取去重，谨慎">
              <Input
                placeholder="如 comp_20260628"
                value={c.id}
                onChange={(event) => updateCampaign(index, { id: event.target.value })}
                disabled={disabled}
              />
            </FormField>

            <FormField label="补偿天数">
              <Input
                type="number"
                min={1}
                step={1}
                value={String(c.days)}
                onChange={(event) => {
                  const parsedDays = Number(event.target.value);
                  updateCampaign(index, {
                    days: Number.isFinite(parsedDays) && parsedDays >= 1 ? Math.trunc(parsedDays) : 1,
                  });
                }}
                disabled={disabled}
              />
            </FormField>

            <FormField label="每人限领次数">
              <Input
                type="number"
                min={1}
                step={1}
                value={String(c.limit_per_user)}
                onChange={(event) => {
                  const parsedLimit = Number(event.target.value);
                  updateCampaign(index, {
                    limit_per_user:
                      Number.isFinite(parsedLimit) && parsedLimit >= 1 ? Math.trunc(parsedLimit) : 1,
                  });
                }}
                disabled={disabled}
              />
            </FormField>

            <FormField label="补偿等级模式">
              <Select
                value={c.level_mode || 'fixed'}
                onValueChange={(nextMode) =>
                  updateCampaign(index, {
                    level_mode: (nextMode || 'fixed') as 'fixed' | 'follow',
                  })
                }
                disabled={disabled}
              >
                <SelectTrigger aria-label="补偿等级模式">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="fixed">固定等级</SelectItem>
                  <SelectItem value="follow">跟随用户最高有效等级</SelectItem>
                </SelectContent>
              </Select>
            </FormField>

            {c.level_mode === 'fixed' ? (
              <FormField label="固定补偿等级">
                <Select
                  value={c.fixed_level ? `${c.fixed_level}|${c.category}` : ''}
                  onValueChange={(nextKey) => {
                    const [level, category] = String(nextKey || '').split('|');
                    updateCampaign(index, { fixed_level: level || '', category: category || 'GPT' });
                  }}
                  disabled={disabled}
                >
                  <SelectTrigger aria-label="固定补偿等级">
                    <SelectValue placeholder="选择等级" />
                  </SelectTrigger>
                  <SelectContent>
                    {levelOptions.map((pl) => (
                      <SelectItem key={`${pl.level}|${pl.category}`} value={`${pl.level}|${pl.category}`}>
                        {pl.level}（{pl.category}）
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FormField>
            ) : (
              <FormField label="套餐类别">
                <Input
                  placeholder="GPT"
                  value={c.category}
                  onChange={(event) => updateCampaign(index, { category: event.target.value })}
                  disabled={disabled}
                />
              </FormField>
            )}

            <FormField label="须在此时间前开通会员">
              <Input
                placeholder="2026-06-28 00:00:00（空=不限）"
                value={c.require_active_before}
                onChange={(event) => updateCampaign(index, { require_active_before: event.target.value })}
                disabled={disabled}
              />
            </FormField>

            <FormField label="活动过期时间">
              <Input
                placeholder="2026-07-05 23:59:59（空=不过期）"
                value={c.expires_at}
                onChange={(event) => updateCampaign(index, { expires_at: event.target.value })}
                disabled={disabled}
              />
            </FormField>
          </div>

          <label className="inline-flex cursor-pointer items-center gap-2 text-[13px] text-[var(--a-fg-muted)]">
            <Switch
              checked={c.require_still_active}
              onCheckedChange={(require_still_active) =>
                updateCampaign(index, { require_still_active })
              }
              disabled={disabled}
            />
            <span>领取时该等级会员仍须有效</span>
          </label>
        </div>
      ))}

      <Separator />

      <Button variant="secondary" onClick={addCampaign} disabled={disabled}>
        <Plus className="h-4 w-4" />
        新增补偿活动
      </Button>
    </div>
  );
};

export default CompensationConfigEditor;
