import React, { useMemo } from 'react';
import { BellRing } from 'lucide-react';
import { FormField } from '../../../components';
import { Alert, Input } from '../../../ui';

interface BarkConfig {
  server_url: string;
  device_key: string;
}

interface Props {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}

const FALLBACK: BarkConfig = { server_url: 'https://api.day.app', device_key: '' };

export const BarkConfigEditor: React.FC<Props> = ({ value, onChange, disabled }) => {
  const parsed = useMemo(() => {
    try {
      return { config: { ...FALLBACK, ...JSON.parse(value || '{}') } as BarkConfig, error: '' };
    } catch {
      return { config: FALLBACK, error: '现有 Bark 通知配置不是合法JSON，请重新保存。' };
    }
  }, [value]);

  const emit = (patch: Partial<BarkConfig>) =>
    onChange(JSON.stringify({ ...parsed.config, ...patch }, null, 2));

  return (
    <div className="space-y-3">
      {parsed.error && (
        <Alert tone="danger" title="Bark 配置需要修复">
          {parsed.error}
        </Alert>
      )}
      <Alert tone="info" title="Bark 管理通知">
        <span className="inline-flex items-center gap-1.5">
          <BellRing className="h-3.5 w-3.5 shrink-0 text-[var(--a-primary-text)]" />
          用于支付异常、异常到账和待开票订单等运营提醒。设备密钥保存在服务端配置中。
        </span>
      </Alert>
      <div className="grid gap-3 sm:grid-cols-2">
        <FormField label="Bark 服务器地址">
          <Input
            value={parsed.config.server_url}
            onChange={(e) => emit({ server_url: e.target.value })}
            placeholder="https://api.day.app"
            disabled={disabled}
          />
        </FormField>
        <FormField label="设备密钥">
          <Input
            masked
            value={parsed.config.device_key}
            onChange={(e) => emit({ device_key: e.target.value })}
            placeholder="填写 Bark Device Key"
            disabled={disabled}
          />
        </FormField>
      </div>
    </div>
  );
};
