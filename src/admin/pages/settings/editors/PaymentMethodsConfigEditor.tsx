import React, { useMemo } from 'react';
import { FormField } from '../../../components';
import {
  Alert,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
} from '../../../ui';
import {
  PaymentMethodIcon,
  paymentMethodLabel,
} from '../../../../components/PaymentMethodSelector';
import type { PaymentMethod } from '../../../../services/userApi';

type PaymentMethodsConfig = Record<PaymentMethod, boolean> & { default_method?: PaymentMethod };

interface Props {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}

const METHODS: readonly PaymentMethod[] = ['alipay', 'wxpay'];
const DEFAULT_CONFIG: PaymentMethodsConfig = { wxpay: true, alipay: true };

export const PaymentMethodsConfigEditor: React.FC<Props> = ({ value, onChange, disabled }) => {
  const parsed = useMemo<{ config: PaymentMethodsConfig; error: string }>(() => {
    if (!value.trim()) return { config: DEFAULT_CONFIG, error: '' };
    try {
      const source: unknown = JSON.parse(value);
      if (!source || typeof source !== 'object' || Array.isArray(source)) {
        return { config: DEFAULT_CONFIG, error: '支付方式配置必须是 JSON 对象。' };
      }
      const object = source as Record<string, unknown>;
      if (
        Object.keys(object).some(
          (key) => key !== 'wxpay' && key !== 'alipay' && key !== 'default_method',
        )
      ) {
        return {
          config: DEFAULT_CONFIG,
          error: '支付方式配置只支持 wxpay、alipay 和 default_method。',
        };
      }
      if (
        (object.wxpay !== undefined && typeof object.wxpay !== 'boolean') ||
        (object.alipay !== undefined && typeof object.alipay !== 'boolean')
      ) {
        return {
          config: DEFAULT_CONFIG,
          error: 'wxpay 和 alipay 必须使用严格的布尔值 true 或 false。',
        };
      }
      const preferred = object.default_method;
      if (preferred !== undefined && preferred !== 'alipay' && preferred !== 'wxpay') {
        return { config: DEFAULT_CONFIG, error: '默认支付方式必须为支付宝或微信支付。' };
      }
      return {
        config: {
          wxpay: object.wxpay !== false,
          alipay: object.alipay !== false,
          default_method: preferred,
        },
        error: '',
      };
    } catch {
      return {
        config: DEFAULT_CONFIG,
        error: '现有支付方式配置不是合法 JSON，请切换到原始 JSON 修正。',
      };
    }
  }, [value]);

  const { config, error } = parsed;
  const enabledMethods = METHODS.filter((method) => config[method]);
  const preferred = config.default_method;
  const selected = preferred && config[preferred] ? preferred : enabledMethods[0];
  const closed = enabledMethods.length === 0;
  const readOnly = disabled || Boolean(error);

  const emit = (patch: Partial<PaymentMethodsConfig>) =>
    onChange(JSON.stringify({ ...config, ...patch }, null, 2));

  return (
    <div className="space-y-3">
      {error && (
        <Alert tone="danger" title="支付方式配置需要修复">
          {error}
        </Alert>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        {METHODS.map((method) => (
          <div
            key={method}
            className="flex items-center justify-between gap-3 rounded-xl border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-3"
          >
            <div className="flex items-center gap-2">
              <PaymentMethodIcon method={method} className="h-5 w-5" />
              <span className="text-[13.5px] font-medium text-[var(--a-fg)]">
                {paymentMethodLabel(method)}支付
              </span>
            </div>
            <Switch
              aria-label={`${paymentMethodLabel(method)}支付`}
              checked={config[method]}
              onCheckedChange={(enabled) => emit({ [method]: enabled })}
              disabled={readOnly}
            />
          </div>
        ))}
      </div>

      <FormField
        label="默认支付方式"
        hint={
          preferred && !config[preferred] && selected
            ? `原默认方式「${paymentMethodLabel(preferred)}」已关闭，暂用「${paymentMethodLabel(selected)}」。`
            : '用于新结账；用户仍可手动切换到其他已启用的方式。'
        }
      >
        <Select
          value={selected || ''}
          onValueChange={(method) => {
            if ((method === 'alipay' || method === 'wxpay') && config[method]) {
              emit({ default_method: method });
            }
          }}
          disabled={readOnly || closed}
        >
          <SelectTrigger aria-label="默认支付方式">
            <SelectValue placeholder="没有已启用的支付方式" />
          </SelectTrigger>
          <SelectContent>
            {enabledMethods.map((method) => (
              <SelectItem key={method} value={method}>
                {paymentMethodLabel(method)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </FormField>

      <div
        className={`text-[13px] ${closed ? 'text-[var(--a-danger)]' : 'text-[var(--a-fg-muted)]'}`}
      >
        {closed
          ? '已关闭在线支付：个人、团队和配额重置的新支付将不可用。'
          : '配置应用于个人、团队和配额重置的新支付；已支付订单的回调和状态不受影响。'}
      </div>
      <div className="text-xs text-[var(--a-fg-subtle)]">
        修改后请刷新用户页面以更新可用支付方式。
      </div>
    </div>
  );
};
