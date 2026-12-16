/// <reference lib="es2020.bigint" />
import siteApi, { siteData } from '../../services/siteApi';
import type { PackageEarning, SitePackage } from '../../types/site';

const hundred = BigInt(100);

export function cents(input: string) {
  const match = /^(-?)(\d*)(?:\.(\d{0,2}))?$/.exec(input.trim());
  if (!match || !(match[2] || match[3])) return null;
  return BigInt(`${match[1]}${match[2] || '0'}${(match[3] || '').padEnd(2, '0')}`);
}

export function decimal(amount: bigint) {
  const digits = String(amount < BigInt(0) ? -amount : amount).padStart(3, '0');
  return `${amount < BigInt(0) ? '-' : ''}${digits.slice(0, -2)}.${digits.slice(-2)}`;
}

export function yen(amount: string) {
  const value = cents(amount);
  return `¥${value === null ? amount : decimal(value)}`;
}

export function percent(rate: string) {
  const [whole, fraction = ''] = rate.split('.');
  const digits = fraction.padEnd(2, '0');
  const value = `${whole}${digits.slice(0, 2)}`.replace(/^0+(?=\d)/, '');
  const rest = digits.slice(2).replace(/0+$/, '');
  return `${value}${rest ? `.${rest}` : ''}%`;
}

export function samePrice(a: string | null, b: string | null) {
  if (a === b) return true;
  if (a === null || b === null) return false;
  const value = cents(a);
  return value !== null && value === cents(b);
}

export function priceError(row: SitePackage, customPrice: string | null) {
  if (row.quote?.conflict || (row.max_price !== null && cents(row.max_price)! < cents(row.min_price)!)) {
    return '最高价低于最低可售价，请联系管理员调整。';
  }
  const amount = cents(customPrice ?? row.main_price);
  if (amount === null || amount <= BigInt(0)) return '请输入大于 0、且最多两位小数的价格。';
  if (amount < cents(row.min_price)!) {
    if (samePrice(row.main_price, row.min_price)) return `参考价 ${yen(row.main_price)} 已是最低可售价，请跟随参考价或适当加价。`;
    return `最低可售 ${yen(row.min_price)}，${customPrice === null ? '请设置固定售价' : '请提高售价'}。`;
  }
  if (row.max_price !== null && amount > cents(row.max_price)!) {
    return `最高可售 ${yen(row.max_price)}，${customPrice === null ? '请设置固定售价' : '请降低售价'}。`;
  }
  return '';
}

export function clampedPrice(row: SitePackage, price: string | null) {
  const amount = cents(price ?? row.main_price)!;
  const min = cents(row.min_price)!;
  const max = row.max_price === null ? null : cents(row.max_price)!;
  if (row.quote?.conflict || (max !== null && max < min)) return null;
  if (amount < min) return decimal(min);
  if (max !== null && amount > max) return decimal(max);
  return price;
}

export function fromReference(row: SitePackage, percentOffset: bigint) {
  const divisor = hundred * hundred;
  const product = cents(row.main_price)! * (divisor + percentOffset);
  const rounded = ((product < BigInt(0) ? -product : product) + divisor / BigInt(2)) / divisor;
  return decimal(product < BigInt(0) ? -rounded : rounded);
}

export function estimatedProfit(earning?: PackageEarning | null) {
  return earning && !earning.out_of_range && !earning.without_invite.rejected && earning.mode !== 'none'
    ? yen(earning.without_invite.mine) : '—';
}

export type QuoteInput = { package_id: number; price?: string | null; target_profit?: string };

export function isPricingConflict(error: unknown) {
  return error instanceof Error && /站点配置已被其他操作更新|站点配置已更新|站点设置已变更|参考价或可售范围已更新|409/.test(error.message);
}

export async function fetchPriceEstimates(siteId: number, revision: number, items: QuoteInput[]) {
  const result = siteData(await siteApi.previewEarnings(siteId, revision, items));
  if (result.site_revision !== revision) throw new Error('站点设置已变更，请刷新后重新试算。');
  return new Map(result.items.map((item) => [item.package_id, item]));
}

export function quoteError(row: SitePackage, price: string | null, earning?: PackageEarning) {
  if (!earning) return '没有收到商品试算结果。';
  if (!samePrice(price ?? row.main_price, earning.price) || !samePrice(row.main_price, earning.main_price)
      || !samePrice(row.min_price, earning.min_price) || !samePrice(row.max_price, earning.max_price)) {
    throw new Error('参考价或可售范围已更新，请刷新后重新试算。');
  }
  return earning.out_of_range || earning.without_invite.rejected ? '此售价无法成交，请选择其他价格。' : '';
}

export type PriceDraft = { kind: 'single'; packageId: number; mode: 'follow' | 'fixed' | 'target'; value: string };
export type BatchScope = 'selected' | 'filtered' | 'all';
export type BatchOperation = 'follow' | 'percentUp' | 'percentDown' | 'fixedUp' | 'fixedDown' | 'min' | 'target';
export type BatchDraft = { kind: 'batch'; scope: BatchScope; operation: BatchOperation; value: string; ids: number[] };
export type PricingDraft = { status: Record<number, boolean>; revision: number; editor?: PriceDraft | BatchDraft };

// Memory also keeps drafts available on same-page navigation when browser storage is disabled.
const pricingDrafts = new Map<string, PricingDraft>();

export function readPricingDraft(key: string, revision: number): PricingDraft {
  const cached = pricingDrafts.get(key);
  if (cached) return cached;
  try {
    const stored = sessionStorage.getItem(key);
    if (stored) return JSON.parse(stored);
  } catch { /* Browser storage is optional. */ }
  return { status: {}, revision };
}

export function storePricingDraft(key: string, draft: PricingDraft) {
  const dirty = Boolean(draft.editor || Object.keys(draft.status).length);
  if (dirty) pricingDrafts.set(key, draft);
  else pricingDrafts.delete(key);
  try {
    if (dirty) sessionStorage.setItem(key, JSON.stringify(draft));
    else sessionStorage.removeItem(key);
  } catch { /* Keep the in-memory copy. */ }
}
