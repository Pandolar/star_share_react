import React, { useEffect, useState } from 'react';
import { useNavigate, useOutletContext, useSearchParams } from 'react-router-dom';
import { ShieldCheck, Ticket } from 'lucide-react';
import dayjs from 'dayjs';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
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
  Textarea,
  VeynodeLoadingLine,
} from '../../admin/ui';
import { ErrorState, FormField } from '../../admin/components';
import distributorApiService from '../../services/distributorApi';
import type {
  DistributorInfo,
  DistributorGenerateRequest,
  DistributorPackage,
} from '../../services/distributorApi';
import { showToast } from '../../components/Toast';
import walletApi from '../../services/walletApi';
import { siteData } from '../../services/siteApi';
import DistributorBalanceHistory from './DistributorBalanceHistory';

const formatDateTime = (value?: string | null) =>
  value && dayjs(value).isValid() ? dayjs(value).format('YYYY-MM-DD HH:mm') : '-';

const DistributorPurchasePage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const requestedPackageId = searchParams.get('package_id');
  const [loading, setLoading] = useState(true);
  const distributor = useOutletContext<DistributorInfo | null>();
  const [pageError, setPageError] = useState('');
  const [balance, setBalance] = useState(0);
  const [packages, setPackages] = useState<DistributorPackage[]>([]);
  const [genPackageId, setGenPackageId] = useState('');
  const [genCount, setGenCount] = useState<number>(1);
  const [genExpireDays, setGenExpireDays] = useState<number | undefined>(undefined);
  const [genRemarks, setGenRemarks] = useState('');
  const [generating, setGenerating] = useState(false);
  const [generateRequest, setGenerateRequest] = useState<DistributorGenerateRequest | null>(null);
  const [generateError, setGenerateError] = useState('');
  const [generateModalOpen, setGenerateModalOpen] = useState(false);

  const canGenerate =
    distributor?.can_generate_cdk === true &&
    !distributor.parent_distributor_id &&
    distributor.business_status === 'active';
  const selectedPackage = packages.find((item) => String(item.package_id) === genPackageId);
  const estimatedCost = Number(((selectedPackage?.unit_price || 0) * (genCount || 0)).toFixed(2));
  const balanceCoverage =
    estimatedCost > 0 ? Math.min(100, Math.round((balance / estimatedCost) * 100)) : 100;
  const discountActive = distributor?.discount_active !== false;

  const [revision, refresh] = useState(0);
  useEffect(() => {
    if (!canGenerate) return;
    let active = true;
    setLoading(true);
    setPageError('');
    Promise.all([walletApi.wallet(), distributorApiService.getPackages()])
      .then(([walletResult, packagesResult]) => {
        const wallet = siteData(walletResult);
        const available = siteData(packagesResult);
        if (!active) return;
        setBalance(Number(wallet.balance));
        setPackages(available);
        setGenPackageId((current) =>
          String(
            available.find((item) => String(item.package_id) === requestedPackageId)?.package_id ??
              available.find((item) => String(item.package_id) === current)?.package_id ??
              available[0]?.package_id ??
              '',
          ),
        );
      })
      .catch((error) => {
        if (active) setPageError(error instanceof Error ? error.message : '采购信息加载失败');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [canGenerate, distributor?.id, requestedPackageId, revision]);

  const openGenerateConfirmation = () => {
    if (!selectedPackage) {
      showToast('请选择套餐', 'warning');
      return;
    }
    if (!Number.isInteger(genCount) || genCount < 1 || genCount > 10000) {
      showToast('单次生成数量需为 1-10000 的整数', 'warning');
      return;
    }
    if (
      genExpireDays !== undefined &&
      (!Number.isInteger(genExpireDays) || genExpireDays < 0)
    ) {
      showToast('过期天数必须是大于等于 0 的整数', 'warning');
      return;
    }
    if (estimatedCost > balance) {
      showToast('余额不足，请联系管理员充值', 'error');
      return;
    }
    setGenerateError('');
    setGenerateModalOpen(true);
  };

  const handleGenerateCdk = async () => {
    if (!selectedPackage || generating) return;
    const request = generateRequest ?? {
      package_id: selectedPackage.package_id,
      number: genCount,
      expires_days: genExpireDays ?? null,
      remarks: genRemarks.trim() || undefined,
      request_key: crypto.randomUUID(),
      expected_price: selectedPackage.unit_price.toFixed(2),
    };
    setGenerateRequest(request);
    setGenerating(true);
    setGenerateError('');
    try {
      const response = await distributorApiService.generateCdk(request);
      if (response.code === 20000 && response.data?.batch_id) {
        const result = response.data;
        const next = new URLSearchParams(searchParams);
        next.set('tab', 'cdks');
        next.set('batch_id', result.batch_id);
        next.delete('package_id');
        showToast(
          result.replayed ? '已找回原批次，未重复扣款' : `已生成 ${result.count} 个卡密`,
          'success',
        );
        navigate({ search: next.toString() }, { replace: true, state: { generatedCdkBatch: result } });
      } else if (
        response.code === 20001 &&
        !response.msg?.startsWith('服务器内部错误') &&
        !response.msg?.startsWith('生成失败:')
      ) {
        setGenerateRequest(null);
        setGenerateError(response.msg || '生成失败，请返回核对');
      } else {
        setGenerateError('暂未确认生成结果，请用原请求重试，避免重复扣款。');
      }
    } catch {
      setGenerateError('暂未确认生成结果，请用原请求重试，避免重复扣款。');
    } finally {
      setGenerating(false);
    }
  };

  if (!distributor || (canGenerate && loading)) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <VeynodeLoadingLine label="正在加载卡密采购..." />
      </div>
    );
  }
  if (canGenerate && pageError) {
    return (
      <ErrorState
        message={`采购信息加载失败：${pageError}`}
        onRetry={() => refresh((value) => value + 1)}
      />
    );
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-[21px] font-bold tracking-[-0.015em] text-[var(--a-fg)]">卡密进货</h1>
          <p className="mt-1 text-sm text-[var(--a-fg-muted)]">
            用余额按<strong className="text-[var(--a-fg)]">进货价</strong>
            生成卡密，自己定价卖给客户，差价就是你的利润。进货价是「买卡密的折扣」，与站点在线销售的分成比例无关。
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={distributor.status === 1 ? 'success' : 'danger'}>
            账号{distributor.status === 1 ? '已启用' : '已停用'}
          </Badge>
          <Badge tone="violet">等级 L{distributor.level ?? 1}</Badge>
          {canGenerate && <Badge tone="success">余额 ¥{balance.toFixed(2)}</Badge>}
          {distributor.business_status && distributor.business_status !== 'active' && (
            <Badge tone="warning">
              经营状态：{distributor.business_status === 'paused' ? '已暂停' : '已关闭'}
            </Badge>
          )}
          {canGenerate && (
            <Badge tone={discountActive ? 'success' : 'warning'}>
              {discountActive
                ? `折扣至 ${distributor.expires_at ? formatDateTime(distributor.expires_at) : '永久'}`
                : '折扣已到期 · 按原价'}
            </Badge>
          )}
        </div>
      </header>

      {canGenerate ? (
        <div className="grid gap-6 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader className="flex-col items-start gap-1">
              <CardTitle className="flex items-center gap-2">
                <Ticket className="h-4 w-4 text-[var(--a-success)]" />
                用余额生成卡密
              </CardTitle>
              <CardDescription>
                {discountActive
                  ? '列表单价已按“专属套餐 → 专属整体 → 等级套餐 → 等级整体 → 原价”的优先级计算。'
                  : '分销商折扣已到期，当前可继续生成卡密，所有套餐均按原价结算。'}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {packages.length === 0 ? (
                <Alert tone="info" title="暂无可生成套餐">
                  当前没有已上架套餐，请联系管理员检查套餐状态。
                </Alert>
              ) : (
                <form
                  className="grid gap-4 md:grid-cols-2"
                  onSubmit={(event) => {
                    event.preventDefault();
                    openGenerateConfirmation();
                  }}
                >
                  <FormField label="套餐" required className="md:col-span-2">
                    <Select value={genPackageId || undefined} onValueChange={setGenPackageId}>
                      <SelectTrigger aria-label="选择套餐">
                        <SelectValue placeholder="请选择套餐" />
                      </SelectTrigger>
                      <SelectContent>
                        {packages.map((item) => (
                          <SelectItem key={item.package_id} value={String(item.package_id)}>
                            {item.package_name} · 进货价 ¥{item.unit_price.toFixed(2)}/个（主站价 ¥
                            {item.base_price.toFixed(2)}，{(item.discount_rate * 10).toFixed(1)}{' '}
                            折）
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </FormField>

                  <FormField label="生成数量" required hint="单次最多 10000 个">
                    <Input
                      type="number"
                      min={1}
                      max={10000}
                      step={1}
                      value={Number.isNaN(genCount) ? '' : String(genCount)}
                      onChange={(event) =>
                        setGenCount(
                          event.target.value === '' ? Number.NaN : Number(event.target.value),
                        )
                      }
                      required
                    />
                  </FormField>

                  <FormField
                    label="有效期（天）"
                    hint={`留空用管理员默认 ${distributor.default_cdk_expire_days ?? 90} 天；0 表示永不过期`}
                  >
                    <Input
                      type="number"
                      min={0}
                      step={1}
                      value={genExpireDays === undefined ? '' : String(genExpireDays)}
                      onChange={(event) =>
                        setGenExpireDays(
                          event.target.value === '' ? undefined : Number(event.target.value),
                        )
                      }
                      placeholder={String(distributor.default_cdk_expire_days ?? 90)}
                    />
                  </FormField>

                  <FormField label="批次备注（可选）" className="md:col-span-2">
                    <Textarea
                      value={genRemarks}
                      onChange={(event) => setGenRemarks(event.target.value)}
                      placeholder="例如：客户名称、渠道或订单号"
                      rows={2}
                    />
                  </FormField>

                  <Alert
                    className="md:col-span-2"
                    tone={estimatedCost > balance ? 'danger' : 'success'}
                    title="本次费用预估"
                  >
                    <div className="mt-1.5 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-[var(--a-fg)]">
                        <span>
                          进货单价：
                          <strong className="tabular-nums">
                            ¥{(selectedPackage?.unit_price || 0).toFixed(2)}
                          </strong>
                        </span>
                        <span>
                          预计扣款：
                          <strong className="tabular-nums">¥{estimatedCost.toFixed(2)}</strong>
                        </span>
                      </div>
                      <div
                        role="progressbar"
                        aria-label="余额覆盖比例"
                        aria-valuenow={balanceCoverage}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        className="h-2 w-full overflow-hidden rounded-full bg-[var(--a-surface-active)]"
                      >
                        <div
                          className={`h-full rounded-full transition-all ${
                            estimatedCost > balance
                              ? 'bg-[var(--a-danger-solid)]'
                              : 'bg-[var(--a-success)]'
                          }`}
                          style={{ width: `${balanceCoverage}%` }}
                        />
                      </div>
                      <p className="text-xs text-[var(--a-fg-muted)]">
                        当前余额 ¥{balance.toFixed(2)}，生成成功后才会扣款。
                      </p>
                    </div>
                  </Alert>

                  <Button
                    className="md:col-span-2"
                    type="submit"
                    variant="primary"
                    size="md"
                    disabled={!selectedPackage || estimatedCost > balance}
                  >
                    <ShieldCheck className="h-4 w-4" />
                    核对并确认生成
                  </Button>
                </form>
              )}
            </CardContent>
          </Card>

          <DistributorBalanceHistory />
        </div>
      ) : (
        <Alert tone="info" title="当前账号未开通卡密采购">
          你的账号目前只能查看和交付已有卡密；需要采购权限请联系管理员开通。已有卡密在左侧「我的卡密」查看。
        </Alert>
      )}

      <Alert
        tone={discountActive ? 'info' : 'warning'}
        title={discountActive ? '分销商折扣有效期说明' : '分销商折扣已到期'}
      >
        {discountActive
          ? `当前折扣有效期至 ${distributor.expires_at ? formatDateTime(distributor.expires_at) : '永久'}。有效期仅影响生成卡密时的折扣价格。`
          : `折扣已于 ${distributor.expires_at ? formatDateTime(distributor.expires_at) : '-'} 到期。到期后仍可登录控制台、管理站点、查看余额和生成卡密，但新生成卡密按套餐原价扣款；历史卡密、余额及其他功能不受影响。`}
      </Alert>

      {canGenerate && (
        <Dialog
          open={generateModalOpen}
          onOpenChange={(open) => {
            if (!open && generateRequest) return;
            setGenerateModalOpen(open);
          }}
        >
          <DialogContent
            size="sm"
            hideClose={!!generateRequest}
            onInteractOutside={generateRequest ? (event) => event.preventDefault() : undefined}
            onEscapeKeyDown={generateRequest ? (event) => event.preventDefault() : undefined}
          >
            <DialogHeader>
              <DialogTitle>确认生成卡密</DialogTitle>
            </DialogHeader>
            <DialogBody className="space-y-3">
              {generateError && <Alert tone="danger" title={generateError} />}
              <Alert tone="warning" title="生成成功后费用不可自动退回">
                请确认套餐、数量、有效期和客户信息无误。
              </Alert>
              <div className="grid grid-cols-2 gap-3 text-sm">
                <span className="text-[var(--a-fg-muted)]">套餐</span>
                <strong className="text-right text-[var(--a-fg)]">
                  {selectedPackage?.package_name || '-'}
                </strong>
                <span className="text-[var(--a-fg-muted)]">数量</span>
                <strong className="text-right tabular-nums text-[var(--a-fg)]">{genCount} 个</strong>
                <span className="text-[var(--a-fg-muted)]">有效期</span>
                <strong className="text-right text-[var(--a-fg)]">
                  {genExpireDays === undefined
                    ? `默认 ${distributor.default_cdk_expire_days ?? 90} 天`
                    : genExpireDays === 0
                      ? '永不过期'
                      : `${genExpireDays} 天`}
                </strong>
                <span className="text-[var(--a-fg-muted)]">进货单价</span>
                <strong className="text-right tabular-nums text-[var(--a-fg)]">
                  ¥{(selectedPackage?.unit_price || 0).toFixed(2)}
                </strong>
                <span className="text-[var(--a-fg-muted)]">本次扣款</span>
                <strong className="text-right tabular-nums text-[var(--a-danger)]">
                  ¥{estimatedCost.toFixed(2)}
                </strong>
                <span className="text-[var(--a-fg-muted)]">扣款后余额</span>
                <strong className="text-right tabular-nums text-[var(--a-fg)]">
                  ¥{Math.max(0, balance - estimatedCost).toFixed(2)}
                </strong>
              </div>
            </DialogBody>
            <DialogFooter>
              <Button
                variant="ghost"
                disabled={!!generateRequest}
                onClick={() => setGenerateModalOpen(false)}
              >
                返回检查
              </Button>
              {!generateRequest && generateError && (
                <Button
                  variant="secondary"
                  onClick={() => {
                    setGenerateModalOpen(false);
                    refresh((value) => value + 1);
                  }}
                >
                  刷新价格和余额
                </Button>
              )}
              <Button
                variant="primary"
                loading={generating}
                onClick={() => void handleGenerateCdk()}
              >
                {generateRequest ? '重试原请求' : '确认生成并扣款'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
};

export default DistributorPurchasePage;
