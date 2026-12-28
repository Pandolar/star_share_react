import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Card, CardBody, Chip, Divider, Input, Modal, ModalBody, ModalContent, ModalFooter, ModalHeader, Select, SelectItem, Textarea } from '@heroui/react';
import { MessageSquarePlus, Paperclip, Send } from 'lucide-react';
import i18n from '../../../i18n';
import { feedbackApi, type FeedbackAttachment, type FeedbackTicket, type UserBadgeData, type UserFeedbackConfig } from '../../../services/userApi';
import { toast } from '../../../utils/toast';
import './communityMobile.css';

const statusLabelKey: Record<string, string> = { open: 'status.open', processing: 'status.processing', resolved: 'status.resolved', closed: 'status.closed' };
const statusColor: Record<string, 'warning' | 'primary' | 'success' | 'default'> = { open: 'warning', processing: 'primary', resolved: 'success', closed: 'default' };

const TAB_OPTIONS = [
  { key: 'announcements', labelKey: 'tabs.announcements' }, { key: 'profile', labelKey: 'tabs.profile' }, { key: 'subscription', labelKey: 'tabs.subscription' },
  { key: 'team', labelKey: 'tabs.team' }, { key: 'orders', labelKey: 'tabs.orders' }, { key: 'activity', labelKey: 'tabs.activity' },
  { key: 'invite', labelKey: 'tabs.invite' }, { key: 'about', labelKey: 'tabs.about' },
];
const EMOJI_OPTIONS = ['⭐', '✨', '🎉', '🔥', '💰', '📌', '🆕', '📢', '🌈', '👥'];

const dataUrlFor = (file: File) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result));
  reader.onerror = () => reject(new Error(i18n.t('user-misc:feedback.error.readImage')));
  reader.readAsDataURL(file);
});

const compressImage = async (file: File, maxBytes: number): Promise<{ dataUrl: string; mime: string }> => {
  const source = await dataUrlFor(file);
  const image = new Image();
  image.src = source;
  await new Promise<void>((resolve, reject) => { image.onload = () => resolve(); image.onerror = () => reject(new Error(i18n.t('user-misc:feedback.error.parseImage'))); });
  let width = image.width;
  let height = image.height;
  let quality = 0.9;
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    canvas.getContext('2d')?.drawImage(image, 0, 0, width, height);
    const dataUrl = canvas.toDataURL('image/webp', quality);
    const bytes = Math.ceil((dataUrl.length - dataUrl.indexOf(',') - 1) * 0.75);
    if (bytes <= maxBytes) return { dataUrl, mime: 'image/webp' };
    if (quality > 0.55) quality -= 0.1;
    else { width = Math.floor(width * 0.8); height = Math.floor(height * 0.8); quality = 0.85; }
  }
  throw new Error(i18n.t('user-misc:feedback.error.compressedTooLarge'));
};

const FeedbackImage: React.FC<{ attachment: FeedbackAttachment }> = ({ attachment }) => {
  const { t } = useTranslation('user-misc');
  const [source, setSource] = useState('');
  useEffect(() => {
    let cancelled = false;
    feedbackApi.getAttachment(attachment.id).then((response) => {
      if (!cancelled && response.code === 20000) setSource(`data:${response.data.mime_type};base64,${response.data.data_base64}`);
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [attachment.id]);
  return source ? <img src={source} alt={t('image.alt')} className="feedback-image max-h-32 rounded border border-default-200" /> : <Chip size="sm">{t('image.loading')}</Chip>;
};

export const FeedbackPanel: React.FC<{ mobileConfig?: UserFeedbackConfig }> = ({ mobileConfig }) => {
  const { t } = useTranslation('user-misc');
  const [config, setConfig] = useState<UserFeedbackConfig | null>(null);
  const [tickets, setTickets] = useState<FeedbackTicket[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [categoryId, setCategoryId] = useState('');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [attachments, setAttachments] = useState<FeedbackAttachment[]>([]);

  const categories = useMemo(() => config?.categories.filter((item) => item.enabled) || [], [config]);
  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const [configResponse, ticketResponse] = await Promise.all([
        mobileConfig ? { code: 20000, data: mobileConfig, msg: '' } : feedbackApi.getConfig(), feedbackApi.getTickets(),
      ]);
      if (configResponse.code !== 20000) throw new Error(configResponse.msg || i18n.t('user-misc:feedback.error.loadConfig'));
      setConfig(configResponse.data);
      if (ticketResponse.code !== 20000) throw new Error(ticketResponse.msg || i18n.t('user-misc:feedback.error.loadTickets'));
      setTickets(ticketResponse.data || []);
      if (configResponse.data.enabled && (await feedbackApi.markRead()).code === 20000) window.dispatchEvent(new Event('feedbackRead'));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : i18n.t('user-misc:feedback.error.loadTicketsFallback'));
    } finally {
      setLoading(false);
    }
  }, [mobileConfig]);
  useEffect(() => { void load(); }, [load]);

  const uploadFiles = async (files: FileList | null) => {
    if (!files || !config) return;
    const available = config.attachments.max_count - attachments.length;
    if (files.length > available) { toast.warning(t('warning.tooManyImages', { count: config.attachments.max_count })); return; }
    try {
      const uploaded: FeedbackAttachment[] = [];
      for (const file of Array.from(files)) {
        if (!config.attachments.allowed_mime_types.includes(file.type)) throw new Error(t('error.imageType'));
        if (file.size > config.attachments.max_upload_mb * 1024 * 1024) throw new Error(t('error.imageTooLarge', { size: config.attachments.max_upload_mb }));
        const compressed = await compressImage(file, config.attachments.max_compressed_mb * 1024 * 1024);
        const response = await feedbackApi.uploadAttachment(compressed.dataUrl, compressed.mime);
        if (response.code !== 20000) throw new Error(response.msg || t('error.uploadFailed'));
        uploaded.push(response.data);
      }
      setAttachments((current) => [...current, ...uploaded]);
    } catch (error) { toast.error(error instanceof Error ? error.message : t('error.uploadFailed')); }
  };

  const submit = async () => {
    if (!categoryId || !title.trim() || !content.trim()) { toast.warning(t('warning.requiredFields')); return; }
    setSubmitting(true);
    try {
      const response = await feedbackApi.createTicket({ category_id: categoryId, title: title.trim(), content: content.trim(), attachment_ids: attachments.map((item) => item.id), client_context: { path: window.location.pathname, user_agent: navigator.userAgent, source_domain: window.location.hostname } });
      if (response.code !== 20000) throw new Error(response.msg || t('error.submitFailed'));
      setTickets((current) => [response.data, ...current]);
      setOpen(false); setCategoryId(''); setTitle(''); setContent(''); setAttachments([]);
      toast.success(t('success.submitted'));
    } catch (error) { toast.error(error instanceof Error ? error.message : t('error.submitFailed')); }
    finally { setSubmitting(false); }
  };

  const closeTicket = async (ticket: FeedbackTicket) => {
    try {
      const response = await feedbackApi.updateTicket(ticket.id, 'close');
      if (response.code !== 20000) throw new Error(response.msg || t('error.closeFailed'));
      setTickets((current) => current.map((item) => item.id === ticket.id ? response.data : item));
      toast.success(t('success.closed'));
    } catch (error) { toast.error(error instanceof Error ? error.message : t('error.closeFailed')); }
  };


  if (loading || !config?.enabled) return mobileConfig ? <p role="status">{loading ? t('loading') : t('unavailable')}</p> : null;
  return <>
    <Card className="community-card feedback-panel border border-primary/20">
      <CardBody className="community-card-body gap-4 p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            {(!mobileConfig || config.entry_title !== '问题反馈') && <div className="flex items-center gap-2 font-semibold"><MessageSquarePlus className="h-5 w-5 text-primary" />{config.entry_title}</div>}
            {config.entry_description && <p className="mt-1 text-sm text-default-500">{config.entry_description}</p>}
          </div>
          <Button className="community-touch" color="primary" onPress={() => setOpen(true)}>{t('card.submit')}</Button>
        </div>
        {config.notice && <p className="rounded-lg bg-warning/10 px-3 py-2 text-xs text-default-600">{config.notice}</p>}
        <Divider />
        <div className="space-y-3"><div className="text-sm font-medium">{t('card.myTickets')}</div>{tickets.length === 0 ? <p className="text-sm text-default-500">{t('card.empty')}</p> : tickets.map((ticket) => <div key={ticket.id} className="rounded-lg border border-default-200 p-3"><div className="flex flex-wrap items-center justify-between gap-2"><div><span className="font-medium">{ticket.title}</span><span className="ml-2 text-xs text-default-400">#{ticket.id}</span></div><Chip size="sm" color={statusColor[ticket.status]} variant="flat">{statusLabelKey[ticket.status] ? t(statusLabelKey[ticket.status]) : ticket.status}</Chip></div><div className="mt-2 space-y-2">{ticket.messages.map((message) => <div key={message.id} className={message.role === 'admin' ? 'rounded bg-primary/5 p-2 text-sm' : 'text-sm'}><span className="mr-2 text-xs text-default-500">{message.role === 'admin' ? t('card.admin') : t('card.me')}</span>{message.content}{message.attachments.length > 0 && <div className="mt-2 flex flex-wrap gap-2">{message.attachments.map((attachment) => <FeedbackImage key={attachment.id} attachment={attachment} />)}</div>}</div>)}</div>{['open', 'processing'].includes(ticket.status) && <Button size="sm" variant="light" color="danger" className="mt-2" onPress={() => void closeTicket(ticket)}>{t('card.closeTicket')}</Button>}</div>)}</div>
        {!mobileConfig && <><Divider /><BadgePreferences /></>}
      </CardBody>
    </Card>
    <Modal isOpen={open} onClose={() => setOpen(false)} size="2xl" scrollBehavior="inside"><ModalContent className="feedback-modal"><ModalHeader>{t('modal.title')}</ModalHeader><ModalBody className="gap-4"><Select label={t('modal.category')} selectedKeys={categoryId ? [categoryId] : []} onSelectionChange={(keys) => setCategoryId(String(Array.from(keys)[0] || ''))}>{categories.map((item) => <SelectItem key={String(item.id)} description={item.description}>{item.name}</SelectItem>)}</Select><Input label={t('modal.titleLabel')} value={title} onValueChange={setTitle} maxLength={config.limits.max_title_length} /><Textarea label={t('modal.description')} value={content} onValueChange={setContent} minRows={5} maxLength={config.limits.max_content_length} />{config.attachments.enabled && <div><input id="feedback-images" type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={(event) => void uploadFiles(event.target.files)} /><Button className="feedback-upload" as="label" htmlFor="feedback-images" variant="flat" startContent={<Paperclip className="h-4 w-4" />}>{t('modal.uploadHint', { count: config.attachments.max_count, size: config.attachments.max_compressed_mb })}</Button><div className="mt-2 flex flex-wrap gap-2">{attachments.map((item) => <Chip key={item.id} onClose={() => setAttachments((current) => current.filter((entry) => entry.id !== item.id))}>{Math.ceil(item.bytes / 1024)} KiB</Chip>)}</div></div>}</ModalBody><ModalFooter><Button variant="light" onPress={() => setOpen(false)}>{t('modal.cancel')}</Button><Button color="primary" isLoading={submitting} startContent={!submitting && <Send className="h-4 w-4" />} onPress={() => void submit()}>{t('modal.submit')}</Button></ModalFooter></ModalContent></Modal>
  </>;
};

export function BadgePreferences({ tabs }: { tabs?: Array<{ key: string; label: string }> }) {
  const { t } = useTranslation('user-misc');
  const [badgeData, setBadgeData] = useState<UserBadgeData | null>(null);
  const [badgeSaving, setBadgeSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let cancelled = false;
    feedbackApi.getBadges().then(response => {
      if (cancelled) return;
      if (response.code === 20000) setBadgeData(response.data);
      else setFailed(true);
    }).catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  }, []);
  const saveBadge = async (tabKey: string, emoji: string) => {
    if (!badgeData) return;
    const next = { ...badgeData.overrides };
    if (emoji === 'none') delete next[tabKey];
    else next[tabKey] = emoji;
    setBadgeSaving(true);
    try {
      const response = await feedbackApi.setTabBadges(next);
      if (response.code !== 20000) throw new Error(response.msg || t('error.saveBadgeFailed'));
      setBadgeData((current) => current ? { ...current, overrides: response.data.tab_badges } : current);
      toast.success(t('success.badgeSaved'));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('error.saveBadgeFailed'));
    } finally {
      setBadgeSaving(false);
    }
  };
  if (!badgeData) return <p role="status">{failed ? t('badgeUnavailable') : t('loading')}</p>;
  const options = tabs ? tabs.filter(tab => TAB_OPTIONS.some(option => option.key === tab.key)) : TAB_OPTIONS.map(option => ({ key: option.key, label: t(option.labelKey) }));
  return <div className="space-y-2">
    <h2 className="text-sm font-medium">{t('badge.title')}</h2>
    <p className="text-xs text-default-500">{t('badge.description')}</p>
    <div className="grid gap-2 sm:grid-cols-2">{options.map(tab => (
      <div key={tab.key} className="rounded-lg border border-default-200 bg-content1 p-2">
        <div className="mb-2 text-sm">{tabs && tab.key === 'profile' ? t('tabs.mine') : tab.label}</div>
        <div className="feedback-badge-actions flex flex-wrap gap-1">
          <Button size="sm" variant={badgeData.overrides[tab.key] ? 'light' : 'flat'} isDisabled={badgeSaving} onPress={() => void saveBadge(tab.key, 'none')}>{t('badge.default')}</Button>
          {EMOJI_OPTIONS.map(emoji => <Button key={emoji} isIconOnly size="sm" variant={badgeData.overrides[tab.key] === emoji ? 'flat' : 'light'} isDisabled={badgeSaving} onPress={() => void saveBadge(tab.key, emoji)}>{emoji}</Button>)}
        </div>
      </div>
    ))}</div>
  </div>;
}
