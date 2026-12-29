import React, { useMemo, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { FormField } from '../../../components';
import { Alert, Button, Input, Switch, Textarea } from '../../../ui';
import type {
  InviteCashbackCampaign,
  InviteCashbackConfig,
  InviteCashbackPackageRule,
} from '../../../../types/admin';
import { fromLocalDateTimeInput, toLocalDateTimeInput } from '../../../../utils/localDateTime';

interface Props {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}

const createCampaign = (): InviteCashbackCampaign => ({
  id: '',
  name: '',
  enabled: false,
  auto_enroll_eligible: false,
  starts_at: '',
  ends_at: '',
  eligibility: {
    min_account_age_days: 0,
    min_cash_paid_amount: 0,
    min_package_duration_days: 0,
  },
  cashback: {
    default_rate: 0,
    min_order_basis_amount: 0,
    max_reward_orders_per_invitee: 0,
    package_rules: {},
  },
  invitee_reward: { enabled: false, duration_ratio: 0 },
  copywriting: { headline: '', share_template: '', ended_message: '' },
});

const fallback: InviteCashbackConfig = {
  enabled: false,
  withdrawal: { enabled: false, min_amount: 100, notice: '提现暂未开放' },
  purchase_credit: { enabled: false, min_payable_amount: 10 },
  campaigns: [],
};

const localValue = (value: string) => toLocalDateTimeInput(value);
const isoValue = (value: string) => fromLocalDateTimeInput(value);

export const InviteCashbackSettingsEditor: React.FC<Props> = ({ value, onChange, disabled }) => {
  const [packageIds, setPackageIds] = useState<Record<number, string>>({});

  const parsed = useMemo(() => {
    try {
      const source = JSON.parse(value || '{}');
      return {
        config: {
          ...fallback,
          ...source,
          withdrawal: { ...fallback.withdrawal, ...(source.withdrawal || {}) },
          purchase_credit: { ...fallback.purchase_credit, ...(source.purchase_credit || {}) },
          campaigns: Array.isArray(source.campaigns) ? source.campaigns : [],
        } as InviteCashbackConfig,
        error: '',
      };
    } catch {
      return {
        config: fallback,
        error: '现有返现活动配置不是合法 JSON，请切换原始 JSON 修复。',
      };
    }
  }, [value]);

  const emit = (config: InviteCashbackConfig) => onChange(JSON.stringify(config, null, 2));

  const updateCampaign = (
    index: number,
    updater: (campaign: InviteCashbackCampaign) => InviteCashbackCampaign,
  ) =>
    emit({
      ...parsed.config,
      campaigns: parsed.config.campaigns.map((campaign, current) =>
        current === index ? updater(campaign) : campaign,
      ),
    });

  const updateRule = (
    index: number,
    packageId: string,
    updater: (rule: InviteCashbackPackageRule) => InviteCashbackPackageRule,
  ) =>
    updateCampaign(index, (campaign) => ({
      ...campaign,
      cashback: {
        ...campaign.cashback,
        package_rules: {
          ...campaign.cashback.package_rules,
          [packageId]: updater(campaign.cashback.package_rules[packageId]),
        },
      },
    }));

  return (
    <div className="space-y-5">
      {parsed.error && (
        <Alert tone="danger" title="返现活动配置需要修复">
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
        <div className="min-w-0">
          <p className="text-[13px] font-semibold text-[var(--a-fg)]">自营限时返现</p>
          <p className="mt-0.5 text-xs text-[var(--a-fg-muted)]">
            白牌和代理站不参与；总开关与每场活动默认关闭。
          </p>
        </div>
        <Switch
          aria-label="返现总开关"
          checked={parsed.config.enabled}
          onCheckedChange={(enabled) => emit({ ...parsed.config, enabled })}
          disabled={disabled}
        />
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <label className="flex items-center justify-between gap-3 rounded-xl border border-[var(--a-border)] bg-[var(--a-surface-subtle)] px-3.5 py-2.5 text-[13px] text-[var(--a-fg)]">
          <span>开放提现</span>
          <Switch
            checked={parsed.config.withdrawal.enabled}
            onCheckedChange={(enabled) =>
              emit({ ...parsed.config, withdrawal: { ...parsed.config.withdrawal, enabled } })
            }
            disabled={disabled}
          />
        </label>
        <label className="flex items-center justify-between gap-3 rounded-xl border border-[var(--a-border)] bg-[var(--a-surface-subtle)] px-3.5 py-2.5 text-[13px] text-[var(--a-fg)]">
          <span>允许返现余额抵扣个人套餐</span>
          <Switch
            checked={parsed.config.purchase_credit.enabled}
            onCheckedChange={(enabled) =>
              emit({
                ...parsed.config,
                purchase_credit: { ...parsed.config.purchase_credit, enabled },
              })
            }
            disabled={disabled}
          />
        </label>
        <FormField
          label="返现抵扣最低实付"
          hint="0 表示可全额抵扣；设置 1、10 等金额时保留对应现金实付"
        >
          <Input
            type="number"
            min={0}
            step={0.01}
            value={parsed.config.purchase_credit.min_payable_amount}
            onChange={(e) => {
              const num = Number(e.target.value);
              emit({
                ...parsed.config,
                purchase_credit: {
                  ...parsed.config.purchase_credit,
                  min_payable_amount: Number.isNaN(num) ? 0 : Math.max(0, num),
                },
              });
            }}
            disabled={disabled}
          />
        </FormField>
        <FormField label="最低提现金额">
          <Input
            type="number"
            min={0}
            step={1}
            value={parsed.config.withdrawal.min_amount}
            onChange={(e) => {
              const num = Number(e.target.value);
              emit({
                ...parsed.config,
                withdrawal: {
                  ...parsed.config.withdrawal,
                  min_amount: Number.isFinite(num) ? Math.max(0, num) : 0,
                },
              });
            }}
            disabled={disabled}
          />
        </FormField>
        <FormField label="提现提示" className="md:col-span-2">
          <Input
            value={parsed.config.withdrawal.notice}
            onChange={(e) =>
              emit({
                ...parsed.config,
                withdrawal: { ...parsed.config.withdrawal, notice: e.target.value },
              })
            }
            disabled={disabled}
          />
        </FormField>
      </div>

      <div className="flex items-center justify-between">
        <h4 className="text-[13.5px] font-semibold text-[var(--a-fg)]">活动列表</h4>
        <Button
          size="sm"
          variant="secondary"
          onClick={() =>
            emit({
              ...parsed.config,
              campaigns: [...parsed.config.campaigns, createCampaign()],
            })
          }
          disabled={disabled}
        >
          <Plus className="h-3.5 w-3.5" />
          新增活动
        </Button>
      </div>

      {parsed.config.campaigns.map((campaign, index) => (
        <div
          key={index}
          className="space-y-4 rounded-xl border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-3.5"
        >
          <div className="flex items-center justify-between gap-2">
            <strong className="text-[13.5px] font-semibold text-[var(--a-fg)]">
              {campaign.name || `活动 ${index + 1}`}
            </strong>
            <Button
              size="iconSm"
              variant="ghost"
              aria-label="删除活动"
              onClick={() =>
                emit({
                  ...parsed.config,
                  campaigns: parsed.config.campaigns.filter((_, current) => current !== index),
                })
              }
              disabled={disabled}
              className="text-[var(--a-danger)] hover:bg-[var(--a-danger-soft)] hover:text-[var(--a-danger)]"
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>

          <div className="grid gap-3 md:grid-cols-3">
            <FormField label="活动 ID">
              <Input
                value={campaign.id}
                onChange={(e) =>
                  updateCampaign(index, (current) => ({ ...current, id: e.target.value }))
                }
                disabled={disabled}
              />
            </FormField>
            <FormField label="活动名称">
              <Input
                value={campaign.name}
                onChange={(e) =>
                  updateCampaign(index, (current) => ({ ...current, name: e.target.value }))
                }
                disabled={disabled}
              />
            </FormField>
            <div className="flex flex-col justify-end gap-2">
              <label className="flex items-center justify-between gap-2 rounded-lg border border-[var(--a-border)] bg-[var(--a-surface)] px-3 py-1.5 text-xs text-[var(--a-fg)]">
                <span>启用活动</span>
                <Switch
                  checked={campaign.enabled}
                  onCheckedChange={(enabled) =>
                    updateCampaign(index, (current) => ({ ...current, enabled }))
                  }
                  disabled={disabled}
                />
              </label>
              <label className="flex items-center justify-between gap-2 rounded-lg border border-[var(--a-border)] bg-[var(--a-surface)] px-3 py-1.5 text-xs text-[var(--a-fg)]">
                <span>符合资格用户默认开启</span>
                <Switch
                  checked={campaign.auto_enroll_eligible === true}
                  onCheckedChange={(auto_enroll_eligible) =>
                    updateCampaign(index, (current) => ({ ...current, auto_enroll_eligible }))
                  }
                  disabled={disabled}
                />
              </label>
            </div>

            <FormField label="开始时间">
              <Input
                type="datetime-local"
                aria-label="开始时间"
                value={localValue(campaign.starts_at)}
                onChange={(e) =>
                  updateCampaign(index, (current) => ({
                    ...current,
                    starts_at: isoValue(e.target.value),
                  }))
                }
                disabled={disabled}
              />
            </FormField>
            <FormField label="结束时间">
              <Input
                type="datetime-local"
                aria-label="结束时间"
                value={localValue(campaign.ends_at)}
                onChange={(e) =>
                  updateCampaign(index, (current) => ({
                    ...current,
                    ends_at: isoValue(e.target.value),
                  }))
                }
                disabled={disabled}
              />
            </FormField>

            <FormField label="注册满天数">
              <Input
                type="number"
                min={0}
                step={1}
                value={campaign.eligibility.min_account_age_days}
                onChange={(e) => {
                  const num = Number(e.target.value);
                  updateCampaign(index, (current) => ({
                    ...current,
                    eligibility: {
                      ...current.eligibility,
                      min_account_age_days: Math.max(0, Math.trunc(Number.isFinite(num) ? num : 0)),
                    },
                  }));
                }}
                disabled={disabled}
              />
            </FormField>
            <FormField label="累计现金实付">
              <Input
                type="number"
                min={0}
                step={0.01}
                value={campaign.eligibility.min_cash_paid_amount}
                onChange={(e) => {
                  const num = Number(e.target.value);
                  updateCampaign(index, (current) => ({
                    ...current,
                    eligibility: {
                      ...current.eligibility,
                      min_cash_paid_amount: Number.isFinite(num) ? Math.max(0, num) : 0,
                    },
                  }));
                }}
                disabled={disabled}
              />
            </FormField>
            <FormField label="累计套餐时长（天）">
              <Input
                type="number"
                min={0}
                step={1}
                value={campaign.eligibility.min_package_duration_days}
                onChange={(e) => {
                  const num = Number(e.target.value);
                  updateCampaign(index, (current) => ({
                    ...current,
                    eligibility: {
                      ...current.eligibility,
                      min_package_duration_days: Math.max(
                        0,
                        Math.trunc(Number.isFinite(num) ? num : 0),
                      ),
                    },
                  }));
                }}
                disabled={disabled}
              />
            </FormField>

            <FormField label="默认返现比例" hint="0.08 表示 8%">
              <Input
                type="number"
                min={0}
                max={1}
                step={0.01}
                value={campaign.cashback.default_rate}
                onChange={(e) => {
                  const num = Number(e.target.value);
                  updateCampaign(index, (current) => ({
                    ...current,
                    cashback: {
                      ...current.cashback,
                      default_rate: Number.isFinite(num) ? Math.max(0, Math.min(1, num)) : 0,
                    },
                  }));
                }}
                disabled={disabled}
              />
            </FormField>
            <FormField
              label="最低返现订单金额"
              hint="按净套餐实付判断；低于该值跳过，0 表示不限"
            >
              <Input
                type="number"
                min={0}
                step={0.01}
                value={campaign.cashback.min_order_basis_amount || 0}
                onChange={(e) => {
                  const num = Number(e.target.value);
                  updateCampaign(index, (current) => ({
                    ...current,
                    cashback: {
                      ...current.cashback,
                      min_order_basis_amount: Number.isFinite(num) ? Math.max(0, num) : 0,
                    },
                  }));
                }}
                disabled={disabled}
              />
            </FormField>
            <FormField label="每个下级最多奖励订单" hint="0 表示不限">
              <Input
                type="number"
                min={0}
                step={1}
                value={campaign.cashback.max_reward_orders_per_invitee}
                onChange={(e) => {
                  const num = Number(e.target.value);
                  updateCampaign(index, (current) => ({
                    ...current,
                    cashback: {
                      ...current.cashback,
                      max_reward_orders_per_invitee: Math.max(
                        0,
                        Math.trunc(Number.isFinite(num) ? num : 0),
                      ),
                    },
                  }));
                }}
                disabled={disabled}
              />
            </FormField>

            <div className="flex items-end">
              <label className="flex h-[var(--a-control-h,34px)] w-full items-center justify-between gap-2 rounded-lg border border-[var(--a-border)] bg-[var(--a-surface)] px-3 text-xs text-[var(--a-fg)]">
                <span>被邀请人返时长</span>
                <Switch
                  checked={campaign.invitee_reward.enabled}
                  onCheckedChange={(enabled) =>
                    updateCampaign(index, (current) => ({
                      ...current,
                      invitee_reward: { ...current.invitee_reward, enabled },
                    }))
                  }
                  disabled={disabled}
                />
              </label>
            </div>
            <FormField label="被邀请人时长比例">
              <Input
                type="number"
                min={0}
                max={1}
                step={0.01}
                value={campaign.invitee_reward.duration_ratio}
                onChange={(e) => {
                  const num = Number(e.target.value);
                  updateCampaign(index, (current) => ({
                    ...current,
                    invitee_reward: {
                      ...current.invitee_reward,
                      duration_ratio: Number.isFinite(num) ? Math.max(0, Math.min(1, num)) : 0,
                    },
                  }));
                }}
                disabled={disabled}
              />
            </FormField>
          </div>

          <div className="space-y-2 border-t border-[var(--a-border)] pt-3">
            <div className="flex items-end gap-2">
              <FormField label="套餐 ID" className="max-w-44">
                <Input
                  value={packageIds[index] || ''}
                  onChange={(e) =>
                    setPackageIds((current) => ({ ...current, [index]: e.target.value }))
                  }
                  placeholder="数字 ID"
                  disabled={disabled}
                />
              </FormField>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  const packageId = (packageIds[index] || '').trim();
                  if (!/^\d+$/.test(packageId) || campaign.cashback.package_rules[packageId]) {
                    return;
                  }
                  updateRule(index, packageId, () => ({
                    enabled: true,
                    rate: campaign.cashback.default_rate,
                  }));
                  setPackageIds((current) => ({ ...current, [index]: '' }));
                }}
                disabled={disabled}
              >
                添加套餐覆盖
              </Button>
            </div>

            {Object.entries(campaign.cashback.package_rules).map(([packageId, rule]) => (
              <div
                key={packageId}
                className="grid grid-cols-[auto_1fr_auto_auto] items-center gap-2.5 rounded-lg border border-[var(--a-border)] bg-[var(--a-surface)] px-3 py-2"
              >
                <span className="font-mono text-xs font-medium text-[var(--a-fg-muted)]">
                  #{packageId}
                </span>
                <Input
                  type="number"
                  aria-label={`套餐 ${packageId} 比例`}
                  min={0}
                  max={1}
                  step={0.01}
                  value={rule.rate}
                  onChange={(e) => {
                    const num = Number(e.target.value);
                    updateRule(index, packageId, (current) => ({
                      ...current,
                      rate: Number.isFinite(num) ? Math.max(0, Math.min(1, num)) : 0,
                    }));
                  }}
                  disabled={disabled}
                />
                <label className="inline-flex items-center gap-1.5 text-xs text-[var(--a-fg-muted)]">
                  <Switch
                    checked={rule.enabled}
                    onCheckedChange={(enabled) =>
                      updateRule(index, packageId, (current) => ({ ...current, enabled }))
                    }
                    disabled={disabled}
                  />
                  <span>启用</span>
                </label>
                <Button
                  size="iconSm"
                  variant="ghost"
                  aria-label="删除套餐覆盖"
                  onClick={() =>
                    updateCampaign(index, (current) => {
                      const package_rules = { ...current.cashback.package_rules };
                      delete package_rules[packageId];
                      return { ...current, cashback: { ...current.cashback, package_rules } };
                    })
                  }
                  disabled={disabled}
                  className="text-[var(--a-danger)] hover:bg-[var(--a-danger-soft)] hover:text-[var(--a-danger)]"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            ))}
          </div>

          <div className="grid gap-3 border-t border-[var(--a-border)] pt-3 md:grid-cols-3">
            <FormField label="活动标题">
              <Input
                value={campaign.copywriting.headline}
                onChange={(e) =>
                  updateCampaign(index, (current) => ({
                    ...current,
                    copywriting: { ...current.copywriting, headline: e.target.value },
                  }))
                }
                disabled={disabled}
              />
            </FormField>
            <FormField label="分享文案">
              <Textarea
                rows={2}
                value={campaign.copywriting.share_template}
                onChange={(e) =>
                  updateCampaign(index, (current) => ({
                    ...current,
                    copywriting: { ...current.copywriting, share_template: e.target.value },
                  }))
                }
                disabled={disabled}
              />
            </FormField>
            <FormField label="结束提示">
              <Textarea
                rows={2}
                value={campaign.copywriting.ended_message}
                onChange={(e) =>
                  updateCampaign(index, (current) => ({
                    ...current,
                    copywriting: { ...current.copywriting, ended_message: e.target.value },
                  }))
                }
                disabled={disabled}
              />
            </FormField>
          </div>
        </div>
      ))}
    </div>
  );
};
