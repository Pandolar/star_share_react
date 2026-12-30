import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bell,
  BellOff,
  Bot,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  CircleDollarSign,
  Clock3,
  Copy,
  Flag,
  Gauge,
  Headphones,
  KeyRound,
  ListChecks,
  ListTodo,
  Moon,
  MoreHorizontal,
  Pin,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Square,
  StickyNote,
  Sun,
  UserRound,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import '../../styles/admin.css';
import './service.css';
import adminApiService from '../../../services/adminApi';
import type { AdminCsConversation } from '../../../types/admin';
import type { AssistMode, CsAssistTask } from '../../../types/csAssist';
import type { ChatAttachment, ChatAttachmentConfig, ChatMessage } from '../../../components/chat/types';
import { newClientMessageId } from '../../../components/chat/types';
import { IdentityAvatar } from '../../../components/identity/IdentityAvatar';
import brandLogoPng from '../../../assets/logo.png';
import { formatBytes } from '../../../components/chat/attachmentCache';
import { useCustomerService } from '../../../contexts/CustomerServiceContext';
import { useWhiteLabel } from '../../../contexts/WhiteLabelContext';
import { useAdminAuth } from '../../../contexts/AdminAuthContext';
import { csReasonText } from '../../../utils/csReasonText';
import { copyToClipboard } from '../../../utils/weChatUtils';
import { paymentMethodLabel } from '../../../components/PaymentMethodSelector';
import { BrandLogo, ChatListSkeleton, ChatMessagesSkeleton, EmptyState } from '../../components';
import { openAdminImageViewer } from '../../lib/imageViewer';
import { useAdminUIStore } from '../../stores/useAdminUIStore';
import {
  adminToast,
  Badge,
  Button,
  Checkbox,
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  FieldLabel,
  Input,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  SimpleTooltip,
  Textarea,
  TooltipProvider,
  VeynodeLoadingLine,
} from '../../ui';
import { UserPasswordResetDialog } from '../users/UserPasswordResetDialog';
import { CsAiManagementPanel } from './ai/CsAiManagementPanel';
import CustomerServiceContextPanel, { type PaymentCardPrefill } from './CustomerServiceContextPanel';
import CustomerServiceUserInfo from './CustomerServiceUserInfo';
import { FloatingAiDraftPanel, type FloatingAiTone } from './FloatingAiDraftPanel';
import { VeynodeChatComposer } from './VeynodeChatComposer';
import { VeynodeMessageList } from './VeynodeMessageList';
import {
  encodeFileToBase64ViaWorker,
  encodeFileToDataUrlViaWorker,
  prefetchAdminAttachmentsViaWorker,
  subscribeWorkerHeartbeat,
} from './workers/csWorkerClient';

const showToast = (msg: string, type: 'success' | 'error' | 'warning' | 'info' = 'info') => {
  adminToast[type](msg);
};

type ActiveAiDraft = { id: number; content: string; revision: number; reason?: string; confidence?: number; state?: string; source?: string; expiresAt?: string; createdAt?: string; originalText?: string; contextStale?: boolean; aiMeta?: Record<string,unknown> };
const assistIsActive = (task?: CsAssistTask | null) => Boolean(task && ['queued','context','generating','validating'].includes(task.status));

const FILTERS = [
  ['all', '全部'],
  ['unread', '未读'],
  ['taken_over', '已接管'],
  ['unclaimed', '未接管'],
  ['draft_pending', '待审核草稿'],
  ['overdue', '超时'],
  ['pinned', '置顶'],
];
const GROUPS = [
  { id: 'general', name: '普通跟进' },
  { id: 'supervisor', name: '主管待处理' },
];
const groupName = (groupId: string | null | undefined) => GROUPS.find((group) => group.id === groupId)?.name || '普通跟进';
const relativeTime = (value: string | null) => {
  if (!value) return '-';
  const seconds = Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 1000));
  return seconds < 60
    ? '刚刚'
    : seconds < 3600
      ? `${Math.floor(seconds / 60)} 分钟前`
      : seconds < 86400
        ? `${Math.floor(seconds / 3600)} 小时前`
        : `${Math.floor(seconds / 86400)} 天前`;
};
const conversationActivity = (conversation: AdminCsConversation) => {
  const timestamp = conversation.last_message_at ? new Date(conversation.last_message_at).getTime() : 0;
  return Number.isFinite(timestamp) ? timestamp : 0;
};
const sortConversationsByRecent = (conversations: AdminCsConversation[]) => (
  [...conversations].sort((left, right) => (
    Number(right.is_pinned) - Number(left.is_pinned)
    || conversationActivity(right) - conversationActivity(left)
    || right.id - left.id
  ))
);
const AttachmentSummary: React.FC<{ attachment: ChatAttachment }> = ({ attachment }) => (
  <span className="text-xs text-[var(--a-fg-muted)]">
    附件：{attachment.name}（{formatBytes(attachment.bytes)}）
  </span>
);

const SOUND_STORAGE_KEY = 'cs_workstation_sound';
const MUTED_STORAGE_KEY = 'cs_workstation_muted_conversations';

const loadMutedConversationIds = (): Set<number> => {
  try {
    const raw = window.localStorage.getItem(MUTED_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.map((id) => Number(id)).filter((id) => Number.isFinite(id) && id > 0));
  } catch {
    return new Set();
  }
};

const saveMutedConversationIds = (ids: Set<number>) => {
  try {
    window.localStorage.setItem(MUTED_STORAGE_KEY, JSON.stringify(Array.from(ids)));
  } catch {
    /* 隐私模式下不可写时仅本次会话生效 */
  }
};
let sharedAudioContext: AudioContext | null = null;

/** 常规消息提示音：两音下行，WebAudio 合成，无需音频资源文件。 */
const playCsMessageSound = () => {
  try {
    // 旧版 Safari 的 vendor 前缀构造器，lib.dom 未声明；可选成员因此可直接赋值。
    const legacyWindow: typeof window & { webkitAudioContext?: typeof AudioContext } = window;
    const ContextClass = window.AudioContext || legacyWindow.webkitAudioContext;
    if (!ContextClass) return;
    sharedAudioContext = sharedAudioContext || new ContextClass();
    const context = sharedAudioContext;
    if (context.state === 'suspended') void context.resume();
    const startAt = context.currentTime;
    [880, 587].forEach((frequency, index) => {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.value = frequency;
      const at = startAt + index * 0.14;
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(0.22, at + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.18);
      oscillator.connect(gain).connect(context.destination);
      oscillator.start(at);
      oscillator.stop(at + 0.2);
    });
  } catch {
    /* 音频设备不可用时静默跳过 */
  }
};

const CustomerServicePage: React.FC = () => {
  const { config } = useCustomerService();
  const { payment_methods: paymentMethods, logo_url: siteLogoUrl } = useWhiteLabel();
  const { can, principal } = useAdminAuth();
  const navigate = useNavigate();
  const dark = useAdminUIStore((s) => s.dark);
  const toggleTheme = useAdminUIStore((s) => s.toggleTheme);
  const syncSystemDark = useAdminUIStore((s) => s.syncSystemDark);
  const syncDocumentTheme = useAdminUIStore((s) => s.syncDocumentTheme);
  useEffect(() => {
    const prevGutter = document.documentElement.style.scrollbarGutter;
    document.documentElement.style.scrollbarGutter = 'auto';
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const sync = () => syncSystemDark(media.matches);
    sync();
    syncDocumentTheme();
    media.addEventListener('change', sync);
    return () => {
      media.removeEventListener('change', sync);
      document.documentElement.style.scrollbarGutter = prevGutter;
    };
  }, [syncSystemDark, syncDocumentTheme]);
  const canSend = can('customer_service.message.send');
  const canManageAi = can('customer_service.ai.manage');
  const canViewKnowledge = can('customer_service.conversation.read');
  const [aiManagementOpen, setAiManagementOpen] = useState(false);
  const [knowledgeMessageId, setKnowledgeMessageId] = useState<number | null>(null);
  const inspectKnowledge = (messageId: number) => { setKnowledgeMessageId(messageId); setAiManagementOpen(true); };
  // 跨客服共享轻量待办（存 star_config，30s 轮询）
  const [todos, setTodos] = useState<{ revision: number; items: Array<Record<string, unknown>>; todo_count: number } | null>(null);
  const [todoTitle, setTodoTitle] = useState('');
  const [todoBusy, setTodoBusy] = useState(false);
  const loadTodos = useCallback(async () => {
    try { setTodos(await adminApiService.listCsTodos()); } catch { /* 静默，不影响会话主流程 */ }
  }, []);
  useEffect(() => {
    void loadTodos();
    const timer = window.setInterval(() => void loadTodos(), 30000);
    return () => window.clearInterval(timer);
  }, [loadTodos]);
  const addTodo = async () => {
    const title = todoTitle.trim();
    if (!title || todoBusy) return;
    setTodoBusy(true);
    try {
      await adminApiService.createCsTodo({ title });
      setTodoTitle('');
      await loadTodos();
    } catch (error) { showToast(error instanceof Error ? error.message : '新增待办失败', 'error'); }
    finally { setTodoBusy(false); }
  };
  const toggleTodo = async (item: Record<string, unknown>) => {
    if (!todos || todoBusy) return;
    setTodoBusy(true);
    try {
      await adminApiService.updateCsTodo({ id: Number(item.id), revision: todos.revision });
      await loadTodos();
    } catch (error) {
      showToast(error instanceof Error ? error.message : '更新待办失败', 'error');
      await loadTodos();
    } finally { setTodoBusy(false); }
  };
  const canBatchSend = can('customer_service.message.batch_send');
  const canRecall = can('customer_service.message.recall');
  const canManageQuickReplies = can('customer_service.quick_reply.manage');
  const canUpload = can('customer_service.attachment.upload');
  const canManageConversation = can('customer_service.conversation.manage');
  const canAssist = can('customer_service.assist.generate');
  const canSendPaymentCard = can('customer_service.payment_card.send');
  const [rows, setRows] = useState<AdminCsConversation[]>([]);
  const [quickReplies, setQuickReplies] = useState<Array<{ id: string; title: string; content: string; group?: string; attachments?: ChatAttachment[] }>>([]);
  const [selected, setSelected] = useState<AdminCsConversation | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [filter, setFilter] = useState('all');
  const [groupId, setGroupId] = useState('all');
  const [productId, setProductId] = useState<string>(() => {
    try { return window.localStorage.getItem('cs_product_filter') || '0'; } catch { return '0'; }
  });
  const [products, setProducts] = useState<Array<{ id: number; name: string }>>([]);
  const productName = (id?: number | null) => (id ? (products.find((product) => product.id === id)?.name || `产品 #${id}`) : '默认产品');
  const [groups, setGroups] = useState(GROUPS);
  const [remarkDraft, setRemarkDraft] = useState('');
  const [remarkOpen, setRemarkOpen] = useState(false);
  const [userInfoConversationId, setUserInfoConversationId] = useState<number | null>(null);
  const [userActionLoading, setUserActionLoading] = useState(false);
  const [conversationSaving, setConversationSaving] = useState(false);
  const conversationSavingRef = useRef(false);
  const userActionRef = useRef(false);
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [listLoading, setListLoading] = useState(false);
  const [messageLoading, setMessageLoading] = useState(false);
  const [sending, setSending] = useState(false);
  // 撤回时限来自后台配置的原始 JSON（用户侧 public_config 会剔除 admin 段）。
  const [recallWindowMinutes, setRecallWindowMinutes] = useState(10);
  const [recallTarget, setRecallTarget] = useState<ChatMessage | null>(null);
  const [recalling, setRecalling] = useState(false);
  const canUnbanUser = can('user.status.update');
  const canClearUserLimit = can('user.limit.reset');
  const canResetUserPassword = can('user.password.reset');
  const [passwordResetOpen, setPasswordResetOpen] = useState(false);
  const [reply, setReply] = useState('');
  const [aiDraft, setAiDraft] = useState<ActiveAiDraft | null>(null);
  const [draftHistory, setDraftHistory] = useState<ActiveAiDraft[]>([]);
  const [draftBusy, setDraftBusy] = useState(false);
  const [assistTasks, setAssistTasks] = useState<CsAssistTask[]>([]);
  const [assistTasksOpen, setAssistTasksOpen] = useState(false);
  const [assistPolling, setAssistPolling] = useState(false);
  const [assistSubmitting, setAssistSubmitting] = useState(false);
  const [assistModalOpen, setAssistModalOpen] = useState(false);
  const [assistModalMode, setAssistModalMode] = useState<AssistMode>('custom');
  const [assistInstruction, setAssistInstruction] = useState('');
  const [assistInputText, setAssistInputText] = useState('');
  const [assistNow, setAssistNow] = useState(Date.now());
  const [composerState, setComposerState] = useState<'idle'|'saving'|'restored'|'error'>('idle');
  const composerVersionRef = useRef<Map<number, number>>(new Map());
  const composerRestoreRef = useRef<Map<number, 'loading'|'restored'>>(new Map());
  const composerLastSavedRef = useRef<Map<number,string>>(new Map());
  const taskStatusRef = useRef<Map<string,string>>(new Map());
  const taskToastedRef = useRef<Set<string>>(new Set());
  const taskInitializedRef = useRef(false);
  const loadDraftHistoryRef = useRef<((conversationId:number)=>void)|null>(null);
  const draftLoadSeqRef = useRef(0);
  const chatRoomRef = useRef<HTMLDivElement>(null);
  const composerDockRef = useRef<HTMLDivElement>(null);
  const composerInputRef = useRef<HTMLTextAreaElement>(null);
  const assistActiveRef = useRef(false);
  const [findOpen, setFindOpen] = useState(false);
  const composerEpochRef = useRef<Map<number,number>>(new Map());
  const composerQueueRef = useRef<Promise<void>>(Promise.resolve());
  const [undoReply, setUndoReply] = useState<string | null>(null);
  const [messagesReloading, setMessagesReloading] = useState(false);
  const [hasMoreMessages, setHasMoreMessages] = useState(false);
  const [loadingMoreMessages, setLoadingMoreMessages] = useState(false);
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const replyRef = useRef(reply); replyRef.current = reply;
  const aiDraftRef = useRef<ActiveAiDraft | null>(aiDraft); aiDraftRef.current = aiDraft;
  const sendingRef = useRef(sending); sendingRef.current = sending;
  const attachmentsRef = useRef(attachments); attachmentsRef.current = attachments;
  const messagesRef = useRef(messages); messagesRef.current = messages;
  const composerStates = useRef<Map<number, { reply: string; attachments: ChatAttachment[]; aiDraft: ActiveAiDraft | null }>>(new Map());
  const [batchSelection, setBatchSelection] = useState<Set<number>>(new Set());
  const [batchReplyOpen, setBatchReplyOpen] = useState(false);
  const [batchReply, setBatchReply] = useState('');
  const [batchQuickReplyId, setBatchQuickReplyId] = useState<string | undefined>();
  const [batchSending, setBatchSending] = useState(false);
  const [quickPhraseOpen, setQuickPhraseOpen] = useState(false);
  const [quickPhraseTitle, setQuickPhraseTitle] = useState('');
  const [quickPhraseContent, setQuickPhraseContent] = useState('');
  const [quickPhraseGroup, setQuickPhraseGroup] = useState('');
  const [quickPhraseAssets, setQuickPhraseAssets] = useState<ChatAttachment[]>([]);
  const [quickPhraseUploading, setQuickPhraseUploading] = useState(false);
  const quickPhraseImageInput = useRef<HTMLInputElement>(null);
  const [quickPhraseSaving, setQuickPhraseSaving] = useState(false);
  const [quickPhraseDeleteTarget, setQuickPhraseDeleteTarget] = useState<{ id: string; title: string; content: string } | null>(null);
  const [quickPhraseDeleting, setQuickPhraseDeleting] = useState(false);
  const [mobileChat, setMobileChat] = useState(false);
  const [notificationPermission, setNotificationPermission] = useState<NotificationPermission | 'unsupported'>(() => (
    typeof Notification === 'undefined' ? 'unsupported' : Notification.permission
  ));
  const [soundEnabled, setSoundEnabled] = useState(() => {
    try {
      return window.localStorage.getItem(SOUND_STORAGE_KEY) !== '0';
    } catch {
      return true;
    }
  });
  const [mutedConversationIds, setMutedConversationIds] = useState<Set<number>>(() => loadMutedConversationIds());
  const [listMenu, setListMenu] = useState<{ x: number; y: number; conversation: AdminCsConversation } | null>(null);
  const [paymentCardOpen, setPaymentCardOpen] = useState(false);
  const [paymentCardTitle, setPaymentCardTitle] = useState('补差价');
  const [paymentCardAmount, setPaymentCardAmount] = useState('');
  const [paymentCardMethod, setPaymentCardMethod] = useState('alipay');
  const [paymentCardNote, setPaymentCardNote] = useState('');
  const [paymentCardSending, setPaymentCardSending] = useState(false);
  const listRequestId = useRef(0);
  const messageRequestId = useRef(0);
  const refreshRequestId = useRef(0);
  const activeConversationId = useRef<number | null>(null);
  const batchClientMessageId = useRef('');
  const lastListRequest = useRef({ key: '', at: 0 });
  const activeRefreshAt = useRef(0);
  const notifiedMessageAt = useRef(new Map<number, string>());
  const notificationBaselineReady = useRef(false);
  const openConversationRef = useRef<((conversation: AdminCsConversation) => void) | null>(null);
  const refreshMessagesRef = useRef<(() => Promise<void>) | null>(null);
  const selectedRef = useRef(selected);
  selectedRef.current = selected;
  const mobileChatRef = useRef(mobileChat);
  mobileChatRef.current = mobileChat;
  const notificationPermissionRef = useRef(notificationPermission);
  notificationPermissionRef.current = notificationPermission;
  const soundEnabledRef = useRef(soundEnabled);
  soundEnabledRef.current = soundEnabled;
  const mutedConversationIdsRef = useRef(mutedConversationIds);
  mutedConversationIdsRef.current = mutedConversationIds;
  activeConversationId.current = selected?.id ?? null;
  const pageSize = 20;
  const loadList = useCallback(
    async (silent = false) => {
      const isHidden = document.hidden;
      const isUnfocused = !document.hasFocus();
      const wantsBackgroundAlerts =
        notificationPermissionRef.current === 'granted' || soundEnabledRef.current;
      if (silent && isHidden && !wantsBackgroundAlerts) return;
      const requestKey = `${page}:${filter}:${groupId}:${productId}:${query.trim()}`;
      const now = Date.now();
      const minIntervalMs = isHidden ? 15_000 : isUnfocused ? 4_000 : 250;
      if (silent && lastListRequest.current.key === requestKey && now - lastListRequest.current.at < minIntervalMs) return;
      lastListRequest.current = { key: requestKey, at: now };
      const requestId = ++listRequestId.current;
      if (!silent) setListLoading(true);
      try {
        const result = await adminApiService.getCsConversations({
          current_page: page,
          page_size: pageSize,
          filter,
          group_id: groupId === 'all' ? undefined : groupId,
          product_id: productId === 'all' ? undefined : Number(productId),
          querystring: query.trim() || undefined,
        });
        if (requestId !== listRequestId.current) return;
        const nextRows = sortConversationsByRecent(result.data);
        setRows(nextRows);
        const visibleIds = new Set(nextRows.map((item) => item.id));
        setBatchSelection((current) => new Set(Array.from(current).filter((id) => visibleIds.has(id))));
        setTotal(result.total);
        let hasNewCustomerMessage = false;
        if (notificationBaselineReady.current) {
          nextRows.forEach((item) => {
            const lastNotifiedAt = notifiedMessageAt.current.get(item.id);
            const isNewCustomerMessage = Boolean(
              item.admin_unread > 0
              && item.last_message_role === 'user'
              && (item.handler !== 'ai' || item.ai_state === 'draft_pending')
              && item.last_message_at
              && lastNotifiedAt !== item.last_message_at
            );
            if (!isNewCustomerMessage) return;
            if (mutedConversationIdsRef.current.has(item.id)) return;
            hasNewCustomerMessage = true;
            if (notificationPermissionRef.current === 'granted') {
              const displayName = item.user.profile.username || item.user.profile.email || `用户 ${item.user.id}`;
              const notification = new Notification(`在线客服新消息 · ${displayName}`, {
                body: item.last_message_preview || '用户发来了一条新消息',
                icon: siteLogoUrl?.trim() || brandLogoPng,
                tag: `cs-conversation-${item.id}`,
              });
              notification.onclick = () => {
                window.focus();
                notification.close();
                openConversationRef.current?.(item);
              };
            }
          });
        }
        if (hasNewCustomerMessage && soundEnabledRef.current) playCsMessageSound();
        nextRows.forEach((item) => {
          if (item.last_message_at) notifiedMessageAt.current.set(item.id, item.last_message_at);
        });
        notificationBaselineReady.current = true;
        const currentSelected = selectedRef.current;
        let selectedHasNewerMessage = false;
        if (currentSelected) {
          const refreshed = nextRows.find((item) => item.id === currentSelected.id);
          if (refreshed) {
            selectedHasNewerMessage = Boolean(
              (refreshed.last_message_at && refreshed.last_message_at !== currentSelected.last_message_at)
              || refreshed.admin_unread > 0
            );
          }
        }
        setSelected((current) => {
          if (!current) return null;
          const refreshed = nextRows.find((item) => item.id === current.id);
          return refreshed ? { ...current, ...refreshed, reply_diagnosis: refreshed.reply_diagnosis ?? null } : current;
        });
        if (selectedHasNewerMessage && !document.hidden) {
          void refreshMessagesRef.current?.();
        }
      } catch (error) {
        if (requestId === listRequestId.current && !silent) {
          showToast(error instanceof Error ? error.message : '获取客服会话失败', 'error');
        }
      } finally {
        if (requestId === listRequestId.current && !silent) setListLoading(false);
      }
    },
    [filter, groupId, productId, page, query, siteLogoUrl]
  );
  const loadListRef = useRef(loadList);
  loadListRef.current = loadList;
  const openConversation = useCallback(
    async (conversation: AdminCsConversation) => {
      const requestId = ++messageRequestId.current;
      const previousId = activeConversationId.current;
      if (previousId && previousId !== conversation.id) {
        composerStates.current.set(previousId, { reply: replyRef.current, attachments: attachmentsRef.current, aiDraft: aiDraftRef.current });
      }
      const savedComposer = composerStates.current.get(conversation.id);
      activeConversationId.current = conversation.id;
      refreshRequestId.current += 1;
      setSelected(conversation);
      setMessages([]);
      setHasMoreMessages(false);
      setAttachments(savedComposer?.attachments ?? []);
      setReply(savedComposer?.reply ?? '');
      setAiDraft(savedComposer?.aiDraft ?? null);
      if (savedComposer) setComposerState(savedComposer.reply || savedComposer.attachments.length ? 'restored' : 'idle');
      composerRestoreRef.current.set(conversation.id, savedComposer ? 'restored' : 'loading');
      if (!savedComposer) {
        if (canSend) {
          void adminApiService.getCsComposer(conversation.id).then(async (res) => {
            if (activeConversationId.current !== conversation.id) return;
            composerVersionRef.current.set(conversation.id, Number(res.version || 0));
            composerLastSavedRef.current.set(conversation.id, res.text || '');
            if (res.enabled && (res.text || (res.attachments && res.attachments.length)) && !replyRef.current.trim() && attachmentsRef.current.length === 0) {
              const restoredAttachments = (res.attachments || []).filter((a:any) => a && a.id && a.kind && a.name).map((a:any) => ({ id:String(a.id), kind:a.kind, name:String(a.name), mime_type:String(a.mime_type || ''), bytes:Number(a.bytes || 0), width:a.width == null ? null : Number(a.width), height:a.height == null ? null : Number(a.height) }) as ChatAttachment);
              if (res.text) setReply(res.text);
              if (restoredAttachments.length) setAttachments(restoredAttachments);
              composerStates.current.set(conversation.id, { reply: res.text || '', attachments: restoredAttachments, aiDraft: composerStates.current.get(conversation.id)?.aiDraft ?? null });
            }
            composerRestoreRef.current.set(conversation.id, 'restored'); setComposerState(res.enabled && res.text ? 'restored' : 'idle');
          }).catch(() => { composerRestoreRef.current.set(conversation.id, 'restored'); setComposerState('error'); });
        } else composerRestoreRef.current.set(conversation.id, 'restored');
      }
      setRecallTarget(null);
      setMobileChat(true);
      setMessageLoading(true);
      try {
        const result = await adminApiService.getCsMessages({ conversation_id: conversation.id, limit: 50 });
        if (requestId !== messageRequestId.current || activeConversationId.current !== conversation.id) return;
        setMessages(result.messages);
        setHasMoreMessages(result.has_more);
        const latestDelivered = result.messages[result.messages.length - 1];
        const readResult = await adminApiService.markCsRead(conversation.id, latestDelivered?.id);
        if (requestId !== messageRequestId.current || activeConversationId.current !== conversation.id) return;
        const readConversation = { ...result.conversation, admin_unread: readResult.unread, unread: readResult.unread } as AdminCsConversation;
        setSelected((current) => (current?.id === conversation.id ? { ...current, ...readConversation } : current));
        setRows((current) => sortConversationsByRecent(current.map((item) => (
          item.id === conversation.id ? { ...item, ...readConversation } : item
        ))));
      } catch (error) {
        if (requestId === messageRequestId.current && activeConversationId.current === conversation.id) {
          showToast(error instanceof Error ? error.message : '获取消息失败', 'error');
        }
      } finally {
        if (requestId === messageRequestId.current) setMessageLoading(false);
      }
    },
    [canSend]
  );
  openConversationRef.current = (conversation) => {
    void openConversation(conversation);
  };
  const refreshMessages = useCallback(async () => {
    const currentSelected = selectedRef.current;
    if (!currentSelected || !mobileChatRef.current || document.hidden) return;
    const conversationId = currentSelected.id;
    const requestId = ++refreshRequestId.current;
    const currentMessages = messagesRef.current;
    const afterId = currentMessages.length ? currentMessages[currentMessages.length - 1].id : undefined;
    try {
      const result = await adminApiService.getCsMessages({ conversation_id: conversationId, after_id: afterId, limit: 50 });
      if (requestId !== refreshRequestId.current || activeConversationId.current !== conversationId) return;
      // 系统消息（如卡片到账通知）意味着既有消息状态变化：整页静默重拉刷新卡片。
      if (afterId && result.messages.some((message) => message.role === 'system')) {
        const fresh = await adminApiService.getCsMessages({ conversation_id: conversationId, limit: 50 });
        if (requestId !== refreshRequestId.current || activeConversationId.current !== conversationId) return;
        const hadOlder = messagesRef.current.length > fresh.messages.length;
        setMessages((current) => {
          const byId = new Map<number, ChatMessage>();
          for (const message of current) byId.set(message.id, message);
          for (const message of fresh.messages) byId.set(message.id, message);
          return Array.from(byId.values()).sort((a, b) => a.id - b.id);
        });
        if (!hadOlder) setHasMoreMessages(fresh.has_more);
        result.messages = fresh.messages;
        result.conversation = fresh.conversation;
      } else if (result.messages.length > 0 || !afterId) {
        setMessages((current) => {
          if (!afterId) return [...result.messages].sort((a, b) => a.id - b.id);
          const byId = new Map<number, ChatMessage>();
          for (const message of current) byId.set(message.id, message);
          for (const message of result.messages) byId.set(message.id, message);
          return Array.from(byId.values()).sort((a, b) => a.id - b.id);
        });
      }
      const hasIncoming = result.messages.some((message) => message.role === 'user');
      const latestDelivered = result.messages[result.messages.length - 1];
      let remainingUnread = result.conversation.admin_unread;
      // 仅在窗口真正聚焦时自动标已读；分屏/副屏失焦状态依然实时展示消息，待聚焦再消红点。
      if (document.hasFocus() && latestDelivered && (hasIncoming || remainingUnread > 0)) {
        remainingUnread = (await adminApiService.markCsRead(conversationId, latestDelivered.id)).unread;
      }
      if (requestId !== refreshRequestId.current || activeConversationId.current !== conversationId) return;
      const readConversation = { ...result.conversation, admin_unread: remainingUnread, unread: remainingUnread } as AdminCsConversation;
      setSelected((current) => (current?.id === conversationId ? { ...current, ...readConversation, reply_diagnosis: readConversation.reply_diagnosis ?? null } : current));
      setRows((current) => sortConversationsByRecent(current.map((item) => (
        item.id === conversationId ? { ...item, ...readConversation } : item
      ))));
    } catch {
      /* 下次轮询重试 */
    }
  }, []);
  refreshMessagesRef.current = refreshMessages;
  const reloadMessages = useCallback(async () => {
    if (!selected) return;
    const conversation = selected;
    const requestId = ++messageRequestId.current;
    refreshRequestId.current += 1;
    setMessagesReloading(true);
    try {
      const result = await adminApiService.getCsMessages({ conversation_id: conversation.id, limit: 50 });
      if (requestId !== messageRequestId.current || activeConversationId.current !== conversation.id) return;
      setMessages(result.messages);
      setHasMoreMessages(result.has_more);
      const latest = result.messages[result.messages.length - 1];
      const unread = latest ? (await adminApiService.markCsRead(conversation.id, latest.id)).unread : result.conversation.admin_unread;
      if (requestId !== messageRequestId.current || activeConversationId.current !== conversation.id) return;
      const readConversation = { ...result.conversation, admin_unread: unread, unread } as AdminCsConversation;
      setSelected((current) => (current?.id === conversation.id ? { ...current, ...readConversation, reply_diagnosis: readConversation.reply_diagnosis ?? null } : current));
      setRows((current) => sortConversationsByRecent(current.map((item) => (item.id === conversation.id ? { ...item, ...readConversation } : item))));
      void loadDraftHistoryRef.current?.(conversation.id);
      showToast('聊天记录已刷新', 'success');
    } catch (error) {
      if (requestId === messageRequestId.current) showToast(error instanceof Error ? error.message : '获取消息失败', 'error');
    } finally {
      if (requestId === messageRequestId.current) { setMessageLoading(false); setMessagesReloading(false); }
    }
  }, [selected]);
  useEffect(() => {
    setRemarkOpen(false);
    setUserInfoConversationId(null);
    setFindOpen(false);
  }, [selected?.id]);
  const updateConversationFor = async (conversation: AdminCsConversation, patch: { is_pinned?: boolean; group_id?: string; user_remark?: string }) => {
    if (!canManageConversation || conversationSavingRef.current) return;
    const conversationId = conversation.id;
    conversationSavingRef.current = true;
    setConversationSaving(true);
    try {
      const updated = await adminApiService.updateCsConversation({ id: conversationId, ...patch });
      setSelected((current) => current?.id === conversationId ? updated : current);
      setRows((current) => sortConversationsByRecent(current.map((item) => item.id === updated.id ? updated : item)));
      showToast(patch.user_remark !== undefined ? '用户备注已保存' : patch.group_id ? `已移至${groupName(patch.group_id)}` : updated.is_pinned ? '对话已置顶' : '已取消置顶', 'success');
      if (patch.user_remark !== undefined) setRemarkOpen(false);
      void loadListRef.current();
    } catch (error) {
      showToast(error instanceof Error ? error.message : '更新会话失败', 'error');
    } finally {
      conversationSavingRef.current = false;
      setConversationSaving(false);
    }
  };
  const updateConversation = async (patch: { is_pinned?: boolean; group_id?: string; user_remark?: string }) => {
    if (!selected) return;
    await updateConversationFor(selected, patch);
  };
  const toggleSound = () => {
    setSoundEnabled((current) => {
      const next = !current;
      try {
        window.localStorage.setItem(SOUND_STORAGE_KEY, next ? '1' : '0');
      } catch {
        /* 隐私模式下不可写时仅本次会话生效 */
      }
      if (next) playCsMessageSound();
      return next;
    });
  };
  const markConversationReadFromMenu = async (conversation: AdminCsConversation) => {
    try {
      const result = await adminApiService.markCsRead(conversation.id);
      setRows((current) => sortConversationsByRecent(current.map((item) => (
        item.id === conversation.id ? { ...item, admin_unread: result.unread, unread: result.unread } : item
      ))));
      setSelected((current) => (current?.id === conversation.id ? { ...current, admin_unread: result.unread } : current));
      showToast('已标记为已读', 'success');
    } catch (error) {
      showToast(error instanceof Error ? error.message : '标记已读失败', 'error');
    }
  };
  const toggleConversationMute = (conversation: AdminCsConversation) => {
    const displayName = conversation.user.profile.username || conversation.user.profile.email || `用户 ${conversation.user.id}`;
    const willMute = !mutedConversationIdsRef.current.has(conversation.id);
    setMutedConversationIds((current) => {
      const next = new Set(current);
      if (willMute) next.add(conversation.id);
      else next.delete(conversation.id);
      mutedConversationIdsRef.current = next;
      saveMutedConversationIds(next);
      return next;
    });
    showToast(
      willMute ? `已对 ${displayName} 开启消息免打扰` : `已取消 ${displayName} 的消息免打扰`,
      'info',
    );
  };
  const runListMenuAction = (action: 'open' | 'pin' | 'group' | 'mute' | 'read' | 'refresh') => {
    const menu = listMenu;
    setListMenu(null);
    if (!menu) return;
    const conversation = menu.conversation;
    if (action === 'open') void openConversation(conversation);
    else if (action === 'pin') void updateConversationFor(conversation, { is_pinned: !conversation.is_pinned });
    else if (action === 'group') void updateConversationFor(conversation, { group_id: conversation.group_id === 'supervisor' ? 'general' : 'supervisor' });
    else if (action === 'mute') toggleConversationMute(conversation);
    else if (action === 'read') void markConversationReadFromMenu(conversation);
    else if (action === 'refresh') void loadList();
  };
  const openPaymentCard = (prefill?: PaymentCardPrefill) => {
    if (!selected) return;
    setPaymentCardTitle(prefill?.title || '补差价');
    setPaymentCardAmount(prefill?.amount || '');
    setPaymentCardNote(prefill?.note || '');
    setPaymentCardMethod(paymentMethods.includes('alipay') ? 'alipay' : paymentMethods[0] || 'alipay');
    setPaymentCardOpen(true);
  };
  const sendPaymentCard = async () => {
    if (!selected || !canSendPaymentCard || paymentCardSending) return;
    const amount = paymentCardAmount.trim();
    if (!amount || Number(amount) <= 0) {
      showToast('请输入正确的收款金额', 'warning');
      return;
    }
    const conversationId = selected.id;
    setPaymentCardSending(true);
    try {
      const message = await adminApiService.sendCsPaymentCard({
        conversation_id: conversationId,
        title: paymentCardTitle.trim() || '补差价',
        amount,
        payment_method: paymentCardMethod,
        note: paymentCardNote.trim() || undefined,
      });
      applySentMessage(conversationId, message);
      setPaymentCardOpen(false);
      showToast('收款卡片已发送', 'success');
      void loadList(true);
    } catch (error) {
      showToast(error instanceof Error ? error.message : '发送收款卡片失败', 'error');
    } finally {
      setPaymentCardSending(false);
    }
  };
  const runUserAction = async (action: 'unban' | 'clear_limit' | 'clear_limit_all') => {
    if (!selected || userActionRef.current) return;
    const userId = selected.user.id;
    userActionRef.current = true;
    setUserActionLoading(true);
    try {
      if (action === 'clear_limit_all') {
        // 与用户管理「一键解除限速」同一接口：清限速 + next-admin 解封 + 加白，按结果逐段反馈。
        const response = await adminApiService.clearUserLimit(userId);
        if (response.code !== 20000) throw new Error(response.msg || '一键解除限速失败');
        const detail = (response.data || {}) as Record<string, string>;
        const parts: string[] = ['限速已清除'];
        if (detail.unban === 'done') parts.push('已解封');
        else if (detail.unban === 'skipped') parts.push('解封跳过(未封禁)');
        else if (detail.unban) parts.push('解封未完成');
        if (detail.whitelist === 'done') parts.push('已加白');
        else if (detail.whitelist === 'skipped') parts.push('加白跳过(已在白名单)');
        else if (detail.whitelist) parts.push('加白未完成');
        showToast(parts.join(' | '), 'success');
      } else {
        if (action === 'unban') {
          await adminApiService.unbanCsUser(userId);
          setSelected((current) => current?.user.id === userId ? { ...current, user: { ...current.user, profile: { ...current.user.profile, status: 1 } } } : current);
        } else await adminApiService.clearCsUserLimit(userId);
        showToast(action === 'unban' ? '用户已解封' : '当前限速已清除', 'success');
      }
      void loadListRef.current();
    } catch (error) {
      showToast(error instanceof Error ? error.message : '用户操作失败', 'error');
    } finally {
      userActionRef.current = false;
      setUserActionLoading(false);
    }
  };
  const requestBrowserNotificationPermission = async () => {
    if (typeof Notification === 'undefined') {
      showToast('当前浏览器不支持系统通知', 'warning');
      return;
    }
    if (Notification.permission === 'denied') {
      setNotificationPermission('denied');
      showToast('通知权限已被浏览器拒绝，请在地址栏的网站设置中改为允许', 'warning');
      return;
    }
    const permission = await Notification.requestPermission();
    setNotificationPermission(permission);
    if (permission === 'granted') showToast('浏览器通知已开启', 'success');
    else showToast('浏览器通知未开启', 'warning');
  };
  useEffect(() => {
    void loadList();
  }, [loadList]);

  useEffect(() => {
    void import('../../../services/csProductApi').then(({ default: api }) => api.list())
      // 接口会带回“默认产品”条目，这里剔除，避免下拉出现两个默认产品。
      .then((result) => setProducts(result.data.filter((item) => !item.is_default && item.id !== 0).map((item) => ({ id: item.id, name: item.name }))))
      .catch(() => undefined);
  }, []);
  // 浏览器自动播放策略：首次交互后解锁 AudioContext，后续提示音才能出声。
  useEffect(() => {
    const unlock = () => {
      if (!soundEnabledRef.current) return;
      playCsMessageSound();
      document.removeEventListener('pointerdown', unlock);
    };
    document.addEventListener('pointerdown', unlock);
    return () => document.removeEventListener('pointerdown', unlock);
  }, []);
  useEffect(() => {
    const refreshActivePage = () => {
      if (typeof Notification !== 'undefined') setNotificationPermission(Notification.permission);
      if (document.hidden) return;
      const now = Date.now();
      if (now - activeRefreshAt.current < 250) return;
      activeRefreshAt.current = now;
      void loadList(true);
      void refreshMessages();
    };
    const unsubscribeList = subscribeWorkerHeartbeat('cs-list', 5_000, () => {
      void loadList(true);
    });
    const unsubscribeMessages = subscribeWorkerHeartbeat('cs-messages', 3_500, () => {
      void refreshMessages();
    });
    document.addEventListener('visibilitychange', refreshActivePage);
    window.addEventListener('focus', refreshActivePage);
    window.addEventListener('online', refreshActivePage);
    return () => {
      unsubscribeList();
      unsubscribeMessages();
      document.removeEventListener('visibilitychange', refreshActivePage);
      window.removeEventListener('focus', refreshActivePage);
      window.removeEventListener('online', refreshActivePage);
    };
  }, [loadList, refreshMessages]);
  useEffect(() => {
    const loadAdminConfig = async () => {
      try {
        const runtimeConfig = await adminApiService.getCsRuntimeConfig();
        if (Array.isArray(runtimeConfig.quick_replies)) {
          const enabledReplies = runtimeConfig.quick_replies.filter((item) => item.enabled !== false);
          setQuickReplies(enabledReplies);
          const imageIds = enabledReplies.flatMap((item) =>
            (item.attachments || [])
              .filter((att) => !att.kind || att.kind === 'image')
              .map((att) => att.id),
          );
          if (imageIds.length) prefetchAdminAttachmentsViaWorker(imageIds);
        }
        if (Array.isArray(runtimeConfig.conversation_groups)) setGroups(runtimeConfig.conversation_groups);
        const minutes = Number(runtimeConfig.recall_window_minutes);
        if (Number.isFinite(minutes) && minutes >= 1 && minutes <= 1440) setRecallWindowMinutes(Math.trunc(minutes));
      } catch {
        /* 不影响会话只读处理 */
      }
    };
    void loadAdminConfig();
  }, []);
  const builtinConfig = config?.provider === 'builtin' ? config : null;
  const attachmentConfig: ChatAttachmentConfig | null = builtinConfig?.attachments ?? null;
  const composerAttachmentConfig: ChatAttachmentConfig | null = attachmentConfig
    ? (canUpload ? attachmentConfig : { ...attachmentConfig, enabled: false })
    : null;
  const conversationPatch = (message: ChatMessage) => ({
    status: 'processing' as const,
    closed_at: null,
    closed_by: null,
    last_message_at: message.created_at,
    last_message_preview: message.card
      ? `[收款卡片] ${message.card.title} ¥${message.card.amount}`
      : message.content || '附件消息',
    last_message_role: 'admin' as const,
    admin_unread: 0,
    unread: 0,
  });
  const applySentMessage = (conversationId: number, message: ChatMessage) => {
    const patch = conversationPatch(message);
    if (activeConversationId.current === conversationId) {
      setMessages((current) => current.some((item) => item.id === message.id) ? current : [...current, message]);
    }
    setSelected((current) => (current?.id === conversationId ? { ...current, ...patch } : current));
    setRows((current) => sortConversationsByRecent(current.map((item) => item.id === conversationId ? { ...item, ...patch } : item)));
  };
  const sendMessage = async () => {
    if (!selected || (!reply.trim() && !attachments.length)) return;
    const conversationId = selected.id;
    const content = reply.trim();
    const attachmentIds = attachments.map((item) => item.id);
    const useDraftAction = Boolean(aiDraft && aiDraft.state === 'pending' && attachments.length === 0);
    setSending(true);
    try {
      if (useDraftAction && aiDraft) {
        const result = await adminApiService.sendCsDraft(aiDraft.id, {
          expected_revision: selected.ai_revision ?? aiDraft.revision,
          content,
          client_msg_id: newClientMessageId(),
        });
        applySentMessage(conversationId, result.message);
        setSelected((current) => (current?.id === conversationId ? { ...current, ...result.conversation, reply_diagnosis: result.conversation.reply_diagnosis ?? null } : current));
        setRows((current) => sortConversationsByRecent(current.map((item) => item.id === conversationId ? { ...item, ...result.conversation, reply_diagnosis: result.conversation.reply_diagnosis ?? null } : item)));
        aiDraftRef.current = null;
        setAiDraft(null);
      } else {
        const message = await adminApiService.sendCsMessage({
          conversation_id: conversationId,
          content,
          attachment_ids: attachmentIds,
          client_msg_id: newClientMessageId(),
        });
        applySentMessage(conversationId, message);
      }
      if (activeConversationId.current === conversationId) {
        setReply('');
        setAttachments([]);
      }
      composerStates.current.set(conversationId, { reply: '', attachments: [], aiDraft: null });
      composerEpochRef.current.set(conversationId, (composerEpochRef.current.get(conversationId) || 0) + 1);
      composerVersionRef.current.set(conversationId, 0); composerLastSavedRef.current.set(conversationId, JSON.stringify(['', []]));
      setUndoReply(null); if (activeConversationId.current === conversationId) setComposerState('idle');
      void loadDraftHistoryRef.current?.(conversationId);
      void loadList(true);
    } catch (error) {
      showToast(error instanceof Error ? error.message : '发送消息失败', 'error');
    } finally {
      setSending(false);
    }
  };
  const draftFromServer = (draft: { id:number; content?:string; created_at?:string; draft_state?:string; draft_source?:string; draft_expired?:boolean; ai_meta?:any }): ActiveAiDraft => {
    const meta = draft.ai_meta || {}; const d = meta.draft || {};
    return { id: draft.id, content: draft.content || '', revision: Number(meta.revision ?? -1),
      reason: d.reason || meta.reason, confidence: typeof meta.confidence === 'number' ? meta.confidence : undefined,
      state: draft.draft_state || d.status || (draft.draft_expired ? 'expired' : 'pending'),
      source: draft.draft_source || meta.source || 'auto', expiresAt: d.expires_at, createdAt: d.created_at || draft.created_at,
      originalText: d.original_text, contextStale: Boolean(d.context_stale || d.saved_context), aiMeta: meta };
  };
  const loadDraftHistory = useCallback(async (conversationId: number) => {
    const seq = ++draftLoadSeqRef.current;
    if (!conversationId || sendingRef.current) return;
    try {
      const result = await adminApiService.listCsDrafts({ conversation_id: conversationId, all_states: 1 });
      if (activeConversationId.current !== conversationId || seq !== draftLoadSeqRef.current) return;
      const list = (result.data || []).map(draftFromServer).sort((a, b) => b.id - a.id);
      setDraftHistory(list.slice(0, 3));
      // 只恢复会话最新一份草稿：更早的 stale/expired 草稿已被取代，关闭最新草稿后不能把它们顶上来。
      const latest = list[0] || null;
      const candidate = latest && ['pending', 'stale', 'expired'].includes(latest.state || 'pending') ? latest : null;
      if (!candidate) {
        aiDraftRef.current = null;
        setAiDraft(null);
        return;
      }
      aiDraftRef.current = candidate;
      setAiDraft(prev => prev && prev.id === candidate.id && prev.state === candidate.state ? prev : candidate);
      if (candidate.state === 'pending' && !assistActiveRef.current && !replyRef.current.trim() && attachmentsRef.current.length === 0) {
        setReply(candidate.content);
        composerStates.current.set(conversationId, { reply: candidate.content, attachments: [], aiDraft: candidate });
      }
    } catch { /* 草稿读取失败不打扰客服，后台可手动刷新 */ }
  }, []);
  loadDraftHistoryRef.current = loadDraftHistory;
  useEffect(() => {
    const conversationId = selected?.id;
    if (!conversationId) { setDraftHistory([]); return; }
    void loadDraftHistory(conversationId);
    const timer = window.setInterval(() => { if (!document.hidden && !assistActiveRef.current) void loadDraftHistory(conversationId); }, 8000);
    return () => window.clearInterval(timer);
  }, [selected?.id, loadDraftHistory]);
  const discardAiDraft = async () => {
    if (!aiDraft || !selected || draftBusy) return;
    draftLoadSeqRef.current += 1;
    setDraftBusy(true);
    try {
      const result = await adminApiService.rejectCsDraft(aiDraft.id, { expected_revision: selected.ai_revision ?? aiDraft.revision, reason: 'manual_discard' });
      if (result.conversation) {
        setSelected(current => current?.id === result.conversation.id ? { ...current, ...result.conversation, reply_diagnosis: result.conversation.reply_diagnosis ?? null } : current);
        setRows(current => sortConversationsByRecent(current.map(item => item.id === result.conversation.id ? { ...item, ...result.conversation, reply_diagnosis: result.conversation.reply_diagnosis ?? null } : item)));
      }
      const sameText = replyRef.current.trim() === aiDraft.content.trim();
      aiDraftRef.current = null;
      setAiDraft(null);
      if (sameText) { setReply(''); setAttachments([]); composerStates.current.set(selected.id, { reply: '', attachments: [], aiDraft: null }); }
      void loadDraftHistoryRef.current?.(selected.id);
      showToast('已关闭 AI 草稿', 'success');
    } catch (error) { showToast(error instanceof Error ? error.message : '关闭草稿失败', 'error'); } finally { setDraftBusy(false); }
  };
  const revalidateDraft = async () => {
    if (!aiDraft || !selected || draftBusy) return;
    setDraftBusy(true);
    try {
      const result = await adminApiService.revalidateCsDraft(aiDraft.id, { expected_revision: selected.ai_revision ?? 0 });
      if (result.conversation) {
        setSelected(current => current?.id === selected.id ? { ...current, ...result.conversation, reply_diagnosis: result.conversation.reply_diagnosis ?? null } : current);
        setRows(current => sortConversationsByRecent(current.map(item => item.id === selected.id ? { ...item, ...result.conversation, reply_diagnosis: result.conversation.reply_diagnosis ?? null } : item)));
      }
      const updated = draftFromServer(result.draft);
      setAiDraft(updated); aiDraftRef.current = updated;
      if (!replyRef.current.trim()) setReply(updated.content);
      void loadDraftHistoryRef.current?.(selected.id);
      showToast('重新核验通过，可编辑后发送', 'success');
    } catch (error) { showToast(error instanceof Error ? error.message : '重新核验失败', 'error'); } finally { setDraftBusy(false); }
  };
  const sendDraftDirect = async () => {
    if (!aiDraft || !selected || draftBusy || sendingRef.current || !canSend || assistIsActive(selected.assist)) return;
    const conversationId = selected.id;
    let draft = aiDraft;
    let revision = selected.ai_revision ?? draft.revision;
    setDraftBusy(true); setSending(true);
    try {
      if (['stale', 'expired'].includes(draft.state || 'pending')) {
        const revalidated = await adminApiService.revalidateCsDraft(draft.id, { expected_revision: selected.ai_revision ?? 0 });
        if (revalidated.conversation) {
          revision = revalidated.conversation.ai_revision;
          setSelected(current => current?.id === conversationId ? { ...current, ...revalidated.conversation, reply_diagnosis: revalidated.conversation.reply_diagnosis ?? null } : current);
          setRows(current => sortConversationsByRecent(current.map(item => item.id === conversationId ? { ...item, ...revalidated.conversation, reply_diagnosis: revalidated.conversation.reply_diagnosis ?? null } : item)));
        }
        draft = draftFromServer(revalidated.draft);
        setAiDraft(draft); aiDraftRef.current = draft;
      }
      const result = await adminApiService.sendCsDraft(draft.id, {
        expected_revision: revision,
        content: draft.content,
        client_msg_id: newClientMessageId(),
      });
      applySentMessage(conversationId, result.message);
      setSelected(current => current?.id === conversationId ? { ...current, ...result.conversation, reply_diagnosis: result.conversation.reply_diagnosis ?? null } : current);
      setRows(current => sortConversationsByRecent(current.map(item => item.id === conversationId ? { ...item, ...result.conversation, reply_diagnosis: result.conversation.reply_diagnosis ?? null } : item)));
      setAiDraft(null); aiDraftRef.current = null;
      if (activeConversationId.current === conversationId) { setReply(''); setAttachments([]); }
      composerStates.current.set(conversationId, { reply: '', attachments: [], aiDraft: null });
      composerEpochRef.current.set(conversationId, (composerEpochRef.current.get(conversationId) || 0) + 1);
      composerVersionRef.current.set(conversationId, 0);
      composerLastSavedRef.current.set(conversationId, JSON.stringify(['', []]));
      setUndoReply(null); if (activeConversationId.current === conversationId) setComposerState('idle');
      showToast('AI 草稿已直接发送', 'success');
      void loadDraftHistoryRef.current?.(conversationId);
      void loadList(true);
    } catch (error) {
      showToast(error instanceof Error ? error.message : '直接发送草稿失败', 'error');
      void loadDraftHistoryRef.current?.(conversationId);
    } finally {
      setDraftBusy(false); setSending(false);
    }
  };
  const replaceWithDraft = (append = false) => {
    if (!aiDraft) return;
    const previous = replyRef.current; setUndoReply(previous);
    const next = append && previous.trim() ? previous.replace(/\s+$/, '') + '\n\n' + aiDraft.content : aiDraft.content;
    setReply(next); composerStates.current.set(selected?.id || 0, { reply: next, attachments: attachmentsRef.current, aiDraft });
  };
  const generateReplyNow = async (mode: AssistMode = 'reply', options?: { inputText?: string; instruction?: string; targetMessageId?: number }) => {
    if (!selected || assistSubmitting) return;
    if (!canAssist) { showToast('当前账号没有 AI 辅助生成权限', 'warning'); return; }
    if (assistIsActive(selected.assist)) { setAssistTasksOpen(true); return; }
    let inputText = options?.inputText ?? '';
    if (mode === 'polish' || mode === 'rewrite') {
      inputText = inputText || replyRef.current.trim();
      if (!inputText) { showToast('请先在输入框填写需要处理的回复', 'warning'); return; }
    }
    if (mode === 'custom' && !(options?.instruction || '').trim()) { showToast('请填写自定义生成要求', 'warning'); return; }
    const conversationId = selected.id; const requestId = 'web-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
    setAssistSubmitting(true);
    try {
      const result = await adminApiService.startCsAssist(conversationId, { mode, input_text: inputText || undefined, instruction: options?.instruction?.trim() || undefined, target_message_id: options?.targetMessageId, expected_revision: selected.ai_revision ?? 0, request_id: requestId });
      const merge = (current: AdminCsConversation, incoming: AdminCsConversation) => current.id === incoming.id ? { ...current, ...incoming, reply_diagnosis: incoming.reply_diagnosis ?? null } : current;
      setSelected(current => current ? merge(current, result.conversation) : current);
      setRows(current => sortConversationsByRecent(current.map(item => merge(item, result.conversation))));
      const returnedTask: CsAssistTask = { ...result.task, conversation_id: conversationId, user_id: result.conversation.user.id };
      setAssistTasks(prev => [returnedTask, ...prev.filter(t => t.id !== returnedTask.id)]);
      taskStatusRef.current.set(returnedTask.id, returnedTask.status);
      if (!taskInitializedRef.current) taskInitializedRef.current = true;
      setAssistPolling(true); setAssistModalOpen(false); setAssistInputText(''); setAssistInstruction(''); setUndoReply(null);
      showToast('已提交 AI 生成，可继续处理其他会话', 'success');
    } catch (error) { showToast(error instanceof Error ? error.message : '提交 AI 生成失败', 'error'); } finally { setAssistSubmitting(false); }
  };
  const cancelAssistTask = async (conversationId: number, taskId?: string) => {
    try {
      const result = await adminApiService.cancelCsAssist(conversationId, taskId);
      if (result.conversation) {
        setSelected(current => current?.id === conversationId ? { ...current, ...result.conversation, reply_diagnosis: result.conversation.reply_diagnosis ?? null } : current);
        setRows(current => sortConversationsByRecent(current.map(item => item.id === conversationId ? { ...item, ...result.conversation, reply_diagnosis: result.conversation.reply_diagnosis ?? null } : item)));
      }
      showToast('已取消生成', 'success');
    } catch (error) { showToast(error instanceof Error ? error.message : '取消失败', 'error'); }
  };
  const openAssistComposer = (mode: AssistMode, prefillInstruction = '') => {
    setAssistModalMode(mode);
    setAssistInputText(replyRef.current);
    setAssistInstruction(prefillInstruction);
    setAssistModalOpen(true);
  };
  const handleCopyMessageText = useCallback((text: string) => {
    void copyToClipboard(text).then((ok) => {
      if (ok) showToast('已复制消息内容', 'success');
      else showToast('复制失败，请手动选择内容', 'warning');
    });
  }, []);
  const handleQuoteMessageText = useCallback((text: string) => {
    const clean = text.replace(/\s+/g, ' ').trim();
    if (!clean) return;
    const clipped = clean.length > 120 ? `${clean.slice(0, 120)}…` : clean;
    const prefix = `> ${clipped}\n\n`;
    setReply((prev) => (prev.trim() ? `${prev.replace(/\s+$/, '')}\n\n${prefix}` : prefix));
    window.requestAnimationFrame(() => composerInputRef.current?.focus());
  }, []);
  const handleAskAiWithSelection = useCallback((text: string) => {
    const clean = text.replace(/\s+/g, ' ').trim().slice(0, 180);
    if (!clean) return;
    openAssistComposer('custom', `针对客户提到的「${clean}」给出准确、简洁的回复。`);
  }, []);

  // Veynode ChatRoom: measure floating composer height and sync --composer-inset
  const hasComposerConfig = Boolean(composerAttachmentConfig);
  useEffect(() => {
    const roomEl = chatRoomRef.current;
    const dockEl = composerDockRef.current;
    if (!roomEl || !dockEl) return undefined;
    const syncInset = () => {
      const padTop = Number.parseFloat(getComputedStyle(dockEl).paddingTop) || 0;
      const visibleHeight = Math.max(84, Math.round(dockEl.offsetHeight - padTop));
      roomEl.style.setProperty('--composer-inset', `${visibleHeight}px`);
    };
    syncInset();
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(syncInset) : null;
    observer?.observe(dockEl);
    window.addEventListener('resize', syncInset);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', syncInset);
    };
  }, [selected?.id, hasComposerConfig]);

  // Ctrl/Cmd + F toggles in-talk search inside the active conversation
  useEffect(() => {
    if (!selected || aiManagementOpen) return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f') {
        event.preventDefault();
        setFindOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selected, aiManagementOpen]);
  const submitAssistComposer = async () => {
    if (assistModalMode === 'custom') {
      await generateReplyNow('custom', { inputText: assistInputText, instruction: assistInstruction });
    } else {
      if (!assistInputText.trim()) { showToast('请填写需要润色或改写的回复', 'warning'); return; }
      if (!assistInstruction.trim()) { showToast('请填写改写要求', 'warning'); return; }
      await generateReplyNow(assistModalMode, { inputText: assistInputText, instruction: assistInstruction });
    }
  };
  // Global task poller: independent of selected conversation; never stops when switching chats.
  useEffect(() => {
    let cancelled = false;
    const poll = async () => {
      try {
        const result = await adminApiService.getCsAssistTasks();
        if (cancelled) return;
        const all = [...(result.active || []), ...(result.recent || [])];
        const wasInitialized = taskInitializedRef.current; taskInitializedRef.current = true;
        const latestByConv = new Map<number, CsAssistTask>();
        for (const task of all) {
          if (!task.conversation_id) continue;
          const prev = latestByConv.get(task.conversation_id);
          const activeTask = assistIsActive(task), prevActive = prev ? assistIsActive(prev) : false;
          if (!prev || activeTask || (!prevActive && (task.created_at || '') >= (prev.created_at || ''))) latestByConv.set(task.conversation_id, task);
          const oldStatus = taskStatusRef.current.get(task.id); taskStatusRef.current.set(task.id, task.status);
          if (wasInitialized && oldStatus && oldStatus !== task.status && ['ready','failed','cancelled'].includes(task.status) && !taskToastedRef.current.has(task.id)) {
            taskToastedRef.current.add(task.id);
            if (task.status === 'ready') { showToast('AI 草稿已生成，可返回会话编辑发送', 'success'); if (activeConversationId.current === task.conversation_id) void loadDraftHistoryRef.current?.(task.conversation_id); }
            else if (task.status === 'failed') showToast(task.error_detail || 'AI 生成失败，请重试', 'error');
          }
        }
        setAssistTasks(all.slice(0, 80));
        setRows(current => sortConversationsByRecent(current.map(row => { const task = latestByConv.get(row.id); return task ? { ...row, assist: task } : row; })));
        setSelected(current => { if (!current) return current; const task = latestByConv.get(current.id); return task ? { ...current, assist: task } : current; });
        const hasActive = (result.active || []).length > 0; setAssistPolling(hasActive);
      } catch { if (!cancelled) { /* keep previous polling state, retried by next interval/manual action */ } }
    };
    void poll();
    let unsubscribeAssist: (() => void) | undefined;
    if (assistPolling) {
      unsubscribeAssist = subscribeWorkerHeartbeat('cs-assist', 2_000, () => {
        if (!document.hidden) void poll();
      });
    }
    return () => {
      cancelled = true;
      unsubscribeAssist?.();
    };
  }, [assistPolling]);
  const composerConversationId = selected?.id;
  useEffect(() => {
    if (!composerConversationId || !canSend) return;
    const id = composerConversationId; if (composerRestoreRef.current.get(id) !== 'restored') return; if (sending) return;
    const text = reply; const attachmentRefs = attachments.map(a => ({ id:a.id, name:a.name, kind:a.kind, bytes:a.bytes, mime_type:a.mime_type, width:a.width, height:a.height }));
    const signature = JSON.stringify([text, attachmentRefs.map(a => a.id)]);
    if (composerLastSavedRef.current.get(id) === signature) return;
    const epoch = composerEpochRef.current.get(id) || 0;
    const timeout = window.setTimeout(() => {
      composerQueueRef.current = composerQueueRef.current.then(async () => {
        if ((composerEpochRef.current.get(id) || 0) !== epoch) return;
        if (composerLastSavedRef.current.get(id) === signature) return;
        if (activeConversationId.current === id) setComposerState('saving');
        try {
          if (!text && attachmentRefs.length === 0) { await adminApiService.clearCsComposer(id); composerVersionRef.current.set(id, 0); composerLastSavedRef.current.set(id, signature); }
          else { const saved = await adminApiService.saveCsComposer(id, { text, attachments: attachmentRefs, version: composerVersionRef.current.get(id) || 0 }); if (!saved.enabled) { if (activeConversationId.current === id) setComposerState('idle'); return; } if (saved.version) composerVersionRef.current.set(id, saved.version); composerLastSavedRef.current.set(id, signature); }
          if ((composerEpochRef.current.get(id) || 0) === epoch && activeConversationId.current === id) setComposerState('idle');
        } catch { if ((composerEpochRef.current.get(id) || 0) === epoch && activeConversationId.current === id) setComposerState('error'); }
      });
    }, 800);
    return () => window.clearTimeout(timeout);
  }, [composerConversationId, reply, attachments, sending, canSend]);
  const loadMoreMessages = async () => {
    if (!selected || loadingMoreMessages || !hasMoreMessages) return;
    const conversationId = selected.id;
    const firstId = messagesRef.current[0]?.id;
    if (!firstId) return;
    setLoadingMoreMessages(true);
    try {
      const result = await adminApiService.getCsMessages({ conversation_id: conversationId, before_id: firstId, limit: 50 });
      if (activeConversationId.current !== conversationId) return;
      setMessages((current) => {
        const known = new Set(current.map((message) => message.id));
        return [...result.messages.filter((message) => !known.has(message.id)), ...current];
      });
      setHasMoreMessages(result.has_more);
    } catch (error) {
      showToast(error instanceof Error ? error.message : '加载更早消息失败', 'error');
    } finally {
      setLoadingMoreMessages(false);
    }
  };
  const sendQuickReply = async (quickReplyId: string) => {
    if (!selected || sending) return;
    const conversationId = selected.id;
    setSending(true);
    try {
      const message = await adminApiService.sendCsMessage({
        conversation_id: conversationId,
        content: '',
        attachment_ids: [],
        quick_reply_id: quickReplyId,
        client_msg_id: newClientMessageId(),
      });
      applySentMessage(conversationId, message);
      void loadList(true);
    } catch (error) {
      showToast(error instanceof Error ? error.message : '发送快捷回复失败', 'error');
    } finally {
      setSending(false);
    }
  };
  const openBatchReply = () => {
    if (batchSelection.size < 2) return;
    batchClientMessageId.current = newClientMessageId();
    setBatchReply('');
    setBatchQuickReplyId(undefined);
    setBatchReplyOpen(true);
  };
  const confirmBatchReply = async () => {
    const conversationIds = Array.from(batchSelection);
    if (conversationIds.length < 2 || (!batchReply.trim() && !batchQuickReplyId)) return;
    setBatchSending(true);
    try {
      const result = await adminApiService.batchSendCsMessages({
        conversation_ids: conversationIds,
        content: batchReply.trim(),
        quick_reply_id: batchQuickReplyId,
        client_msg_id: batchClientMessageId.current,
      });
      const sentByConversation = new Map(result.messages.map((message) => [message.conversation_id, message]));
      setRows((current) => sortConversationsByRecent(current.map((item) => {
        const message = sentByConversation.get(item.id);
        return message ? { ...item, ...conversationPatch(message) } : item;
      })));
      setSelected((current) => {
        if (!current) return current;
        const message = sentByConversation.get(current.id);
        return message ? { ...current, ...conversationPatch(message) } : current;
      });
      const activeMessage = activeConversationId.current ? sentByConversation.get(activeConversationId.current) : undefined;
      if (activeMessage) {
        setMessages((current) => current.some((item) => item.id === activeMessage.id) ? current : [...current, activeMessage]);
      }
      setBatchSelection(new Set());
      setBatchReplyOpen(false);
      showToast(`已向 ${result.sent_count} 个用户发送回复`, 'success');
      void loadList(true);
    } catch (error) {
      showToast(error instanceof Error ? error.message : '批量回复失败', 'error');
    } finally {
      setBatchSending(false);
    }
  };
  const openQuickPhrase = () => {
    setQuickPhraseTitle('');
    setQuickPhraseContent(reply.trim());
    setQuickPhraseGroup('');
    setQuickPhraseAssets([]);
    setQuickPhraseOpen(true);
  };
  const uploadQuickPhraseImages = async (files: FileList | null) => {
    if (!files?.length) return;
    if (quickPhraseAssets.length + files.length > 4) {
      showToast('快捷短语最多 4 张图片', 'warning');
      return;
    }
    setQuickPhraseUploading(true);
    try {
      const uploaded: ChatAttachment[] = [];
      for (const file of Array.from(files)) {
        if (!file.type.startsWith('image/')) continue;
        const dataBase64 = await encodeFileToBase64ViaWorker(file);
        uploaded.push(await adminApiService.uploadCsQuickReplyImage({ data_base64: dataBase64, filename: file.name, mime_type: file.type }));
      }
      if (uploaded.length) setQuickPhraseAssets((current) => [...current, ...uploaded]);
    } catch (error) {
      showToast(error instanceof Error ? error.message : '上传快捷短语图片失败', 'error');
    } finally {
      setQuickPhraseUploading(false);
    }
  };
  const saveQuickPhrase = async () => {
    if (!quickPhraseTitle.trim() || !quickPhraseContent.trim()) return;
    setQuickPhraseSaving(true);
    try {
      const created = await adminApiService.createCsQuickReply({
        title: quickPhraseTitle.trim(),
        content: quickPhraseContent.trim(),
        group: quickPhraseGroup.trim() || undefined,
        attachment_ids: quickPhraseAssets.map((asset) => asset.id),
      });
      setQuickReplies((current) => [...current, created]);
      setQuickPhraseOpen(false);
      showToast('快捷短语已保存', 'success');
    } catch (error) {
      showToast(error instanceof Error ? error.message : '保存快捷短语失败', 'error');
    } finally {
      setQuickPhraseSaving(false);
    }
  };
  const confirmQuickPhraseDelete = async () => {
    if (!quickPhraseDeleteTarget) return;
    const { id } = quickPhraseDeleteTarget;
    setQuickPhraseDeleting(true);
    try {
      await adminApiService.deleteCsQuickReply(id);
      setQuickReplies((current) => current.filter((item) => item.id !== id));
      setBatchQuickReplyId((current) => (current === id ? undefined : current));
      setQuickPhraseDeleteTarget(null);
      showToast('快捷短语已删除', 'success');
    } catch (error) {
      showToast(error instanceof Error ? error.message : '删除快捷短语失败', 'error');
    } finally {
      setQuickPhraseDeleting(false);
    }
  };
  const confirmRecall = async () => {
    if (!recallTarget) return;
    const conversationId = recallTarget.conversation_id;
    setRecalling(true);
    try {
      const result = await adminApiService.recallCsMessage({ message_id: recallTarget.id });
      if (activeConversationId.current === conversationId) {
        setMessages((current) => {
          const next = current.map((item) => (item.id === result.message.id ? result.message : item));
          return result.event && !next.some((item) => item.id === result.event?.id) ? [...next, result.event] : next;
        });
      }
      const patch = {
        last_message_at: result.conversation.last_message_at,
        last_message_preview: result.conversation.last_message_preview,
        last_message_role: result.conversation.last_message_role,
      };
      setSelected((current) => (current?.id === conversationId ? { ...current, ...patch } : current));
      setRows((current) => sortConversationsByRecent(current.map((item) => (item.id === conversationId ? { ...item, ...patch } : item))));
      setRecallTarget(null);
      showToast('消息已撤回', 'success');
      void loadList(true);
    } catch (error) {
      showToast(error instanceof Error ? error.message : '撤回消息失败', 'error');
    } finally {
      setRecalling(false);
    }
  };
  const uploadAttachment = async (file: File): Promise<ChatAttachment> => {
    if (!selected) throw new Error('请先选择会话');
    return adminApiService.uploadCsAttachment({
      data_base64: await encodeFileToDataUrlViaWorker(file),
      filename: file.name,
      mime_type: file.type || undefined,
      conversation_id: selected.id,
    });
  };
  const selectedAssist = selected?.assist || null;
  const selectedAssistActive = assistIsActive(selectedAssist);
  assistActiveRef.current = selectedAssistActive;
  useEffect(() => {
    if (!selectedAssistActive) return;
    const timer = window.setInterval(() => setAssistNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [selectedAssistActive, selectedAssist?.id]);
  const activeTaskCount = assistTasks.filter(t => ['queued','context','generating','validating'].includes(t.status)).length;
  let latestAdminMessageId: number | null = null;
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    if (messages[index].role === 'admin' && !messages[index].is_recalled && messages[index].content_type !== 'recall') {
      latestAdminMessageId = messages[index].id;
      break;
    }
  }
  const customerReadLatestReply = latestAdminMessageId !== null && latestAdminMessageId <= (selected?.user_last_read_message_id ?? 0);
  const notificationLabel = notificationPermission === 'granted' ? '浏览器通知已开启' : notificationPermission === 'denied' ? '浏览器通知被禁用，点击查看开启方式' : '开启浏览器通知';
  const openRemark = () => {
    if (!selected) return;
    setRemarkDraft(selected.user.profile.remarks || '');
    setRemarkOpen(true);
  };
  const pages = Math.max(1, Math.ceil(total / pageSize));
  return (
    <TooltipProvider delayDuration={180}>
      <div
        className="admin-v2 admin-shell cs-workspace flex h-dvh min-h-[520px] w-full flex-col overflow-hidden"
        data-theme={dark ? 'dark' : 'light'}
      >
        {/* Topbar: Calm Veynode 52px Rail Header */}
        <header className="flex h-[52px] shrink-0 items-center gap-2 border-b border-[var(--a-border)] bg-[var(--a-canvas)] px-3 sm:px-4">
          <button
            type="button"
            onClick={() => navigate('/star-admin')}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2 text-[13px] font-medium text-[var(--a-fg-muted)] transition-colors hover:bg-[var(--a-surface-hover)] hover:text-[var(--a-fg)]"
          >
            <ArrowLeft className="h-4 w-4" />
            <span className="hidden sm:inline">返回后台</span>
          </button>

          <span className="h-4 w-px shrink-0 bg-[var(--a-border)]" aria-hidden="true" />

          <div className="flex min-w-0 items-center gap-2">
            <BrandLogo size={24} />
            <h1 className="truncate text-[14.5px] font-semibold tracking-tight text-[var(--a-fg)]">
              客服工作台
            </h1>
          </div>

          <div className="ml-1 flex items-center gap-1.5">
            <div className="w-36 shrink-0 sm:w-44">
              <Select
                value={productId}
                onValueChange={(value) => {
                  const next = value || '0';
                  setProductId(next);
                  try { window.localStorage.setItem('cs_product_filter', next); } catch { /* 忽略隐私模式 */ }
                  setRows([]); setTotal(0); setPage(1); setBatchSelection(new Set());
                }}
              >
                <SelectTrigger aria-label="切换客服产品" className="h-8 text-[12.5px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="0">默认产品</SelectItem>
                  {products.map((product) => (
                    <SelectItem key={String(product.id)} value={String(product.id)}>
                      {product.name}
                    </SelectItem>
                  ))}
                  <SelectItem value="all">全部产品</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {canViewKnowledge && (
              <button
                type="button"
                onClick={() => { setKnowledgeMessageId(null); setAiManagementOpen((value) => !value); }}
                className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-[12.5px] font-medium transition-colors ${
                  aiManagementOpen
                    ? 'border-[var(--a-primary-soft-border)] bg-[var(--a-primary-soft)] text-[var(--a-primary-text)]'
                    : 'border-[var(--a-border)] bg-[var(--a-surface)] text-[var(--a-fg)] hover:border-[var(--a-border-strong)] hover:bg-[var(--a-surface-subtle)]'
                }`}
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                <span className="hidden md:inline">{canManageAi ? 'AI 管理' : '知识管理'}</span>
              </button>
            )}

            <Popover>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-[var(--a-border)] bg-[var(--a-surface)] px-2.5 text-[12.5px] font-medium text-[var(--a-fg)] transition-colors hover:border-[var(--a-border-strong)] hover:bg-[var(--a-surface-subtle)]"
                >
                  <ListTodo className="h-3.5 w-3.5 text-[var(--a-fg-muted)]" />
                  <span>待办</span>
                  {todos && todos.todo_count > 0 && (
                    <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[var(--a-primary)] px-1 text-[10.5px] font-semibold tabular-nums text-white">
                      {todos.todo_count}
                    </span>
                  )}
                </button>
              </PopoverTrigger>
              <PopoverContent align="start" className="w-80 p-3">
                <div className="space-y-2">
                  <div className="flex gap-1.5">
                    <Input
                      aria-label="新增待办"
                      placeholder="记一笔（如：用户反馈支付页白屏）"
                      value={todoTitle}
                      onChange={(e) => setTodoTitle(e.target.value)}
                      onKeyDown={(event) => { if (event.key === 'Enter') void addTodo(); }}
                      className="h-8 text-xs"
                    />
                    <Button size="xs" variant="primary" disabled={!todoTitle.trim() || todoBusy} loading={todoBusy} onClick={() => void addTodo()} className="h-8 shrink-0 px-3">
                      记
                    </Button>
                  </div>
                  <div className="max-h-64 space-y-0.5 overflow-y-auto">
                    {(todos?.items || []).map((item) => (
                      <div key={String(item.id)} className="flex items-start gap-2 rounded-lg px-1.5 py-1.5 hover:bg-[var(--a-surface-hover)]">
                        <div className="pt-0.5">
                          <Checkbox
                            aria-label={item.done ? '重开待办' : '完成待办'}
                            checked={Boolean(item.done)}
                            disabled={todoBusy}
                            onCheckedChange={() => void toggleTodo(item)}
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className={`truncate text-sm ${item.done ? 'text-[var(--a-fg-subtle)] line-through' : 'text-[var(--a-fg)]'}`}>{String(item.title)}</p>
                          {!!item.note && <p className="truncate text-xs text-[var(--a-fg-subtle)]">{String(item.note)}</p>}
                        </div>
                        <span className="shrink-0 text-[10px] text-[var(--a-fg-subtle)]">{String(item.created_by || '')}</span>
                      </div>
                    ))}
                    {todos && todos.items.length === 0 && (
                      <p className="py-3 text-center text-xs text-[var(--a-fg-subtle)]">
                        没有待办，用户反馈的 bug、待跟进的事都可以记在这里，全客服可见
                      </p>
                    )}
                  </div>
                </div>
              </PopoverContent>
            </Popover>
          </div>

          <div className="ml-auto flex items-center gap-1">
            <SimpleTooltip side="bottom" content={soundEnabled ? '新消息提示音已开启，点击关闭' : '新消息提示音已关闭，点击开启'}>
              <button
                type="button"
                aria-label="切换提示音"
                onClick={toggleSound}
                className={`inline-flex h-8 w-8 items-center justify-center rounded-lg transition-colors hover:bg-[var(--a-surface-hover)] ${
                  soundEnabled ? 'text-[var(--a-success)]' : 'text-[var(--a-fg-muted)] hover:text-[var(--a-fg)]'
                }`}
              >
                {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
              </button>
            </SimpleTooltip>

            {notificationPermission !== 'unsupported' && (
              <SimpleTooltip side="bottom" content={notificationLabel}>
                <button
                  type="button"
                  aria-label={notificationLabel}
                  disabled={notificationPermission === 'granted'}
                  onClick={() => void requestBrowserNotificationPermission()}
                  className={`inline-flex h-8 w-8 items-center justify-center rounded-lg transition-colors hover:bg-[var(--a-surface-hover)] disabled:opacity-60 ${
                    notificationPermission === 'granted' ? 'text-[var(--a-success)]' : 'text-[var(--a-fg-muted)] hover:text-[var(--a-fg)]'
                  }`}
                >
                  {notificationPermission === 'denied' ? <BellOff className="h-4 w-4" /> : <Bell className="h-4 w-4" />}
                </button>
              </SimpleTooltip>
            )}

            <SimpleTooltip side="bottom" content={dark ? '切换到浅色模式' : '切换到深色模式'}>
              <button
                type="button"
                aria-label={dark ? '切换到浅色模式' : '切换到深色模式'}
                onClick={toggleTheme}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--a-fg-muted)] transition-colors hover:bg-[var(--a-surface-hover)] hover:text-[var(--a-fg)]"
              >
                {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </button>
            </SimpleTooltip>
          </div>
        </header>

        {/* Optional AI / Knowledge Management Overlay View */}
        {aiManagementOpen && canViewKnowledge && (
          <div className="min-h-0 flex-1 overflow-y-auto bg-[var(--a-canvas)] p-4 sm:p-6">
            <CsAiManagementPanel
              selectedConversationIds={Array.from(batchSelection)}
              selectedProductId={productId === 'all' ? undefined : Number(productId)}
              knowledgeMessageId={knowledgeMessageId}
              onOpenConversation={(id) => {
                void adminApiService
                  .getCsConversation(id)
                  .then((conversation) => {
                    setAiManagementOpen(false);
                    void openConversation(conversation);
                  })
                  .catch((error) => showToast(error instanceof Error ? error.message : '无法打开来源会话', 'error'));
              }}
              onClose={() => setAiManagementOpen(false)}
            />
          </div>
        )}

        {/* Flush Veynode 3-Pane Workspace: Sharp Hairline Dividers, Zero Awkward Outer Corners */}
        <div
          className={`${
            aiManagementOpen ? 'hidden' : 'grid'
          } min-h-0 flex-1 grid-cols-1 overflow-hidden lg:grid-cols-[316px_minmax(0,1fr)] xl:grid-cols-[316px_minmax(0,1fr)_324px]`}
        >
          {/* Pane 1: Left Conversation Rail */}
          <aside
            className={`cs-rail ${
              mobileChat ? 'hidden lg:flex' : 'flex'
            } min-h-0 flex-col gap-2 overflow-hidden border-r border-[var(--a-border)] p-2.5`}
          >
            {/* Search + Group + Refresh */}
            <div className="flex shrink-0 items-center gap-1.5">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--a-fg-subtle)]" />
                <input
                  type="text"
                  autoComplete="off"
                  spellCheck={false}
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setPage(1);
                    setBatchSelection(new Set());
                  }}
                  placeholder="搜索用户或消息…"
                  className="h-8 w-full rounded-lg border border-[var(--a-border)] bg-[var(--a-surface)] pl-8 pr-7 text-[13px] text-[var(--a-fg)] outline-none transition-colors placeholder:text-[var(--a-fg-subtle)] focus:border-[var(--a-primary)]"
                />
                {query && (
                  <button
                    type="button"
                    aria-label="清空搜索"
                    onClick={() => {
                      setQuery('');
                      setPage(1);
                      setBatchSelection(new Set());
                    }}
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-[var(--a-fg-subtle)] hover:text-[var(--a-fg)]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <div className="w-[96px] shrink-0">
                <Select
                  value={groupId}
                  onValueChange={(value) => {
                    setGroupId(value || 'all');
                    setRows([]);
                    setTotal(0);
                    setPage(1);
                  }}
                >
                  <SelectTrigger aria-label="客服分组" className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">全部分组</SelectItem>
                    {groups.map((group) => (
                      <SelectItem key={group.id} value={group.id}>
                        {group.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <SimpleTooltip side="bottom" content="刷新会话列表">
                <button
                  type="button"
                  aria-label="刷新会话"
                  disabled={listLoading}
                  onClick={() => void loadList()}
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--a-border)] bg-[var(--a-surface)] text-[var(--a-fg-muted)] transition-colors hover:border-[var(--a-border-strong)] hover:text-[var(--a-fg)] disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${listLoading ? 'animate-spin' : ''}`} />
                </button>
              </SimpleTooltip>
            </div>

            {/* Clean Wrap-Friendly Filter Pills — zero ugly horizontal scrollbar! */}
            <div className="flex shrink-0 flex-wrap items-center gap-1">
              {FILTERS.map(([key, label]) => {
                const active = filter === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      if (key === filter) { void loadList(); return; }
                      setRows([]);
                      setTotal(0);
                      setFilter(key);
                      setPage(1);
                      setBatchSelection(new Set());
                    }}
                    className={`rounded-full px-2.5 py-1 text-[12px] font-medium transition-colors ${
                      active
                        ? 'bg-[var(--a-primary)] text-[var(--a-primary-fg)]'
                        : 'bg-[var(--a-surface)] text-[var(--a-fg-muted)] ring-1 ring-inset ring-[var(--a-border)] hover:bg-[var(--a-surface-subtle)] hover:text-[var(--a-fg)]'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>

            {/* Compact AI Tasks + Batch Reply Row */}
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setAssistTasksOpen(true);
                  void adminApiService
                    .getCsAssistTasks()
                    .then((r) => setAssistTasks([...(r.active || []), ...(r.recent || [])]))
                    .catch(() => undefined);
                }}
                className="inline-flex h-8 flex-1 items-center justify-between gap-2 rounded-lg border border-[var(--a-border)] bg-[var(--a-surface)] px-2.5 text-[12.5px] font-medium text-[var(--a-fg)] transition-colors hover:border-[var(--a-border-strong)] hover:bg-[var(--a-surface-subtle)]"
              >
                <span className="inline-flex items-center gap-1.5 truncate">
                  <ListChecks className="h-3.5 w-3.5 shrink-0 text-[var(--a-primary-text)]" />
                  <span className="truncate">AI 助手任务</span>
                </span>
                {activeTaskCount > 0 && (
                  <span className="rounded-full bg-[var(--a-primary-soft)] px-1.5 py-0.5 text-[10.5px] font-semibold tabular-nums text-[var(--a-primary-text)]">
                    运行中 {activeTaskCount}
                  </span>
                )}
              </button>
            </div>

            {canBatchSend && (
              <div className="flex shrink-0 items-center justify-between gap-2 px-1 py-0.5">
                <label className="flex cursor-pointer items-center gap-2 select-none">
                  <Checkbox
                    checked={
                      rows.length > 0 && batchSelection.size === rows.length
                        ? true
                        : batchSelection.size > 0 && batchSelection.size < rows.length
                          ? 'indeterminate'
                          : false
                    }
                    className="data-[state=indeterminate]:border-[var(--a-primary)] data-[state=indeterminate]:bg-[var(--a-primary)]"
                    onCheckedChange={(checked) =>
                      setBatchSelection(checked === true ? new Set(rows.map((item) => item.id)) : new Set())
                    }
                  />
                  <span className="text-xs text-[var(--a-fg-muted)]">全选本页</span>
                </label>
                <button
                  type="button"
                  disabled={batchSelection.size < 2}
                  onClick={openBatchReply}
                  className="inline-flex h-7 items-center gap-1 rounded-lg bg-[var(--a-primary)] px-2.5 text-xs font-medium text-[var(--a-primary-fg)] transition-colors hover:bg-[var(--a-primary-hover)] disabled:pointer-events-none disabled:bg-[var(--a-surface-hover)] disabled:text-[var(--a-fg-subtle)]"
                >
                  <Send className="h-3 w-3" />
                  批量回复{batchSelection.size ? ` (${batchSelection.size})` : ''}
                </button>
              </div>
            )}

            {/* Conversation List */}
            <div className="a-scrollbar-subtle min-h-0 flex-1 space-y-1 overflow-y-auto pr-0.5">
              {listLoading && !rows.length ? (
                <ChatListSkeleton rows={8} />
              ) : rows.length ? (
                rows.map((item) => {
                  const isActive = selected?.id === item.id;
                  const isMuted = mutedConversationIds.has(item.id);
                  const hasUnread = item.admin_unread > 0;
                  const isResolved = ['resolved', 'closed'].includes(item.status);
                  const displayName = item.user.profile.username || item.user.profile.email || `用户 ${item.user.id}`;
                  return (
                    <div
                      key={item.id}
                      onContextMenu={(event) => {
                        event.preventDefault();
                        setListMenu({ x: event.clientX, y: event.clientY, conversation: item });
                      }}
                      className={`cs-conv-row group relative flex items-start gap-2 rounded-xl px-2.5 py-2.5 ${
                        isActive ? 'is-active' : ''
                      } ${item.is_pinned ? 'is-pinned' : ''}`}
                    >
                      {canBatchSend && (
                        <div className="shrink-0 pt-2.5" onClick={(e) => e.stopPropagation()}>
                          <Checkbox
                            aria-label={`选择会话 ${displayName}`}
                            checked={batchSelection.has(item.id)}
                            onCheckedChange={(checked) =>
                              setBatchSelection((current) => {
                                const next = new Set(current);
                                if (checked === true) next.add(item.id);
                                else next.delete(item.id);
                                return next;
                              })
                            }
                          />
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={() => void openConversation(item)}
                        className="flex min-w-0 flex-1 items-start gap-2.5 text-left outline-none"
                      >
                        <div className="relative shrink-0 pt-0.5">
                          <IdentityAvatar userId={item.user.id} name={displayName} size={36} />
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`min-w-0 flex-1 truncate text-[13.5px] leading-5 ${
                                isActive || (hasUnread && !isMuted)
                                  ? 'font-semibold text-[var(--a-fg)]'
                                  : 'font-medium text-[var(--a-fg)]'
                              }`}
                            >
                              {displayName}
                            </span>
                            {productId === 'all' && <Badge tone="neutral" className="shrink-0">{productName(item.product_id)}</Badge>}
                            {item.is_pinned && (
                              <SimpleTooltip side="top" content="已置顶">
                                <span className="shrink-0 text-[var(--a-warning)]" aria-label="已置顶">
                                  <Pin className="h-3 w-3" />
                                </span>
                              </SimpleTooltip>
                            )}
                            {item.group_id === 'supervisor' && (
                              <SimpleTooltip side="top" content="主管待处理">
                                <span className="shrink-0 text-[var(--a-primary-text)]" aria-label="主管待处理">
                                  <Flag className="h-3 w-3" />
                                </span>
                              </SimpleTooltip>
                            )}
                            {isMuted && (
                              <SimpleTooltip side="top" content="已开启消息免打扰">
                                <span className="shrink-0 text-[var(--a-fg-subtle)]" aria-label="已开启消息免打扰">
                                  <BellOff className="h-3 w-3" />
                                </span>
                              </SimpleTooltip>
                            )}
                            <span className="relative flex h-5 shrink-0 items-center justify-end">
                              <span className="cs-conv-time text-[11px] tabular-nums text-[var(--a-fg-subtle)]">
                                {relativeTime(item.last_message_at)}
                              </span>
                              <span
                                role="button"
                                tabIndex={-1}
                                aria-label={`更多操作：${displayName}`}
                                onClick={(event) => {
                                  event.stopPropagation();
                                  const rect = event.currentTarget.getBoundingClientRect();
                                  setListMenu({ x: rect.right - 176, y: rect.bottom + 4, conversation: item });
                                }}
                                className="cs-conv-more absolute right-0 inline-flex h-5 w-5 items-center justify-center rounded-md text-[var(--a-fg-muted)] transition-colors hover:bg-[var(--a-surface-hover)] hover:text-[var(--a-fg)]"
                              >
                                <MoreHorizontal className="h-3.5 w-3.5" />
                              </span>
                            </span>
                          </div>

                          <div className="mt-0.5 flex items-center gap-2 text-[12.5px] leading-[18px]">
                            {isResolved && !hasUnread && (
                              <span className="shrink-0 rounded bg-[var(--a-surface-hover)] px-1 py-0.5 text-[10.5px] font-medium leading-none text-[var(--a-fg-subtle)]">
                                已完成
                              </span>
                            )}
                            <span
                              className={`min-w-0 flex-1 truncate ${
                                hasUnread && !isMuted
                                  ? 'font-medium text-[var(--a-fg)]'
                                  : 'text-[var(--a-fg-muted)]'
                              }`}
                            >
                              {item.last_message_preview || '暂无消息'}
                            </span>
                            {hasUnread && (
                              <span
                                aria-label={isMuted ? `免打扰，${item.admin_unread} 条未读` : `${item.admin_unread} 条未读消息`}
                                title={isMuted ? `消息免打扰 · ${item.admin_unread} 条未读` : `${item.admin_unread} 条未读消息`}
                                className={
                                  isMuted
                                    ? 'inline-flex h-[18px] min-w-[18px] shrink-0 items-center justify-center rounded-full bg-[var(--a-surface-hover)] px-1.5 text-[10.5px] font-semibold leading-none tabular-nums text-[var(--a-fg-muted)] ring-1 ring-inset ring-[var(--a-border-strong)]'
                                    : 'inline-flex h-[18px] min-w-[18px] shrink-0 items-center justify-center rounded-full bg-[var(--a-danger-solid)] px-1.5 text-[10.5px] font-semibold leading-none tabular-nums text-white shadow-[0_1px_2px_rgba(220,38,38,0.28)]'
                                }
                              >
                                {item.admin_unread > 99 ? '99+' : item.admin_unread}
                              </span>
                            )}
                          </div>

                          <div className="mt-1 flex items-center gap-1.5">
                            <span
                              className={`min-w-0 flex-1 truncate text-[11.5px] ${
                                item.user.billing.has_entitlement
                                  ? 'text-[var(--a-success)]'
                                  : 'text-[var(--a-fg-subtle)]'
                              }`}
                            >
                              {item.user.billing.has_entitlement
                                ? item.user.billing.entitlements
                                    .map((entitlement) => `${entitlement.name}${entitlement.source === 'team' ? '（团队）' : ''}`)
                                    .join(' · ')
                                : '暂无有效权益'}
                            </span>
                            {item.assist && ['queued', 'context', 'generating', 'validating'].includes(item.assist.status) && (
                              <span className="cs-row-assist is-running">AI 生成中</span>
                            )}
                            {item.assist?.status === 'ready' && item.assist.draft_id && (
                              <span className="cs-row-assist is-ready">草稿就绪</span>
                            )}
                            {item.assist?.status === 'failed' && (
                              <span className="cs-row-assist is-failed">生成失败</span>
                            )}
                          </div>
                        </div>
                      </button>
                    </div>
                  );
                })
              ) : (
                <div className="py-12">
                  <EmptyState title="暂无会话" />
                </div>
              )}
            </div>

            {/* Clean Compact Pagination Bar */}
            {pages > 1 && (
              <div className="flex shrink-0 items-center justify-between gap-2 border-t border-[var(--a-border)] pt-2 text-xs text-[var(--a-fg-muted)]">
                <button
                  type="button"
                  disabled={page <= 1 || listLoading}
                  onClick={() => {
                    setBatchSelection(new Set());
                    setPage(page - 1);
                  }}
                  className="inline-flex h-7 items-center gap-0.5 rounded-lg px-2 transition-colors hover:bg-[var(--a-surface-hover)] hover:text-[var(--a-fg)] disabled:pointer-events-none disabled:opacity-35"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  上一页
                </button>
                <span className="tabular-nums text-[var(--a-fg)]">
                  {page} / {pages}
                </span>
                <button
                  type="button"
                  disabled={page >= pages || listLoading}
                  onClick={() => {
                    setBatchSelection(new Set());
                    setPage(page + 1);
                  }}
                  className="inline-flex h-7 items-center gap-0.5 rounded-lg px-2 transition-colors hover:bg-[var(--a-surface-hover)] hover:text-[var(--a-fg)] disabled:pointer-events-none disabled:opacity-35"
                >
                  下一页
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </aside>

          {/* Pane 2: Center Elevated Veynode Chat Sheet */}
          <section
            className={`cs-pane-surface ${
              mobileChat ? 'flex' : 'hidden lg:flex'
            } min-h-0 min-w-0 flex-col overflow-hidden`}
          >
            {selected ? (
              <>
                {/* Sticky Chat Header */}
                <div className="flex h-[56px] shrink-0 items-center gap-2.5 border-b border-[var(--a-border)] px-4">
                  <button
                    type="button"
                    aria-label="返回会话列表"
                    onClick={() => setMobileChat(false)}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--a-fg-muted)] hover:bg-[var(--a-surface-hover)] hover:text-[var(--a-fg)] lg:hidden"
                  >
                    <ArrowLeft className="h-4 w-4" />
                  </button>

                  <IdentityAvatar
                    userId={selected.user.id}
                    name={selected.user.profile.username || selected.user.profile.email || undefined}
                    size={34}
                  />

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 text-[14px] font-semibold text-[var(--a-fg)]">
                      <span className="truncate">
                        {selected.user.profile.username || selected.user.profile.email || '用户'}
                      </span>
                      {productId === 'all' && <Badge tone="neutral" className="shrink-0">{productName(selected.product_id)}</Badge>}
                      {selected.is_pinned && <Pin className="h-3.5 w-3.5 shrink-0 text-[var(--a-warning)]" aria-label="已置顶" />}
                      {selected.group_id === 'supervisor' && (
                        <SimpleTooltip side="bottom" content="主管待处理">
                          <span className="shrink-0 text-[var(--a-primary-text)]" aria-label="主管待处理">
                            <Flag className="h-3.5 w-3.5" />
                          </span>
                        </SimpleTooltip>
                      )}
                      {mutedConversationIds.has(selected.id) && (
                        <SimpleTooltip side="bottom" content="已开启消息免打扰（不会弹出通知与提示音）">
                          <span className="shrink-0 text-[var(--a-fg-subtle)]" aria-label="已开启消息免打扰">
                            <BellOff className="h-3.5 w-3.5" />
                          </span>
                        </SimpleTooltip>
                      )}
                    </div>
                    <div className="mt-0.5 flex min-w-0 items-center gap-2 text-xs text-[var(--a-fg-muted)]">
                      {latestAdminMessageId !== null && (
                        <span
                          className={`shrink-0 font-medium ${
                            customerReadLatestReply ? 'text-[var(--a-success)]' : 'text-[var(--a-fg-subtle)]'
                          }`}
                        >
                          {customerReadLatestReply ? '客户已读' : '客户未读'}
                        </span>
                      )}
                      <span className="truncate">
                        {selected.user.billing.has_entitlement
                          ? selected.user.billing.entitlements.map((item) => item.name).join(' · ')
                          : '暂无有效权益'}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1">
                    <SimpleTooltip side="bottom" content="搜索当前对话 (Ctrl/⌘ + F)">
                      <button
                        type="button"
                        aria-label="搜索当前对话"
                        onClick={() => setFindOpen((prev) => !prev)}
                        className={`inline-flex h-8 w-8 items-center justify-center rounded-lg transition-colors hover:bg-[var(--a-surface-hover)] ${
                          findOpen
                            ? 'bg-[var(--a-primary-soft)] text-[var(--a-primary-text)]'
                            : 'text-[var(--a-fg-muted)] hover:text-[var(--a-fg)]'
                        }`}
                      >
                        <Search className="h-4 w-4" />
                      </button>
                    </SimpleTooltip>

                    <SimpleTooltip side="bottom" content={selected.user.profile.remarks ? `用户备注：${selected.user.profile.remarks}` : '添加用户备注'}>
                      <button
                        type="button"
                        aria-label="用户备注"
                        onClick={openRemark}
                        className={`inline-flex h-8 w-8 items-center justify-center rounded-lg transition-colors hover:bg-[var(--a-surface-hover)] ${
                          selected.user.profile.remarks
                            ? 'text-[var(--a-primary-text)]'
                            : 'text-[var(--a-fg-muted)] hover:text-[var(--a-fg)]'
                        }`}
                      >
                        <StickyNote className="h-4 w-4" />
                      </button>
                    </SimpleTooltip>

                    <SimpleTooltip side="bottom" content="刷新聊天记录">
                      <button
                        type="button"
                        aria-label="刷新聊天记录"
                        disabled={messagesReloading}
                        onClick={() => void reloadMessages()}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--a-fg-muted)] transition-colors hover:bg-[var(--a-surface-hover)] hover:text-[var(--a-fg)] disabled:opacity-50"
                      >
                        <RefreshCw className={`h-4 w-4 ${messagesReloading ? 'animate-spin' : ''}`} />
                      </button>
                    </SimpleTooltip>

                    <button
                      type="button"
                      onClick={() => setUserInfoConversationId(selected.id)}
                      className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-[var(--a-border)] bg-[var(--a-surface-subtle)] px-2.5 text-xs font-medium text-[var(--a-fg)] transition-colors hover:border-[var(--a-border-strong)] hover:bg-[var(--a-surface-hover)]"
                    >
                      <UserRound className="h-3.5 w-3.5 text-[var(--a-fg-muted)]" />
                      <span>用户信息</span>
                    </button>

                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <button
                          type="button"
                          aria-label="更多会话操作"
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--a-fg-muted)] transition-colors hover:bg-[var(--a-surface-hover)] hover:text-[var(--a-fg)]"
                        >
                          <MoreHorizontal className="h-4 w-4" />
                        </button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" aria-label="会话操作">
                        <DropdownMenuItem disabled={!canManageConversation || conversationSaving} onSelect={() => void updateConversation({ is_pinned: !selected.is_pinned })}>
                          <Pin className="h-4 w-4" />
                          <span>{selected.is_pinned ? '取消置顶' : '置顶对话'}</span>
                        </DropdownMenuItem>
                        <DropdownMenuItem disabled={!canManageConversation || conversationSaving} onSelect={() => void updateConversation({ group_id: selected.group_id === 'supervisor' ? 'general' : 'supervisor' })}>
                          <Flag className="h-4 w-4" />
                          <span>{selected.group_id === 'supervisor' ? '移至普通跟进' : '转交主管待处理'}</span>
                        </DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => toggleConversationMute(selected)}>
                          {mutedConversationIds.has(selected.id) ? (
                            <Bell className="h-4 w-4" />
                          ) : (
                            <BellOff className="h-4 w-4" />
                          )}
                          <span>{mutedConversationIds.has(selected.id) ? '取消免打扰' : '消息免打扰'}</span>
                        </DropdownMenuItem>
                        <DropdownMenuItem disabled={!canUnbanUser || userActionLoading || selected.user.profile.status === 1} onSelect={() => void runUserAction('unban')}>
                          <ShieldCheck className="h-4 w-4" />
                          <span>{selected.user.profile.status === 1 ? '账号正常' : '解封账号'}</span>
                        </DropdownMenuItem>
                        <DropdownMenuItem disabled={!canClearUserLimit || userActionLoading} onSelect={() => void runUserAction('clear_limit')}>
                          <Gauge className="h-4 w-4" />
                          <span>解除当前限速</span>
                        </DropdownMenuItem>
                        <DropdownMenuItem disabled={!canClearUserLimit || userActionLoading} onSelect={() => void runUserAction('clear_limit_all')}>
                          <Zap className="h-4 w-4" />
                          <span>一键解除限速+解封+加白</span>
                        </DropdownMenuItem>
                        <DropdownMenuItem disabled={!canResetUserPassword || userActionLoading} onSelect={() => setPasswordResetOpen(true)}>
                          <KeyRound className="h-4 w-4" />
                          <span>重置登录密码</span>
                        </DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => { void loadList(); void refreshMessages(); }}>
                          <RefreshCw className="h-4 w-4" />
                          <span>刷新会话</span>
                        </DropdownMenuItem>
                        <DropdownMenuItem disabled={notificationPermission === 'unsupported' || notificationPermission === 'granted'} onSelect={() => void requestBrowserNotificationPermission()}>
                          <Bell className="h-4 w-4" />
                          <span>{notificationLabel}</span>
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </div>

                {/* Recent Attachment Strip (if any) */}
                {messages.flatMap((message) => message.attachments).slice(-1).map((attachment) => (
                  <div
                    key={attachment.id}
                    className="shrink-0 border-b border-[var(--a-border)] bg-[var(--a-surface-subtle)] px-4 py-1.5"
                  >
                    <AttachmentSummary attachment={attachment} />
                  </div>
                ))}

                {/* Veynode ChatRoom: Transcript flows beneath floating fade composer */}
                <div ref={chatRoomRef} className="cs-chat-room relative flex min-h-0 flex-1 flex-col overflow-hidden">
                  <div className="cs-message-stage flex min-h-0 flex-1 flex-col overflow-hidden">
                    {messageLoading ? (
                      <div className="px-4 py-3">
                        <ChatMessagesSkeleton />
                      </div>
                    ) : (
                      <VeynodeMessageList
                        messages={messages.filter((message) => message.content_type !== 'ai_draft')}
                        conversationKey={selected.id}
                        loading={false}
                        emptyText="暂无消息"
                        hasMore={hasMoreMessages}
                        loadingMore={loadingMoreMessages}
                        onLoadMore={() => void loadMoreMessages()}
                        userLastReadMessageId={selected.user_last_read_message_id}
                        recallWindowMinutes={canRecall ? recallWindowMinutes : undefined}
                        onRecall={canRecall ? setRecallTarget : undefined}
                        onInspectKnowledge={canViewKnowledge ? inspectKnowledge : undefined}
                        onPreviewImage={openAdminImageViewer}
                        onCopyText={handleCopyMessageText}
                        onQuoteText={canSend ? handleQuoteMessageText : undefined}
                        onAskAiText={canAssist ? handleAskAiWithSelection : undefined}
                        findOpen={findOpen}
                        onFindOpenChange={setFindOpen}
                      />
                    )}
                  </div>

                {/* Freely Draggable Floating AI Assist & Draft Panel */}
                {(() => {
                  const hasFailedAssist = Boolean(selectedAssist && selectedAssist.status === 'failed');
                  const hasFloatingAi = Boolean(selectedAssistActive || hasFailedAssist || aiDraft);
                  const draftState = aiDraft?.state || 'pending';
                  const draftStateLabel = ({
                    pending: '待审核 AI 草稿',
                    stale: '草稿上下文已变化',
                    expired: '草稿已超时',
                    rejected: '已关闭',
                    adopted: '已发送',
                    edited: '修改后发送',
                  } as Record<string, string>)[draftState] || 'AI 草稿';
                  const floatingTitle = selectedAssistActive
                    ? 'AI 正在生成回复'
                    : aiDraft
                      ? draftStateLabel
                      : hasFailedAssist
                        ? 'AI 生成失败'
                        : 'AI 辅助';
                  const floatingSubtitle = selectedAssistActive && selectedAssist
                    ? `${Math.max(0, Math.round((assistNow - new Date(selectedAssist.started_at || selectedAssist.created_at).getTime()) / 1000))} 秒`
                    : typeof aiDraft?.confidence === 'number'
                      ? `置信度 ${(aiDraft.confidence * 100).toFixed(0)}%`
                      : undefined;
                  const floatingTone: FloatingAiTone = selectedAssistActive
                    ? 'primary'
                    : aiDraft && ['stale', 'expired'].includes(draftState)
                      ? 'warning'
                      : hasFailedAssist && !aiDraft
                        ? 'danger'
                        : 'primary';
                  const autoExpandKey = selectedAssistActive
                    ? `assist:${selectedAssist?.id ?? ''}`
                    : aiDraft
                      ? `draft:${aiDraft.id}:${aiDraft.revision}`
                      : hasFailedAssist
                        ? `fail:${selectedAssist?.id ?? ''}`
                        : '';

                  return (
                    <FloatingAiDraftPanel
                      visible={hasFloatingAi}
                      anchorRef={composerDockRef}
                      autoExpandKey={autoExpandKey}
                      tone={floatingTone}
                      title={floatingTitle}
                      subtitle={floatingSubtitle}
                    >
                      {selectedAssistActive && selectedAssist && (() => {
                        const stage = selectedAssist.stage || selectedAssist.status || 'queued';
                        const stageOrder = ['queued', 'context', 'generating', 'validating', 'ready'];
                        const idx = Math.max(0, stageOrder.indexOf(stage));
                        const label: Record<string, string> = {
                          queued: '等待 AI 处理',
                          context: '整理会话与商品资料',
                          generating: 'AI 正在生成回复',
                          validating: '核验输出安全性',
                          ready: '草稿即将就绪',
                        };
                        const began = selectedAssist.started_at || selectedAssist.created_at;
                        const elapsed = began ? Math.max(0, Math.round((assistNow - new Date(began).getTime()) / 1000)) : 0;
                        const canCancel = principal?.id === selectedAssist.actor_id;
                        return (
                          <div className="cs-assist-progress" role="status" aria-live="polite">
                            <div className="cs-assist-progress-head">
                              <span className="cs-assist-progress-title">
                                <VeynodeLoadingLine label={label[stage] || '正在生成'} sparkSize={16} className="text-[12.5px] font-semibold" />
                              </span>
                              <span className="cs-assist-progress-time"><Clock3 className="h-3.5 w-3.5" /> {elapsed} 秒</span>
                            </div>
                            <div className="cs-assist-steps" aria-hidden="true">
                              {[0, 1, 2, 3].map((step) => <span key={step} className={step < idx ? 'done' : step === idx ? 'active' : ''} />)}
                            </div>
                            <div className="cs-assist-progress-foot">
                              <span>{canCancel ? '切换到其他会话不会中断，完成后会提示你。' : `${selectedAssist.actor_name || '其他客服'} 正在为该会话生成，请勿重复提交。`}</span>
                              {canCancel && (
                                <Button size="xs" variant="ghost" onClick={() => void cancelAssistTask(selected.id, selectedAssist.id)}>
                                  <Square className="h-3 w-3" />
                                  取消生成
                                </Button>
                              )}
                            </div>
                          </div>
                        );
                      })()}

                      {hasFailedAssist && selectedAssist && (
                        <div className="cs-assist-failed" role="alert">
                          <X className="h-4 w-4" />
                          <span>{selectedAssist.error_detail || 'AI 生成未完成，请重试'}</span>
                          {canAssist && (
                            <Button size="xs" variant="secondary" onClick={() => void generateReplyNow(selected.last_message_role === 'user' ? 'reply' : 'supplement')}>
                              <RotateCcw className="h-3.5 w-3.5" />
                              重新生成
                            </Button>
                          )}
                        </div>
                      )}

                      {aiDraft && (() => {
                        const draftNow = Date.now();
                        const expiredAt = aiDraft.expiresAt ? Date.parse(aiDraft.expiresAt) : NaN;
                        const sameAsInput = reply.trim() === aiDraft.content.trim();
                        const canRevalidate = ['stale', 'expired'].includes(draftState) && !draftBusy;
                        const isTerminal = ['rejected', 'adopted', 'edited'].includes(draftState);
                        const needsCheck = ['stale', 'expired'].includes(draftState);
                        return (
                          <div className={'cs-ai-draft-card is-' + draftState} aria-label={draftStateLabel}>
                            <div className="cs-ai-draft-head">
                              <div className="cs-ai-draft-title">
                                {aiDraft.source === 'assist' && <Badge tone="primary">人工 AI 助手</Badge>}
                              </div>
                              <div className="cs-ai-draft-actions">
                                {!isTerminal && !sameAsInput && (
                                  <Button size="xs" variant="secondary" disabled={draftBusy} onClick={() => replaceWithDraft(false)}>
                                    填入输入框
                                  </Button>
                                )}
                                {!isTerminal && reply.trim() && !sameAsInput && draftState === 'pending' && (
                                  <Button size="xs" variant="ghost" onClick={() => replaceWithDraft(true)}>
                                    追加到末尾
                                  </Button>
                                )}
                                {!isTerminal && canSend && (
                                  <Button size="xs" variant="primary" loading={draftBusy} disabled={assistIsActive(selected.assist)} onClick={() => void sendDraftDirect()}>
                                    {needsCheck ? '核验并发送' : '直接发送'}
                                  </Button>
                                )}
                                {canRevalidate && (
                                  <SimpleTooltip side="top" content="重新核验只检查草稿对应消息、商品和当前会话上下文是否仍一致；通过后可编辑或发送，不会重新调用 AI 生成。">
                                    <Button size="xs" variant="warningSoft" loading={draftBusy} onClick={() => void revalidateDraft()}>
                                      {!draftBusy && <ShieldCheck className="h-3.5 w-3.5" />}
                                      重新核验
                                    </Button>
                                  </SimpleTooltip>
                                )}
                                {!isTerminal && canAssist && (
                                  <Button size="xs" variant="secondary" disabled={draftBusy || selectedAssistActive} onClick={() => void generateReplyNow('reply')}>
                                    <RotateCcw className="h-3.5 w-3.5" />
                                    重新生成
                                  </Button>
                                )}
                                {!isTerminal && (
                                  <Button
                                    size="xs"
                                    variant="ghost"
                                    onClick={() => {
                                      void copyToClipboard(aiDraft.content).then((ok) => {
                                        if (ok) showToast('已复制 AI 建议', 'success');
                                        else showToast('复制失败，请手动选择内容', 'warning');
                                      });
                                    }}
                                  >
                                    <Copy className="h-3.5 w-3.5" />
                                    复制
                                  </Button>
                                )}
                                {!isTerminal && canManageConversation && (
                                  <Button size="xs" variant="dangerSoft" disabled={draftBusy} onClick={() => void discardAiDraft()}>
                                    <X className="h-3.5 w-3.5" />
                                    关闭
                                  </Button>
                                )}
                              </div>
                            </div>
                            {!isTerminal && (
                              <p className="cs-muted mt-1">
                                草稿可先填入输入框再修改；「重新核验」仅核对草稿依据是否仍有效，不会重新生成内容，「关闭」会把草稿标记为已关闭。
                              </p>
                            )}
                            {aiDraft.reason && <p className="cs-ai-draft-reason">{csReasonText(aiDraft.reason)}</p>}
                            {aiDraft.contextStale && <p className="cs-ai-draft-warning">生成期间会话有新消息，建议重新生成后再发送。</p>}
                            {draftState === 'pending' && Number.isFinite(expiredAt) && (
                              <p className="cs-muted">
                                审核有效期至 {new Date(expiredAt).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false })}（{Math.max(0, Math.round((expiredAt - draftNow) / 60000))} 分钟内）；超时后可重新核验，不会自动发送。
                              </p>
                            )}
                            {draftState === 'stale' && (
                              <p className="cs-ai-draft-warning">
                                上下文已变化或已超时，仍可查看、填入输入框或点击「重新核验」检查；核验通过后才能编辑发送，不会自动发送。
                              </p>
                            )}
                            {draftState === 'expired' && (
                              <p className="cs-ai-draft-warning">草稿已超过审核时限，内容仍保留。可点击「重新核验」检查后编辑或发送。</p>
                            )}
                            {aiDraft.originalText && (
                              <p className="cs-muted">
                                改写前输入：{aiDraft.originalText.slice(0, 300)}{aiDraft.originalText.length > 300 ? '…' : ''}
                              </p>
                            )}
                            <pre className="cs-ai-draft-content" tabIndex={0}>{aiDraft.content}</pre>
                            {sameAsInput && draftState === 'pending' && reply.trim() && (
                              <p className="cs-muted">该建议已填入输入框，可直接修改；若你手动改过，可再次点击「填入输入框」恢复建议原文。</p>
                            )}
                            {draftHistory.length > 1 && (
                              <details className="cs-draft-history">
                                <summary>查看历史版本（{draftHistory.length}）</summary>
                                <div className="cs-draft-history-list">
                                  {draftHistory.map((d, i) => (
                                    <details key={d.id} className="cs-draft-history-item">
                                      <summary>
                                        <span>{new Date(d.createdAt || Date.now()).toLocaleString('zh-CN', { hour12: false })}</span>
                                        <span>
                                          {(d.source === 'assist' ? '人工助手' : '自动接待')} · {({ pending: '待审核', stale: '已失效', expired: '已超时', rejected: '已关闭', adopted: '已发送', edited: '修改后发送' } as Record<string, string>)[d.state || 'pending'] || d.state}{i === 0 ? ' · 最新' : ''}
                                        </span>
                                      </summary>
                                      <pre>{d.content}</pre>
                                    </details>
                                  ))}
                                </div>
                              </details>
                            )}
                          </div>
                        );
                      })()}
                    </FloatingAiDraftPanel>
                  );
                })()}

                {/* Floating Composer Dock over Soft Veynode Fade */}
                <div ref={composerDockRef} className="cs-composer-dock pointer-events-none absolute inset-x-0 bottom-0 z-10 px-4 pb-3 pt-5">
                  <div className="pointer-events-auto">
                  {undoReply !== null && (
                    <div className="cs-undo-reply">
                      已填充 AI 建议{' '}
                      <Button size="xs" variant="ghost" onClick={() => { setReply(undoReply); setUndoReply(null); }}>
                        撤销替换
                      </Button>
                    </div>
                  )}

                  {canSend && composerState !== 'idle' && (
                    <div className={'cs-composer-status is-' + composerState} role="status">
                      {composerState === 'saving'
                        ? '正在同步未发送内容…'
                        : composerState === 'restored'
                          ? '已恢复你上次未发送的回复内容'
                          : '输入暂未同步到服务端，内容仍保留在当前页面。'}
                    </div>
                  )}

                  {composerAttachmentConfig ? (
                    <VeynodeChatComposer
                      key={selected.id}
                      inputRef={composerInputRef}
                      value={reply}
                      onValueChange={setReply}
                      onSend={() => void sendMessage()}
                      sending={sending}
                      disabled={!canSend}
                      disabledHint={!canSend ? '当前账号只有会话查看权限，不能发送消息。' : undefined}
                      maxLength={builtinConfig?.limits.max_content_length ?? 2000}
                      attachmentConfig={composerAttachmentConfig}
                      attachments={attachments}
                      onAttachmentsChange={setAttachments}
                      uploadAttachment={uploadAttachment}
                      attachmentScope="admin"
                      quickReplies={canSend ? quickReplies : []}
                      onPickQuickReply={canSend ? (id) => void sendQuickReply(id) : undefined}
                      onDeleteQuickReply={
                        canManageQuickReplies
                          ? (id) => {
                              const target = quickReplies.find((item) => item.id === id);
                              if (target) setQuickPhraseDeleteTarget(target);
                            }
                          : undefined
                      }
                      extraActions={
                        <div className="flex flex-wrap items-center gap-1.5">
                          {canSendPaymentCard && (
                            <button
                              type="button"
                              onClick={() => openPaymentCard()}
                              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--a-warning-border)] bg-[var(--a-warning-soft)] px-2.5 text-xs font-medium text-[var(--a-warning)] transition-colors hover:opacity-90"
                            >
                              <CircleDollarSign className="h-3.5 w-3.5" />
                              收款卡片
                            </button>
                          )}
                          {canManageQuickReplies && (
                            <button
                              type="button"
                              onClick={openQuickPhrase}
                              className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--a-border)] bg-[var(--a-surface-subtle)] px-2.5 text-xs font-medium text-[var(--a-fg-muted)] transition-colors hover:border-[var(--a-border-strong)] hover:text-[var(--a-fg)]"
                            >
                              <Plus className="h-3.5 w-3.5" />
                              快捷短语
                            </button>
                          )}
                        </div>
                      }
                      rightActions={
                        canAssist && !selectedAssistActive ? (
                          <div className="flex items-center gap-1 cs-assist-actions">
                            <SimpleTooltip side="top" content={selected.last_message_role === 'user' ? 'AI 根据当前会话生成可编辑草稿，不会自动发送' : '结合已有回复生成补充草稿，不会改变人工接管'}>
                              <span>
                                <button
                                  type="button"
                                  disabled={selected.status === 'closed' || assistSubmitting}
                                  onClick={() => void generateReplyNow(selected.last_message_role === 'user' ? 'reply' : 'supplement')}
                                  className="inline-flex h-7 items-center gap-1.5 rounded-full border border-[var(--a-border)] bg-[var(--a-surface-subtle)] px-2.5 text-xs font-medium text-[var(--a-fg)] transition-colors hover:border-[var(--a-border-strong)] hover:bg-[var(--a-surface-hover)] disabled:pointer-events-none disabled:opacity-45"
                                >
                                  <Sparkles className="h-3.5 w-3.5 text-[var(--a-primary-text)]" />
                                  <span>{selected.last_message_role === 'user' ? 'AI 生成回复' : 'AI 补充回复'}</span>
                                </button>
                              </span>
                            </SimpleTooltip>
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <button
                                  type="button"
                                  disabled={assistSubmitting}
                                  className="inline-flex h-7 items-center gap-1 rounded-full px-2 text-xs font-medium text-[var(--a-fg-muted)] transition-colors hover:bg-[var(--a-surface-hover)] hover:text-[var(--a-fg)] disabled:opacity-45"
                                >
                                  <SlidersHorizontal className="h-3.5 w-3.5" />
                                  <span>更多</span>
                                </button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent side="top" align="end" aria-label="AI 辅助方式">
                                <DropdownMenuItem disabled={!selected.last_message_role} onSelect={() => void generateReplyNow('supplement')}>
                                  <Bot className="h-3.5 w-3.5" />
                                  <span>生成补充回复</span>
                                </DropdownMenuItem>
                                <DropdownMenuItem onSelect={() => openAssistComposer('polish')}>
                                  <Sparkles className="h-3.5 w-3.5" />
                                  <span>润色当前输入</span>
                                </DropdownMenuItem>
                                <DropdownMenuItem onSelect={() => openAssistComposer('rewrite')}>
                                  <SlidersHorizontal className="h-3.5 w-3.5" />
                                  <span>按要求改写</span>
                                </DropdownMenuItem>
                                <DropdownMenuItem onSelect={() => openAssistComposer('custom')}>
                                  <Plus className="h-3.5 w-3.5" />
                                  <span>自定义生成要求</span>
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </div>
                        ) : undefined
                      }
                    />
                  ) : (
                    <div className="rounded-xl border border-[var(--a-warning-border)] bg-[var(--a-warning-soft)] px-3 py-2 text-xs text-[var(--a-warning)]">
                      客服配置尚未加载，暂不能发送消息。
                    </div>
                  )}
                  </div>
                </div>
                </div>
              </>
            ) : (
              <div className="flex h-full flex-col items-center justify-center p-6 text-center">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--a-surface-subtle)] text-[var(--a-fg-muted)]">
                  <Headphones className="h-6 w-6" />
                </div>
                <p className="mt-3 text-sm font-medium text-[var(--a-fg)]">请选择左侧会话开始处理</p>
                <p className="mt-1 text-xs text-[var(--a-fg-subtle)]">支持筛选未读、置顶会话、AI 辅助生成草稿与快捷回复</p>
              </div>
            )}
          </section>

          {/* Pane 3: Right Customer Context Inspector */}
          <aside className="cs-pane-surface hidden min-h-0 flex-col overflow-hidden border-l border-[var(--a-border)] xl:flex">
            {selected ? (
              <CustomerServiceContextPanel
                conversation={selected}
                onOpenPaymentCard={openPaymentCard}
                onUpdateUserRemark={async (remark) => {
                  if (selected) await updateConversationFor(selected, { user_remark: remark });
                }}
                onRefreshMessages={() => void refreshMessages()}
                className="h-full"
              />
            ) : (
              <div className="flex h-full flex-col items-center justify-center p-6 text-center">
                <p className="text-xs text-[var(--a-fg-subtle)]">选择会话后展示用户上下文与购买记录</p>
              </div>
            )}
          </aside>
        </div>

        {/* All Existing Functional Modals & Context Menu (100% Preserved) */}
        <CustomerServiceUserInfo conversationId={userInfoConversationId} onClose={() => setUserInfoConversationId(null)} />

        <Dialog open={remarkOpen} onOpenChange={(open) => { if (!conversationSaving) setRemarkOpen(open); }}>
          <DialogContent
            size="md"
            hideClose={conversationSaving}
            onInteractOutside={(e) => { if (conversationSaving) e.preventDefault(); }}
            onEscapeKeyDown={(e) => { if (conversationSaving) e.preventDefault(); }}
          >
            <DialogHeader>
              <DialogTitle>用户备注</DialogTitle>
            </DialogHeader>
            <DialogBody className="space-y-3">
              <p className="text-xs text-[var(--a-fg-muted)]">仅内部可见，同一用户的所有会话共用。</p>
              <div>
                <FieldLabel htmlFor="cs-user-remark">备注内容</FieldLabel>
                <Textarea
                  id="cs-user-remark"
                  autoFocus
                  readOnly={!canManageConversation}
                  disabled={conversationSaving}
                  value={remarkDraft}
                  onChange={(e) => setRemarkDraft(e.target.value)}
                  maxLength={255}
                  rows={4}
                />
              </div>
            </DialogBody>
            <DialogFooter>
              <Button variant="ghost" disabled={conversationSaving} onClick={() => setRemarkOpen(false)}>关闭</Button>
              {canManageConversation && (
                <Button variant="primary" loading={conversationSaving} disabled={remarkDraft === (selected?.user.profile.remarks || '')} onClick={() => void updateConversation({ user_remark: remarkDraft })}>
                  保存备注
                </Button>
              )}
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Dialog open={Boolean(recallTarget)} onOpenChange={(open) => { if (!open && !recalling) setRecallTarget(null); }}>
          <DialogContent
            size="md"
            hideClose={recalling}
            onInteractOutside={(e) => { if (recalling) e.preventDefault(); }}
            onEscapeKeyDown={(e) => { if (recalling) e.preventDefault(); }}
          >
            <DialogHeader>
              <DialogTitle>撤回消息</DialogTitle>
            </DialogHeader>
            <DialogBody className="space-y-3">
              <p className="text-sm text-[var(--a-fg-muted)]">
                撤回后用户将无法再看到这条消息的内容与附件，会话中会显示“客服撤回了一条消息”。撤回操作会记入审计日志，且不可撤销。
              </p>
              {recallTarget?.content && (
                <div className="rounded-lg border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-3 text-sm text-[var(--a-fg)]">
                  <p className="whitespace-pre-wrap break-words">{recallTarget.content}</p>
                </div>
              )}
            </DialogBody>
            <DialogFooter>
              <Button variant="ghost" disabled={recalling} onClick={() => setRecallTarget(null)}>取消</Button>
              <Button variant="dangerSoft" loading={recalling} onClick={() => void confirmRecall()}>确认撤回</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Dialog open={batchReplyOpen} onOpenChange={(open) => { if (!open && !batchSending) setBatchReplyOpen(false); }}>
          <DialogContent
            size="lg"
            hideClose={batchSending}
            onInteractOutside={(e) => { if (batchSending) e.preventDefault(); }}
            onEscapeKeyDown={(e) => { if (batchSending) e.preventDefault(); }}
          >
            <DialogHeader>
              <DialogTitle>批量回复</DialogTitle>
            </DialogHeader>
            <DialogBody className="space-y-3">
              <p className="text-sm text-[var(--a-fg-muted)]">将向已选择的 {batchSelection.size} 个用户发送相同回复。发送过程为单个事务，不会只成功一部分。</p>
              {quickReplies.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {quickReplies.map((item) => (
                    <Button
                      key={item.id}
                      size="xs"
                      variant={batchQuickReplyId === item.id ? 'primary' : 'secondary'}
                      onClick={() => {
                        setBatchQuickReplyId(item.id);
                        setBatchReply(item.content);
                      }}
                    >
                      {item.title}
                    </Button>
                  ))}
                </div>
              )}
              <div>
                <FieldLabel htmlFor="cs-batch-reply">回复内容</FieldLabel>
                <Textarea
                  id="cs-batch-reply"
                  value={batchReply}
                  onChange={(e) => setBatchReply(e.target.value)}
                  rows={5}
                  maxLength={builtinConfig?.limits.max_content_length ?? 2000}
                  disabled={batchSending}
                />
              </div>
            </DialogBody>
            <DialogFooter>
              <Button variant="ghost" disabled={batchSending} onClick={() => setBatchReplyOpen(false)}>取消</Button>
              <Button variant="primary" loading={batchSending} disabled={!batchReply.trim() && !batchQuickReplyId} onClick={() => void confirmBatchReply()}>
                {!batchSending && <Send className="h-4 w-4" />}
                发送给 {batchSelection.size} 个用户
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Dialog open={Boolean(quickPhraseDeleteTarget)} onOpenChange={(open) => { if (!open && !quickPhraseDeleting) setQuickPhraseDeleteTarget(null); }}>
          <DialogContent
            size="md"
            hideClose={quickPhraseDeleting}
            onInteractOutside={(e) => { if (quickPhraseDeleting) e.preventDefault(); }}
            onEscapeKeyDown={(e) => { if (quickPhraseDeleting) e.preventDefault(); }}
          >
            <DialogHeader>
              <DialogTitle>删除快捷短语</DialogTitle>
            </DialogHeader>
            <DialogBody className="space-y-3">
              <p className="text-sm text-[var(--a-fg-muted)]">确定删除“{quickPhraseDeleteTarget?.title}”吗？删除后无法恢复。</p>
              {quickPhraseDeleteTarget?.content && (
                <div className="rounded-lg border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-3 text-sm text-[var(--a-fg)]">
                  <p className="whitespace-pre-wrap break-words">{quickPhraseDeleteTarget.content}</p>
                </div>
              )}
            </DialogBody>
            <DialogFooter>
              <Button variant="ghost" disabled={quickPhraseDeleting} onClick={() => setQuickPhraseDeleteTarget(null)}>取消</Button>
              <Button variant="dangerSoft" loading={quickPhraseDeleting} onClick={() => void confirmQuickPhraseDelete()}>确认删除</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Dialog open={quickPhraseOpen} onOpenChange={(open) => { if (!open && !quickPhraseSaving) setQuickPhraseOpen(false); }}>
          <DialogContent
            size="md"
            hideClose={quickPhraseSaving}
            onInteractOutside={(e) => { if (quickPhraseSaving) e.preventDefault(); }}
            onEscapeKeyDown={(e) => { if (quickPhraseSaving) e.preventDefault(); }}
          >
            <DialogHeader>
              <DialogTitle>新建快捷短语</DialogTitle>
            </DialogHeader>
            <DialogBody className="space-y-3">
              <div>
                <FieldLabel htmlFor="cs-qp-title">标题</FieldLabel>
                <Input id="cs-qp-title" value={quickPhraseTitle} onChange={(e) => setQuickPhraseTitle(e.target.value)} maxLength={20} disabled={quickPhraseSaving} />
              </div>
              <div>
                <FieldLabel htmlFor="cs-qp-group">分组（可选，留空显示在最外层）</FieldLabel>
                <Input id="cs-qp-group" value={quickPhraseGroup} onChange={(e) => setQuickPhraseGroup(e.target.value)} maxLength={20} disabled={quickPhraseSaving} />
              </div>
              <div>
                <FieldLabel htmlFor="cs-qp-content">内容</FieldLabel>
                <Textarea id="cs-qp-content" value={quickPhraseContent} onChange={(e) => setQuickPhraseContent(e.target.value)} rows={4} maxLength={500} disabled={quickPhraseSaving} />
              </div>
              <div className="space-y-2">
                <input
                  ref={quickPhraseImageInput}
                  type="file"
                  accept="image/*"
                  multiple
                  hidden
                  onChange={(event) => {
                    void uploadQuickPhraseImages(event.target.files);
                    event.target.value = '';
                  }}
                />
                <div className="flex flex-wrap items-center gap-2">
                  <Button size="xs" variant="secondary" loading={quickPhraseUploading} disabled={quickPhraseSaving || quickPhraseAssets.length >= 4} onClick={() => quickPhraseImageInput.current?.click()}>
                    添加图片（可选，最多 4 张）
                  </Button>
                  {quickPhraseAssets.map((asset, index) => (
                    <Badge key={asset.id} tone="neutral" className="pr-1">
                      <span>图片{index + 1}</span>
                      <button
                        type="button"
                        aria-label={`移除图片${index + 1}`}
                        onClick={() => setQuickPhraseAssets((current) => current.filter((item) => item.id !== asset.id))}
                        className="ml-0.5 inline-flex h-4 w-4 items-center justify-center rounded hover:bg-[var(--a-surface-hover)]"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </Badge>
                  ))}
                </div>
              </div>
            </DialogBody>
            <DialogFooter>
              <Button variant="ghost" disabled={quickPhraseSaving} onClick={() => setQuickPhraseOpen(false)}>取消</Button>
              <Button variant="primary" loading={quickPhraseSaving} disabled={!quickPhraseTitle.trim() || !quickPhraseContent.trim()} onClick={() => void saveQuickPhrase()}>
                保存快捷短语
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Dialog open={paymentCardOpen} onOpenChange={(open) => { if (!open && !paymentCardSending) setPaymentCardOpen(false); }}>
          <DialogContent
            size="md"
            hideClose={paymentCardSending}
            onInteractOutside={(e) => { if (paymentCardSending) e.preventDefault(); }}
            onEscapeKeyDown={(e) => { if (paymentCardSending) e.preventDefault(); }}
          >
            <DialogHeader>
              <DialogTitle>发送收款卡片</DialogTitle>
            </DialogHeader>
            <DialogBody className="space-y-3">
              <p className="text-xs text-[var(--a-fg-muted)]">
                用户在聊天中点击卡片即可按指定方式支付；支付成功后卡片自动标记为已支付，订单记录可见，不触发任何奖励。
              </p>
              <div>
                <FieldLabel htmlFor="cs-pay-title">卡片标题</FieldLabel>
                <Input id="cs-pay-title" value={paymentCardTitle} onChange={(e) => setPaymentCardTitle(e.target.value)} maxLength={30} disabled={paymentCardSending} />
              </div>
              <div>
                <FieldLabel htmlFor="cs-pay-amount" required>收款金额（元）</FieldLabel>
                <Input id="cs-pay-amount" type="number" value={paymentCardAmount} onChange={(e) => setPaymentCardAmount(e.target.value)} min={0.01} step={0.01} disabled={paymentCardSending} required />
              </div>
              <div>
                <FieldLabel>指定支付方式</FieldLabel>
                <Select
                  value={paymentCardMethod}
                  onValueChange={(value) => setPaymentCardMethod(value || paymentCardMethod)}
                  disabled={paymentCardSending}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {paymentMethods.map((method) => (
                      <SelectItem key={method} value={method}>
                        {paymentMethodLabel(method)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <FieldLabel htmlFor="cs-pay-note">备注说明（可选）</FieldLabel>
                <Textarea id="cs-pay-note" value={paymentCardNote} onChange={(e) => setPaymentCardNote(e.target.value)} maxLength={120} rows={2} disabled={paymentCardSending} />
              </div>
            </DialogBody>
            <DialogFooter>
              <Button variant="ghost" disabled={paymentCardSending} onClick={() => setPaymentCardOpen(false)}>取消</Button>
              <Button variant="warningSoft" loading={paymentCardSending} disabled={!paymentCardAmount.trim()} onClick={() => void sendPaymentCard()}>
                发送卡片
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {listMenu && (
          <div
            className="fixed inset-0 z-50"
            onClick={() => setListMenu(null)}
            onContextMenu={(event) => {
              event.preventDefault();
              setListMenu(null);
            }}
          >
            <div
              className="a-anim-pop absolute min-w-44 overflow-hidden rounded-xl border border-[var(--a-border)] bg-[var(--a-surface)] p-1 text-[var(--a-fg)] shadow-[var(--a-shadow-float)]"
              style={{
                left: Math.max(8, Math.min(listMenu.x, window.innerWidth - 200)),
                top: Math.max(8, Math.min(listMenu.y, window.innerHeight - 280)),
              }}
              onClick={(event) => event.stopPropagation()}
            >
              <p className="truncate px-2.5 py-1.5 text-xs text-[var(--a-fg-subtle)]">
                {listMenu.conversation.user.profile.username || listMenu.conversation.user.profile.email || `用户 ${listMenu.conversation.user.id}`}
              </p>
              <button type="button" className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[13px] hover:bg-[var(--a-surface-hover)]" onClick={() => runListMenuAction('open')}>
                <Headphones className="h-3.5 w-3.5 text-[var(--a-fg-muted)]" /> 打开会话
              </button>
              {canManageConversation && (
                <button type="button" className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[13px] hover:bg-[var(--a-surface-hover)]" onClick={() => runListMenuAction('pin')}>
                  <Pin className="h-3.5 w-3.5 text-[var(--a-fg-muted)]" /> {listMenu.conversation.is_pinned ? '取消置顶' : '置顶对话'}
                </button>
              )}
              {canManageConversation && (
                <button type="button" className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[13px] hover:bg-[var(--a-surface-hover)]" onClick={() => runListMenuAction('group')}>
                  <Flag className="h-3.5 w-3.5 text-[var(--a-fg-muted)]" /> {listMenu.conversation.group_id === 'supervisor' ? '移至普通跟进' : '转交主管待处理'}
                </button>
              )}
              <button type="button" className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[13px] hover:bg-[var(--a-surface-hover)]" onClick={() => runListMenuAction('mute')}>
                {mutedConversationIds.has(listMenu.conversation.id) ? (
                  <>
                    <Bell className="h-3.5 w-3.5 text-[var(--a-primary-text)]" /> 取消免打扰
                  </>
                ) : (
                  <>
                    <BellOff className="h-3.5 w-3.5 text-[var(--a-fg-muted)]" /> 消息免打扰
                  </>
                )}
              </button>
              <button type="button" className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[13px] hover:bg-[var(--a-surface-hover)]" onClick={() => runListMenuAction('read')}>
                <CheckCheck className="h-3.5 w-3.5 text-[var(--a-fg-muted)]" /> 标记为已读
              </button>
              <button type="button" className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[13px] hover:bg-[var(--a-surface-hover)]" onClick={() => runListMenuAction('refresh')}>
                <RefreshCw className="h-3.5 w-3.5 text-[var(--a-fg-muted)]" /> 刷新列表
              </button>
            </div>
          </div>
        )}

        <Dialog open={assistTasksOpen} onOpenChange={(open) => { if (!assistSubmitting) setAssistTasksOpen(open); }}>
          <DialogContent
            size="lg"
            hideClose={assistSubmitting}
            onInteractOutside={(e) => { if (assistSubmitting) e.preventDefault(); }}
            onEscapeKeyDown={(e) => { if (assistSubmitting) e.preventDefault(); }}
          >
            <DialogHeader>
              <DialogTitle>AI 助手任务</DialogTitle>
            </DialogHeader>
            <DialogBody className="space-y-3">
              <p className="text-sm text-[var(--a-fg-muted)]">每个会话独立执行。切换查看其他聊天不会中断；上传的草稿只会保存为待审核建议，不会自动发送。</p>
              {assistTasks.length === 0 ? (
                <div className="py-8">
                  <EmptyState title="暂无 AI 辅助任务" description="点击会话中的「AI 生成回复」或「AI 补充回复」后会在此显示进度。" />
                </div>
              ) : (
                <div className="cs-task-list">
                  {assistTasks.slice(0, 30).map((task) => {
                    const conversation = rows.find((item) => item.id === task.conversation_id);
                    const active = ['queued', 'context', 'generating', 'validating'].includes(task.status);
                    const statusText = ({ queued: '排队中', context: '读取上下文', generating: '生成中', validating: '安全校验', ready: '草稿就绪', failed: '生成失败', cancelled: '已取消' } as Record<string, string>)[task.status] || task.status;
                    const modeText = ({ reply: '生成回复', supplement: '补充回复', polish: '润色', rewrite: '改写', target: '定向回复', custom: '自定义' } as Record<string, string>)[task.mode || 'reply'] || '生成';
                    return (
                      <div className={'cs-task-row is-' + task.status} key={task.id}>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <strong>{conversation ? (conversation.user.profile.username || conversation.user.profile.email || '用户 ' + conversation.user.id) : '会话 #' + task.conversation_id}</strong>
                            <Badge tone={active ? 'warning' : task.status === 'ready' ? 'success' : task.status === 'failed' ? 'danger' : 'neutral'}>{statusText}</Badge>
                            <span className="text-xs text-[var(--a-fg-muted)]">{modeText} · {task.actor_name || task.actor || '管理员'}</span>
                          </div>
                          <p className="text-xs text-[var(--a-fg-muted)]">
                            {new Date(task.created_at).toLocaleString('zh-CN', { hour12: false })}{task.error_detail ? ' · ' + task.error_detail : ''}
                          </p>
                        </div>
                        {active && principal?.id === task.actor_id && (
                          <Button size="xs" variant="dangerSoft" onClick={() => task.conversation_id && void cancelAssistTask(task.conversation_id, task.id)}>取消</Button>
                        )}
                        {!active && conversation && (
                          <Button size="xs" variant="secondary" onClick={() => { void openConversation(conversation); setAssistTasksOpen(false); }}>打开会话</Button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </DialogBody>
            <DialogFooter>
              <Button variant="ghost" onClick={() => setAssistTasksOpen(false)}>关闭</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Dialog open={assistModalOpen} onOpenChange={(open) => { if (!assistSubmitting) setAssistModalOpen(open); }}>
          <DialogContent
            size="lg"
            hideClose={assistSubmitting}
            onInteractOutside={(e) => { if (assistSubmitting) e.preventDefault(); }}
            onEscapeKeyDown={(e) => { if (assistSubmitting) e.preventDefault(); }}
          >
            <DialogHeader>
              <DialogTitle>
                {({ polish: '润色当前回复', rewrite: '按要求改写回复', custom: '自定义 AI 辅助', reply: '生成回复', supplement: '补充回复', target: '定向回复' } as Record<string, string>)[assistModalMode]}
              </DialogTitle>
            </DialogHeader>
            <DialogBody className="space-y-3">
              <p className="text-sm text-[var(--a-fg-muted)]">生成内容仅填入你的回复编辑区，不会自动发送，也不会改变当前会话的人工归属。</p>
              <div>
                <FieldLabel htmlFor="cs-assist-input" required={assistModalMode !== 'custom'}>
                  {assistModalMode === 'custom' ? '参考输入（可选，默认带入当前回复）' : '需要处理的回复内容'}
                </FieldLabel>
                <Textarea
                  id="cs-assist-input"
                  value={assistInputText}
                  onChange={(e) => setAssistInputText(e.target.value)}
                  rows={5}
                  required={assistModalMode !== 'custom'}
                  maxLength={12000}
                  disabled={assistSubmitting}
                />
              </div>
              <div>
                <FieldLabel htmlFor="cs-assist-instruction" required>
                  {assistModalMode === 'custom' ? '生成要求（如：解释退款到账时间，语气耐心）' : '润色 / 改写要求（如：更简洁，保留金额与时效）'}
                </FieldLabel>
                <Textarea
                  id="cs-assist-instruction"
                  value={assistInstruction}
                  onChange={(e) => setAssistInstruction(e.target.value)}
                  rows={3}
                  required
                  maxLength={1000}
                  disabled={assistSubmitting}
                />
              </div>
            </DialogBody>
            <DialogFooter>
              <Button variant="ghost" disabled={assistSubmitting} onClick={() => setAssistModalOpen(false)}>取消</Button>
              <Button variant="primary" loading={assistSubmitting} onClick={() => void submitAssistComposer()}>提交生成</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <UserPasswordResetDialog
          user={passwordResetOpen && selected ? { id: selected.user.id, email: selected.user.profile.email, username: selected.user.profile.username } : null}
          canReset={canResetUserPassword}
          onClose={() => setPasswordResetOpen(false)}
        />
      </div>
    </TooltipProvider>
  );
};

export default CustomerServicePage;
