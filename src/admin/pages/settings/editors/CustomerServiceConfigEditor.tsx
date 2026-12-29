import React, { useMemo, useRef, useState } from 'react';
import { ImagePlus, Plus, Trash2, X } from 'lucide-react';
import adminApiService from '../../../../services/adminApi';
import { FormField } from '../../../components';
import {
  Alert,
  Badge,
  Button,
  ConfirmDialog,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
  Textarea,
  adminToast,
  type ConfirmRequest,
} from '../../../ui';

interface Props {
  value: string;
  onChange: (json: string) => void;
  disabled?: boolean;
}

type AttachmentKind = 'image' | 'document' | 'video' | 'audio';
type JsonRecord = Record<string, unknown>;

const KINDS: Array<{ key: AttachmentKind; label: string }> = [
  { key: 'image', label: '图片' },
  { key: 'document', label: '文档' },
  { key: 'video', label: '视频' },
  { key: 'audio', label: '音频' },
];

const DEFAULT_CONFIG: JsonRecord = {
  enabled: false,
  provider: 'chatwoot',
  scope: { self_site: true, whitelabel: false, distributor: false },
  entry: {
    tab_enabled: true,
    tab_label: '在线客服',
    floating_enabled: true,
    floating_position: 'right',
    floating_bubble: '需要帮助？联系客服',
    guest_enabled: false,
    guest_login_hint: '请先登录后再联系客服',
  },
  categories: [
    { id: 'general', name: '使用咨询', enabled: true, description: '产品使用、功能咨询' },
    { id: 'payment', name: '支付与订单', enabled: true, description: '支付、到账、退款' },
    { id: 'account', name: '账号与套餐', enabled: true, description: '登录、套餐、额度' },
    { id: 'bug', name: '故障报修', enabled: true, description: '页面或功能异常' },
  ],
  welcome: {
    title: '在线客服',
    message: '您好，请描述您遇到的问题，我们会尽快回复。',
    working_hours_enabled: false,
    working_hours: { start: '09:00', end: '22:00', days: [1, 2, 3, 4, 5, 6, 7], use_china_holidays: false },
    offline_message: '当前为非工作时间，我们会在工作时间内回复。',
    auto_reply_enabled: false,
    auto_reply_message: '已收到您的消息，客服会尽快回复。',
  },
  quick_replies: [
    {
      id: 'greet',
      title: '问候',
      content: '您好，很高兴为您服务，请描述您遇到的问题。',
      attachments: [],
      enabled: true,
    },
  ],
  attachments: {
    enabled: true,
    max_count_per_message: 6,
    max_total_mb_per_message: 30,
    types: {
      image: {
        enabled: true,
        extensions: ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.bmp'],
        max_upload_mb: 10,
        compress: true,
        max_compressed_mb: 3,
        max_edge: 1920,
        quality: 82,
      },
      document: {
        enabled: true,
        extensions: [
          '.pdf',
          '.doc',
          '.docx',
          '.xls',
          '.xlsx',
          '.ppt',
          '.pptx',
          '.txt',
          '.md',
          '.csv',
          '.zip',
          '.rar',
          '.7z',
        ],
        max_upload_mb: 20,
        compress: false,
      },
      video: { enabled: false, extensions: ['.mp4', '.mov', '.webm'], max_upload_mb: 30, compress: false },
      audio: { enabled: false, extensions: ['.mp3', '.m4a', '.wav', '.ogg'], max_upload_mb: 20, compress: false },
    },
  },
  limits: {
    max_subject_length: 60,
    max_content_length: 2000,
    max_messages_per_minute: 12,
    send_cooldown_seconds: 1,
    auto_close_days: 7,
    max_message_page_size: 50,
  },
  badge: { enabled: true, max_display: 99, show_on_floating: true },
  admin: {
    notify_enabled: false,
    notify_bark: false,
    notify_email: false,
    notify_email_to: '',
    notify_webhooks: [],
    page_size: 20,
    recall_window_minutes: 10,
  },
};

const record = (value: unknown): JsonRecord =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as JsonRecord) : {};
const mergeRecord = (fallback: JsonRecord, source: unknown): JsonRecord => ({
  ...fallback,
  ...record(source),
});
const integer = (value: number | undefined) => Math.trunc(value || 0);

const normalizeConfig = (source: unknown): JsonRecord => {
  const raw = record(source);
  const defaults = DEFAULT_CONFIG;
  const attachments = mergeRecord(record(defaults.attachments), raw.attachments);
  const attachmentTypes = mergeRecord(record(record(defaults.attachments).types), attachments.types);
  KINDS.forEach(({ key }) => {
    attachmentTypes[key] = mergeRecord(
      record(record(record(defaults.attachments).types)[key]),
      attachmentTypes[key],
    );
  });
  attachments.types = attachmentTypes;
  const welcome = mergeRecord(record(defaults.welcome), raw.welcome);
  welcome.working_hours = mergeRecord(
    record(record(defaults.welcome).working_hours),
    welcome.working_hours,
  );
  return {
    ...defaults,
    ...raw,
    scope: mergeRecord(record(defaults.scope), raw.scope),
    entry: mergeRecord(record(defaults.entry), raw.entry),
    categories: Array.isArray(raw.categories)
      ? raw.categories.map((item) =>
          mergeRecord({ id: '', name: '', enabled: true, description: '' }, item),
        )
      : defaults.categories,
    welcome,
    quick_replies: Array.isArray(raw.quick_replies)
      ? raw.quick_replies.map((item) =>
          mergeRecord({ id: '', title: '', content: '', attachments: [], enabled: true }, item),
        )
      : defaults.quick_replies,
    attachments,
    limits: mergeRecord(record(defaults.limits), raw.limits),
    badge: mergeRecord(record(defaults.badge), raw.badge),
    admin: mergeRecord(record(defaults.admin), raw.admin),
  };
};

export const CustomerServiceConfigEditor: React.FC<Props> = ({ value, onChange, disabled }) => {
  const [extensionInputs, setExtensionInputs] = useState<Partial<Record<AttachmentKind, string>>>({});
  const quickReplyImageInput = useRef<HTMLInputElement>(null);
  const [quickReplyImageIndex, setQuickReplyImageIndex] = useState<number | null>(null);
  const [quickReplyImageUploading, setQuickReplyImageUploading] = useState(false);
  const [confirm, setConfirm] = useState<ConfirmRequest | null>(null);

  const parsed = useMemo(() => {
    try {
      return { config: normalizeConfig(JSON.parse(value || '{}')), error: '' };
    } catch {
      return {
        config: normalizeConfig({}),
        error: '现有在线客服配置不是合法 JSON，请切换原始 JSON 修复。',
      };
    }
  }, [value]);

  const config = parsed.config;
  const section = (key: string) => record(config[key]);
  const emit = (patch: JsonRecord) => onChange(JSON.stringify({ ...config, ...patch }, null, 2));
  const patchSection = (key: string, patch: JsonRecord) =>
    emit({ [key]: { ...section(key), ...patch } });

  const updateCategory = (index: number, patch: JsonRecord) =>
    emit({
      categories: (config.categories as JsonRecord[]).map((item, current) =>
        current === index ? { ...item, ...patch } : item,
      ),
    });

  const updateReply = (index: number, patch: JsonRecord) =>
    emit({
      quick_replies: (config.quick_replies as JsonRecord[]).map((item, current) =>
        current === index ? { ...item, ...patch } : item,
      ),
    });

  const webhooks = Array.isArray(section('admin').notify_webhooks)
    ? (section('admin').notify_webhooks as JsonRecord[])
    : [];

  const updateWebhook = (index: number, patch: JsonRecord) =>
    patchSection('admin', {
      notify_webhooks: webhooks.map((item, current) =>
        current === index ? { ...item, ...patch } : item,
      ),
    });

  const addWebhook = () => {
    if (webhooks.length >= 8) return;
    patchSection('admin', {
      notify_webhooks: [
        ...webhooks,
        { id: `agent_${Date.now()}`, name: '第三方 Agent', url: '', enabled: true },
      ],
    });
  };

  const removeWebhook = (index: number) =>
    patchSection('admin', {
      notify_webhooks: webhooks.filter((_, current) => current !== index),
    });

  const fileData = (file: File) =>
    new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error('读取图片失败'));
      reader.readAsDataURL(file);
    });

  const uploadQuickReplyImages = async (files: FileList | null) => {
    if (quickReplyImageIndex === null || !files?.length) return;
    const reply = (config.quick_replies as JsonRecord[])[quickReplyImageIndex];
    const existing = Array.isArray(reply.attachments) ? reply.attachments.map(record) : [];
    if (existing.length + files.length > 4) return;
    setQuickReplyImageUploading(true);
    try {
      const uploaded = [];
      for (const file of Array.from(files)) {
        uploaded.push(
          await adminApiService.uploadCsQuickReplyImage({
            data_base64: await fileData(file),
            filename: file.name,
            mime_type: file.type,
          }),
        );
      }
      updateReply(quickReplyImageIndex, {
        attachments: [
          ...existing,
          ...uploaded.map(({ id, name, mime_type }) => ({ id, name, mime_type })),
        ],
      });
    } catch (error) {
      adminToast.error(error instanceof Error ? error.message : '上传图片失败');
    } finally {
      setQuickReplyImageUploading(false);
      setQuickReplyImageIndex(null);
    }
  };

  const attachmentTypes = record(section('attachments').types);
  const updateType = (kind: AttachmentKind, patch: JsonRecord) =>
    patchSection('attachments', {
      types: { ...attachmentTypes, [kind]: { ...record(attachmentTypes[kind]), ...patch } },
    });

  const addExtension = (kind: AttachmentKind) => {
    const extension = (extensionInputs[kind] || '').trim().toLowerCase();
    const current = ((record(attachmentTypes[kind]).extensions as unknown[]) || []).map(String);
    if (!extension || current.includes(extension)) return;
    updateType(kind, { extensions: [...current, extension] });
    setExtensionInputs((inputs) => ({ ...inputs, [kind]: '' }));
  };

  const numeric = (
    label: string,
    fieldValue: unknown,
    onValueChange: (next: number) => void,
    options?: { min?: number; max?: number; description?: string },
  ) => (
    <FormField label={label} hint={options?.description}>
      <Input
        type="number"
        min={options?.min}
        max={options?.max}
        step={1}
        value={String(Number(fieldValue) || 0)}
        onChange={(event) => onValueChange(integer(Number(event.target.value)))}
        disabled={disabled}
      />
    </FormField>
  );

  const scope = section('scope');
  const entry = section('entry');
  const welcome = section('welcome');
  const workingHours = record(welcome.working_hours);
  const attachments = section('attachments');
  const limits = section('limits');
  const badge = section('badge');
  const admin = section('admin');

  return (
    <>
      <div className="space-y-6">
        {parsed.error && (
          <Alert tone="danger" title="在线客服配置需要修复">
            {parsed.error}
          </Alert>
        )}

        <div
          className={`flex flex-col gap-3 rounded-xl border px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between ${
            config.enabled === true
              ? 'border-[var(--a-success-border)] bg-[var(--a-success-soft)]'
              : 'border-[var(--a-border)] bg-[var(--a-surface-subtle)]'
          }`}
        >
          <div>
            <div className="text-[13.5px] font-semibold text-[var(--a-fg)]">在线客服总开关</div>
            <p className="mt-0.5 text-xs text-[var(--a-fg-muted)]">
              开启后用户侧使用内置客服（需把“客服提供方”设为“内置客服”）。关闭时不影响“沿用 Chatwoot”的既有入口。
            </p>
          </div>
          <Switch
            aria-label="在线客服总开关"
            checked={config.enabled === true}
            onCheckedChange={(enabled) => emit({ enabled })}
            disabled={disabled}
          />
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          <FormField label="客服提供方">
            <Select
              value={String(config.provider)}
              onValueChange={(nextProvider) => emit({ provider: nextProvider || 'builtin' })}
              disabled={disabled}
            >
              <SelectTrigger aria-label="客服提供方">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="builtin">内置客服</SelectItem>
                <SelectItem value="chatwoot">沿用 Chatwoot</SelectItem>
                <SelectItem value="off">关闭</SelectItem>
              </SelectContent>
            </Select>
          </FormField>

          <div className="space-y-2">
            <p className="text-xs font-medium text-[var(--a-fg-muted)]">可用站点范围</p>
            <div className="flex flex-wrap items-center gap-4 pt-1">
              <label className="inline-flex cursor-pointer items-center gap-2 text-[13px] text-[var(--a-fg)]">
                <Switch
                  checked={scope.self_site === true}
                  onCheckedChange={(self_site) => patchSection('scope', { self_site })}
                  disabled={disabled}
                />
                <span>自营</span>
              </label>
              <label className="inline-flex cursor-pointer items-center gap-2 text-[13px] text-[var(--a-fg)]">
                <Switch
                  checked={scope.whitelabel === true}
                  onCheckedChange={(whitelabel) => patchSection('scope', { whitelabel })}
                  disabled={disabled}
                />
                <span>白牌</span>
              </label>
              <label className="inline-flex cursor-pointer items-center gap-2 text-[13px] text-[var(--a-fg)]">
                <Switch
                  checked={scope.distributor === true}
                  onCheckedChange={(distributor) => patchSection('scope', { distributor })}
                  disabled={disabled}
                />
                <span>分销商</span>
              </label>
            </div>
          </div>
        </div>

        <section className="space-y-3 rounded-xl border border-[var(--a-border)] bg-[var(--a-surface)] p-4">
          <h3 className="text-[14px] font-semibold text-[var(--a-fg)]">入口设置</h3>
          <div className="grid items-end gap-3 md:grid-cols-2">
            <label className="inline-flex h-[var(--a-control-h,34px)] cursor-pointer items-center gap-2 text-[13px] text-[var(--a-fg)]">
              <Switch
                checked={entry.tab_enabled === true}
                onCheckedChange={(tab_enabled) => patchSection('entry', { tab_enabled })}
                disabled={disabled}
              />
              <span>启用个人中心 Tab</span>
            </label>
            <FormField label="Tab 文案">
              <Input
                value={String(entry.tab_label)}
                onChange={(event) => patchSection('entry', { tab_label: event.target.value })}
                disabled={disabled}
              />
            </FormField>
            <label className="inline-flex h-[var(--a-control-h,34px)] cursor-pointer items-center gap-2 text-[13px] text-[var(--a-fg)]">
              <Switch
                checked={entry.floating_enabled === true}
                onCheckedChange={(floating_enabled) => patchSection('entry', { floating_enabled })}
                disabled={disabled}
              />
              <span>启用悬浮入口</span>
            </label>
            <FormField label="悬浮位置">
              <Select
                value={String(entry.floating_position)}
                onValueChange={(nextPosition) =>
                  patchSection('entry', { floating_position: nextPosition || 'right' })
                }
                disabled={disabled}
              >
                <SelectTrigger aria-label="悬浮位置">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="right">右侧</SelectItem>
                  <SelectItem value="left">左侧</SelectItem>
                </SelectContent>
              </Select>
            </FormField>
            <FormField label="悬浮气泡文案">
              <Input
                value={String(entry.floating_bubble)}
                onChange={(event) => patchSection('entry', { floating_bubble: event.target.value })}
                disabled={disabled}
              />
            </FormField>
            <label className="inline-flex h-[var(--a-control-h,34px)] cursor-pointer items-center gap-2 text-[13px] text-[var(--a-fg)]">
              <Switch
                checked={entry.guest_enabled === true}
                onCheckedChange={(guest_enabled) => patchSection('entry', { guest_enabled })}
                disabled={disabled}
              />
              <span>启用游客入口</span>
            </label>
            <FormField label="游客登录提示" className="md:col-span-2">
              <Input
                value={String(entry.guest_login_hint)}
                onChange={(event) => patchSection('entry', { guest_login_hint: event.target.value })}
                disabled={disabled}
              />
            </FormField>
          </div>
        </section>

        <section className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-[14px] font-semibold text-[var(--a-fg)]">咨询分类</h3>
            <Button
              size="sm"
              variant="secondary"
              onClick={() =>
                emit({
                  categories: [
                    ...(config.categories as JsonRecord[]),
                    { id: '', name: '', description: '', enabled: true },
                  ],
                })
              }
              disabled={disabled}
            >
              <Plus className="h-3.5 w-3.5" />
              新增分类
            </Button>
          </div>
          {(config.categories as JsonRecord[]).map((category, index) => (
            <div
              key={`${String(category.id)}-${index}`}
              className="grid items-end gap-3 rounded-xl border border-[var(--a-border)] bg-[var(--a-surface)] p-4 md:grid-cols-[1fr_1fr_2fr_auto_auto]"
            >
              <FormField label="ID">
                <Input
                  value={String(category.id)}
                  onChange={(event) => updateCategory(index, { id: event.target.value })}
                  disabled={disabled}
                />
              </FormField>
              <FormField label="名称">
                <Input
                  value={String(category.name)}
                  onChange={(event) => updateCategory(index, { name: event.target.value })}
                  disabled={disabled}
                />
              </FormField>
              <FormField label="描述">
                <Input
                  value={String(category.description)}
                  onChange={(event) => updateCategory(index, { description: event.target.value })}
                  disabled={disabled}
                />
              </FormField>
              <label className="inline-flex h-[var(--a-control-h,34px)] cursor-pointer items-center gap-2 text-[13px] text-[var(--a-fg)]">
                <Switch
                  checked={category.enabled === true}
                  onCheckedChange={(enabled) => updateCategory(index, { enabled })}
                  disabled={disabled}
                />
                <span>启用</span>
              </label>
              <Button
                size="iconSm"
                variant="ghost"
                className="mb-0.5 text-[var(--a-danger)] hover:bg-[var(--a-danger-soft)] hover:text-[var(--a-danger)]"
                aria-label={`删除分类 ${index + 1}`}
                onClick={() =>
                  emit({
                    categories: (config.categories as JsonRecord[]).filter(
                      (_, current) => current !== index,
                    ),
                  })
                }
                disabled={disabled}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          ))}
        </section>

        <section className="space-y-3 rounded-xl border border-[var(--a-border)] bg-[var(--a-surface)] p-4">
          <h3 className="text-[14px] font-semibold text-[var(--a-fg)]">欢迎语与自动回复</h3>
          <div className="grid items-end gap-3 md:grid-cols-2">
            <FormField label="标题">
              <Input
                value={String(welcome.title)}
                onChange={(event) => patchSection('welcome', { title: event.target.value })}
                disabled={disabled}
              />
            </FormField>
            <label className="inline-flex h-[var(--a-control-h,34px)] cursor-pointer items-center gap-2 text-[13px] text-[var(--a-fg)]">
              <Switch
                checked={welcome.working_hours_enabled === true}
                onCheckedChange={(working_hours_enabled) =>
                  patchSection('welcome', { working_hours_enabled })
                }
                disabled={disabled}
              />
              <span>启用工作时间</span>
            </label>
            <FormField label="欢迎语" className="md:col-span-2">
              <Textarea
                rows={2}
                value={String(welcome.message)}
                onChange={(event) => patchSection('welcome', { message: event.target.value })}
                disabled={disabled}
              />
            </FormField>
            <FormField label="工作开始时间">
              <Input
                type="time"
                value={String(workingHours.start)}
                onChange={(event) =>
                  patchSection('welcome', {
                    working_hours: { ...workingHours, start: event.target.value },
                  })
                }
                disabled={disabled}
              />
            </FormField>
            <FormField label="工作结束时间">
              <Input
                type="time"
                value={String(workingHours.end)}
                onChange={(event) =>
                  patchSection('welcome', {
                    working_hours: { ...workingHours, end: event.target.value },
                  })
                }
                disabled={disabled}
              />
            </FormField>
            <FormField label="非工作时间文案" className="md:col-span-2">
              <Textarea
                rows={2}
                value={String(welcome.offline_message)}
                onChange={(event) => patchSection('welcome', { offline_message: event.target.value })}
                disabled={disabled}
              />
            </FormField>
            <label className="inline-flex h-[var(--a-control-h,34px)] cursor-pointer items-center gap-2 text-[13px] text-[var(--a-fg)]">
              <Switch
                checked={welcome.auto_reply_enabled === true}
                onCheckedChange={(auto_reply_enabled) =>
                  patchSection('welcome', { auto_reply_enabled })
                }
                disabled={disabled}
              />
              <span>启用自动回复</span>
            </label>
            <FormField label="自动回复文案">
              <Textarea
                rows={2}
                value={String(welcome.auto_reply_message)}
                onChange={(event) =>
                  patchSection('welcome', { auto_reply_message: event.target.value })
                }
                disabled={disabled}
              />
            </FormField>
          </div>
        </section>

        <div className="space-y-2.5">
          <p className="text-[13.5px] font-medium text-[var(--a-fg)]">工作日</p>
          <div className="flex flex-wrap gap-3">
            {[
              ['1', '周一'],
              ['2', '周二'],
              ['3', '周三'],
              ['4', '周四'],
              ['5', '周五'],
              ['6', '周六'],
              ['7', '周日'],
            ].map(([day, label]) => {
              const dayNumber = Number(day);
              const days = Array.isArray(workingHours.days) ? workingHours.days.map(Number) : [];
              return (
                <label
                  key={day}
                  className="inline-flex cursor-pointer items-center gap-1.5 text-[13px] text-[var(--a-fg)]"
                >
                  <Switch
                    checked={days.includes(dayNumber)}
                    onCheckedChange={(selected) =>
                      patchSection('welcome', {
                        working_hours: {
                          ...workingHours,
                          days: selected
                            ? [...days, dayNumber].sort((a, b) => a - b)
                            : days.filter((item) => item !== dayNumber),
                        },
                      })
                    }
                    disabled={disabled}
                  />
                  <span>{label}</span>
                </label>
              );
            })}
          </div>
          <label className="inline-flex cursor-pointer items-start gap-2 pt-1 text-[13px] text-[var(--a-fg-muted)]">
            <Switch
              className="mt-0.5"
              checked={workingHours.use_china_holidays === true}
              onCheckedChange={(use_china_holidays) =>
                patchSection('welcome', {
                  working_hours: { ...workingHours, use_china_holidays },
                })
              }
              disabled={disabled}
            />
            <span>
              按中国法定节假日及调休安排（开启时以法定工作日为准，不使用上方星期选择；已收录 2024–2026 年，其他年份按周一至周五）
            </span>
          </label>
        </div>

        <section className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-[14px] font-semibold text-[var(--a-fg)]">客服快捷回复</h3>
            <Button
              size="sm"
              variant="secondary"
              onClick={() =>
                emit({
                  quick_replies: [
                    ...(config.quick_replies as JsonRecord[]),
                    { id: '', title: '', content: '', attachments: [], enabled: true },
                  ],
                })
              }
              disabled={disabled}
            >
              <Plus className="h-3.5 w-3.5" />
              新增快捷回复
            </Button>
          </div>

          <input
            ref={quickReplyImageInput}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            multiple
            className="hidden"
            onChange={(event) => {
              void uploadQuickReplyImages(event.target.files);
              event.target.value = '';
            }}
          />

          {(config.quick_replies as JsonRecord[]).map((reply, index) => (
            <div
              key={`${String(reply.id)}-${index}`}
              className="space-y-3 rounded-xl border border-[var(--a-border)] bg-[var(--a-surface)] p-4"
            >
              <div className="grid items-start gap-3 md:grid-cols-[1fr_1fr_1fr_2fr_auto_auto]">
                <FormField label="ID">
                  <Input
                    value={String(reply.id)}
                    onChange={(event) => updateReply(index, { id: event.target.value })}
                    disabled={disabled}
                  />
                </FormField>
                <FormField label="标题">
                  <Input
                    value={String(reply.title)}
                    onChange={(event) => updateReply(index, { title: event.target.value })}
                    disabled={disabled}
                  />
                </FormField>
                <FormField label="分组（空=最外层）">
                  <Input
                    value={String(reply.group || '')}
                    onChange={(event) => updateReply(index, { group: event.target.value })}
                    disabled={disabled}
                    maxLength={20}
                  />
                </FormField>
                <FormField label="内容">
                  <Textarea
                    rows={1}
                    value={String(reply.content)}
                    onChange={(event) => updateReply(index, { content: event.target.value })}
                    disabled={disabled}
                  />
                </FormField>
                <label className="mt-6 inline-flex h-[var(--a-control-h,34px)] cursor-pointer items-center gap-2 text-[13px] text-[var(--a-fg)]">
                  <Switch
                    checked={reply.enabled === true}
                    onCheckedChange={(enabled) => updateReply(index, { enabled })}
                    disabled={disabled}
                  />
                  <span>启用</span>
                </label>
                <Button
                  size="iconSm"
                  variant="ghost"
                  className="mt-6 text-[var(--a-danger)] hover:bg-[var(--a-danger-soft)] hover:text-[var(--a-danger)]"
                  aria-label={`删除快捷回复 ${index + 1}`}
                  onClick={() => {
                    setConfirm({
                      title: '删除快捷回复',
                      description: `确定删除快捷回复“${String(reply.title || reply.id)}”吗？保存配置后将无法恢复。`,
                      danger: true,
                      onConfirm: () =>
                        emit({
                          quick_replies: (config.quick_replies as JsonRecord[]).filter(
                            (_, current) => current !== index,
                          ),
                        }),
                    });
                  }}
                  disabled={disabled}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {(Array.isArray(reply.attachments) ? reply.attachments : []).map(
                  (item, attachmentIndex) => {
                    const attachment = record(item);
                    return (
                      <div
                        key={String(attachment.id)}
                        className="relative overflow-hidden rounded-lg border border-[var(--a-border)]"
                      >
                        <img
                          src={adminApiService.csAttachmentUrl(String(attachment.id))}
                          alt={`快捷回复图片${attachmentIndex + 1}`}
                          className="h-20 w-20 object-cover"
                        />
                        <Button
                          size="iconSm"
                          variant="danger"
                          className="absolute right-1 top-1 h-6 w-6"
                          aria-label={`删除快捷回复图片 ${attachmentIndex + 1}`}
                          disabled={disabled}
                          onClick={() =>
                            updateReply(index, {
                              attachments: (reply.attachments as unknown[]).filter(
                                (_, current) => current !== attachmentIndex,
                              ),
                            })
                          }
                        >
                          <Trash2 className="h-3 w-3" />
                        </Button>
                      </div>
                    );
                  },
                )}
                <Button
                  size="sm"
                  variant="secondary"
                  loading={quickReplyImageUploading && quickReplyImageIndex === index}
                  disabled={
                    disabled || (Array.isArray(reply.attachments) && reply.attachments.length >= 4)
                  }
                  onClick={() => {
                    setQuickReplyImageIndex(index);
                    window.setTimeout(() => quickReplyImageInput.current?.click(), 0);
                  }}
                >
                  <ImagePlus className="h-3.5 w-3.5" />
                  添加图片
                </Button>
              </div>
              <p className="text-xs text-[var(--a-fg-subtle)]">
                最多 4 张，可仅图片或图文混合；图片独立存储，不占用配置 JSON。
              </p>
            </div>
          ))}
        </section>

        <section className="space-y-4 rounded-xl border border-[var(--a-border)] bg-[var(--a-surface)] p-4">
          <h3 className="text-[14px] font-semibold text-[var(--a-fg)]">附件设置</h3>
          <div className="grid items-end gap-3 md:grid-cols-3">
            <label className="inline-flex h-[var(--a-control-h,34px)] cursor-pointer items-center gap-2 text-[13px] text-[var(--a-fg)]">
              <Switch
                checked={attachments.enabled === true}
                onCheckedChange={(enabled) => patchSection('attachments', { enabled })}
                disabled={disabled}
              />
              <span>允许附件</span>
            </label>
            {numeric(
              '单条最大附件数量',
              attachments.max_count_per_message,
              (max_count_per_message) => patchSection('attachments', { max_count_per_message }),
              { min: 1, max: 10 },
            )}
            {numeric(
              '单条附件总大小（MB）',
              attachments.max_total_mb_per_message,
              (max_total_mb_per_message) => patchSection('attachments', { max_total_mb_per_message }),
              { min: 1, max: 100 },
            )}
          </div>

          {KINDS.map(({ key, label }) => {
            const type = record(attachmentTypes[key]);
            const extensions = Array.isArray(type.extensions) ? type.extensions.map(String) : [];
            return (
              <div key={key} className="space-y-3 border-t border-[var(--a-border)] pt-4">
                <div className="flex flex-wrap items-center gap-4">
                  <strong className="text-[13.5px] font-semibold text-[var(--a-fg)]">{label}</strong>
                  <label className="inline-flex cursor-pointer items-center gap-2 text-[13px] text-[var(--a-fg)]">
                    <Switch
                      checked={type.enabled === true}
                      onCheckedChange={(enabled) => updateType(key, { enabled })}
                      disabled={disabled}
                    />
                    <span>启用{label}</span>
                  </label>
                </div>

                <div className="flex flex-wrap items-end gap-2">
                  <FormField label={`${label}扩展名`} className="w-full max-w-xs sm:w-56">
                    <Input
                      placeholder=".pdf"
                      value={extensionInputs[key] || ''}
                      onChange={(event) =>
                        setExtensionInputs((inputs) => ({ ...inputs, [key]: event.target.value }))
                      }
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                          event.preventDefault();
                          addExtension(key);
                        }
                      }}
                      disabled={disabled}
                    />
                  </FormField>
                  <Button variant="secondary" onClick={() => addExtension(key)} disabled={disabled}>
                    添加
                  </Button>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {extensions.map((extension) => (
                      <Badge key={extension} tone="neutral" className="gap-1 pr-1 font-mono">
                        <span>{extension}</span>
                        <button
                          type="button"
                          disabled={disabled}
                          aria-label={`移除扩展名 ${extension}`}
                          onClick={() =>
                            updateType(key, {
                              extensions: extensions.filter((item) => item !== extension),
                            })
                          }
                          className="inline-flex h-4 w-4 items-center justify-center rounded hover:bg-[var(--a-surface-hover)] hover:text-[var(--a-fg)] disabled:pointer-events-none disabled:opacity-40"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </Badge>
                    ))}
                  </div>
                </div>

                <div className="grid items-end gap-3 md:grid-cols-4">
                  {numeric(
                    '单文件上限（MB）',
                    type.max_upload_mb,
                    (max_upload_mb) => updateType(key, { max_upload_mb }),
                    { min: 1, max: 100 },
                  )}
                  {key === 'image' && (
                    <>
                      <label className="inline-flex h-[var(--a-control-h,34px)] cursor-pointer items-center gap-2 text-[13px] text-[var(--a-fg)]">
                        <Switch
                          checked={type.compress === true}
                          onCheckedChange={(compress) => updateType(key, { compress })}
                          disabled={disabled}
                        />
                        <span>压缩图片</span>
                      </label>
                      {numeric(
                        '压缩后上限（MB）',
                        type.max_compressed_mb,
                        (max_compressed_mb) => updateType(key, { max_compressed_mb }),
                        { min: 1, max: 20 },
                      )}
                      {numeric(
                        '最大边长',
                        type.max_edge,
                        (max_edge) => updateType(key, { max_edge }),
                        { min: 320, max: 4096 },
                      )}
                      {numeric(
                        '压缩质量',
                        type.quality,
                        (quality) => updateType(key, { quality }),
                        { min: 40, max: 95 },
                      )}
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </section>

        <section className="space-y-3 rounded-xl border border-[var(--a-border)] bg-[var(--a-surface)] p-4">
          <h3 className="text-[14px] font-semibold text-[var(--a-fg)]">限制与角标</h3>
          <div className="grid items-start gap-3 md:grid-cols-4">
            {numeric(
              '主题最大长度',
              limits.max_subject_length,
              (max_subject_length) => patchSection('limits', { max_subject_length }),
              { min: 1, max: 120 },
            )}
            {numeric(
              '消息最大长度',
              limits.max_content_length,
              (max_content_length) => patchSection('limits', { max_content_length }),
              { min: 1, max: 5000 },
            )}
            {numeric(
              '每分钟消息数',
              limits.max_messages_per_minute,
              (max_messages_per_minute) => patchSection('limits', { max_messages_per_minute }),
              { min: 1, max: 120 },
            )}
            {numeric(
              '发送冷却（秒）',
              limits.send_cooldown_seconds,
              (send_cooldown_seconds) => patchSection('limits', { send_cooldown_seconds }),
              { min: 0, max: 60 },
            )}
            {numeric(
              '自动关闭天数',
              limits.auto_close_days,
              (auto_close_days) => patchSection('limits', { auto_close_days }),
              { min: 0, max: 365, description: '0 表示不自动关闭' },
            )}
            {numeric(
              '消息单页数量',
              limits.max_message_page_size,
              (max_message_page_size) => patchSection('limits', { max_message_page_size }),
              { min: 10, max: 100 },
            )}
            <label className="mt-6 inline-flex h-[var(--a-control-h,34px)] cursor-pointer items-center gap-2 text-[13px] text-[var(--a-fg)]">
              <Switch
                checked={badge.enabled === true}
                onCheckedChange={(enabled) => patchSection('badge', { enabled })}
                disabled={disabled}
              />
              <span>启用未读角标</span>
            </label>
            {numeric(
              '角标显示上限',
              badge.max_display,
              (max_display) => patchSection('badge', { max_display }),
              { min: 1, max: 999 },
            )}
            <label className="inline-flex h-[var(--a-control-h,34px)] cursor-pointer items-center gap-2 text-[13px] text-[var(--a-fg)]">
              <Switch
                checked={badge.show_on_floating === true}
                onCheckedChange={(show_on_floating) => patchSection('badge', { show_on_floating })}
                disabled={disabled}
              />
              <span>悬浮入口显示角标</span>
            </label>
          </div>
        </section>

        <section className="space-y-3 rounded-xl border border-[var(--a-border)] bg-[var(--a-surface)] p-4">
          <h3 className="text-[14px] font-semibold text-[var(--a-fg)]">管理端偏好</h3>
          <div className="grid items-start gap-3 md:grid-cols-3">
            <label className="inline-flex h-[var(--a-control-h,34px)] cursor-pointer items-center gap-2 text-[13px] text-[var(--a-fg)]">
              <Switch
                checked={admin.notify_enabled === true}
                onCheckedChange={(notify_enabled) => patchSection('admin', { notify_enabled })}
                disabled={disabled}
              />
              <span>启用通知</span>
            </label>
            <label className="inline-flex h-[var(--a-control-h,34px)] cursor-pointer items-center gap-2 text-[13px] text-[var(--a-fg)]">
              <Switch
                checked={admin.notify_bark === true}
                onCheckedChange={(notify_bark) => patchSection('admin', { notify_bark })}
                disabled={disabled}
              />
              <span>Bark 通知</span>
            </label>
            <label className="inline-flex h-[var(--a-control-h,34px)] cursor-pointer items-center gap-2 text-[13px] text-[var(--a-fg)]">
              <Switch
                checked={admin.notify_email === true}
                onCheckedChange={(notify_email) => patchSection('admin', { notify_email })}
                disabled={disabled}
              />
              <span>邮件通知</span>
            </label>
            <FormField label="邮件通知收件人" hint="留空则不发邮件">
              <Input
                value={String(admin.notify_email_to ?? '')}
                onChange={(event) => patchSection('admin', { notify_email_to: event.target.value })}
                disabled={disabled}
              />
            </FormField>

            <div className="space-y-3 rounded-xl border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-3.5 md:col-span-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-[13.5px] font-medium text-[var(--a-fg)]">第三方 Agent Webhook</p>
                  <p className="text-xs text-[var(--a-fg-muted)]">
                    仅用户新消息触发；每个端点可独立开关，最多 8 个。
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={addWebhook}
                  disabled={disabled || webhooks.length >= 8}
                >
                  <Plus className="h-3.5 w-3.5" />
                  添加端点
                </Button>
              </div>
              <Alert tone="info" title="交付格式与安全约束">
                系统向 HTTPS 公网地址发送 POST JSON（不跟随重定向，单次超时 3 秒）：{'{'}&quot;event&quot;:&quot;customer_service.message.created&quot;,&quot;conversation_id&quot;:123,&quot;message_id&quot;:456,&quot;user_id&quot;:789,&quot;subject&quot;:&quot;…&quot;,&quot;preview&quot;:&quot;前 120 字&quot;,&quot;created_at&quot;:&quot;ISO-8601&quot;{'}'}。不发送完整消息正文、附件、会话令牌或认证密钥；此版本不配置或发送认证密钥，请使用不可猜测的专用 HTTPS 接收地址并在 Agent 端校验事件字段。
              </Alert>
              {webhooks.map((webhook, index) => (
                <div
                  key={String(webhook.id || index)}
                  className="grid items-start gap-3 rounded-xl border border-[var(--a-border)] bg-[var(--a-surface)] p-3 md:grid-cols-[1fr_1fr_1fr_auto]"
                >
                  <FormField label="端点名称">
                    <Input
                      value={String(webhook.name ?? '')}
                      onChange={(event) => updateWebhook(index, { name: event.target.value })}
                      disabled={disabled}
                    />
                  </FormField>
                  <FormField label="端点 ID" hint="小写字母、数字、_ 或 -">
                    <Input
                      value={String(webhook.id ?? '')}
                      onChange={(event) =>
                        updateWebhook(index, {
                          id: event.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, ''),
                        })
                      }
                      disabled={disabled}
                    />
                  </FormField>
                  <FormField label="HTTPS URL" hint="仅公网 HTTPS；保存时会校验 DNS">
                    <Input
                      type="url"
                      value={String(webhook.url ?? '')}
                      onChange={(event) => updateWebhook(index, { url: event.target.value })}
                      disabled={disabled}
                    />
                  </FormField>
                  <div className="mt-6 flex items-center gap-2">
                    <label className="inline-flex h-[var(--a-control-h,34px)] cursor-pointer items-center gap-1.5 text-[13px] text-[var(--a-fg)]">
                      <Switch
                        checked={webhook.enabled === true}
                        onCheckedChange={(enabled) => updateWebhook(index, { enabled })}
                        disabled={disabled}
                      />
                      <span>启用</span>
                    </label>
                    <Button
                      size="iconSm"
                      variant="ghost"
                      className="text-[var(--a-danger)] hover:bg-[var(--a-danger-soft)] hover:text-[var(--a-danger)]"
                      aria-label="删除 Webhook"
                      onClick={() => removeWebhook(index)}
                      disabled={disabled}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>

            {numeric(
              '管理端每页数量',
              admin.page_size,
              (page_size) => patchSection('admin', { page_size }),
              { min: 5, max: 100 },
            )}
            {numeric(
              '撤回时限（分钟）',
              admin.recall_window_minutes,
              (recall_window_minutes) => patchSection('admin', { recall_window_minutes }),
              { min: 1, max: 1440, description: '客服可撤回自己消息的时间窗口，超出后不可撤回' },
            )}
          </div>
        </section>
      </div>
      <ConfirmDialog request={confirm} onClose={() => setConfirm(null)} />
    </>
  );
};
