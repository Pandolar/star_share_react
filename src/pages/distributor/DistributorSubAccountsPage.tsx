import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { Plus, RefreshCw, Store } from 'lucide-react';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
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
import distributorApiService, {
  DistributorInfo,
  SubAccount,
  SubCommissionConfig,
  SubSiteApproval,
} from '../../services/distributorApi';
import type { DistributorPackage } from '../../services/distributorApi';
import { showToast } from '../../components/Toast';

const ALL_PACKAGES_SENTINEL = '__all__';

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
  const [createOpen, setCreateOpen] = useState(false);
  const [configOpen, setConfigOpen] = useState(false);
  const [form, setForm] = useState({ username: '', password: '', remarks: '' });
  const [exampleAmount, setExampleAmount] = useState('50');
  const [configForm, setConfigForm] = useState<{
    child_id: number | null;
    package_id: number | null;
    mode: 'fixed' | 'parent_rate';
    value: string;
    revision: number;
    id: number | null;
  }>({ child_id: null, package_id: null, mode: 'fixed', value: '', revision: 0, id: null });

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
        if (response && response.code !== 20000) {
          throw new Error(response.msg || '二级代理配置加载失败');
        }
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

  useEffect(() => {
    void load();
  }, [load]);

  const childName = (id: number) =>
    accounts.find((account) => account.id === id)?.username || `#${id}`;
  const packageName = (id: number | null) =>
    id === null
      ? '全部套餐（默认）'
      : packages.find((item) => Number(item.package_id) === id)?.package_name || `#${id}`;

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
      setCreateOpen(false);
      setForm({ username: '', password: '', remarks: '' });
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : '创建失败', 'error');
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
    } catch (err) {
      showToast(err instanceof Error ? err.message : '操作失败', 'error');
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
    } catch (err) {
      showToast(err instanceof Error ? err.message : '操作失败', 'error');
    } finally {
      setBusy(false);
    }
  };

  const openConfigEditor = (childId: number, existing?: SubCommissionConfig) => {
    const config =
      existing || configs.find((row) => row.child_id === childId && row.package_id === null);
    setConfigForm({
      child_id: childId,
      package_id: config?.package_id ?? null,
      mode: config?.mode || 'parent_rate',
      value: config
        ? String(config.mode === 'parent_rate' ? Number(config.value) * 100 : config.value)
        : '',
      revision: config?.revision ?? 0,
      id: config?.id ?? null,
    });
    setConfigOpen(true);
  };

  const selectConfigPackage = (packageId: number | null) => {
    const config = configs.find(
      (row) => row.child_id === configForm.child_id && row.package_id === packageId,
    );
    setConfigForm((current) => ({
      ...current,
      package_id: packageId,
      mode: config?.mode || current.mode,
      value: config
        ? String(config.mode === 'parent_rate' ? Number(config.value) * 100 : config.value)
        : '',
      revision: config?.revision ?? 0,
      id: config?.id ?? null,
    }));
  };

  const configValue = Number(configForm.value);
  const configValid =
    Boolean(configForm.value.trim()) &&
    Number.isFinite(configValue) &&
    (configForm.mode === 'fixed'
      ? configValue >= 0 && configValue <= 100000
      : configValue > 0 && configValue <= 100);

  const saveConfig = async () => {
    if (configForm.child_id === null) return;
    if (!configValid) {
      showToast(
        configForm.mode === 'fixed'
          ? '固定金额需在 0-100000 元之间'
          : '分成比例需大于 0% 且不超过 100%',
        'warning',
      );
      return;
    }
    setBusy(true);
    try {
      const response = await distributorApiService.saveSubCommission({
        child_id: configForm.child_id,
        package_id: configForm.package_id,
        mode: configForm.mode,
        value:
          configForm.mode === 'parent_rate' ? String(configValue / 100) : configForm.value.trim(),
        revision: configForm.revision,
      });
      if (response.code !== 20000) throw new Error(response.msg || '保存失败');
      showToast('分成设置已保存，只影响之后的新订单', 'success');
      setConfigOpen(false);
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : '保存失败', 'error');
      if (err instanceof Error && err.message.includes('已被其他人修改')) await load();
    } finally {
      setBusy(false);
    }
  };

  const deleteConfig = async (config: SubCommissionConfig) => {
    setBusy(true);
    try {
      const response = await distributorApiService.deleteSubCommission({
        child_id: config.child_id,
        package_id: config.package_id,
      });
      if (response.code !== 20000) throw new Error(response.msg || '删除失败');
      showToast('已删除该分成设置', 'success');
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : '删除失败', 'error');
    } finally {
      setBusy(false);
    }
  };

  const ruleText = (config: SubCommissionConfig) =>
    config.mode === 'fixed'
      ? `每单 ¥${Number(config.value).toFixed(2)}`
      : `每单你收益的 ${Number((Number(config.value) * 100).toFixed(4))}%`;
  const childConfigs = (childId: number) => configs.filter((row) => row.child_id === childId);
  const exampleTotal = Math.max(0, Number(exampleAmount) || 0);
  const exampleShare = configValid
    ? Math.min(
        exampleTotal,
        configForm.mode === 'fixed' ? configValue : (exampleTotal * configValue) / 100,
      )
    : 0;
  const editingChild = configForm.child_id;
  const colSpan = canManage ? 6 : 4;

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[21px] font-bold tracking-[-0.015em] text-[var(--a-fg)]">二级代理</h1>
          <p className="mt-1 text-sm text-[var(--a-fg-muted)]">
            仅获授创建权限的一级代理可以新增、停用直属二级代理并审批站点。
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            variant="secondary"
            onClick={() => {
              window.dispatchEvent(new Event('distributor:settings-changed'));
              void load();
            }}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            刷新
          </Button>
          {canManage && (
            <Button variant="primary" onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" />
              创建二级代理
            </Button>
          )}
        </div>
      </header>

      {error && <ErrorState message={`加载失败：${error}`} onRetry={() => void load()} />}
      {!canManage && (
        <Alert tone="info" title="只读查看">
          可查看直属账号、域名和本月销售。管理账号、修改分成和审批站点需要管理员授权。
        </Alert>
      )}

      {canManage && approvals.length > 0 && (
        <Card className="border-[var(--a-warning-border)] bg-[var(--a-warning-soft)]">
          <CardContent className="space-y-3">
            <p className="flex items-center gap-2 text-sm font-semibold text-[var(--a-fg)]">
              <Store className="h-4 w-4 text-[var(--a-warning)]" />
              待你审批的站点（{approvals.length}）
            </p>
            {approvals.map((site) => (
              <div
                key={site.id}
                className="flex flex-wrap items-center gap-2 rounded-lg border border-[var(--a-border)] bg-[var(--a-surface)] p-3"
              >
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-[var(--a-fg)]">
                    {site.name}{' '}
                    <span className="text-xs text-[var(--a-fg-subtle)]">
                      申请人 {childName(site.distributor_id)}
                    </span>
                  </p>
                  <p className="text-xs text-[var(--a-fg-muted)]">{site.domains.join('、')}</p>
                </div>
                <Button
                  size="xs"
                  variant="primary"
                  disabled={busy}
                  onClick={() => void reviewSite(site, 'approve')}
                >
                  批准上线
                </Button>
                <Button
                  size="xs"
                  variant="dangerSoft"
                  disabled={busy}
                  onClick={() => void reviewSite(site, 'reject')}
                >
                  驳回
                </Button>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm" aria-label="二级代理">
            <thead>
              <tr className="border-b border-[var(--a-border)] bg-[var(--a-surface-subtle)] text-xs font-semibold text-[var(--a-fg-muted)]">
                <th className="px-4 py-2.5">账号</th>
                <th className="px-4 py-2.5">状态</th>
                <th className="px-4 py-2.5">站点与域名</th>
                <th className="px-4 py-2.5">本月销售</th>
                {canManage && <th className="px-4 py-2.5">分成设置</th>}
                {canManage && <th className="px-4 py-2.5">操作</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--a-border)]">
              {loading ? (
                <tr>
                  <td colSpan={colSpan} className="px-4 py-10 text-center">
                    <div className="inline-flex justify-center">
                      <VeynodeLoadingLine label="加载二级代理..." />
                    </div>
                  </td>
                </tr>
              ) : accounts.length === 0 ? (
                <tr>
                  <td
                    colSpan={colSpan}
                    className="px-4 py-10 text-center text-sm text-[var(--a-fg-muted)]"
                  >
                    暂无直属二级代理
                  </td>
                </tr>
              ) : (
                accounts.map((account) => {
                  const rules = childConfigs(account.id);
                  const fallback = rules.find((row) => row.package_id === null);
                  const exceptions = rules.filter((row) => row.package_id !== null).length;
                  return (
                    <tr
                      key={account.id}
                      className="transition-colors hover:bg-[var(--a-surface-subtle)]"
                    >
                      <td className="px-4 py-3 align-top">
                        <p className="font-medium text-[var(--a-fg)]">{account.username}</p>
                        {account.remarks && (
                          <p className="text-xs text-[var(--a-fg-subtle)]">{account.remarks}</p>
                        )}
                      </td>
                      <td className="px-4 py-3 align-top">
                        <Badge tone={account.status === 1 ? 'success' : 'danger'}>
                          {account.status === 1 ? '启用' : '禁用'}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 align-top text-[var(--a-fg)]">
                        <div>
                          {account.site_count} 个站点
                          {account.pending_sites > 0 && (
                            <span className="text-xs text-[var(--a-warning)]">
                              （{account.pending_sites} 待审批）
                            </span>
                          )}
                        </div>
                        {sitesByChild.get(account.id)?.map((site) => (
                          <Link
                            key={site.id}
                            to={`/distributor/sites?scope=team&site=${site.id}`}
                            className="mt-0.5 block break-all text-xs font-medium text-[var(--a-primary-text)] hover:underline"
                          >
                            {site.domains.join('、') || site.name}
                          </Link>
                        ))}
                      </td>
                      <td className="px-4 py-3 align-top">
                        <p className="tabular-nums font-medium text-[var(--a-fg)]">
                          ¥{account.month_sales ?? '0.00'}
                        </p>
                        <p className="text-xs text-[var(--a-fg-subtle)]">
                          {account.month_orders ?? 0} 笔
                        </p>
                      </td>
                      {canManage && (
                        <td className="px-4 py-3 align-top">
                          {rules.length ? (
                            <>
                              <p className="text-[var(--a-fg)]">
                                {fallback ? ruleText(fallback) : '默认不分成'}
                              </p>
                              {exceptions > 0 && (
                                <p className="text-xs text-[var(--a-fg-muted)]">
                                  另有 {exceptions} 个套餐单独设置
                                </p>
                              )}
                            </>
                          ) : (
                            <span className="text-[var(--a-fg-subtle)]">未设置（收益全归你）</span>
                          )}
                        </td>
                      )}
                      {canManage && (
                        <td className="px-4 py-3 align-top">
                          <div className="flex flex-wrap gap-1.5">
                            <Button
                              size="xs"
                              variant="secondary"
                              disabled={loading || Boolean(error)}
                              onClick={() => openConfigEditor(account.id)}
                            >
                              分成设置
                            </Button>
                            <Button
                              size="xs"
                              variant={account.status === 1 ? 'dangerSoft' : 'outline'}
                              disabled={busy}
                              onClick={() => void toggleAccount(account)}
                            >
                              {account.status === 1 ? '禁用' : '启用'}
                            </Button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {canManage && (
        <>
          <p className="text-xs text-[var(--a-fg-subtle)]">
            分成规则：指定套餐的设置优先于默认设置；固定金额超过该笔收益时按该笔收益封顶，不会倒扣你的钱。修改只影响之后的新订单。
          </p>

          <Dialog open={createOpen} onOpenChange={setCreateOpen}>
            <DialogContent size="sm">
              <DialogHeader>
                <DialogTitle>创建二级代理</DialogTitle>
              </DialogHeader>
              <DialogBody className="space-y-3">
                <FormField label="登录用户名" required>
                  <Input
                    placeholder="3-64位字母数字"
                    value={form.username}
                    onChange={(event) =>
                      setForm((current) => ({ ...current, username: event.target.value }))
                    }
                    required
                  />
                </FormField>
                <FormField label="初始密码" required hint="二级代理登录后可自行修改密码">
                  <Input
                    masked
                    placeholder="至少12位"
                    value={form.password}
                    onChange={(event) =>
                      setForm((current) => ({ ...current, password: event.target.value }))
                    }
                    required
                  />
                </FormField>
                <FormField label="备注（可选）">
                  <Input
                    placeholder="只给你自己看"
                    value={form.remarks}
                    onChange={(event) =>
                      setForm((current) => ({ ...current, remarks: event.target.value }))
                    }
                  />
                </FormField>
              </DialogBody>
              <DialogFooter>
                <Button variant="ghost" onClick={() => setCreateOpen(false)}>
                  取消
                </Button>
                <Button
                  variant="primary"
                  loading={busy}
                  disabled={!form.username.trim() || form.password.length < 12}
                  onClick={() => void createAccount()}
                >
                  创建
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>

          <Dialog open={configOpen} onOpenChange={setConfigOpen}>
            <DialogContent size="lg">
              <DialogHeader>
                <DialogTitle>
                  分成设置 · {editingChild !== null ? childName(editingChild) : ''}
                </DialogTitle>
              </DialogHeader>
              <DialogBody className="space-y-4">
                {editingChild !== null && childConfigs(editingChild).length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-sm font-medium text-[var(--a-fg)]">已有设置</p>
                    {childConfigs(editingChild).map((config) => (
                      <div
                        key={config.id}
                        className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm ${
                          config.package_id === configForm.package_id
                            ? 'border-[var(--a-primary-soft-border)] bg-[var(--a-primary-soft)]'
                            : 'border-[var(--a-border)] bg-[var(--a-surface)]'
                        }`}
                      >
                        <span className="text-[var(--a-fg)]">
                          {packageName(config.package_id)} · {ruleText(config)}
                        </span>
                        <span className="flex gap-1">
                          <Button
                            size="xs"
                            variant="ghost"
                            onClick={() => selectConfigPackage(config.package_id)}
                          >
                            编辑
                          </Button>
                          <Button
                            size="xs"
                            variant="dangerSoft"
                            disabled={busy}
                            onClick={() => void deleteConfig(config)}
                          >
                            删除
                          </Button>
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="grid gap-3 sm:grid-cols-2">
                  <FormField label="适用套餐">
                    <Select
                      value={
                        configForm.package_id === null
                          ? ALL_PACKAGES_SENTINEL
                          : String(configForm.package_id)
                      }
                      disabled={busy}
                      onValueChange={(value) =>
                        selectConfigPackage(
                          value === ALL_PACKAGES_SENTINEL ? null : Number(value),
                        )
                      }
                    >
                      <SelectTrigger aria-label="适用套餐">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={ALL_PACKAGES_SENTINEL}>全部套餐（默认）</SelectItem>
                        {packages.map((item) => (
                          <SelectItem key={item.package_id} value={String(item.package_id)}>
                            {item.package_name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </FormField>

                  <FormField label="分成方式">
                    <Select
                      value={configForm.mode}
                      disabled={busy}
                      onValueChange={(mode) =>
                        setConfigForm((current) => ({
                          ...current,
                          mode: mode as 'fixed' | 'parent_rate',
                          value: '',
                        }))
                      }
                    >
                      <SelectTrigger aria-label="分成方式">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="parent_rate">
                          按比例（你这笔收益的百分之几）
                        </SelectItem>
                        <SelectItem value="fixed">固定金额（每笔订单）</SelectItem>
                      </SelectContent>
                    </Select>
                  </FormField>
                </div>

                <FormField
                  label={
                    configForm.mode === 'fixed'
                      ? '每笔订单分给二级（元）'
                      : '分给二级的比例（%）'
                  }
                  required
                  hint={
                    configForm.mode === 'fixed'
                      ? '0 表示这个套餐不分给二级。'
                      : '填 60 表示把这笔收益的 60% 分给二级，最高 100%。'
                  }
                >
                  <Input
                    type="number"
                    min={0}
                    max={configForm.mode === 'fixed' ? 100000 : 100}
                    step="0.01"
                    disabled={busy}
                    value={configForm.value}
                    required
                    onChange={(event) =>
                      setConfigForm((current) => ({ ...current, value: event.target.value }))
                    }
                  />
                </FormField>

                <div className="rounded-xl border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-4">
                  <div className="flex flex-wrap items-center gap-2 text-sm text-[var(--a-fg)]">
                    <span>预览：假设一笔订单的总收益是</span>
                    <Input
                      className="w-28"
                      aria-label="示例总收益"
                      type="number"
                      min="0"
                      step="1"
                      startIcon={<span className="text-xs text-[var(--a-fg-subtle)]">¥</span>}
                      value={exampleAmount}
                      onChange={(event) => setExampleAmount(event.target.value)}
                    />
                  </div>
                  {configValid ? (
                    <div className="mt-3 grid grid-cols-2 gap-3 text-center">
                      <div className="rounded-lg border border-[var(--a-border)] bg-[var(--a-surface)] p-3">
                        <p className="text-xs text-[var(--a-fg-muted)]">二级得</p>
                        <p className="mt-0.5 text-xl font-bold tabular-nums text-[var(--a-fg)]">
                          ¥{exampleShare.toFixed(2)}
                        </p>
                      </div>
                      <div className="rounded-lg border border-[var(--a-border)] bg-[var(--a-surface)] p-3">
                        <p className="text-xs text-[var(--a-fg-muted)]">你得</p>
                        <p className="mt-0.5 text-xl font-bold tabular-nums text-[var(--a-primary-text)]">
                          ¥{(exampleTotal - exampleShare).toFixed(2)}
                        </p>
                      </div>
                    </div>
                  ) : (
                    <p className="mt-2 text-xs text-[var(--a-fg-muted)]">
                      填写分成数值后显示预览。
                    </p>
                  )}
                  <p className="mt-2 text-xs text-[var(--a-fg-muted)]">
                    总收益就是二级站点每笔订单按站点规则算出的收益，可在二级站点的售价表里看到。
                  </p>
                </div>
              </DialogBody>
              <DialogFooter>
                <Button variant="ghost" onClick={() => setConfigOpen(false)}>
                  关闭
                </Button>
                <Button
                  variant="primary"
                  loading={busy}
                  disabled={!configValid || Boolean(error)}
                  onClick={() => void saveConfig()}
                >
                  {configForm.id ? '保存修改' : '新增设置'}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </>
      )}
    </div>
  );
};

export default SubAccountsPage;
