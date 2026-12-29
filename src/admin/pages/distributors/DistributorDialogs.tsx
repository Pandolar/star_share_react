import React from 'react';
import type { DistributorSite } from '../../../types/site';
import type { LifecycleRisk } from '../../../services/distributorLifecycleApi';
import { FormField } from '../../components';
import {
  Alert,
  Button,
  Checkbox,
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
  Switch,
  Textarea,
} from '../../ui';
import {
  AdminQuoteList,
  AdminSpreadFields,
  percent,
  validRule,
  type SpreadRule,
} from '../sites/adminSiteHelpers';
import {
  PERMISSIONS,
  type Distributor,
  type DistributorFormState,
  type PackageOption,
} from './types';

export const AccountFormFields: React.FC<{
  mode: 'create' | 'edit';
  formData: DistributorFormState;
  setFormData: React.Dispatch<React.SetStateAction<DistributorFormState>>;
  canUpdate: boolean;
}> = ({ mode, formData, setFormData, canUpdate }) => {
  const readOnly = mode === 'edit' && !canUpdate;

  return (
    <div className="space-y-5">
      <Alert tone="info" title={mode === 'create' ? '创建后默认启用' : '账号名创建后不可修改'}>
        {mode === 'create'
          ? '先设置账号和销售方式，随后选择授权商品并核对站点。'
          : '保存普通配置不会修改密码；只有主动开启“重置登录密码”并填写新密码才会重置。'}
      </Alert>

      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="分销商账号" required>
          <Input
            value={formData.username}
            disabled={mode === 'edit'}
            autoComplete="off"
            onChange={(e) => setFormData((current) => ({ ...current, username: e.target.value }))}
          />
        </FormField>

        {mode === 'create' ? (
          <FormField label="初始密码" required hint="至少 8 位">
            <Input
              masked
              value={formData.password}
              onChange={(e) => setFormData((current) => ({ ...current, password: e.target.value }))}
            />
          </FormField>
        ) : (
          <div className="space-y-2.5">
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-[var(--a-fg)]">
              <Switch
                checked={formData.resetPassword}
                disabled={!canUpdate}
                onCheckedChange={(resetPassword) =>
                  setFormData((current) => ({ ...current, resetPassword, password: '' }))
                }
              />
              <span>重置登录密码</span>
            </label>
            {formData.resetPassword && (
              <FormField
                label="新登录密码"
                required
                hint="至少 8 位；保存后所有设备需要用新密码重新登录"
              >
                <Input
                  masked
                  value={formData.password}
                  disabled={!canUpdate}
                  onChange={(e) =>
                    setFormData((current) => ({ ...current, password: e.target.value }))
                  }
                />
              </FormField>
            )}
          </div>
        )}

        {mode === 'edit' && (
          <FormField label="账号状态">
            <Select
              value={String(formData.status)}
              disabled={!canUpdate}
              onValueChange={(value) =>
                setFormData((current) => ({ ...current, status: Number(value || 1) }))
              }
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="1">启用</SelectItem>
                <SelectItem value="0">停用</SelectItem>
              </SelectContent>
            </Select>
          </FormField>
        )}

        <FormField label="分销商等级" required hint="用于匹配等级默认进货价。">
          <Input
            type="number"
            min={1}
            step={1}
            disabled={readOnly}
            value={String(formData.level)}
            onChange={(e) => {
              const num = Number(e.target.value);
              setFormData((current) => ({
                ...current,
                level: Number.isNaN(num) ? 1 : num,
              }));
            }}
          />
        </FormField>

        <FormField
          label="折扣有效期"
          hint="到期后仍可登录和生成卡密，但卡密按套餐原价结算。留空表示折扣永久有效。"
        >
          <Input
            type="date"
            aria-label="折扣有效期"
            disabled={readOnly}
            value={formData.expiresAt}
            onChange={(e) => setFormData((current) => ({ ...current, expiresAt: e.target.value }))}
          />
        </FormField>

        <FormField
          label="默认卡密有效期（天）"
          required
          hint="分销商生成时留空会使用此值；0 表示永不过期。"
        >
          <Input
            type="number"
            min={0}
            step={1}
            disabled={readOnly}
            value={String(formData.defaultCdkExpireDays)}
            onChange={(e) => {
              const num = Number(e.target.value);
              setFormData((current) => ({
                ...current,
                defaultCdkExpireDays: Number.isNaN(num) ? 0 : num,
              }));
            }}
          />
        </FormField>
      </div>

      {mode === 'create' && (
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="展示名称">
            <Input
              value={formData.displayName}
              onChange={(e) =>
                setFormData((current) => ({ ...current, displayName: e.target.value }))
              }
            />
          </FormField>
          <FormField label="注册站销售方式">
            <Select
              value={formData.salesMode}
              onValueChange={(value) =>
                setFormData((current) => ({
                  ...current,
                  salesMode: (value || 'cdk') as DistributorFormState['salesMode'],
                }))
              }
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="cdk">卡密</SelectItem>
                <SelectItem value="online">在线销售</SelectItem>
                <SelectItem value="hybrid">混合</SelectItem>
              </SelectContent>
            </Select>
          </FormField>
        </div>
      )}

      <FormField label="管理员备注">
        <Textarea
          rows={2}
          disabled={readOnly}
          placeholder="内部备注，不会展示给分销商客户"
          value={formData.remarks}
          onChange={(e) => setFormData((current) => ({ ...current, remarks: e.target.value }))}
        />
      </FormField>

      <div className="space-y-3">
        <p className="text-xs font-semibold text-[var(--a-fg)]">权限开关</p>
        <div className="grid gap-3.5 sm:grid-cols-2">
          {PERMISSIONS.map(({ key, label, description }) => (
            <div
              key={key}
              className="rounded-lg border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-3"
            >
              <label className="inline-flex cursor-pointer items-center gap-2 text-[13px] font-medium text-[var(--a-fg)]">
                <Switch
                  checked={formData[key]}
                  disabled={readOnly}
                  onCheckedChange={(checked) =>
                    setFormData((current) => ({ ...current, [key]: checked }))
                  }
                />
                <span>{label}</span>
              </label>
              <p className="mt-1.5 text-xs leading-relaxed text-[var(--a-fg-muted)]">
                {description}
              </p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export const CreateDistributorDialog: React.FC<{
  open: boolean;
  onOpenChange: (open: boolean) => void;
  step: number;
  setStep: (step: number) => void;
  formData: DistributorFormState;
  setFormData: React.Dispatch<React.SetStateAction<DistributorFormState>>;
  packageOptions: PackageOption[];
  selectedProducts: string[];
  setSelectedProducts: React.Dispatch<React.SetStateAction<string[]>>;
  rule: SpreadRule;
  setRule: React.Dispatch<React.SetStateAction<SpreadRule>>;
  domain: string;
  setDomain: (value: string) => void;
  submitting: boolean;
  validateForm: (isCreate: boolean) => boolean;
  onSubmit: () => void;
}> = ({
  open,
  onOpenChange,
  step,
  setStep,
  formData,
  setFormData,
  packageOptions,
  selectedProducts,
  setSelectedProducts,
  rule,
  setRule,
  domain,
  setDomain,
  submitting,
  validateForm,
  onSubmit,
}) => {
  const stepTitles = ['账号与经营方式', '商品与价格', '站点与确认'];
  const allSelected =
    packageOptions.length > 0 && selectedProducts.length === packageOptions.length;

  const toggleProduct = (id: string, checked: boolean) => {
    setSelectedProducts((prev) =>
      checked ? (prev.includes(id) ? prev : [...prev, id]) : prev.filter((item) => item !== id),
    );
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !submitting && onOpenChange(next)}>
      <DialogContent size="xl">
        <DialogHeader>
          <DialogTitle>
            创建分销商 · {step}/3 {stepTitles[step - 1]}
          </DialogTitle>
        </DialogHeader>
        <DialogBody className="space-y-4">
          {step === 1 && (
            <AccountFormFields
              mode="create"
              formData={formData}
              setFormData={setFormData}
              canUpdate
            />
          )}

          {step === 2 && (
            <div className="space-y-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-[var(--a-fg-muted)]">
                    允许销售的套餐（已选 {selectedProducts.length} / {packageOptions.length}）
                  </span>
                  <div className="flex gap-1.5">
                    <Button
                      size="xs"
                      variant="ghost"
                      onClick={() =>
                        setSelectedProducts(
                          allSelected ? [] : packageOptions.map((item) => String(item.id)),
                        )
                      }
                    >
                      {allSelected ? '取消全选' : '全选'}
                    </Button>
                  </div>
                </div>
                <div className="grid max-h-56 gap-2 overflow-y-auto rounded-xl border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-3 sm:grid-cols-2">
                  {packageOptions.map((item) => {
                    const idStr = String(item.id);
                    const checked = selectedProducts.includes(idStr);
                    return (
                      <label
                        key={item.id}
                        className="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-[var(--a-border)] bg-[var(--a-surface)] px-3 py-2 text-xs transition-colors hover:border-[var(--a-border-strong)]"
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <Checkbox
                            checked={checked}
                            onCheckedChange={(val) => toggleProduct(idStr, val === true)}
                          />
                          <span className="truncate font-medium text-[var(--a-fg)]">
                            {item.package_name}
                          </span>
                        </span>
                        <span className="shrink-0 tabular-nums text-[var(--a-fg-muted)]">
                          ¥{item.price}
                        </span>
                      </label>
                    );
                  })}
                  {packageOptions.length === 0 && (
                    <p className="py-4 text-center text-xs text-[var(--a-fg-muted)] sm:col-span-2">
                      暂无可选在售套餐
                    </p>
                  )}
                </div>
              </div>

              {formData.salesMode !== 'cdk' && (
                <>
                  <AdminSpreadFields
                    rule={rule}
                    onChange={(patch) => setRule((current) => ({ ...current, ...patch }))}
                  />
                  <AdminQuoteList
                    rule={rule}
                    products={packageOptions.filter((item) =>
                      selectedProducts.includes(String(item.id)),
                    )}
                  />
                </>
              )}
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <FormField label="站点域名（可稍后绑定）">
                <Input
                  value={domain}
                  placeholder="shop.example.com"
                  onChange={(e) => setDomain(e.target.value)}
                />
              </FormField>
              <div className="rounded-xl border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-4 text-sm text-[var(--a-fg)]">
                <p className="font-medium">
                  {formData.displayName || formData.username} · 已选 {selectedProducts.length} 个套餐
                  {' · '}
                  {formData.salesMode === 'cdk'
                    ? '卡密销售'
                    : `基础分成 ${percent(rule.commission_rate)} · 最低收益 ¥${
                        rule.min_profit_amount
                      } · 超额服务费率 ${percent(rule.premium_fee_rate)}`}
                </p>
                <p className="mt-2 text-xs text-[var(--a-fg-muted)]">
                  创建后站点为待开通，仅默认允许注册。请核实域名与价格后在站点管理正式营业。
                </p>
              </div>
            </div>
          )}
        </DialogBody>
        <DialogFooter>
          <Button
            variant="ghost"
            disabled={submitting}
            onClick={() => (step === 1 ? onOpenChange(false) : setStep(step - 1))}
          >
            {step === 1 ? '取消' : '上一步'}
          </Button>
          {step === 3 ? (
            <Button variant="primary" loading={submitting} onClick={onSubmit}>
              确认创建
            </Button>
          ) : (
            <Button
              variant="primary"
              disabled={
                step === 2 &&
                (!selectedProducts.length ||
                  (formData.salesMode !== 'cdk' &&
                    (!validRule(rule) || Number(rule.commission_rate) <= 0)))
              }
              onClick={() => {
                if (step !== 1 || validateForm(true)) setStep(step + 1);
              }}
            >
              下一步
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export const ToggleStatusDialog: React.FC<{
  target: Distributor | null;
  submitting: boolean;
  onClose: () => void;
  onConfirm: () => void;
}> = ({ target, submitting, onClose, onConfirm }) => (
  <Dialog open={Boolean(target)} onOpenChange={(open) => !submitting && !open && onClose()}>
    <DialogContent size="sm">
      <DialogHeader>
        <DialogTitle>{target?.status === 1 ? '停用分销商账号' : '启用分销商账号'}</DialogTitle>
      </DialogHeader>
      <DialogBody className="space-y-3">
        <Alert
          tone={target?.status === 1 ? 'warning' : 'success'}
          title={target?.username || '未选择账号'}
        >
          {target?.status === 1
            ? '停用会立即终止所有设备会话，并让域名映射和该分销商卡密的后续兑换失效；历史卡密与流水仍会保留。'
            : '启用后会恢复域名映射和名下有效卡密的兑换；能否重新登录还取决于“登录分销商后台”权限。'}
        </Alert>
        <p className="text-sm text-[var(--a-fg-muted)]">确认执行此状态变更吗？</p>
      </DialogBody>
      <DialogFooter>
        <Button variant="ghost" disabled={submitting} onClick={onClose}>
          取消
        </Button>
        <Button
          variant={target?.status === 1 ? 'warningSoft' : 'primary'}
          loading={submitting}
          disabled={submitting}
          onClick={onConfirm}
        >
          确认{target?.status === 1 ? '停用' : '启用'}
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
);

export const CloseDistributorDialog: React.FC<{
  target: Distributor | null;
  risks: LifecycleRisk | null;
  confirmText: string;
  setConfirmText: (value: string) => void;
  stockConfirmed: boolean;
  setStockConfirmed: (value: boolean) => void;
  closing: boolean;
  onClose: () => void;
  onConfirm: () => void;
}> = ({
  target,
  risks,
  confirmText,
  setConfirmText,
  stockConfirmed,
  setStockConfirmed,
  closing,
  onClose,
  onConfirm,
}) => (
  <Dialog open={Boolean(target)} onOpenChange={(open) => !closing && !open && onClose()}>
    <DialogContent size="md">
      <DialogHeader>
        <DialogTitle>永久关闭分销商</DialogTitle>
      </DialogHeader>
      <DialogBody className="space-y-3.5 text-sm">
        <Alert tone="danger" title={target?.username || ''}>
          关闭不可撤销，不会删除已使用的账号记录。
        </Alert>
        {risks && (
          <div className="space-y-1.5 rounded-xl border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-3.5 text-xs text-[var(--a-fg-muted)]">
            <p className="text-[var(--a-fg)]">
              余额 ¥{risks.balance}，待处理收益 ¥{risks.settlement?.pending || 0}，可用收益 ¥
              {risks.settlement?.available || 0}，未使用卡密 {risks.unresolved_cdk_stock} 张。
            </p>
            <p>
              将关闭 {risks.sites} 个站点，释放 {risks.exclusive_members} 位会员。尚有{' '}
              {risks.open_orders} 笔未支付订单、{risks.active_children} 个下级代理。
            </p>
          </div>
        )}
        {Boolean(risks?.unresolved_cdk_stock) && (
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-[var(--a-fg)]">
            <Switch checked={stockConfirmed} onCheckedChange={setStockConfirmed} />
            <span>确认转换未使用卡密为公共白牌</span>
          </label>
        )}
        <FormField label="输入账号确认" required>
          <Input
            value={confirmText}
            placeholder={target?.username}
            onChange={(e) => setConfirmText(e.target.value)}
          />
        </FormField>
      </DialogBody>
      <DialogFooter>
        <Button variant="ghost" disabled={closing} onClick={onClose}>
          取消
        </Button>
        <Button
          variant="danger"
          loading={closing}
          disabled={
            closing ||
            confirmText !== target?.username ||
            Boolean(risks?.unresolved_cdk_stock && !stockConfirmed)
          }
          onClick={onConfirm}
        >
          永久关闭
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
);

export const DeleteDistributorDialog: React.FC<{
  target: Distributor | null;
  submitting: boolean;
  onClose: () => void;
  onConfirm: () => void;
}> = ({ target, submitting, onClose, onConfirm }) => (
  <Dialog open={Boolean(target)} onOpenChange={(open) => !submitting && !open && onClose()}>
    <DialogContent size="sm">
      <DialogHeader>
        <DialogTitle className="text-[var(--a-danger)]">删除分销商账号记录</DialogTitle>
      </DialogHeader>
      <DialogBody className="space-y-3 text-sm">
        <Alert tone="danger" title="优先考虑停用账号">
          删除只移除分销商账号记录，不会自动回收此前生成的卡密，也不会清理历史余额流水。删除后无法在分销商后台登录。
        </Alert>
        <p>
          确定删除 <strong>{target?.username}</strong> 吗？
        </p>
      </DialogBody>
      <DialogFooter>
        <Button variant="ghost" disabled={submitting} onClick={onClose}>
          取消
        </Button>
        <Button variant="danger" loading={submitting} disabled={submitting} onClick={onConfirm}>
          确认删除
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
);

export const CreateDistributorSiteDialog: React.FC<{
  open: boolean;
  onOpenChange: (open: boolean) => void;
  siteName: string;
  setSiteName: (value: string) => void;
  siteDomain: string;
  setSiteDomain: (value: string) => void;
  creating: boolean;
  onConfirm: () => void;
}> = ({
  open,
  onOpenChange,
  siteName,
  setSiteName,
  siteDomain,
  setSiteDomain,
  creating,
  onConfirm,
}) => (
  <Dialog open={open} onOpenChange={(next) => !creating && onOpenChange(next)}>
    <DialogContent size="md">
      <DialogHeader>
        <DialogTitle>为该代理创建站点</DialogTitle>
      </DialogHeader>
      <DialogBody className="space-y-4">
        <Alert tone="info" title="站点承载全部经营属性">
          创建后默认白牌、纯 CDK 兑换、不计佣；域名、品牌、公告、功能、套餐售价与分账规则都可以在「经营配置」里继续调整。
        </Alert>
        <FormField label="站点名称" required>
          <Input
            maxLength={120}
            value={siteName}
            onChange={(e) => setSiteName(e.target.value)}
          />
        </FormField>
        <FormField
          label="访问域名"
          required
          hint="每行一个已配置好的域名；本功能不修改 DNS 或网关。"
        >
          <Textarea
            rows={3}
            value={siteDomain}
            onChange={(e) => setSiteDomain(e.target.value)}
          />
        </FormField>
      </DialogBody>
      <DialogFooter>
        <Button variant="ghost" disabled={creating} onClick={() => onOpenChange(false)}>
          取消
        </Button>
        <Button variant="primary" loading={creating} onClick={onConfirm}>
          创建站点
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
);

export const DeleteDistributorSiteDialog: React.FC<{
  open: boolean;
  onOpenChange: (open: boolean) => void;
  site: DistributorSite | null;
  deleting: boolean;
  onConfirm: () => void;
}> = ({ open, onOpenChange, site, deleting, onConfirm }) => (
  <Dialog open={open} onOpenChange={(next) => !deleting && onOpenChange(next)}>
    <DialogContent size="sm">
      <DialogHeader>
        <DialogTitle className="text-[var(--a-danger)]">删除站点配置</DialogTitle>
      </DialogHeader>
      <DialogBody className="space-y-3 text-sm">
        <Alert tone="danger" title="删除后该代理的经营配置将全部移除">
          有订单或佣金流水的站点只能停用不能删除；如果只是想暂停销售，请改为把站点状态设为「暂停新销售」。
        </Alert>
        <p>
          确定删除站点 <strong>{site?.name}</strong>（ID {site?.id}）吗？
        </p>
      </DialogBody>
      <DialogFooter>
        <Button variant="ghost" disabled={deleting} onClick={() => onOpenChange(false)}>
          取消
        </Button>
        <Button variant="danger" loading={deleting} onClick={onConfirm}>
          确认删除
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
);
