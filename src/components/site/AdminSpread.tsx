import { useEffect, useState } from 'react';
import { Button, Input } from '@heroui/react';
import siteApi, { siteData } from '../../services/siteApi';
import type { SpreadQuote } from '../../types/site';
import { percent } from './distributorPricing';

export interface SpreadRule {
  commission_rate: string;
  min_profit_amount: string;
  premium_fee_rate: string;
}

const validRate = (value: string) => /^(0(\.\d{1,6})?|1(\.0{1,6})?)$/.test(value);
export const validRule = (rule: SpreadRule) => validRate(rule.commission_rate) && validRate(rule.premium_fee_rate)
  && /^\d{1,8}(\.\d{1,2})?$/.test(rule.min_profit_amount);

export function RateInput({ label, value, onChange, readOnly, inherit }: {
  label: string; value: string | null; onChange: (rate: string | null) => void; readOnly?: boolean; inherit?: string;
}) {
  const [text, setText] = useState<string | null>(null);
  const invalid = value !== null && !validRate(value);
  return <Input size="sm" label={label} inputMode="decimal" endContent="%" classNames={{ input: 'text-right tabular-nums' }} isReadOnly={readOnly}
    placeholder={inherit ? `继承 ${percent(inherit)}` : undefined} isInvalid={invalid} errorMessage={invalid ? '0–100，最多四位小数' : undefined}
    value={text ?? (value ? percent(value).slice(0, -1) : '')} onBlur={() => { if (!invalid) setText(null); }}
    onValueChange={raw => {
      setText(raw);
      if (inherit && !raw) onChange(null);
      else onChange(/^\d{1,3}(\.\d{0,4})?$/.test(raw) && Number(raw) <= 100 ? (Number(raw) / 100).toFixed(6) : '');
    }} />;
}

export function SpreadFields({ rule, onChange, readOnly }: {
  rule: SpreadRule; onChange: (patch: Partial<SpreadRule>) => void; readOnly?: boolean;
}) {
  return <div className="space-y-2">
    <div className="grid gap-3 md:grid-cols-3">
      <RateInput label="基础分成比例" value={rule.commission_rate} onChange={rate => onChange({ commission_rate: rate ?? '' })} readOnly={readOnly} />
      <Input size="sm" label="分销商最低收益（元）" type="number" min="0" step="0.01" classNames={{ input: 'text-right tabular-nums' }} value={rule.min_profit_amount} isReadOnly={readOnly}
        isInvalid={!/^\d{1,8}(\.\d{1,2})?$/.test(rule.min_profit_amount)} onValueChange={min_profit_amount => onChange({ min_profit_amount })} />
      <RateInput label="超额服务费率" value={rule.premium_fee_rate} onChange={rate => onChange({ premium_fee_rate: rate ?? '' })} readOnly={readOnly} />
    </div>
    <p className="text-xs leading-5 text-default-500">按参考价卖，分销商拿基础分成。降价从分销收益中扣，最低可售为结算底价加最低收益，默认不超过参考价。只对高出参考价的部分收服务费。</p>
  </div>;
}

type Params = Parameters<typeof siteApi.quote>[0];
function LiveQuote({ params }: { params: Params }) {
  const [quote, setQuote] = useState<SpreadQuote>();
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const { main_price, price, rate, min_profit_amount, premium_fee_rate, extra_min_price, max_price } = params;
  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      siteApi.quote({ main_price, price, rate, min_profit_amount, premium_fee_rate, extra_min_price, max_price })
        .then(siteData).then(data => { if (active) setQuote(data); })
        .catch(reason => { if (active) setError(reason instanceof Error ? reason.message : '暂时无法试算'); });
    }, 300);
    return () => { active = false; window.clearTimeout(timer); };
  }, [main_price, price, rate, min_profit_amount, premium_fee_rate, extra_min_price, max_price, retry]);
  if (error) return <span className="text-danger">{error} <Button size="sm" variant="light" onPress={() => { setError(''); setRetry(n => n + 1); }}>重试</Button></span>;
  return quote ? <QuoteResult quote={quote} /> : <span role="status">正在试算…</span>;
}

export function QuoteResult({ quote }: { quote: SpreadQuote }) {
  return <div>
    <dl className="grid grid-cols-[1fr_auto] gap-x-3 text-xs leading-5 tabular-nums">
      <dt>结算底价</dt><dd className="text-right">¥{quote.floor}</dd>
      <dt>最低可售</dt><dd className="text-right">¥{quote.min_price}</dd>
      {!quote.out_of_range && <>
        <dt>超额服务费</dt><dd className="text-right">¥{quote.premium_fee}</dd>
        <dt>平台</dt><dd className="text-right">¥{quote.platform}</dd>
        <dt className="font-semibold text-success-700">分销收益</dt><dd className="text-right font-semibold text-success-700">¥{quote.commission}</dd>
      </>}
    </dl>
    {quote.out_of_range && <p className="text-danger">{quote.conflict ? '上下限冲突，将暂停新售' : '售价超出允许范围'}</p>}
  </div>;
}

export function AdminQuote(params: Params) {
  return <LiveQuote key={JSON.stringify(params)} params={params} />;
}

export function TrialPrice({ rule }: { rule: SpreadRule }) {
  const [reference, setReference] = useState('100');
  const [price, setPrice] = useState('120');
  return <div className="space-y-3 rounded-xl border border-default-200 p-4">
    <h4 className="font-medium">每单分账试算 <span className="text-xs text-default-500">仅作示例，不修改套餐</span></h4>
    <div className="flex gap-3"><Input size="sm" type="number" label="参考价（元）" classNames={{ input: 'text-right tabular-nums' }} value={reference} onValueChange={setReference} />
      <Input size="sm" type="number" label="试算售价（元）" classNames={{ input: 'text-right tabular-nums' }} value={price} onValueChange={setPrice} /></div>
    {validRule(rule) ? <AdminQuote main_price={reference} price={price} rate={rule.commission_rate} min_profit_amount={rule.min_profit_amount} premium_fee_rate={rule.premium_fee_rate} /> : <p className="text-xs text-default-500">填好有效的分账规则后可试算。</p>}
  </div>;
}


type SelectedProduct = { id: number; package_name: string; price?: string | number };
export function AdminQuoteList({ rule, products }: { rule: SpreadRule; products: SelectedProduct[] }) {
  const prices = JSON.stringify(products.map(p => [p.id, String(p.price)]));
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
          const batch = selected.slice(start, start + 100).map(([, price]) => ({ main_price: price, price, rate, min_profit_amount, premium_fee_rate }));
          quotes.push(...siteData(await siteApi.quoteBatch(batch)));
        }
        if (active) setState({ key, quotes });
      } catch (e) {
        if (active) setState({ key, error: e instanceof Error ? e.message : '暂时无法试算' });
      }
    }, 300);
    return () => { active = false; window.clearTimeout(timer); };
  }, [valid, key, prices, rate, min_profit_amount, premium_fee_rate, retry]);
  if (!valid) return null;
  if (!state || state.key !== key) return <p role="status">正在试算 {products.length} 个商品…</p>;
  if (state.error) return <p className="text-danger">{state.error}<Button size="sm" onPress={() => { setState(undefined); setRetry(n => n + 1); }}>重试</Button></p>;
  return <div className="space-y-2">{products.map((product, i) => <div key={product.id} className="rounded-lg border border-default-200 p-3">
    <p className="flex flex-wrap justify-between gap-x-3"><span>{product.package_name}</span><span className="ml-auto text-right tabular-nums">参考价 ¥{product.price}</span></p>
    {state.quotes && <QuoteResult quote={state.quotes[i]} />}
  </div>)}</div>;
}
