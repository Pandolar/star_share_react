import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Alert, Button, Card, CardBody, Input, Spinner } from '@heroui/react';
import { AlertCircle, CheckCircle2 } from 'lucide-react';
import { useWhiteLabel } from '../../contexts/WhiteLabelContext';
import { exchangeUserApi, userAuthApi, userInfoApi } from '../../services/userApi';
import { PENDING_REDEEM_CODE_KEY, redeemPreviewApi, type RedeemPreview } from '../../services/redeemApi';
import { toast } from '../../utils/toast';
import { UserAgreementConsent, useUserAgreementRequirement } from '../../components/UserAgreementConsent';
import { siteBrand } from '../../utils/siteBrand';

const RedeemPage: React.FC<{ embedded?: boolean }> = ({ embedded = false }) => {
  const site = useWhiteLabel();
  const brand = siteBrand(site);
  const navigate = useNavigate();
  const [code, setCode] = useState('');
  const [preview, setPreview] = useState<RedeemPreview | null>(null);
  const [account, setAccount] = useState<{ username: string; email: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [redeemed, setRedeemed] = useState(false);
  const [agreementAccepted, setAgreementAccepted] = useState(true);
  const { isRequired: agreementRequired } = useUserAgreementRequirement();
  const Root = embedded ? 'section' : 'main';
  const changeCode = () => {
    sessionStorage.removeItem(PENDING_REDEEM_CODE_KEY);
    setPreview(null);
    setError('');
    setRedeemed(false);
    setCode('');
  };
  const paste = async () => {
    try {
      setCode((await navigator.clipboard.readText()).trim());
      setError('');
    } catch { setError('请长按输入框选择粘贴'); }
  };


  const loadPreview = useCallback(async (candidate: string) => {
    if (!userAuthApi.isAuthenticated()) {
      sessionStorage.setItem(PENDING_REDEEM_CODE_KEY, candidate);
      navigate('/login?fromurl=%2Fredeem', { replace: true });
      return;
    }
    setBusy(true);
    setError('');
    setPreview(null);
    try {
      const [previewResponse, userResponse] = await Promise.all([
        redeemPreviewApi.preview(candidate),
        userInfoApi.getUserInfo(),
      ]);
      if (previewResponse.code !== 20000 || !previewResponse.data) throw new Error(previewResponse.msg || '无法查询激活码');
      if (userResponse.code !== 20000 || !userResponse.data) throw new Error(userResponse.msg || '无法确认当前账号');
      setPreview(previewResponse.data);
      setAccount({ username: userResponse.data.username, email: userResponse.data.email });
      if (!embedded) sessionStorage.setItem(PENDING_REDEEM_CODE_KEY, candidate);
    } catch (err) {
      setError(err instanceof Error ? err.message : '查询失败，请稍后重试');
    } finally {
      setBusy(false);
    }
  }, [navigate, embedded]);

  useEffect(() => {
    if (embedded || site.loading || site.error || !site.features.cdk_exchange) return;
    const stored = sessionStorage.getItem(PENDING_REDEEM_CODE_KEY);
    if (!stored || !userAuthApi.isAuthenticated()) return;
    setCode(stored);
    void loadPreview(stored);
  }, [embedded, site.loading, site.error, site.features.cdk_exchange, loadPreview]);

  const submitCode = (event: React.FormEvent) => {
    event.preventDefault();
    const candidate = code.trim();
    if (!candidate || busy) return;
    void loadPreview(candidate);
  };

  const confirmRedeem = async () => {
    if (!preview || !code.trim() || busy || redeemed) return;
    if (agreementRequired && !agreementAccepted) {
      setError('请先勾选同意《用户协议》');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const response = await exchangeUserApi.exchangeCdk(code.trim());
      if (response.code !== 20000) throw new Error(response.msg || '兑换失败');
      sessionStorage.removeItem(PENDING_REDEEM_CODE_KEY);
      setCode('');
      setRedeemed(true);
      toast.success('激活成功');
    } catch (err) {
      setError(err instanceof Error ? err.message : '兑换失败，请稍后重试');
    } finally {
      setBusy(false);
    }
  };

  if (site.loading) return <main className="flex min-h-screen items-center justify-center"><Spinner label="正在加载站点信息" /></main>;
  if (site.error) return <main className="mx-auto max-w-lg p-8" role="alert"><Alert color="warning" title="暂时无法确认本站配置">请刷新页面后重试。</Alert></main>;
  if (!site.features.cdk_exchange) return <p role="alert" className="p-6 text-center">当前站点暂未开放兑换。</p>;

  return (
    <Root className={embedded ? 'py-4' : 'min-h-screen bg-default-50 px-4 py-12'}>
      <div className="mx-auto max-w-xl space-y-6">
        <header className="text-center">
          {site.isAgentStorefront && site.logo_url && <img src={site.logo_url} alt="" className="mx-auto mb-4 h-12 w-12 rounded-xl object-contain" />}
          {site.isAgentStorefront && brand && <p className="mb-2 text-sm text-default-500">{brand}</p>}
          <h1 className="text-2xl font-semibold text-default-900">{embedded && site.features.online_purchase ? '激活你的套餐' : '兑换激活码'}</h1>
          {!redeemed && <p className="mt-2 text-default-600">查询激活码权益后，确认账号再完成兑换。</p>}
        </header>
        <Card><CardBody className="gap-5 p-4 sm:p-8">
          {redeemed ? (
            <div className="space-y-4 text-center">
              <CheckCircle2 className="mx-auto h-12 w-12 text-success" />
              <h2 className="text-xl font-semibold">兑换成功</h2>
              <p className="text-default-600">{preview?.package_name} · {preview?.period_text}</p>
              <div className="flex flex-wrap justify-center gap-2">
                {site.isAgentStorefront && <Button as={Link} to="/jumpns" color="primary">进入服务</Button>}
                <Button as={Link} to="/user-center" variant={site.isAgentStorefront ? 'flat' : 'solid'} color="primary">前往个人中心</Button>
                {embedded && <Button variant="light" onPress={changeCode}>继续兑换</Button>}
              </div>
            </div>
          ) : (
            <>
              {!preview ? (
                <form onSubmit={submitCode} className="space-y-4">
                  <Input label="激活码" placeholder="请输入激活码" value={code} onValueChange={setCode} isDisabled={busy} isRequired autoComplete="off" endContent={embedded && <button type="button" className="min-h-11 shrink-0 text-sm text-primary" disabled={busy} onClick={paste}>粘贴</button>} />
                  <Button type="submit" color="primary" fullWidth isLoading={busy} isDisabled={!code.trim()}>查询激活码</Button>
                </form>
              ) : (
                <div className="space-y-5">
                  <section className="rounded-xl bg-default-50 p-4">
                    <h2 className="mb-3 font-semibold">请确认兑换信息</h2>
                    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
                      <dt className="text-default-500">账号</dt><dd className="break-all font-medium">{account?.email?.replace(/^(.).*(?=@)/, '$1***') || account?.username}</dd>
                      <dt className="text-default-500">套餐</dt><dd>{preview.package_name}</dd>
                      <dt className="text-default-500">有效期</dt><dd>{preview.period_text}</dd>
                      {preview.expires_at && <><dt className="text-default-500">兑换截止</dt><dd>{preview.expires_at}</dd></>}
                    </dl>
                  </section>
                  <UserAgreementConsent isSelected={agreementAccepted} onValueChange={setAgreementAccepted} />
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <Button variant="flat" fullWidth isDisabled={busy} onPress={changeCode}>更换激活码</Button>
                    <Button color="primary" fullWidth isLoading={busy} isDisabled={agreementRequired && !agreementAccepted} onPress={() => void confirmRedeem()}>确认兑换</Button>
                  </div>
                </div>
              )}
              {error && <Alert color="danger" title={error} icon={<AlertCircle className="h-4 w-4" />} />}
              {!userAuthApi.isAuthenticated() && <p className="text-center text-sm text-default-500">兑换前需要先登录。<Link to="/login?fromurl=%2Fredeem" className="text-primary">去登录</Link></p>}
            </>
          )}
        </CardBody></Card>
      </div>
    </Root>
  );
};

export default RedeemPage;
