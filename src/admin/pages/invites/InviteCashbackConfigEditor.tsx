import React, { useState } from 'react';
import { Plus, Save, Trash2 } from 'lucide-react';
import type {
  InviteCashbackCampaign,
  InviteCashbackConfig,
  InviteCashbackPackageRule,
} from '../../../types/admin';
import { fromLocalDateTimeInput, toLocalDateTimeInput } from '../../../utils/localDateTime';
import { EmptyState, FormField, LoadingState } from '../../components';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Separator,
  SimpleTooltip,
  Switch,
  Textarea,
} from '../../ui';

interface InviteCashbackConfigEditorProps {
  config: InviteCashbackConfig;
  isLoading: boolean;
  isSaving: boolean;
  readOnly?: boolean;
  onChange: (config: InviteCashbackConfig) => void;
  onSave: () => void;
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

const parseNumberInput = (raw: string): number => {
  if (raw.trim() === '') return 0;
  const parsed = Number(raw);
  return Number.isNaN(parsed) ? 0 : parsed;
};

const InviteCashbackConfigEditor: React.FC<InviteCashbackConfigEditorProps> = ({
  config,
  isLoading,
  isSaving,
  readOnly = false,
  onChange,
  onSave,
}) => {
  const [newPackageIds, setNewPackageIds] = useState<Record<number, string>>({});

  const updateCampaign = (
    index: number,
    update: (campaign: InviteCashbackCampaign) => InviteCashbackCampaign,
  ) => {
    onChange({
      ...config,
      campaigns: config.campaigns.map((campaign, i) => (i === index ? update(campaign) : campaign)),
    });
  };

  const updateRule = (
    index: number,
    packageId: string,
    update: (rule: InviteCashbackPackageRule) => InviteCashbackPackageRule,
  ) => {
    updateCampaign(index, (campaign) => ({
      ...campaign,
      cashback: {
        ...campaign.cashback,
        package_rules: {
          ...campaign.cashback.package_rules,
          [packageId]: update(campaign.cashback.package_rules[packageId]),
        },
      },
    }));
  };

  return (
    <div className="space-y-5 px-4 pb-6 md:px-6">
      {readOnly && (
        <Alert tone="warning" title="只读权限">
          当前账号仅具备返现配置查看权限，无法保存修改。
        </Alert>
      )}

      <Card>
        <CardHeader>
          <div>
            <CardTitle>限时邀请返现活动</CardTitle>
            <CardDescription>
              仅自营站生效；每场活动可选择是否给全部符合资格用户默认开启。
            </CardDescription>
          </div>
          <Button
            variant="primary"
            size="sm"
            loading={isSaving}
            disabled={isLoading || readOnly}
            onClick={onSave}
          >
            <Save className="h-3.5 w-3.5" />
            保存返现配置
          </Button>
        </CardHeader>

        <CardContent>
          {isLoading ? (
            <LoadingState label="加载返现配置中…" />
          ) : (
            <div className="space-y-6">
              {/* Global Cashback Switches & Limits */}
              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-[var(--a-border)] bg-[var(--a-surface-subtle)] px-3.5 py-2.5 text-[13px] text-[var(--a-fg)]">
                  <span>启用返现活动</span>
                  <Switch
                    checked={config.enabled}
                    disabled={readOnly}
                    onCheckedChange={(enabled) => onChange({ ...config, enabled })}
                  />
                </label>

                <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-[var(--a-border)] bg-[var(--a-surface-subtle)] px-3.5 py-2.5 text-[13px] text-[var(--a-fg)]">
                  <span>开放提现</span>
                  <Switch
                    checked={config.withdrawal.enabled}
                    disabled={readOnly}
                    onCheckedChange={(enabled) =>
                      onChange({ ...config, withdrawal: { ...config.withdrawal, enabled } })
                    }
                  />
                </label>

                <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-[var(--a-border)] bg-[var(--a-surface-subtle)] px-3.5 py-2.5 text-[13px] text-[var(--a-fg)]">
                  <span>允许返现余额抵扣个人套餐</span>
                  <Switch
                    checked={config.purchase_credit.enabled}
                    disabled={readOnly}
                    onCheckedChange={(enabled) =>
                      onChange({
                        ...config,
                        purchase_credit: { ...config.purchase_credit, enabled },
                      })
                    }
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <FormField
                  label="返现抵扣最低实付"
                  htmlFor="cb-min-payable"
                  hint="0 表示可全额抵扣；设置 1、10 等金额时保留对应现金实付"
                >
                  <Input
                    id="cb-min-payable"
                    type="number"
                    min={0}
                    step={0.01}
                    disabled={readOnly}
                    value={config.purchase_credit.min_payable_amount}
                    onChange={(e) =>
                      onChange({
                        ...config,
                        purchase_credit: {
                          ...config.purchase_credit,
                          min_payable_amount: parseNumberInput(e.target.value),
                        },
                      })
                    }
                  />
                </FormField>

                <FormField label="最低提现金额" htmlFor="cb-min-withdraw">
                  <Input
                    id="cb-min-withdraw"
                    type="number"
                    min={0}
                    step={0.01}
                    disabled={readOnly}
                    value={config.withdrawal.min_amount}
                    onChange={(e) =>
                      onChange({
                        ...config,
                        withdrawal: {
                          ...config.withdrawal,
                          min_amount: parseNumberInput(e.target.value),
                        },
                      })
                    }
                  />
                </FormField>

                <FormField label="提现提示" htmlFor="cb-withdraw-notice" className="md:col-span-2">
                  <Textarea
                    id="cb-withdraw-notice"
                    rows={2}
                    disabled={readOnly}
                    value={config.withdrawal.notice}
                    onChange={(e) =>
                      onChange({
                        ...config,
                        withdrawal: { ...config.withdrawal, notice: e.target.value },
                      })
                    }
                  />
                </FormField>
              </div>

              <Separator />

              {/* Campaigns Header */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-semibold text-[var(--a-fg)]">活动列表</h3>
                  <Badge tone="neutral">{config.campaigns.length} 场</Badge>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={readOnly}
                  onClick={() =>
                    onChange({ ...config, campaigns: [...config.campaigns, createCampaign()] })
                  }
                >
                  <Plus className="h-3.5 w-3.5" />
                  新增活动
                </Button>
              </div>

              {config.campaigns.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[var(--a-border)] py-10">
                  <EmptyState
                    title="暂无返现活动"
                    description="点击右上角「新增活动」创建第一场限时邀请返现活动。"
                  />
                </div>
              ) : (
                <div className="space-y-4">
                  {config.campaigns.map((campaign, index) => (
                    <div
                      key={index}
                      className="space-y-5 rounded-xl border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-4"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold text-[var(--a-fg)]">
                            活动 {index + 1}
                          </span>
                          {campaign.name && (
                            <span className="text-xs text-[var(--a-fg-muted)]">
                              · {campaign.name}
                            </span>
                          )}
                          <Badge tone={campaign.enabled ? 'success' : 'neutral'}>
                            {campaign.enabled ? '已启用' : '未启用'}
                          </Badge>
                        </div>

                        <SimpleTooltip content="删除活动">
                          <Button
                            variant="ghost"
                            size="iconSm"
                            aria-label="删除活动"
                            disabled={readOnly}
                            className="text-[var(--a-danger)] hover:bg-[var(--a-danger-soft)] hover:text-[var(--a-danger)]"
                            onClick={() =>
                              onChange({
                                ...config,
                                campaigns: config.campaigns.filter((_, i) => i !== index),
                              })
                            }
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </SimpleTooltip>
                      </div>

                      {/* Basic Campaign Info */}
                      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                        <FormField
                          label="活动 ID"
                          htmlFor={`cb-id-${index}`}
                          hint="字母、数字、下划线或连字符"
                        >
                          <Input
                            id={`cb-id-${index}`}
                            disabled={readOnly}
                            value={campaign.id}
                            onChange={(e) =>
                              updateCampaign(index, (c) => ({ ...c, id: e.target.value }))
                            }
                          />
                        </FormField>

                        <FormField label="活动名称" htmlFor={`cb-name-${index}`}>
                          <Input
                            id={`cb-name-${index}`}
                            disabled={readOnly}
                            value={campaign.name}
                            onChange={(e) =>
                              updateCampaign(index, (c) => ({ ...c, name: e.target.value }))
                            }
                          />
                        </FormField>

                        <div className="flex flex-col justify-end gap-2.5 pb-1">
                          <label className="inline-flex cursor-pointer items-center gap-2 text-[13px] text-[var(--a-fg)]">
                            <Switch
                              checked={campaign.enabled}
                              disabled={readOnly}
                              onCheckedChange={(enabled) =>
                                updateCampaign(index, (c) => ({ ...c, enabled }))
                              }
                            />
                            <span>启用本活动</span>
                          </label>
                          <label className="inline-flex cursor-pointer items-center gap-2 text-[13px] text-[var(--a-fg)]">
                            <Switch
                              checked={campaign.auto_enroll_eligible}
                              disabled={readOnly}
                              onCheckedChange={(auto_enroll_eligible) =>
                                updateCampaign(index, (c) => ({ ...c, auto_enroll_eligible }))
                              }
                            />
                            <span>符合资格用户默认开启</span>
                          </label>
                        </div>

                        <FormField label="开始时间" htmlFor={`cb-start-${index}`}>
                          <Input
                            id={`cb-start-${index}`}
                            type="datetime-local"
                            disabled={readOnly}
                            value={toLocalDateTimeInput(campaign.starts_at)}
                            onChange={(e) =>
                              updateCampaign(index, (c) => ({
                                ...c,
                                starts_at: fromLocalDateTimeInput(e.target.value),
                              }))
                            }
                          />
                        </FormField>

                        <FormField label="结束时间" htmlFor={`cb-end-${index}`}>
                          <Input
                            id={`cb-end-${index}`}
                            type="datetime-local"
                            disabled={readOnly}
                            value={toLocalDateTimeInput(campaign.ends_at)}
                            onChange={(e) =>
                              updateCampaign(index, (c) => ({
                                ...c,
                                ends_at: fromLocalDateTimeInput(e.target.value),
                              }))
                            }
                          />
                        </FormField>
                      </div>

                      {/* Eligibility */}
                      <div>
                        <h4 className="mb-2.5 text-xs font-semibold uppercase tracking-wide text-[var(--a-fg-muted)]">
                          参与资格
                        </h4>
                        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                          <FormField label="注册满天数" htmlFor={`cb-age-${index}`}>
                            <Input
                              id={`cb-age-${index}`}
                              type="number"
                              min={0}
                              step={1}
                              disabled={readOnly}
                              value={campaign.eligibility.min_account_age_days}
                              onChange={(e) =>
                                updateCampaign(index, (c) => ({
                                  ...c,
                                  eligibility: {
                                    ...c.eligibility,
                                    min_account_age_days: parseNumberInput(e.target.value),
                                  },
                                }))
                              }
                            />
                          </FormField>

                          <FormField label="累计现金实付金额" htmlFor={`cb-cash-${index}`}>
                            <Input
                              id={`cb-cash-${index}`}
                              type="number"
                              min={0}
                              step={0.01}
                              disabled={readOnly}
                              value={campaign.eligibility.min_cash_paid_amount}
                              onChange={(e) =>
                                updateCampaign(index, (c) => ({
                                  ...c,
                                  eligibility: {
                                    ...c.eligibility,
                                    min_cash_paid_amount: parseNumberInput(e.target.value),
                                  },
                                }))
                              }
                            />
                          </FormField>

                          <FormField label="累计套餐时长（天）" htmlFor={`cb-dur-${index}`}>
                            <Input
                              id={`cb-dur-${index}`}
                              type="number"
                              min={0}
                              step={1}
                              disabled={readOnly}
                              value={campaign.eligibility.min_package_duration_days}
                              onChange={(e) =>
                                updateCampaign(index, (c) => ({
                                  ...c,
                                  eligibility: {
                                    ...c.eligibility,
                                    min_package_duration_days: parseNumberInput(e.target.value),
                                  },
                                }))
                              }
                            />
                          </FormField>
                        </div>
                      </div>

                      {/* Cashback Rules */}
                      <div>
                        <h4 className="mb-2.5 text-xs font-semibold uppercase tracking-wide text-[var(--a-fg-muted)]">
                          返现规则
                        </h4>
                        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                          <FormField
                            label="默认返现比例"
                            htmlFor={`cb-rate-${index}`}
                            hint="0.15 表示 15%"
                          >
                            <Input
                              id={`cb-rate-${index}`}
                              type="number"
                              min={0}
                              max={1}
                              step={0.01}
                              disabled={readOnly}
                              value={campaign.cashback.default_rate}
                              onChange={(e) =>
                                updateCampaign(index, (c) => ({
                                  ...c,
                                  cashback: {
                                    ...c.cashback,
                                    default_rate: parseNumberInput(e.target.value),
                                  },
                                }))
                              }
                            />
                          </FormField>

                          <FormField
                            label="最低返现订单金额"
                            htmlFor={`cb-basis-${index}`}
                            hint="按净套餐实付判断；低于该值跳过，0 表示不限"
                          >
                            <Input
                              id={`cb-basis-${index}`}
                              type="number"
                              min={0}
                              step={0.01}
                              disabled={readOnly}
                              value={campaign.cashback.min_order_basis_amount || 0}
                              onChange={(e) =>
                                updateCampaign(index, (c) => ({
                                  ...c,
                                  cashback: {
                                    ...c.cashback,
                                    min_order_basis_amount: parseNumberInput(e.target.value),
                                  },
                                }))
                              }
                            />
                          </FormField>

                          <FormField
                            label="每位被邀请人最多奖励订单数"
                            htmlFor={`cb-max-orders-${index}`}
                          >
                            <Input
                              id={`cb-max-orders-${index}`}
                              type="number"
                              min={0}
                              step={1}
                              disabled={readOnly}
                              value={campaign.cashback.max_reward_orders_per_invitee}
                              onChange={(e) =>
                                updateCampaign(index, (c) => ({
                                  ...c,
                                  cashback: {
                                    ...c.cashback,
                                    max_reward_orders_per_invitee: parseNumberInput(e.target.value),
                                  },
                                }))
                              }
                            />
                          </FormField>
                        </div>

                        {/* Package Rules Override */}
                        <div className="mt-4 space-y-2.5">
                          <div className="flex flex-wrap items-end gap-2">
                            <FormField
                              label="套餐 ID"
                              htmlFor={`cb-new-pkg-${index}`}
                              className="w-44"
                            >
                              <Input
                                id={`cb-new-pkg-${index}`}
                                placeholder="输入数字套餐 ID"
                                disabled={readOnly}
                                value={newPackageIds[index] || ''}
                                onChange={(e) =>
                                  setNewPackageIds((current) => ({
                                    ...current,
                                    [index]: e.target.value,
                                  }))
                                }
                              />
                            </FormField>
                            <Button
                              variant="outline"
                              size="sm"
                              disabled={readOnly}
                              onClick={() => {
                                const packageId = newPackageIds[index]?.trim();
                                if (
                                  !packageId ||
                                  !/^\d+$/.test(packageId) ||
                                  campaign.cashback.package_rules[packageId]
                                ) {
                                  return;
                                }
                                updateRule(index, packageId, () => ({
                                  enabled: true,
                                  rate: campaign.cashback.default_rate,
                                }));
                                setNewPackageIds((current) => ({ ...current, [index]: '' }));
                              }}
                            >
                              添加套餐覆盖
                            </Button>
                          </div>

                          {Object.entries(campaign.cashback.package_rules).map(
                            ([packageId, rule]) => (
                              <div
                                key={packageId}
                                className="grid grid-cols-1 items-center gap-3 rounded-lg border border-[var(--a-border)] bg-[var(--a-surface)] px-3 py-2.5 sm:grid-cols-[auto_1fr_auto]"
                              >
                                <span className="font-mono text-xs font-medium text-[var(--a-fg)]">
                                  套餐 #{packageId}
                                </span>
                                <Input
                                  type="number"
                                  min={0}
                                  max={1}
                                  step={0.01}
                                  disabled={readOnly}
                                  aria-label={`套餐 ${packageId} 返现比例`}
                                  value={rule.rate}
                                  onChange={(e) =>
                                    updateRule(index, packageId, (current) => ({
                                      ...current,
                                      rate: parseNumberInput(e.target.value),
                                    }))
                                  }
                                />
                                <div className="flex items-center gap-3">
                                  <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-[var(--a-fg-muted)]">
                                    <Switch
                                      checked={rule.enabled}
                                      disabled={readOnly}
                                      onCheckedChange={(enabled) =>
                                        updateRule(index, packageId, (current) => ({
                                          ...current,
                                          enabled,
                                        }))
                                      }
                                    />
                                    <span>启用</span>
                                  </label>
                                  <SimpleTooltip content="删除套餐覆盖">
                                    <Button
                                      variant="ghost"
                                      size="iconSm"
                                      aria-label="删除套餐覆盖"
                                      disabled={readOnly}
                                      className="text-[var(--a-danger)] hover:bg-[var(--a-danger-soft)] hover:text-[var(--a-danger)]"
                                      onClick={() =>
                                        updateCampaign(index, (c) => {
                                          const { [packageId]: _removed, ...package_rules } =
                                            c.cashback.package_rules;
                                          void _removed;
                                          return {
                                            ...c,
                                            cashback: { ...c.cashback, package_rules },
                                          };
                                        })
                                      }
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </Button>
                                  </SimpleTooltip>
                                </div>
                              </div>
                            ),
                          )}
                        </div>
                      </div>

                      {/* Invitee Duration Reward */}
                      <div>
                        <h4 className="mb-2.5 text-xs font-semibold uppercase tracking-wide text-[var(--a-fg-muted)]">
                          被邀请人返时长
                        </h4>
                        <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-2">
                          <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-[var(--a-border)] bg-[var(--a-surface)] px-3.5 py-2.5 text-[13px] text-[var(--a-fg)]">
                            <span>启用被邀请人返时长</span>
                            <Switch
                              checked={campaign.invitee_reward.enabled}
                              disabled={readOnly}
                              onCheckedChange={(enabled) =>
                                updateCampaign(index, (c) => ({
                                  ...c,
                                  invitee_reward: { ...c.invitee_reward, enabled },
                                }))
                              }
                            />
                          </label>

                          <FormField
                            label="返时长比例"
                            htmlFor={`cb-invitee-ratio-${index}`}
                            hint="0.15 表示套餐时长的 15%"
                          >
                            <Input
                              id={`cb-invitee-ratio-${index}`}
                              type="number"
                              min={0}
                              max={1}
                              step={0.01}
                              disabled={readOnly}
                              value={campaign.invitee_reward.duration_ratio}
                              onChange={(e) =>
                                updateCampaign(index, (c) => ({
                                  ...c,
                                  invitee_reward: {
                                    ...c.invitee_reward,
                                    duration_ratio: parseNumberInput(e.target.value),
                                  },
                                }))
                              }
                            />
                          </FormField>
                        </div>
                      </div>

                      {/* Copywriting */}
                      <div>
                        <h4 className="mb-2.5 text-xs font-semibold uppercase tracking-wide text-[var(--a-fg-muted)]">
                          活动文案
                        </h4>
                        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                          <FormField label="活动标题" htmlFor={`cb-headline-${index}`}>
                            <Input
                              id={`cb-headline-${index}`}
                              disabled={readOnly}
                              value={campaign.copywriting.headline}
                              onChange={(e) =>
                                updateCampaign(index, (c) => ({
                                  ...c,
                                  copywriting: { ...c.copywriting, headline: e.target.value },
                                }))
                              }
                            />
                          </FormField>

                          <FormField
                            label="分享文案"
                            htmlFor={`cb-share-${index}`}
                            hint="支持 {campaign_name}、{rate_percent}、{invite_code}、{invite_link}、{starts_at}、{ends_at}"
                          >
                            <Textarea
                              id={`cb-share-${index}`}
                              rows={2}
                              disabled={readOnly}
                              value={campaign.copywriting.share_template}
                              onChange={(e) =>
                                updateCampaign(index, (c) => ({
                                  ...c,
                                  copywriting: { ...c.copywriting, share_template: e.target.value },
                                }))
                              }
                            />
                          </FormField>

                          <FormField label="结束提示" htmlFor={`cb-ended-${index}`}>
                            <Textarea
                              id={`cb-ended-${index}`}
                              rows={2}
                              disabled={readOnly}
                              value={campaign.copywriting.ended_message}
                              onChange={(e) =>
                                updateCampaign(index, (c) => ({
                                  ...c,
                                  copywriting: { ...c.copywriting, ended_message: e.target.value },
                                }))
                              }
                            />
                          </FormField>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
};

export default InviteCashbackConfigEditor;
