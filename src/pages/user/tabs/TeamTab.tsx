import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  CardBody,
  Chip,
  Divider,
  Input,
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader,
  NumberInput,
  Select,
  SelectItem,
  Spinner,
  useDisclosure,
} from '@heroui/react';
import {
  CalendarDays,
  Check,
  ChevronDown,
  CircleDollarSign,
  Clock3,
  Crown,
  Info,
  MailPlus,
  RefreshCw,
  Settings2,
  ShieldCheck,
  UserMinus,
  UsersRound,
  X,
} from 'lucide-react';
import {
  TeamCheckout,
  TeamExpansionEstimate,
  TeamInvitation,
  TeamMember,
  TeamOverview,
  TeamPlan,
  teamUserApi,
} from '../../../services/userApi';
import { toast } from '../../../utils/toast';
import { useIsMobile } from '../../../hooks/useIsMobile';
import { TeamPaymentModal } from './team/TeamPaymentModal';
import { UserAgreementConsent, useUserAgreementRequirement } from '../../../components/UserAgreementConsent';
import { useWhiteLabel } from '../../../contexts/WhiteLabelContext';
import './communityMobile.css';

const formatDate = (value?: string | null) => value
  ? new Date(value).toLocaleString('zh-CN', { hour12: false, timeZone: 'Asia/Shanghai' })
  : '--';

const memberName = (member: TeamMember) => member.username || member.email || `用户 #${member.user_id}`;
const formatDiscount = (rate: number) => `${Number((rate * 10).toFixed(2))} 折`;

const TEAM_STATUS: Record<string, { label: string; color: 'success' | 'warning' | 'danger' | 'default' }> = {
  active: { label: '生效中', color: 'success' },
  pending: { label: '等待付款', color: 'warning' },
  expired: { label: '已到期', color: 'danger' },
  cancelled: { label: '已关闭', color: 'default' },
};

const MEMBER_STATUS: Record<string, string> = {
  active: '正常',
  suspended: '已暂停',
};

interface InviteRowProps {
  invitation: TeamInvitation;
  owner?: boolean;
  actionId: number | null;
  onAction: (invitation: TeamInvitation, action: 'accept' | 'reject' | 'revoke') => void;
}

const InviteRow: React.FC<InviteRowProps> = ({ invitation, owner, actionId, onAction }) => (
  <div className="team-row flex flex-col gap-3 border-b border-divider py-3 last:border-b-0 sm:flex-row sm:items-center sm:justify-between">
    <div className="min-w-0">
      <p className="team-row-name truncate font-medium">{invitation.team_name || '团队邀请'}</p>
      <p className="team-row-name mt-1 truncate text-sm text-default-500">
        {owner
          ? `邀请 ${invitation.invitee_name || `用户 #${invitation.invitee_user_id}`}`
          : `由 ${invitation.inviter_name || `用户 #${invitation.inviter_user_id}`} 发出`}
      </p>
      <p className="mt-1 text-xs text-default-400">{formatDate(invitation.expires_at)} 失效</p>
    </div>
    {owner ? (
      <Button
        size="sm"
        color="danger"
        variant="flat"
        isLoading={actionId === invitation.id}
        onPress={() => onAction(invitation, 'revoke')}
      >
        撤销邀请
      </Button>
    ) : (
      <div className="team-row-actions flex gap-2">
        <Button
          size="sm"
          variant="flat"
          startContent={<X className="h-4 w-4" />}
          isDisabled={actionId === invitation.id}
          onPress={() => onAction(invitation, 'reject')}
        >
          拒绝
        </Button>
        <Button
          size="sm"
          color="primary"
          startContent={<Check className="h-4 w-4" />}
          isLoading={actionId === invitation.id}
          onPress={() => onAction(invitation, 'accept')}
        >
          接受
        </Button>
      </div>
    )}
  </div>
);

export const TeamTab: React.FC = () => {
  const [overview, setOverview] = useState<TeamOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [guideOpen, setGuideOpen] = useState(false);
  const [teamName, setTeamName] = useState('');
  const [email, setEmail] = useState('');
  const [inviting, setInviting] = useState(false);
  const [actionId, setActionId] = useState<number | null>(null);
  const [orderAction, setOrderAction] = useState<'initial' | 'change' | 'renewal' | 'expand'>('initial');
  const [planId, setPlanId] = useState('');
  const [seats, setSeats] = useState(2);
  const [creatingOrder, setCreatingOrder] = useState(false);
  const [expansionEstimate, setExpansionEstimate] = useState<TeamExpansionEstimate | null>(null);
  const [expansionEstimateLoading, setExpansionEstimateLoading] = useState(false);
  const [expansionEstimateError, setExpansionEstimateError] = useState('');
  const [checkout, setCheckout] = useState<TeamCheckout | null>(null);
  const [paymentOpen, setPaymentOpen] = useState(false);
  const paymentCheckoutRef = React.useRef({ id: checkout?.checkout_id, open: paymentOpen });
  paymentCheckoutRef.current = { id: checkout?.checkout_id, open: paymentOpen };
  const orderModal = useDisclosure();
  const cancelModal = useDisclosure();
  const exitModal = useDisclosure();
  const [cancellingTeam, setCancellingTeam] = useState(false);
  const [exiting, setExiting] = useState(false);
  const [agreementAccepted, setAgreementAccepted] = useState(true);
  const { isRequired: isAgreementRequired } = useUserAgreementRequirement();
  const { payment_methods: paymentMethods } = useWhiteLabel();
  const isMobileDevice = useIsMobile();

  const loadOverview = useCallback(async (background = false): Promise<TeamOverview | null> => {
    if (background) setRefreshing(true);
    else setLoading(true);
    try {
      const response = await teamUserApi.getTeam();
      if (response.code !== 20000 || !response.data) {
        throw new Error(response.msg || '团队信息加载失败');
      }
      setOverview(response.data);
      setCheckout(response.data.pending_checkout || null);
      setError('');
      if (response.data.team) {
        setTeamName(response.data.team.team_name);
      } else {
        const accountEmail = response.data.current_user?.email?.trim();
        if (accountEmail) setTeamName((current) => current || `${accountEmail} 的团队1`);
      }
      return response.data;
    } catch (requestError) {
      const message = requestError instanceof Error ? requestError.message : '团队信息加载失败';
      setError(message);
      return null;
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  // 从其他页返回时更新状态；到期由服务端结算，不依赖浏览器时钟或定时任务。
  useEffect(() => {
    const refreshOnReturn = () => {
      if (!document.hidden) void loadOverview(true);
    };
    document.addEventListener('visibilitychange', refreshOnReturn);
    return () => document.removeEventListener('visibilitychange', refreshOnReturn);
  }, [loadOverview]);

  const team = overview?.team || null;
  const plans = useMemo(() => overview?.plan_config.plans || [], [overview]);
  const incoming = overview?.invitations.incoming || [];
  const outgoing = overview?.invitations.outgoing || [];
  const activeMembers = overview?.members.filter((member) => member.status === 'active' || member.status === 'suspended') || [];
  const occupiedSeats = activeMembers.length + outgoing.length;
  // 已付款的下周期降席变更会收紧可用上限，与后端 _effective_seat_limit 保持一致。
  const seatLimit = team ? Math.min(team.seat_count, team.pending_seat_count || team.seat_count) : 0;
  const availableSeats = Math.max(0, seatLimit - occupiedSeats);
  const selectedPlan = useMemo(
    () => plans.find((plan) => String(plan.package_id) === planId) || null,
    [planId, plans],
  );
  const estimatedTotal = selectedPlan
    ? Number(selectedPlan.unit_price) * seats * selectedPlan.discount_rate
    : 0;
  // 调整订阅时新席位不得低于当前已占用及预留席位，与后端校验一致。
  const isExpansion = orderAction === 'expand';
  const isChangeNoop = orderAction === 'change' && team !== null
    && selectedPlan?.package_id === team.package_id && seats === team.seat_count;
  const seatFloor = Math.max(
    selectedPlan?.min_seats || overview?.plan_config.min_seats || 2,
    orderAction === 'change' ? occupiedSeats : 0,
    isExpansion ? (team?.seat_count || 0) + 1 : 0,
  );
  const expansionPlan = team && plans.find((plan) => plan.package_id === team.package_id);
  const canExpand = Boolean(overview?.seat_expansion_enabled && team?.status === 'active' && !team.pending_package_id && expansionPlan && team.seat_count < expansionPlan.max_seats);
  const expansionReady = Boolean(expansionEstimate && team && !expansionEstimateLoading && !expansionEstimateError &&
    expansionEstimate.old_seat_count === team.seat_count && expansionEstimate.old_seat_count + expansionEstimate.added_seats === seats &&
    Date.parse(expansionEstimate.cycle_expires_at) === Date.parse(team.expires_at || ''));
  const renewalExpiry = team?.status === 'active' && team.expires_at && selectedPlan
    ? new Date(Date.parse(team.expires_at) + selectedPlan.duration * 86400000).toISOString() : null;

  const openOrder = (
    action: 'initial' | 'change' | 'renewal' | 'expand',
    sourceCheckout?: TeamCheckout | null,
  ) => {
    const preferredId = sourceCheckout?.package_id || (action === 'initial' ? plans[0]?.package_id : team?.package_id);
    const plan = plans.find((item) => item.package_id === preferredId) || plans[0];
    setOrderAction(action);
    setPlanId(plan ? String(plan.package_id) : '');
    const desiredSeats = action === 'expand'
      ? sourceCheckout?.seat_count || (team?.seat_count || 0) + 1
      : sourceCheckout?.seat_count || team?.seat_count || plan?.min_seats || overview?.plan_config.min_seats || 2;
    const floorAtOpen = Math.max(plan?.min_seats || 2, action === 'change' ? occupiedSeats : 0, action === 'expand' ? (team?.seat_count || 0) + 1 : 0);
    setSeats(Math.max(floorAtOpen, Math.min(plan?.max_seats || 200, desiredSeats)));
    setExpansionEstimate(null);
    setExpansionEstimateError('');
    orderModal.onOpen();
  };

  useEffect(() => {
    if (!orderModal.isOpen || orderAction !== 'expand' || !selectedPlan || !team) return;
    let cancelled = false;
    setExpansionEstimate(null);
    setExpansionEstimateError('');
    setExpansionEstimateLoading(true);
    void teamUserApi.getExpansionEstimate(selectedPlan.package_id, seats)
      .then((response) => {
        if (cancelled) return;
        if (response.code !== 20000 || !response.data) throw new Error(response.msg || '暂时无法获取加席报价');
        setExpansionEstimate(response.data);
      })
      .catch((requestError) => {
        if (!cancelled) setExpansionEstimateError(requestError instanceof Error ? requestError.message : '暂时无法获取加席报价');
      })
      .finally(() => { if (!cancelled) setExpansionEstimateLoading(false); });
    return () => { cancelled = true; };
  }, [orderAction, orderModal.isOpen, selectedPlan, seats, team]);

  const continuePayment = () => {
    const pending = overview?.pending_checkout;
    if (pending?.recoverable) {
      setCheckout(pending);
      setPaymentOpen(true);
      return;
    }
    if (!pending?.action) {
      toast.warning('这笔待支付订单缺少操作类型，请重新生成订单后再支付');
      return;
    }
    openOrder(pending.action, pending);
  };

  const replacePendingOrder = () => {
    const pending = overview?.pending_checkout;
    if (!pending?.action) {
      toast.warning('这笔待支付订单缺少操作类型，请重新生成订单');
      return;
    }
    openOrder(pending.action, pending);
  };

  const cancelPendingTeam = async () => {
    setCancellingTeam(true);
    try {
      const response = await teamUserApi.cancelPending();
      if (response.code !== 20000) throw new Error(response.msg || '取消团队失败');
      setPaymentOpen(false);
      setCheckout(null);
      cancelModal.onClose();
      toast.success('已取消团队创建，可以重新选择套餐');
      await loadOverview(true);
    } catch (requestError) {
      toast.error(requestError instanceof Error ? requestError.message : '取消团队失败');
    } finally {
      setCancellingTeam(false);
    }
  };

  const createOrder = async () => {
    if (!paymentMethods[0]) {
      toast.warning('当前暂未开放在线支付');
      return;
    }
    if (!selectedPlan) {
      toast.error('请选择团队套餐');
      return;
    }
    if (orderAction === 'initial' && !teamName.trim()) {
      toast.error('请输入团队名称');
      return;
    }
    if (isChangeNoop) {
      toast.warning('套餐和席位未发生变化；如需延长有效期，请选择续费团队');
      return;
    }
    if (isExpansion && !expansionReady) {
      toast.warning('请等待有效的加席报价后再创建订单');
      return;
    }
    if (isAgreementRequired && !agreementAccepted) {
      toast.warning('请先勾选同意《用户协议》');
      return;
    }
    setCreatingOrder(true);
    try {
      const response = await teamUserApi.createOrder({
        action: orderAction,
        package_id: selectedPlan.package_id,
        seat_count: seats,
        team_name: orderAction === 'initial' ? teamName.trim() : undefined,
        replace_pending: Boolean(overview?.pending_checkout),
        payment_method: paymentMethods[0],
        device: isMobileDevice ? 'mobile' : 'pc',
      });
      if (response.code !== 20000 || !response.data?.order_id) {
        throw new Error(response.msg || '创建支付订单失败');
      }
      setCheckout(response.data);
      orderModal.onClose();
      setPaymentOpen(true);
      await loadOverview(true);
    } catch (requestError) {
      const message = requestError instanceof Error ? requestError.message : '创建支付订单失败';
      if (message === '请求超时') {
        const latest = await loadOverview(true);
        if (latest?.pending_checkout?.recoverable) {
          setCheckout(latest.pending_checkout);
          orderModal.onClose();
          setPaymentOpen(true);
          toast.info('订单已创建，已恢复支付页面');
        } else {
          toast.warning('订单仍在确认中，请稍后刷新后继续支付');
        }
      } else {
        toast.error(message);
      }
    } finally {
      setCreatingOrder(false);
    }
  };
  const createInvoiceOrder = async (): Promise<TeamCheckout | null> => {
    if (!checkout?.checkout_id) return null;
    const checkoutId = checkout.checkout_id;
    try {
      if (!checkout.action) {
        toast.error('订单缺少操作类型，无法安全创建开票订单');
        return null;
      }
      const response = await teamUserApi.createOrder({
        action: checkout.action,
        package_id: checkout.package_id,
        seat_count: checkout.seat_count,
        checkout_id: checkout.checkout_id,
        invoice_requested: true,
        payment_method: checkout.pay_type || paymentMethods[0],
        device: isMobileDevice ? 'mobile' : 'pc',
      });
      if (!paymentCheckoutRef.current.open || paymentCheckoutRef.current.id !== checkoutId) return null;
      if (response.code !== 20000 || !response.data?.order_id) throw new Error(response.msg || '创建开票订单失败');
      setCheckout(response.data);
      return response.data;
    } catch (requestError) {
      if (!paymentCheckoutRef.current.open || paymentCheckoutRef.current.id !== checkoutId) return null;
      toast.error(requestError instanceof Error ? requestError.message : '创建开票订单失败');
      return null;
    }
  };


  const sendInvite = async () => {
    const normalizedEmail = email.trim();
    if (!normalizedEmail) return;
    setInviting(true);
    try {
      const response = await teamUserApi.invite({ email: normalizedEmail });
      if (response.code !== 20000) throw new Error(response.msg || '邀请失败');
      toast.success('团队邀请已发送');
      setEmail('');
      await loadOverview(true);
    } catch (requestError) {
      toast.error(requestError instanceof Error ? requestError.message : '邀请失败');
    } finally {
      setInviting(false);
    }
  };

  const invitationAction = async (
    invitation: TeamInvitation,
    action: 'accept' | 'reject' | 'revoke',
  ) => {
    setActionId(invitation.id);
    try {
      const response = action === 'accept'
        ? await teamUserApi.acceptInvitation(invitation.id)
        : action === 'reject'
          ? await teamUserApi.rejectInvitation(invitation.id)
          : await teamUserApi.revokeInvitation(invitation.id);
      if (response.code !== 20000) throw new Error(response.msg || '操作失败');
      toast.success(action === 'accept' ? '已加入团队' : action === 'reject' ? '已拒绝邀请' : '邀请已撤销');
      await loadOverview(true);
    } catch (requestError) {
      toast.error(requestError instanceof Error ? requestError.message : '操作失败');
    } finally {
      setActionId(null);
    }
  };

  const memberAction = async (member: TeamMember, action: 'suspend' | 'resume' | 'remove') => {
    setActionId(member.id);
    try {
      const response = action === 'suspend'
        ? await teamUserApi.suspendMember(member.id)
        : action === 'resume'
          ? await teamUserApi.resumeMember(member.id)
          : await teamUserApi.removeMember(member.id);
      if (response.code !== 20000) throw new Error(response.msg || '操作失败');
      toast.success('成员状态已更新');
      await loadOverview(true);
    } catch (requestError) {
      toast.error(requestError instanceof Error ? requestError.message : '操作失败');
    } finally {
      setActionId(null);
    }
  };

  const exitTeam = async () => {
    setExiting(true);
    try {
      const response = await teamUserApi.leave();
      if (response.code !== 20000) throw new Error(response.msg || '操作失败');
      toast.success(response.msg || (team?.is_owner ? '团队已解散' : '已退出团队'));
      exitModal.onClose();
      await loadOverview(true);
    } catch (requestError) {
      toast.error(requestError instanceof Error ? requestError.message : '操作失败');
    } finally {
      setExiting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-[320px] items-center justify-center">
        <Spinner size="lg" label="正在加载组织团队..." />
      </div>
    );
  }

  if (error && !overview) {
    return (
      <Card>
        <CardBody className="items-center gap-4 py-12 text-center">
          <Alert color="danger" title="组织团队加载失败" description={error} className="max-w-xl" />
          <Button color="primary" startContent={<RefreshCw className="h-4 w-4" />} onPress={() => void loadOverview()}>
            重新加载
          </Button>
        </CardBody>
      </Card>
    );
  }

  const status = TEAM_STATUS[team?.status || ''] || { label: team?.status || '未知', color: 'default' as const };
  const canCreate = !team && overview?.plan_config.enabled && plans.length > 0;
  const paymentsOpen = paymentMethods.length > 0;
  const pendingCheckout = overview?.pending_checkout;
  const isOwnerDisband = Boolean(team?.is_owner);

  const guide = (
      <Card className="team-guide border border-primary-100 bg-primary-50/40 shadow-sm">
        <CardBody className="p-4 sm:p-5">
          <button
            type="button"
            onClick={() => setGuideOpen((current) => !current)}
            className="community-touch flex w-full items-center justify-between gap-4 text-left"
            aria-expanded={guideOpen}
          >
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary-100 text-primary">
                <Info className="h-4 w-4" />
              </div>
              <div>
                <p className="font-semibold">团队使用说明</p>
                <p className="text-sm text-default-500">创建、席位、邀请与续费规则</p>
              </div>
            </div>
            <ChevronDown className={`h-4 w-4 shrink-0 text-default-500 transition-transform ${guideOpen ? 'rotate-180' : ''}`} />
          </button>
          {guideOpen && (
            <div className="mt-4 grid gap-3 border-t border-primary-100 pt-4 text-sm md:grid-cols-2">
              <p className="rounded-lg bg-white/70 p-3 leading-6 text-default-700 md:col-span-2">
                团队模式适用于科研团队、班级、企业组织及其他集中管理场景。一次采购多席位，一键邀请成员使用，被邀请人无需另行下单购买。
              </p>
              <div className="flex gap-3"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-success" /><p><strong>独立权益：</strong>团队套餐与个人套餐分开，成员使用团队统一权益。</p></div>
              <div className="flex gap-3"><UsersRound className="mt-0.5 h-4 w-4 shrink-0 text-primary" /><p><strong>席位计算：</strong>所有者、正式成员和未过期邀请都会占用席位。</p></div>
              <div className="flex gap-3"><MailPlus className="mt-0.5 h-4 w-4 shrink-0 text-secondary" /><p><strong>邀请成员：</strong>只能邀请已注册账户；同一用户同时只能属于一个团队。</p></div>
              <div className="flex gap-3"><Settings2 className="mt-0.5 h-4 w-4 shrink-0 text-warning" /><p><strong>调整席位：</strong>新席位数不能低于当前成员和待处理邀请的总数。</p></div>
              <div className="flex gap-3"><CalendarDays className="mt-0.5 h-4 w-4 shrink-0 text-danger" /><p><strong>套餐变更：</strong>升级付款后立即生效；降级在当前周期结束后生效。</p></div>
              <div className="flex gap-3"><Clock3 className="mt-0.5 h-4 w-4 shrink-0 text-default-600" /><p><strong>付款时限：</strong>每个支付订单 5 分钟有效；关闭或刷新页面后可继续支付。</p></div>
            </div>
          )}
        </CardBody>
      </Card>
  );
  const pendingInvitations = (incoming.length > 0 || outgoing.length > 0) && (
        <Card className="community-card">
          <CardBody className="community-card-body team-list-body gap-4 p-5 sm:p-6">
            <div>
              <h2 className="font-semibold">待处理邀请</h2>
              <p className="mt-1 text-sm text-default-500">接受、拒绝或撤销尚未过期的邀请</p>
            </div>
            <Divider />
            {incoming.map((invitation) => (
              <InviteRow key={`incoming-${invitation.id}`} invitation={invitation} actionId={actionId} onAction={invitationAction} />
            ))}
            {outgoing.map((invitation) => (
              <InviteRow key={`outgoing-${invitation.id}`} invitation={invitation} owner actionId={actionId} onAction={invitationAction} />
            ))}
          </CardBody>
        </Card>
      );

  return (
    <div className={isMobileDevice ? 'community-stack' : 'space-y-6'}>
      <div className="team-toolbar flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="community-desktop-heading flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-primary-50 text-primary">
            <UsersRound className="h-6 w-6" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-bold">组织团队</h1>
              {team && <Chip size="sm" color={status.color} variant="flat">{status.label}</Chip>}
            </div>
            <p className="mt-1 text-sm text-default-500">统一购买团队套餐，按席位管理成员访问权限</p>
          </div>
        </div>
        {isMobileDevice && team && <Chip size="sm" color={status.color} variant="flat">{status.label}</Chip>}
        <Button
          size="sm"
          variant="light"
          isIconOnly
          className="community-touch team-refresh"
          aria-label="刷新团队信息"
          title="刷新团队信息"
          isLoading={refreshing}
          onPress={() => void loadOverview(true)}
        >
          {!refreshing && <RefreshCw className="h-4 w-4" />}
        </Button>
        {!paymentsOpen && <Alert className="team-payment-notice" color="warning" variant="flat" title="在线支付暂未开放" description="当前仍可查看和管理团队、成员及邀请，但不能创建、调整或续费团队订阅。" />}
      </div>

      {!isMobileDevice && guide}
      {isMobileDevice && !team && pendingInvitations}

      {!team ? (
        <Card className="community-card">
          <CardBody className="team-empty items-center px-6 py-12 text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-default-100 text-default-500">
              <UsersRound className="h-8 w-8" />
            </div>
            <h2 className="mt-5 text-xl font-semibold">尚未创建组织团队</h2>
            <p className="mt-2 max-w-lg text-sm leading-6 text-default-500">
              创建后由你担任所有者。购买团队套餐并完成付款后，即可邀请已注册成员加入。
            </p>
            {canCreate ? (
              <Button className="mt-6" color="primary" startContent={<Crown className="h-4 w-4" />} isDisabled={!paymentsOpen} onPress={() => openOrder('initial')}>
                创建团队
              </Button>
            ) : (
              <Chip className="mt-6" variant="flat">当前暂未开放新建团队</Chip>
            )}
          </CardBody>
        </Card>
      ) : (
        <>
          {team.status === 'pending' && (
            <Alert
              color="warning"
              variant="flat"
              title="团队尚未生效"
              description={pendingCheckout?.recoverable
                ? '首笔团队订单等待付款。付款成功后团队权益和成员管理功能会自动开放。'
                : '首笔支付订单不存在或已失效，请重新生成支付订单。'}
              startContent={<Clock3 className="h-5 w-5" />}
              endContent={team.is_owner && (
                <div className="flex flex-wrap justify-end gap-2">
                  <Button size="sm" variant="light" onPress={cancelModal.onOpen}>取消创建</Button>
                  <Button size="sm" variant="flat" color="warning" isDisabled={!paymentsOpen} onPress={replacePendingOrder}>更换订单</Button>
                  {pendingCheckout?.recoverable && <Button size="sm" color="warning" onPress={continuePayment}>继续支付</Button>}
                </div>
              )}
            />
          )}

          {team.status !== 'pending' && pendingCheckout && (
            <Alert
              color="warning"
              variant="flat"
              title={`有一笔待支付的${pendingCheckout.action === 'expand' ? '增加席位' : pendingCheckout.action === 'change' ? '套餐或减席调整' : pendingCheckout.action === 'renewal' ? '续费' : '团队创建'}订单`}
              description={`${pendingCheckout.package_name || `套餐 #${pendingCheckout.package_id}`} · ${pendingCheckout.old_seat_count && pendingCheckout.added_seats ? `${pendingCheckout.old_seat_count} + ${pendingCheckout.added_seats} = ${pendingCheckout.seat_count}` : `${pendingCheckout.seat_count} 席`} · ¥${pendingCheckout.payable_amount || '--'}`}
              startContent={<CircleDollarSign className="h-5 w-5" />}
              endContent={<Button size="sm" color="warning" isDisabled={!paymentsOpen && !pendingCheckout.recoverable} onPress={continuePayment}>{pendingCheckout.recoverable ? '继续支付' : '重新生成'}</Button>}
            />
          )}

          {team.status === 'expired' && (
            <Alert
              color="danger"
              variant="flat"
              title="团队订阅已到期"
              description={team.is_owner
                ? '团队权益已停止。续费可立即恢复团队服务；若不再需要，可解散团队并释放全部席位。'
                : '团队权益已停止。退出后即可购买个人套餐或接受其他团队邀请。'}
              startContent={<Clock3 className="h-5 w-5" />}
              endContent={team.is_owner
                ? <Button size="sm" color="danger" variant="flat" onPress={exitModal.onOpen}>解散团队</Button>
                : <Button size="sm" color="danger" variant="flat" onPress={exitModal.onOpen}>退出团队</Button>}
            />
          )}

          <Card className="community-card">
            <CardBody className="community-card-body gap-5 p-5 sm:p-6">
              <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="team-name text-xl font-bold">{team.team_name}</h2>
                    {team.is_owner && <Chip size="sm" variant="flat" color="primary">所有者</Chip>}
                  </div>
                  <p className="mt-1 text-sm text-default-500">团队编号 #{team.id}</p>
                </div>
                <div className="team-overview-actions flex flex-wrap gap-2">
                  {team.is_owner ? (
                    <>
                      {canExpand && (
                        <Button size="sm" color="primary" variant="flat" startContent={<UsersRound className="h-4 w-4" />} isDisabled={!paymentsOpen} onPress={() => openOrder('expand')}>
                          增加席位
                        </Button>
                      )}
                      {team.status === 'active' && !team.pending_package_id && (
                        <Button size="sm" variant="flat" startContent={<Settings2 className="h-4 w-4" />} isDisabled={!paymentsOpen} onPress={() => openOrder('change')}>
                          更换套餐或减席
                        </Button>
                      )}
                      {(team.status === 'active' || team.status === 'expired') && (
                        <Button size="sm" color="primary" startContent={<CalendarDays className="h-4 w-4" />} isDisabled={!paymentsOpen} onPress={() => openOrder('renewal')}>
                          续费团队
                        </Button>
                      )}
                    </>
                  ) : team.status === 'active' ? (
                    <Button size="sm" color="danger" variant="flat" startContent={<UserMinus className="h-4 w-4" />} onPress={exitModal.onOpen}>
                      退出团队
                    </Button>
                  ) : null}
                </div>
              </div>

              <Divider />

              <div className="team-facts grid gap-4 sm:grid-cols-3">
                <div>
                  <p className="text-xs text-default-500">当前团队套餐</p>
                  <p className="mt-1 font-semibold">{team.package_name || `套餐 #${team.package_id}`}</p>
                  {team.package_level && <p className="mt-1 text-xs text-default-400">{team.package_level}</p>}
                </div>
                <div>
                  <p className="text-xs text-default-500">席位使用</p>
                  <p className="mt-1 font-semibold">{occupiedSeats} / {team.seat_count}</p>
                  <p className="mt-1 text-xs text-default-400">含 {outgoing.length} 个待接受邀请</p>
                </div>
                <div>
                  <p className="text-xs text-default-500">有效期至</p>
                  <p className="mt-1 font-semibold">{formatDate(team.expires_at)}</p>
                </div>
              </div>

              {team.pending_package_id && (
                <Alert
                  color="primary"
                  variant="flat"
                  title="下个周期已安排变更"
                  description={`${team.pending_package_name || `套餐 #${team.pending_package_id}`} · ${team.pending_seat_count || team.seat_count} 席，将于 ${formatDate(team.pending_effective_at)} 生效`}
                />
              )}
            </CardBody>
          </Card>

          {isMobileDevice && pendingInvitations}

          {(team.status === 'active' || team.status === 'expired') && (
            <>
              {team.is_owner && team.status === 'active' && (
                <Card className="community-card">
                  <CardBody className="community-card-body gap-4 p-5 sm:p-6">
                    <div>
                      <h2 className="font-semibold">邀请成员</h2>
                      <p className="mt-1 text-sm text-default-500">填写已注册用户的邮箱；邀请 7 天内有效并预留一个席位，对方在「组织团队」页接受后即加入</p>
                    </div>
                    <div className="team-invite-form flex flex-col gap-2 sm:flex-row">
                      <Input
                        type="email"
                        label="成员邮箱"
                        placeholder="name@example.com"
                        value={email}
                        onValueChange={setEmail}
                        onKeyDown={(event) => event.key === 'Enter' && void sendInvite()}
                        startContent={<MailPlus className="h-4 w-4 text-default-400" />}
                        className="team-email flex-1"
                      />
                      <Button
                        color="primary"
                        className="community-touch team-send h-14 sm:self-start"
                        isLoading={inviting}
                        isDisabled={availableSeats <= 0}
                        onPress={() => void sendInvite()}
                      >
                        发送邀请
                      </Button>
                    </div>
                    {availableSeats <= 0 && (
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm text-warning-600">
                          {team.pending_seat_count && team.pending_seat_count < team.seat_count
                            ? `下周期将生效 ${team.pending_seat_count} 席的变更，当前可用席位已全部占用或预留。`
                            : '当前没有可用席位，可先增加席位后再邀请。'}
                        </p>
                        {canExpand && (
                          <Button size="sm" color="warning" variant="flat" isDisabled={!paymentsOpen} onPress={() => openOrder('expand')}>
                            增加席位
                          </Button>
                        )}
                      </div>
                    )}
                  </CardBody>
                </Card>
              )}

              <Card className="community-card">
                <CardBody className="community-card-body team-list-body gap-3 p-5 sm:p-6">
                  <div className="team-members-heading flex items-center justify-between">
                    <div>
                      <h2 className="font-semibold">团队成员</h2>
                      <p className="mt-1 text-sm text-default-500">
                        {activeMembers.length} 名成员{!team.is_owner ? ' · 仅团队所有者可以邀请新成员' : ''}
                      </p>
                    </div>
                    <Chip size="sm" variant="flat">剩余 {availableSeats} 席</Chip>
                  </div>
                  <Divider />
                  {activeMembers.map((member) => (
                    <div key={member.id} className="team-row flex flex-col gap-3 border-b border-divider py-3 last:border-b-0 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="team-row-name truncate font-medium">{memberName(member)}</p>
                          <Chip size="sm" variant="flat" color={member.status === 'active' ? 'success' : 'warning'}>
                            {MEMBER_STATUS[member.status] || member.status}
                          </Chip>
                          {member.role === 'owner' && <Chip size="sm" color="primary" variant="flat">所有者</Chip>}
                        </div>
                        <p className="mt-1 text-xs text-default-400">加入时间 {formatDate(member.joined_at)}</p>
                      </div>
                      {team.is_owner && team.status === 'active' && member.role !== 'owner' && (
                        <div className="team-row-actions flex flex-wrap gap-2">
                          <Button
                            size="sm"
                            variant="flat"
                            isLoading={actionId === member.id}
                            onPress={() => void memberAction(member, member.status === 'suspended' ? 'resume' : 'suspend')}
                          >
                            {member.status === 'suspended' ? '恢复' : '暂停'}
                          </Button>
                          <Button size="sm" color="danger" variant="flat" isDisabled={actionId === member.id} onPress={() => void memberAction(member, 'remove')}>
                            移除
                          </Button>
                        </div>
                      )}
                    </div>
                  ))}
                </CardBody>
              </Card>
            </>
          )}
        </>
      )}

      {!isMobileDevice && pendingInvitations}
      {isMobileDevice && guide}

      <Modal isOpen={orderModal.isOpen} onClose={orderModal.onClose} size="lg" placement="center">
        <ModalContent>
          <ModalHeader>
            {orderAction === 'initial' ? (team?.status === 'pending' ? '重新生成支付订单' : '创建组织团队') : orderAction === 'renewal' ? '续费团队' : orderAction === 'expand' ? '增加席位' : '更换套餐或减席'}
          </ModalHeader>
          <ModalBody className="gap-4">
            {orderAction === 'initial' && (
              <Input
                label="团队名称"
                value={teamName}
                onValueChange={setTeamName}
                description="创建后可在团队概览中识别该组织"
                maxLength={120}
              />
            )}
            <Select
              label="团队套餐"
              selectedKeys={planId ? [planId] : []}
              isDisabled={orderAction === 'expand' || (orderAction === 'renewal' && team?.status === 'active')}
              onSelectionChange={(keys) => {
                const nextId = String(Array.from(keys)[0] || '');
                setPlanId(nextId);
                const plan = plans.find((item) => String(item.package_id) === nextId);
                if (plan) setSeats((current) => Math.max(
                  Math.max(plan.min_seats, orderAction === 'change' ? occupiedSeats : 0, orderAction === 'expand' ? (team?.seat_count || 0) + 1 : 0),
                  Math.min(plan.max_seats, current),
                ));
              }}
              renderValue={(items) => items.map((item) => {
                const plan = item.data as TeamPlan | undefined;
                return plan ? `${plan.package_name} · ${plan.level} · ${formatDiscount(plan.discount_rate)}` : item.textValue;
              })}
            >
              {plans.map((plan) => (
                <SelectItem key={String(plan.package_id)} textValue={plan.package_name}>
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <p className="font-medium">{plan.package_name}</p>
                      <p className="text-xs text-default-500">{plan.level} · {plan.duration} 天 · {plan.min_seats}-{plan.max_seats} 个席位</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <Chip size="sm" color="success" variant="flat">{formatDiscount(plan.discount_rate)}</Chip>
                      <p className="text-sm font-semibold">¥{plan.discounted_unit_price}/席</p>
                    </div>
                  </div>
                </SelectItem>
              ))}
            </Select>
            {isExpansion && team && selectedPlan ? (
              <NumberInput
                label="新增席位数"
                value={seats - team.seat_count}
                onValueChange={(value) => setSeats(Math.min(selectedPlan.max_seats, Math.max(seatFloor, team.seat_count + Math.trunc(value || 1))))}
                minValue={seatFloor - team.seat_count}
                maxValue={selectedPlan.max_seats - team.seat_count}
                step={1}
                isDisabled={creatingOrder}
                description="填要增加的数量，不是团队总席位。例如已有 3 席，填 2 后共 5 席。"
              />
            ) : (
              <NumberInput
                label="席位数量"
                value={seats}
                onValueChange={(value) => setSeats(Math.max(seatFloor, Math.trunc(value || 0)))}
                minValue={seatFloor}
                maxValue={orderAction === 'change' && team ? Math.min(selectedPlan?.max_seats || 200, team.seat_count) : selectedPlan?.max_seats || 200}
                step={1}
                isDisabled={creatingOrder || (orderAction === 'renewal' && team?.status === 'active')}
                description={orderAction === 'change' ? `总席位包含所有者；不能少于已占用和预留的 ${occupiedSeats} 席。` : '总席位包含团队所有者。'}
              />
            )}
            {orderAction === 'expand' ? (
              <div className="grid gap-3 rounded-lg bg-default-50 p-4 sm:grid-cols-3">
                <div><p className="text-xs text-default-500">当前席位</p><p className="mt-1 font-semibold">{team?.seat_count || 0} 席</p></div>
                <div><p className="text-xs text-default-500">本次增加</p><p className="mt-1 font-semibold">+{Math.max(0, seats - (team?.seat_count || 0))} 席</p></div>
                <div><p className="text-xs text-default-500">增加后合计</p><p className="mt-1 font-semibold">{seats} 席</p></div>
                <div className="sm:col-span-2"><p className="text-xs text-default-500">周期有效期</p><p className="mt-1 font-semibold">保持至 {formatDate(expansionEstimate?.cycle_expires_at || team?.expires_at)}</p></div>
                <div><p className="text-xs text-default-500">本次按剩余周期计费</p><p className="mt-1 font-semibold text-danger">{expansionEstimateLoading ? '正在获取报价…' : expansionEstimate ? `¥${expansionEstimate.base_amount}` : '--'}</p></div>
              </div>
            ) : selectedPlan && (
              <div className="grid gap-3 rounded-lg bg-default-50 p-4 sm:grid-cols-3">
                <div><p className="text-xs text-default-500">套餐周期</p><p className="mt-1 font-semibold">{selectedPlan.duration} 天</p></div>
                <div><p className="text-xs text-default-500">团队单价（{formatDiscount(selectedPlan.discount_rate)}）</p><p className="mt-1 font-semibold">¥{selectedPlan.discounted_unit_price}/席</p></div>
                <div><p className="text-xs text-default-500">预计应付</p><p className="mt-1 font-semibold text-danger">¥{estimatedTotal.toFixed(2)}</p></div>
              </div>
            )}
            {expansionEstimateError && <Alert color="warning" variant="flat" title="无法获取加席报价" description={expansionEstimateError} />}
            {orderAction === 'renewal' && (
              <Alert color="primary" variant="flat" title={team?.status === 'expired' ? '到期后续费' : '续费有效期'} description={team?.status === 'expired' ? '付款完成后立即恢复服务，并从付款时间开始新的套餐周期。' : `北京时间 ${formatDate(team?.expires_at)} → ${formatDate(renewalExpiry)}（预计）；续费不改变当前席位。`} />
            )}
            {orderAction === 'change' && isChangeNoop && (
              <Alert color="warning" variant="flat" title="未发生变更" description="请减少席位或更换套餐；若只是延长有效期，请使用“续费团队”。" endContent={<Button size="sm" color="warning" variant="flat" onPress={() => openOrder('renewal')}>改为续费</Button>} />
            )}
            <UserAgreementConsent isSelected={agreementAccepted} onValueChange={setAgreementAccepted} />
          </ModalBody>
          <ModalFooter>
            <Button variant="light" onPress={orderModal.onClose}>取消</Button>
            <Button color="primary" isLoading={creatingOrder} isDisabled={!selectedPlan || isChangeNoop || (isExpansion && !expansionReady) || (isAgreementRequired && !agreementAccepted)} onPress={() => void createOrder()}>
              {isExpansion ? '确认新增席位并下单' : orderAction === 'renewal' ? '确认续费并下单' : '创建支付订单'}
            </Button>
          </ModalFooter>
        </ModalContent>
      </Modal>

      <Modal isOpen={cancelModal.isOpen} onClose={cancelModal.onClose} size="sm" placement="center">
        <ModalContent>
          <ModalHeader>取消创建团队</ModalHeader>
          <ModalBody>
            <p className="text-sm leading-6 text-default-600">取消后当前支付二维码会立即失效，团队不会生效。你可以随后重新创建并选择其他套餐或席位。</p>
          </ModalBody>
          <ModalFooter>
            <Button variant="light" onPress={cancelModal.onClose}>返回</Button>
            <Button color="danger" isLoading={cancellingTeam} onPress={() => void cancelPendingTeam()}>确认取消</Button>
          </ModalFooter>
        </ModalContent>
      </Modal>

      <Modal isOpen={exitModal.isOpen} onClose={exitModal.onClose} size="sm" placement="center">
        <ModalContent>
          <ModalHeader>{isOwnerDisband ? '解散团队' : '退出团队'}</ModalHeader>
          <ModalBody>
            {isOwnerDisband ? (
              <p className="text-sm leading-6 text-default-600">
                解散后「{team?.team_name}」将立即关闭，所有成员（含你）的团队席位都会被释放且无法恢复，成员可随后购买个人套餐或加入其他团队。确定解散吗？
              </p>
            ) : (
              <p className="text-sm leading-6 text-default-600">
                退出后你将失去「{team?.team_name}」的团队权益，可随后购买个人套餐或接受其他团队邀请。确定退出吗？
              </p>
            )}
          </ModalBody>
          <ModalFooter>
            <Button variant="light" onPress={exitModal.onClose}>取消</Button>
            <Button color="danger" isLoading={exiting} onPress={() => void exitTeam()}>
              {isOwnerDisband ? '确认解散' : '确认退出'}
            </Button>
          </ModalFooter>
        </ModalContent>
      </Modal>

      <TeamPaymentModal
        methods={paymentMethods}
        isOpen={paymentOpen}
        checkout={checkout}
        onClose={() => {
          setPaymentOpen(false);
          void loadOverview(true);
        }}
        onSuccess={async () => { await loadOverview(true); }}
        onExpired={async () => { await loadOverview(true); }}
        onCreateInvoiceOrder={createInvoiceOrder}
        onCheckoutChange={setCheckout}
      />
    </div>
  );
};
