import axios from 'axios';
import { storage } from '../config';

export type WorkbenchTab = 'decisions' | 'eligible' | 'library' | 'observing' | 'risks' | 'archive' | 'activity';
export interface WorkbenchSettings {
  active: boolean; auto_publish: boolean; small_product: boolean; revision: number;
  users14: number; days14: number; users30: number; burst24: number; min_score: number;
  archive_days: number; budget: number; product_budget: number;
}
export interface WorkbenchRow {
  id: number; product_id: number; question: string; answer: string; source: string; revision: number;
  status: string; state: string; risk: string; category: string; score: number; reason: string; task: string;
  manual_risk?: 'paused' | 'draft_only' | null;
  proposal: string; conflict_kind: string; conditions: Record<string, string>; snoozed_until?: string | null;
  decision_version: string; publication_status?: string; last_event?: string; last_error?: string | null;
  updated_at?: string; frequency: number; blocked: boolean; block_hits: number; command: boolean;
  answer_variant_count: number; question_variant_count: number; conflict_state: string;
  questions: { question: string; count: number }[];
  answers: { hash: string; answer: string; count: number; state: string; has_human: boolean }[];
  stats: { u7: number; u14: number; u30: number; d14: number; consultations: number; handoffs: number;
    edits: number; repeats: number; negative: number; adopted: number; auto_sent: number; exposures: number;
    operators: number; last_seen?: string | null };
  audit: { action: string; actor: string; at: string }[];
}
export interface WorkbenchData {
  product_id: number; ready: boolean; rows: WorkbenchRow[]; settings: WorkbenchSettings;
  conditions_schema: Record<string, string>;
  metrics: Record<WorkbenchTab | 'auto_7d' | 'sync_errors', number>;
}
export interface WorkbenchDetail {
  row: WorkbenchRow;
  versions: { revision: number; question: string; answer: string; conditions: Record<string, string>;
    status: string; actor?: string; created_at?: string; last_error?: string | null; publication_status: string }[];
  examples: { quote: string; source: string; at: string; conversation_id?: number | null; message_id?: number | null }[];
  similar_published: { id: number; question: string; status: string; similarity: number; revision: number }[];
}
export interface KnowledgePreview {
  token: string; counts: Record<string, number>; warnings: string[];
  examples: { id: number; question: string; reason: string }[];
}
export interface KnowledgeSources {
  message_id: number; product_id: number; answer: string; candidate_ids: number[];
  citations: { document_name?: string; document_id?: string; content?: string }[];
}
export interface KnowledgeBackfillReport {
  scanned: number; pending_before: number; pending_after: number; token: string; merged: number; conflicts: number; archived: number;
  examples: { target_id: number; target_question: string; absorbed: { id: number; question: string }[] }[];
}
export interface PolicyRevisionCandidate { id: number; revision: number; question: string; answer: string }
export type PolicyRevisionEdit = Pick<PolicyRevisionCandidate, 'id' | 'revision' | 'answer'>;
export interface PolicyRevisionJob {
  id: string; done: boolean; created_at?: string;
  items: { id: number; question: string; status: 'retiring' | 'indexing' | 'synced' | 'error' | 'superseded'; error?: string | null; previous_answer?: string }[];
}
export type BatchAction = 'approve' | 'reject' | 'merge' | 'retry';
export interface Decision {
  action: 'publish' | 'keep' | 'snooze' | 'archive' | 'ignore' | 'reject' | 'block' | 'restore' | 'pause' | 'draft_only' |
          'resume' | 'disable' | 'retry' | 'rollback' | 'merge' | 'split';
  days?: number; reason?: string; question?: string; answer?: string; conditions?: Record<string, string>;
  target_id?: number; target_revision?: number; question_index?: number; rollback_revision?: number;
}
interface Response<T> { code: number; msg?: string; data?: T; total?: number }
const client = axios.create({ baseURL: process.env.REACT_APP_API_BASE_URL || '', timeout: 45000 });
client.interceptors.request.use(config => {
  const token = localStorage.getItem(storage.tokenKey);
  if (token) config.headers.admin_token = token;
  return config;
});
function unwrap<T>(result: Response<T>) {
  if (result.code !== 20000 || result.data === undefined) throw new Error(result.msg || '知识操作失败');
  return { data: result.data, total: result.total };
}
const endpoint = '/star/cs_kb_workbench';
const policy = '/star/cs_kb_policy_revision';
async function get<T>(path: string, params?: object) {
  return unwrap((await client.get<Response<T>>(path, { params })).data);
}
async function post<T>(path: string, payload: object, timeout = 45000) {
  return unwrap((await client.post<Response<T>>(path, payload, { timeout })).data);
}
const csKnowledgeApi = {
  workbench: (params: { product_id: number; tab: WorkbenchTab; query?: string; source?: string; min_frequency?: string;
    current_page: number; page_size: number }) => get<WorkbenchData>(endpoint, params),
  detail: (product_id: number, id: number) => get<WorkbenchDetail>(endpoint, { product_id, id }),
  preview: (product_id: number) => post<KnowledgePreview>(endpoint, { product_id, action: 'preview' }, 180000),
  settings: (product_id: number, action: 'activate' | 'deactivate' | 'settings', settings_revision: number,
    settings?: WorkbenchSettings, token?: string) => post<WorkbenchSettings>(endpoint, { product_id, action, settings_revision, settings, token }, 180000),
  decision: (row: WorkbenchRow, action: Decision) => post<{ id: number }>(endpoint, {
    product_id: row.product_id, id: row.id, revision: row.revision, decision_version: row.decision_version, ...action,
  }),
  batch: (product_id: number, action: BatchAction, selected: WorkbenchRow[], target?: WorkbenchRow) =>
    post<{ succeeded: number; failed: number; results: { id: number; error?: string }[] }>('/star/cs_kb_batch', {
      product_id, action, items: selected.map(({ id, revision }) => ({ id, revision })),
      target_id: target?.id, target_revision: target?.revision, remember: false,
    }),
  policyRevisionCandidates: (product_id: number, query: string) => get<{ items: PolicyRevisionCandidate[]; truncated: boolean }>(policy, { product_id, query }),
  publishPolicyRevision: (product_id: number, items: PolicyRevisionEdit[]) => post<{ job: PolicyRevisionJob }>(policy, { product_id, items }),
  policyRevisionStatus: (product_id: number, job_id?: string) => get<{ job: PolicyRevisionJob | null }>(policy, { product_id, job_id }),
  backfill: (product_id: number, token?: string) => post<KnowledgeBackfillReport>('/star/cs_kb_backfill', { product_id, dry_run: !token, token }, 180000),
  messageSources: (id: number) => get<KnowledgeSources>(`/star/cs_kb_sources/${id}`),
  add: (product_id: number, question: string, answer: string) => post<{ id: number }>('/star/cs_kb_candidates', { product_id, question, answer }),
  mine: (product_id: number, conversation_ids?: number[]) => post<{ job: { limit: number } }>('/star/cs_kb_mine', { product_id, conversation_ids, limit: 100 }),
  jobs: (product_id: number) => get<{ jobs: { id: string; status: string; created_at: string; processed: number; limit: number; candidates: number; error?: string }[] }>('/star/cs_kb_mine', { product_id }),
};
export default csKnowledgeApi;
