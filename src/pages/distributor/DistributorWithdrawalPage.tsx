import React, { useEffect, useState } from 'react';
import { Alert, Button, Card, CardBody, Chip, Input, Modal, ModalBody, ModalContent, ModalFooter, ModalHeader, Pagination, Select, SelectItem, Spinner } from '@heroui/react';
import dayjs from 'dayjs';
import walletApi from '../../services/walletApi';
import type { Withdrawal, WalletSummary } from '../../services/walletApi';
import { siteData } from '../../services/siteApi';
import { showToast } from '../../components/Toast';
import DistributorBalanceHistory from './DistributorBalanceHistory';

const PAGE_SIZE = 10;
const statusLabels = { pending: '待打款', processing: '处理中', paid: '已打款', rejected: '已驳回' };
const statusColors = { pending: 'warning', processing: 'primary', paid: 'success', rejected: 'danger' } as const;
const channels = { alipay: '支付宝', wechat: '微信' };
type Action = 'withdraw' | 'transfer';
type Request = Parameters<typeof walletApi.create>[0];
const money = (amount: number) => amount.toFixed(2);
const time = (value?: string | null) => value ? dayjs(value).format('YYYY-MM-DD HH:mm') : '—';

export default function DistributorWithdrawalPage({ online, hasCards }: { online: boolean; hasCards: boolean }) {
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
        walletApi.wallet().then(siteData).then(data => { if (active) setWallet(data); }).catch(error => {
            if (active) setSummaryError(error instanceof Error ? error.message : '钱包概览加载失败');
        }).finally(() => { if (active) setSummaryLoading(false); });
        return () => { active = false; };
    }, [summaryRevision]);

    const open = (mode: Action) => {
        setAmount(''); setAccount(''); setName(''); setChannel('alipay'); setError(''); setAction(mode);
    };
    const transfer = action === 'transfer';
    const limit = Number(transfer ? wallet?.transferable : wallet?.available);
    const minimum = transfer ? 0.01 : Number(wallet?.min_amount);
    const validAmount = /^\d+(\.\d{1,2})?$/.test(amount) && Number(amount) >= minimum && Number(amount) <= limit;
    const valid = validAmount && (transfer || !!account.trim());

    const submit = async () => {
        if (!action || busy || (!request && !valid)) return;
        const payload = request ?? { amount: money(Number(amount)), request_key: crypto.randomUUID(), recipient_type: channel,
            recipient: { account: account.trim(), name: name.trim() } };
        setRequest(payload);
        setBusy(true);
        setError('');
        try {
            const result = transfer ? await walletApi.transfer({ amount: payload.amount, request_key: payload.request_key }) : await walletApi.create(payload);
            if (result.code === 20000) {
                const withdrawal: Withdrawal | undefined = transfer ? undefined : result.data;
                const success = withdrawal ? `提现申请 #${withdrawal.id} · ${statusLabels[withdrawal.status]}` : result.msg;
                showToast(success || (transfer ? '已转入进货余额' : '提现申请已提交'), 'success');
                setRequest(null); setAction(null);
                refreshSummary(value => value + 1); refreshActivity(value => value + 1);
            } else if (result.code === 20001 && !result.msg?.startsWith('服务器内部错误')) {
                setRequest(null);
                setError(result.msg || '操作失败，请核对后重试');
                refreshSummary(value => value + 1);
            } else {
                setError('暂未确认操作结果，请用原申请重试，避免重复提交。');
            }
        } catch {
            setError('暂未确认操作结果，请用原申请重试，避免重复提交。');
        } finally { setBusy(false); }
    };

    const sales = online || (!!wallet && [wallet.earned_net, wallet.pending, wallet.paid, wallet.available, wallet.transferred].some(value => Number(value) !== 0));
    const cards = hasCards || (!!wallet && (Number(wallet.balance) > 0 || Number(wallet.transferred) > 0));
    return <section className="space-y-5">
        {summaryError && <Alert color="danger" title={summaryError} endContent={<Button size="sm" variant="flat" onPress={() => refreshSummary(value => value + 1)}>重试概览</Button>} />}
        {summaryLoading && <Spinner label="正在读取钱包概览" />}
        {wallet && <div className="grid gap-4 lg:grid-cols-2">
            {sales && <Card shadow="sm"><CardBody className="gap-3 p-5">
                <span className="text-default-500">{wallet.is_sub ? '我的累计收益' : '可提现收益'}</span>
                <strong className="text-3xl text-success tabular-nums">¥{wallet.is_sub ? wallet.earned_net : wallet.available}</strong>
                {wallet.is_sub ? <p className="text-sm">收益由上级代理线下支付，平台不受理提现。</p> : <>
                    <p className="text-sm text-default-500">本人累计 ¥{wallet.earned_net} · 待打款 ¥{wallet.pending} · 已打款 ¥{wallet.paid}</p>
                    {Number(wallet.sub_share) !== 0 && <p className="text-sm">余额包含下级累计份额 ¥{wallet.sub_share}，平台打款给你后由你支付给下级。</p>}
                    <div className="flex flex-wrap gap-2">
                        {wallet.can_withdraw && <Button color="primary" isDisabled={summaryLoading || !!summaryError || Number(wallet.available) < Number(wallet.min_amount)} onPress={() => open('withdraw')}>申请提现</Button>}
                        {wallet.can_transfer && <Button variant="flat" isDisabled={summaryLoading || !!summaryError || Number(wallet.transferable) <= 0} onPress={() => open('transfer')}>转为进货余额</Button>}
                    </div>
                    <p className="text-xs text-default-500">{wallet.can_withdraw ? `最低提现 ¥${wallet.min_amount}` : '当前未开通平台提现'}{wallet.can_transfer && ` · 可划转 ¥${wallet.transferable}`}</p>
                </>}
            </CardBody></Card>}
            {cards && <Card shadow="sm"><CardBody className="gap-3 p-5">
                <span className="text-default-500">进货余额</span>
                <strong className="text-3xl tabular-nums">¥{wallet.balance}</strong>
                <p className="text-sm text-default-500">仅用于采购卡密 · 累计转入 ¥{wallet.transferred}</p>
            </CardBody></Card>}
            {!sales && !cards && <p className="text-sm text-default-500">当前没有可显示的钱包余额或收益。</p>}
        </div>}
        {!wallet?.is_sub && <WithdrawalHistory key={activityRevision} showEmpty={sales} />}
        {cards && <DistributorBalanceHistory revision={activityRevision} />}
        <Modal isOpen={!!action} onClose={() => setAction(null)} isDismissable={!request} hideCloseButton={!!request} isKeyboardDismissDisabled={!!request}>
            <ModalContent>
                <ModalHeader>{transfer ? '转入进货余额' : '申请提现'}</ModalHeader>
                <ModalBody>
                    <p className="text-sm">{transfer ? '转入后只能用于进货，不可撤回。' : '提交后冻结申请金额，管理员将按下方信息打款，请仔细核对收款人和账号。'}</p>
                    {error && <Alert color="danger" title={error} />}
                    <div className="flex items-start gap-2">
                        <Input label="金额（元）" inputMode="decimal" value={amount} onValueChange={setAmount} isReadOnly={!!request} description={`最低 ¥${money(minimum)}，当前可用 ¥${money(limit)}`} />
                        <Button variant="flat" isDisabled={!!request || limit < minimum} onPress={() => setAmount(money(limit))}>{transfer ? '全部转入' : '全部提现'}</Button>
                    </div>
                    {validAmount && <p className="text-sm text-default-500">本次{transfer ? '转入' : '提现'}后剩余{transfer ? '可划转' : '可提现'} ¥{money(limit - Number(amount))}{transfer && wallet && `，进货余额预计为 ¥${money(Number(wallet.balance) + Number(amount))}`}。</p>}
                    {!transfer && <>
                        <Select label="收款方式" selectedKeys={[channel]} onChange={event => setChannel(event.target.value === 'wechat' ? 'wechat' : 'alipay')} isDisabled={!!request} disallowEmptySelection>
                            <SelectItem key="alipay">支付宝</SelectItem><SelectItem key="wechat">微信</SelectItem>
                        </Select>
                        <Input label={`${channels[channel]}收款账号`} maxLength={120} isRequired isReadOnly={!!request} value={account} onValueChange={setAccount} />
                        <Input label="收款人姓名（选填）" maxLength={120} isReadOnly={!!request} value={name} onValueChange={setName} />
                    </>}
                </ModalBody>
                <ModalFooter>
                    <Button variant="light" isDisabled={!!request} onPress={() => setAction(null)}>取消</Button>
                    <Button color="primary" isDisabled={!request && !valid} isLoading={busy} onPress={() => void submit()}>{request ? '重试原申请' : `确认${transfer ? '转入' : '提现'}${valid ? ` ¥${money(Number(amount))}` : ''}`}</Button>
                </ModalFooter>
            </ModalContent>
        </Modal>
    </section>;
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
        setLoading(true); setError('');
        walletApi.list({ current_page: page, page_size: PAGE_SIZE, status: status || undefined }).then(result => {
            const data = siteData(result);
            if (!active) return;
            setRows(data); setTotal(result.total ?? 0);
        }).catch(error => {
            if (active) setError(error instanceof Error ? error.message : '提现记录加载失败');
        }).finally(() => { if (active) setLoading(false); });
        return () => { active = false; };
    }, [page, status, revision]);
    if (!showEmpty && total === 0 && !status && !error) return null;
    return <Card shadow="sm"><CardBody className="gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold">提现记录</h2>
            <div className="flex items-center gap-2">
                <Select size="sm" className="w-32" aria-label="提现状态" selectedKeys={[status || 'all']} disallowEmptySelection onChange={event => { setStatus(event.target.value === 'all' ? '' : event.target.value); setPage(1); }}>
                    <SelectItem key="all">全部状态</SelectItem>
                    <SelectItem key="pending">待打款</SelectItem><SelectItem key="processing">处理中</SelectItem>
                    <SelectItem key="paid">已打款</SelectItem><SelectItem key="rejected">已驳回</SelectItem>
                </Select>
                <Button size="sm" variant="flat" isDisabled={loading} onPress={() => refresh(value => value + 1)}>刷新</Button>
            </div>
        </div>
        {error ? <Alert color="danger" title={error} /> : loading ? <Spinner label="正在读取提现记录" /> : !rows.length ?
            <p className="text-sm text-default-500">暂无符合条件的提现记录</p> : <ul className="divide-y divide-divider">
                {rows.map(row => <li key={row.id} className="flex flex-wrap items-start justify-between gap-2 py-3 text-sm">
                    <div className="min-w-0">
                        <p className="font-medium">{channels[row.recipient_type]} {row.recipient_snapshot.account}</p>
                        <p className="text-xs text-default-500">申请 #{row.id} · {time(row.created_at)}</p>
                        {row.reject_reason && <p className="break-words text-danger">驳回原因：{row.reject_reason}</p>}
                        {row.paid_at && <p className="text-xs text-default-500">打款时间：{time(row.paid_at)}</p>}
                        {row.payment_reference && <p className="break-all text-xs text-default-500">打款凭证：{row.payment_reference}</p>}
                    </div>
                    <div className="flex items-center gap-2"><strong className="tabular-nums">¥{row.amount}</strong><Chip size="sm" variant="flat" color={statusColors[row.status]}>{statusLabels[row.status]}</Chip></div>
                </li>)}
            </ul>}
        {total > PAGE_SIZE && <Pagination size="sm" page={page} total={Math.ceil(total / PAGE_SIZE)} onChange={setPage} showControls />}
    </CardBody></Card>;
}
