import React, { useEffect, useState } from 'react';
import dayjs from 'dayjs';
import { RefreshCw } from 'lucide-react';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  VeynodeLoadingLine,
} from '../../admin/ui';
import { ErrorState, FormField } from '../../admin/components';
import { DataTablePagination } from '../../admin/components/data/DataTablePagination';
import walletApi from '../../services/walletApi';
import type { Withdrawal, WalletSummary } from '../../services/walletApi';
import { siteData } from '../../services/siteApi';
import { showToast } from '../../components/Toast';
import DistributorBalanceHistory from './DistributorBalanceHistory';

const PAGE_SIZE = 10;
const ALL_STATUS_SENTINEL = '__all__';
const statusLabels = { pending: '待打款', processing: '处理中', paid: '已打款', rejected: '已驳回' };
const statusTones = {
  pending: 'warning',
  processing: 'primary',
  paid: 'success',
  rejected: 'danger',
} as const;
const channels = { alipay: '支付宝', wechat: '微信' };
type Action = 'withdraw' | 'transfer';
type Request = Parameters<typeof walletApi.create>[0];
const money = (amount: number) => amount.toFixed(2);
const time = (value?: string | null) => (value ? dayjs(value).format('YYYY-MM-DD HH:mm') : '—');

export default function DistributorWithdrawalPage({
  online,
  hasCards,
}: {
  online: boolean;
  hasCards: boolean;
}) {
  const [wallet, setWallet] = useState<WalletSummary | null>(null);
  const [summaryError, setSummaryError] = useState('');
  const [summaryLoading, setSummaryLoading] = useState(true);
  const [summaryRevision, refreshSummary] = useState(0);
  const [activityRevision, refreshActivity] = useState(0);
  const [action, setAction] = useState<Action | null>(null);
  const [amount, setAmount] = useState('');
  const [account, setAccount] = useState('');
  const [name, setName] = useState('');
  const [channel, setChannel] = useState<keyof typeof channels>('alipay');
  const [request, setRequest] = useState<Request | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setSummaryError('');
    setSummaryLoading(true);
    walletApi
      .wallet()
      .then(siteData)
      .then((data) => {
        if (active) setWallet(data);
      })
      .catch((err) => {
        if (active) setSummaryError(err instanceof Error ? err.message : '钱包概览加载失败');
      })
      .finally(() => {
        if (active) setSummaryLoading(false);
      });
    return () => {
      active = false;
    };
  }, [summaryRevision]);

  const open = (mode: Action) => {
    setAmount('');
    setAccount('');
    setName('');
    setChannel('alipay');
    setError('');
    setAction(mode);
  };
  const transfer = action === 'transfer';
  const limit = Number(transfer ? wallet?.transferable : wallet?.available);
  const minimum = transfer ? 0.01 : Number(wallet?.min_amount);
  const validAmount =
    /^\d+(\.\d{1,2})?$/.test(amount) && Number(amount) >= minimum && Number(amount) <= limit;
  const valid = validAmount && (transfer || !!account.trim());

  const submit = async () => {
    if (!action || busy || (!request && !valid)) return;
    const payload = request ?? {
      amount: money(Number(amount)),
      request_key: crypto.randomUUID(),
      recipient_type: channel,
      recipient: { account: account.trim(), name: name.trim() },
    };
    setRequest(payload);
    setBusy(true);
    setError('');
    try {
      const result = transfer
        ? await walletApi.transfer({ amount: payload.amount, request_key: payload.request_key })
        : await walletApi.create(payload);
      if (result.code === 20000) {
        const withdrawal: Withdrawal | undefined = transfer ? undefined : result.data;
        const success = withdrawal
          ? `提现申请 #${withdrawal.id} · ${statusLabels[withdrawal.status]}`
          : result.msg;
        showToast(success || (transfer ? '已转入进货余额' : '提现申请已提交'), 'success');
        setRequest(null);
        setAction(null);
        refreshSummary((value) => value + 1);
        refreshActivity((value) => value + 1);
      } else if (result.code === 20001 && !result.msg?.startsWith('服务器内部错误')) {
        setRequest(null);
        setError(result.msg || '操作失败，请核对后重试');
        refreshSummary((value) => value + 1);
      } else {
        setError('暂未确认操作结果，请用原申请重试，避免重复提交。');
      }
    } catch {
      setError('暂未确认操作结果，请用原申请重试，避免重复提交。');
    } finally {
      setBusy(false);
    }
  };

  const sales =
    online ||
    (!!wallet &&
      [wallet.earned_net, wallet.pending, wallet.paid, wallet.available, wallet.transferred].some(
        (value) => Number(value) !== 0,
      ));
  const cards =
    hasCards || (!!wallet && (Number(wallet.balance) > 0 || Number(wallet.transferred) > 0));

  return (
    <section className="space-y-5">
      {summaryError && (
        <ErrorState
          message={summaryError}
          onRetry={() => refreshSummary((value) => value + 1)}
        />
      )}
      {summaryLoading && <VeynodeLoadingLine label="正在读取钱包概览" />}
      {wallet && (
        <div className="grid gap-4 lg:grid-cols-2">
          {sales && (
            <Card>
              <CardContent className="space-y-3 p-5">
                <span className="block text-sm text-[var(--a-fg-muted)]">
                  {wallet.is_sub ? '我的累计收益' : '可提现收益'}
                </span>
                <strong className="block text-3xl font-bold tabular-nums text-[var(--a-success)]">
                  ¥{wallet.is_sub ? wallet.earned_net : wallet.available}
                </strong>
                {wallet.is_sub ? (
                  <p className="text-sm text-[var(--a-fg)]">
                    收益由上级代理线下支付，平台不受理提现。
                  </p>
                ) : (
                  <>
                    <p className="text-sm text-[var(--a-fg-muted)]">
                      本人累计 ¥{wallet.earned_net} · 待打款 ¥{wallet.pending} · 已打款 ¥
                      {wallet.paid}
                    </p>
                    {Number(wallet.sub_share) !== 0 && (
                      <p className="text-sm text-[var(--a-fg)]">
                        余额包含下级累计份额 ¥{wallet.sub_share}
                        ，平台打款给你后由你支付给下级。
                      </p>
                    )}
                    <div className="flex flex-wrap gap-2 pt-0.5">
                      {wallet.can_withdraw && (
                        <Button
                          variant="primary"
                          disabled={
                            summaryLoading ||
                            !!summaryError ||
                            Number(wallet.available) < Number(wallet.min_amount)
                          }
                          onClick={() => open('withdraw')}
                        >
                          申请提现
                        </Button>
                      )}
                      {wallet.can_transfer && (
                        <Button
                          variant="secondary"
                          disabled={
                            summaryLoading ||
                            !!summaryError ||
                            Number(wallet.transferable) <= 0
                          }
                          onClick={() => open('transfer')}
                        >
                          转为进货余额
                        </Button>
                      )}
                    </div>
                    <p className="text-xs text-[var(--a-fg-muted)]">
                      {wallet.can_withdraw
                        ? `最低提现 ¥${wallet.min_amount}`
                        : '当前未开通平台提现'}
                      {wallet.can_transfer && ` · 可划转 ¥${wallet.transferable}`}
                    </p>
                  </>
                )}
              </CardContent>
            </Card>
          )}
          {cards && (
            <Card>
              <CardContent className="space-y-3 p-5">
                <span className="block text-sm text-[var(--a-fg-muted)]">进货余额</span>
                <strong className="block text-3xl font-bold tabular-nums text-[var(--a-fg)]">
                  ¥{wallet.balance}
                </strong>
                <p className="text-sm text-[var(--a-fg-muted)]">
                  仅用于采购卡密 · 累计转入 ¥{wallet.transferred}
                </p>
              </CardContent>
            </Card>
          )}
          {!sales && !cards && (
            <p className="text-sm text-[var(--a-fg-muted)]">当前没有可显示的钱包余额或收益。</p>
          )}
        </div>
      )}

      {!wallet?.is_sub && <WithdrawalHistory key={activityRevision} showEmpty={sales} />}
      {cards && <DistributorBalanceHistory revision={activityRevision} />}

      <Dialog
        open={!!action}
        onOpenChange={(isOpen) => {
          if (!isOpen && !request) setAction(null);
        }}
      >
        <DialogContent
          size="sm"
          hideClose={!!request}
          onInteractOutside={request ? (event) => event.preventDefault() : undefined}
          onEscapeKeyDown={request ? (event) => event.preventDefault() : undefined}
        >
          <DialogHeader>
            <DialogTitle>{transfer ? '转入进货余额' : '申请提现'}</DialogTitle>
          </DialogHeader>
          <DialogBody className="space-y-3.5">
            <p className="text-sm text-[var(--a-fg-muted)]">
              {transfer
                ? '转入后只能用于进货，不可撤回。'
                : '提交后冻结申请金额，管理员将按下方信息打款，请仔细核对收款人和账号。'}
            </p>
            {error && <Alert tone="danger" title={error} />}

            <FormField
              label="金额（元）"
              required
              hint={`最低 ¥${money(minimum)}，当前可用 ¥${money(limit)}`}
            >
              <div className="flex items-center gap-2">
                <Input
                  inputMode="decimal"
                  value={amount}
                  onChange={(event) => setAmount(event.target.value)}
                  readOnly={!!request}
                  placeholder="0.00"
                />
                <Button
                  variant="secondary"
                  disabled={!!request || limit < minimum}
                  onClick={() => setAmount(money(limit))}
                >
                  {transfer ? '全部转入' : '全部提现'}
                </Button>
              </div>
            </FormField>

            {validAmount && (
              <p className="text-xs leading-relaxed text-[var(--a-fg-muted)]">
                本次{transfer ? '转入' : '提现'}后剩余{transfer ? '可划转' : '可提现'} ¥
                {money(limit - Number(amount))}
                {transfer &&
                  wallet &&
                  `，进货余额预计为 ¥${money(Number(wallet.balance) + Number(amount))}`}
                。
              </p>
            )}

            {!transfer && (
              <>
                <FormField label="收款方式" required>
                  <Select
                    value={channel}
                    onValueChange={(value) =>
                      setChannel(value === 'wechat' ? 'wechat' : 'alipay')
                    }
                    disabled={!!request}
                  >
                    <SelectTrigger aria-label="收款方式">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="alipay">支付宝</SelectItem>
                      <SelectItem value="wechat">微信</SelectItem>
                    </SelectContent>
                  </Select>
                </FormField>

                <FormField label={`${channels[channel]}收款账号`} required>
                  <Input
                    maxLength={120}
                    required
                    readOnly={!!request}
                    value={account}
                    onChange={(event) => setAccount(event.target.value)}
                  />
                </FormField>

                <FormField label="收款人姓名（选填）">
                  <Input
                    maxLength={120}
                    readOnly={!!request}
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                  />
                </FormField>
              </>
            )}
          </DialogBody>
          <DialogFooter>
            <Button variant="ghost" disabled={!!request} onClick={() => setAction(null)}>
              取消
            </Button>
            <Button
              variant="primary"
              disabled={!request && !valid}
              loading={busy}
              onClick={() => void submit()}
            >
              {request
                ? '重试原申请'
                : `确认${transfer ? '转入' : '提现'}${valid ? ` ¥${money(Number(amount))}` : ''}`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}

function WithdrawalHistory({ showEmpty }: { showEmpty: boolean }) {
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const [revision, refresh] = useState(0);
  const [rows, setRows] = useState<Withdrawal[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    walletApi
      .list({ current_page: page, page_size: PAGE_SIZE, status: status || undefined })
      .then((result) => {
        const data = siteData(result);
        if (!active) return;
        setRows(data);
        setTotal(result.total ?? 0);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : '提现记录加载失败');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [page, status, revision]);

  if (!showEmpty && total === 0 && !status && !error) return null;

  return (
    <Card className="overflow-hidden">
      <CardHeader className="items-center">
        <CardTitle>提现记录</CardTitle>
        <div className="flex items-center gap-2">
          <Select
            value={status || ALL_STATUS_SENTINEL}
            onValueChange={(value) => {
              setStatus(value === ALL_STATUS_SENTINEL ? '' : value);
              setPage(1);
            }}
          >
            <SelectTrigger aria-label="提现状态" className="h-7 w-32 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL_STATUS_SENTINEL}>全部状态</SelectItem>
              <SelectItem value="pending">待打款</SelectItem>
              <SelectItem value="processing">处理中</SelectItem>
              <SelectItem value="paid">已打款</SelectItem>
              <SelectItem value="rejected">已驳回</SelectItem>
            </SelectContent>
          </Select>
          <Button
            size="xs"
            variant="secondary"
            disabled={loading}
            onClick={() => refresh((value) => value + 1)}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            刷新
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {error ? (
          <Alert tone="danger" title={error} />
        ) : loading ? (
          <div className="py-4">
            <VeynodeLoadingLine label="正在读取提现记录" />
          </div>
        ) : !rows.length ? (
          <p className="text-sm text-[var(--a-fg-muted)]">暂无符合条件的提现记录</p>
        ) : (
          <ul className="divide-y divide-[var(--a-border)]">
            {rows.map((row) => (
              <li
                key={row.id}
                className="flex flex-wrap items-start justify-between gap-2 py-3 text-sm first:pt-0 last:pb-0"
              >
                <div className="min-w-0">
                  <p className="font-medium text-[var(--a-fg)]">
                    {channels[row.recipient_type]} {row.recipient_snapshot.account}
                  </p>
                  <p className="text-xs text-[var(--a-fg-muted)]">
                    申请 #{row.id} · {time(row.created_at)}
                  </p>
                  {row.reject_reason && (
                    <p className="break-words text-xs text-[var(--a-danger)]">
                      驳回原因：{row.reject_reason}
                    </p>
                  )}
                  {row.paid_at && (
                    <p className="text-xs text-[var(--a-fg-muted)]">
                      打款时间：{time(row.paid_at)}
                    </p>
                  )}
                  {row.payment_reference && (
                    <p className="break-all text-xs text-[var(--a-fg-muted)]">
                      打款凭证：{row.payment_reference}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <strong className="tabular-nums text-[var(--a-fg)]">¥{row.amount}</strong>
                  <Badge tone={statusTones[row.status]}>{statusLabels[row.status]}</Badge>
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
      {total > PAGE_SIZE && (
        <DataTablePagination
          page={page}
          pageSize={PAGE_SIZE}
          totalCount={total}
          pageSizeOptions={[PAGE_SIZE]}
          loading={loading}
          onPageChange={setPage}
        />
      )}
    </Card>
  );
}
