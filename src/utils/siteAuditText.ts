import type { SiteAuditLog } from '../types/site';
import { siteFeatureLabels } from '../types/site';

/** 站点修改记录 → 人话；旧记录同样适用（只读 before/after，不依赖后端额外字段） */
const fieldLabels: Record<string, string> = {
  name: '站点名称', branding: '品牌展示', logo_url: 'Logo', customer_service_url: '客服链接',
  notice_mode: '公告来源', notice: '公告内容', sales_mode: '销售方式', status: '经营状态', domains: '域名',
};
const valueLabels: Record<string, Record<string, string>> = {
  branding: { white_label: '白牌', branded: '显示平台品牌' },
  notice_mode: { inherit: '沿用主站', custom: '自定义', hidden: '不显示' },
  sales_mode: { cdk: '纯卡密', online: '在线购买', hybrid: '在线 + 卡密' },
  status: { active: '生效', paused: '暂停', pending_approval: '待审批' },
};
const actionLabels: Record<string, string> = { create: '创建站点', propose: '申请站点', update: '修改站点设置', 'packages.update': '修改套餐与售价' };

type Row = Record<string, unknown>;
const asRecord = (value: unknown): Row => (value && typeof value === 'object' && !Array.isArray(value) ? value as Row : {});
const show = (field: string, value: unknown) => {
  if (value === null || value === undefined || value === '') return '空';
  if (Array.isArray(value)) return value.join('、') || '空';
  return valueLabels[field]?.[String(value)] || String(value);
};
const price = (value: unknown) => (value === null || value === undefined ? '主站价' : `¥${value}`);

function packageChanges(before: Row, after: Row): string[] {
  const list = (payload: Row) => (Array.isArray(payload.items) ? payload.items as Row[] : []);
  const old = new Map(list(before).map((item) => [item.package_id, item]));
  const lines: string[] = [];
  for (const item of list(after)) {
    const prev = old.get(item.package_id);
    if (!prev) continue;
    const name = `「${String(item.name ?? `套餐 #${item.package_id}`)}」`;
    if (prev.custom_price !== item.custom_price) lines.push(`${name}售价 ${price(prev.custom_price)} → ${price(item.custom_price)}`);
    if (prev.enabled !== item.enabled) lines.push(`${name}${item.enabled ? '上架' : '下架'}`);
    if (prev.allowed !== item.allowed) lines.push(`${name}${item.allowed ? '获得授权' : '取消授权'}`);
    for (const [key, label] of [['min_price', '最低售价'], ['max_price', '最高售价'], ['min_net_amount', '成本价']] as const) {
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
  const lines = entry.action === 'packages.update' ? packageChanges(before, after) : entry.action === 'update' ? siteChanges(before, after) : [];
  return { title: actionLabels[entry.action] || entry.action, lines };
}
