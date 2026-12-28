import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { getCookie } from '../../../utils/cookies';
import i18n from '../../../i18n';
import { formatDateTime, formatDiscount, formatDuration, formatMoney } from '../../../i18n/format';
import TeamQuestions from './team/TeamQuestions';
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
  CircleDollarSign,
  Clock3,
  Crown,
  MailPlus,
  RefreshCw,
  Settings2,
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

const formatDate = (value?: string | null) => value ? formatDateTime(value) : '--';

const memberName = (member: TeamMember) => member.username || member.email || i18n.t('user-team:teamTab.userFallback', { id: member.user_id });

// 与订单一致：整单打折后按分取整，恰好半分时取偶数。
function teamQuote(plan: TeamPlan, seats: number) {
  const original = Math.round(Number(plan.unit_price) * 100) * seats;
  const product = original * Math.round(plan.discount_rate * 10000);
  const cents = Math.floor(product / 10000);
  const rest = product % 10000;
  const total = cents + Number(rest > 5000 || (rest === 5000 && cents % 2 === 1));
  return { total: (total / 100).toFixed(2), saved: (original - total) / 100 };
}

const TEAM_STATUS: Record<string, { labelKey: string; color: 'success' | 'warning' | 'danger' | 'default' }> = {
  active: { labelKey: 'teamTab.status.active', color: 'success' },
  pending: { labelKey: 'teamTab.status.pending', color: 'warning' },
  expired: { labelKey: 'teamTab.status.expired', color: 'danger' },
  cancelled: { labelKey: 'teamTab.status.cancelled', color: 'default' },
};

const MEMBER_STATUS: Record<string, string> = {
  active: 'teamTab.memberStatus.active',
  suspended: 'teamTab.memberStatus.suspended',
};

interface InviteRowProps {
  invitation: TeamInvitation;
  owner?: boolean;
  actionId: number | null;
  onAction: (invitation: TeamInvitation, action: 'accept' | 'reject' | 'revoke') => void;
}

const InviteRow: React.FC<InviteRowProps> = ({ invitation, owner, actionId, onAction }) => {
  const { t } = useTranslation('user-team');
  return (
  <div className="team-row flex flex-col gap-3 border-b border-divider py-3 last:border-b-0 sm:flex-row sm:items-center sm:justify-between">
    <div className="min-w-0">
      <p className="team-row-name truncate font-medium">{invitation.team_name || t('teamTab.invite.defaultTeamName')}</p>
      <p className="team-row-name mt-1 truncate text-sm text-default-500">
        {owner
          ? t('teamTab.invite.invited', { name: invitation.invitee_name || t('teamTab.userFallback', { id: invitation.invitee_user_id }) })
          : t('teamTab.invite.from', { name: invitation.inviter_name || t('teamTab.userFallback', { id: invitation.inviter_user_id }) })}
      </p>
      <p className="mt-1 text-xs text-default-400">{t('teamTab.invite.expires', { date: formatDate(invitation.expires_at) })}</p>
    </div>
    {owner ? (
      <Button
        size="sm"
        color="danger"
        variant="flat"
        isLoading={actionId === invitation.id}
        onPress={() => onAction(invitation, 'revoke')}
      >
        {t('teamTab.invite.revoke')}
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
          {t('teamTab.invite.reject')}
        </Button>
        <Button
          size="sm"
          color="primary"
          startContent={<Check className="h-4 w-4" />}
          isLoading={actionId === invitation.id}
          onPress={() => onAction(invitation, 'accept')}
        >
          {t('teamTab.invite.accept')}
        </Button>
      </div>
    )}
  </div>
);
};

export const TeamTab: React.FC = () => {
  const { t } = useTranslation('user-team');
  const [overview, setOverview] = useState<TeamOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const navigate = useNavigate();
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
  const { payment_methods: paymentMethods, isAgentStorefront } = useWhiteLabel();
  const isMobileDevice = useIsMobile();

  const loadOverview = useCallback(async (background = false): Promise<TeamOverview | null> => {
    if (background) setRefreshing(true);
    else setLoading(true);
    try {
      const response = await teamUserApi.getTeam();
      if (response.code !== 20000 || !response.data) {
        throw new Error(response.msg || i18n.t('user-team:teamTab.errors.loadTeam'));
      }
      setOverview(response.data);
      setCheckout(response.data.pending_checkout || null);
      setError('');
      if (response.data.team) {
        setTeamName(response.data.team.team_name);
      } else {
        const accountEmail = response.data.current_user?.email?.trim();
        if (accountEmail) setTeamName((current) => current || i18n.t('user-team:teamTab.defaultTeamName', { email: accountEmail }));
      }
      return response.data;
    } catch (requestError) {
      const message = requestError instanceof Error ? requestError.message : i18n.t('user-team:teamTab.errors.loadTeam');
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
  const quote = selectedPlan ? teamQuote(selectedPlan, seats) : null;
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
        if (response.code !== 20000 || !response.data) throw new Error(response.msg || i18n.t('user-team:teamTab.errors.expansionQuote'));
        setExpansionEstimate(response.data);
      })
      .catch((requestError) => {
        if (!cancelled) setExpansionEstimateError(requestError instanceof Error ? requestError.message : i18n.t('user-team:teamTab.errors.expansionQuote'));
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
      toast.warning(t('teamTab.toast.pendingMissingActionPay'));
      return;
    }
    openOrder(pending.action, pending);
  };

  const replacePendingOrder = () => {
    const pending = overview?.pending_checkout;
    if (!pending?.action) {
      toast.warning(t('teamTab.toast.pendingMissingAction'));
      return;
    }
    openOrder(pending.action, pending);
  };

  const cancelPendingTeam = async () => {
    setCancellingTeam(true);
    try {
      const response = await teamUserApi.cancelPending();
      if (response.code !== 20000) throw new Error(response.msg || t('teamTab.errors.cancelTeam'));
      setPaymentOpen(false);
      setCheckout(null);
      cancelModal.onClose();
      toast.success(t('teamTab.toast.cancelSuccess'));
      await loadOverview(true);
    } catch (requestError) {
      toast.error(requestError instanceof Error ? requestError.message : t('teamTab.errors.cancelTeam'));
    } finally {
      setCancellingTeam(false);
    }
  };

  const createOrder = async () => {
    if (!paymentMethods[0]) {
      toast.warning(t('teamTab.toast.paymentsUnavailable'));
      return;
    }
    if (!selectedPlan) {
      toast.error(t('teamTab.toast.selectPlan'));
      return;
    }
    if (orderAction === 'initial' && !teamName.trim()) {
      toast.error(t('teamTab.toast.enterTeamName'));
      return;
    }
    if (isChangeNoop) {
      toast.warning(t('teamTab.toast.noChange'));
      return;
    }
    if (isExpansion && !expansionReady) {
      toast.warning(t('teamTab.toast.waitExpansionQuote'));
      return;
    }
    if (isAgreementRequired && !agreementAccepted) {
      toast.warning(t('teamTab.toast.agreementRequired'));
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
        throw new Error(response.msg || t('teamTab.errors.createOrder'));
      }
      setCheckout(response.data);
      orderModal.onClose();
      setPaymentOpen(true);
      await loadOverview(true);
    } catch (requestError) {
      const message = requestError instanceof Error ? requestError.message : t('teamTab.errors.createOrder');
      if (message === '请求超时') {
        const latest = await loadOverview(true);
        if (latest?.pending_checkout?.recoverable) {
          setCheckout(latest.pending_checkout);
          orderModal.onClose();
          setPaymentOpen(true);
          toast.info(t('teamTab.toast.orderRecovered'));
        } else {
          toast.warning(t('teamTab.toast.orderPending'));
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
        toast.error(t('teamTab.toast.invoiceMissingAction'));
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
      if (response.code !== 20000 || !response.data?.order_id) throw new Error(response.msg || t('teamTab.errors.createInvoiceOrder'));
      setCheckout(response.data);
      return response.data;
    } catch (requestError) {
      if (!paymentCheckoutRef.current.open || paymentCheckoutRef.current.id !== checkoutId) return null;
      toast.error(requestError instanceof Error ? requestError.message : t('teamTab.errors.createInvoiceOrder'));
      return null;
    }
  };


  const sendInvite = async () => {
    const normalizedEmail = email.trim();
    if (!normalizedEmail) return;
    setInviting(true);
    try {
      const response = await teamUserApi.invite({ email: normalizedEmail });
      if (response.code !== 20000) throw new Error(response.msg || t('teamTab.errors.inviteFailed'));
      toast.success(t('teamTab.toast.inviteSent'));
      setEmail('');
      await loadOverview(true);
    } catch (requestError) {
      toast.error(requestError instanceof Error ? requestError.message : t('teamTab.errors.inviteFailed'));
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
      if (response.code !== 20000) throw new Error(response.msg || t('teamTab.errors.actionFailed'));
      toast.success(action === 'accept' ? t('teamTab.toast.acceptSuccess') : action === 'reject' ? t('teamTab.toast.rejectSuccess') : t('teamTab.toast.revokeSuccess'));
      await loadOverview(true);
    } catch (requestError) {
      toast.error(requestError instanceof Error ? requestError.message : t('teamTab.errors.actionFailed'));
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
      if (response.code !== 20000) throw new Error(response.msg || t('teamTab.errors.actionFailed'));
      toast.success(t('teamTab.toast.memberUpdated'));
      await loadOverview(true);
    } catch (requestError) {
      toast.error(requestError instanceof Error ? requestError.message : t('teamTab.errors.actionFailed'));
    } finally {
      setActionId(null);
    }
  };

  const exitTeam = async () => {
    setExiting(true);
    try {
      const response = await teamUserApi.leave();
      if (response.code !== 20000) throw new Error(response.msg || t('teamTab.errors.actionFailed'));
      toast.success(response.msg || (team?.is_owner ? t('teamTab.toast.disbanded') : t('teamTab.toast.left')));
      exitModal.onClose();
      await loadOverview(true);
    } catch (requestError) {
      toast.error(requestError instanceof Error ? requestError.message : t('teamTab.errors.actionFailed'));
    } finally {
      setExiting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-[320px] items-center justify-center">
        <Spinner size="lg" label={t('teamTab.loading')} />
      </div>
    );
  }

  if (error && !overview) {
    return (
      <Card>
        <CardBody className="items-center gap-4 py-12 text-center">
          <Alert color="danger" title={t('teamTab.loadFailedTitle')} description={error} className="max-w-xl" />
          <Button color="primary" startContent={<RefreshCw className="h-4 w-4" />} onPress={() => void loadOverview()}>
            {t('teamTab.reload')}
          </Button>
        </CardBody>
      </Card>
    );
  }

  const statusMeta = TEAM_STATUS[team?.status || ''];
  const status = statusMeta
    ? { label: t(statusMeta.labelKey), color: statusMeta.color }
    : { label: team?.status || t('teamTab.status.unknown'), color: 'default' as const };
  const canCreate = !team && overview?.plan_config.enabled && plans.length > 0;
  const paymentsOpen = paymentMethods.length > 0;
  const pendingCheckout = overview?.pending_checkout;
  const isOwnerDisband = Boolean(team?.is_owner);

  const suspended = activeMembers.some(member => String(member.user_id) === getCookie('xuserid') && member.status === 'suspended');
  const exampleSize = plans.length ? Math.max(plans[0].min_seats, Math.min(5, plans[0].max_seats)) : 5;
  const pendingInvitations = (incoming.length > 0 || outgoing.length > 0) && (
        <Card className="community-card">
          <CardBody className="community-card-body team-list-body gap-4 p-5 sm:p-6">
            <div>
              <h2 className="font-semibold">{t('teamTab.pendingInvites.title')}</h2>
              <p className="mt-1 text-sm text-default-500">{incoming.length ? t('teamTab.pendingInvites.incomingNote') : t('teamTab.pendingInvites.outgoingNote')}</p>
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
              <h1 className="text-2xl font-bold">{t('teamTab.heading')}</h1>
              {team && <Chip size="sm" color={status.color} variant="flat">{status.label}</Chip>}
            </div>
          </div>
        </div>
        {isMobileDevice && team && <Chip size="sm" color={status.color} variant="flat">{status.label}</Chip>}
        <Button
          size="sm"
          variant="light"
          isIconOnly
          className="community-touch team-refresh"
          aria-label={t('teamTab.refresh')}
          title={t('teamTab.refresh')}
          isLoading={refreshing}
          onPress={() => void loadOverview(true)}
        >
          {!refreshing && <RefreshCw className="h-4 w-4" />}
        </Button>
        {!paymentsOpen && <Alert className="team-payment-notice" color="warning" variant="flat" title={t('teamTab.paymentsClosedTitle')} description={t('teamTab.paymentsClosedDesc')} />}
      </div>

      {!team && pendingInvitations}

      {!team ? (
        <>
        <Card className="community-card border border-primary-100 bg-primary-50/40 shadow-none">
          <CardBody className="community-card-body gap-4 p-5">
            <div>
              <h2 className="text-lg font-semibold">{t('teamTab.intro.title')}</h2>
              <p className="mt-1 text-sm leading-6 text-default-600">{t('teamTab.intro.desc')}</p>
            </div>
            <dl className="grid grid-cols-2 gap-4 lg:grid-cols-4">
              {[
                [t('teamTab.intro.accountsTitle'), t('teamTab.intro.accountsDesc')], [t('teamTab.intro.quotaTitle'), t('teamTab.intro.quotaDesc')],
                [t('teamTab.intro.chatTitle'), t('teamTab.intro.chatDesc')], [t('teamTab.intro.replaceTitle'), t('teamTab.intro.replaceDesc')],
              ].map(([title, text]) => <div key={title}><dt className="font-semibold text-primary-700">{title}</dt><dd className="mt-1 text-sm text-default-600">{text}</dd></div>)}
            </dl>
            <p className="rounded-xl bg-content1 p-3 text-sm leading-6">{t('teamTab.intro.example', { seats: exampleSize, invitees: exampleSize - 1 })}</p>
            <p className="text-sm text-default-600">{t('teamTab.intro.personalPlanNote')}</p>
            {canCreate ? (
              <Button className="community-touch self-stretch sm:self-start" color="primary" startContent={<Crown className="h-4 w-4" />} isDisabled={!paymentsOpen} onPress={() => openOrder('initial')}>
                {t('teamTab.intro.chooseSeats')}
              </Button>
            ) : (
              <Chip variant="flat">{t('teamTab.intro.createClosed')}</Chip>
            )}
          </CardBody>
        </Card>
        <TeamQuestions />
        </>
      ) : (
        <>
          {team.status === 'pending' && (
            <Alert
              color="warning"
              variant="flat"
              title={t('teamTab.pending.title')}
              description={pendingCheckout?.recoverable
                ? t('teamTab.pending.recoverableDesc')
                : t('teamTab.pending.missingDesc')}
              startContent={<Clock3 className="h-5 w-5" />}
              endContent={team.is_owner && (
                <div className="flex flex-wrap justify-end gap-2">
                  <Button size="sm" variant="light" onPress={cancelModal.onOpen}>{t('teamTab.actions.cancelCreate')}</Button>
                  <Button size="sm" variant="flat" color="warning" isDisabled={!paymentsOpen} onPress={replacePendingOrder}>{t('teamTab.actions.replaceOrder')}</Button>
                  {pendingCheckout?.recoverable && <Button size="sm" color="warning" onPress={continuePayment}>{t('teamTab.actions.continuePay')}</Button>}
                </div>
              )}
            />
          )}

          {team.status !== 'pending' && pendingCheckout && (
            <Alert
              color="warning"
              variant="flat"
              title={t('teamTab.pendingCheckout.title', { action: t(`teamTab.pendingCheckout.action.${pendingCheckout.action === 'expand' ? 'expand' : pendingCheckout.action === 'change' ? 'change' : pendingCheckout.action === 'renewal' ? 'renewal' : 'initial'}`) })}
              description={t('teamTab.pendingCheckout.desc', {
                package: pendingCheckout.package_name || t('teamTab.planFallback', { id: pendingCheckout.package_id }),
                seats: pendingCheckout.old_seat_count && pendingCheckout.added_seats
                  ? t('teamTab.pendingCheckout.seatBreakdown', { old: pendingCheckout.old_seat_count, added: pendingCheckout.added_seats, seats: t('seats.count', { count: pendingCheckout.seat_count }) })
                  : t('seats.count', { count: pendingCheckout.seat_count }),
                amount: pendingCheckout.payable_amount ? formatMoney(pendingCheckout.payable_amount) : '--',
              })}
              startContent={<CircleDollarSign className="h-5 w-5" />}
              endContent={<Button size="sm" color="warning" isDisabled={!paymentsOpen && !pendingCheckout.recoverable} onPress={continuePayment}>{pendingCheckout.recoverable ? t('teamTab.actions.continuePay') : t('teamTab.actions.regenerate')}</Button>}
            />
          )}

          {team.status === 'expired' && (
            <Alert
              color="danger"
              variant="flat"
              title={t('teamTab.expired.title')}
              description={team.is_owner
                ? t('teamTab.expired.ownerDesc')
                : t('teamTab.expired.memberDesc')}
              startContent={<Clock3 className="h-5 w-5" />}
              endContent={team.is_owner
                ? <Button size="sm" color="danger" variant="flat" onPress={exitModal.onOpen}>{t('teamTab.actions.disband')}</Button>
                : <Button size="sm" color="danger" variant="flat" onPress={exitModal.onOpen}>{t('teamTab.actions.leave')}</Button>}
            />
          )}

          <Card className="community-card">
            <CardBody className="community-card-body gap-5 p-5 sm:p-6">
              <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="team-name text-xl font-bold">{team.team_name}</h2>
                    {team.is_owner && <Chip size="sm" variant="flat" color="primary">{t('teamTab.ownerBadge')}</Chip>}
                  </div>
                  {team.status === 'active' && <p className="mt-1 text-sm text-default-600">{team.is_owner
                    ? t('teamTab.teamInfo.inviteSummary', { count: availableSeats, pending: outgoing.length })
                    : suspended ? t('teamTab.teamInfo.suspended') : t('teamTab.teamInfo.member')}</p>}
                </div>
                <div className="team-overview-actions flex flex-wrap gap-2">
                  {team.is_owner ? (
                    <>
                      {canExpand && (
                        <Button size="sm" color="primary" variant="flat" startContent={<UsersRound className="h-4 w-4" />} isDisabled={!paymentsOpen} onPress={() => openOrder('expand')}>
                          {t('teamTab.actions.expand')}
                        </Button>
                      )}
                      {team.status === 'active' && !team.pending_package_id && (
                        <Button size="sm" variant="flat" startContent={<Settings2 className="h-4 w-4" />} isDisabled={!paymentsOpen} onPress={() => openOrder('change')}>
                          {t('teamTab.actions.change')}
                        </Button>
                      )}
                      {(team.status === 'active' || team.status === 'expired') && (
                        <Button size="sm" color="primary" startContent={<CalendarDays className="h-4 w-4" />} isDisabled={!paymentsOpen} onPress={() => openOrder('renewal')}>
                          {t('teamTab.actions.renew')}
                        </Button>
                      )}
                    </>
                  ) : team.status === 'active' ? (
                    <Button size="sm" color="danger" variant="flat" startContent={<UserMinus className="h-4 w-4" />} onPress={exitModal.onOpen}>
                      {t('teamTab.actions.leave')}
                    </Button>
                  ) : null}
                  {!team.is_owner && team.status === 'active' && !suspended && <>
                    <Button size="sm" color="primary" onPress={() => navigate('/jumpns')}>{isAgentStorefront ? t('teamTab.actions.enterService') : t('teamTab.actions.enterChat')}</Button>
                    <Button size="sm" variant="flat" onPress={() => navigate(isMobileDevice ? '?tab=usage' : '?tab=profile')}>{t('teamTab.actions.viewQuota')}</Button>
                  </>}
                </div>
              </div>

              <Divider />

              <div className="team-facts grid gap-4 sm:grid-cols-3">
                <div>
                  <p className="text-xs text-default-500">{t('teamTab.facts.currentPlan')}</p>
                  <p className="mt-1 font-semibold">{team.package_name || t('teamTab.planFallback', { id: team.package_id })}</p>
                  {team.package_level && <p className="mt-1 text-xs text-default-400">{team.package_level}</p>}
                </div>
                <div>
                  <p className="text-xs text-default-500">{team.is_owner ? t('teamTab.facts.usedSeats') : t('teamTab.facts.members')}</p>
                  <p className="mt-1 font-semibold">{t('teamTab.facts.seatUsage', { used: team.is_owner ? occupiedSeats : activeMembers.length, total: team.seat_count })}</p>
                </div>
                <div>
                  <p className="text-xs text-default-500">{t('teamTab.facts.expiresAt')}</p>
                  <p className="mt-1 font-semibold">{formatDate(team.expires_at)}</p>
                </div>
              </div>

              {team.pending_package_id && (
                <Alert
                  color="primary"
                  variant="flat"
                  title={t('teamTab.pendingChange.title')}
                  description={t('teamTab.pendingChange.desc', { package: team.pending_package_name || t('teamTab.planFallback', { id: team.pending_package_id }), seats: t('seats.count', { count: team.pending_seat_count || team.seat_count }), date: formatDate(team.pending_effective_at) })}
                />
              )}
            </CardBody>
          </Card>

          {pendingInvitations}

          {(team.status === 'active' || team.status === 'expired') && (
            <>
              {team.is_owner && team.status === 'active' && (
                <Card className="community-card">
                  <CardBody className="community-card-body gap-4 p-5 sm:p-6">
                    <div>
                      <h2 className="font-semibold">{t('teamTab.invite.title')}</h2>
                      <p className="mt-1 text-sm text-default-500">{t('teamTab.invite.desc')}</p>
                    </div>
                    <div className="team-invite-form flex flex-col gap-2 sm:flex-row">
                      <Input
                        type="email"
                        label={t('teamTab.invite.emailLabel')}
                        placeholder={t('teamTab.invite.emailPlaceholder')}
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
                        {t('teamTab.invite.send')}
                      </Button>
                    </div>
                    {availableSeats <= 0 && (
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm text-warning-600">
                          {team.pending_seat_count && team.pending_seat_count < team.seat_count
                            ? t('teamTab.invite.pendingSeatNote', { seats: t('seats.count', { count: team.pending_seat_count }) })
                            : t('teamTab.invite.noSeats')}
                        </p>
                        {canExpand && (
                          <Button size="sm" color="warning" variant="flat" isDisabled={!paymentsOpen} onPress={() => openOrder('expand')}>
                            {t('teamTab.actions.expand')}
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
                      <h2 className="font-semibold">{t('teamTab.members.title')}</h2>
                      <p className="mt-1 text-sm text-default-500">
                        {t('teamTab.members.count', { count: activeMembers.length })}{team.is_owner ? t('teamTab.members.ownerHint') : t('teamTab.members.memberHint')}
                      </p>
                    </div>
                    {team.is_owner && <Chip size="sm" variant="flat">{t('teamTab.members.seatsLeft', { count: availableSeats })}</Chip>}
                  </div>
                  <Divider />
                  {activeMembers.map((member) => (
                    <div key={member.id} className="team-row flex flex-col gap-3 border-b border-divider py-3 last:border-b-0 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="team-row-name truncate font-medium">{memberName(member)}</p>
                          <Chip size="sm" variant="flat" color={member.status === 'active' ? 'success' : 'warning'}>
                            {MEMBER_STATUS[member.status] ? t(MEMBER_STATUS[member.status]) : member.status}
                          </Chip>
                          {member.role === 'owner' && <Chip size="sm" color="primary" variant="flat">{t('teamTab.ownerBadge')}</Chip>}
                        </div>
                        <p className="mt-1 text-xs text-default-400">{t('teamTab.members.joinedAt', { date: formatDate(member.joined_at) })}</p>
                      </div>
                      {team.is_owner && team.status === 'active' && member.role !== 'owner' && (
                        <div className="team-row-actions flex flex-wrap gap-2">
                          <Button
                            size="sm"
                            variant="flat"
                            isLoading={actionId === member.id}
                            onPress={() => void memberAction(member, member.status === 'suspended' ? 'resume' : 'suspend')}
                          >
                            {member.status === 'suspended' ? t('teamTab.members.resume') : t('teamTab.members.pause')}
                          </Button>
                          <Button size="sm" color="danger" variant="flat" isDisabled={actionId === member.id} onPress={() => void memberAction(member, 'remove')}>
                            {t('teamTab.members.remove')}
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

      {team?.is_owner && team.status === 'active' && <TeamQuestions owner />}

      <Modal isOpen={orderModal.isOpen} onClose={orderModal.onClose} size="lg" placement="center" scrollBehavior="inside">
        <ModalContent>
          <ModalHeader>
            {orderAction === 'initial' ? (team?.status === 'pending' ? t('orders.regenerateOrder') : t('orders.createTeam')) : orderAction === 'renewal' ? t('teamTab.actions.renew') : orderAction === 'expand' ? t('teamTab.actions.expand') : t('teamTab.actions.change')}
          </ModalHeader>
          <ModalBody className="gap-4">
            {orderAction === 'initial' && (
              <Input
                label={t('orders.teamNameLabel')}
                value={teamName}
                onValueChange={setTeamName}
                description={t('orders.teamNameDesc')}
                maxLength={120}
              />
            )}
            <Select
              label={t('orders.planLabel')}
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
              renderValue={() => selectedPlan ? t('orders.planValue', { name: selectedPlan.package_name, duration: formatDuration('days', selectedPlan.duration) }) : ''}
            >
              {plans.map((plan) => (
                <SelectItem key={String(plan.package_id)} textValue={plan.package_name}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-medium">{plan.package_name}</p>
                      <p className="text-xs text-default-500">{t('orders.planMeta', { duration: formatDuration('days', plan.duration), min: plan.min_seats, max: plan.max_seats })}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      {plan.discount_rate < 1 && <Chip size="sm" color="success" variant="flat">{formatDiscount(plan.discount_rate)}</Chip>}
                      <p className="text-sm font-semibold">{t('orders.perPerson', { price: formatMoney(plan.discounted_unit_price) })}</p>
                    </div>
                  </div>
                </SelectItem>
              ))}
            </Select>
            {isExpansion && team && selectedPlan ? (
              <NumberInput
                label={t('orders.addSeatsLabel')}
                value={seats - team.seat_count}
                onValueChange={(value) => setSeats(Math.min(selectedPlan.max_seats, Math.max(seatFloor, team.seat_count + Math.trunc(value || 1))))}
                minValue={seatFloor - team.seat_count}
                maxValue={selectedPlan.max_seats - team.seat_count}
                step={1}
                isDisabled={creatingOrder}
                description={t('orders.addSeatsDesc')}
              />
            ) : (
              <NumberInput
                label={t('orders.seatsLabel')}
                value={seats}
                onValueChange={(value) => setSeats(Math.max(seatFloor, Math.trunc(value || 0)))}
                minValue={seatFloor}
                maxValue={orderAction === 'change' && team ? Math.min(selectedPlan?.max_seats || 200, team.seat_count) : selectedPlan?.max_seats || 200}
                step={1}
                isDisabled={creatingOrder || (orderAction === 'renewal' && team?.status === 'active')}
                description={orderAction === 'initial' ? t('orders.seatsInitialDesc', { count: seats - 1 }) : t('orders.seatsChangeDesc', { count: occupiedSeats })}
              />
            )}
            {orderAction === 'expand' ? (
              <div className="grid gap-3 rounded-lg bg-default-50 p-4 sm:grid-cols-3">
                <div><p className="text-xs text-default-500">{t('orders.expand.currentSeats')}</p><p className="mt-1 font-semibold">{t('seats.count', { count: team?.seat_count || 0 })}</p></div>
                <div><p className="text-xs text-default-500">{t('orders.expand.added')}</p><p className="mt-1 font-semibold">{t('orders.expand.addedValue', { seats: t('seats.count', { count: Math.max(0, seats - (team?.seat_count || 0)) }) })}</p></div>
                <div><p className="text-xs text-default-500">{t('orders.expand.total')}</p><p className="mt-1 font-semibold">{t('seats.count', { count: seats })}</p></div>
                <div className="sm:col-span-2"><p className="text-xs text-default-500">{t('orders.expand.cycleValidity')}</p><p className="mt-1 font-semibold">{t('orders.expand.validUntil', { date: formatDate(expansionEstimate?.cycle_expires_at || team?.expires_at) })}</p></div>
                <div><p className="text-xs text-default-500">{t('orders.expand.proratedLabel')}</p><p className="mt-1 font-semibold text-danger">{expansionEstimateLoading ? t('orders.expand.loadingQuote') : expansionEstimate ? formatMoney(expansionEstimate.base_amount) : '--'}</p></div>
              </div>
            ) : selectedPlan && quote && (
              <div className="space-y-2 rounded-xl bg-default-50 p-4 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-1"><span>{t('orders.quote.perPerson', { price: formatMoney(selectedPlan.discounted_unit_price), duration: formatDuration('days', selectedPlan.duration) })}</span>
                  {quote.saved > 0 && <span className="text-success-700">{t('orders.quote.teamDiscount', { discount: formatDiscount(selectedPlan.discount_rate) })}</span>}
                </div>
                {quote.saved > 0 && <p className="text-success-700">{t('orders.quote.saved', { count: seats, amount: formatMoney(quote.saved) })}</p>}
                <p className="flex flex-wrap items-center justify-between gap-1 border-t border-default-200 pt-2">{t('orders.quote.total', { count: seats })}<strong className="text-xl">{formatMoney(quote.total)}</strong></p>
              </div>
            )}
            {expansionEstimateError && <Alert color="warning" variant="flat" title={t('orders.expansionErrorTitle')} description={expansionEstimateError} />}
            {orderAction === 'renewal' && (
              <Alert color="primary" variant="flat" title={team?.status === 'expired' ? t('orders.renewal.expiredTitle') : t('orders.renewal.title')} description={team?.status === 'expired' ? t('orders.renewal.expiredDesc') : t('orders.renewal.desc', { from: formatDate(team?.expires_at), to: formatDate(renewalExpiry) })} />
            )}
            {orderAction === 'change' && !isChangeNoop && <p className="text-sm text-default-600">{t('orders.changeNote')}</p>}
            {orderAction === 'change' && isChangeNoop && (
              <Alert color="warning" variant="flat" title={t('orders.noop.title')} description={t('orders.noop.desc')} endContent={<Button size="sm" color="warning" variant="flat" onPress={() => openOrder('renewal')}>{t('orders.noop.switchToRenew')}</Button>} />
            )}
            <UserAgreementConsent isSelected={agreementAccepted} onValueChange={setAgreementAccepted} />
          </ModalBody>
          <ModalFooter>
            <Button variant="light" onPress={orderModal.onClose}>{t('teamTab.actions.cancel')}</Button>
            <Button color="primary" isLoading={creatingOrder} isDisabled={!selectedPlan || isChangeNoop || (isExpansion && !expansionReady) || (isAgreementRequired && !agreementAccepted)} onPress={() => void createOrder()}>
              {isExpansion ? t('orders.submit.expand') : orderAction === 'renewal' ? t('orders.submit.renew') : orderAction === 'initial' ? t('orders.submit.initial') : t('orders.submit.default')}
            </Button>
          </ModalFooter>
        </ModalContent>
      </Modal>

      <Modal isOpen={cancelModal.isOpen} onClose={cancelModal.onClose} size="sm" placement="center">
        <ModalContent>
          <ModalHeader>{t('teamTab.cancelModal.title')}</ModalHeader>
          <ModalBody>
            <p className="text-sm leading-6 text-default-600">{t('teamTab.cancelModal.desc')}</p>
          </ModalBody>
          <ModalFooter>
            <Button variant="light" onPress={cancelModal.onClose}>{t('teamTab.cancelModal.back')}</Button>
            <Button color="danger" isLoading={cancellingTeam} onPress={() => void cancelPendingTeam()}>{t('teamTab.cancelModal.confirm')}</Button>
          </ModalFooter>
        </ModalContent>
      </Modal>

      <Modal isOpen={exitModal.isOpen} onClose={exitModal.onClose} size="sm" placement="center">
        <ModalContent>
          <ModalHeader>{isOwnerDisband ? t('teamTab.actions.disband') : t('teamTab.actions.leave')}</ModalHeader>
          <ModalBody>
            {isOwnerDisband ? (
              <p className="text-sm leading-6 text-default-600">
                {t('teamTab.exitModal.disbandDesc', { team: team?.team_name })}
              </p>
            ) : (
              <p className="text-sm leading-6 text-default-600">
                {t('teamTab.exitModal.leaveDesc', { team: team?.team_name })}
              </p>
            )}
          </ModalBody>
          <ModalFooter>
            <Button variant="light" onPress={exitModal.onClose}>{t('teamTab.actions.cancel')}</Button>
            <Button color="danger" isLoading={exiting} onPress={() => void exitTeam()}>
              {isOwnerDisband ? t('teamTab.exitModal.confirmDisband') : t('teamTab.exitModal.confirmLeave')}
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
