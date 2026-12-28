import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Button,
  Card,
  Checkbox,
  CardBody,
  Chip,
  Dropdown,
  DropdownTrigger,
  DropdownMenu,
  DropdownItem,
  Input,
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader,
  Pagination,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Select,
  SelectItem,
  Spinner,
  Tooltip,
  Textarea,
} from '@heroui/react';
import { ArrowLeft, Bell, BellOff, Bot, CircleDollarSign, Clock3, Copy, Flag, Gauge, Headphones, KeyRound, ListChecks, ListTodo, MoreHorizontal, Pin, Plus, RefreshCw, RotateCcw, Search, Send, ShieldCheck, SlidersHorizontal, Sparkles, Square, StickyNote, UserRound, Volume2, VolumeX, X, Zap } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import adminApiService from '../../services/adminApi';
import UserPasswordResetModal from '../../components/admin/UserPasswordResetModal';
import type { AdminCsConversation } from '../../types/admin';
import type { AssistMode, CsAssistTask } from '../../types/csAssist';
import type { ChatAttachment, ChatAttachmentConfig, ChatMessage } from '../../components/chat/types';
import { newClientMessageId } from '../../components/chat/types';
import ChatMessageList from '../../components/chat/ChatMessageList';
import ChatComposer from '../../components/chat/ChatComposer';
import { IdentityAvatar } from '../../components/identity/IdentityAvatar';
import { formatBytes } from '../../components/chat/attachmentCache';
import { useCustomerService } from '../../contexts/CustomerServiceContext';
import { useWhiteLabel } from '../../contexts/WhiteLabelContext';
import { showToast } from '../../components/Toast';
import { useAdminAuth } from '../../contexts/AdminAuthContext';
import CustomerServiceUserInfo from './CustomerServiceUserInfo';
import { csReasonText } from '../../utils/csReasonText';
import CustomerServiceContextPanel, { PaymentCardPrefill } from './CustomerServiceContextPanel';

import { paymentMethodLabel } from '../../components/PaymentMethodSelector';
import { CsAiManagementPanel } from './CsAiManagementPanel';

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
const dataUrlFor = (file: File): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('读取附件失败'));
    reader.readAsDataURL(file);
  });
const AttachmentSummary: React.FC<{ attachment: ChatAttachment }> = ({ attachment }) => (
  <span className="text-xs text-default-500">
    附件：{attachment.name}（{formatBytes(attachment.bytes)}）
  </span>
);

const SOUND_STORAGE_KEY = 'cs_workstation_sound';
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
  const { payment_methods: paymentMethods } = useWhiteLabel();
  const { can, principal } = useAdminAuth();
  const navigate = useNavigate();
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
  const assistActiveRef = useRef(false);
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
  const notificationPermissionRef = useRef(notificationPermission);
  notificationPermissionRef.current = notificationPermission;
  const soundEnabledRef = useRef(soundEnabled);
  soundEnabledRef.current = soundEnabled;
  activeConversationId.current = selected?.id ?? null;
  const pageSize = 20;
  const loadList = useCallback(
    async (silent = false) => {
      if (silent && (document.hidden || !document.hasFocus())) return;
      const requestKey = `${page}:${filter}:${groupId}:${productId}:${query.trim()}`;
      const now = Date.now();
      if (silent && lastListRequest.current.key === requestKey && now - lastListRequest.current.at < 250) return;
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
            hasNewCustomerMessage = true;
            if (notificationPermissionRef.current === 'granted') {
              const displayName = item.user.profile.username || item.user.profile.email || `用户 ${item.user.id}`;
              const notification = new Notification(`在线客服新消息 · ${displayName}`, {
                body: item.last_message_preview || '用户发来了一条新消息',
                icon: '/logo192.png',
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
        setSelected((current) => {
          if (!current) return null;
          const refreshed = nextRows.find((item) => item.id === current.id);
          return refreshed ? { ...current, ...refreshed, reply_diagnosis: refreshed.reply_diagnosis ?? null } : current;
        });
      } catch (error) {
        if (requestId === listRequestId.current && !silent) {
          showToast(error instanceof Error ? error.message : '获取客服会话失败', 'error');
        }
      } finally {
        if (requestId === listRequestId.current && !silent) setListLoading(false);
      }
    },
    [filter, groupId, productId, page, query]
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
    if (!selected || !mobileChat || document.hidden || !document.hasFocus()) return;
    const conversationId = selected.id;
    const requestId = ++refreshRequestId.current;
    const afterId = messages.length ? messages[messages.length - 1].id : undefined;
    try {
      const result = await adminApiService.getCsMessages({ conversation_id: conversationId, after_id: afterId, limit: 50 });
      if (requestId !== refreshRequestId.current || activeConversationId.current !== conversationId) return;
      // 系统消息（如卡片到账通知）意味着既有消息状态变化：整页静默重拉刷新卡片。
      if (afterId && result.messages.some((message) => message.role === 'system')) {
        const fresh = await adminApiService.getCsMessages({ conversation_id: conversationId, limit: 50 });
        if (requestId !== refreshRequestId.current || activeConversationId.current !== conversationId) return;
        const hadOlder = messagesRef.current.length > fresh.messages.length;
        setMessages((current) => {
          const known = new Set(fresh.messages.map((message) => message.id));
          return [...current.filter((message) => !known.has(message.id)), ...fresh.messages];
        });
        if (!hadOlder) setHasMoreMessages(fresh.has_more);
        result.messages = fresh.messages;
        result.conversation = fresh.conversation;
      } else {
        setMessages((current) => {
          if (!afterId) return result.messages;
          const known = new Set(current.map((message) => message.id));
          return [...current, ...result.messages.filter((message) => !known.has(message.id))];
        });
      }
      const hasIncoming = result.messages.some((message) => message.role === 'user');
      const latestDelivered = result.messages[result.messages.length - 1];
      let remainingUnread = result.conversation.admin_unread;
      if (latestDelivered && (hasIncoming || remainingUnread > 0)) {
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
  }, [messages, mobileChat, selected]);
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
  const runListMenuAction = (action: 'open' | 'pin' | 'group' | 'read' | 'refresh') => {
    const menu = listMenu;
    setListMenu(null);
    if (!menu) return;
    const conversation = menu.conversation;
    if (action === 'open') void openConversation(conversation);
    else if (action === 'pin') void updateConversationFor(conversation, { is_pinned: !conversation.is_pinned });
    else if (action === 'group') void updateConversationFor(conversation, { group_id: conversation.group_id === 'supervisor' ? 'general' : 'supervisor' });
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
    void import('../../services/csProductApi').then(({ default: api }) => api.list())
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
      if (document.hidden || !document.hasFocus()) return;
      const now = Date.now();
      if (now - activeRefreshAt.current < 250) return;
      activeRefreshAt.current = now;
      void loadList(true);
      void refreshMessages();
    };
    const listTimer = window.setInterval(() => void loadList(true), 10_000);
    const messageTimer = window.setInterval(() => void refreshMessages(), 10_000);
    document.addEventListener('visibilitychange', refreshActivePage);
    window.addEventListener('focus', refreshActivePage);
    return () => {
      window.clearInterval(listTimer);
      window.clearInterval(messageTimer);
      document.removeEventListener('visibilitychange', refreshActivePage);
      window.removeEventListener('focus', refreshActivePage);
    };
  }, [loadList, refreshMessages]);
  useEffect(() => {
    const loadAdminConfig = async () => {
      try {
        const runtimeConfig = await adminApiService.getCsRuntimeConfig();
        if (Array.isArray(runtimeConfig.quick_replies)) {
          setQuickReplies(runtimeConfig.quick_replies.filter((item) => item.enabled !== false));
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
  const openAssistComposer = (mode: AssistMode) => {
    setAssistModalMode(mode); setAssistInputText(replyRef.current); setAssistInstruction(''); setAssistModalOpen(true);
  };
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
    let cancelled = false; let timer: number | undefined;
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
    if (assistPolling) timer = window.setInterval(() => { if (!document.hidden) void poll(); }, 2000);
    return () => { cancelled = true; if (timer) window.clearInterval(timer); };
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
        const dataBase64 = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || '').split(',')[1] || '');
          reader.onerror = reject;
          reader.readAsDataURL(file);
        });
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
      data_base64: await dataUrlFor(file),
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
    <div className="flex h-dvh min-h-[520px] flex-col overflow-hidden bg-background">
      <header className="flex shrink-0 items-center gap-3 border-b border-divider bg-content1 px-3 py-2 sm:px-4">
        <Button size="sm" variant="light" startContent={<ArrowLeft className="h-4 w-4" />} onPress={() => navigate('/star-admin')}>
          返回后台
        </Button>
        <Select
          size="sm"
          aria-label="切换客服产品"
          className="w-44 shrink-0"
          labelPlacement="outside-left"
          selectedKeys={[productId]}
          onSelectionChange={(keys) => {
            const value = String(Array.from(keys)[0] || '0');
            setProductId(value);
            try { window.localStorage.setItem('cs_product_filter', value); } catch { /* 忽略隐私模式 */ }
            setRows([]); setTotal(0); setPage(1); setBatchSelection(new Set());
          }}
        >
          {[
            <SelectItem key="0">默认产品</SelectItem>,
            ...products.map((product) => <SelectItem key={String(product.id)}>{product.name}</SelectItem>),
            <SelectItem key="all">全部产品</SelectItem>,
          ]}
        </Select>
        {canViewKnowledge && <Button size="sm" variant="flat" startContent={<ShieldCheck className="h-4 w-4" />} onPress={() => { setKnowledgeMessageId(null); setAiManagementOpen(value => !value); }}>{canManageAi ? 'AI 管理' : '知识管理'}</Button>}
        <Popover placement="bottom-start" showArrow>
          <PopoverTrigger>
            <Button size="sm" variant="flat" startContent={<ListTodo className="h-4 w-4" />}>
              待办{todos && todos.todo_count > 0 ? `（${todos.todo_count}）` : ''}
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-80 p-3">
            <div className="space-y-2">
              <div className="flex gap-1.5">
                <Input
                  size="sm"
                  aria-label="新增待办"
                  placeholder="记一笔（如：用户反馈支付页白屏）"
                  value={todoTitle}
                  onValueChange={setTodoTitle}
                  onKeyDown={(event) => { if (event.key === 'Enter') void addTodo(); }}
                />
                <Button size="sm" color="primary" isDisabled={!todoTitle.trim() || todoBusy} isLoading={todoBusy} onPress={() => void addTodo()}>记</Button>
              </div>
              <div className="max-h-64 space-y-0.5 overflow-y-auto">
                {(todos?.items || []).map((item) => (
                  <div key={String(item.id)} className="flex items-start gap-2 rounded px-1 py-1 hover:bg-default-100">
                    <Checkbox size="sm" aria-label={Boolean(item.done) ? '重开待办' : '完成待办'} isSelected={Boolean(item.done)} isDisabled={todoBusy} onValueChange={() => void toggleTodo(item)} />
                    <div className="min-w-0 flex-1">
                      <p className={`truncate text-sm ${item.done ? 'text-default-400 line-through' : ''}`}>{String(item.title)}</p>
                      {!!item.note && <p className="truncate text-xs text-default-400">{String(item.note)}</p>}
                    </div>
                    <span className="shrink-0 text-[10px] text-default-400">{String(item.created_by || '')}</span>
                  </div>
                ))}
                {todos && todos.items.length === 0 && <p className="py-3 text-center text-xs text-default-400">没有待办，用户反馈的 bug、待跟进的事都可以记在这里，全客服可见</p>}
              </div>
            </div>
          </PopoverContent>
        </Popover>
        <div className="flex min-w-0 items-center gap-2">
          <Headphones className="h-5 w-5 shrink-0 text-primary" />
          <h1 className="truncate text-base font-bold">客服工作台</h1>
        </div>
        <div className="ml-auto flex items-center gap-1">
          <Tooltip content={soundEnabled ? '新消息提示音已开启，点击关闭' : '新消息提示音已关闭，点击开启'}>
            <Button isIconOnly size="sm" variant="light" aria-label="切换提示音" color={soundEnabled ? 'success' : 'default'} onPress={toggleSound}>
              {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
            </Button>
          </Tooltip>
          {notificationPermission !== 'unsupported' && (
            <Tooltip content={notificationLabel}>
              <Button isIconOnly size="sm" variant="light" aria-label={notificationLabel} color={notificationPermission === 'granted' ? 'success' : 'default'} isDisabled={notificationPermission === 'granted'} onPress={() => void requestBrowserNotificationPermission()}>
                {notificationPermission === 'denied' ? <BellOff className="h-4 w-4" /> : <Bell className="h-4 w-4" />}
              </Button>
            </Tooltip>
          )}
        </div>
      </header>
      {aiManagementOpen && canViewKnowledge && <div className="min-h-0 flex-1 overflow-y-auto border-b border-divider bg-content1 p-3"><CsAiManagementPanel selectedConversationIds={Array.from(batchSelection)} selectedProductId={productId === 'all' ? undefined : Number(productId)} knowledgeMessageId={knowledgeMessageId} onOpenConversation={(id) => { void adminApiService.getCsConversation(id).then((conversation) => { setAiManagementOpen(false); void openConversation(conversation); }).catch((error) => showToast(error instanceof Error ? error.message : '无法打开来源会话', 'error')); }} onClose={() => setAiManagementOpen(false)} /></div>}
      <div className={`${aiManagementOpen ? 'hidden' : 'grid'} min-h-0 flex-1 grid-cols-1 gap-3 overflow-hidden p-3 lg:grid-cols-[340px_minmax(0,1fr)] lg:p-4 xl:grid-cols-[340px_minmax(0,1fr)_320px]`}>
        <Card className={`${mobileChat ? 'hidden lg:block' : 'block'} min-h-0 overflow-hidden`}>
          <CardBody className="flex h-full min-h-0 flex-col gap-3 overflow-hidden p-3">
            <div className="flex shrink-0 items-center gap-1 overflow-x-auto pb-0.5">
              {FILTERS.map(([key, label]) => (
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
                  className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-1 text-xs ${filter === key ? 'bg-primary text-white' : 'bg-default-100 text-default-600'}`}
                >
                  {label}
                </button>
              ))}
              <span className="mx-0.5 h-4 w-px shrink-0 bg-default-200" />
              <Select
                size="sm"
                aria-label="客服分组"
                className="w-28 shrink-0"
                selectedKeys={[groupId]}
                onSelectionChange={(keys) => {
                  setGroupId(String(Array.from(keys)[0]));
                  setRows([]);
                  setTotal(0);
                  setPage(1);
                }}
              >
                {[
                  <SelectItem key="all">全部分组</SelectItem>,
                  ...groups.map((group) => <SelectItem key={group.id}>{group.name}</SelectItem>),
                ]}
              </Select>
              <Tooltip content="刷新会话">
                <Button isIconOnly size="sm" variant="light" aria-label="刷新会话" isLoading={listLoading} onPress={() => void loadList()}><RefreshCw className="h-4 w-4" /></Button>
              </Tooltip>
            </div>
            <Button
              size="sm" variant="flat" color="secondary" className="justify-start cs-task-center-trigger"
              startContent={<ListChecks className="h-4 w-4" />}
              onPress={() => { setAssistTasksOpen(true); void adminApiService.getCsAssistTasks().then(r => setAssistTasks([...(r.active || []), ...(r.recent || [])])).catch(() => undefined); }}
            >
              AI 助手任务{activeTaskCount > 0 ? ` · 运行中 ${activeTaskCount}` : ''}
            </Button>
            <Input
              value={query}
              onValueChange={(value) => {
                setQuery(value);
                setPage(1);
                setBatchSelection(new Set());
              }}
              placeholder="搜索用户或消息"
              startContent={<Search className="h-4 w-4" />}
            />
            {canBatchSend && <div className="flex items-center justify-between gap-2">
              <Checkbox
                size="sm"
                isSelected={rows.length > 0 && batchSelection.size === rows.length}
                isIndeterminate={batchSelection.size > 0 && batchSelection.size < rows.length}
                onValueChange={(checked) => setBatchSelection(checked ? new Set(rows.map((item) => item.id)) : new Set())}
              >
                全选
              </Checkbox>
              <Button
                size="sm"
                color="primary"
                variant="flat"
                startContent={<Send className="h-4 w-4" />}
                isDisabled={batchSelection.size < 2}
                onPress={openBatchReply}
              >
                批量回复{batchSelection.size ? `（${batchSelection.size}）` : ''}
              </Button>
            </div>}
            <div className="min-h-0 flex-1 overflow-y-auto">
              {listLoading && !rows.length ? (
                <div className="flex justify-center py-10">
                  <Spinner label="加载中" />
                </div>
              ) : rows.length ? (
                rows.map((item) => (
                  <div
                    key={item.id}
                    className="mb-0.5 flex items-center gap-1"
                    onContextMenu={(event) => {
                      event.preventDefault();
                      setListMenu({ x: event.clientX, y: event.clientY, conversation: item });
                    }}
                  >
                    {canBatchSend && <Checkbox
                      size="sm"
                      aria-label={`选择会话 ${item.user.profile.username || item.user.profile.email || item.user.id}`}
                      isSelected={batchSelection.has(item.id)}
                      onValueChange={(checked) => setBatchSelection((current) => {
                        const next = new Set(current);
                        if (checked) next.add(item.id);
                        else next.delete(item.id);
                        return next;
                      })}
                    />}
                    <Button
                      variant={selected?.id === item.id ? 'flat' : 'light'}
                      color={selected?.id === item.id ? 'primary' : 'default'}
                      className={`h-auto min-w-0 flex-1 justify-start px-2.5 py-1.5 text-left ${item.is_pinned && selected?.id !== item.id ? 'bg-default-100' : ''}`}
                      onPress={() => void openConversation(item)}
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-2">
                        <IdentityAvatar userId={item.user.id} name={item.user.profile.username || item.user.profile.email || undefined} size={30} />
                        <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span
                            className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                              item.admin_unread > 0
                                ? 'bg-danger'
                                : ['resolved', 'closed'].includes(item.status)
                                  ? 'bg-default-300'
                                  : 'bg-success-300'
                            }`}
                            aria-label={item.admin_unread > 0 ? `有 ${item.admin_unread} 条未读消息` : '已读'}
                          />
                          <span className="min-w-0 flex-1 truncate text-sm font-medium">
                            {item.user.profile.username || item.user.profile.email || `用户 ${item.user.id}`}
                          </span>
                          {productId === 'all' && <Chip size="sm" variant="flat" className="shrink-0">{productName(item.product_id)}</Chip>}
                          {item.admin_unread > 0 && (
                            <span className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-danger px-1 text-[11px] font-semibold text-white">
                              {item.admin_unread > 99 ? '99+' : item.admin_unread}
                            </span>
                          )}
                          {item.assist && ['queued','context','generating','validating'].includes(item.assist.status) && <span className="cs-row-assist is-running">AI 生成中</span>}
                          {item.assist?.status === 'ready' && item.assist.draft_id && <span className="cs-row-assist is-ready">草稿就绪</span>}
                          {item.assist?.status === 'failed' && <span className="cs-row-assist is-failed">生成失败</span>}
                          {item.is_pinned && <Pin className="h-3.5 w-3.5 shrink-0 text-warning" aria-label="已置顶" />}
                          {item.group_id === 'supervisor' && <Tooltip content="主管待处理"><span className="shrink-0 text-secondary" aria-label="主管待处理"><Flag className="h-3.5 w-3.5" /></span></Tooltip>}
                          <span className="shrink-0 text-xs text-default-500">{relativeTime(item.last_message_at)}</span>
                        </div>
                        <div className="mt-0.5 flex items-center gap-2 text-xs text-default-500">
                          {(item.admin_unread > 0 || ['resolved', 'closed'].includes(item.status)) && (
                            <span className="shrink-0">{item.admin_unread > 0 ? '未读' : '已完成'}</span>
                          )}
                          <span className="truncate">{item.last_message_preview || '暂无消息'}</span>
                        </div>
                        <div className={`mt-0.5 truncate text-xs ${item.user.billing.has_entitlement ? 'text-success' : 'text-default-400'}`}>
                          {item.user.billing.has_entitlement ? item.user.billing.entitlements.map((entitlement) => `${entitlement.name}${entitlement.source === 'team' ? '（团队）' : ''}`).join(' · ') : '暂无有效权益'}
                        </div>
                        </div>
                      </div>
                    </Button>
                  </div>
                ))
              ) : (
                <div className="py-10 text-center text-sm text-default-500">暂无会话</div>
              )}
            </div>
            {pages > 1 && <Pagination page={page} total={pages} size="sm" onChange={(nextPage) => { setBatchSelection(new Set()); setPage(nextPage); }} className="justify-center" />}
          </CardBody>
        </Card>
        <Card className={`${mobileChat ? 'block' : 'hidden lg:block'} min-h-0 min-w-0 overflow-hidden`}>
          <CardBody className="flex h-full min-h-0 flex-col gap-2 overflow-hidden p-3">
            {selected ? (
              <>
                <div className="flex shrink-0 items-center gap-2 border-b border-divider pb-2">
                  <Button isIconOnly className="lg:hidden" size="sm" variant="light" aria-label="返回会话列表" onPress={() => setMobileChat(false)}><ArrowLeft className="h-4 w-4" /></Button>
                  <IdentityAvatar userId={selected.user.id} name={selected.user.profile.username || selected.user.profile.email || undefined} size={32} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 text-sm font-semibold">
                      <span className="truncate">{selected.user.profile.username || selected.user.profile.email || '用户'}</span>
                      {productId === 'all' && <Chip size="sm" variant="flat" className="shrink-0">{productName(selected.product_id)}</Chip>}
                      {selected.is_pinned && <Pin className="h-3 w-3 shrink-0 text-warning" aria-label="已置顶" />}
                      {selected.group_id === 'supervisor' && <Tooltip content="主管待处理"><span className="shrink-0 text-secondary" aria-label="主管待处理"><Flag className="h-3 w-3" /></span></Tooltip>}
                    </div>
                    <div className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs text-default-400">
                      {latestAdminMessageId !== null && <span className="shrink-0">{customerReadLatestReply ? '客户已读' : '客户未读'}</span>}
                      <span className="truncate">{selected.user.billing.has_entitlement ? selected.user.billing.entitlements.map((item) => item.name).join(' · ') : '暂无有效权益'}</span>
                    </div>
                  </div>
                  <Tooltip content={selected.user.profile.remarks ? `用户备注：${selected.user.profile.remarks}` : '添加用户备注'}>
                    <Button isIconOnly size="sm" variant="light" aria-label="用户备注" color={selected.user.profile.remarks ? 'primary' : 'default'} onPress={openRemark}><StickyNote className="h-4 w-4" /></Button>
                  </Tooltip>
                  <Tooltip content="刷新聊天记录"><Button isIconOnly size="sm" variant="light" aria-label="刷新聊天记录" isLoading={messagesReloading} onPress={() => void reloadMessages()}><RefreshCw className="h-4 w-4" /></Button></Tooltip>
                  <Button size="sm" variant="light" className="shrink-0 min-w-0 px-2" startContent={<UserRound className="h-4 w-4" />} onPress={() => setUserInfoConversationId(selected.id)}>用户信息</Button>
                  <Dropdown placement="bottom-end">
                    <DropdownTrigger><Button isIconOnly size="sm" variant="light" aria-label="更多会话操作"><MoreHorizontal className="h-5 w-5" /></Button></DropdownTrigger>
                    <DropdownMenu aria-label="会话操作">
                      <DropdownItem key="pin" isDisabled={!canManageConversation || conversationSaving} startContent={<Pin className="h-4 w-4" />} onPress={() => void updateConversation({ is_pinned: !selected.is_pinned })}>{selected.is_pinned ? '取消置顶' : '置顶对话'}</DropdownItem>
                      <DropdownItem key="group" isDisabled={!canManageConversation || conversationSaving} onPress={() => void updateConversation({ group_id: selected.group_id === 'supervisor' ? 'general' : 'supervisor' })}>{selected.group_id === 'supervisor' ? '移至普通跟进' : '转交主管待处理'}</DropdownItem>
                      <DropdownItem key="unban" isDisabled={!canUnbanUser || userActionLoading || selected.user.profile.status === 1} startContent={<ShieldCheck className="h-4 w-4" />} onPress={() => void runUserAction('unban')}>{selected.user.profile.status === 1 ? '账号正常' : '解封账号'}</DropdownItem>
                      <DropdownItem key="limit" isDisabled={!canClearUserLimit || userActionLoading} startContent={<Gauge className="h-4 w-4" />} onPress={() => void runUserAction('clear_limit')}>解除当前限速</DropdownItem>
                      <DropdownItem key="limit_all" isDisabled={!canClearUserLimit || userActionLoading} startContent={<Zap className="h-4 w-4" />} onPress={() => void runUserAction('clear_limit_all')}>一键解除限速+解封+加白</DropdownItem>
                      <DropdownItem key="reset_password" isDisabled={!canResetUserPassword || userActionLoading} startContent={<KeyRound className="h-4 w-4" />} onPress={() => setPasswordResetOpen(true)}>重置登录密码</DropdownItem>
                      <DropdownItem key="refresh" startContent={<RefreshCw className="h-4 w-4" />} onPress={() => { void loadList(); void refreshMessages(); }}>刷新会话</DropdownItem>
                      <DropdownItem key="notifications" isDisabled={notificationPermission === 'unsupported' || notificationPermission === 'granted'} startContent={<Bell className="h-4 w-4" />} onPress={() => void requestBrowserNotificationPermission()}>{notificationLabel}</DropdownItem>
                    </DropdownMenu>
                  </Dropdown>
                </div>
                {messages
                  .flatMap((message) => message.attachments)
                  .slice(-1)
                  .map((attachment) => (
                    <AttachmentSummary key={attachment.id} attachment={attachment} />
                  ))}
                <div className="min-h-0 flex-1 overflow-hidden">
                  <ChatMessageList messages={messages.filter((message) => message.content_type !== 'ai_draft')} conversationKey={selected.id} selfRole="admin" loading={messageLoading} emptyText="暂无消息" scope="admin" hasMore={hasMoreMessages} loadingMore={loadingMoreMessages} onLoadMore={() => void loadMoreMessages()} userLastReadMessageId={selected.user_last_read_message_id} recallWindowMinutes={canRecall ? recallWindowMinutes : undefined} onRecall={canRecall ? setRecallTarget : undefined} onInspectKnowledge={canViewKnowledge ? inspectKnowledge : undefined} />
                </div>
                {canAssist && !selectedAssistActive && (
                  <div className="mb-2 flex flex-wrap items-center justify-end gap-2 cs-assist-actions">
                    <Tooltip content={selected.last_message_role === 'user' ? 'AI 根据当前会话生成可编辑草稿，不会自动发送' : '结合已有回复生成补充草稿，不会改变人工接管'}>
                      <span>
                        <Button size="sm" variant="flat" color="secondary" isLoading={assistSubmitting}
                          isDisabled={selected.status === 'closed' || assistSubmitting}
                          startContent={!assistSubmitting ? <Sparkles className="h-3.5 w-3.5" /> : undefined}
                          onPress={() => void generateReplyNow(selected.last_message_role === 'user' ? 'reply' : 'supplement')}
                        >{selected.last_message_role === 'user' ? 'AI 生成回复' : 'AI 补充回复'}</Button>
                      </span>
                    </Tooltip>
                    <Dropdown placement="bottom-end">
                      <DropdownTrigger><Button size="sm" variant="light" isDisabled={assistSubmitting} startContent={<SlidersHorizontal className="h-3.5 w-3.5" />}>更多</Button></DropdownTrigger>
                      <DropdownMenu aria-label="AI 辅助方式">
                        <DropdownItem key="supplement" isDisabled={!selected.last_message_role} startContent={<Bot className="h-3.5 w-3.5" />} onPress={() => void generateReplyNow('supplement')}>生成补充回复</DropdownItem>
                        <DropdownItem key="polish" startContent={<Sparkles className="h-3.5 w-3.5" />} onPress={() => openAssistComposer('polish')}>润色当前输入</DropdownItem>
                        <DropdownItem key="rewrite" startContent={<SlidersHorizontal className="h-3.5 w-3.5" />} onPress={() => openAssistComposer('rewrite')}>按要求改写</DropdownItem>
                        <DropdownItem key="custom" startContent={<Plus className="h-3.5 w-3.5" />} onPress={() => openAssistComposer('custom')}>自定义生成要求</DropdownItem>
                      </DropdownMenu>
                    </Dropdown>
                  </div>
                )}
                {selectedAssistActive && selectedAssist && (() => {
                  const stage = selectedAssist.stage || selectedAssist.status || 'queued';
                  const stageOrder = ['queued','context','generating','validating','ready'];
                  const idx = Math.max(0, stageOrder.indexOf(stage));
                  const label: Record<string,string> = { queued:'等待 AI 处理', context:'整理会话与商品资料', generating:'AI 正在生成回复', validating:'核验输出安全性', ready:'草稿即将就绪' };
                  const began = selectedAssist.started_at || selectedAssist.created_at;
                  const elapsed = began ? Math.max(0, Math.round((assistNow - new Date(began).getTime()) / 1000)) : 0;
                  const canCancel = principal?.id === selectedAssist.actor_id;
                  return <div className="cs-assist-progress" role="status" aria-live="polite">
                    <div className="cs-assist-progress-head"><span className="cs-assist-progress-title"><Bot className="h-4 w-4"/> {label[stage] || '正在生成'}</span><span className="cs-assist-progress-time"><Clock3 className="h-3.5 w-3.5"/> {elapsed} 秒</span></div>
                    <div className="cs-assist-steps" aria-hidden="true">{[0,1,2,3].map(step => <span key={step} className={step < idx ? 'done' : step === idx ? 'active' : ''} />)}</div>
                    <div className="cs-assist-progress-foot"><span>{canCancel ? '切换到其他会话不会中断，完成后会提示你。' : `${selectedAssist.actor_name || '其他客服'} 正在为该会话生成，请勿重复提交。`}</span>{canCancel && <Button size="sm" variant="light" startContent={<Square className="h-3 w-3"/>} onPress={() => void cancelAssistTask(selected.id, selectedAssist.id)}>取消生成</Button>}</div>
                  </div>;
                })()}
                {selectedAssist && selectedAssist.status === 'failed' && <div className="cs-assist-failed" role="alert"><X className="h-4 w-4"/><span>{selectedAssist.error_detail || 'AI 生成未完成，请重试'}</span>{canAssist && <Button size="sm" variant="flat" onPress={() => void generateReplyNow(selected.last_message_role === 'user' ? 'reply' : 'supplement')}><RotateCcw className="h-3.5 w-3.5"/>重新生成</Button>}</div>}
                {undoReply !== null && <div className="cs-undo-reply">已填充 AI 建议 <Button size="sm" variant="light" onPress={() => { setReply(undoReply); setUndoReply(null); }}>撤销替换</Button></div>}
                {aiDraft && (() => {
                  const draftState = aiDraft.state || 'pending';
                  const stateLabel = ({ pending:'待审核 AI 草稿', stale:'草稿上下文已变化', expired:'草稿已超时', rejected:'已关闭', adopted:'已发送', edited:'修改后发送' } as Record<string,string>)[draftState] || 'AI 草稿';
                  const draftNow = Date.now();
                  const expiredAt = aiDraft.expiresAt ? Date.parse(aiDraft.expiresAt) : NaN;
                  const sameAsInput = reply.trim() === aiDraft.content.trim();
                  const canRevalidate = ['stale','expired'].includes(draftState) && !draftBusy;
                  const isTerminal = ['rejected','adopted','edited'].includes(draftState);
                  const needsCheck = ['stale','expired'].includes(draftState);
                  return <div className={'cs-ai-draft-card is-' + draftState} aria-label={stateLabel}>
                    <div className="cs-ai-draft-head"><div className="cs-ai-draft-title"><Bot className="h-4 w-4"/><strong>{stateLabel}</strong>{aiDraft.source === 'assist' && <Chip size="sm" variant="flat" color="secondary">人工 AI 助手</Chip>}{typeof aiDraft.confidence === 'number' && <span className="cs-muted">置信度 {(aiDraft.confidence * 100).toFixed(0)}%</span>}</div>
                      <div className="cs-ai-draft-actions">
                        {!isTerminal && !sameAsInput && <Button size="sm" variant="flat" color="primary" isDisabled={draftBusy} onPress={() => replaceWithDraft(false)}>填入输入框</Button>}
                        {!isTerminal && reply.trim() && !sameAsInput && draftState === 'pending' && <Button size="sm" variant="light" onPress={() => replaceWithDraft(true)}>追加到末尾</Button>}
                        {!isTerminal && canSend && <Button size="sm" color="primary" isLoading={draftBusy} isDisabled={assistIsActive(selected.assist)} onPress={() => void sendDraftDirect()}>{needsCheck ? '核验并发送' : '直接发送'}</Button>}
                        {canRevalidate && <Tooltip content="重新核验只检查草稿对应消息、商品和当前会话上下文是否仍一致；通过后可编辑或发送，不会重新调用 AI 生成。"><Button size="sm" variant="flat" color="warning" startContent={<ShieldCheck className="h-3.5 w-3.5"/>} isLoading={draftBusy} onPress={() => void revalidateDraft()}>重新核验</Button></Tooltip>}
                        {!isTerminal && canAssist && <Button size="sm" variant="flat" startContent={<RotateCcw className="h-3.5 w-3.5"/>} isDisabled={draftBusy || selectedAssistActive} onPress={() => void generateReplyNow('reply')}>重新生成</Button>}
                        {!isTerminal && <Button size="sm" variant="light" startContent={<Copy className="h-3.5 w-3.5"/>} onPress={() => { void navigator.clipboard?.writeText(aiDraft.content).then(() => showToast('已复制 AI 建议', 'success')).catch(() => showToast('复制失败，请手动选择内容', 'warning')); }}>复制</Button>}
                        {!isTerminal && canManageConversation && <Button size="sm" variant="flat" color="danger" startContent={<X className="h-3.5 w-3.5"/>} isDisabled={draftBusy} onPress={() => void discardAiDraft()}>关闭</Button>}
                      </div>
                    </div>
                    {!isTerminal && <p className="cs-muted">草稿可先填入输入框再修改；「重新核验」仅核对草稿依据是否仍有效，不会重新生成内容，「关闭」会把草稿标记为已关闭。</p>}
                    {aiDraft.reason && <p className="cs-ai-draft-reason">{csReasonText(aiDraft.reason)}</p>}
                    {aiDraft.contextStale && <p className="cs-ai-draft-warning">生成期间会话有新消息，建议重新生成后再发送。</p>}
                    {draftState === 'pending' && Number.isFinite(expiredAt) && <p className="cs-muted">审核有效期至 {new Date(expiredAt).toLocaleTimeString('zh-CN', { hour:'2-digit', minute:'2-digit', hour12:false })}（{Math.max(0, Math.round((expiredAt - draftNow)/60000))} 分钟内）；超时后可重新核验，不会自动发送。</p>}
                    {draftState === 'stale' && <p className="cs-ai-draft-warning">上下文已变化或已超时，仍可查看、填入输入框或点击「重新核验」检查；核验通过后才能编辑发送，不会自动发送。</p>}
                    {draftState === 'expired' && <p className="cs-ai-draft-warning">草稿已超过审核时限，内容仍保留。可点击「重新核验」检查后编辑或发送。</p>}
                    {aiDraft.originalText && <p className="cs-muted">改写前输入：{aiDraft.originalText.slice(0, 300)}{aiDraft.originalText.length > 300 ? '…' : ''}</p>}
                    <pre className="cs-ai-draft-content" tabIndex={0}>{aiDraft.content}</pre>
                    {sameAsInput && draftState === 'pending' && reply.trim() && <p className="cs-muted">该建议已填入输入框，可直接修改；若你手动改过，可再次点击「填入输入框」恢复建议原文。</p>}
                    {draftHistory.length > 1 && <details className="cs-draft-history"><summary>查看历史版本（{draftHistory.length}）</summary>
                      <div className="cs-draft-history-list">{draftHistory.map((d, i) => <details key={d.id} className="cs-draft-history-item"><summary><span>{new Date(d.createdAt || Date.now()).toLocaleString('zh-CN', { hour12:false })}</span><span>{(d.source === 'assist' ? '人工助手' : '自动接待')} · {({pending:'待审核',stale:'已失效',expired:'已超时',rejected:'已关闭',adopted:'已发送',edited:'修改后发送'} as Record<string,string>)[d.state || 'pending'] || d.state}{i === 0 ? ' · 最新' : ''}</span></summary><pre>{d.content}</pre></details>)}</div>
                    </details>}
                  </div>;
                })()}
                {(canSend && composerState !== 'idle') && <div className={'cs-composer-status is-' + composerState} role="status">{composerState === 'saving' ? '正在同步未发送内容…' : composerState === 'restored' ? '已恢复你上次未发送的回复内容' : '输入暂未同步到服务端，内容仍保留在当前页面。'}</div>}
                {composerAttachmentConfig ? (
                  <ChatComposer
                    key={selected.id}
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
                    onPickQuickReply={canSend ? ((id) => void sendQuickReply(id)) : undefined}
                    onDeleteQuickReply={canManageQuickReplies ? ((id) => {
                      const target = quickReplies.find((item) => item.id === id);
                      if (target) setQuickPhraseDeleteTarget(target);
                    }) : undefined}
                    extraActions={(
                      <div className="flex flex-wrap items-center gap-2">
                        {canSendPaymentCard && (
                          <Button size="sm" variant="flat" color="warning" startContent={<CircleDollarSign className="h-4 w-4" />} onPress={() => openPaymentCard()}>
                            收款卡片
                          </Button>
                        )}
                        {canManageQuickReplies && (
                          <Button size="sm" variant="flat" startContent={<Plus className="h-4 w-4" />} onPress={openQuickPhrase}>
                            新建快捷短语
                          </Button>
                        )}
                      </div>
                    )}
                  />
                ) : (
                  <div className="text-sm text-warning">客服配置尚未加载，暂不能发送消息。</div>
                )}
              </>
            ) : (
              <div className="flex h-full flex-col items-center justify-center gap-3 text-default-500">
                <Headphones className="h-10 w-10" />
                <span>请选择左侧会话开始处理</span>
              </div>
            )}
          </CardBody>
        </Card>
        <Card className="hidden min-h-0 overflow-hidden xl:block">
          <CardBody className="flex h-full min-h-0 flex-col overflow-hidden p-3">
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
              <div className="flex h-full items-center justify-center text-sm text-default-400">选择会话后展示用户上下文</div>
            )}
          </CardBody>
        </Card>
      </div>
      <CustomerServiceUserInfo conversationId={userInfoConversationId} onClose={() => setUserInfoConversationId(null)} />
      <Modal isOpen={remarkOpen} onOpenChange={(open) => { if (!conversationSaving) setRemarkOpen(open); }} isDismissable={!conversationSaving} isKeyboardDismissDisabled={conversationSaving} size="md">
        <ModalContent>
          <ModalHeader>用户备注</ModalHeader>
          <ModalBody>
            <p className="text-xs text-default-500">仅内部可见，同一用户的所有会话共用。</p>
            <Textarea label="备注内容" autoFocus isReadOnly={!canManageConversation} isDisabled={conversationSaving} value={remarkDraft} onValueChange={setRemarkDraft} maxLength={255} minRows={3} maxRows={6} />
          </ModalBody>
          <ModalFooter>
            <Button variant="light" isDisabled={conversationSaving} onPress={() => setRemarkOpen(false)}>关闭</Button>
            {canManageConversation && <Button color="primary" isLoading={conversationSaving} isDisabled={remarkDraft === (selected?.user.profile.remarks || '')} onPress={() => void updateConversation({ user_remark: remarkDraft })}>保存备注</Button>}
          </ModalFooter>
        </ModalContent>
      </Modal>
      <Modal
        isOpen={Boolean(recallTarget)}
        onOpenChange={(open) => {
          if (!open && !recalling) setRecallTarget(null);
        }}
        size="md"
      >
        <ModalContent>
          <ModalHeader>撤回消息</ModalHeader>
          <ModalBody>
            <p className="text-sm text-default-600">
              撤回后用户将无法再看到这条消息的内容与附件，会话中会显示“客服撤回了一条消息”。撤回操作会记入审计日志，且不可撤销。
            </p>
            {recallTarget?.content && (
              <div className="rounded-medium bg-default-100 p-3 text-sm text-default-700">
                <p className="whitespace-pre-wrap break-words">{recallTarget.content}</p>
              </div>
            )}
          </ModalBody>
          <ModalFooter>
            <Button variant="light" isDisabled={recalling} onPress={() => setRecallTarget(null)}>
              取消
            </Button>
            <Button color="danger" isLoading={recalling} onPress={() => void confirmRecall()}>
              确认撤回
            </Button>
          </ModalFooter>
        </ModalContent>
      </Modal>
      <Modal
        isOpen={batchReplyOpen}
        onOpenChange={(open) => {
          if (!open && !batchSending) setBatchReplyOpen(false);
        }}
        size="lg"
      >
        <ModalContent>
          <ModalHeader>批量回复</ModalHeader>
          <ModalBody className="space-y-3">
            <p className="text-sm text-default-600">将向已选择的 {batchSelection.size} 个用户发送相同回复。发送过程为单个事务，不会只成功一部分。</p>
            {quickReplies.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {quickReplies.map((item) => (
                  <Button
                    key={item.id}
                    size="sm"
                    variant={batchQuickReplyId === item.id ? 'solid' : 'flat'}
                    color={batchQuickReplyId === item.id ? 'primary' : 'default'}
                    onPress={() => {
                      setBatchQuickReplyId(item.id);
                      setBatchReply(item.content);
                    }}
                  >
                    {item.title}
                  </Button>
                ))}
              </div>
            )}
            <Textarea
              label="回复内容"
              value={batchReply}
              onValueChange={setBatchReply}
              minRows={4}
              maxRows={10}
              maxLength={builtinConfig?.limits.max_content_length ?? 2000}
              isDisabled={batchSending}
            />
          </ModalBody>
          <ModalFooter>
            <Button variant="light" isDisabled={batchSending} onPress={() => setBatchReplyOpen(false)}>取消</Button>
            <Button
              color="primary"
              startContent={!batchSending && <Send className="h-4 w-4" />}
              isLoading={batchSending}
              isDisabled={!batchReply.trim() && !batchQuickReplyId}
              onPress={() => void confirmBatchReply()}
            >
              发送给 {batchSelection.size} 个用户
            </Button>
          </ModalFooter>
        </ModalContent>
      </Modal>
      <Modal
        isOpen={Boolean(quickPhraseDeleteTarget)}
        onOpenChange={(open) => {
          if (!open && !quickPhraseDeleting) setQuickPhraseDeleteTarget(null);
        }}
        size="md"
      >
        <ModalContent>
          <ModalHeader>删除快捷短语</ModalHeader>
          <ModalBody>
            <p className="text-sm text-default-600">确定删除“{quickPhraseDeleteTarget?.title}”吗？删除后无法恢复。</p>
            {quickPhraseDeleteTarget?.content && (
              <div className="rounded-medium bg-default-100 p-3 text-sm text-default-700">
                <p className="whitespace-pre-wrap break-words">{quickPhraseDeleteTarget.content}</p>
              </div>
            )}
          </ModalBody>
          <ModalFooter>
            <Button variant="light" isDisabled={quickPhraseDeleting} onPress={() => setQuickPhraseDeleteTarget(null)}>取消</Button>
            <Button color="danger" isLoading={quickPhraseDeleting} onPress={() => void confirmQuickPhraseDelete()}>
              确认删除
            </Button>
          </ModalFooter>
        </ModalContent>
      </Modal>
      <Modal
        isOpen={quickPhraseOpen}
        onOpenChange={(open) => {
          if (!open && !quickPhraseSaving) setQuickPhraseOpen(false);
        }}
        size="md"
      >
        <ModalContent>
          <ModalHeader>新建快捷短语</ModalHeader>
          <ModalBody className="space-y-3">
            <Input
              label="标题"
              value={quickPhraseTitle}
              onValueChange={setQuickPhraseTitle}
              maxLength={20}
              isDisabled={quickPhraseSaving}
            />
            <Input
              label="分组（可选，留空显示在最外层）"
              value={quickPhraseGroup}
              onValueChange={setQuickPhraseGroup}
              maxLength={20}
              isDisabled={quickPhraseSaving}
            />
            <Textarea
              label="内容"
              value={quickPhraseContent}
              onValueChange={setQuickPhraseContent}
              minRows={4}
              maxRows={10}
              maxLength={500}
              isDisabled={quickPhraseSaving}
            />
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
                <Button
                  size="sm"
                  variant="flat"
                  isLoading={quickPhraseUploading}
                  isDisabled={quickPhraseSaving || quickPhraseAssets.length >= 4}
                  onPress={() => quickPhraseImageInput.current?.click()}
                >
                  添加图片（可选，最多 4 张）
                </Button>
                {quickPhraseAssets.map((asset, index) => (
                  <Chip key={asset.id} onClose={() => setQuickPhraseAssets((current) => current.filter((item) => item.id !== asset.id))}>
                    图片{index + 1}
                  </Chip>
                ))}
              </div>
            </div>
          </ModalBody>
          <ModalFooter>
            <Button variant="light" isDisabled={quickPhraseSaving} onPress={() => setQuickPhraseOpen(false)}>取消</Button>
            <Button
              color="primary"
              isLoading={quickPhraseSaving}
              isDisabled={!quickPhraseTitle.trim() || !quickPhraseContent.trim()}
              onPress={() => void saveQuickPhrase()}
            >
              保存快捷短语
            </Button>
          </ModalFooter>
        </ModalContent>
      </Modal>
      <Modal isOpen={paymentCardOpen} onOpenChange={(open) => { if (!open && !paymentCardSending) setPaymentCardOpen(false); }} size="md" placement="center">
        <ModalContent>
          <ModalHeader>发送收款卡片</ModalHeader>
          <ModalBody className="gap-3">
            <p className="text-xs text-default-500">
              用户在聊天中点击卡片即可按指定方式支付；支付成功后卡片自动标记为已支付，订单记录可见，不触发任何奖励。
            </p>
            <Input label="卡片标题" value={paymentCardTitle} onValueChange={setPaymentCardTitle} maxLength={30} isDisabled={paymentCardSending} />
            <Input label="收款金额（元）" type="number" value={paymentCardAmount} onValueChange={setPaymentCardAmount} min={0.01} step={0.01} isDisabled={paymentCardSending} isRequired />
            <Select
              label="指定支付方式"
              selectedKeys={[paymentCardMethod]}
              onSelectionChange={(keys) => setPaymentCardMethod(String(Array.from(keys)[0] || paymentCardMethod))}
              isDisabled={paymentCardSending}
            >
              {paymentMethods.map((method) => (
                <SelectItem key={method}>{paymentMethodLabel(method)}</SelectItem>
              ))}
            </Select>
            <Textarea label="备注说明（可选）" value={paymentCardNote} onValueChange={setPaymentCardNote} maxLength={120} minRows={2} isDisabled={paymentCardSending} />
          </ModalBody>
          <ModalFooter>
            <Button variant="light" isDisabled={paymentCardSending} onPress={() => setPaymentCardOpen(false)}>取消</Button>
            <Button color="warning" isLoading={paymentCardSending} isDisabled={!paymentCardAmount.trim()} onPress={() => void sendPaymentCard()}>
              发送卡片
            </Button>
          </ModalFooter>
        </ModalContent>
      </Modal>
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
            className="absolute min-w-44 overflow-hidden rounded-xl border border-divider bg-content1 py-1 shadow-lg"
            style={{
              left: Math.max(8, Math.min(listMenu.x, window.innerWidth - 200)),
              top: Math.max(8, Math.min(listMenu.y, window.innerHeight - 240)),
            }}
            onClick={(event) => event.stopPropagation()}
          >
            <p className="truncate px-3 py-1.5 text-xs text-default-400">
              {listMenu.conversation.user.profile.username || listMenu.conversation.user.profile.email || `用户 ${listMenu.conversation.user.id}`}
            </p>
            <button type="button" className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm hover:bg-default-100" onClick={() => runListMenuAction('open')}>
              <Headphones className="h-4 w-4 text-default-500" /> 打开会话
            </button>
            {canManageConversation && (
              <button type="button" className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm hover:bg-default-100" onClick={() => runListMenuAction('pin')}>
                <Pin className="h-4 w-4 text-default-500" /> {listMenu.conversation.is_pinned ? '取消置顶' : '置顶对话'}
              </button>
            )}
            {canManageConversation && (
              <button type="button" className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm hover:bg-default-100" onClick={() => runListMenuAction('group')}>
                <Flag className="h-4 w-4 text-default-500" /> {listMenu.conversation.group_id === 'supervisor' ? '移至普通跟进' : '转交主管待处理'}
              </button>
            )}
            <button type="button" className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm hover:bg-default-100" onClick={() => runListMenuAction('read')}>
              <Bell className="h-4 w-4 text-default-500" /> 标记为已读
            </button>
            <button type="button" className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm hover:bg-default-100" onClick={() => runListMenuAction('refresh')}>
              <RefreshCw className="h-4 w-4 text-default-500" /> 刷新列表
            </button>
          </div>
        </div>
      )}
      <Modal isOpen={assistTasksOpen} onOpenChange={(open) => { if (!assistSubmitting) setAssistTasksOpen(open); }} size="lg" scrollBehavior="inside">
        <ModalContent>
          <ModalHeader>AI 助手任务</ModalHeader>
          <ModalBody className="space-y-3">
            <p className="text-sm text-default-600">每个会话独立执行。切换查看其他聊天不会中断；上传的草稿只会保存为待审核建议，不会自动发送。</p>
            {assistTasks.length === 0 ? <div className="admin-state-block"><ListChecks className="h-5 w-5 opacity-60"/><div><strong>暂无 AI 辅助任务</strong><p>点击会话中的「AI 生成回复」或「AI 补充回复」后会在此显示进度。</p></div></div> :
              <div className="cs-task-list">{assistTasks.slice(0, 30).map(task => {
                const conversation = rows.find(item => item.id === task.conversation_id);
                const active = ['queued','context','generating','validating'].includes(task.status);
                const statusText = ({ queued:'排队中', context:'读取上下文', generating:'生成中', validating:'安全校验', ready:'草稿就绪', failed:'生成失败', cancelled:'已取消' } as Record<string,string>)[task.status] || task.status;
                const modeText = ({ reply:'生成回复', supplement:'补充回复', polish:'润色', rewrite:'改写', target:'定向回复', custom:'自定义' } as Record<string,string>)[task.mode || 'reply'] || '生成';
                return <div className={'cs-task-row is-' + task.status} key={task.id}>
                  <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><strong>{conversation ? (conversation.user.profile.username || conversation.user.profile.email || '用户 ' + conversation.user.id) : '会话 #' + task.conversation_id}</strong><Chip size="sm" variant="flat" color={active ? 'secondary' : task.status === 'ready' ? 'success' : task.status === 'failed' ? 'danger' : 'default'}>{statusText}</Chip><span className="text-xs text-default-500">{modeText} · {task.actor_name || task.actor || '管理员'}</span></div><p className="text-xs text-default-500">{new Date(task.created_at).toLocaleString('zh-CN', { hour12:false })}{task.error_detail ? ' · ' + task.error_detail : ''}</p></div>
                  {active && principal?.id === task.actor_id && <Button size="sm" variant="light" color="danger" onPress={() => task.conversation_id && void cancelAssistTask(task.conversation_id, task.id)}>取消</Button>}
                  {!active && conversation && <Button size="sm" variant="flat" onPress={() => { void openConversation(conversation); setAssistTasksOpen(false); }}>打开会话</Button>}
                </div>;
              })}</div>}
          </ModalBody>
          <ModalFooter><Button variant="light" onPress={() => setAssistTasksOpen(false)}>关闭</Button></ModalFooter>
        </ModalContent>
      </Modal>
      <Modal isOpen={assistModalOpen} onOpenChange={(open) => { if (!assistSubmitting) setAssistModalOpen(open); }} size="lg">
        <ModalContent>
          <ModalHeader>{({ polish:'润色当前回复', rewrite:'按要求改写回复', custom:'自定义 AI 辅助', reply:'生成回复', supplement:'补充回复', target:'定向回复' } as Record<string,string>)[assistModalMode]}</ModalHeader>
          <ModalBody className="space-y-3">
            <p className="text-sm text-default-600">生成内容仅填入你的回复编辑区，不会自动发送，也不会改变当前会话的人工归属。</p>
            <Textarea label={assistModalMode === 'custom' ? '参考输入（可选，默认带入当前回复）' : '需要处理的回复内容'} value={assistInputText} onValueChange={setAssistInputText} minRows={4} maxRows={9} isRequired={assistModalMode !== 'custom'} maxLength={12000} isDisabled={assistSubmitting}/>
            <Textarea label={assistModalMode === 'custom' ? '生成要求（如：解释退款到账时间，语气耐心）' : '润色 / 改写要求（如：更简洁，保留金额与时效）'} value={assistInstruction} onValueChange={setAssistInstruction} minRows={2} maxRows={4} isRequired maxLength={1000} isDisabled={assistSubmitting}/>
          </ModalBody>
          <ModalFooter><Button variant="light" isDisabled={assistSubmitting} onPress={() => setAssistModalOpen(false)}>取消</Button><Button color="secondary" isLoading={assistSubmitting} onPress={() => void submitAssistComposer()}>提交生成</Button></ModalFooter>
        </ModalContent>
      </Modal>
      <UserPasswordResetModal
        isOpen={passwordResetOpen}
        user={selected ? { id: selected.user.id, email: selected.user.profile.email } : null}
        canReset={canResetUserPassword}
        onClose={() => setPasswordResetOpen(false)}
      />
    </div>
  );
};
export default CustomerServicePage;
