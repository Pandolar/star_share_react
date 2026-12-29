import React, { useMemo } from 'react';
import { ReceiptText } from 'lucide-react';
import { FormField } from '../../../components';
import { Alert, Input, Switch } from '../../../ui';

interface InvoiceConfig {
  enabled: boolean;
  min_package_amount: number;
  surcharge_rate: number;
  delivery_workdays: number;
}

interface Props {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}

const FALLBACK: InvoiceConfig = {
  enabled: true,
  min_package_amount: 100,
  surcharge_rate: 0.08,
  delivery_workdays: 10,
};

export const InvoiceConfigEditor: React.FC<Props> = ({ value, onChange, disabled }) => {
  const parsed = useMemo(() => {
    try {
      const source = JSON.parse(value || '{}');
      return { config: { ...FALLBACK, ...source } as InvoiceConfig, error: '' };
    } catch {
      return { config: FALLBACK, error: '现有开票配置不是合法JSON，请重新保存。' };
    }
  }, [value]);

  const emit = (patch: Partial<InvoiceConfig>) =>
    onChange(JSON.stringify({ ...parsed.config, ...patch }, null, 2));

  const points = Number(parsed.config.surcharge_rate || 0) * 100;

  return (
    <div className="space-y-4">
      {parsed.error && (
        <Alert tone="danger" title="开票配置需要修复">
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
          <ReceiptText
            className={`mt-0.5 h-4 w-4 shrink-0 ${
              parsed.config.enabled ? 'text-[var(--a-success)]' : 'text-[var(--a-fg-muted)]'
            }`}
          />
          <div className="min-w-0">
            <p className="text-[13px] font-semibold text-[var(--a-fg)]">开票功能总开关</p>
            <p className="mt-0.5 text-xs text-[var(--a-fg-muted)]">
              关闭后用户端不展示开票入口，后端也拒绝创建开票订单。
            </p>
          </div>
        </div>
        <Switch
          aria-label="开票功能总开关"
          checked={parsed.config.enabled}
          onCheckedChange={(enabled) => emit({ enabled })}
          disabled={disabled}
        />
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <FormField label="最低开票套餐金额（元）" hint="按套餐原价判断是否达到门槛">
          <Input
            type="number"
            min={0}
            step={1}
            value={Number(parsed.config.min_package_amount)}
            onChange={(e) => {
              const num = Number(e.target.value);
              emit({ min_package_amount: Math.max(0, Number.isFinite(num) ? num : 0) });
            }}
            disabled={disabled}
          />
        </FormField>
        <FormField label="开票加价点数" hint={`当前加 ${Number(points.toFixed(4))} 个点`}>
          <Input
            type="number"
            min={0}
            max={100}
            step={0.1}
            value={Number(points.toFixed(4))}
            onChange={(e) => {
              const nextPoints = Number(e.target.value);
              const clamped = Math.max(0, Math.min(100, Number.isFinite(nextPoints) ? nextPoints : 0));
              emit({ surcharge_rate: clamped / 100 });
            }}
            disabled={disabled}
          />
        </FormField>
        <FormField label="预计发送工作日">
          <Input
            type="number"
            min={1}
            max={365}
            step={1}
            value={Number(parsed.config.delivery_workdays)}
            onChange={(e) => {
              const num = Number(e.target.value);
              emit({
                delivery_workdays: Math.max(1, Math.min(365, Math.trunc(Number.isFinite(num) ? num : 1))),
              });
            }}
            disabled={disabled}
          />
        </FormField>
      </div>
    </div>
  );
};
