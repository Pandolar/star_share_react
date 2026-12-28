import i18n from '../i18n';

const CS_REASON_KEYS: Record<string, string> = {
  provider_unavailable: 'utils:csReason.provider_unavailable',
  ai_queue_overloaded: 'utils:csReason.ai_queue_overloaded',
  worker_timeout: 'utils:csReason.worker_timeout',
  draft_timeout: 'utils:csReason.draft_timeout',
  ai_disabled: 'utils:csReason.ai_disabled',
  human_takeover: 'utils:csReason.human_takeover',
  user_requested_human: 'utils:csReason.user_requested_human',
  sensitive_request: 'utils:csReason.sensitive_request',
  incident_followup: 'utils:csReason.incident_followup',
  draft_rejected: 'utils:csReason.draft_rejected',
  takeover_released: 'utils:csReason.takeover_released',
  takeover_expired: 'utils:csReason.takeover_expired',
  new_episode: 'utils:csReason.new_episode',
  new_user_message: 'utils:csReason.new_user_message',
  incident_reply: 'utils:csReason.incident_reply',
  review_required: 'utils:csReason.review_required',
  no_retrieval_evidence: 'utils:csReason.no_retrieval_evidence',
  command_task_changed: 'utils:csReason.command_task_changed',
  clarify_exhausted: 'utils:csReason.clarify_exhausted',
  invalid_output: 'utils:csReason.invalid_output',
  unsupported_attachment: 'utils:csReason.unsupported_attachment',
};

export const csReasonText = (reason?: string): string => (reason ? (CS_REASON_KEYS[reason] ? i18n.t(CS_REASON_KEYS[reason]) : reason) : '');
