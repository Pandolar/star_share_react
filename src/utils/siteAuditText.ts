import type { SiteAuditLog } from '../types/site';
import { siteFeatureLabels } from '../types/site';
import i18n from '../i18n';

/** 站点修改记录 → 人话；旧记录同样适用（只读 before/after，不依赖后端额外字段） */
const fieldLabelKeys: Record<string, string> = {
  name: 'utils:siteAudit.field.name', branding: 'utils:siteAudit.field.branding', logo_url: 'utils:siteAudit.field.logo_url',
  customer_service_url: 'utils:siteAudit.field.customer_service_url', notice_mode: 'utils:siteAudit.field.notice_mode',
  notice: 'utils:siteAudit.field.notice', sales_mode: 'utils:siteAudit.field.sales_mode', status: 'utils:siteAudit.field.status',
  domains: 'utils:siteAudit.field.domains', commission_enabled: 'utils:siteAudit.field.commission_enabled',
  commission_mode: 'utils:siteAudit.field.commission_mode', commission_rate: 'utils:siteAudit.field.commission_rate',
  min_profit_amount: 'utils:siteAudit.field.min_profit_amount', premium_fee_rate: 'utils:siteAudit.field.premium_fee_rate',
  rule_version: 'utils:siteAudit.field.rule_version',
};
const valueLabelKeys: Record<string, Record<string, string>> = {
  branding: { white_label: 'utils:siteAudit.value.branding.white_label', branded: 'utils:siteAudit.value.branding.branded' },
  notice_mode: { inherit: 'utils:siteAudit.value.notice_mode.inherit', custom: 'utils:siteAudit.value.notice_mode.custom', hidden: 'utils:siteAudit.value.notice_mode.hidden' },
  sales_mode: { cdk: 'utils:siteAudit.value.sales_mode.cdk', online: 'utils:siteAudit.value.sales_mode.online', hybrid: 'utils:siteAudit.value.sales_mode.hybrid' },
  status: { active: 'utils:siteAudit.value.status.active', paused: 'utils:siteAudit.value.status.paused', pending_approval: 'utils:siteAudit.value.status.pending_approval' },
  commission_enabled: { true: 'utils:siteAudit.value.commission_enabled.true', false: 'utils:siteAudit.value.commission_enabled.false' },
  commission_mode: { spread: 'utils:siteAudit.value.commission_mode.spread', rate: 'utils:siteAudit.value.commission_mode.rate', margin: 'utils:siteAudit.value.commission_mode.margin' },
};
const actionLabelKeys: Record<string, string> = {
  create: 'utils:siteAudit.action.create', propose: 'utils:siteAudit.action.propose', update: 'utils:siteAudit.action.update',
  'packages.update': 'utils:siteAudit.action.packagesUpdate', 'pricing.adjusted': 'utils:siteAudit.action.pricingAdjusted',
};
const measureLabelKeys = [
  ['min_price', 'utils:siteAudit.measure.minPrice'],
  ['max_price', 'utils:siteAudit.measure.maxPrice'],
  ['extra_min_price', 'utils:siteAudit.measure.manualMinPrice'],
  ['min_net_amount', 'utils:siteAudit.measure.baseSettlementPrice'],
  ['commission_rate_override', 'utils:siteAudit.measure.itemCommissionRate'],
] as const;
const featureLabelKeys: Record<string, string> = {
  register: 'utils:siteAudit.feature.register', wechat_login: 'utils:siteAudit.feature.wechat_login',
  invite: 'utils:siteAudit.feature.invite', invite_rewards: 'utils:siteAudit.feature.invite_rewards',
  activity: 'utils:siteAudit.feature.activity', about: 'utils:siteAudit.feature.about',
  customer_service: 'utils:siteAudit.feature.customer_service', team: 'utils:siteAudit.feature.team',
  promotion_code: 'utils:siteAudit.feature.promotion_code', invoice: 'utils:siteAudit.feature.invoice',
  cashback_credit: 'utils:siteAudit.feature.cashback_credit', reset_quota: 'utils:siteAudit.feature.reset_quota',
};

type Row = Record<string, unknown>;
const asRecord = (value: unknown): Row => (value && typeof value === 'object' && !Array.isArray(value) ? value as Row : {});
const show = (field: string, value: unknown) => {
  if (value === null || value === undefined || value === '') return i18n.t('utils:siteAudit.empty');
  if (Array.isArray(value)) return value.join(i18n.t('utils:siteAudit.listSeparator')) || i18n.t('utils:siteAudit.empty');
  const key = valueLabelKeys[field]?.[String(value)];
  return key ? i18n.t(key) : String(value);
};
const price = (value: unknown) => (value === null || value === undefined
  ? i18n.t('utils:siteAudit.followReferencePrice')
  : i18n.t('utils:siteAudit.fixedPrice', { price: String(value) }));

function packageChanges(before: Row, after: Row): string[] {
  const list = (payload: Row) => (Array.isArray(payload.items) ? payload.items as Row[] : []);
  const old = new Map(list(before).map((item) => [item.package_id, item]));
  const lines: string[] = [];
  for (const item of list(after)) {
    const prev = old.get(item.package_id);
    if (!prev) continue;
    const name = i18n.t('utils:siteAudit.quoted', { name: String(item.name ?? i18n.t('utils:siteAudit.packageFallback', { id: String(item.package_id) })) });
    if (prev.custom_price !== item.custom_price) lines.push(i18n.t('utils:siteAudit.packagePriceChange', { name, before: price(prev.custom_price), after: price(item.custom_price) }));
    if (prev.enabled !== item.enabled) lines.push(i18n.t('utils:siteAudit.packageStatusChange', { name, status: i18n.t(item.enabled ? 'utils:siteAudit.listed' : 'utils:siteAudit.unlisted') }));
    if (prev.allowed !== item.allowed) lines.push(i18n.t('utils:siteAudit.packageStatusChange', { name, status: i18n.t(item.allowed ? 'utils:siteAudit.authorized' : 'utils:siteAudit.authorizationRevoked') }));
    for (const [key, labelKey] of measureLabelKeys) {
      if (key in item && prev[key] !== item[key]) lines.push(i18n.t('utils:siteAudit.packageMeasureChange', { name, label: i18n.t(labelKey), before: show(key, prev[key]), after: show(key, item[key]) }));
    }
  }
  return lines;
}

function siteChanges(before: Row, after: Row): string[] {
  const lines: string[] = [];
  for (const [field, labelKey] of Object.entries(fieldLabelKeys)) {
    if (!(field in after) || JSON.stringify(before[field]) === JSON.stringify(after[field])) continue;
    lines.push(field === 'notice' ? i18n.t('utils:siteAudit.noticeUpdated') : i18n.t('utils:siteAudit.siteFieldChange', { label: i18n.t(labelKey), before: show(field, before[field]), after: show(field, after[field]) }));
  }
  const oldFeatures = asRecord(before.features); const newFeatures = asRecord(after.features);
  for (const key of Object.keys(newFeatures)) {
    if (oldFeatures[key] !== newFeatures[key]) {
      const feature = featureLabelKeys[key] ? i18n.t(featureLabelKeys[key]) : (siteFeatureLabels[key] || key);
      lines.push(i18n.t('utils:siteAudit.featureChange', { status: i18n.t(newFeatures[key] ? 'utils:siteAudit.featureEnabled' : 'utils:siteAudit.featureDisabled'), feature }));
    }
  }
  return lines;
}

export function describeSiteAudit(entry: SiteAuditLog): { title: string; lines: string[] } {
  const before = asRecord(entry.before_data); const after = asRecord(entry.after_data);
  const adjusted = entry.action === 'pricing.adjusted' ? asRecord(entry).changes : undefined;
  const lines = Array.isArray(adjusted) ? adjusted.map((change) => {
    const row = asRecord(change);
    return i18n.t('utils:siteAudit.priceAdjustedLine', {
      name: i18n.t('utils:siteAudit.quoted', { name: String(row.name) }), oldPrice: String(row.old_price), newPrice: String(row.new_price),
      oldProfit: String(row.old_profit), newProfit: String(row.new_profit), reason: String(row.reason),
    });
  }) : entry.action === 'packages.update' ? packageChanges(before, after) : entry.action === 'update' ? siteChanges(before, after) : [];
  const actionKey = actionLabelKeys[entry.action];
  return { title: actionKey ? i18n.t(actionKey) : entry.action, lines };
}
