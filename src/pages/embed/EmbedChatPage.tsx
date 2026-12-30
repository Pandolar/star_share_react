import React, { useCallback, useEffect, useRef, useState } from 'react';
import '../../admin/styles/admin.css';
import { Dialog, DialogBody, DialogContent, DialogHeader, DialogTitle } from '../../admin/ui';
import { ChatText } from '../../components/chat/ChatMessageList';

type Attachment = { id: string; kind: string; name: string; mime_type: string; bytes: number };
type Message = { id: number; role: string; content: string; content_type?: string; is_recalled?: boolean; related_message_id?: number; attachments?: Attachment[]; legacy_image_urls?: string[] };
type Conversation = { id: number; status: string; unread?: number } | null;

const base = process.env.REACT_APP_API_BASE_URL || '';
const parentOrigin = (() => {
  const candidate = new URLSearchParams(window.location.search).get('parent_origin');
  if (candidate) { try { return new URL(candidate).origin; } catch { return ''; } }
  try { return document.referrer ? new URL(document.referrer).origin : ''; } catch { return ''; }
})();

const imageAttachmentUrl = (attachmentId: string) => `${base}/star-api/cs/attachments/${encodeURIComponent(attachmentId)}`;
const SecureImage: React.FC<{ attachment: Attachment; headers: Record<string, string>; onPreview: (url: string) => void }> = ({ attachment, headers, onPreview }) => {
  const [url, setUrl] = useState('');
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const productKey = headers['X-CS-Key'];
  const token = headers['X-CS-User-Token'];
  useEffect(() => {
    let cancelled = false;
    let ownedUrl = '';
    setUrl('');
    setFailed(false);
    void fetch(imageAttachmentUrl(attachment.id), {
      headers: { 'X-CS-Key': productKey, 'X-CS-User-Token': token, ...(parentOrigin ? { 'X-CS-Embed-Origin': parentOrigin } : {}) }, credentials: 'omit',
    })
      .then((response) => response.ok && response.headers.get('Content-Type')?.startsWith('image/') ? response.blob() : Promise.reject(new Error('图片加载失败')))
      .then((blob) => {
        const next = URL.createObjectURL(blob);
        if (cancelled) URL.revokeObjectURL(next);
        else { ownedUrl = next; setUrl(next); }
      })
      .catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; if (ownedUrl) URL.revokeObjectURL(ownedUrl); };
  }, [attachment.id, productKey, token, retry]);
  if (failed) return <button type="button" className="text-xs underline" onClick={() => setRetry((value) => value + 1)}>图片加载失败，重试</button>;
  return url ? <button type="button" aria-label={`放大 ${attachment.name}`} className="max-w-full cursor-zoom-in" onClick={() => onPreview(url)}>
    <img src={url} alt={attachment.name} className="mt-2 max-h-48 max-w-full rounded object-contain" onError={() => setFailed(true)} />
  </button> : <p className="mt-2 text-xs text-slate-500">加载图片…</p>;
};

const EmbedChatPage: React.FC = () => {
  const params = new URLSearchParams(window.location.search);
  const productKey = params.get('product') || '';
  const [token, setToken] = useState<string>(params.get('token') || '');
  const [config, setConfig] = useState<Record<string, any> | null>(null);
  const [conversation, setConversation] = useState<Conversation>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [attachmentIds, setAttachmentIds] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [previewUrl, setPreviewUrl] = useState('');
  const lastId = useRef(0);
  const pendingClientMessageId = useRef('');
  const scroller = useRef<HTMLDivElement | null>(null);

  const headers = useCallback((): Record<string, string> => {
    const result: Record<string, string> = { 'X-CS-Key': productKey };
    if (parentOrigin) result['X-CS-Embed-Origin'] = parentOrigin;
    if (token) result['X-CS-User-Token'] = token;
    return result;
  }, [productKey, token]);

  const call = useCallback(async (path: string, init?: RequestInit) => {
    const response = await fetch(`${base}${path}`, {
      ...init,
      headers: { 'Content-Type': 'application/json', ...headers(), ...(init?.headers || {}) },
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok || body.code !== 20000) throw new Error(body.msg || `请求失败（${response.status}）`);
    return body.data;
  }, [headers]);

  useEffect(() => {
    if (window.parent === window || !parentOrigin) return;
    window.parent.postMessage({ type: 'cs:ready', product: productKey }, parentOrigin);
    const onMessage = (event: MessageEvent) => {
      const data = event.data || {};
      if (event.source === window.parent && event.origin === parentOrigin && data.type === 'cs:token' && typeof data.token === 'string') setToken(data.token);
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [productKey]);

  useEffect(() => {
    if (!productKey) { setError('缺少 product 参数'); setLoading(false); return; }
    setLoading(true);
    void call(`/star-api/cs/config?key=${encodeURIComponent(productKey)}`)
      .then((data) => setConfig(data))
      .catch((caught) => setError(caught instanceof Error ? caught.message : '客服暂不可用'))
      .finally(() => setLoading(false));
  }, [productKey, call]);

  useEffect(() => {
    if (!token) return;
    void call('/star-api/cs/conversation')
      .then((data) => {
        setConversation(data.conversation);
        setMessages(data.messages || []);
        lastId.current = (data.messages || []).reduce((max: number, item: Message) => Math.max(max, item.id), 0);
      })
      .catch((caught) => setError(caught instanceof Error ? caught.message : '会话加载失败'));
  }, [token, call]);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    const pull = () => {
      if (cancelled || document.hidden) return;
      void call(`/star-api/cs/conversation?after_id=${lastId.current}`)
        .then((data) => {
          if (cancelled || !data.conversation) return;
          setConversation(data.conversation);
          const fresh: Message[] = data.messages || [];
          if (fresh.length) {
            setMessages((current) => {
              const byId = new Map<number, Message>();
              for (const item of current) byId.set(item.id, item);
              for (const item of fresh) byId.set(item.id, item);
              return Array.from(byId.values()).sort((a, b) => a.id - b.id);
            });
            lastId.current = fresh.reduce((max: number, item: Message) => Math.max(max, item.id), lastId.current);
          }
        })
        .catch(() => undefined);
    };
    const timer = window.setInterval(pull, 3500);
    document.addEventListener('visibilitychange', pull);
    window.addEventListener('focus', pull);
    window.addEventListener('online', pull);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', pull);
      window.removeEventListener('focus', pull);
      window.removeEventListener('online', pull);
    };
  }, [token, call]);

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight });
  }, [messages.length]);
  const uploadImages = async (files: FileList | null) => {
    if (!files?.length || uploading || busy) return;
    const attachmentConfig = config?.attachments || {};
    const maxBytes = Number(attachmentConfig.max_file_mb || 5) * 1024 * 1024;
    const candidates = Array.from(files);
    if (!attachmentConfig.enabled || candidates.some((file) => !/^image\/(?:jpeg|png|webp|gif)$/.test(file.type))) {
      setError('支持 JPEG、PNG、WebP 或 GIF 图片'); return;
    }
    const maxCount = Number(attachmentConfig.max_count || 6);
    if (attachmentIds.length + candidates.length > maxCount) { setError(`每条消息最多 ${maxCount} 张图片`); return; }
    if (candidates.some((file) => file.size > maxBytes)) { setError(`单张图片不能超过 ${attachmentConfig.max_file_mb || 5} MB`); return; }
    setUploading(true); setError('');
    try {
      const ids = await Promise.all(candidates.map(async (file) => {
        const dataBase64 = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result).split(',', 2)[1] || '');
          reader.onerror = () => reject(new Error('读取图片失败'));
          reader.readAsDataURL(file);
        });
        const data = await call('/star-api/cs/attachments', { method: 'POST', body: JSON.stringify({ filename: file.name, mime_type: file.type, data_base64: dataBase64 }) });
        return String(data.attachment?.id || data.id || '');
      }));
      setAttachmentIds((current) => [...current, ...ids.filter(Boolean)]);
      pendingClientMessageId.current = '';
    } catch (caught) { setError(caught instanceof Error ? caught.message : '图片上传失败'); }
    finally { setUploading(false); }
  };


  const send = async () => {
    const content = input.trim();
    if ((!content && !attachmentIds.length) || busy || uploading) return;
    setBusy(true); setError('');
    try {
      const data = await call('/star-api/cs/messages', {
        method: 'POST',
        body: JSON.stringify({ content, attachment_ids: attachmentIds, client_msg_id: pendingClientMessageId.current || (pendingClientMessageId.current = `web:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`) }),
      });
      setInput('');
      pendingClientMessageId.current = '';
      setAttachmentIds([]);
      const message = data.message as Message | undefined;
      if (message) {
        setMessages((current) => current.some((item) => item.id === message.id) ? current : [...current, message].sort((a, b) => a.id - b.id));
        lastId.current = Math.max(lastId.current, message.id);
      }
      setConversation(data.conversation || null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '发送失败');
    } finally { setBusy(false); }
  };

  const welcome = config?.welcome || {};
  const recalls = new Set(messages.filter((message) => message.content_type === 'recall').map((message) => message.related_message_id));
  return <div className="admin-v2 !min-h-0 flex h-dvh flex-col bg-white text-slate-900">
    <header className="flex items-center justify-between border-b px-4 py-3">
      <div>
        <p className="text-sm font-semibold">{config?.product?.name || '在线客服'}</p>
        <p className="text-xs text-slate-500">{config?.ai_enabled ? 'AI 优先，复杂问题转人工' : '人工客服'}</p>
      </div>
      {conversation?.status && <span className="rounded bg-slate-100 px-2 py-0.5 text-xs">{conversation.status === 'open' ? '进行中' : conversation.status === 'processing' ? '处理中' : '已结束'}</span>}
    </header>
    <div ref={scroller} className="flex-1 space-y-3 overflow-y-auto p-4">
      {loading && <p className="text-center text-sm text-slate-500">正在加载…</p>}
      {!loading && !token && <div className="rounded border border-dashed p-3 text-sm text-slate-600">
        <p>{welcome.message || '您好，请描述您遇到的问题。'}</p>
        <p className="mt-2 text-xs text-slate-500">需要登录后开始对话；宿主页面应通过 postMessage 传入 cs:token。</p>
      </div>}
      {messages.filter((message) => message.content_type !== 'recall').map((message) => <div key={message.id} className={`flex ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}>
        <div className={`max-w-[80%] rounded-lg px-3 py-2 text-sm ${message.role === 'user' ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-800'}`}>
          {message.is_recalled || recalls.has(message.id) ? <p className="text-xs opacity-70">客服撤回了一条消息</p> : <>
            <ChatText content={message.content || ''} legacyImages={message.legacy_image_urls} onPreview={setPreviewUrl} />
            {message.attachments?.filter((attachment) => attachment.kind === 'image').map((attachment) => <SecureImage key={attachment.id} attachment={attachment} headers={headers()} onPreview={setPreviewUrl} />)}
          </>}
        </div>
      </div>)}
    </div>
    {error && <p className="border-t bg-red-50 px-4 py-2 text-xs text-red-600">{error}</p>}
    <footer className="border-t p-3">
      {token && config?.attachments?.enabled && <div className="mb-2 flex items-center gap-2 text-xs text-slate-500">
        <label className="cursor-pointer rounded border px-2 py-1 hover:bg-slate-50">
          {uploading ? '上传中…' : '添加图片'}
          <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple className="sr-only" disabled={busy || uploading} onChange={(event) => { void uploadImages(event.target.files); event.currentTarget.value = ''; }} />
        </label>
        <span>{attachmentIds.length ? `已添加 ${attachmentIds.length} 张` : `图片最大 ${config.attachments.max_file_mb || 5} MB`}</span>
        {attachmentIds.length > 0 && <button type="button" className="underline" onClick={() => { pendingClientMessageId.current = ''; setAttachmentIds([]); }}>移除图片</button>}
      </div>}
      <div className="flex items-end gap-2">
        <textarea
          value={input}
          onChange={(event) => { pendingClientMessageId.current = ''; setInput(event.target.value); }}
          onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void send(); } }}
          rows={2}
          placeholder={token ? '输入消息，Enter 发送' : '等待登录…'}
          disabled={!token || busy || uploading}
          className="flex-1 resize-none rounded border px-2 py-1 text-sm outline-none focus:border-emerald-500"
        />
        <button type="button" onClick={() => void send()} disabled={!token || busy || uploading || (!input.trim() && !attachmentIds.length)}
          className="h-9 rounded bg-emerald-600 px-3 text-sm text-white disabled:opacity-50">{busy ? '发送中' : '发送'}</button>
      </div>
    </footer>
    <Dialog open={Boolean(previewUrl)} onOpenChange={(open) => { if (!open) setPreviewUrl(''); }}>
      <DialogContent size="lg" className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>图片预览</DialogTitle>
        </DialogHeader>
        <DialogBody className="flex justify-center pb-6">
          <img src={previewUrl} alt="附件预览" referrerPolicy="no-referrer" className="max-h-[70vh] object-contain" />
        </DialogBody>
      </DialogContent>
    </Dialog>
  </div>;
};

export default EmbedChatPage;
