import React, { useEffect, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { useTranslation } from 'react-i18next';
import { RefreshCw } from 'lucide-react';
import siteApi, { siteData, type SiteApiResponse } from '../../../services/siteApi';
import type { DistributorOption, ImpactPreview, SpreadQuote } from '../../../types/site';
import i18n from '../../../i18n';
import { FormField, LoadingState } from '../../components';
import {
  Alert,
  Button,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../ui';

/** Detects form edits and warns before browser unload. */
export function useUnsavedGuard(snapshot: string, enabled = true) {
  const initial = useRef(snapshot);
  const [dirty, setDirty] = useState(false);
  const dirtyRef = useRef(false);
  dirtyRef.current = dirty;

  useEffect(() => {
    const changed = enabled && snapshot !== initial.current;
    setDirty(changed);
  }, [snapshot, enabled]);

  useEffect(() => {
    if (!enabled) return;
    const handler = (e: BeforeUnloadEvent) => {
      if (!dirtyRef.current) return;
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [enabled]);

  return {
    dirty,
    reset: (next?: string) => {
      initial.current = next ?? snapshot;
      setDirty(false);
    },
  };
}

export function useDebouncedValue<T>(value: T, delay = 300) {
  const [out, setOut] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setOut(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return out;
}

export function percent(rate: string) {
  const [whole, fraction = ''] = rate.split('.');
  const digits = fraction.padEnd(2, '0');
  const value = `${whole}${digits.slice(0, 2)}`.replace(/^0+(?=\d)/, '');
  const rest = digits.slice(2).replace(/0+$/, '');
  return `${value}${rest ? `.${rest}` : ''}%`;
}

export interface SpreadRule {
  commission_rate: string;
  min_profit_amount: string;
  premium_fee_rate: string;
}

const validRate = (value: string) => /^(0(\.\d{1,6})?|1(\.0{1,6})?)$/.test(value);

export const validRule = (rule: SpreadRule) =>
  validRate(rule.commission_rate) &&
  validRate(rule.premium_fee_rate) &&
  /^\d{1,8}(\.\d{1,2})?$/.test(rule.min_profit_amount);

export function AdminRateInput({
  label,
  value,
  onChange,
  readOnly,
  inherit,
}: {
  label: string;
  value: string | null;
  onChange: (rate: string | null) => void;
  readOnly?: boolean;
  inherit?: string;
}) {
  const [text, setText] = useState<string | null>(null);
  const invalid = value !== null && !validRate(value);

  return (
    <FormField label={label} error={invalid ? '0–100，最多四位小数' : undefined}>
      <Input
        inputMode="decimal"
        readOnly={readOnly}
        endIcon={<span className="text-xs text-[var(--a-fg-muted)]">%</span>}
        className="text-right tabular-nums"
        placeholder={inherit ? `继承 ${percent(inherit)}` : undefined}
        value={text ?? (value ? percent(value).slice(0, -1) : '')}
        onBlur={() => {
          if (!invalid) setText(null);
        }}
        onChange={(e) => {
          const raw = e.target.value;
          setText(raw);
          if (inherit && !raw) onChange(null);
          else {
            onChange(
              /^\d{1,3}(\.\d{0,4})?$/.test(raw) && Number(raw) <= 100
                ? (Number(raw) / 100).toFixed(6)
                : '',
            );
          }
        }}
      />
    </FormField>
  );
}

export function AdminSpreadFields({
  rule,
  onChange,
  readOnly,
}: {
  rule: SpreadRule;
  onChange: (patch: Partial<SpreadRule>) => void;
  readOnly?: boolean;
}) {
  const invalidMinProfit = !/^\d{1,8}(\.\d{1,2})?$/.test(rule.min_profit_amount);

  return (
    <div className="space-y-2">
      <div className="grid gap-3 md:grid-cols-3">
        <AdminRateInput
          label="基础分成比例"
          value={rule.commission_rate}
          onChange={(rate) => onChange({ commission_rate: rate ?? '' })}
          readOnly={readOnly}
        />
        <FormField
          label="分销商最低收益（元）"
          error={invalidMinProfit ? '请输入有效金额（最多两位小数）' : undefined}
        >
          <Input
            type="number"
            min="0"
            step="0.01"
            readOnly={readOnly}
            className="text-right tabular-nums"
            value={rule.min_profit_amount}
            onChange={(e) => onChange({ min_profit_amount: e.target.value })}
          />
        </FormField>
        <AdminRateInput
          label="超额服务费率"
          value={rule.premium_fee_rate}
          onChange={(rate) => onChange({ premium_fee_rate: rate ?? '' })}
          readOnly={readOnly}
        />
      </div>
      <p className="text-xs leading-5 text-[var(--a-fg-muted)]">
        按参考价卖，分销商拿基础分成。降价从分销收益中扣，最低可售为结算底价加最低收益，默认不超过参考价。只对高出参考价的部分收服务费。
      </p>
    </div>
  );
}

export function AdminQuoteResult({ quote }: { quote: SpreadQuote }) {
  return (
    <div>
      <dl className="grid grid-cols-[1fr_auto] gap-x-3 text-xs leading-5 tabular-nums text-[var(--a-fg-muted)]">
        <dt>结算底价</dt>
        <dd className="text-right text-[var(--a-fg)]">¥{quote.floor}</dd>
        <dt>最低可售</dt>
        <dd className="text-right text-[var(--a-fg)]">¥{quote.min_price}</dd>
        {!quote.out_of_range && (
          <>
            <dt>超额服务费</dt>
            <dd className="text-right text-[var(--a-fg)]">¥{quote.premium_fee}</dd>
            <dt>平台</dt>
            <dd className="text-right text-[var(--a-fg)]">¥{quote.platform}</dd>
            <dt className="font-semibold text-[var(--a-success)]">分销收益</dt>
            <dd className="text-right font-semibold text-[var(--a-success)]">¥{quote.commission}</dd>
          </>
        )}
      </dl>
      {quote.out_of_range && (
        <p className="mt-1 text-xs font-medium text-[var(--a-danger)]">
          {quote.conflict ? '上下限冲突，将暂停新售' : '售价超出允许范围'}
        </p>
      )}
    </div>
  );
}

type QuoteParams = Parameters<typeof siteApi.quote>[0];

function LiveQuoteInner({ params }: { params: QuoteParams }) {
  const [quote, setQuote] = useState<SpreadQuote>();
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const { main_price, price, rate, min_profit_amount, premium_fee_rate, extra_min_price, max_price } =
    params;

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      siteApi
        .quote({
          main_price,
          price,
          rate,
          min_profit_amount,
          premium_fee_rate,
          extra_min_price,
          max_price,
        })
        .then(siteData)
        .then((data) => {
          if (active) setQuote(data);
        })
        .catch((reason) => {
          if (active) setError(reason instanceof Error ? reason.message : '暂时无法试算');
        });
    }, 300);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [main_price, price, rate, min_profit_amount, premium_fee_rate, extra_min_price, max_price, retry]);

  if (error) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs text-[var(--a-danger)]">
        {error}
        <Button
          size="xs"
          variant="ghost"
          onClick={() => {
            setError('');
            setRetry((n) => n + 1);
          }}
        >
          重试
        </Button>
      </span>
    );
  }
  return quote ? (
    <AdminQuoteResult quote={quote} />
  ) : (
    <span role="status" className="text-xs text-[var(--a-fg-muted)]">
      正在试算…
    </span>
  );
}

export function AdminLiveQuote(params: QuoteParams) {
  return <LiveQuoteInner key={JSON.stringify(params)} params={params} />;
}

export function AdminTrialPrice({ rule }: { rule: SpreadRule }) {
  const [reference, setReference] = useState('100');
  const [price, setPrice] = useState('120');

  return (
    <div className="space-y-3 rounded-xl border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-4">
      <h4 className="text-sm font-medium text-[var(--a-fg)]">
        每单分账试算{' '}
        <span className="text-xs font-normal text-[var(--a-fg-muted)]">仅作示例，不修改套餐</span>
      </h4>
      <div className="grid gap-3 sm:grid-cols-2">
        <FormField label="参考价（元）">
          <Input
            type="number"
            className="text-right tabular-nums"
            value={reference}
            onChange={(e) => setReference(e.target.value)}
          />
        </FormField>
        <FormField label="试算售价（元）">
          <Input
            type="number"
            className="text-right tabular-nums"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
          />
        </FormField>
      </div>
      {validRule(rule) ? (
        <AdminLiveQuote
          main_price={reference}
          price={price}
          rate={rule.commission_rate}
          min_profit_amount={rule.min_profit_amount}
          premium_fee_rate={rule.premium_fee_rate}
        />
      ) : (
        <p className="text-xs text-[var(--a-fg-muted)]">填好有效的分账规则后可试算。</p>
      )}
    </div>
  );
}

type SelectedProduct = { id: number; package_name: string; price?: string | number };

export function AdminQuoteList({
  rule,
  products,
}: {
  rule: SpreadRule;
  products: SelectedProduct[];
}) {
  const prices = JSON.stringify(products.map((p) => [p.id, String(p.price)]));
  const { commission_rate: rate, min_profit_amount, premium_fee_rate } = rule;
  const key = JSON.stringify([prices, rate, min_profit_amount, premium_fee_rate]);
  const [state, setState] = useState<{ key: string; quotes?: SpreadQuote[]; error?: string }>();
  const [retry, setRetry] = useState(0);
  const valid = validRule(rule) && products.length > 0;

  useEffect(() => {
    if (!valid) return;
    let active = true;
    const timer = window.setTimeout(async () => {
      const selected: [number, string][] = JSON.parse(prices);
      try {
        const quotes: SpreadQuote[] = [];
        for (let start = 0; active && start < selected.length; start += 100) {
          const batch = selected.slice(start, start + 100).map(([, price]) => ({
            main_price: price,
            price,
            rate,
            min_profit_amount,
            premium_fee_rate,
          }));
          quotes.push(...siteData(await siteApi.quoteBatch(batch)));
        }
        if (active) setState({ key, quotes });
      } catch (e) {
        if (active) setState({ key, error: e instanceof Error ? e.message : '暂时无法试算' });
      }
    }, 300);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [valid, key, prices, rate, min_profit_amount, premium_fee_rate, retry]);

  if (!valid) return null;
  if (!state || state.key !== key) {
    return (
      <p role="status" className="text-xs text-[var(--a-fg-muted)]">
        正在试算 {products.length} 个商品…
      </p>
    );
  }
  if (state.error) {
    return (
      <div className="flex items-center gap-2 text-xs text-[var(--a-danger)]">
        <span>{state.error}</span>
        <Button
          size="xs"
          variant="outline"
          onClick={() => {
            setState(undefined);
            setRetry((n) => n + 1);
          }}
        >
          重试
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {products.map((product, i) => (
        <div
          key={product.id}
          className="rounded-lg border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-3"
        >
          <p className="mb-1.5 flex flex-wrap justify-between gap-x-3 text-sm font-medium text-[var(--a-fg)]">
            <span>{product.package_name}</span>
            <span className="ml-auto text-right tabular-nums text-[var(--a-fg-muted)]">
              参考价 ¥{product.price}
            </span>
          </p>
          {state.quotes && state.quotes[i] && <AdminQuoteResult quote={state.quotes[i]} />}
        </div>
      ))}
    </div>
  );
}

export function AdminPriceImpactSummary({ impacts }: ImpactPreview) {
  const { t } = useTranslation('utils');
  if (!impacts.length) {
    return <p className="text-xs text-[var(--a-fg-muted)]">{t('priceImpact.empty')}</p>;
  }
  const sites = new Set(impacts.map((row) => row.site_id)).size;
  const changed = impacts.filter((row) => Number(row.old_price) !== Number(row.new_price)).length;
  const paused = impacts.filter((row) => row.reason.includes('暂停')).length;

  return (
    <div className="space-y-2 text-sm">
      <p className="text-[var(--a-fg)]">
        {t('priceImpact.summary', { sites, total: impacts.length, changed })}
      </p>
      {paused > 0 && (
        <p className="font-medium text-[var(--a-danger)]">
          {t('priceImpact.paused', { paused })}
        </p>
      )}
      <ul className="divide-y divide-[var(--a-border)] rounded-lg border border-[var(--a-border)] bg-[var(--a-surface-subtle)] px-3 text-xs">
        {impacts.map((row) => (
          <li key={`${row.site_id}-${row.package_id}`} className="space-y-1 py-2.5">
            <div className="flex flex-wrap justify-between gap-1">
              <strong className="text-[var(--a-fg)]">
                {row.site_name} · {row.name}
              </strong>
              <span className="text-[var(--a-fg-muted)]">{row.reason}</span>
            </div>
            <div className="flex flex-wrap gap-x-6 tabular-nums text-[var(--a-fg-muted)]">
              <span>{t('priceImpact.priceChange', { old: row.old_price, new: row.new_price })}</span>
              <span>
                {t('priceImpact.profitChange', { old: row.old_profit, new: row.new_profit })}
              </span>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function useAdminPriceReview() {
  const { t } = useTranslation('utils');
  const [result, setResult] = useState<ImpactPreview>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [request, setRequest] = useState<() => Promise<SiteApiResponse<ImpactPreview>>>();

  useEffect(() => {
    if (!request) return;
    let active = true;
    request()
      .then(siteData)
      .then((data) => {
        if (!data.impact_token || !Array.isArray(data.impacts)) {
          throw new Error(i18n.t('utils:priceImpact.previewMissing'));
        }
        if (active) setResult(data);
      })
      .catch((e) => {
        if (active) {
          setError(e instanceof Error ? e.message : i18n.t('utils:priceImpact.previewFailed'));
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [request]);

  const start = (load?: () => Promise<SiteApiResponse<ImpactPreview>>) => {
    setResult(undefined);
    setError('');
    setLoading(Boolean(load));
    setRequest(() => load);
  };

  return {
    start,
    token: result?.impact_token,
    blocked: Boolean(request) && !result,
    content: loading ? (
      <LoadingState label={t('priceImpact.checking')} />
    ) : error ? (
      <Alert tone="danger" title={error}>
        <div className="mt-2">
          <Button size="xs" variant="outline" onClick={() => start(() => request!())}>
            <RefreshCw className="h-3.5 w-3.5" />
            {t('priceImpact.retry')}
          </Button>
        </div>
      </Alert>
    ) : (
      result && <AdminPriceImpactSummary {...result} />
    ),
  };
}

export function AdminDistributorSelect({
  value,
  disabled = false,
  onChange,
  label = '所属代理',
  emptyLabel = '未分配',
  description = '更改归属不改变历史订单。',
  hideLabel = false,
}: {
  value: number | null;
  disabled?: boolean;
  onChange: (distributorId: number | null) => void;
  label?: string;
  emptyLabel?: string;
  description?: string;
  hideLabel?: boolean;
}) {
  const [options, setOptions] = useState<DistributorOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const response = await siteApi.listDistributorOptions();
      setOptions(siteData(response));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '代理选项加载失败');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  if (error) {
    return (
      <Alert tone="danger" title="无法加载代理选项">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span>{error}</span>
          <Button size="xs" variant="outline" onClick={() => void load()}>
            重试
          </Button>
        </div>
      </Alert>
    );
  }

  const selectEl = (
    <Select
      value={value === null ? 'unassigned' : String(value)}
      disabled={disabled || loading}
      onValueChange={(next) => onChange(next === 'unassigned' ? null : Number(next))}
    >
      <SelectTrigger aria-label={label}>
        <SelectValue placeholder={loading ? '正在加载代理选项…' : emptyLabel} />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="unassigned">{emptyLabel}</SelectItem>
        {loading && value !== null && (
          <SelectItem value={String(value)}>已选代理 #{value}</SelectItem>
        )}
        {options.map((option) => {
          const enabled = option.status === 1;
          return (
            <SelectItem key={option.id} value={String(option.id)} disabled={!enabled}>
              {option.username} · #{option.id} ·{' '}
              {option.parent_distributor_id === null ? '一级代理' : '二级代理'}
              {enabled ? '' : '（已禁用）'}
            </SelectItem>
          );
        })}
      </SelectContent>
    </Select>
  );

  if (hideLabel) return selectEl;

  return (
    <FormField label={label} hint={loading ? '正在加载代理选项…' : description || undefined}>
      {selectEl}
    </FormField>
  );
}

export const AdminMarkdownPreview: React.FC<{ children: string }> = ({ children }) => (
  <div className="space-y-3 text-sm leading-relaxed text-[var(--a-fg)]">
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      components={{
        h1: ({ children: heading }) => (
          <h1 className="border-b border-[var(--a-border)] pb-2 text-xl font-bold text-[var(--a-fg)]">
            {heading}
          </h1>
        ),
        h2: ({ children: heading }) => (
          <h2 className="mt-4 text-lg font-semibold text-[var(--a-fg)]">{heading}</h2>
        ),
        h3: ({ children: heading }) => (
          <h3 className="mt-3 text-base font-medium text-[var(--a-fg)]">{heading}</h3>
        ),
        p: ({ children: paragraph }) => (
          <p className="leading-relaxed text-[var(--a-fg-muted)]">{paragraph}</p>
        ),
        ul: ({ children: list }) => (
          <ul className="list-inside list-disc space-y-1 text-[var(--a-fg-muted)]">{list}</ul>
        ),
        ol: ({ children: list }) => (
          <ol className="list-inside list-decimal space-y-1 text-[var(--a-fg-muted)]">{list}</ol>
        ),
        li: ({ children: item }) => <li className="pl-1">{item}</li>,
        blockquote: ({ children: quote }) => (
          <blockquote className="rounded-r-lg border-l-4 border-[var(--a-primary)] bg-[var(--a-primary-soft)] py-2 pl-4 text-[var(--a-fg)]">
            {quote}
          </blockquote>
        ),
        code: ({ children: code, ...props }) =>
          (props as { inline?: boolean }).inline ? (
            <code className="rounded bg-[var(--a-surface-subtle)] px-1.5 py-0.5 font-mono text-xs text-[var(--a-primary-text)]">
              {code}
            </code>
          ) : (
            <code className="block overflow-x-auto rounded-lg border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-3 font-mono text-xs text-[var(--a-fg)]">
              {code}
            </code>
          ),
        strong: ({ children: text }) => (
          <strong className="font-semibold text-[var(--a-fg)]">{text}</strong>
        ),
        a: ({ href, children: link }) => (
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[var(--a-primary-text)] underline hover:opacity-80"
          >
            {link}
          </a>
        ),
      }}
    >
      {children}
    </ReactMarkdown>
  </div>
);
