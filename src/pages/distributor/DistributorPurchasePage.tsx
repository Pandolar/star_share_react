import React, { useEffect, useState } from 'react';
import { useNavigate, useOutletContext, useSearchParams } from 'react-router-dom';
import {
    Alert,
    Button,
    Card,
    CardBody,
    CardHeader,
    Chip,
    Divider,
    Form,
    Modal,
    ModalBody,
    ModalContent,
    ModalFooter,
    ModalHeader,
    NumberInput,
    Progress,
    Select,
    SelectItem,
    Spinner,
    Textarea,
    useDisclosure,
} from '@heroui/react';
import { ShieldCheck, Ticket } from 'lucide-react';
import dayjs from 'dayjs';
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

const formatDateTime = (value?: string | null) => (
    value && dayjs(value).isValid() ? dayjs(value).format('YYYY-MM-DD HH:mm') : '-'
);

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
    const [genCount, setGenCount] = useState(1);
    const [genExpireDays, setGenExpireDays] = useState<number | undefined>(undefined);
    const [genRemarks, setGenRemarks] = useState('');
    const [generating, setGenerating] = useState(false);
    const [generateRequest, setGenerateRequest] = useState<DistributorGenerateRequest | null>(null);
    const [generateError, setGenerateError] = useState('');
    const generateModal = useDisclosure();

    const canGenerate = distributor?.can_generate_cdk === true && !distributor.parent_distributor_id && distributor.business_status === 'active';
    const selectedPackage = packages.find((item) => String(item.package_id) === genPackageId);
    const estimatedCost = Number(((selectedPackage?.unit_price || 0) * (genCount || 0)).toFixed(2));
    const balanceCoverage = estimatedCost > 0 ? Math.min(100, Math.round((balance / estimatedCost) * 100)) : 100;
    const discountActive = distributor?.discount_active !== false;

    const [revision, refresh] = useState(0);
    useEffect(() => {
        if (!canGenerate) return;
        let active = true;
        setLoading(true);
        setPageError('');
        Promise.all([walletApi.wallet(), distributorApiService.getPackages()]).then(([walletResult, packagesResult]) => {
            const wallet = siteData(walletResult);
            const available = siteData(packagesResult);
            if (!active) return;
            setBalance(Number(wallet.balance));
            setPackages(available);
            setGenPackageId(current => String(available.find(item => String(item.package_id) === requestedPackageId)?.package_id
                ?? available.find(item => String(item.package_id) === current)?.package_id ?? available[0]?.package_id ?? ''));
        }).catch(error => {
            if (active) setPageError(error instanceof Error ? error.message : '采购信息加载失败');
        }).finally(() => { if (active) setLoading(false); });
        return () => { active = false; };
    }, [canGenerate, distributor?.id, requestedPackageId, revision]);

    const openGenerateConfirmation = () => {
        if (!selectedPackage) { showToast('请选择套餐', 'warning'); return; }
        if (!Number.isInteger(genCount) || genCount < 1 || genCount > 10000) { showToast('单次生成数量需为 1-10000 的整数', 'warning'); return; }
        if (genExpireDays !== undefined && (!Number.isInteger(genExpireDays) || genExpireDays < 0)) { showToast('过期天数必须是大于等于 0 的整数', 'warning'); return; }
        if (estimatedCost > balance) { showToast('余额不足，请联系管理员充值', 'error'); return; }
        setGenerateError('');
        generateModal.onOpen();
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
                showToast(result.replayed ? '已找回原批次，未重复扣款' : `已生成 ${result.count} 个卡密`, 'success');
                navigate({ search: next.toString() }, { replace: true, state: { generatedCdkBatch: result } });
            } else if (response.code === 20001 && !response.msg?.startsWith('服务器内部错误') && !response.msg?.startsWith('生成失败:')) {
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
        return <div className="flex min-h-[50vh] items-center justify-center"><Spinner size="lg" label="正在加载卡密采购..." /></div>;
    }
    if (canGenerate && pageError) {
        return <Alert color="danger" title="采购信息加载失败" description={pageError} endContent={<Button variant="flat" onPress={() => refresh(value => value + 1)}>重新加载</Button>} />;
    }

    return <div className="space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-4">
            <div>
                <h1 className="text-2xl font-semibold">卡密进货</h1>
                <p className="mt-1 text-sm text-default-500">用余额按<strong>进货价</strong>生成卡密，自己定价卖给客户，差价就是你的利润。进货价是「买卡密的折扣」，与站点在线销售的分成比例无关。</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
                <Chip color={distributor.status === 1 ? 'success' : 'danger'} variant="flat">账号{distributor.status === 1 ? '已启用' : '已停用'}</Chip>
                <Chip color="secondary" variant="flat">等级 L{distributor.level ?? 1}</Chip>
                {canGenerate && <Chip color="success" variant="flat">余额 ¥{balance.toFixed(2)}</Chip>}
                {distributor.business_status && distributor.business_status !== 'active' && <Chip color="warning" variant="flat">经营状态：{distributor.business_status === 'paused' ? '已暂停' : '已关闭'}</Chip>}
                {canGenerate && <Chip color={discountActive ? 'success' : 'warning'} variant="flat">{discountActive ? `折扣至 ${distributor.expires_at ? formatDateTime(distributor.expires_at) : '永久'}` : '折扣已到期 · 按原价'}</Chip>}
            </div>
        </header>


        {canGenerate ? (
            <div className="grid gap-6 lg:grid-cols-3">
                <Card className="lg:col-span-2" shadow="sm">
                    <CardHeader className="flex-col items-start gap-1">
                        <div className="flex items-center gap-2 font-semibold"><Ticket className="h-5 w-5 text-success" />用余额生成卡密</div>
                        <p className="text-sm text-default-500">{discountActive ? '列表单价已按“专属套餐 → 专属整体 → 等级套餐 → 等级整体 → 原价”的优先级计算。' : '分销商折扣已到期，当前可继续生成卡密，所有套餐均按原价结算。'}</p>
                    </CardHeader>
                    <Divider />
                    <CardBody>
                        {packages.length === 0 ? (
                            <Alert isVisible color="default" title="暂无可生成套餐" description="当前没有已上架套餐，请联系管理员检查套餐状态。" />
                        ) : (
                            <Form className="grid gap-4 md:grid-cols-2" onSubmit={(event) => { event.preventDefault(); openGenerateConfirmation(); }}>
                                <Select
                                    className="md:col-span-2"
                                    label="套餐"
                                    selectedKeys={genPackageId ? [genPackageId] : []}
                                    onSelectionChange={(keys) => setGenPackageId(String(Array.from(keys)[0] || ''))}
                                    isRequired
                                >
                                    {packages.map((item) => (
                                        <SelectItem key={String(item.package_id)} textValue={item.package_name}>
                                            {item.package_name} · 进货价 ¥{item.unit_price.toFixed(2)}/个（主站价 ¥{item.base_price.toFixed(2)}，{(item.discount_rate * 10).toFixed(1)} 折）
                                        </SelectItem>
                                    ))}
                                </Select>
                                <NumberInput label="生成数量" value={genCount} onValueChange={(value) => setGenCount(value)} minValue={1} maxValue={10000} isRequired description="单次最多 10000 个" />
                                <NumberInput label="有效期（天）" value={genExpireDays} onValueChange={(value) => setGenExpireDays(Number.isNaN(value) ? undefined : value)} minValue={0} placeholder={String(distributor.default_cdk_expire_days ?? 90)} description={`留空用管理员默认 ${distributor.default_cdk_expire_days ?? 90} 天；0 表示永不过期`} />
                                <Textarea className="md:col-span-2" label="批次备注（可选）" value={genRemarks} onValueChange={setGenRemarks} placeholder="例如：客户名称、渠道或订单号" minRows={2} />
                                <Alert
                                    className="md:col-span-2"
                                    isVisible
                                    color={estimatedCost > balance ? 'danger' : 'success'}
                                    variant="flat"
                                    title="本次费用预估"
                                    description={(
                                        <div className="mt-1 space-y-2">
                                            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                                                <span>进货单价：<strong>¥{(selectedPackage?.unit_price || 0).toFixed(2)}</strong></span>
                                                <span>预计扣款：<strong>¥{estimatedCost.toFixed(2)}</strong></span>
                                            </div>
                                            <Progress aria-label="余额覆盖比例" value={balanceCoverage} color={estimatedCost > balance ? 'danger' : 'success'} size="sm" />
                                            <p className="text-xs">当前余额 ¥{balance.toFixed(2)}，生成成功后才会扣款。</p>
                                        </div>
                                    )}
                                />
                                <Button className="md:col-span-2" type="submit" color="success" size="lg" startContent={<ShieldCheck className="h-5 w-5" />} isDisabled={!selectedPackage || estimatedCost > balance}>
                                    核对并确认生成
                                </Button>
                            </Form>
                        )}
                    </CardBody>
                </Card>

                <DistributorBalanceHistory />
            </div>
        ) : (
            <Alert isVisible color="default" title="当前账号未开通卡密采购" description="你的账号目前只能查看和交付已有卡密；需要采购权限请联系管理员开通。已有卡密在左侧「我的卡密」查看。" />
        )}

        <Alert
            isVisible
            color={discountActive ? 'primary' : 'warning'}
            variant="flat"
            title={discountActive ? '分销商折扣有效期说明' : '分销商折扣已到期'}
            description={discountActive
                ? `当前折扣有效期至 ${distributor.expires_at ? formatDateTime(distributor.expires_at) : '永久'}。有效期仅影响生成卡密时的折扣价格。`
                : `折扣已于 ${distributor.expires_at ? formatDateTime(distributor.expires_at) : '-'} 到期。到期后仍可登录控制台、管理站点、查看余额和生成卡密，但新生成卡密按套餐原价扣款；历史卡密、余额及其他功能不受影响。`}
        />

        {canGenerate && (
            <Modal isOpen={generateModal.isOpen} onOpenChange={generateModal.onOpenChange} placement="center"
                isDismissable={!generateRequest} isKeyboardDismissDisabled={!!generateRequest} hideCloseButton={!!generateRequest}>
                <ModalContent>
                    {(onClose) => (
                        <>
                            <ModalHeader>确认生成卡密</ModalHeader>
                            <ModalBody className="gap-3">
                                {generateError && <Alert color="danger" title={generateError} />}
                                <Alert isVisible color="warning" title="生成成功后费用不可自动退回" description="请确认套餐、数量、有效期和客户信息无误。" />
                                <div className="grid grid-cols-2 gap-3 text-sm">
                                    <span className="text-default-500">套餐</span><strong className="text-right">{selectedPackage?.package_name || '-'}</strong>
                                    <span className="text-default-500">数量</span><strong className="text-right">{genCount} 个</strong>
                                    <span className="text-default-500">有效期</span><strong className="text-right">{genExpireDays === undefined ? `默认 ${distributor.default_cdk_expire_days ?? 90} 天` : genExpireDays === 0 ? '永不过期' : `${genExpireDays} 天`}</strong>
                                    <span className="text-default-500">进货单价</span><strong className="text-right">¥{(selectedPackage?.unit_price || 0).toFixed(2)}</strong>
                                    <span className="text-default-500">本次扣款</span><strong className="text-right text-danger">¥{estimatedCost.toFixed(2)}</strong>
                                    <span className="text-default-500">扣款后余额</span><strong className="text-right">¥{Math.max(0, balance - estimatedCost).toFixed(2)}</strong>
                                </div>
                            </ModalBody>
                            <ModalFooter>
                                <Button variant="light" isDisabled={!!generateRequest} onPress={onClose}>返回检查</Button>
                                {!generateRequest && generateError && <Button variant="flat" onPress={() => { onClose(); refresh(value => value + 1); }}>刷新价格和余额</Button>}
                                <Button color="success" isLoading={generating} onPress={() => void handleGenerateCdk()}>{generateRequest ? '重试原请求' : '确认生成并扣款'}</Button>
                            </ModalFooter>
                        </>
                    )}
                </ModalContent>
            </Modal>
        )}
    </div>;
};

export default DistributorPurchasePage;
