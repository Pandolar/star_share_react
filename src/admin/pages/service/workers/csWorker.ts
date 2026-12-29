/**
 * Dedicated Customer Service Performance Web Worker.
 *
 * Offloads heavy & background-sensitive tasks from the React UI thread:
 * 1. Attachment network fetching + request deduplication + bounded LRU Blob cache
 * 2. Off-main-thread chunked ArrayBuffer -> Base64 / DataURL encoding for uploads
 * 3. Per-conversation full-text search indexing & querying (Ctrl/Cmd+F)
 * 4. Background-tab-resilient polling heartbeats (immune to main-thread timer clamping)
 */
import type {
  CsWorkerRequest,
  CsWorkerResponse,
  WorkerSearchMessage,
} from './csWorkerProtocol';

interface WorkerScopeLike {
  postMessage: (message: CsWorkerResponse) => void;
  onmessage: ((event: MessageEvent<CsWorkerRequest>) => void) | null;
}

const workerSelf = globalThis as unknown as WorkerScopeLike;

// ============================================================================
// 1. Bounded LRU Blob Cache + In-Flight Deduplication
// ============================================================================
const MAX_CACHE_ITEMS = 96;
const MAX_CACHE_BYTES = 48 * 1024 * 1024; // 48 MB

interface CachedBlobEntry {
  blob: Blob;
  size: number;
}

const blobCache = new Map<string, CachedBlobEntry>();
const inflightFetches = new Map<string, Promise<Blob>>();
let cachedTotalBytes = 0;

function getCachedBlob(key: string): Blob | null {
  const entry = blobCache.get(key);
  if (!entry) return null;
  // Promote to MRU
  blobCache.delete(key);
  blobCache.set(key, entry);
  return entry.blob;
}

function putCachedBlob(key: string, blob: Blob): void {
  const size = blob.size || 0;
  if (size > MAX_CACHE_BYTES / 2) return; // Skip abnormally huge single files
  const existing = blobCache.get(key);
  if (existing) {
    cachedTotalBytes -= existing.size;
    blobCache.delete(key);
  }
  blobCache.set(key, { blob, size });
  cachedTotalBytes += size;

  while (blobCache.size > MAX_CACHE_ITEMS || cachedTotalBytes > MAX_CACHE_BYTES) {
    const oldestKey = blobCache.keys().next().value;
    if (oldestKey === undefined) break;
    const oldest = blobCache.get(oldestKey);
    blobCache.delete(oldestKey);
    if (oldest) cachedTotalBytes -= oldest.size;
  }
}

async function fetchAttachmentWithCache(
  url: string,
  cacheKey: string,
  headers: Record<string, string>,
): Promise<{ blob: Blob; fromCache: boolean }> {
  const hit = getCachedBlob(cacheKey);
  if (hit) return { blob: hit, fromCache: true };

  let inflight = inflightFetches.get(cacheKey);
  if (!inflight) {
    inflight = fetch(url, { headers, credentials: 'include' })
      .then(async (response) => {
        if (!response.ok) throw new Error(`附件加载失败：${response.status}`);
        const blob = await response.blob();
        putCachedBlob(cacheKey, blob);
        return blob;
      })
      .finally(() => {
        inflightFetches.delete(cacheKey);
      });
    inflightFetches.set(cacheKey, inflight);
  }
  const blob = await inflight;
  return { blob, fromCache: false };
}

// ============================================================================
// 2. Chunked Off-Main-Thread Base64 / DataURL Encoder
// ============================================================================
const BASE64_CHUNK_SIZE = 0x8000; // 32 KB chunks avoid call-stack overflow

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunks: string[] = [];
  for (let offset = 0; offset < bytes.length; offset += BASE64_CHUNK_SIZE) {
    const slice = bytes.subarray(offset, offset + BASE64_CHUNK_SIZE);
    chunks.push(String.fromCharCode(...slice));
  }
  return btoa(chunks.join(''));
}

// ============================================================================
// 3. Per-Conversation Full-Text Search Index (bounded to last 20 conversations)
// ============================================================================
const MAX_INDEXED_CONVERSATIONS = 20;

interface IndexedMessageEntry {
  id: number;
  haystack: string;
}

const searchIndices = new Map<string, IndexedMessageEntry[]>();

function indexConversationMessages(
  conversationKey: string,
  messages: WorkerSearchMessage[],
): void {
  const entries: IndexedMessageEntry[] = messages.map((m) => {
    const parts = [m.content || ''];
    if (m.cardTitle) parts.push(m.cardTitle);
    if (m.cardNote) parts.push(m.cardNote);
    if (m.attachmentNames?.length) parts.push(m.attachmentNames.join(' '));
    return {
      id: m.id,
      haystack: parts.join('\n').toLowerCase(),
    };
  });
  searchIndices.delete(conversationKey);
  searchIndices.set(conversationKey, entries);
  while (searchIndices.size > MAX_INDEXED_CONVERSATIONS) {
    const oldest = searchIndices.keys().next().value;
    if (oldest === undefined) break;
    searchIndices.delete(oldest);
  }
}

function searchConversationMessages(conversationKey: string, rawQuery: string): number[] {
  const needle = rawQuery.trim().toLowerCase();
  if (!needle) return [];
  const entries = searchIndices.get(conversationKey);
  if (!entries?.length) return [];
  const matchIds: number[] = [];
  for (let i = 0; i < entries.length; i += 1) {
    if (entries[i].haystack.includes(needle)) {
      matchIds.push(entries[i].id);
    }
  }
  return matchIds;
}

// ============================================================================
// 4. Background-Tab-Resilient Heartbeat Scheduler
// ============================================================================
const timers = new Map<string, ReturnType<typeof setInterval>>();

function startHeartbeat(channel: string, intervalMs: number): void {
  const existing = timers.get(channel);
  if (existing !== undefined) clearInterval(existing);
  const safeMs = Math.max(500, Math.round(intervalMs));
  const timerId = setInterval(() => {
    workerSelf.postMessage({ type: 'tick', channel, timestamp: Date.now() });
  }, safeMs);
  timers.set(channel, timerId);
}

function stopHeartbeat(channel: string): void {
  const existing = timers.get(channel);
  if (existing !== undefined) {
    clearInterval(existing);
    timers.delete(channel);
  }
}

// ============================================================================
// Message Dispatcher
// ============================================================================
workerSelf.onmessage = (event: MessageEvent<CsWorkerRequest>) => {
  const msg = event.data;
  if (!msg) return;

  switch (msg.type) {
    case 'fetchAttachment': {
      void fetchAttachmentWithCache(msg.url, msg.cacheKey, msg.headers)
        .then(({ blob, fromCache }) => {
          workerSelf.postMessage({
            id: msg.id,
            type: 'fetchAttachmentResult',
            ok: true,
            blob,
            fromCache,
          });
        })
        .catch((err) => {
          workerSelf.postMessage({
            id: msg.id,
            type: 'fetchAttachmentResult',
            ok: false,
            error: err instanceof Error ? err.message : '附件加载失败',
          });
        });
      break;
    }

    case 'prefetchAttachments': {
      // Run sequentially with low concurrency (2) so prefetch never competes with active UI requests
      const queue = msg.items.filter(
        (item) => !blobCache.has(item.cacheKey) && !inflightFetches.has(item.cacheKey),
      );
      const runNext = async () => {
        while (queue.length > 0) {
          const item = queue.shift();
          if (!item) break;
          try {
            await fetchAttachmentWithCache(item.url, item.cacheKey, msg.headers);
          } catch {
            // Prefetch failures are non-fatal
          }
        }
      };
      void Promise.all([runNext(), runNext()]);
      workerSelf.postMessage({ id: msg.id, type: 'ack', ok: true });
      break;
    }

    case 'clearAttachmentCache': {
      blobCache.clear();
      cachedTotalBytes = 0;
      workerSelf.postMessage({ id: msg.id, type: 'ack', ok: true });
      break;
    }

    case 'encodeBase64': {
      try {
        const base64 = arrayBufferToBase64(msg.buffer);
        const result = msg.asDataUrl
          ? `data:${msg.mimeType || 'application/octet-stream'};base64,${base64}`
          : base64;
        workerSelf.postMessage({
          id: msg.id,
          type: 'encodeBase64Result',
          ok: true,
          result,
        });
      } catch (err) {
        workerSelf.postMessage({
          id: msg.id,
          type: 'encodeBase64Result',
          ok: false,
          error: err instanceof Error ? err.message : '文件编码失败',
        });
      }
      break;
    }

    case 'indexMessages': {
      indexConversationMessages(msg.conversationKey, msg.messages);
      workerSelf.postMessage({ id: msg.id, type: 'ack', ok: true });
      break;
    }

    case 'searchMessages': {
      const matchIds = searchConversationMessages(msg.conversationKey, msg.query);
      workerSelf.postMessage({
        id: msg.id,
        type: 'searchMessagesResult',
        ok: true,
        matchIds,
      });
      break;
    }

    case 'startTimer': {
      startHeartbeat(msg.channel, msg.intervalMs);
      workerSelf.postMessage({ id: msg.id, type: 'ack', ok: true });
      break;
    }

    case 'stopTimer': {
      stopHeartbeat(msg.channel);
      workerSelf.postMessage({ id: msg.id, type: 'ack', ok: true });
      break;
    }
  }
};
