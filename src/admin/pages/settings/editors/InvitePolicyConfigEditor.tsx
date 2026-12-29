import React, { useMemo, useState } from 'react';
import { Plus, Trash2, Users } from 'lucide-react';
import { FormField } from '../../../components';
import {
  Alert,
  Badge,
  Button,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
} from '../../../ui';

interface RewardRule {
  enabled?: boolean;
  reward_mode?: 'duration' | 'cash';
  reward_ratio?: number;
  invitee_reward_ratio?: number;
  max_reward_order_count?: number;
  min_withdraw_amount?: number;
}

interface InvitePolicy {
  enabled: boolean;
  bind_only_on_register: boolean;
  reward_only_paid_purchase: boolean;
  exclude_exchange_orders: boolean;
  default_policy: RewardRule;
  package_rules: Record<string, RewardRule>;
}

interface PackageOption {
  id: number;
  package_name: string;
}

interface Props {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  packages?: PackageOption[];
}

const DEFAULT_RULE: Required<RewardRule> = {
  enabled: true,
  reward_mode: 'duration',
  reward_ratio: 0.1,
  invitee_reward_ratio: 0.05,
  max_reward_order_count: 3,
  min_withdraw_amount: 100,
};

const FALLBACK: InvitePolicy = {
  enabled: true,
  bind_only_on_register: true,
  reward_only_paid_purchase: true,
  exclude_exchange_orders: false,
  default_policy: DEFAULT_RULE,
  package_rules: {},
};

const numberValue = (value: unknown, fallback: number) =>
  Number.isFinite(Number(value)) ? Number(value) : fallback;

const RuleFields: React.FC<{
  rule: RewardRule;
  onChange: (rule: RewardRule) => void;
  disabled?: boolean;
  showEnabled?: boolean;
}> = ({ rule, onChange, disabled, showEnabled }) => {
  const current = { ...DEFAULT_RULE, ...rule };
  const update = (patch: Partial<RewardRule>) => onChange({ ...rule, ...patch });

  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {showEnabled && (
        <div className="flex min-h-14 items-center justify-between gap-3 rounded-xl border border-[var(--a-border)] bg-[var(--a-surface)] px-3.5 py-2.5 sm:col-span-2 lg:col-span-3">
          <div>
            <p className="text-[13px] font-medium text-[var(--a-fg)]">启用此套餐奖励</p>
            <p className="text-xs text-[var(--a-fg-muted)]">关闭后该套餐订单不发放邀请奖励</p>
          </div>
          <Switch
            aria-label="启用此套餐奖励"
            checked={current.enabled}
            onCheckedChange={(enabled) => update({ enabled })}
            disabled={disabled}
          />
        </div>
      )}

      <FormField label="邀请人奖励方式">
        <Select
          value={current.reward_mode}
          onValueChange={(val) =>
            update({ reward_mode: (val || 'duration') as 'duration' | 'cash' })
          }
          disabled={disabled}
        >
          <SelectTrigger aria-label="邀请人奖励方式">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="duration">返时长</SelectItem>
            <SelectItem value="cash">返现金</SelectItem>
          </SelectContent>
        </Select>
      </FormField>

      <FormField label="邀请人奖励比例（%）">
        <Input
          type="number"
          min={0}
          max={100}
          step={0.1}
          value={Number((numberValue(current.reward_ratio, 0.1) * 100).toFixed(4))}
          onChange={(e) => {
            const percent = Number(e.target.value);
            const clamped = Math.max(0, Math.min(100, Number.isFinite(percent) ? percent : 0));
            update({ reward_ratio: clamped / 100 });
          }}
          disabled={disabled}
        />
      </FormField>

      <FormField label="被邀请人返时长比例（%）">
        <Input
          type="number"
          min={0}
          max={100}
          step={0.1}
          value={Number((numberValue(current.invitee_reward_ratio, 0.05) * 100).toFixed(4))}
          onChange={(e) => {
            const percent = Number(e.target.value);
            const clamped = Math.max(0, Math.min(100, Number.isFinite(percent) ? percent : 0));
            update({ invitee_reward_ratio: clamped / 100 });
          }}
          disabled={disabled}
        />
      </FormField>

      <FormField label="最多奖励订单数" hint="0 表示不限制订单数">
        <Input
          type="number"
          min={0}
          step={1}
          value={numberValue(current.max_reward_order_count, 3)}
          onChange={(e) => {
            const count = Number(e.target.value);
            update({
              max_reward_order_count: Math.max(0, Math.trunc(Number.isFinite(count) ? count : 0)),
            });
          }}
          disabled={disabled}
        />
      </FormField>

      <FormField label="最低提现金额（元）" hint="仅返现金方式使用">
        <Input
          type="number"
          min={0}
          step={1}
          value={numberValue(current.min_withdraw_amount, 100)}
          onChange={(e) => {
            const amount = Number(e.target.value);
            update({ min_withdraw_amount: Math.max(0, Number.isFinite(amount) ? amount : 0) });
          }}
          disabled={disabled}
        />
      </FormField>
    </div>
  );
};

export const InvitePolicyConfigEditor: React.FC<Props> = ({
  value,
  onChange,
  disabled,
  packages = [],
}) => {
  const [newPackageId, setNewPackageId] = useState('');

  const parsed = useMemo(() => {
    try {
      const source = JSON.parse(value || '{}');
      return {
        config: {
          ...FALLBACK,
          ...source,
          default_policy: { ...DEFAULT_RULE, ...(source.default_policy || {}) },
          package_rules:
            source.package_rules && typeof source.package_rules === 'object'
              ? source.package_rules
              : {},
        } as InvitePolicy,
        error: '',
      };
    } catch {
      return { config: FALLBACK, error: '现有邀请奖励规则不是合法JSON，请重新保存。' };
    }
  }, [value]);

  const emit = (patch: Partial<InvitePolicy>) =>
    onChange(JSON.stringify({ ...parsed.config, ...patch }, null, 2));

  const packageName = (id: string) =>
    packages.find((item) => String(item.id) === id)?.package_name || `套餐 #${id}`;
  const availablePackages = packages.filter(
    (item) => !(String(item.id) in parsed.config.package_rules),
  );

  const addPackage = () => {
    if (!newPackageId) return;
    emit({
      package_rules: {
        ...parsed.config.package_rules,
        [newPackageId]: { ...parsed.config.default_policy, enabled: true },
      },
    });
    setNewPackageId('');
  };

  return (
    <div className="space-y-4">
      {parsed.error && (
        <Alert tone="danger" title="邀请奖励规则需要修复">
          {parsed.error}
        </Alert>
      )}

      <div
        className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-3 ${
          parsed.config.enabled
            ? 'border-[var(--a-success-border)] bg-[var(--a-success-soft)]'
            : 'border-[var(--a-border)] bg-[var(--a-surface-subtle)]'
        }`}
      >
        <div className="flex items-start gap-2.5 min-w-0">
          <Users
            className={`mt-0.5 h-4 w-4 shrink-0 ${
              parsed.config.enabled ? 'text-[var(--a-success)]' : 'text-[var(--a-fg-muted)]'
            }`}
          />
          <div className="min-w-0">
            <p className="text-[13px] font-semibold text-[var(--a-fg)]">邀请奖励总开关</p>
            <p className="mt-0.5 text-xs text-[var(--a-fg-muted)]">
              关闭后不再对新订单发放邀请人或被邀请人奖励。
            </p>
          </div>
        </div>
        <Switch
          aria-label="邀请奖励总开关"
          checked={parsed.config.enabled}
          onCheckedChange={(enabled) => emit({ enabled })}
          disabled={disabled}
        />
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-3">
          <div>
            <p className="text-[13px] font-medium text-[var(--a-fg)]">仅注册时绑定</p>
            <p className="text-xs text-[var(--a-fg-muted)]">阻止注册后补绑邀请码</p>
          </div>
          <Switch
            aria-label="仅注册时绑定邀请码"
            checked={parsed.config.bind_only_on_register}
            onCheckedChange={(bind_only_on_register) => emit({ bind_only_on_register })}
            disabled={disabled}
          />
        </div>
        <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-3">
          <div>
            <p className="text-[13px] font-medium text-[var(--a-fg)]">仅真实支付订单</p>
            <p className="text-xs text-[var(--a-fg-muted)]">排除非支付购买记录</p>
          </div>
          <Switch
            aria-label="仅真实支付订单奖励"
            checked={parsed.config.reward_only_paid_purchase}
            onCheckedChange={(reward_only_paid_purchase) => emit({ reward_only_paid_purchase })}
            disabled={disabled}
          />
        </div>
        <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-3">
          <div>
            <p className="text-[13px] font-medium text-[var(--a-fg)]">排除兑换订单</p>
            <p className="text-xs text-[var(--a-fg-muted)]">CDK兑换不计入奖励</p>
          </div>
          <Switch
            aria-label="排除兑换订单"
            checked={parsed.config.exclude_exchange_orders}
            onCheckedChange={(exclude_exchange_orders) => emit({ exclude_exchange_orders })}
            disabled={disabled}
          />
        </div>
      </div>

      <div>
        <div className="mb-3 flex items-center gap-2">
          <h4 className="text-[13.5px] font-semibold text-[var(--a-fg)]">默认奖励规则</h4>
          <Badge tone="primary">所有套餐</Badge>
        </div>
        <RuleFields
          rule={parsed.config.default_policy}
          onChange={(default_policy) => emit({ default_policy })}
          disabled={disabled}
        />
      </div>

      <div className="space-y-3 border-t border-[var(--a-border)] pt-4">
        <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
          <div>
            <h4 className="text-[13.5px] font-semibold text-[var(--a-fg)]">套餐专属规则</h4>
            <p className="text-xs text-[var(--a-fg-muted)]">专属规则会覆盖上方默认规则</p>
          </div>
          <div className="flex items-center gap-2">
            <div className="w-52">
              <Select
                value={newPackageId}
                onValueChange={setNewPackageId}
                disabled={disabled || availablePackages.length === 0}
              >
                <SelectTrigger aria-label="选择套餐">
                  <SelectValue placeholder="选择套餐" />
                </SelectTrigger>
                <SelectContent>
                  {availablePackages.map((item) => (
                    <SelectItem key={String(item.id)} value={String(item.id)}>
                      {item.package_name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Button
              size="sm"
              variant="secondary"
              onClick={addPackage}
              disabled={disabled || !newPackageId}
            >
              <Plus className="h-3.5 w-3.5" />
              添加
            </Button>
          </div>
        </div>

        {Object.entries(parsed.config.package_rules).map(([id, rule]) => (
          <div
            key={id}
            className="space-y-3 rounded-xl border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-3.5"
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-[13.5px] font-semibold text-[var(--a-fg)]">{packageName(id)}</p>
                <p className="text-xs text-[var(--a-fg-muted)]">套餐 ID: {id}</p>
              </div>
              <Button
                size="iconSm"
                variant="ghost"
                aria-label={`删除${packageName(id)}专属规则`}
                onClick={() => {
                  const next = { ...parsed.config.package_rules };
                  delete next[id];
                  emit({ package_rules: next });
                }}
                disabled={disabled}
                className="text-[var(--a-danger)] hover:bg-[var(--a-danger-soft)] hover:text-[var(--a-danger)]"
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
            <RuleFields
              rule={rule}
              onChange={(nextRule) =>
                emit({ package_rules: { ...parsed.config.package_rules, [id]: nextRule } })
              }
              disabled={disabled}
              showEnabled
            />
          </div>
        ))}

        {Object.keys(parsed.config.package_rules).length === 0 && (
          <p className="rounded-xl border border-dashed border-[var(--a-border)] p-4 text-center text-xs text-[var(--a-fg-muted)]">
            当前所有套餐都使用默认奖励规则
          </p>
        )}
      </div>
    </div>
  );
};
