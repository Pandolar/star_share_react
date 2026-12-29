/**
 * Typed message protocol between the Admin Customer Service main thread
 * and its dedicated performance Web Worker (`csWorker.ts`).
 */

export interface WorkerSearchMessage {
  id: number;
  content: string;
  cardTitle?: string;
  cardNote?: string;
  attachmentNames?: string[];
}

export type CsWorkerRequest =
  | {
      id: number;
      type: 'fetchAttachment';
      url: string;
      cacheKey: string;
      headers: Record<string, string>;
    }
  | {
      id: number;
      type: 'prefetchAttachments';
      items: Array<{ url: string; cacheKey: string }>;
      headers: Record<string, string>;
    }
  | {
      id: number;
      type: 'clearAttachmentCache';
    }
  | {
      id: number;
      type: 'encodeBase64';
      buffer: ArrayBuffer;
      mimeType: string;
      asDataUrl: boolean;
    }
  | {
      id: number;
      type: 'indexMessages';
      conversationKey: string;
      messages: WorkerSearchMessage[];
    }
  | {
      id: number;
      type: 'searchMessages';
      conversationKey: string;
      query: string;
    }
  | {
      id: number;
      type: 'startTimer';
      channel: string;
      intervalMs: number;
    }
  | {
      id: number;
      type: 'stopTimer';
      channel: string;
    };

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
export type CsWorkerRequestPayload = DistributiveOmit<CsWorkerRequest, 'id'>;

export type CsWorkerResponse =
  | {
      id: number;
      type: 'fetchAttachmentResult';
      ok: true;
      blob: Blob;
      fromCache: boolean;
    }
  | {
      id: number;
      type: 'fetchAttachmentResult';
      ok: false;
      error: string;
    }
  | {
      id: number;
      type: 'encodeBase64Result';
      ok: true;
      result: string;
    }
  | {
      id: number;
      type: 'encodeBase64Result';
      ok: false;
      error: string;
    }
  | {
      id: number;
      type: 'searchMessagesResult';
      ok: true;
      matchIds: number[];
    }
  | {
      id: number;
      type: 'ack';
      ok: true;
    }
  | {
      type: 'tick';
      channel: string;
      timestamp: number;
    };
