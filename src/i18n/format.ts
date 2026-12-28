import i18n from './index';

export type DateInput = string | number | Date;

/** 业务时间一律按北京时间展示；语言随当前界面语言变化。 */
const TIME_ZONE = 'Asia/Shanghai';

function toDate(value: DateInput): Date {
  return value instanceof Date ? value : new Date(value);
}

function formatDateParts(value: DateInput, options: Intl.DateTimeFormatOptions): string {
  const date = toDate(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(i18n.language, { timeZone: TIME_ZONE, ...options }).format(date);
}

/** 2026-01-02 / Jan 2, 2026 */
export function formatDate(value: DateInput, options: Intl.DateTimeFormatOptions = {}): string {
  return formatDateParts(value, { year: 'numeric', month: '2-digit', day: '2-digit', ...options });
}

/** 2026-01-02 15:04 */
export function formatDateTime(value: DateInput, options: Intl.DateTimeFormatOptions = {}): string {
  return formatDateParts(value, { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false, ...options });
}

/** 15:04 */
export function formatTime(value: DateInput, options: Intl.DateTimeFormatOptions = {}): string {
  return formatDateParts(value, { hour: '2-digit', minute: '2-digit', hour12: false, ...options });
}

export function formatNumber(value: number, options: Intl.NumberFormatOptions = {}): string {
  return Number.isFinite(value) ? new Intl.NumberFormat(i18n.language, options).format(value) : '';
}

/** 金额币种固定为人民币。 */
export function formatMoney(value: number | string, options: Intl.NumberFormatOptions = {}): string {
  const amount = Number(value);
  return Number.isFinite(amount) ? `¥${formatNumber(amount, { minimumFractionDigits: 2, maximumFractionDigits: 2, ...options })}` : '';
}

export type DurationUnit = 'days' | 'hours' | 'minutes' | 'seconds';

export function formatDuration(unit: DurationUnit, count: number): string {
  return i18n.t(`common:duration.${unit}`, { count });
}

/** 中文按“折扣”表达（rate=0.85 → 8.5 折），英文按减免比例表达（15% off）。 */
export function formatDiscount(rate: number): string {
  return i18n.language === 'zh-CN'
    ? i18n.t('common:discount.payRate', { value: Number((rate * 10).toFixed(2)) })
    : i18n.t('common:discount.off', { value: Number(((1 - rate) * 100).toFixed(2)) });
}
