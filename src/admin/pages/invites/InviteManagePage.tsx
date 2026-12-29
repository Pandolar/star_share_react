import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ColumnDef, RowSelectionState } from '@tanstack/react-table';
import dayjs from 'dayjs';
import { CheckCheck, Filter, RefreshCw, Save, Search } from 'lucide-react';
import { useAdminAuth } from '../../../contexts/AdminAuthContext';
import adminApiService from '../../../services/adminApi';
import type {
  InviteCashbackConfig,
  InvitePolicyConfig,
  InvitePolicyOverride,
  InviteRewardRecord,
  User,
  WorkOrder,
} from '../../../types/admin';
import {
  DataTable,
  EmptyState,
  FilterBar,
  FormField,
  InfoGrid,
  LoadingState,
  PageHeader,
  PackageIdentityCell,
  SegmentedControl,
  UserIdentityCell,
  type AdminColumnMeta,
  type SegmentedItem,
} from '../../components';
import { formatCurrency } from '../../lib/format';
import {
  adminToast,
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ConfirmDialog,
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
  SimpleTooltip,
  Switch,
  Textarea,
  type BadgeProps,
  type ConfirmRequest,
} from '../../ui';
import InviteCashbackConfigEditor from './InviteCashbackConfigEditor';
import { InviteCashbackDataCenter } from './InviteCashbackDataCenter';

interface InvitePolicyFormState {
  enabled: boolean;
  reward_mode: 'duration';
  reward_ratio: string;
  max_reward_order_count: string;
  package_rules: string;
}

type InviteTabKey = 'analytics' | 'cashback' | 'rewards' | 'withdrawals' | 'inviters' | 'policy';

const INVITER_PAGE_SIZE = 10;
const PAYABLE_STATUSES = ['pending', 'processing', 'approved'];

const isPayableWorkorder = (item: WorkOrder) => PAYABLE_STATUSES.includes(item.status);

const workorderAmount = (item: WorkOrder) =>
  item.amount == null ? '未记录' : formatCurrency(Number(item.amount));

const createDefaultPolicyForm = (): InvitePolicyFormState => ({
  enabled: true,
  reward_mode: 'duration',
  reward_ratio: '0.10',
  max_reward_order_count: '3',
  package_rules: '{}',
});

const createDefaultCashbackConfig = (): InviteCashbackConfig => ({
  enabled: false,
  withdrawal: { enabled: false, min_amount: 100, notice: '提现暂未开放' },
  purchase_credit: { enabled: false, min_payable_amount: 10 },
  campaigns: [],
});

const buildPolicyPayload = (form: InvitePolicyFormState) => ({
  enabled: form.enabled,
  reward_mode: form.reward_mode,
  reward_ratio: Number(form.reward_ratio || 0),
  max_reward_order_count: Number(form.max_reward_order_count || 0),
  package_rules: form.package_rules.trim() ? JSON.parse(form.package_rules) : {},
});

const mapPolicyToForm = (policy?: InvitePolicyOverride): InvitePolicyFormState => ({
  enabled: policy?.enabled !== false,
  reward_mode: 'duration',
  reward_ratio: String(policy?.reward_ratio ?? '0.10'),
  max_reward_order_count: String(policy?.max_reward_order_count ?? 3),
  package_rules: JSON.stringify(policy?.package_rules || {}, null, 2),
});

const formatInviterRuleSummary = (user: User) => {
  const override = user.preferences?.invite_policy_override as InvitePolicyOverride | undefined;
  if (!override || typeof override !== 'object' || Object.keys(override).length === 0) {
    return '默认规则';
  }
  const modeText = '返时长';
  const ratioText = override.reward_ratio ? `${Number(override.reward_ratio) * 100}%` : '—';
  const countText = override.max_reward_order_count
    ? `前${override.max_reward_order_count}单`
    : '未设置';
  return `${modeText} / ${ratioText} / ${countText}`;
};

const renderRewardMode = (mode?: string) => {
  if (mode === 'cash') return <Badge tone="warning">返现</Badge>;
  if (mode === 'duration') return <Badge tone="success">返时长</Badge>;
  return <Badge tone="neutral">—</Badge>;
};

const STATUS_BADGE_MAP: Record<string, { tone: BadgeProps['tone']; text: string }> = {
  granted: { tone: 'success', text: '已发放' },
  withdraw_pending: { tone: 'warning', text: '提现处理中' },
  withdraw_done: { tone: 'primary', text: '已提现' },
  skipped: { tone: 'neutral', text: '已跳过' },
  pending: { tone: 'warning', text: '待处理' },
  processing: { tone: 'primary', text: '处理中' },
  approved: { tone: 'primary', text: '已审核' },
  paid: { tone: 'success', text: '已打款' },
  rejected: { tone: 'danger', text: '已拒绝' },
  cancelled: { tone: 'neutral', text: '已取消' },
};

const renderStatusBadge = (status?: string) => {
  const item = STATUS_BADGE_MAP[status || ''] || { tone: 'neutral' as const, text: status || '—' };
  return <Badge tone={item.tone}>{item.text}</Badge>;
};

function useDebouncedValue<T>(value: T, delay = 350): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delay);
    return () => window.clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

const InviteManagePage: React.FC = () => {
  const { can } = useAdminAuth();
  const canReadPolicy = can('invite.policy.read');
  const canUpdatePolicy = can('invite.policy.update');
  const canReadCashback = can('invite.cashback.read');
  const canUpdateCashback = can('invite.cashback.update');
  const canReadAnalytics = can('invite.analytics.read');
  const canReadRewards = can('invite.reward.read');
  const canReadWithdrawals = can('invite.withdrawal.read');
  const canReviewWithdrawals = can('invite.withdrawal.review');
  const canReadUsers = can('user.read');
  const canUpdateUserPolicy = can('user.invite_policy.update');

  // Global policy state
  const [policyLoading, setPolicyLoading] = useState(true);
  const [savingPolicy, setSavingPolicy] = useState(false);
  const [globalPolicyForm, setGlobalPolicyForm] = useState<InvitePolicyFormState>(
    createDefaultPolicyForm(),
  );

  // Cashback config state
  const [cashbackLoading, setCashbackLoading] = useState(true);
  const [savingCashback, setSavingCashback] = useState(false);
  const [cashbackConfig, setCashbackConfig] = useState<InviteCashbackConfig>(
    createDefaultCashbackConfig(),
  );

  // Reward records state
  const [rewardModeFilter, setRewardModeFilter] = useState<'all' | 'duration' | 'cash'>('all');
  const [rewardStatusFilter, setRewardStatusFilter] = useState<string>('all');
  const [rewardSearchInput, setRewardSearchInput] = useState('');
  const [rewardSearch, setRewardSearch] = useState('');
  const debouncedRewardSearch = useDebouncedValue(rewardSearchInput);
  const [rewardsLoading, setRewardsLoading] = useState(true);
  const [rewardsError, setRewardsError] = useState('');
  const [inviteRewards, setInviteRewards] = useState<InviteRewardRecord[]>([]);
  const [rewardsPage, setRewardsPage] = useState(1);
  const [rewardsPageSize, setRewardsPageSize] = useState(20);
  const [rewardsTotal, setRewardsTotal] = useState(0);

  // Withdrawal workorders state
  const [workordersLoading, setWorkordersLoading] = useState(true);
  const [workordersError, setWorkordersError] = useState('');
  const [workorders, setWorkorders] = useState<WorkOrder[]>([]);
  const [workorderSelection, setWorkorderSelection] = useState<RowSelectionState>({});
  const [selectedWorkorder, setSelectedWorkorder] = useState<WorkOrder | null>(null);
  const [workorderStatus, setWorkorderStatus] = useState('pending');
  const [workorderRemark, setWorkorderRemark] = useState('');
  const [updatingWorkorder, setUpdatingWorkorder] = useState(false);
  const [batchPaidOpen, setBatchPaidOpen] = useState(false);
  const [batchPaying, setBatchPaying] = useState(false);

  // Exclusive inviter rules state
  const [usersLoading, setUsersLoading] = useState(true);
  const [usersError, setUsersError] = useState('');
  const [usersSearchInput, setUsersSearchInput] = useState('');
  const [usersSearch, setUsersSearch] = useState('');
  const debouncedUsersSearch = useDebouncedValue(usersSearchInput);
  const [inviterUsers, setInviterUsers] = useState<User[]>([]);
  const [inviterUsersPage, setInviterUsersPage] = useState(1);
  const [inviterUsersTotal, setInviterUsersTotal] = useState(0);
  const [selectedInviter, setSelectedInviter] = useState<User | null>(null);
  const [inviterPolicyForm, setInviterPolicyForm] = useState<InvitePolicyFormState>(
    createDefaultPolicyForm(),
  );
  const [savingInviterPolicy, setSavingInviterPolicy] = useState(false);

  const [confirmRequest, setConfirmRequest] = useState<ConfirmRequest | null>(null);
  const requestSequence = useRef({ rewards: 0, workorders: 0, users: 0 });

  const payableWorkorders = useMemo(
    () => workorders.filter(isPayableWorkorder),
    [workorders],
  );

  const selectedPayableWorkorders = useMemo(
    () => workorders.filter((item) => Boolean(workorderSelection[String(item.id)]) && isPayableWorkorder(item)),
    [workorders, workorderSelection],
  );

  const tabItems = useMemo<SegmentedItem[]>(() => {
    const items: SegmentedItem[] = [];
    if (canReadAnalytics) items.push({ key: 'analytics', label: '返现数据中心' });
    if (canReadCashback) items.push({ key: 'cashback', label: '返现活动配置' });
    if (canReadRewards) items.push({ key: 'rewards', label: '奖励流水', count: rewardsTotal });
    if (canReadWithdrawals) {
      items.push({
        key: 'withdrawals',
        label: '提现工单',
        count: payableWorkorders.length || undefined,
      });
    }
    if (canReadUsers) items.push({ key: 'inviters', label: '邀请人专属规则' });
    if (canReadPolicy) items.push({ key: 'policy', label: '全局邀请规则' });
    return items;
  }, [
    canReadAnalytics,
    canReadCashback,
    canReadPolicy,
    canReadRewards,
    canReadUsers,
    canReadWithdrawals,
    payableWorkorders.length,
    rewardsTotal,
  ]);

  const [activeTab, setActiveTab] = useState<InviteTabKey>(() => {
    if (canReadAnalytics) return 'analytics';
    if (canReadCashback) return 'cashback';
    if (canReadRewards) return 'rewards';
    if (canReadWithdrawals) return 'withdrawals';
    if (canReadUsers) return 'inviters';
    return 'policy';
  });

  useEffect(() => {
    if (!tabItems.length) return;
    if (!tabItems.some((item) => item.key === activeTab)) {
      setActiveTab(tabItems[0].key as InviteTabKey);
    }
  }, [activeTab, tabItems]);

  const loadPolicy = useCallback(async () => {
    if (!canReadPolicy) {
      setPolicyLoading(false);
      return;
    }
    setPolicyLoading(true);
    try {
      const response = await adminApiService.getInvitePolicy();
      if (response.code !== 20000) {
        throw new Error(response.msg || '获取邀请规则失败');
      }
      const raw = response.data as { policy?: InvitePolicyConfig } | InvitePolicyConfig;
      const policy: InvitePolicyConfig =
        raw && 'policy' in raw && raw.policy ? raw.policy : (raw as InvitePolicyConfig);
      setGlobalPolicyForm({
        enabled: Boolean(policy?.enabled),
        reward_mode: 'duration',
        reward_ratio: String(policy?.default_policy?.reward_ratio ?? '0.10'),
        max_reward_order_count: String(policy?.default_policy?.max_reward_order_count ?? 3),
        package_rules: JSON.stringify(policy?.package_rules || {}, null, 2),
      });
    } catch (error) {
      adminToast.error(error instanceof Error ? error.message : '获取邀请规则失败');
    } finally {
      setPolicyLoading(false);
    }
  }, [canReadPolicy]);

  const loadCashbackConfig = useCallback(async () => {
    if (!canReadCashback && !canReadAnalytics) {
      setCashbackLoading(false);
      return;
    }
    setCashbackLoading(true);
    try {
      const response = await adminApiService.getInviteCashback();
      if (response.code !== 20000) throw new Error(response.msg || '获取返现活动配置失败');
      const data = response.data;
      const defaults = createDefaultCashbackConfig();
      const config: InviteCashbackConfig = data?.config || {
        enabled: data?.enabled ?? false,
        withdrawal: data?.withdrawal || defaults.withdrawal,
        purchase_credit: data?.purchase_credit || defaults.purchase_credit,
        campaigns: data?.campaigns || [],
      };
      setCashbackConfig({
        ...config,
        purchase_credit: { ...defaults.purchase_credit, ...(config.purchase_credit || {}) },
      });
    } catch (error) {
      if (canReadCashback) {
        adminToast.error(error instanceof Error ? error.message : '获取返现活动配置失败');
      }
    } finally {
      setCashbackLoading(false);
    }
  }, [canReadAnalytics, canReadCashback]);

  const loadRewards = useCallback(async () => {
    if (!canReadRewards) {
      setRewardsLoading(false);
      return;
    }
    const request = ++requestSequence.current.rewards;
    setRewardsLoading(true);
    setRewardsError('');
    try {
      const params: Record<string, string | number> = {
        current_page: rewardsPage,
        page_size: rewardsPageSize,
      };
      if (rewardModeFilter !== 'all') params.invite_reward_mode = rewardModeFilter;
      if (rewardStatusFilter !== 'all') params.invite_reward_status = rewardStatusFilter;
      if (rewardSearch.trim()) {
        const numeric = Number(rewardSearch.trim());
        if (!Number.isNaN(numeric)) {
          params.inviter_id = numeric;
        }
      }
      const response = await adminApiService.getInviteRewards(params);
      if (request !== requestSequence.current.rewards) return;
      if (response.code !== 20000) {
        throw new Error(response.msg || '获取邀请奖励流水失败');
      }
      setInviteRewards(Array.isArray(response.data) ? response.data : []);
      const total = Number(response.total) || 0;
      const nextTotalPages = Math.max(1, Math.ceil(total / rewardsPageSize));
      setRewardsTotal(total);
      if (rewardsPage > nextTotalPages) setRewardsPage(nextTotalPages);
    } catch (error) {
      if (request !== requestSequence.current.rewards) return;
      setRewardsError(error instanceof Error ? error.message : '获取邀请奖励流水失败');
      setInviteRewards([]);
      setRewardsTotal(0);
    } finally {
      if (request === requestSequence.current.rewards) setRewardsLoading(false);
    }
  }, [canReadRewards, rewardModeFilter, rewardSearch, rewardStatusFilter, rewardsPage, rewardsPageSize]);

  const loadWorkorders = useCallback(async () => {
    if (!canReadWithdrawals) {
      setWorkordersLoading(false);
      return;
    }
    const request = ++requestSequence.current.workorders;
    setWorkordersLoading(true);
    setWorkordersError('');
    try {
      const response = await adminApiService.getWorkorders({ ticket_type: 'invite_withdraw' });
      if (request !== requestSequence.current.workorders) return;
      if (response.code !== 20000) {
        throw new Error(response.msg || '获取提现工单失败');
      }
      const nextWorkorders = Array.isArray(response.data) ? response.data : [];
      setWorkorders(nextWorkorders);
      const payableIds = new Set(
        nextWorkorders.filter(isPayableWorkorder).map((item) => String(item.id)),
      );
      setWorkorderSelection((current) => {
        const next: RowSelectionState = {};
        Object.keys(current).forEach((id) => {
          if (current[id] && payableIds.has(id)) next[id] = true;
        });
        return next;
      });
    } catch (error) {
      if (request !== requestSequence.current.workorders) return;
      setWorkordersError(error instanceof Error ? error.message : '获取提现工单失败');
      setWorkorders([]);
      setWorkorderSelection({});
    } finally {
      if (request === requestSequence.current.workorders) setWorkordersLoading(false);
    }
  }, [canReadWithdrawals]);

  const loadUsers = useCallback(async () => {
    if (!canReadUsers) {
      setUsersLoading(false);
      return;
    }
    const request = ++requestSequence.current.users;
    setUsersLoading(true);
    setUsersError('');
    try {
      const response = await adminApiService.getUsers({
        current_page: inviterUsersPage,
        page_size: INVITER_PAGE_SIZE,
        querystring: usersSearch.trim() || undefined,
      });
      if (request !== requestSequence.current.users) return;
      if (response.code !== 20000) {
        throw new Error(response.msg || '获取用户列表失败');
      }
      const list = Array.isArray(response.data) ? response.data : [];
      const total = Number(response.total) || 0;
      const nextTotalPages = Math.max(1, Math.ceil(total / INVITER_PAGE_SIZE));
      setInviterUsers(list);
      setInviterUsersTotal(total);
      if (inviterUsersPage > nextTotalPages) setInviterUsersPage(nextTotalPages);
    } catch (error) {
      if (request !== requestSequence.current.users) return;
      setUsersError(error instanceof Error ? error.message : '获取用户列表失败');
      setInviterUsers([]);
      setInviterUsersTotal(0);
    } finally {
      if (request === requestSequence.current.users) setUsersLoading(false);
    }
  }, [canReadUsers, inviterUsersPage, usersSearch]);

  useEffect(() => {
    void loadCashbackConfig();
  }, [loadCashbackConfig]);
  useEffect(() => {
    void loadPolicy();
  }, [loadPolicy]);
  useEffect(() => {
    void loadRewards();
  }, [loadRewards]);
  useEffect(() => {
    void loadWorkorders();
  }, [loadWorkorders]);
  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  useEffect(() => {
    if (debouncedUsersSearch !== usersSearchInput || debouncedUsersSearch.trim() === usersSearch) {
      return;
    }
    setInviterUsersPage(1);
    setUsersSearch(debouncedUsersSearch.trim());
  }, [debouncedUsersSearch, usersSearchInput, usersSearch]);

  useEffect(() => {
    if (
      debouncedRewardSearch !== rewardSearchInput ||
      debouncedRewardSearch.trim() === rewardSearch
    ) {
      return;
    }
    setRewardsPage(1);
    setRewardSearch(debouncedRewardSearch.trim());
  }, [debouncedRewardSearch, rewardSearchInput, rewardSearch]);

  const applyUsersSearch = () => {
    const nextSearch = usersSearchInput.trim();
    if (inviterUsersPage === 1 && usersSearch === nextSearch) {
      void loadUsers();
      return;
    }
    setInviterUsersPage(1);
    setUsersSearch(nextSearch);
  };

  const applyRewardFilters = () => {
    const nextSearch = rewardSearchInput.trim();
    if (rewardsPage === 1 && rewardSearch === nextSearch) {
      void loadRewards();
      return;
    }
    setRewardsPage(1);
    setRewardSearch(nextSearch);
  };

  const handleSaveGlobalPolicy = async () => {
    let payload;
    try {
      payload = buildPolicyPayload(globalPolicyForm);
    } catch {
      adminToast.warning('套餐覆盖规则不是合法 JSON');
      return;
    }
    setSavingPolicy(true);
    try {
      const policy = {
        enabled: globalPolicyForm.enabled,
        bind_only_on_register: true,
        reward_only_paid_purchase: true,
        exclude_exchange_orders: true,
        default_policy: {
          reward_mode: 'duration',
          reward_ratio: payload.reward_ratio,
          max_reward_order_count: payload.max_reward_order_count,
        },
        package_rules: payload.package_rules,
      };
      const response = await adminApiService.updateInvitePolicy(policy);
      if (response.code !== 20000) throw new Error(response.msg || '保存邀请规则失败');
      adminToast.success('全局邀请规则已保存');
      void loadPolicy();
    } catch (error) {
      adminToast.error(error instanceof Error ? error.message : '保存邀请规则失败');
    } finally {
      setSavingPolicy(false);
    }
  };

  const handleSaveCashbackConfig = async () => {
    setSavingCashback(true);
    try {
      const response = await adminApiService.updateInviteCashback(cashbackConfig);
      if (response.code !== 20000) throw new Error(response.msg || '保存返现活动配置失败');
      adminToast.success('返现活动配置已保存');
      void loadCashbackConfig();
    } catch (error) {
      adminToast.error(error instanceof Error ? error.message : '保存返现活动配置失败');
    } finally {
      setSavingCashback(false);
    }
  };

  const openInviterModal = useCallback((user: User) => {
    setSelectedInviter(user);
    setInviterPolicyForm(
      mapPolicyToForm(user.preferences?.invite_policy_override as InvitePolicyOverride | undefined),
    );
  }, []);

  const handleSaveInviterPolicy = async () => {
    if (!selectedInviter) return;
    let payload;
    try {
      payload = buildPolicyPayload(inviterPolicyForm);
    } catch {
      adminToast.warning('套餐覆盖规则不是合法 JSON');
      return;
    }
    setSavingInviterPolicy(true);
    try {
      const response = await adminApiService.updateUser({
        id: selectedInviter.id,
        invite_policy_override: payload,
      });
      if (response.code !== 20000) {
        throw new Error(response.msg || '保存邀请人规则失败');
      }
      adminToast.success('邀请人专属规则已保存');
      setSelectedInviter(null);
      void loadUsers();
    } catch (error) {
      adminToast.error(error instanceof Error ? error.message : '保存邀请人规则失败');
    } finally {
      setSavingInviterPolicy(false);
    }
  };

  const executeResetInviterPolicy = async () => {
    if (!selectedInviter) return;
    setSavingInviterPolicy(true);
    try {
      const response = await adminApiService.updateUser({
        id: selectedInviter.id,
        invite_policy_override: {},
      });
      if (response.code !== 20000) {
        throw new Error(response.msg || '恢复默认规则失败');
      }
      adminToast.success('已恢复为全局默认规则');
      setSelectedInviter(null);
      void loadUsers();
    } catch (error) {
      adminToast.error(error instanceof Error ? error.message : '恢复默认规则失败');
    } finally {
      setSavingInviterPolicy(false);
    }
  };

  const confirmResetInviterPolicy = () => {
    if (!selectedInviter) return;
    setConfirmRequest({
      title: '恢复全局默认规则',
      description: `确认清除用户「${selectedInviter.username || selectedInviter.email}」的专属邀请规则，并恢复为全局默认规则？`,
      confirmLabel: '确认恢复',
      danger: true,
      onConfirm: executeResetInviterPolicy,
    });
  };

  const openWorkorderModal = useCallback((workorder: WorkOrder) => {
    setSelectedWorkorder(workorder);
    setWorkorderStatus(workorder.status || 'pending');
    setWorkorderRemark(workorder.admin_remark || '');
  }, []);

  const handleUpdateWorkorder = async () => {
    if (!selectedWorkorder || updatingWorkorder || !canReviewWithdrawals) return;
    setUpdatingWorkorder(true);
    try {
      const response = await adminApiService.updateWorkorder({
        id: selectedWorkorder.id,
        status: workorderStatus,
        admin_remark: workorderRemark,
      });
      if (response.code !== 20000) {
        throw new Error(response.msg || '更新工单失败');
      }
      adminToast.success('工单状态已更新');
      setSelectedWorkorder(null);
      await Promise.all([loadWorkorders(), loadRewards()]);
    } catch (error) {
      adminToast.error(error instanceof Error ? error.message : '更新工单失败');
    } finally {
      setUpdatingWorkorder(false);
    }
  };

  const handleBatchPaid = async () => {
    if (batchPaying || workordersLoading || !canReviewWithdrawals) return;
    const ids = selectedPayableWorkorders.map((item) => item.id);
    if (!ids.length) {
      adminToast.warning('请先选择待处理、处理中或已审核的提现工单');
      return;
    }
    setBatchPaying(true);
    try {
      const response = await adminApiService.markWorkordersPaid({ ids, status: 'paid' });
      if (response.code !== 20000) throw new Error(response.msg || '批量完成打款失败');
      const updatedCount = Number(response.data?.updated_count) || ids.length;
      adminToast.success(`已将 ${updatedCount} 条提现工单标记为已打款`);
      setWorkorderSelection((current) => {
        const next = { ...current };
        ids.forEach((id) => {
          delete next[String(id)];
        });
        return next;
      });
      setBatchPaidOpen(false);
      await Promise.all([loadWorkorders(), loadRewards()]);
    } catch (error) {
      adminToast.error(error instanceof Error ? error.message : '批量完成打款失败');
    } finally {
      setBatchPaying(false);
    }
  };

  // Columns: Reward records
  const rewardColumns = useMemo<ColumnDef<InviteRewardRecord, unknown>[]>(
    () => [
      {
        id: 'order_id',
        header: '订单号',
        size: 190,
        enableHiding: false,
        cell: ({ row }) => (
          <span className="font-mono text-xs text-[var(--a-fg)]">{row.original.order_id}</span>
        ),
      },
      {
        id: 'inviter_id',
        header: '邀请人',
        size: 145,
        meta: { label: '邀请人' } as AdminColumnMeta,
        cell: ({ row }) => (
          <UserIdentityCell size="sm" userId={row.original.inviter_id} showId={false} />
        ),
      },
      {
        id: 'user_id',
        header: '被邀请人',
        size: 210,
        meta: { label: '被邀请人' } as AdminColumnMeta,
        cell: ({ row }) => (
          <UserIdentityCell
            size="sm"
            userId={row.original.user_id}
            email={row.original.invitee_email}
          />
        ),
      },
      {
        id: 'package',
        header: '套餐',
        size: 205,
        meta: { label: '套餐' } as AdminColumnMeta,
        cell: ({ row }) => (
          <PackageIdentityCell
            size="sm"
            name={row.original.package_name}
            price={row.original.package_price}
          />
        ),
      },
      {
        id: 'mode',
        header: '奖励模式',
        size: 100,
        meta: { label: '奖励模式' } as AdminColumnMeta,
        cell: ({ row }) => renderRewardMode(row.original.invite_reward_mode),
      },
      {
        id: 'result',
        header: '奖励结果',
        size: 190,
        meta: { label: '奖励结果' } as AdminColumnMeta,
        cell: ({ row }) => (
          <div className="text-[13px]">
            <div className="font-medium tabular-nums text-[var(--a-fg)]">
              {row.original.invite_reward_mode === 'cash'
                ? formatCurrency(row.original.invite_reward_amount || 0)
                : `${Number(row.original.invite_reward_days || 0).toFixed(2)} 天`}
            </div>
            {row.original.invite_cashback_campaign_id && (
              <div className="mt-0.5 text-xs text-[var(--a-fg-muted)]">
                活动：{row.original.invite_cashback_campaign_id}
              </div>
            )}
            {row.original.invite_reward_mode === 'cash' && (
              <div className="mt-0.5 text-xs tabular-nums text-[var(--a-fg-muted)]">
                返现基数：{formatCurrency(row.original.invite_cashback_basis_amount || 0)}
              </div>
            )}
          </div>
        ),
      },
      {
        id: 'status',
        header: '状态',
        size: 110,
        meta: { label: '状态' } as AdminColumnMeta,
        cell: ({ row }) => renderStatusBadge(row.original.invite_reward_status),
      },
      {
        id: 'time',
        header: '时间',
        size: 190,
        meta: { label: '时间' } as AdminColumnMeta,
        cell: ({ row }) => (
          <div className="min-w-[165px] space-y-0.5 text-xs tabular-nums text-[var(--a-fg-muted)]">
            <div>
              创建：
              {row.original.created_at
                ? dayjs(row.original.created_at).format('YYYY-MM-DD HH:mm:ss')
                : '—'}
            </div>
            <div>
              处理：
              {row.original.invite_reward_processed_at
                ? dayjs(row.original.invite_reward_processed_at).format('YYYY-MM-DD HH:mm:ss')
                : '—'}
            </div>
          </div>
        ),
      },
    ],
    [],
  );

  // Columns: Withdrawal workorders
  const workorderColumns = useMemo<ColumnDef<WorkOrder, unknown>[]>(
    () => [
      {
        id: 'id',
        header: 'ID',
        size: 90,
        enableHiding: false,
        cell: ({ row }) => (
          <span className="font-mono text-xs font-medium text-[var(--a-fg)]">
            #{row.original.id}
          </span>
        ),
      },
      {
        id: 'user_id',
        header: '用户',
        size: 150,
        meta: { label: '用户' } as AdminColumnMeta,
        cell: ({ row }) => (
          <UserIdentityCell size="sm" userId={row.original.user_id} showId={false} />
        ),
      },
      {
        id: 'amount',
        header: '金额',
        size: 130,
        meta: { align: 'right', label: '金额' } as AdminColumnMeta,
        cell: ({ row }) => (
          <span className="font-semibold tabular-nums text-[var(--a-fg)]">
            {workorderAmount(row.original)}
          </span>
        ),
      },
      {
        id: 'status',
        header: '状态',
        size: 110,
        meta: { label: '状态' } as AdminColumnMeta,
        cell: ({ row }) => renderStatusBadge(row.original.status),
      },
      {
        id: 'recipient',
        header: '收款信息',
        size: 240,
        meta: { label: '收款信息' } as AdminColumnMeta,
        cell: ({ row }) => (
          <div className="min-w-[180px]">
            <div className="text-[13px] font-medium text-[var(--a-fg)]">
              支付宝 · {row.original.extra_data?.withdraw_account?.real_name || '—'}
            </div>
            <div className="mt-0.5 max-w-[220px] truncate font-mono text-xs text-[var(--a-fg-muted)]">
              {row.original.extra_data?.withdraw_account?.account || '—'}
            </div>
          </div>
        ),
      },
      {
        id: 'actions',
        header: '操作',
        size: 110,
        enableHiding: false,
        meta: { align: 'right', stickyRight: true, label: '操作' } as AdminColumnMeta,
        cell: ({ row }) => {
          const payable = isPayableWorkorder(row.original);
          return (
            <Button
              size="xs"
              variant="outline"
              disabled={workordersLoading || (canReviewWithdrawals && !payable)}
              onClick={() => openWorkorderModal(row.original)}
            >
              {canReviewWithdrawals ? '处理' : '查看'}
            </Button>
          );
        },
      },
    ],
    [canReviewWithdrawals, openWorkorderModal, workordersLoading],
  );

  // Columns: Inviter exclusive rules
  const inviterColumns = useMemo<ColumnDef<User, unknown>[]>(
    () => [
      {
        id: 'id',
        header: 'ID',
        size: 90,
        enableHiding: false,
        cell: ({ row }) => (
          <span className="font-mono text-xs font-medium text-[var(--a-fg)]">
            #{row.original.id}
          </span>
        ),
      },
      {
        id: 'user',
        header: '用户',
        size: 265,
        meta: { label: '用户' } as AdminColumnMeta,
        cell: ({ row }) => (
          <UserIdentityCell
            className="min-w-[190px]"
            userId={row.original.id}
            username={row.original.username}
            email={row.original.email}
            showId={false}
          />
        ),
      },
      {
        id: 'inviter_code',
        header: '邀请码',
        size: 150,
        meta: { label: '邀请码' } as AdminColumnMeta,
        cell: ({ row }) => (
          <span className="font-mono text-xs text-[var(--a-fg-muted)]">
            {row.original.inviter_code || '—'}
          </span>
        ),
      },
      {
        id: 'rule',
        header: '当前规则',
        size: 200,
        meta: { label: '当前规则' } as AdminColumnMeta,
        cell: ({ row }) => {
          const summary = formatInviterRuleSummary(row.original);
          const isCustom = summary !== '默认规则';
          return <Badge tone={isCustom ? 'primary' : 'neutral'}>{summary}</Badge>;
        },
      },
      {
        id: 'actions',
        header: '操作',
        size: 120,
        enableHiding: false,
        meta: { align: 'right', stickyRight: true, label: '操作' } as AdminColumnMeta,
        cell: ({ row }) => (
          <Button size="xs" variant="outline" onClick={() => openInviterModal(row.original)}>
            {canUpdateUserPolicy ? '编辑规则' : '查看规则'}
          </Button>
        ),
      },
    ],
    [canUpdateUserPolicy, openInviterModal],
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        title="邀请管理"
        description="管理限时返现活动、返现数据统计、邀请奖励流水、提现工单及邀请人专属规则。"
      />

      {tabItems.length > 0 ? (
        <div className="px-4 pb-3.5 md:px-6 md:pb-4">
          <SegmentedControl
            items={tabItems}
            value={activeTab}
            onChange={(next) => setActiveTab(next as InviteTabKey)}
            ariaLabel="邀请管理功能模块"
          />
        </div>
      ) : (
        <div className="px-4 py-14 md:px-6">
          <EmptyState
            title="暂无邀请管理权限"
            description="请联系超级管理员为当前账号分配邀请模块相关权限。"
          />
        </div>
      )}

      {/* Tab 1: Cashback Analytics / Leaderboard */}
      {activeTab === 'analytics' && canReadAnalytics && (
        <InviteCashbackDataCenter campaigns={cashbackConfig.campaigns} />
      )}

      {/* Tab 2: Cashback Campaigns Config */}
      {activeTab === 'cashback' && canReadCashback && (
        <InviteCashbackConfigEditor
          config={cashbackConfig}
          isLoading={cashbackLoading}
          isSaving={savingCashback}
          readOnly={!canUpdateCashback}
          onChange={setCashbackConfig}
          onSave={() => void handleSaveCashbackConfig()}
        />
      )}

      {/* Tab 3: Reward Ledger */}
      {activeTab === 'rewards' && canReadRewards && (
        <div className="flex min-h-0 flex-1 flex-col">
          <FilterBar className="justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <Input
                aria-label="邀请人 ID"
                placeholder="筛选邀请人 ID"
                value={rewardSearchInput}
                onChange={(e) => setRewardSearchInput(e.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                    applyRewardFilters();
                  }
                }}
                startIcon={<Search className="h-3.5 w-3.5" />}
                className="w-44"
              />

              <div className="w-36">
                <Select
                  value={rewardModeFilter}
                  onValueChange={(value) => {
                    setRewardModeFilter(value as 'all' | 'duration' | 'cash');
                    setRewardsPage(1);
                  }}
                >
                  <SelectTrigger aria-label="奖励模式筛选">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">全部模式</SelectItem>
                    <SelectItem value="duration">返时长</SelectItem>
                    <SelectItem value="cash">返现</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="w-40">
                <Select
                  value={rewardStatusFilter}
                  onValueChange={(value) => {
                    setRewardStatusFilter(value);
                    setRewardsPage(1);
                  }}
                >
                  <SelectTrigger aria-label="奖励状态筛选">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">全部状态</SelectItem>
                    <SelectItem value="granted">已发放</SelectItem>
                    <SelectItem value="withdraw_pending">提现处理中</SelectItem>
                    <SelectItem value="withdraw_done">已提现</SelectItem>
                    <SelectItem value="skipped">已跳过</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <Button variant="secondary" size="sm" onClick={applyRewardFilters}>
                <Filter className="h-3.5 w-3.5" />
                筛选
              </Button>
            </div>

            <SimpleTooltip content="刷新邀请奖励流水">
              <Button
                variant="outline"
                size="icon"
                aria-label="刷新邀请奖励流水"
                disabled={rewardsLoading}
                onClick={() => void loadRewards()}
              >
                <RefreshCw className={`h-3.5 w-3.5 ${rewardsLoading ? 'animate-spin' : ''}`} />
              </Button>
            </SimpleTooltip>
          </FilterBar>

          <DataTable
            columns={rewardColumns}
            data={inviteRewards}
            loading={rewardsLoading}
            error={rewardsError}
            onRetry={() => void loadRewards()}
            emptyTitle="当前筛选暂无邀请奖励流水"
            heightMode="viewport"
            enableColumnVisibility
            columnVisibilityStorageKey="star_admin_invite_rewards_columns_v1"
            getRowId={(row) => String(row.id)}
            page={rewardsPage}
            pageSize={rewardsPageSize}
            pageSizeOptions={[20, 50, 100]}
            total={rewardsTotal}
            onPageChange={setRewardsPage}
            onPageSizeChange={(size) => {
              setRewardsPageSize(size);
              setRewardsPage(1);
            }}
          />
        </div>
      )}

      {/* Tab 4: Withdrawal Workorders */}
      {activeTab === 'withdrawals' && canReadWithdrawals && (
        <div className="flex min-h-0 flex-1 flex-col">
          <FilterBar className="justify-between">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--a-fg-muted)]">
              <span>
                共 {workorders.length} 条提现工单，其中{' '}
                <strong className="font-semibold text-[var(--a-fg)]">
                  {payableWorkorders.length}
                </strong>{' '}
                条待打款
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {canReviewWithdrawals && (
                <Button
                  variant="primary"
                  size="sm"
                  disabled={!selectedPayableWorkorders.length || workordersLoading || batchPaying}
                  onClick={() => setBatchPaidOpen(true)}
                >
                  <CheckCheck className="h-3.5 w-3.5" />
                  批量完成已打款
                  {selectedPayableWorkorders.length ? `（${selectedPayableWorkorders.length}）` : ''}
                </Button>
              )}
              <Button
                variant="outline"
                size="sm"
                disabled={workordersLoading || batchPaying}
                onClick={() => void loadWorkorders()}
              >
                <RefreshCw className={`h-3.5 w-3.5 ${workordersLoading ? 'animate-spin' : ''}`} />
                刷新工单
              </Button>
            </div>
          </FilterBar>

          <DataTable
            columns={workorderColumns}
            data={workorders}
            loading={workordersLoading}
            error={workordersError}
            onRetry={() => void loadWorkorders()}
            emptyTitle="暂无提现工单"
            heightMode="viewport"
            enableRowSelection={
              canReviewWithdrawals ? (row) => isPayableWorkorder(row.original) : false
            }
            rowSelection={workorderSelection}
            onRowSelectionChange={setWorkorderSelection}
            batchActions={
              canReviewWithdrawals
                ? (selectedRows) => (
                    <Button
                      variant="primary"
                      size="xs"
                      disabled={!selectedRows.length || workordersLoading || batchPaying}
                      onClick={() => setBatchPaidOpen(true)}
                    >
                      <CheckCheck className="h-3 w-3" />
                      批量标记已打款（{selectedRows.length}）
                    </Button>
                  )
                : undefined
            }
            enableColumnVisibility
            columnVisibilityStorageKey="star_admin_invite_workorders_columns_v1"
            getRowId={(row) => String(row.id)}
          />
        </div>
      )}

      {/* Tab 5: Exclusive Inviter Rules */}
      {activeTab === 'inviters' && canReadUsers && (
        <div className="flex min-h-0 flex-1 flex-col">
          <FilterBar className="justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <Input
                aria-label="搜索用户邮箱或用户名"
                placeholder="搜索用户邮箱 / 用户名"
                value={usersSearchInput}
                onChange={(e) => setUsersSearchInput(e.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                    applyUsersSearch();
                  }
                }}
                startIcon={<Search className="h-3.5 w-3.5" />}
                className="w-64"
              />
              <Button variant="secondary" size="sm" onClick={applyUsersSearch}>
                查询
              </Button>
            </div>

            <SimpleTooltip content="刷新用户列表">
              <Button
                variant="outline"
                size="icon"
                aria-label="刷新用户列表"
                disabled={usersLoading}
                onClick={() => void loadUsers()}
              >
                <RefreshCw className={`h-3.5 w-3.5 ${usersLoading ? 'animate-spin' : ''}`} />
              </Button>
            </SimpleTooltip>
          </FilterBar>

          <DataTable
            columns={inviterColumns}
            data={inviterUsers}
            highlightQuery={usersSearch}
            loading={usersLoading}
            error={usersError}
            onRetry={() => void loadUsers()}
            emptyTitle="没有符合条件的用户"
            heightMode="viewport"
            enableColumnVisibility
            columnVisibilityStorageKey="star_admin_invite_users_columns_v1"
            getRowId={(row) => String(row.id)}
            page={inviterUsersPage}
            pageSize={INVITER_PAGE_SIZE}
            total={inviterUsersTotal}
            onPageChange={setInviterUsersPage}
          />
        </div>
      )}

      {/* Tab 6: Global Invite Policy */}
      {activeTab === 'policy' && canReadPolicy && (
        <div className="space-y-4 px-4 pb-6 md:px-6">
          {!canUpdatePolicy && (
            <Alert tone="warning" title="只读权限">
              当前账号仅具备邀请规则查看权限，无法保存修改。
            </Alert>
          )}
          <Card>
            <CardHeader>
              <div>
                <CardTitle>全局邀请规则</CardTitle>
                <CardDescription>
                  配置默认的邀请返时长奖励比例、前 N 单奖励上限以及按套餐覆盖规则。
                </CardDescription>
              </div>
              {canUpdatePolicy && (
                <Button
                  variant="primary"
                  size="sm"
                  loading={savingPolicy}
                  disabled={policyLoading}
                  onClick={() => void handleSaveGlobalPolicy()}
                >
                  <Save className="h-3.5 w-3.5" />
                  保存规则
                </Button>
              )}
            </CardHeader>
            <CardContent>
              {policyLoading ? (
                <LoadingState label="加载规则中…" />
              ) : (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div className="md:col-span-2">
                    <label className="inline-flex cursor-pointer items-center gap-2.5 text-[13px] font-medium text-[var(--a-fg)]">
                      <Switch
                        checked={globalPolicyForm.enabled}
                        disabled={!canUpdatePolicy}
                        onCheckedChange={(checked) =>
                          setGlobalPolicyForm((prev) => ({ ...prev, enabled: checked }))
                        }
                      />
                      <span>启用邀请返时长奖励</span>
                    </label>
                  </div>

                  <FormField
                    label="默认奖励比例"
                    htmlFor="global-reward-ratio"
                    hint="0.15 表示 15%"
                  >
                    <Input
                      id="global-reward-ratio"
                      type="number"
                      min={0}
                      max={1}
                      step={0.01}
                      disabled={!canUpdatePolicy}
                      value={globalPolicyForm.reward_ratio}
                      onChange={(e) =>
                        setGlobalPolicyForm((prev) => ({ ...prev, reward_ratio: e.target.value }))
                      }
                    />
                  </FormField>

                  <FormField label="默认奖励前 N 单" htmlFor="global-max-orders">
                    <Input
                      id="global-max-orders"
                      type="number"
                      min={0}
                      step={1}
                      disabled={!canUpdatePolicy}
                      value={globalPolicyForm.max_reward_order_count}
                      onChange={(e) =>
                        setGlobalPolicyForm((prev) => ({
                          ...prev,
                          max_reward_order_count: e.target.value,
                        }))
                      }
                    />
                  </FormField>

                  <FormField
                    label="套餐覆盖规则 JSON（可选）"
                    htmlFor="global-pkg-rules"
                    className="md:col-span-2"
                  >
                    <Textarea
                      id="global-pkg-rules"
                      rows={6}
                      readOnly={!canUpdatePolicy}
                      className="font-mono text-xs"
                      value={globalPolicyForm.package_rules}
                      onChange={(e) =>
                        setGlobalPolicyForm((prev) => ({ ...prev, package_rules: e.target.value }))
                      }
                      placeholder={'例如：{\n  "5": { "reward_ratio": 0.15 }\n}'}
                    />
                  </FormField>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* Modal: Edit Inviter Exclusive Policy */}
      <Dialog
        open={Boolean(selectedInviter)}
        onOpenChange={(open) => {
          if (!open && !savingInviterPolicy && !confirmRequest) setSelectedInviter(null);
        }}
      >
        <DialogContent size="lg">
          <DialogHeader>
            <DialogTitle>
              {canUpdateUserPolicy ? '编辑邀请人专属规则' : '查看邀请人专属规则'}
            </DialogTitle>
          </DialogHeader>
          <DialogBody className="space-y-4">
            {selectedInviter && (
              <>
                <InfoGrid
                  items={[
                    {
                      label: '用户',
                      value: selectedInviter.username || selectedInviter.email,
                    },
                    {
                      label: '邀请码',
                      value: selectedInviter.inviter_code || '—',
                      mono: true,
                    },
                  ]}
                />

                <label className="inline-flex cursor-pointer items-center gap-2.5 text-[13px] font-medium text-[var(--a-fg)]">
                  <Switch
                    checked={inviterPolicyForm.enabled}
                    disabled={!canUpdateUserPolicy}
                    onCheckedChange={(checked) =>
                      setInviterPolicyForm((prev) => ({ ...prev, enabled: checked }))
                    }
                  />
                  <span>启用该邀请人的返时长规则</span>
                </label>

                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <FormField label="奖励比例" htmlFor="inv-ratio" hint="0.15 表示 15%">
                    <Input
                      id="inv-ratio"
                      type="number"
                      min={0}
                      max={1}
                      step={0.01}
                      disabled={!canUpdateUserPolicy}
                      value={inviterPolicyForm.reward_ratio}
                      onChange={(e) =>
                        setInviterPolicyForm((prev) => ({ ...prev, reward_ratio: e.target.value }))
                      }
                    />
                  </FormField>

                  <FormField label="奖励前 N 单" htmlFor="inv-max-orders">
                    <Input
                      id="inv-max-orders"
                      type="number"
                      min={0}
                      step={1}
                      disabled={!canUpdateUserPolicy}
                      value={inviterPolicyForm.max_reward_order_count}
                      onChange={(e) =>
                        setInviterPolicyForm((prev) => ({
                          ...prev,
                          max_reward_order_count: e.target.value,
                        }))
                      }
                    />
                  </FormField>
                </div>

                <FormField label="套餐覆盖规则 JSON（可选）" htmlFor="inv-pkg-rules">
                  <Textarea
                    id="inv-pkg-rules"
                    rows={6}
                    readOnly={!canUpdateUserPolicy}
                    className="font-mono text-xs"
                    value={inviterPolicyForm.package_rules}
                    onChange={(e) =>
                      setInviterPolicyForm((prev) => ({ ...prev, package_rules: e.target.value }))
                    }
                    placeholder={'例如：{\n  "5": { "reward_ratio": 0.2 }\n}'}
                  />
                </FormField>
              </>
            )}
          </DialogBody>
          <DialogFooter className="justify-between">
            <div>
              {canUpdateUserPolicy && (
                <Button
                  variant="dangerSoft"
                  disabled={savingInviterPolicy}
                  onClick={confirmResetInviterPolicy}
                >
                  恢复默认
                </Button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="ghost"
                disabled={savingInviterPolicy}
                onClick={() => setSelectedInviter(null)}
              >
                关闭
              </Button>
              {canUpdateUserPolicy && (
                <Button
                  variant="primary"
                  loading={savingInviterPolicy}
                  onClick={() => void handleSaveInviterPolicy()}
                >
                  保存
                </Button>
              )}
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal: Batch Mark Paid */}
      <Dialog
        open={batchPaidOpen}
        onOpenChange={(open) => {
          if (!open && !batchPaying) setBatchPaidOpen(false);
        }}
      >
        <DialogContent size="md">
          <DialogHeader>
            <DialogTitle>确认批量完成打款</DialogTitle>
          </DialogHeader>
          <DialogBody className="space-y-3.5">
            <Alert
              tone="warning"
              title={`将 ${selectedPayableWorkorders.length} 条提现工单直接标记为已打款`}
            >
              仅在支付宝实际转账完成后确认。提交后会同步结算返现订单，已打款状态不可撤回。
            </Alert>

            <div className="text-sm font-medium tabular-nums text-[var(--a-fg)]">
              {selectedPayableWorkorders.some((item) => item.amount == null)
                ? '已记录金额合计'
                : '合计金额'}
              ：
              {formatCurrency(
                selectedPayableWorkorders.reduce((sum, item) => sum + Number(item.amount || 0), 0),
              )}
            </div>

            <ul
              aria-label="本次打款工单"
              className="max-h-64 divide-y divide-[var(--a-border)] overflow-y-auto rounded-lg border border-[var(--a-border)] bg-[var(--a-surface-subtle)] px-3 text-sm"
            >
              {selectedPayableWorkorders.map((item) => (
                <li key={item.id} className="flex items-start justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <div className="font-medium text-[var(--a-fg)]">
                      工单 #{item.id} · 用户 #{item.user_id}
                    </div>
                    <p className="mt-0.5 break-all text-xs text-[var(--a-fg-muted)]">
                      支付宝 · {item.extra_data?.withdraw_account?.real_name || '未记录姓名'} ·{' '}
                      {item.extra_data?.withdraw_account?.account || '未记录账号'}
                    </p>
                  </div>
                  <span className="shrink-0 text-right font-semibold tabular-nums text-[var(--a-fg)]">
                    {workorderAmount(item)}
                  </span>
                </li>
              ))}
            </ul>
          </DialogBody>
          <DialogFooter>
            <Button variant="ghost" disabled={batchPaying} onClick={() => setBatchPaidOpen(false)}>
              取消
            </Button>
            <Button
              variant="primary"
              loading={batchPaying}
              disabled={batchPaying || workordersLoading || !selectedPayableWorkorders.length}
              onClick={() => void handleBatchPaid()}
            >
              确认已打款
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal: Single Withdrawal Workorder */}
      <Dialog
        open={Boolean(selectedWorkorder)}
        onOpenChange={(open) => {
          if (!open && !updatingWorkorder) setSelectedWorkorder(null);
        }}
      >
        <DialogContent size="md">
          <DialogHeader>
            <DialogTitle>{canReviewWithdrawals ? '处理提现工单' : '查看提现工单'}</DialogTitle>
          </DialogHeader>
          <DialogBody className="space-y-4">
            {selectedWorkorder && (
              <>
                <InfoGrid
                  items={[
                    { label: '工单编号', value: `#${selectedWorkorder.id}`, mono: true },
                    { label: '用户 ID', value: `#${selectedWorkorder.user_id}`, mono: true },
                    { label: '申请金额', value: workorderAmount(selectedWorkorder) },
                    {
                      label: '支付宝收款人',
                      value: `${selectedWorkorder.extra_data?.withdraw_account?.real_name || '未记录姓名'} · ${selectedWorkorder.extra_data?.withdraw_account?.account || '未记录账号'}`,
                    },
                  ]}
                />

                {canReviewWithdrawals && workorderStatus === 'paid' && (
                  <Alert tone="warning" title="请先核对收款人和金额">
                    仅在支付宝实际转账完成后标记为已打款。
                  </Alert>
                )}

                <FormField label="工单状态" htmlFor="wo-status">
                  <Select
                    value={workorderStatus}
                    onValueChange={setWorkorderStatus}
                    disabled={!canReviewWithdrawals || updatingWorkorder}
                  >
                    <SelectTrigger id="wo-status" aria-label="工单状态">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="pending">待处理</SelectItem>
                      <SelectItem value="processing">处理中</SelectItem>
                      <SelectItem value="paid">已打款</SelectItem>
                      <SelectItem value="rejected">已拒绝</SelectItem>
                      <SelectItem value="cancelled">已取消</SelectItem>
                    </SelectContent>
                  </Select>
                </FormField>

                <FormField label="管理员备注" htmlFor="wo-remark">
                  <Textarea
                    id="wo-remark"
                    rows={4}
                    readOnly={!canReviewWithdrawals || updatingWorkorder}
                    value={workorderRemark}
                    onChange={(e) => setWorkorderRemark(e.target.value)}
                    placeholder="填写处理说明或打款流水号"
                  />
                </FormField>
              </>
            )}
          </DialogBody>
          <DialogFooter>
            <Button
              variant="ghost"
              disabled={updatingWorkorder}
              onClick={() => setSelectedWorkorder(null)}
            >
              关闭
            </Button>
            {canReviewWithdrawals && (
              <Button
                variant="primary"
                loading={updatingWorkorder}
                disabled={updatingWorkorder}
                onClick={() => void handleUpdateWorkorder()}
              >
                {workorderStatus === 'paid' ? '确认已打款' : '保存'}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog request={confirmRequest} onClose={() => setConfirmRequest(null)} />
    </div>
  );
};

export default InviteManagePage;
