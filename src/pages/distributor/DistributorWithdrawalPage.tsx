import React, { useEffect, useState } from 'react';
import { Alert, Button, Card, CardBody, Input, Modal, ModalBody, ModalContent, ModalFooter, ModalHeader, Pagination, Select, SelectItem, Spinner } from '@heroui/react';
import { useNavigate } from 'react-router-dom';
import walletApi, { Withdrawal, WalletSummary } from '../../services/walletApi';
import { siteData } from '../../services/siteApi';
import { showToast } from '../../components/Toast';

const labels = {pending: '待打款', processing: '处理中', paid: '已打款', rejected: '已驳回'};
type Action = 'withdraw' | 'transfer';

export default function DistributorWithdrawalPage({ online, hasCards }: {online: boolean; hasCards: boolean}) {
  const navigate = useNavigate();
  const [wallet, setWallet] = useState<WalletSummary | null>(null);
  const [rows, setRows] = useState<Withdrawal[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [revision, refresh] = useState(0);
  const [action, setAction] = useState<Action | null>(null);
  const [amount, setAmount] = useState('');
  const [account, setAccount] = useState('');
  const [name, setName] = useState('');
  const [type, setType] = useState<'alipay' | 'wechat'>('alipay');
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    setError('');
    Promise.all([walletApi.wallet(), walletApi.list({current_page: page, page_size: 10})]).then(([summary, history]) => {
      if (!active) return;
      setWallet(siteData(summary));
      setRows(siteData(history));
      setTotal(history.total || 0);
    }).catch(e => { if (active) setError(e.message || '钱包加载失败'); });
    return () => { active = false; };
  }, [page, revision]);
  const open = (mode: Action) => {
    setAmount(''); setName(''); setAccount(''); setKey(crypto.randomUUID()); setAction(mode);
  };
  const submit = async () => {
    if (!action || busy) return;
    setBusy(true);
    try {
      const payload = {amount, request_key: key};
      const result = action === 'transfer' ? await walletApi.transfer(payload) : await walletApi.create({
        ...payload, recipient_type: type, recipient: {account, name},
      });
      if (result.code !== 20000) throw new Error(result.msg || '操作失败');
      showToast(action === 'transfer' ? '已转入进货余额' : '已提交提现申请', 'success');
      setAction(null); setPage(1); refresh(v => v + 1);
    } catch (e) {
      showToast(e instanceof Error ? e.message : '提交未完成，请先核对流水', 'error');
    } finally { setBusy(false); }
  };
  if (error) return <Alert color="danger" title={error} endContent={<Button onPress={() => refresh(v => v + 1)}>重试</Button>} />;
  if (!wallet) return <Spinner label="正在读取钱包" />;
  const transfer = action === 'transfer';
  const limit = Number(transfer ? wallet.transferable : wallet.available);
  const minimum = transfer ? 0.01 : Number(wallet.min_amount);
  const valid = /^\d+(\.\d{1,2})?$/.test(amount) && Number(amount) >= minimum && Number(amount) <= limit && (transfer || Boolean(account.trim()));
  const sales = online || Number(wallet.earned_net) !== 0 || total > 0;
  return <section className="space-y-5">
    <div className="grid gap-4 lg:grid-cols-2">
      {sales && <Card shadow="sm"><CardBody className="gap-3 p-5">
        <span className="text-default-500">{wallet.is_sub ? '我的累计收益' : '可提现收益'}</span>
        <strong className="text-3xl text-success tabular-nums">¥{wallet.is_sub ? wallet.earned_net : wallet.available}</strong>
        {wallet.is_sub ? <p>由上级代理支付</p> : <>
          <p className="text-sm text-default-500">本人累计 ¥{wallet.earned_net} · 待打款 ¥{wallet.pending} · 已打款 ¥{wallet.paid}</p>
          {Number(wallet.sub_share) > 0 && <p className="text-sm">平台统一向你打款，含需自行支付给下级的累计份额 ¥{wallet.sub_share}。</p>}
          <div className="flex flex-wrap gap-2">
            {wallet.can_withdraw && <Button color="primary" onPress={() => open('withdraw')}>申请提现</Button>}
            {wallet.can_transfer && <Button variant="flat" onPress={() => open('transfer')}>转为进货余额</Button>}
          </div>
        </>}
      </CardBody></Card>}
      {(hasCards || Number(wallet.balance) > 0) && <Card shadow="sm"><CardBody className="gap-3 p-5">
        <span className="text-default-500">进货余额</span><strong className="text-3xl tabular-nums">¥{wallet.balance}</strong>
        <p className="text-sm text-default-500">仅用于采购卡密 · 累计转入 ¥{wallet.transferred}</p>
        {hasCards && <Button className="self-start" variant="flat" onPress={() => navigate('/distributor/cards')}>进货及余额流水</Button>}
      </CardBody></Card>}
    </div>
    {total > 0 && <div><h2 className="font-semibold">提现记录</h2>
      {rows.map(row => <div className="flex flex-wrap justify-between gap-2 py-3 border-b border-divider text-sm" key={row.id}>
        <span>#{row.id} · {row.created_at?.slice(0,16).replace('T',' ')}</span>
        <span>{row.recipient_type === 'wechat' ? '微信' : '支付宝'} {row.recipient_snapshot.account}</span>
        <strong>¥{row.amount}</strong><span>{labels[row.status]} {row.reject_reason || row.payment_reference}</span>
      </div>)}
      {total > 10 && <Pagination className="mt-3" page={page} total={Math.ceil(total / 10)} onChange={setPage} />}
    </div>}
    <Modal isOpen={!!action} onClose={() => setAction(null)} isDismissable={!busy} hideCloseButton={busy} isKeyboardDismissDisabled={busy}>
      <ModalContent><ModalHeader>{transfer ? '转入进货余额' : '申请提现'}</ModalHeader>
        <ModalBody>
          <p>{transfer ? '转入后只能用于进货，不可撤回。' : '提交后占用对应金额，由管理员手动打款。'}</p>
          <Input label="金额（元）" inputMode="decimal" value={amount} onValueChange={setAmount} description={`最低 ¥${minimum.toFixed(2)}，当前可用 ¥${limit.toFixed(2)}`} />
          {!transfer && <>
            <Select label="收款方式" selectedKeys={[type]} onChange={e => setType(e.target.value === 'wechat' ? 'wechat' : 'alipay')} disallowEmptySelection>
              <SelectItem key="alipay">支付宝</SelectItem><SelectItem key="wechat">微信</SelectItem>
            </Select>
            <Input label="收款账号" maxLength={120} isRequired value={account} onValueChange={setAccount} />
            <Input label="收款人姓名" maxLength={120} value={name} onValueChange={setName} />
          </>}
        </ModalBody>
        <ModalFooter><Button variant="light" isDisabled={busy} onPress={() => setAction(null)}>取消</Button>
          <Button color="primary" isDisabled={!valid} isLoading={busy} onPress={() => void submit()}>确认{transfer ? '转入' : '提现'}{valid ? ` ¥${amount}` : ''}</Button>
        </ModalFooter>
      </ModalContent>
    </Modal>
  </section>;
}
