import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Code2, Eye, RefreshCw, RotateCcw, Save, Search } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { useAdminAuth } from '../../../contexts/AdminAuthContext';
import adminApiService from '../../../services/adminApi';
import type { SystemConfig, UpdateConfigRequest } from '../../../types/admin';
import {
  CardsSkeleton,
  EmptyState,
  ErrorState,
  FormField,
  PageHeader,
  SegmentedControl,
} from '../../components';
import {
  adminToast,
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CodeBlock,
  ConfirmDialog,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
  Textarea,
  type ConfirmRequest,
} from '../../ui';
import { BarkConfigEditor } from './editors/BarkConfigEditor';
import { BillRuleConfigEditor } from './editors/BillRuleConfigEditor';
import { CompensationConfigEditor } from './editors/CompensationConfigEditor';
import { CustomerServiceConfigEditor } from './editors/CustomerServiceConfigEditor';
import { DistributorLevelDiscountsEditor } from './editors/DistributorLevelDiscountsEditor';
import { ExpiryNoticeTemplatesEditor } from './editors/ExpiryNoticeTemplatesEditor';
import { HomeInfoConfigEditor } from './editors/HomeInfoConfigEditor';
import { InviteCashbackSettingsEditor } from './editors/InviteCashbackSettingsEditor';
import { InvitePolicyConfigEditor } from './editors/InvitePolicyConfigEditor';
import { InvoiceConfigEditor } from './editors/InvoiceConfigEditor';
import { McpConfigEditor } from './editors/McpConfigEditor';
import PagePatchEditor from './editors/PagePatchEditor';
import { PaymentMethodsConfigEditor } from './editors/PaymentMethodsConfigEditor';
import { PromotionCodeConfigEditor } from './editors/PromotionCodeConfigEditor';
import { SpeedTestNodesEditor } from './editors/SpeedTestNodesEditor';
import { TeamPlanConfigEditor } from './editors/TeamPlanConfigEditor';
import { UserCenterTabBadgesConfigEditor } from './editors/UserCenterTabBadgesConfigEditor';

const settingsCategoryMap: Record<string, string> = {
  基础设置: '基础与品牌',
  系统设置: '基础与品牌',
  订阅设置: '基础与品牌',
  账号与通知: '账号与邮箱',
  通知设置: '通知与邮件',
  支付与开票: '支付与开票',
  套餐与权益: '套餐与团队',
  补偿设置: '套餐与团队',
  风控与限速: '性能与告警',
  性能与告警: '性能与告警',
  邀请与增长: '邀请与增长',
  邀请配置: '邀请与增长',
  在线客服: '客服与AI',
  客服与AI: '客服与AI',
  通知与邮件: '通知与邮件',
  外部集成: '外部集成',
  'next-admin': '外部集成',
  白牌设置: '渠道与站点',
  高级设置: '高级设置',
};

const VISUAL_CONFIG_KEYS: Record<string, true> = {
  SPEEDTEST_URL_LIST: true,
  HOME_INFO: true,
  SEND_BARK_CONFIG: true,
  DISTRIBUTOR_LEVEL_DISCOUNTS: true,
  CUSTOMER_SERVICE_CONFIG: true,
  MCP_CONFIG: true,
  USER_CENTER_TAB_BADGES: true,
  INVOICE_CONFIG: true,
  INVITE_POLICY: true,
  INVITE_CASHBACK_CONFIG: true,
  PROMOTION_CODE_CONFIG: true,
  COMPENSATION_CONFIG: true,
  BILL_RULE: true,
  TEAM_PLAN_CONFIG: true,
  EXPIRY_NOTICE_TEMPLATES: true,
  PAYMENT_METHODS_CONFIG: true,
};

const formatJsonPreview = (raw: string): string => {
  try {
    return JSON.stringify(JSON.parse(raw || '{}'), null, 2);
  } catch {
    return raw || '';
  }
};

/**
 * 系统配置管理页面
 * 提供系统配置的查看和编辑功能
 */
const SettingsManagePage: React.FC = () => {
  const { can, principal } = useAdminAuth();
  const canUpdate = can('config.update');
  const canManageMcp = can('mcp.agent.manage');
  const canWriteSecret = can('config.secret.write');
  const canReloadRuntime = can('config.runtime.reload');
  const canReadPackages = can('package.read');

  const canEditConfig = useCallback(
    (config: SystemConfig) =>
      config.editable &&
      canUpdate &&
      (!config.sensitive || canWriteSecret) &&
      (config.key !== 'MCP_CONFIG' || canManageMcp),
    [canUpdate, canWriteSecret, canManageMcp],
  );

  const [configs, setConfigs] = useState<SystemConfig[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [configValues, setConfigValues] = useState<Record<string, string>>({});
  const [billRuleDraft, setBillRuleDraft] = useState(false);
  const [rawJsonConfigKeys, setRawJsonConfigKeys] = useState<Set<string>>(() => new Set());
  const [reloadingLimit, setReloadingLimit] = useState(false);
  const [selectedGroup, setSelectedGroup] = useState<string>('');
  const [searchParams, setSearchParams] = useSearchParams();
  const [configQuery, setConfigQuery] = useState(() => searchParams.get('q') || '');
  const [packageLevels, setPackageLevels] = useState<Array<{ level: string; category: string }>>(
    [],
  );
  const [packageOptions, setPackageOptions] = useState<
    Array<{ id: number; package_name: string; category: string; level: string }>
  >([]);
  const [confirmRequest, setConfirmRequest] = useState<ConfirmRequest | null>(null);

  const fetchConfigs = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const response = await adminApiService.getConfigs();
      if (response.code === 20000) {
        const list: SystemConfig[] = Array.isArray(response.data) ? response.data : [];
        setConfigs(list);
        const values: Record<string, string> = {};
        list.forEach((config) => {
          values[config.key] = config.value;
        });
        setConfigValues(values);
      } else {
        const msg = response.msg || '获取系统配置失败';
        setLoadError(msg);
        adminToast.error(msg);
      }
    } catch {
      setLoadError('获取系统配置失败');
      adminToast.error('获取系统配置失败');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchConfigs();
  }, [fetchConfigs]);

  useEffect(() => {
    if (!canReadPackages) return;
    void (async () => {
      try {
        const resp = await adminApiService.getPackages({ page_size: 1000 });
        if (resp.code === 20000 && Array.isArray(resp.data)) {
          const seen = new Set<string>();
          const levels: Array<{ level: string; category: string }> = [];
          setPackageOptions(
            resp.data.map((item) => ({
              id: item.id,
              package_name: item.package_name,
              category: item.category,
              level: item.level,
            })),
          );
          resp.data.forEach((p) => {
            const key = `${p.level}|${p.category}`;
            if (p.level && p.category && !seen.has(key)) {
              seen.add(key);
              levels.push({ level: p.level, category: p.category });
            }
          });
          setPackageLevels(levels);
        }
      } catch {
        adminToast.error('加载补偿套餐选项失败');
      }
    })();
  }, [canReadPackages]);

  const updateConfigValue = (key: string, value: string) => {
    setConfigValues((prev) => ({
      ...prev,
      [key]: value,
    }));
  };

  const toggleConfigMode = (key: string) => {
    setRawJsonConfigKeys((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const reloadLimitConfig = async () => {
    const savedValue = configs.find((config) => config.key === 'BILL_RULE')?.value;
    if (savedValue !== undefined && configValues.BILL_RULE !== savedValue) {
      adminToast.warning('请先保存计费限速规则，再刷新限速器');
      return;
    }
    setReloadingLimit(true);
    try {
      const response = await adminApiService.reloadLimitConfig();
      if (response.code !== 20000) throw new Error(response.msg || '刷新限速器失败');
      adminToast.success(response.msg || '限速器已重新加载');
    } catch (error) {
      adminToast.error(error instanceof Error ? error.message : '刷新限速器失败');
    } finally {
      setReloadingLimit(false);
    }
  };

  const saveConfig = async (key: string, value: string) => {
    try {
      const updateData: UpdateConfigRequest = { key, value };
      const response = await adminApiService.updateConfig(updateData);
      if (response.code === 20000) {
        adminToast.success('配置保存成功');
        await fetchConfigs();
      } else {
        adminToast.error(response.msg || '配置保存失败');
      }
    } catch {
      adminToast.error('配置保存失败');
    }
  };

  const groupedConfigs = useMemo(
    () =>
      configs.reduce(
        (groups, config) => {
          const group = settingsCategoryMap[config.group || ''] || '高级设置';
          if (!groups[group]) groups[group] = [];
          groups[group].push(config);
          return groups;
        },
        {} as Record<string, SystemConfig[]>,
      ),
    [configs],
  );

  const groupKeys = useMemo(() => {
    const preferredOrder = [
      '基础与品牌',
      '账号与邮箱',
      '支付与开票',
      '套餐与团队',
      '邀请与增长',
      '客服与AI',
      '通知与邮件',
      '外部集成',
      '性能与告警',
      '高级设置',
    ];
    return [
      ...preferredOrder.filter((group) => groupedConfigs[group]),
      ...Object.keys(groupedConfigs)
        .filter((group) => !preferredOrder.includes(group))
        .sort(),
    ];
  }, [groupedConfigs]);

  const visibleConfigs = useMemo(() => {
    const needle = configQuery.trim().toLowerCase();
    const source = needle
      ? Object.values(groupedConfigs).flat()
      : groupedConfigs[selectedGroup] || [];
    return source.filter(
      (config) => !needle || `${config.key} ${config.description}`.toLowerCase().includes(needle),
    );
  }, [configQuery, groupedConfigs, selectedGroup]);

  useEffect(() => {
    if (!selectedGroup && groupKeys.length > 0) {
      setSelectedGroup(groupKeys[0]);
    }
  }, [groupKeys, selectedGroup]);

  const saveAllConfigs = async () => {
    setSaving(true);
    try {
      const scope = selectedGroup ? groupedConfigs[selectedGroup] || [] : configs;
      const changedConfigs = scope.filter(
        (config) => configValues[config.key] !== config.value && canEditConfig(config),
      );

      if (changedConfigs.length === 0) {
        adminToast.warning('没有配置需要保存');
        return;
      }

      const invalidJson = changedConfigs.find(
        (c) =>
          c.type === 'json' &&
          (() => {
            try {
              JSON.parse(configValues[c.key] || '');
              return false;
            } catch {
              return true;
            }
          })(),
      );
      if (invalidJson) {
        adminToast.error(`配置项 ${invalidJson.description} 的 JSON 格式无效，请修正后再保存`);
        return;
      }

      const promises = changedConfigs.map((config) =>
        adminApiService.updateConfig({
          key: config.key,
          value: configValues[config.key],
        }),
      );

      const results = await Promise.all(promises);
      const failedCount = results.filter((result) => result.code !== 20000).length;

      if (failedCount === 0) {
        adminToast.success(`成功保存${changedConfigs.length}个配置`);
        await fetchConfigs();
      } else {
        adminToast.warning(`保存完成，${failedCount}个配置保存失败`);
      }
    } catch {
      adminToast.error('批量保存配置失败');
    } finally {
      setSaving(false);
    }
  };

  const resetConfigs = () => {
    if (!selectedGroup) return;
    const values: Record<string, string> = { ...configValues };
    (groupedConfigs[selectedGroup] || []).forEach((config) => {
      values[config.key] = config.value;
    });
    setConfigValues(values);
    adminToast.success('当前分类配置已重置');
  };

  const updateQuery = (value: string) => {
    setConfigQuery(value);
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (value.trim()) next.set('q', value);
        else next.delete('q');
        return next;
      },
      { replace: true },
    );
  };

  const openSingleSaveConfirm = (config: SystemConfig, value: string) => {
    const previewLine = VISUAL_CONFIG_KEYS[config.key]
      ? '页面中的可视化配置将按当前值保存。'
      : `新值：${value || ''}`;
    setConfirmRequest({
      title: '确认提交配置',
      description: `即将提交以下配置项：\n${config.description}\n键：${config.key}\n${previewLine}`,
      confirmLabel: '确认提交',
      onConfirm: async () => {
        await saveConfig(config.key, value);
      },
    });
  };

  const renderConfigInput = (config: SystemConfig) => {
    const value = configValues[config.key] || '';
    const editable = canEditConfig(config);
    const isChanged = value !== config.value || (config.key === 'BILL_RULE' && billRuleDraft);
    const isJson = config.type === 'json';
    const supportsModeSwitch = isJson && Boolean(VISUAL_CONFIG_KEYS[config.key]);
    const showRawJson = supportsModeSwitch && rawJsonConfigKeys.has(config.key);
    const isJsonValid = !isJson
      ? true
      : (() => {
          try {
            JSON.parse(value || '');
            return true;
          } catch {
            return false;
          }
        })();

    if (config.type === 'bool') {
      return (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[14px] font-semibold text-[var(--a-fg)]">
                {config.description}
              </span>
              {isChanged && <Badge tone="warning">未保存</Badge>}
            </div>
            <div className="mt-0.5 font-mono text-xs text-[var(--a-fg-subtle)]">
              配置键: {config.key}
            </div>
          </div>
          <div className="flex items-center gap-2.5">
            {editable && isChanged && (
              <>
                <Button
                  size="xs"
                  variant="primary"
                  onClick={() => openSingleSaveConfirm(config, value)}
                >
                  <Save className="h-3 w-3" />
                  确认
                </Button>
                <Button
                  size="xs"
                  variant="ghost"
                  onClick={() => updateConfigValue(config.key, config.value)}
                >
                  取消
                </Button>
              </>
            )}
            <Switch
              aria-label={config.description}
              checked={['1', 'true', 'yes', 'on'].includes(String(value).trim().toLowerCase())}
              onCheckedChange={(selected) =>
                updateConfigValue(config.key, selected ? 'true' : 'false')
              }
              disabled={!editable}
            />
          </div>
        </div>
      );
    }

    return (
      <div className="space-y-3">
        <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-start">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[14px] font-semibold text-[var(--a-fg)]">
                {config.description}
              </span>
              {config.sensitive && (
                <Badge tone={config.configured ? 'success' : 'warning'}>
                  {config.configured ? '已配置（不回显）' : '未配置'}
                </Badge>
              )}
              {isChanged && <Badge tone="warning">未保存</Badge>}
              {config.required && <Badge tone="neutral">必填</Badge>}
            </div>
            <div className="mt-0.5 font-mono text-xs text-[var(--a-fg-subtle)]">
              配置键: {config.key}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {config.key === 'BILL_RULE' && canReloadRuntime && (
              <Button
                size="xs"
                variant="secondary"
                loading={reloadingLimit}
                disabled={reloadingLimit}
                onClick={() => void reloadLimitConfig()}
              >
                {!reloadingLimit && <RefreshCw className="h-3 w-3" />}
                刷新限速器
              </Button>
            )}
            {supportsModeSwitch && (
              <Button size="xs" variant="outline" onClick={() => toggleConfigMode(config.key)}>
                {showRawJson ? (
                  <>
                    <Eye className="h-3 w-3" />
                    切换可视化
                  </>
                ) : (
                  <>
                    <Code2 className="h-3 w-3" />
                    查看原始 JSON
                  </>
                )}
              </Button>
            )}
            {editable && isChanged && (
              <>
                <Button
                  size="xs"
                  variant="primary"
                  disabled={!isJsonValid}
                  onClick={() => {
                    if (!isJsonValid) {
                      adminToast.warning('JSON 格式无效，请检查后再确认');
                      return;
                    }
                    openSingleSaveConfirm(config, value);
                  }}
                >
                  <Save className="h-3 w-3" />
                  确认
                </Button>
                <Button
                  size="xs"
                  variant="ghost"
                  onClick={() => updateConfigValue(config.key, config.value)}
                >
                  取消
                </Button>
              </>
            )}
          </div>
        </div>

        {showRawJson ? (
          editable ? (
            <div className="space-y-1.5">
              <Textarea
                aria-label={`${config.description} 原始 JSON`}
                value={value}
                onChange={(e) => updateConfigValue(config.key, e.target.value)}
                rows={12}
                className={`font-mono text-xs ${
                  !isJsonValid
                    ? 'border-[var(--a-danger)] focus:border-[var(--a-danger)]'
                    : isChanged
                      ? 'border-[var(--a-warning)]'
                      : ''
                }`}
              />
              {!isJsonValid && (
                <p role="alert" className="text-xs text-[var(--a-danger)]">
                  JSON 格式无效
                </p>
              )}
            </div>
          ) : (
            <CodeBlock
              language="json"
              title={`${config.key}（原始 JSON）`}
              code={formatJsonPreview(value)}
              maxHeight="420px"
            />
          )
        ) : config.key === 'HOME_INFO' ? (
          <HomeInfoConfigEditor
            value={value}
            onChange={(json) => updateConfigValue(config.key, json)}
            disabled={!editable}
          />
        ) : config.key === 'SPEEDTEST_URL_LIST' ? (
          <SpeedTestNodesEditor
            value={value}
            onChange={(nextValue) => updateConfigValue(config.key, nextValue)}
            disabled={!editable}
          />
        ) : config.key === 'SEND_BARK_CONFIG' ? (
          <BarkConfigEditor
            value={value}
            onChange={(json) => updateConfigValue(config.key, json)}
            disabled={!editable}
          />
        ) : config.key === 'DISTRIBUTOR_LEVEL_DISCOUNTS' ? (
          <DistributorLevelDiscountsEditor
            value={value}
            onChange={(json) => updateConfigValue(config.key, json)}
            disabled={!editable}
            packages={packageOptions}
          />
        ) : config.key === 'NOTICE' ||
          config.key === 'ABOUT_US_CONTENT' ||
          config.key === 'LIMITED_ACTIVITY_CONTENT' ||
          config.key.startsWith('SUBSCRIPTION_NOTICE_') ? (
          <div className="space-y-1">
            <Textarea
              value={value}
              onChange={(e) => updateConfigValue(config.key, e.target.value)}
              disabled={!editable}
              placeholder={`请输入${config.description}（支持Markdown格式）`}
              rows={5}
              className={isChanged ? 'border-[var(--a-warning)]' : undefined}
            />
            {(config.key === 'ABOUT_US_CONTENT' ||
              config.key === 'LIMITED_ACTIVITY_CONTENT' ||
              config.key.startsWith('SUBSCRIPTION_NOTICE_')) && (
              <p className="text-xs text-[var(--a-fg-subtle)]">
                支持Markdown：标题、列表、**粗体**、链接等
              </p>
            )}
          </div>
        ) : config.key === 'PROMOTION_CODE_CONFIG' ? (
          <PromotionCodeConfigEditor
            value={value}
            onChange={(json) => updateConfigValue(config.key, json)}
            disabled={!editable}
            packages={packageOptions}
          />
        ) : config.key === 'COMPENSATION_CONFIG' ? (
          <CompensationConfigEditor
            value={value}
            onChange={(json) => updateConfigValue(config.key, json)}
            disabled={!editable}
            levelOptions={packageLevels}
          />
        ) : config.key === 'CUSTOMER_SERVICE_CONFIG' ? (
          <CustomerServiceConfigEditor
            value={value}
            onChange={(json) => updateConfigValue(config.key, json)}
            disabled={!editable}
          />
        ) : config.key === 'MCP_CONFIG' ? (
          <McpConfigEditor
            value={value}
            onChange={(json) => updateConfigValue(config.key, json)}
            disabled={!editable}
          />
        ) : config.key === 'USER_CENTER_TAB_BADGES' ? (
          <UserCenterTabBadgesConfigEditor
            value={value}
            onChange={(json) => updateConfigValue(config.key, json)}
            disabled={!editable}
          />
        ) : config.key === 'INVOICE_CONFIG' ? (
          <InvoiceConfigEditor
            value={value}
            onChange={(json) => updateConfigValue(config.key, json)}
            disabled={!editable}
          />
        ) : config.key === 'INVITE_POLICY' ? (
          <InvitePolicyConfigEditor
            value={value}
            onChange={(json) => updateConfigValue(config.key, json)}
            disabled={!editable}
            packages={packageOptions}
          />
        ) : config.key === 'INVITE_CASHBACK_CONFIG' ? (
          <InviteCashbackSettingsEditor
            value={value}
            onChange={(json) => updateConfigValue(config.key, json)}
            disabled={!editable}
          />
        ) : config.key === 'TEAM_PLAN_CONFIG' ? (
          <TeamPlanConfigEditor
            value={value}
            onChange={(json) => updateConfigValue(config.key, json)}
            disabled={!editable}
            packages={packageOptions}
          />
        ) : config.key === 'PAYMENT_METHODS_CONFIG' ? (
          <PaymentMethodsConfigEditor
            value={value}
            onChange={(json) => updateConfigValue(config.key, json)}
            disabled={!editable}
          />
        ) : config.key === 'BILL_RULE' ? (
          <BillRuleConfigEditor
            value={value}
            onChange={(json) => updateConfigValue(config.key, json)}
            onDraftChange={setBillRuleDraft}
            disabled={!editable}
            legacyType={configValues.BILL_RULE_TYPE || 'fixed'}
            packageLevels={Array.from(new Set(packageLevels.map((item) => item.level)))}
          />
        ) : config.key === 'BILL_RULE_TYPE' ? (
          <FormField
            label="旧版规则模式"
            hint="仅用于转换尚未升级到 v2 的 BILL_RULE；v2 中每条限额可单独选择固定或滑动窗口。"
            className="max-w-md"
          >
            <Select
              value={value || 'fixed'}
              onValueChange={(nextValue) => updateConfigValue(config.key, nextValue || 'fixed')}
              disabled={!editable}
            >
              <SelectTrigger aria-label="旧版规则模式">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="fixed">统一限速</SelectItem>
                <SelectItem value="detailed">按模型明细限速</SelectItem>
              </SelectContent>
            </Select>
          </FormField>
        ) : config.key === 'EXPIRY_NOTICE_TEMPLATES' ? (
          <ExpiryNoticeTemplatesEditor
            value={value}
            onChange={(json) => updateConfigValue(config.key, json)}
            disabled={!editable}
            draftSaved={!isChanged}
            onPublished={() => void fetchConfigs()}
          />
        ) : isJson ? (
          editable ? (
            <div className="space-y-1.5">
              <Textarea
                value={value}
                onChange={(e) => updateConfigValue(config.key, e.target.value)}
                placeholder={`请输入合法的 JSON（${config.description}）`}
                rows={6}
                className={`font-mono text-xs ${
                  !isJsonValid
                    ? 'border-[var(--a-danger)] focus:border-[var(--a-danger)]'
                    : isChanged
                      ? 'border-[var(--a-warning)]'
                      : ''
                }`}
              />
              {!isJsonValid && (
                <p role="alert" className="text-xs text-[var(--a-danger)]">
                  JSON 格式无效
                </p>
              )}
            </div>
          ) : (
            <CodeBlock
              language="json"
              title={`${config.key}（JSON）`}
              code={formatJsonPreview(value)}
              maxHeight="360px"
            />
          )
        ) : config.type === 'int' ? (
          <Input
            type="number"
            step={1}
            value={value}
            onChange={(e) => updateConfigValue(config.key, e.target.value)}
            disabled={!editable}
            placeholder={`请输入${config.description}`}
            className={isChanged ? 'border-[var(--a-warning)]' : undefined}
          />
        ) : (
          <Input
            masked={config.sensitive}
            value={value}
            onChange={(e) => updateConfigValue(config.key, e.target.value)}
            disabled={!editable}
            placeholder={
              config.sensitive && config.configured
                ? '输入新值以覆盖；现有值不会回显'
                : `请输入${config.description}`
            }
            className={isChanged ? 'border-[var(--a-warning)]' : undefined}
          />
        )}

        {config.required && <div className="text-xs text-[var(--a-fg-subtle)]">* 此配置为必填项</div>}
      </div>
    );
  };

  const hasChanges = useMemo(() => {
    if (!selectedGroup) return false;
    const currentGroup = groupedConfigs[selectedGroup] || [];
    return currentGroup.some(
      (config) =>
        canEditConfig(config) &&
        (configValues[config.key] !== config.value ||
          (config.key === 'BILL_RULE' && billRuleDraft)),
    );
  }, [billRuleDraft, canEditConfig, groupedConfigs, selectedGroup, configValues]);

  const segmentedItems = useMemo(
    () =>
      groupKeys.map((group) => ({
        key: group,
        label: group,
        count: groupedConfigs[group]?.length || 0,
      })),
    [groupKeys, groupedConfigs],
  );

  if (loading && configs.length === 0) {
    return (
      <div className="flex flex-1 flex-col pb-8">
        <PageHeader title="系统配置" description="管理系统参数、功能开关与可视化策略配置" />
        <div className="px-4 md:px-6">
          <CardsSkeleton compact rows={6} label="加载配置中…" />
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col pb-8">
      <PageHeader
        title="系统配置"
        count={configs.length}
        description="管理系统参数、功能开关与可视化策略配置"
        actions={
          <>
            <Button size="sm" variant="outline" onClick={() => void fetchConfigs()} disabled={loading}>
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              刷新
            </Button>
            <Button size="sm" variant="secondary" onClick={resetConfigs} disabled={!selectedGroup}>
              <RotateCcw className="h-3.5 w-3.5" />
              重置
            </Button>
            <Button
              size="sm"
              variant="primary"
              onClick={() => void saveAllConfigs()}
              loading={saving}
              disabled={!hasChanges || !canUpdate}
            >
              {!saving && <Save className="h-3.5 w-3.5" />}
              {hasChanges ? '保存当前分类' : '无变更'}
            </Button>
          </>
        }
      />

      <div className="space-y-4 px-4 md:px-6">
        {loadError && (
          <ErrorState message={loadError} onRetry={() => void fetchConfigs()} />
        )}

        {principal?.is_superadmin && <PagePatchEditor />}

        <Card>
          <CardHeader className="flex-col items-stretch gap-3">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              {segmentedItems.length > 0 && (
                <SegmentedControl
                  items={segmentedItems}
                  value={selectedGroup}
                  onChange={setSelectedGroup}
                  ariaLabel="配置分类"
                />
              )}
              <div className="w-full shrink-0 lg:w-64">
                <Input
                  type="search"
                  name="admin-settings-search"
                  autoComplete="off"
                  spellCheck={false}
                  aria-label="搜索配置"
                  placeholder="搜索配置键或说明"
                  startIcon={<Search className="h-3.5 w-3.5" />}
                  value={configQuery}
                  onChange={(e) => updateQuery(e.target.value)}
                />
              </div>
            </div>
            {configQuery.trim() && (
              <div className="flex items-center justify-between text-xs text-[var(--a-fg-muted)]">
                <span>
                  全部分类搜索「{configQuery.trim()}」，匹配 {visibleConfigs.length} 项
                </span>
                <button
                  type="button"
                  onClick={() => updateQuery('')}
                  className="font-medium text-[var(--a-primary-text)] hover:underline"
                >
                  清除搜索
                </button>
              </div>
            )}
          </CardHeader>

          <CardContent className="p-0">
            {visibleConfigs.length === 0 ? (
              <div className="py-12">
                <EmptyState
                  title={configQuery.trim() ? '没有匹配的配置项' : '暂无配置项'}
                  description={
                    configQuery.trim()
                      ? '请尝试其他配置键或说明关键词'
                      : '当前分类下没有可显示的配置项'
                  }
                />
              </div>
            ) : (
              <div className="divide-y divide-[var(--a-border)]">
                {visibleConfigs.map((config) => (
                  <div key={config.key} className="px-5 py-4">
                    {renderConfigInput(config)}
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <ConfirmDialog request={confirmRequest} onClose={() => setConfirmRequest(null)} />
    </div>
  );
};

export default SettingsManagePage;
