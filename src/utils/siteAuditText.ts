import type { SiteAuditLog } from '../types/site';
import { siteFeatureLabels } from '../types/site';

/** 站点修改记录 → 人话；旧记录同样适用（只读 before/after，不依赖后端额外字段） */
const fieldLabels: Record<string, string> = {
  name: '站点名称', branding: '品牌展示', logo_url: 'Logo', customer_service_url: '客服链接',
  notice_mode: '公告来源', notice: '公告内容', sales_mode: '销售方式', status: '经营状态', domains: '域名',
  commission_enabled: '在线收益', commission_mode: '收益规则', commission_rate: '基础分成比例',
  min_profit_amount: '最低收益（元）', premium_fee_rate: '溢价服务费率', rule_version: '规则版本',
};
const valueLabels: Record<string, Record<string, string>> = {
  branding: { white_label: '白牌', branded: '显示平台品牌' },
  notice_mode: { inherit: '使用默认公告', custom: '自定义', hidden: '不显示' },
  sales_mode: { cdk: '纯卡密', online: '在线购买', hybrid: '在线 + 卡密' },
  status: { active: '生效', paused: '暂停', pending_approval: '待审批' },
  commission_enabled: { true: '开启', false: '关闭' },
  commission_mode: { spread: '参考价差额分成', rate: '比例分成', margin: '成本价分成' },
};
const actionLabels: Record<string, string> = { create: '创建站点', propose: '申请站点', update: '修改站点设置', 'packages.update': '修改套餐与售价', 'pricing.adjusted': '售价与预计收益变更' };

type Row = Record<string, unknown>;
const asRecord = (value: unknown): Row => (value && typeof value === 'object' && !Array.isArray(value) ? value as Row : {});
const show = (field: string, value: unknown) => {
  if (value === null || value === undefined || value === '') return '空';
  if (Array.isArray(value)) return value.join('、') || '空';
  return valueLabels[field]?.[String(value)] || String(value);
};
const price = (value: unknown) => (value === null || value === undefined ? '跟随参考价' : `固定售价 ¥${value}`);

function packageChanges(before: Row, after: Row): string[] {
  const list = (payload: Row) => (Array.isArray(payload.items) ? payload.items as Row[] : []);
  const old = new Map(list(before).map((item) => [item.package_id, item]));
  const lines: string[] = [];
  for (const item of list(after)) {
    const prev = old.get(item.package_id);
    if (!prev) continue;
    const name = `「${String(item.name ?? `套餐 #${item.package_id}`)}」`;
    if (prev.custom_price !== item.custom_price) lines.push(`${name}${price(prev.custom_price)} → ${price(item.custom_price)}`);
    if (prev.enabled !== item.enabled) lines.push(`${name}${item.enabled ? '上架' : '下架'}`);
    if (prev.allowed !== item.allowed) lines.push(`${name}${item.allowed ? '获得授权' : '取消授权'}`);
    for (const [key, label] of [['min_price', '最低可售'], ['max_price', '最高可售'], ['extra_min_price', '手动最低价'], ['min_net_amount', '基础结算价'], ['commission_rate_override', '单品基础分成比例']] as const) {
      if (key in item && prev[key] !== item[key]) lines.push(`${name}${label} ${show(key, prev[key])} → ${show(key, item[key])}`);
    }
  }
  return lines;
}

function siteChanges(before: Row, after: Row): string[] {
  const lines: string[] = [];
  for (const [field, label] of Object.entries(fieldLabels)) {
    if (!(field in after) || JSON.stringify(before[field]) === JSON.stringify(after[field])) continue;
    lines.push(field === 'notice' ? '公告内容已更新' : `${label}：${show(field, before[field])} → ${show(field, after[field])}`);
  }
  const oldFeatures = asRecord(before.features); const newFeatures = asRecord(after.features);
  for (const key of Object.keys(newFeatures)) {
    if (oldFeatures[key] !== newFeatures[key]) lines.push(`${newFeatures[key] ? '开启' : '关闭'}「${siteFeatureLabels[key] || key}」`);
  }
  return lines;
}

export function describeSiteAudit(entry: SiteAuditLog): { title: string; lines: string[] } {
  const before = asRecord(entry.before_data); const after = asRecord(entry.after_data);
  const adjusted = entry.action === 'pricing.adjusted' ? asRecord(entry).changes : undefined;
  const lines = Array.isArray(adjusted) ? adjusted.map((change) => {
    const row = asRecord(change);
    return `「${row.name}」售价 ¥${row.old_price} → ¥${row.new_price}，预计收益 ¥${row.old_profit} → ¥${row.new_profit}（${row.reason}）`;
  }) : entry.action === 'packages.update' ? packageChanges(before, after) : entry.action === 'update' ? siteChanges(before, after) : [];
  return { title: actionLabels[entry.action] || entry.action, lines };
}
