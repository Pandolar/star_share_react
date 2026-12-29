import { FormField } from '../../../components';
import { Alert, Input } from '../../../ui';
import type { HomeInfo } from '../../../../types/homeInfo';
import { defaultAnnouncement } from '../../../../config/homeContent';

interface Props {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}

export function HomeInfoConfigEditor({ value, onChange, disabled }: Props) {
  let config: HomeInfo;
  try {
    config = JSON.parse(value || '{}');
    if (!config || typeof config !== 'object' || Array.isArray(config)) throw new Error();
  } catch {
    return (
      <Alert tone="danger">
        首页信息不是有效的 JSON 对象，请切换到原始 JSON 修正后再编辑。
      </Alert>
    );
  }
  const site = config.siteInfo;
  // Preserve unedited and historical fields when writing an existing configuration.
  const update = (patch: HomeInfo) => onChange(JSON.stringify({ ...config, ...patch }, null, 2));

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <FormField
        className="sm:col-span-2"
        label="自营首页短公告"
        hint="点击公告进入测速页；未开启测速时进入模型广场。清空可关闭公告。"
      >
        <Input
          maxLength={48}
          value={config.announcement ?? defaultAnnouncement}
          disabled={disabled}
          onChange={(e) => update({ announcement: e.target.value })}
        />
      </FormField>
      <FormField label="联系邮箱">
        <Input
          type="email"
          value={site?.contactInfo?.email || ''}
          disabled={disabled}
          onChange={(e) =>
            update({
              siteInfo: {
                ...site,
                contactInfo: { ...site?.contactInfo, email: e.target.value },
              },
            })
          }
        />
      </FormField>
      <FormField label="ICP备案号">
        <Input
          value={site?.icpNumber || ''}
          disabled={disabled}
          onChange={(e) => update({ siteInfo: { ...site, icpNumber: e.target.value } })}
        />
      </FormField>
    </div>
  );
}
