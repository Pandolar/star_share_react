export type ChatRole = 'user' | 'admin' | 'system';
export type ChatConversationStatus = 'open' | 'processing' | 'resolved' | 'closed';
export type ChatAttachmentKind = 'image' | 'document' | 'video' | 'audio';

export interface ChatAttachment {
  id: string;
  kind: ChatAttachmentKind;
  name: string;
  mime_type: string;
  bytes: number;
  width: number | null;
  height: number | null;
}

export interface ChatMessage {
  id: number;
  conversation_id: number;
  role: ChatRole;
  sender_name: string;
  content: string;
  content_type: string;
  attachments: ChatAttachment[];
  created_at: string;
  client_msg_id: string | null;
  /** 软撤回：后端不再下发正文与附件，仅保留撤回标记。 */
  is_recalled?: boolean;
  recalled_at?: string | null;
  /** 仅管理端下发，用于审计展示。 */
  recalled_by?: string | null;
  /** 撤回事件（content_type='recall'）指向的原消息 ID。 */
  related_message_id?: number | null;
  /** 组件卡片负载（content_type 为卡片类型时由后端解析下发）。 */
  card?: ChatCard;
  /** Server-approved legacy screenshot URLs, retained separately from message text. */
  legacy_image_urls?: string[];
  /** Internal-only provenance; never supplied to the customer API. */
  ai_meta?: { generated?: boolean; source?: string; confidence?: number; review?: string; reason?: string };
}

/** 撤回占位文案：前后端共用同一句，避免用户端与后台显示不一致。 */
export const CHAT_RECALL_NOTICE = '客服撤回了一条消息';
export const CHAT_RECALL_CONTENT_TYPE = 'recall';

/**
 * 组件卡片：content_type 标记卡片类型，负载由后端随消息下发为 card 字段。
 * 新增卡片类型时在 ChatCard 联合类型与 ChatCardView 中各加一支即可。
 */
export const CHAT_PAYMENT_CARD_CONTENT_TYPE = 'payment_card';

/** 收款卡片（补差价）：status 由后端按订单实时状态补齐。 */
export interface ChatSurchargeCard {
  kind: 'surcharge';
  title: string;
  amount: string;
  payment_method: string;
  note?: string;
  order_id?: string;
  status: 'unpaid' | 'pending' | 'paid' | 'failed' | 'received' | 'review' | 'refund_pending' | 'refunded';
  paid_amount?: string;
  paid_at?: string | null;
}

export type ChatCard = ChatSurchargeCard;

/** 卡片支付结果（用户点击支付时返回）。 */
export interface ChatCardPayment {
  order_id: string;
  status: string;
  payable_amount: string;
  pay_type: string | null;
  payment_url?: string | null;
  qr_code?: string | null;
  expires_at?: string | null;
  expires_in_seconds?: number | null;
}

/** 消息分页拉取结果。 */
export interface ChatMessagesPage {
  conversation: ChatConversation;
  messages: ChatMessage[];
  has_more: boolean;
  unread: number;
}

export interface ChatConversation {
  id: number;
  status: ChatConversationStatus;
  category_id: string | null;
  category_name: string;
  subject: string;
  created_at: string;
  updated_at: string;
  last_message_at: string | null;
  last_message_preview: string;
  last_message_role: ChatRole | null;
  unread: number;
  user_unread: number;
  admin_unread: number;
  closed_at: string | null;
  closed_by: string | null;
  reopen_count: number;
  messages?: ChatMessage[];
}

export interface ChatAttachmentTypeConfig {
  enabled: boolean;
  extensions: string[];
  max_upload_mb: number;
  compress: boolean;
  max_compressed_mb?: number;
  max_edge?: number;
  quality?: number;
}

export interface ChatAttachmentConfig {
  enabled: boolean;
  max_count_per_message: number;
  max_total_mb_per_message: number;
  types: Record<ChatAttachmentKind, ChatAttachmentTypeConfig>;
}

export interface ChatWelcomeConfig {
  title: string;
  message: string;
  working_hours_enabled: boolean;
  working_hours: {
    start: string;
    end: string;
    days: number[];
    use_china_holidays: boolean;
  };
  offline_message: string;
  auto_reply_enabled: boolean;
  auto_reply_message: string;
}

export type ChatProvider = 'builtin' | 'chatwoot' | 'off';

export interface ChatConfig {
  enabled: boolean;
  provider: ChatProvider;
  announcement?: string;
  entry: {
    tab_enabled: boolean;
    tab_label: string;
    floating_enabled: boolean;
    floating_position: 'right' | 'left';
    floating_bubble: string;
    guest_enabled: boolean;
    guest_login_hint: string;
  };
  categories: { id: string; name: string; description: string }[];
  welcome: ChatWelcomeConfig;
  attachments: ChatAttachmentConfig;
  limits: {
    max_subject_length: number;
    max_content_length: number;
    auto_close_days: number;
  };
  badge: { enabled: boolean; max_display: number; show_on_floating: boolean };
}

export const CHAT_KIND_LABELS: Record<ChatAttachmentKind, string> = {
  image: '图片',
  document: '文档',
  video: '视频',
  audio: '音频',
};

export function chatKindOf(attachment: ChatAttachment): ChatAttachmentKind {
  return attachment.kind;
}

/** 幂等用的客户端消息 ID。crypto.randomUUID 仅在安全上下文可用，HTTP 环境下回退到随机数拼接。 */
export function newClientMessageId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) crypto.getRandomValues(bytes);
  else for (let index = 0; index < bytes.length; index += 1) bytes[index] = Math.floor(Math.random() * 256);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
