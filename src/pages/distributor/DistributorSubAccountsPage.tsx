import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import {
  Alert, Button, Card, CardBody, Chip, Input, Modal, ModalBody, ModalContent,
  ModalFooter, ModalHeader, Select, SelectItem, Spinner, Table, TableBody,
  TableCell, TableColumn, TableHeader, TableRow, useDisclosure,
} from '@heroui/react';
import { Plus, RefreshCw, Store } from 'lucide-react';
import distributorApiService, { DistributorInfo, SubAccount, SubCommissionConfig, SubSiteApproval } from '../../services/distributorApi';
import type { DistributorPackage } from '../../services/distributorApi';
import { showToast } from '../../components/Toast';

const SubAccountsPage: React.FC = () => {
  const [accounts, setAccounts] = useState<SubAccount[]>([]);
  const [configs, setConfigs] = useState<SubCommissionConfig[]>([]);
  const [approvals, setApprovals] = useState<SubSiteApproval[]>([]);
  const distributor = useOutletContext<DistributorInfo>();
  const canManage = distributor.can_create_sub_distributor === true;
  const sitesByChild = useMemo(() => {
    const grouped = new Map<number, NonNullable<DistributorInfo['child_sites']>>();
    for (const site of distributor.child_sites ?? []) {
      const sites = grouped.get(site.child_id);
      if (sites) sites.push(site);
      else grouped.set(site.child_id, [site]);
    }
    return grouped;
  }, [distributor.child_sites]);
  const [packages, setPackages] = useState<DistributorPackage[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const createModal = useDisclosure();
  const configModal = useDisclosure();
  const [form, setForm] = useState({ username: '', password: '', remarks: '' });
  const [exampleAmount, setExampleAmount] = useState('50');
  const [configForm, setConfigForm] = useState<{ child_id: number | null; package_id: number | null; mode: 'fixed' | 'parent_rate'; value: string; revision: number; id: number | null }>({ child_id: null, package_id: null, mode: 'fixed', value: '', revision: 0, id: null });

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [accountsRes, configsRes, approvalsRes, packagesRes] = await Promise.all([
        distributorApiService.getSubAccounts(),
        canManage ? distributorApiService.getSubCommissions() : null,
        canManage ? distributorApiService.getSubSiteApprovals() : null,
        canManage ? distributorApiService.getPackages() : null,
      ]);
      if (accountsRes.code !== 20000) throw new Error(accountsRes.msg || '下级代理加载失败');
      setAccounts(accountsRes.data || []);
      for (const response of [configsRes, approvalsRes, packagesRes]) {
        if (response && response.code !== 20000) throw new Error(response.msg || '二级代理配置加载失败');
      }
      setConfigs(configsRes?.data || []);
      setApprovals(approvalsRes?.data || []);
      setPackages(packagesRes?.data || []);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '二级代理配置加载失败');
    } finally {
      setLoading(false);
    }
  }, [canManage]);

  useEffect(() => { void load(); }, [load]);

  const childName = (id: number) => accounts.find((account) => account.id === id)?.username || `#${id}`;
  const packageName = (id: number | null) => id === null ? '全部套餐（默认）' : (packages.find((item) => Number(item.package_id) === id)?.package_name || `#${id}`);

  const createAccount = async () => {
    setBusy(true);
    try {
      const response = await distributorApiService.createSubAccount({
        username: form.username.trim(),
        password: form.password,
        remarks: form.remarks.trim() || undefined,
      });
      if (response.code !== 20000) throw new Error(response.msg || '创建失败');
      showToast('二级代理已创建', 'success');
      createModal.onClose();
      setForm({ username: '', password: '', remarks: '' });
      await load();
    } catch (error) {
      showToast(error instanceof Error ? error.message : '创建失败', 'error');
    } finally {
      setBusy(false);
    }
  };

  const toggleAccount = async (account: SubAccount) => {
    setBusy(true);
    try {
      const action = account.status === 1 ? 'disable' : 'enable';
      const response = await distributorApiService.updateSubAccountStatus(account.id, action);
      if (response.code !== 20000) throw new Error(response.msg || '操作失败');
      showToast(action === 'disable' ? '已禁用，其站点同步暂停' : '已启用', 'success');
      await load();
    } catch (error) {
      showToast(error instanceof Error ? error.message : '操作失败', 'error');
    } finally {
      setBusy(false);
    }
  };

  const reviewSite = async (site: SubSiteApproval, action: 'approve' | 'reject') => {
    setBusy(true);
    try {
      const response = await distributorApiService.reviewSubSite(site.id, action);
      if (response.code !== 20000) throw new Error(response.msg || '操作失败');
      window.dispatchEvent(new Event('distributor:settings-changed'));
      showToast(action === 'approve' ? '站点已批准上线' : '已驳回该站点申请', 'success');
      await load();
    } catch (error) {
      showToast(error instanceof Error ? error.message : '操作失败', 'error');
    } finally {
      setBusy(false);
    }
  };

  const openConfigEditor = (childId: number, existing?: SubCommissionConfig) => {
    const config = existing || configs.find((row) => row.child_id === childId && row.package_id === null);
    setConfigForm({
      child_id: childId,
      package_id: config?.package_id ?? null,
      mode: config?.mode || 'parent_rate',
      value: config ? String(config.mode === 'parent_rate' ? Number(config.value) * 100 : config.value) : '',
      revision: config?.revision ?? 0,
      id: config?.id ?? null,
    });
    configModal.onOpen();
  };

  const selectConfigPackage = (packageId: number | null) => {
    const config = configs.find((row) => row.child_id === configForm.child_id && row.package_id === packageId);
    setConfigForm((current) => ({
      ...current, package_id: packageId,
      mode: config?.mode || current.mode,
      value: config ? String(config.mode === 'parent_rate' ? Number(config.value) * 100 : config.value) : '',
      revision: config?.revision ?? 0, id: config?.id ?? null,
    }));
  };

  const configValue = Number(configForm.value);
  const configValid = Boolean(configForm.value.trim()) && Number.isFinite(configValue)
    && (configForm.mode === 'fixed' ? configValue >= 0 && configValue <= 100000 : configValue > 0 && configValue <= 100);

  const saveConfig = async () => {
    if (configForm.child_id === null) return;
    if (!configValid) {
      showToast(configForm.mode === 'fixed' ? '固定金额需在 0-100000 元之间' : '分成比例需大于 0% 且不超过 100%', 'warning');
      return;
    }
    setBusy(true);
    try {
      const response = await distributorApiService.saveSubCommission({
        child_id: configForm.child_id,
        package_id: configForm.package_id,
        mode: configForm.mode,
        value: configForm.mode === 'parent_rate' ? String(configValue / 100) : configForm.value.trim(),
        revision: configForm.revision,
      });
      if (response.code !== 20000) throw new Error(response.msg || '保存失败');
      showToast('分成设置已保存，只影响之后的新订单', 'success');
      configModal.onClose();
      await load();
    } catch (error) {
      showToast(error instanceof Error ? error.message : '保存失败', 'error');
      if (error instanceof Error && error.message.includes('已被其他人修改')) await load();
    } finally {
      setBusy(false);
    }
  };

  const deleteConfig = async (config: SubCommissionConfig) => {
    setBusy(true);
    try {
      const response = await distributorApiService.deleteSubCommission({ child_id: config.child_id, package_id: config.package_id });
      if (response.code !== 20000) throw new Error(response.msg || '删除失败');
      showToast('已删除该分成设置', 'success');
      await load();
    } catch (error) {
      showToast(error instanceof Error ? error.message : '删除失败', 'error');
    } finally {
      setBusy(false);
    }
  };

  const ruleText = (config: SubCommissionConfig) => (config.mode === 'fixed' ? `每单 ¥${Number(config.value).toFixed(2)}` : `每单你收益的 ${Number((Number(config.value) * 100).toFixed(4))}%`);
  const childConfigs = (childId: number) => configs.filter((row) => row.child_id === childId);
  const exampleTotal = Math.max(0, Number(exampleAmount) || 0);
  const exampleShare = configValid ? Math.min(exampleTotal, configForm.mode === 'fixed' ? configValue : exampleTotal * configValue / 100) : 0;
  const editingChild = configForm.child_id;

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">二级代理</h1>
          <p className="mt-1 text-sm text-default-500">仅获授创建权限的一级代理可以新增、停用直属二级代理并审批站点。</p>
        </div>
        <div className="flex gap-2">
          <Button variant="flat" startContent={<RefreshCw className="h-4 w-4" />} onPress={() => { window.dispatchEvent(new Event('distributor:settings-changed')); void load(); }}>刷新</Button>
          {canManage && <Button color="primary" startContent={<Plus className="h-4 w-4" />} onPress={createModal.onOpen}>创建二级代理</Button>}
        </div>
      </header>

      {error && <Alert color="danger" title="加载失败" description={error} endContent={<Button size="sm" variant="flat" onPress={() => void load()}>重试</Button>} />}
      {!canManage && <Alert color="default" title="只读查看" description="可查看直属账号、域名和本月销售。管理账号、修改分成和审批站点需要管理员授权。" />}

      {canManage && approvals.length > 0 && (
        <Card shadow="none" className="border border-warning-200 bg-warning-50/40"><CardBody className="gap-3">
          <p className="flex items-center gap-2 font-semibold"><Store className="h-4 w-4 text-warning" />待你审批的站点（{approvals.length}）</p>
          {approvals.map((site) => (
            <div key={site.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-default-100 bg-content1 p-3">
              <div className="min-w-0 flex-1">
                <p className="font-medium">{site.name} <span className="text-xs text-default-400">申请人 {childName(site.distributor_id)}</span></p>
                <p className="text-xs text-default-500">{site.domains.join('、')}</p>
              </div>
              <Button size="sm" color="success" isDisabled={busy} onPress={() => void reviewSite(site, 'approve')}>批准上线</Button>
              <Button size="sm" color="danger" variant="flat" isDisabled={busy} onPress={() => void reviewSite(site, 'reject')}>驳回</Button>
            </div>
          ))}
        </CardBody></Card>
      )}

      <Card shadow="none" className="border border-default-200"><CardBody className="p-0">
        <Table aria-label="二级代理" removeWrapper>
          <TableHeader>
            <TableColumn>账号</TableColumn><TableColumn>状态</TableColumn><TableColumn>站点与域名</TableColumn><TableColumn>本月销售</TableColumn>
            <TableColumn className={canManage ? '' : 'hidden'}>分成设置</TableColumn><TableColumn className={canManage ? '' : 'hidden'}>操作</TableColumn>
          </TableHeader>
          <TableBody isLoading={loading} loadingContent={<Spinner />} emptyContent="暂无直属二级代理">
            {accounts.map((account) => {
              const rules = childConfigs(account.id);
              const fallback = rules.find((row) => row.package_id === null);
              const exceptions = rules.filter((row) => row.package_id !== null).length;
              return <TableRow key={account.id}>
                <TableCell><p className="font-medium">{account.username}</p>{account.remarks && <p className="text-xs text-default-400">{account.remarks}</p>}</TableCell>
                <TableCell><Chip size="sm" color={account.status === 1 ? 'success' : 'danger'} variant="flat">{account.status === 1 ? '启用' : '禁用'}</Chip></TableCell>
                <TableCell>
                  {account.site_count} 个站点{account.pending_sites > 0 && <span className="text-xs text-warning-600">（{account.pending_sites} 待审批）</span>}
                  {sitesByChild.get(account.id)?.map(site => (
                    <Link key={site.id} to={`/distributor/sites?scope=team&site=${site.id}`} className="block break-all text-xs text-primary">
                      {site.domains.join('、') || site.name}
                    </Link>
                  ))}
                </TableCell>
                <TableCell><p className="tabular-nums">¥{account.month_sales ?? '0.00'}</p><p className="text-xs text-default-400">{account.month_orders ?? 0} 笔</p></TableCell>
                <TableCell className={canManage ? '' : 'hidden'}>{canManage && (rules.length ? <><p>{fallback ? ruleText(fallback) : '默认不分成'}</p>{exceptions > 0 && <p className="text-xs text-default-500">另有 {exceptions} 个套餐单独设置</p>}</> : <span className="text-default-400">未设置（收益全归你）</span>)}</TableCell>
                <TableCell className={canManage ? '' : 'hidden'}>
                  {canManage && <div className="flex gap-1.5">
                    <Button size="sm" variant="flat" color="primary" isDisabled={loading || Boolean(error)} onPress={() => openConfigEditor(account.id)}>分成设置</Button>
                    <Button size="sm" color={account.status === 1 ? 'danger' : 'success'} variant="light" isDisabled={busy} onPress={() => void toggleAccount(account)}>{account.status === 1 ? '禁用' : '启用'}</Button>
                  </div>}
                </TableCell>
              </TableRow>;
            })}
          </TableBody>
        </Table>
      </CardBody></Card>
      {canManage && <>
      <p className="text-xs text-default-400">分成规则：指定套餐的设置优先于默认设置；固定金额超过该笔收益时按该笔收益封顶，不会倒扣你的钱。修改只影响之后的新订单。</p>

      <Modal isOpen={createModal.isOpen} onOpenChange={createModal.onOpenChange} size="sm">
        <ModalContent>
          <ModalHeader>创建二级代理</ModalHeader>
          <ModalBody className="gap-3">
            <Input label="登录用户名" placeholder="3-64位字母数字" value={form.username} onValueChange={(value) => setForm((current) => ({ ...current, username: value }))} isRequired />
            <Input label="初始密码" type="password" placeholder="至少12位" value={form.password} onValueChange={(value) => setForm((current) => ({ ...current, password: value }))} isRequired description="二级代理登录后可自行修改密码" />
            <Input label="备注（可选）" placeholder="只给你自己看" value={form.remarks} onValueChange={(value) => setForm((current) => ({ ...current, remarks: value }))} />
          </ModalBody>
          <ModalFooter>
            <Button variant="light" onPress={createModal.onClose}>取消</Button>
            <Button color="primary" isLoading={busy} isDisabled={!form.username.trim() || form.password.length < 12} onPress={() => void createAccount()}>创建</Button>
          </ModalFooter>
        </ModalContent>
      </Modal>

      <Modal isOpen={configModal.isOpen} onOpenChange={configModal.onOpenChange} size="2xl" scrollBehavior="inside">
        <ModalContent>
          <ModalHeader>分成设置 · {editingChild !== null ? childName(editingChild) : ''}</ModalHeader>
          <ModalBody className="gap-4">
            {editingChild !== null && childConfigs(editingChild).length > 0 && <div className="space-y-1">
              <p className="text-sm font-medium">已有设置</p>
              {childConfigs(editingChild).map((config) => <div key={config.id} className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm ${config.package_id === configForm.package_id ? 'border-primary bg-primary-50/40' : 'border-default-200'}`}>
                <span>{packageName(config.package_id)} · {ruleText(config)}</span>
                <span className="flex gap-1"><Button size="sm" variant="light" onPress={() => selectConfigPackage(config.package_id)}>编辑</Button><Button size="sm" variant="light" color="danger" isDisabled={busy} onPress={() => void deleteConfig(config)}>删除</Button></span>
              </div>)}
            </div>}
            <div className="grid gap-3 sm:grid-cols-2">
              <Select label="适用套餐" selectedKeys={[String(configForm.package_id ?? 'all')]} isDisabled={busy} onSelectionChange={(keys) => { const key = Array.from(keys)[0]; if (key !== undefined) selectConfigPackage(String(key) === 'all' ? null : Number(key)); }}>
                {[
                  <SelectItem key="all">全部套餐（默认）</SelectItem>,
                  ...packages.map((item) => <SelectItem key={String(item.package_id)}>{item.package_name}</SelectItem>),
                ]}
              </Select>
              <Select label="分成方式" selectedKeys={[configForm.mode]} isDisabled={busy} onSelectionChange={(keys) => { const mode = Array.from(keys)[0]; if (mode) setConfigForm((current) => ({ ...current, mode: String(mode) as 'fixed' | 'parent_rate', value: '' })); }}>
                <SelectItem key="parent_rate">按比例（你这笔收益的百分之几）</SelectItem>
                <SelectItem key="fixed">固定金额（每笔订单）</SelectItem>
              </Select>
            </div>
            <Input
              label={configForm.mode === 'fixed' ? '每笔订单分给二级（元）' : '分给二级的比例（%）'}
              type="number" min={0} max={configForm.mode === 'fixed' ? 100000 : 100} step={configForm.mode === 'fixed' ? '0.01' : '0.01'}
              isDisabled={busy} value={configForm.value} isRequired
              onValueChange={(value) => setConfigForm((current) => ({ ...current, value }))}
              description={configForm.mode === 'fixed' ? '0 表示这个套餐不分给二级。' : '填 60 表示把这笔收益的 60% 分给二级，最高 100%。'}
            />
            <div className="rounded-xl bg-default-100 p-4">
              <div className="flex flex-wrap items-center gap-2 text-sm"><span>预览：假设一笔订单的总收益是</span><Input size="sm" className="w-28" aria-label="示例总收益" type="number" min="0" step="1" startContent={<span className="text-xs text-default-400">¥</span>} value={exampleAmount} onValueChange={setExampleAmount} /></div>
              {configValid ? <div className="mt-3 grid grid-cols-2 gap-3 text-center">
                <div className="rounded-lg bg-content1 p-3"><p className="text-xs text-default-500">二级得</p><p className="text-xl font-semibold tabular-nums">¥{exampleShare.toFixed(2)}</p></div>
                <div className="rounded-lg bg-content1 p-3"><p className="text-xs text-default-500">你得</p><p className="text-xl font-semibold tabular-nums text-primary">¥{(exampleTotal - exampleShare).toFixed(2)}</p></div>
              </div> : <p className="mt-2 text-xs text-default-500">填写分成数值后显示预览。</p>}
              <p className="mt-2 text-xs text-default-500">总收益就是二级站点每笔订单按站点规则算出的收益，可在二级站点的售价表里看到。</p>
            </div>
          </ModalBody>
          <ModalFooter>
            <Button variant="light" onPress={configModal.onClose}>关闭</Button>
            <Button color="primary" isLoading={busy} isDisabled={!configValid || Boolean(error)} onPress={() => void saveConfig()}>{configForm.id ? '保存修改' : '新增设置'}</Button>
          </ModalFooter>
        </ModalContent>
      </Modal>
      </>}
    </div>
  );
};

export default SubAccountsPage;
