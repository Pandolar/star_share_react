/**
 * Singleton client wrapper for the Admin Customer Service Web Worker (`csWorker.ts`).
 *
 * Provides:
 * - Synchronous O(1) main-thread ObjectURL LRU cache (`getCachedAdminAttachmentUrl`)
 *   backed by off-main-thread Worker fetch + binary Blob LRU cache
 * - Zero-copy off-main-thread File -> Base64 / DataURL encoding
 * - Off-main-thread per-conversation full-text search indexing & matching
 * - Background-tab-resilient Worker heartbeat subscriptions
 * - Automatic graceful fallback to main thread if Worker cannot be initialized
 */
import { buildAttachmentUrl, fetchAttachmentBlob } from '../../../../components/chat/attachmentCache';
import type {
  CsWorkerRequest,
  CsWorkerRequestPayload,
  CsWorkerResponse,
  WorkerSearchMessage,
} from './csWorkerProtocol';

type PendingResolver = {
  resolve: (value: CsWorkerResponse) => void;
  reject: (reason?: unknown) => void;
};

let workerInstance: Worker | null = null;
let workerUnavailable = false;
let nextRequestId = 1;
const pendingRequests = new Map<number, PendingResolver>();

// Heartbeat channel subscribers
interface HeartbeatChannel {
  intervalMs: number;
  listeners: Set<() => void>;
  fallbackTimer?: ReturnType<typeof setInterval>;
}
const heartbeatChannels = new Map<string, HeartbeatChannel>();

// Shared LRU ObjectURL cache for instant frame-0 image rendering across conversation switches
const MAX_OBJECT_URLS = 120;
const objectUrlCache = new Map<string, string>();
const inflightUrlPromises = new Map<string, Promise<string>>();

function getAdminAuthHeaders(): Record<string, string> {
  const headers: Record<string, string> = {};
  try {
    let token = window.localStorage.getItem('admin_token');
    if (!token) {
      const prefix = 'admin_token=';
      const cookie = decodeURIComponent(document.cookie || '')
        .split(';')
        .map((item) => item.trim())
        .find((item) => item.startsWith(prefix));
      token = cookie ? cookie.slice(prefix.length) : null;
    }
    if (token) headers.admin_token = token;
  } catch {
    // ignore storage/cookie read errors
  }
  return headers;
}

function resolveAbsoluteUrl(path: string): string {
  try {
    return new URL(path, window.location.origin).href;
  } catch {
    return path;
  }
}

function getWorker(): Worker | null {
  if (workerUnavailable || typeof Worker === 'undefined') return null;
  if (workerInstance) return workerInstance;
  try {
    const worker = new Worker(new URL('./csWorker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (event: MessageEvent<CsWorkerResponse>) => {
      const data = event.data;
      if (!data) return;
      if (data.type === 'tick') {
        const channel = heartbeatChannels.get(data.channel);
        if (channel) {
          channel.listeners.forEach((listener) => {
            try {
              listener();
            } catch {
              // keep other listeners alive
            }
          });
        }
        return;
      }
      const pending = pendingRequests.get(data.id);
      if (pending) {
        pendingRequests.delete(data.id);
        pending.resolve(data);
      }
    };
    worker.onerror = () => {
      workerUnavailable = true;
      workerInstance = null;
      pendingRequests.forEach((p) => p.reject(new Error('Customer service worker crashed')));
      pendingRequests.clear();
      // Promote any active heartbeat channels to main-thread fallback timers
      heartbeatChannels.forEach((ch, channelName) => {
        if (ch.listeners.size > 0 && !ch.fallbackTimer) {
          ch.fallbackTimer = setInterval(() => {
            const current = heartbeatChannels.get(channelName);
            current?.listeners.forEach((fn) => fn());
          }, ch.intervalMs);
        }
      });
    };
    workerInstance = worker;
    return worker;
  } catch {
    workerUnavailable = true;
    return null;
  }
}

function postToWorker(
  payload: CsWorkerRequestPayload,
  transfer?: Transferable[],
): Promise<CsWorkerResponse> {
  const worker = getWorker();
  if (!worker) return Promise.reject(new Error('Worker unavailable'));
  const id = nextRequestId++;
  return new Promise((resolve, reject) => {
    pendingRequests.set(id, { resolve, reject });
    const message = { ...payload, id } as CsWorkerRequest;
    if (transfer?.length) {
      worker.postMessage(message, transfer);
    } else {
      worker.postMessage(message);
    }
  });
}

// ============================================================================
// 1. Admin Attachment Fetch + Shared LRU ObjectURL Cache
// ============================================================================

function putObjectUrl(cacheKey: string, url: string): void {
  if (objectUrlCache.has(cacheKey)) {
    objectUrlCache.delete(cacheKey);
  }
  objectUrlCache.set(cacheKey, url);
  while (objectUrlCache.size > MAX_OBJECT_URLS) {
    const oldestKey = objectUrlCache.keys().next().value;
    if (oldestKey === undefined) break;
    const oldestUrl = objectUrlCache.get(oldestKey);
    objectUrlCache.delete(oldestKey);
    if (oldestUrl) URL.revokeObjectURL(oldestUrl);
  }
}

/**
 * Synchronous O(1) cache lookup for an already-loaded admin attachment ObjectURL.
 * Allows React components to render cached images on frame 0 with zero loading flash.
 */
export function getCachedAdminAttachmentUrl(attachmentId: string): string | null {
  const cacheKey = `admin:${attachmentId}`;
  const url = objectUrlCache.get(cacheKey);
  if (!url) return null;
  // Promote to MRU
  objectUrlCache.delete(cacheKey);
  objectUrlCache.set(cacheKey, url);
  return url;
}

/**
 * Fetches an admin attachment Blob via the Web Worker (deduplicated + LRU cached).
 */
export async function fetchAdminAttachmentBlobViaWorker(attachmentId: string): Promise<Blob> {
  const relUrl = buildAttachmentUrl('admin', attachmentId);
  const cacheKey = `admin:${attachmentId}`;
  const worker = getWorker();
  if (worker) {
    try {
      const response = await postToWorker({
        type: 'fetchAttachment',
        url: resolveAbsoluteUrl(relUrl),
        cacheKey,
        headers: getAdminAuthHeaders(),
      });
      if (response.type === 'fetchAttachmentResult') {
        if (response.ok) return response.blob;
        throw new Error(response.error);
      }
    } catch (error) {
      if (!workerUnavailable && error instanceof Error && error.message.startsWith('附件加载失败')) {
        throw error;
      }
    }
  }
  return fetchAttachmentBlob(relUrl);
}

/**
 * Returns a shared cached ObjectURL for an admin attachment, fetching via Worker on miss.
 * Callers must NOT revoke the returned URL; lifecycle is managed by the shared LRU cache.
 */
export function loadAdminAttachmentUrlViaWorker(attachmentId: string): Promise<string> {
  const cached = getCachedAdminAttachmentUrl(attachmentId);
  if (cached) return Promise.resolve(cached);

  const cacheKey = `admin:${attachmentId}`;
  const existing = inflightUrlPromises.get(cacheKey);
  if (existing) return existing;

  const promise = fetchAdminAttachmentBlobViaWorker(attachmentId)
    .then((blob) => {
      const existingNow = objectUrlCache.get(cacheKey);
      if (existingNow) return existingNow;
      const objectUrl = URL.createObjectURL(blob);
      putObjectUrl(cacheKey, objectUrl);
      return objectUrl;
    })
    .finally(() => {
      inflightUrlPromises.delete(cacheKey);
    });

  inflightUrlPromises.set(cacheKey, promise);
  return promise;
}

/**
 * Low-priority background prefetch for quick-reply images or upcoming attachment previews.
 */
export function prefetchAdminAttachmentsViaWorker(attachmentIds: string[]): void {
  if (!attachmentIds.length) return;
  const items = Array.from(new Set(attachmentIds))
    .filter((id) => !objectUrlCache.has(`admin:${id}`))
    .slice(0, 24)
    .map((id) => ({
      cacheKey: `admin:${id}`,
      url: resolveAbsoluteUrl(buildAttachmentUrl('admin', id)),
    }));
  if (!items.length) return;
  void postToWorker({
    type: 'prefetchAttachments',
    items,
    headers: getAdminAuthHeaders(),
  }).catch(() => undefined);
}

// ============================================================================
// 2. Off-Main-Thread File -> Base64 / DataURL Encoding
// ============================================================================

function fallbackReadFile(file: File, asDataUrl: boolean): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const raw = String(reader.result || '');
      resolve(asDataUrl ? raw : raw.split(',')[1] || '');
    };
    reader.onerror = () => reject(new Error('读取附件失败'));
    reader.readAsDataURL(file);
  });
}

export async function encodeFileToDataUrlViaWorker(file: File): Promise<string> {
  if (getWorker() && typeof file.arrayBuffer === 'function') {
    try {
      const buffer = await file.arrayBuffer();
      const response = await postToWorker(
        {
          type: 'encodeBase64',
          buffer,
          mimeType: file.type || 'application/octet-stream',
          asDataUrl: true,
        },
        [buffer],
      );
      if (response.type === 'encodeBase64Result' && response.ok) {
        return response.result;
      }
    } catch {
      // fall back to main-thread FileReader
    }
  }
  return fallbackReadFile(file, true);
}

export async function encodeFileToBase64ViaWorker(file: File): Promise<string> {
  if (getWorker() && typeof file.arrayBuffer === 'function') {
    try {
      const buffer = await file.arrayBuffer();
      const response = await postToWorker(
        {
          type: 'encodeBase64',
          buffer,
          mimeType: file.type || 'application/octet-stream',
          asDataUrl: false,
        },
        [buffer],
      );
      if (response.type === 'encodeBase64Result' && response.ok) {
        return response.result;
      }
    } catch {
      // fall back to main-thread FileReader
    }
  }
  return fallbackReadFile(file, false);
}

// ============================================================================
// 3. Off-Main-Thread Per-Conversation Search Index
// ============================================================================

export function indexConversationMessagesViaWorker(
  conversationKey: string,
  messages: WorkerSearchMessage[],
): void {
  if (!getWorker()) return;
  void postToWorker({
    type: 'indexMessages',
    conversationKey,
    messages,
  }).catch(() => undefined);
}

export async function searchConversationMessagesViaWorker(
  conversationKey: string,
  query: string,
): Promise<number[] | null> {
  if (!getWorker()) return null;
  try {
    const response = await postToWorker({
      type: 'searchMessages',
      conversationKey,
      query,
    });
    if (response.type === 'searchMessagesResult' && response.ok) {
      return response.matchIds;
    }
  } catch {
    // caller falls back to synchronous search
  }
  return null;
}

// ============================================================================
// 4. Background-Tab-Resilient Heartbeat Subscriptions
// ============================================================================

export function subscribeWorkerHeartbeat(
  channel: string,
  intervalMs: number,
  handler: () => void,
): () => void {
  let entry = heartbeatChannels.get(channel);
  const isNewOrChanged = !entry || entry.intervalMs !== intervalMs;
  if (!entry) {
    entry = { intervalMs, listeners: new Set() };
    heartbeatChannels.set(channel, entry);
  } else {
    entry.intervalMs = intervalMs;
  }
  entry.listeners.add(handler);

  if (isNewOrChanged) {
    if (getWorker()) {
      if (entry.fallbackTimer) {
        clearInterval(entry.fallbackTimer);
        entry.fallbackTimer = undefined;
      }
      void postToWorker({ type: 'startTimer', channel, intervalMs }).catch(() => {
        const current = heartbeatChannels.get(channel);
        if (current && current.listeners.size > 0 && !current.fallbackTimer) {
          current.fallbackTimer = setInterval(() => {
            current.listeners.forEach((fn) => fn());
          }, intervalMs);
        }
      });
    } else {
      if (entry.fallbackTimer) clearInterval(entry.fallbackTimer);
      entry.fallbackTimer = setInterval(() => {
        const current = heartbeatChannels.get(channel);
        current?.listeners.forEach((fn) => fn());
      }, intervalMs);
    }
  }

  return () => {
    const current = heartbeatChannels.get(channel);
    if (!current) return;
    current.listeners.delete(handler);
    if (current.listeners.size === 0) {
      if (current.fallbackTimer) clearInterval(current.fallbackTimer);
      heartbeatChannels.delete(channel);
      if (workerInstance) {
        void postToWorker({ type: 'stopTimer', channel }).catch(() => undefined);
      }
    }
  };
}
