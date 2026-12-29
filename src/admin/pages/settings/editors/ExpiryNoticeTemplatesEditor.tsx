import React, { useEffect, useMemo, useState } from 'react';
import adminApiService from '../../../../services/adminApi';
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
  Textarea,
  adminToast,
} from '../../../ui';

type Scene =
  | 'package_self'
  | 'package_whitelabel'
  | 'package_recall_self'
  | 'package_recall_whitelabel'
  | 'team_self'
  | 'team_whitelabel';

type Template = { enabled: boolean; format: 'text' | 'html'; subject: string; text: string; html: string };
type Templates = Partial<Record<Scene, Template>>;
type Config = {
  version: 1;
  active: { revision: number; templates: Templates };
  draft: { base_revision: number; templates: Templates } | null;
  history: Array<{ revision: number; published_at: string; editor: string; templates: Templates }>;
};
type Preview = { subject: string; body: string; is_html: boolean };
type Field = { key: string; description: string };

const scenes: Array<{ key: Scene; label: string }> = [
  { key: 'package_self', label: '个人套餐到期前提醒 · 自营' },
  { key: 'package_whitelabel', label: '个人套餐到期前提醒 · 白牌' },
  { key: 'package_recall_self', label: '个人套餐到期召回 · 自营' },
  { key: 'package_recall_whitelabel', label: '个人套餐到期召回 · 白牌' },
  { key: 'team_self', label: '团队订阅到期前提醒 · 自营' },
  { key: 'team_whitelabel', label: '团队订阅到期前提醒 · 白牌' },
];

const commonUserFields: Field[] = [
  { key: 'user.name', description: '收件用户的名称' },
  { key: 'user.email', description: '收件用户的邮箱地址' },
];

const selfFields: Field[] = [
  { key: 'platform.name', description: '平台名称（仅自营）' },
  { key: 'platform.domain', description: '平台域名（仅自营）' },
  { key: 'renew.url', description: '续费链接（仅自营）' },
  { key: 'renew.line', description: '纯文本续费入口行；无链接时为空，可能以换行开头（仅自营）' },
];

const preExpiryPackageFields: Field[] = [
  { key: 'package.name', description: '即将到期套餐的名称' },
  { key: 'package.level', description: '即将到期套餐的等级' },
  { key: 'package.category', description: '即将到期套餐的类别' },
];

const recallPackageFields: Field[] = [
  { key: 'package.name', description: '最后一个到期套餐的名称' },
  { key: 'package.level', description: '最后一个到期套餐的等级' },
  { key: 'package.category', description: '最后一个到期套餐的类别' },
];

const teamFields: Field[] = [
  { key: 'team.id', description: '团队 ID' },
  { key: 'team.name', description: '团队名称' },
  { key: 'team.seat_count', description: '团队席位数量' },
  { key: 'team.package_name', description: '团队订阅套餐名称' },
  { key: 'team.level', description: '团队订阅套餐等级' },
];

const preExpiryFields: Field[] = [
  { key: 'notice.hours', description: '距到期的提前提醒小时数' },
  { key: 'notice.expiry_at', description: '套餐或团队订阅的到期时间（Asia/Shanghai）' },
  { key: 'notice.remaining', description: '距到期的格式化剩余时间' },
];

const recallFields: Field[] = [
  { key: 'notice.hours', description: '配置的到期后发送延迟小时数' },
  { key: 'notice.expiry_at', description: '最后一个个人套餐的到期时间（Asia/Shanghai）' },
  { key: 'notice.elapsed', description: '自上次到期以来的格式化经过时间' },
];

const fields: Record<Scene, Field[]> = {
  package_self: [...commonUserFields, ...preExpiryFields, ...preExpiryPackageFields, ...selfFields],
  package_whitelabel: [...commonUserFields, ...preExpiryFields, ...preExpiryPackageFields],
  package_recall_self: [...commonUserFields, ...recallFields, ...recallPackageFields, ...selfFields],
  package_recall_whitelabel: [...commonUserFields, ...recallFields, ...recallPackageFields],
  team_self: [...commonUserFields, ...preExpiryFields, ...teamFields, ...selfFields],
  team_whitelabel: [...commonUserFields, ...preExpiryFields, ...teamFields],
};

const safeParse = (value: string): Config | null => {
  try {
    const parsed = JSON.parse(value);
    if (parsed?.active?.templates && Number.isInteger(parsed.active.revision)) return parsed as Config;
    // Read previously stored direct templates as an unpublished initial release.
    if (parsed?.templates) {
      return {
        version: 1,
        active: { revision: 1, templates: parsed.templates },
        draft: null,
        history: [],
      };
    }
    return null;
  } catch {
    return null;
  }
};

export const ExpiryNoticeTemplatesEditor: React.FC<{
  value: string;
  onChange: (value: string) => void;
  disabled: boolean;
  draftSaved: boolean;
  onPublished: () => void;
}> = ({ value, onChange, disabled, draftSaved, onPublished }) => {
  const parsed = useMemo(() => safeParse(value), [value]);
  const [scene, setScene] = useState<Scene>('package_self');
  const [activeField, setActiveField] = useState<'subject' | 'text' | 'html'>('text');
  const [preview, setPreview] = useState<Preview | null>(null);
  const [recipient, setRecipient] = useState('');
  const [history, setHistory] = useState<Array<{ revision: number; published_at: string; editor: string }> | null>(null);
  const [historyRevision, setHistoryRevision] = useState('');
  const [busy, setBusy] = useState<'preview' | 'test' | 'defaults' | 'publish' | 'history' | 'rollback' | null>(null);
  const templates = parsed?.draft?.templates ?? parsed?.active.templates;
  const availableScenes = scenes.filter((item) => Boolean(templates?.[item.key]));
  const template = templates?.[scene];

  useEffect(() => {
    if (!template && availableScenes[0]) setScene(availableScenes[0].key);
  }, [availableScenes, template]);

  const put = (next: Template) => {
    if (!parsed) return;
    const nextTemplates = { ...(parsed.draft?.templates ?? parsed.active.templates), [scene]: next };
    const sameAsActive = JSON.stringify(nextTemplates) === JSON.stringify(parsed.active.templates);
    onChange(
      JSON.stringify({
        ...parsed,
        draft: sameAsActive ? null : { base_revision: parsed.active.revision, templates: nextTemplates },
      }),
    );
    setPreview(null);
  };

  const update = (patch: Partial<Template>) => {
    if (template) put({ ...template, ...patch });
  };

  const insertField = (field: string) => {
    if (!template) return;
    update({ [activeField]: `${template[activeField]}{{${field}}}` });
  };

  const callPreview = async () => {
    if (!template) return;
    setBusy('preview');
    try {
      const response = await adminApiService.previewExpiryNoticeTemplate({ scene, template });
      if (response.code !== 20000 || !response.data) throw new Error(response.msg || '模板预览失败');
      setPreview(response.data);
    } catch (error) {
      adminToast.error(error instanceof Error ? error.message : '模板预览失败');
    } finally {
      setBusy(null);
    }
  };

  const sendTest = async () => {
    if (!template || !recipient.trim()) return;
    setBusy('test');
    try {
      const response = await adminApiService.testExpiryNoticeTemplate({
        scene,
        template,
        recipient: recipient.trim(),
      });
      if (response.code !== 20000) throw new Error(response.msg || '测试邮件发送失败');
      adminToast.success(`测试邮件已发送至 ${recipient.trim()}`);
    } catch (error) {
      adminToast.error(error instanceof Error ? error.message : '测试邮件发送失败');
    } finally {
      setBusy(null);
    }
  };

  const restoreDefaults = async () => {
    if (!parsed) return;
    setBusy('defaults');
    try {
      const response = await adminApiService.getDefaultExpiryNoticeTemplates();
      if (response.code !== 20000 || !response.data) throw new Error(response.msg || '读取默认模板失败');
      const data = response.data as { templates?: Templates };
      if (!data.templates) throw new Error('默认模板格式无效');
      const next = {
        ...parsed,
        draft: { base_revision: parsed.active.revision, templates: data.templates },
      };
      onChange(JSON.stringify(next));
      setPreview(null);
      adminToast.success('默认模板已载入草稿，请预览、测试并发布');
    } catch (error) {
      adminToast.error(error instanceof Error ? error.message : '读取默认模板失败');
    } finally {
      setBusy(null);
    }
  };

  const loadHistory = async () => {
    setBusy('history');
    try {
      const response = await adminApiService.getExpiryNoticeTemplateHistory();
      if (response.code !== 20000 || !response.data) throw new Error(response.msg || '读取历史模板失败');
      setHistory(response.data);
    } catch (error) {
      adminToast.error(error instanceof Error ? error.message : '读取历史模板失败');
    } finally {
      setBusy(null);
    }
  };

  const publish = async () => {
    if (!parsed?.draft || !draftSaved) return;
    setBusy('publish');
    try {
      const response = await adminApiService.publishExpiryNoticeTemplates(parsed.active.revision);
      if (response.code !== 20000 || !response.data) throw new Error(response.msg || '发布模板失败');
      onChange(JSON.stringify(response.data));
      setPreview(null);
      onPublished();
      adminToast.success('邮件模板已发布');
    } catch (error) {
      adminToast.error(error instanceof Error ? error.message : '发布模板失败');
    } finally {
      setBusy(null);
    }
  };

  const rollback = async () => {
    if (!parsed || !historyRevision) return;
    const revision = Number(historyRevision);
    if (!Number.isSafeInteger(revision) || revision < 1) return;
    setBusy('rollback');
    try {
      const response = await adminApiService.rollbackExpiryNoticeTemplate(revision, parsed.active.revision);
      if (response.code !== 20000 || !response.data) throw new Error(response.msg || '恢复模板失败');
      onChange(JSON.stringify(response.data));
      onPublished();
      adminToast.success(`已将版本 ${revision} 恢复为新版本草稿，请检查后发布`);
    } catch (error) {
      adminToast.error(error instanceof Error ? error.message : '恢复模板失败');
    } finally {
      setBusy(null);
    }
  };

  if (!parsed || !template) {
    return availableScenes.length ? null : (
      <Alert tone="danger" title="模板 JSON 无效；请切换到原始 JSON 修复后再编辑。" />
    );
  }

  const isBusy = Boolean(busy);

  return (
    <div className="space-y-4">
      <Alert
        tone="info"
        title="保持原有提醒时间和邮件内容。编辑后先保存为草稿，发布后才影响定时发送。自营与白牌模板分开。"
      />

      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Badge tone="neutral">当前发布版本 v{parsed.active.revision}</Badge>
        {parsed.draft && (
          <Badge tone="warning">
            草稿基于 v{parsed.draft.base_revision}
            {draftSaved ? ' · 已保存' : ' · 未保存'}
          </Badge>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
        <FormField label="提醒场景">
          <Select
            value={scene}
            onValueChange={(nextValue) => {
              const next = nextValue as Scene;
              if (availableScenes.some((item) => item.key === next)) {
                setScene(next);
                setPreview(null);
                setActiveField(templates?.[next]?.format === 'html' ? 'html' : 'text');
              }
            }}
            disabled={disabled || isBusy}
          >
            <SelectTrigger aria-label="提醒场景">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {availableScenes.map((item) => (
                <SelectItem key={item.key} value={item.key}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FormField>

        <label className="inline-flex h-[var(--a-control-h,34px)] cursor-pointer items-center gap-2 rounded-lg border border-[var(--a-border)] bg-[var(--a-surface-subtle)] px-3 text-[13px] text-[var(--a-fg)]">
          <Switch
            checked={template.enabled}
            onCheckedChange={(enabled) => update({ enabled })}
            disabled={disabled || isBusy}
          />
          <span>启用此场景模板</span>
        </label>
      </div>

      {(scene === 'package_recall_self' || scene === 'package_recall_whitelabel') && (
        <Alert tone="warning" title="过期召回默认关闭">
          从最后一份个人套餐到期起算，默认满 48 小时才发、满 72 小时不再补发。等待时长可在「账号与通知」中修改；发送窗口始终为之后的 24 小时。
        </Alert>
      )}

      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_12rem]">
        <FormField label="邮件标题">
          <Input
            value={template.subject}
            onFocus={() => setActiveField('subject')}
            onChange={(event) => update({ subject: event.target.value })}
            maxLength={300}
            disabled={disabled || isBusy}
          />
        </FormField>
        <FormField label="正文格式">
          <Select
            value={template.format}
            onValueChange={(nextFormat) => {
              const format = (nextFormat || 'text') as Template['format'];
              setActiveField(format === 'html' ? 'html' : 'text');
              update({ format });
            }}
            disabled={disabled || isBusy}
          >
            <SelectTrigger aria-label="正文格式">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="text">纯文本</SelectItem>
              <SelectItem value="html">安全 HTML</SelectItem>
            </SelectContent>
          </Select>
        </FormField>
      </div>

      <div className="space-y-2.5 rounded-xl border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-3.5">
        <p className="text-[13px] font-medium text-[var(--a-fg)]">
          点击占位符会插入到：
          {activeField === 'subject' ? '邮件标题' : activeField === 'html' ? 'HTML 正文' : '纯文本正文'}
          。可点击对应输入框切换插入位置。
        </p>
        <div className="grid gap-2 sm:grid-cols-2">
          {fields[scene].map((field) => (
            <Button
              key={field.key}
              size="sm"
              variant="outline"
              className="h-auto min-h-8 w-full flex-wrap justify-start gap-x-2 gap-y-0.5 whitespace-normal px-2.5 py-1.5 text-left"
              disabled={disabled || isBusy}
              onClick={() => insertField(field.key)}
            >
              <code className="font-mono text-xs text-[var(--a-primary-text)]">{`{{${field.key}}}`}</code>
              <span className="text-xs text-[var(--a-fg-muted)]">{field.description}</span>
            </Button>
          ))}
        </div>
      </div>

      <FormField label="纯文本正文">
        <Textarea
          rows={8}
          value={template.text}
          onFocus={() => setActiveField('text')}
          onChange={(event) => update({ text: event.target.value })}
          maxLength={20000}
          disabled={disabled || isBusy}
        />
      </FormField>

      <FormField
        label="HTML 正文"
        hint="只允许白名单 HTML；脚本、样式、图片及事件属性会被清除。变量会自动转义。"
      >
        <Textarea
          rows={8}
          value={template.html}
          onFocus={() => setActiveField('html')}
          onChange={(event) => update({ html: event.target.value })}
          maxLength={20000}
          disabled={disabled || isBusy}
        />
      </FormField>

      <div className="flex flex-wrap items-end gap-2.5">
        <Button
          variant="secondary"
          disabled={disabled || isBusy}
          loading={busy === 'preview'}
          onClick={() => void callPreview()}
        >
          预览样例
        </Button>

        <FormField label="测试收件邮箱" className="w-full max-w-xs sm:w-64">
          <Input
            type="email"
            placeholder="name@example.com"
            value={recipient}
            onChange={(event) => setRecipient(event.target.value)}
            disabled={disabled || isBusy}
          />
        </FormField>

        <Button
          variant="secondary"
          disabled={disabled || !recipient.trim() || isBusy}
          loading={busy === 'test'}
          onClick={() => void sendTest()}
        >
          发送测试邮件
        </Button>

        <Button
          variant="ghost"
          disabled={disabled || isBusy}
          loading={busy === 'defaults'}
          onClick={() => void restoreDefaults()}
        >
          载入默认模板草稿
        </Button>

        <Button
          variant="secondary"
          disabled={disabled || isBusy}
          loading={busy === 'history'}
          onClick={() => void loadHistory()}
        >
          查看历史版本
        </Button>

        <Button
          variant="primary"
          disabled={disabled || isBusy || !parsed.draft || !draftSaved}
          loading={busy === 'publish'}
          onClick={() => void publish()}
        >
          发布草稿
        </Button>
      </div>

      {parsed.draft && !draftSaved && (
        <Alert tone="warning" title="先在上方配置卡片点击「确认」保存草稿，再发布。" />
      )}

      {history && (
        <section className="flex flex-wrap items-end gap-3 rounded-xl border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-3.5">
          <FormField label="恢复历史版本" className="min-w-[240px] flex-1">
            <Select
              value={historyRevision}
              onValueChange={setHistoryRevision}
              disabled={isBusy || !history.length}
            >
              <SelectTrigger aria-label="恢复历史版本">
                <SelectValue placeholder={history.length ? '选择历史版本' : '暂无历史版本'} />
              </SelectTrigger>
              <SelectContent>
                {history.map((item) => (
                  <SelectItem key={item.revision} value={String(item.revision)}>
                    v{item.revision} · {item.published_at} · {item.editor || '未知'}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>
          <Button
            variant="warningSoft"
            disabled={isBusy || !historyRevision}
            loading={busy === 'rollback'}
            onClick={() => void rollback()}
          >
            恢复为新草稿
          </Button>
        </section>
      )}

      {preview && (
        <section className="space-y-2.5 rounded-xl border border-[var(--a-border)] bg-[var(--a-surface)] p-4">
          <div className="flex items-center gap-2">
            <h3 className="text-[14px] font-semibold text-[var(--a-fg)]">安全清洗后的预览</h3>
            <Badge tone="neutral">{preview.is_html ? 'HTML' : '纯文本'}</Badge>
          </div>
          <p className="text-[13.5px] font-medium text-[var(--a-fg)]">{preview.subject}</p>
          {preview.is_html ? (
            <iframe
              title="安全邮件模板预览"
              sandbox=""
              srcDoc={preview.body}
              className="h-80 w-full rounded-lg border border-[var(--a-border)] bg-white"
            />
          ) : (
            <pre className="max-h-80 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-3 text-[13px] text-[var(--a-fg)]">
              {preview.body}
            </pre>
          )}
        </section>
      )}
    </div>
  );
};
