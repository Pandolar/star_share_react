import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { getCookie } from '../../../utils/cookies';
import i18n from '../../../i18n';
import { formatDateTime, formatDiscount, formatDuration, formatMoney } from '../../../i18n/format';
import TeamQuestions from './team/TeamQuestions';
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
  FieldLabel,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Separator,
  getPackageTierTone,
} from '../../../admin/ui';
import { ListSectionSkeleton } from '../components/UserLoadingSkeleton';
import { UserTabShell } from '../components/UserTabHeader';
import { readUserCache, writeUserCache } from '../stores/useUserCenterCache';
import {
  CalendarDays,
  Check,
  Crown,
  MailPlus,
  Minus,
  Plus,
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

const TEAM_STATUS: Record<string, { labelKey: string; tone: 'success' | 'warning' | 'danger' | 'neutral' }> = {
  active: { labelKey: 'teamTab.status.active', tone: 'success' },
  pending: { labelKey: 'teamTab.status.pending', tone: 'warning' },
  expired: { labelKey: 'teamTab.status.expired', tone: 'danger' },
  cancelled: { labelKey: 'teamTab.status.cancelled', tone: 'neutral' },
};

const MEMBER_STATUS: Record<string, string> = {
  active: 'teamTab.memberStatus.active',
  suspended: 'teamTab.memberStatus.suspended',
};

interface SeatStepperInputProps {
  id: string;
  label: string;
  description?: string;
  value: number;
  min: number;
  max: number;
  disabled?: boolean;
  onChange: (next: number) => void;
}

const SeatStepperInput: React.FC<SeatStepperInputProps> = ({
  id,
  label,
  description,
  value,
  min,
  max,
  disabled,
  onChange,
}) => {
  const [draft, setDraft] = useState(String(value));

  useEffect(() => {
    setDraft(String(value));
  }, [value]);

  const commit = (raw: string) => {
    const parsed = parseInt(raw, 10);
    const clamped = Number.isFinite(parsed) ? Math.min(max, Math.max(min, parsed)) : min;
    onChange(clamped);
    setDraft(String(clamped));
  };

  return (
    <div>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <div className="flex items-center gap-2">
        <Button
          size="icon"
          variant="outline"
          disabled={disabled || value <= min}
          onClick={() => {
            const next = Math.max(min, value - 1);
            onChange(next);
            setDraft(String(next));
          }}
          aria-label="减少"
        >
          <Minus className="h-4 w-4" />
        </Button>
        <Input
          id={id}
          type="number"
          inputMode="numeric"
          min={min}
          max={max}
          step={1}
          value={draft}
          disabled={disabled}
          onChange={(e) => {
            const raw = e.target.value;
            setDraft(raw);
            if (/^\d+$/.test(raw.trim())) {
              const parsed = parseInt(raw.trim(), 10);
              if (parsed >= min && parsed <= max) onChange(parsed);
            }
          }}
          onBlur={() => commit(draft)}
          className="text-center font-semibold"
        />
        <Button
          size="icon"
          variant="outline"
          disabled={disabled || value >= max}
          onClick={() => {
            const next = Math.min(max, value + 1);
            onChange(next);
            setDraft(String(next));
          }}
          aria-label="增加"
        >
          <Plus className="h-4 w-4" />
        </Button>
      </div>
      {description && <p className="mt-1.5 text-xs text-[var(--a-fg-muted)]">{description}</p>}
    </div>
  );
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
    <div className="team-row flex flex-col gap-3 border-b border-[var(--a-border)] py-3 last:border-b-0 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <p className="team-row-name truncate font-medium text-[var(--a-fg)]">
          {invitation.team_name || t('teamTab.invite.defaultTeamName')}
        </p>
        <p className="team-row-name mt-1 truncate text-sm text-[var(--a-fg-muted)]">
          {owner
            ? t('teamTab.invite.invited', { name: invitation.invitee_name || t('teamTab.userFallback', { id: invitation.invitee_user_id }) })
            : t('teamTab.invite.from', { name: invitation.inviter_name || t('teamTab.userFallback', { id: invitation.inviter_user_id }) })}
        </p>
        <p className="mt-1 text-xs text-[var(--a-fg-subtle)]">{t('teamTab.invite.expires', { date: formatDate(invitation.expires_at) })}</p>
      </div>
      {owner ? (
        <Button
          size="sm"
          variant="dangerSoft"
          loading={actionId === invitation.id}
          onClick={() => onAction(invitation, 'revoke')}
        >
          {t('teamTab.invite.revoke')}
        </Button>
      ) : (
        <div className="team-row-actions flex gap-2">
          <Button
            size="sm"
            variant="secondary"
            disabled={actionId === invitation.id}
            onClick={() => onAction(invitation, 'reject')}
          >
            <X className="h-4 w-4" />
            {t('teamTab.invite.reject')}
          </Button>
          <Button
            size="sm"
            variant="primary"
            loading={actionId === invitation.id}
            onClick={() => onAction(invitation, 'accept')}
          >
            {actionId !== invitation.id && <Check className="h-4 w-4" />}
            {t('teamTab.invite.accept')}
          </Button>
        </div>
      )}
    </div>
  );
};

export const TeamTab: React.FC = () => {
  const { t } = useTranslation('user-team');
  const cachedTeam = readUserCache('team');
  const [overview, setOverview] = useState<TeamOverview | null>(() => cachedTeam ?? null);
  const [loading, setLoading] = useState(() => !cachedTeam);
  const hasTeamRef = React.useRef(Boolean(cachedTeam));
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const navigate = useNavigate();
  const [teamName, setTeamName] = useState(() => cachedTeam?.team?.team_name ?? '');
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
  const [checkout, setCheckout] = useState<TeamCheckout | null>(() => cachedTeam?.pending_checkout ?? null);
  const [paymentOpen, setPaymentOpen] = useState(false);
  const paymentCheckoutRef = React.useRef({ id: checkout?.checkout_id, open: paymentOpen });
  paymentCheckoutRef.current = { id: checkout?.checkout_id, open: paymentOpen };
  const [orderModalOpen, setOrderModalOpen] = useState(false);
  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [exitModalOpen, setExitModalOpen] = useState(false);
  const [cancellingTeam, setCancellingTeam] = useState(false);
  const [exiting, setExiting] = useState(false);
  const [agreementAccepted, setAgreementAccepted] = useState(true);
  const { isRequired: isAgreementRequired } = useUserAgreementRequirement();
  const { payment_methods: paymentMethods, isAgentStorefront } = useWhiteLabel();
  const isMobileDevice = useIsMobile();

  const loadOverview = useCallback(async (background = false): Promise<TeamOverview | null> => {
    if (background) setRefreshing(true);
    else if (!hasTeamRef.current) setLoading(true);
    try {
      const response = await teamUserApi.getTeam();
      if (response.code !== 20000 || !response.data) {
        throw new Error(response.msg || i18n.t('user-team:teamTab.errors.loadTeam'));
      }
      hasTeamRef.current = true;
      setOverview(response.data);
      setCheckout(response.data.pending_checkout || null);
      writeUserCache('team', response.data);
      setError('');
      if (response.data.team) {
        setTeamName(response.data.team.team_name);
      } else {
        const accountEmail = response.data.current_user?.email?.trim();
        if (accountEmail) setTeamName((current) => current || i18n.t('user-team:teamTab.defaultTeamName', { email: accountEmail }));
      }
      return response.data;
    } catch (requestError) {
      if (!hasTeamRef.current) {
        const message = requestError instanceof Error ? requestError.message : i18n.t('user-team:teamTab.errors.loadTeam');
        setError(message);
      }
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
    setOrderModalOpen(true);
  };

  useEffect(() => {
    if (!orderModalOpen || orderAction !== 'expand' || !selectedPlan || !team) return;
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
  }, [orderAction, orderModalOpen, selectedPlan, seats, team]);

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
      setCancelModalOpen(false);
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
      setOrderModalOpen(false);
      setPaymentOpen(true);
      await loadOverview(true);
    } catch (requestError) {
      const message = requestError instanceof Error ? requestError.message : t('teamTab.errors.createOrder');
      if (message === '请求超时') {
        const latest = await loadOverview(true);
        if (latest?.pending_checkout?.recoverable) {
          setCheckout(latest.pending_checkout);
          setOrderModalOpen(false);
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
      setExitModalOpen(false);
      await loadOverview(true);
    } catch (requestError) {
      toast.error(requestError instanceof Error ? requestError.message : t('teamTab.errors.actionFailed'));
    } finally {
      setExiting(false);
    }
  };

  if (loading) {
    return (
      <UserTabShell icon={<UsersRound />} title={t('teamTab.heading')} subtitle={t('teamTab.subtitle')}>
        <ListSectionSkeleton rows={4} showKpis label={t('teamTab.loading')} />
      </UserTabShell>
    );
  }

  if (error && !overview) {
    return (
      <UserTabShell icon={<UsersRound />} title={t('teamTab.heading')} subtitle={t('teamTab.subtitle')}>
        <Card>
          <CardContent className="flex flex-col items-center gap-4 py-12 text-center">
            <Alert tone="danger" title={t('teamTab.loadFailedTitle')} className="max-w-xl text-left">
              {error}
            </Alert>
            <Button variant="primary" onClick={() => void loadOverview()}>
              <RefreshCw className="h-4 w-4" />
              {t('teamTab.reload')}
            </Button>
          </CardContent>
        </Card>
      </UserTabShell>
    );
  }

  const statusMeta = TEAM_STATUS[team?.status || ''];
  const status = statusMeta
    ? { label: t(statusMeta.labelKey), tone: statusMeta.tone }
    : { label: team?.status || t('teamTab.status.unknown'), tone: 'neutral' as const };
  const canCreate = !team && overview?.plan_config.enabled && plans.length > 0;
  const paymentsOpen = paymentMethods.length > 0;
  const pendingCheckout = overview?.pending_checkout;
  const isOwnerDisband = Boolean(team?.is_owner);

  const suspended = activeMembers.some(member => String(member.user_id) === getCookie('xuserid') && member.status === 'suspended');
  const exampleSize = plans.length ? Math.max(plans[0].min_seats, Math.min(5, plans[0].max_seats)) : 5;
  const pendingInvitations = (incoming.length > 0 || outgoing.length > 0) && (
    <Card className="community-card">
      <CardContent className="community-card-body team-list-body space-y-4 p-5 sm:p-6">
        <div>
          <h2 className="font-semibold text-[var(--a-fg)]">{t('teamTab.pendingInvites.title')}</h2>
          <p className="mt-1 text-sm text-[var(--a-fg-muted)]">
            {incoming.length ? t('teamTab.pendingInvites.incomingNote') : t('teamTab.pendingInvites.outgoingNote')}
          </p>
        </div>
        <Separator />
        <div>
          {incoming.map((invitation) => (
            <InviteRow key={`incoming-${invitation.id}`} invitation={invitation} actionId={actionId} onAction={invitationAction} />
          ))}
          {outgoing.map((invitation) => (
            <InviteRow key={`outgoing-${invitation.id}`} invitation={invitation} owner actionId={actionId} onAction={invitationAction} />
          ))}
        </div>
      </CardContent>
    </Card>
  );

  return (
    <UserTabShell
      icon={<UsersRound />}
      title={t('teamTab.heading')}
      subtitle={t('teamTab.subtitle')}
      badge={team ? <Badge tone={status.tone}>{status.label}</Badge> : undefined}
      actions={
        <Button
          size="sm"
          variant="secondary"
          aria-label={t('teamTab.refresh')}
          loading={refreshing}
          onClick={() => void loadOverview(true)}
        >
          {!refreshing && <RefreshCw className="h-4 w-4" />}
          <span>{t('teamTab.refresh')}</span>
        </Button>
      }
      mobileClassName="community-stack"
      mobileHeader={
        <div className="team-toolbar flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          {team && <Badge tone={status.tone}>{status.label}</Badge>}
          <Button
            size="icon"
            variant="ghost"
            className="community-touch team-refresh"
            aria-label={t('teamTab.refresh')}
            title={t('teamTab.refresh')}
            loading={refreshing}
            onClick={() => void loadOverview(true)}
          >
            {!refreshing && <RefreshCw className="h-4 w-4" />}
          </Button>
          {!paymentsOpen && (
            <Alert className="team-payment-notice" tone="warning" title={t('teamTab.paymentsClosedTitle')}>
              {t('teamTab.paymentsClosedDesc')}
            </Alert>
          )}
        </div>
      }
    >
      {!isMobileDevice && !paymentsOpen && (
        <Alert tone="warning" title={t('teamTab.paymentsClosedTitle')}>
          {t('teamTab.paymentsClosedDesc')}
        </Alert>
      )}

      {!team && pendingInvitations}

      {!team ? (
        <>
          <Card className="community-card border-[var(--a-primary-soft-border)] bg-[var(--a-primary-soft)]">
            <CardContent className="community-card-body space-y-4 p-5">
              <div>
                <h2 className="text-lg font-semibold text-[var(--a-fg)]">{t('teamTab.intro.title')}</h2>
                <p className="mt-1 text-sm leading-6 text-[var(--a-fg-muted)]">{t('teamTab.intro.desc')}</p>
              </div>
              <dl className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                {[
                  [t('teamTab.intro.accountsTitle'), t('teamTab.intro.accountsDesc')],
                  [t('teamTab.intro.quotaTitle'), t('teamTab.intro.quotaDesc')],
                  [t('teamTab.intro.chatTitle'), t('teamTab.intro.chatDesc')],
                  [t('teamTab.intro.replaceTitle'), t('teamTab.intro.replaceDesc')],
                ].map(([title, text]) => (
                  <div key={title}>
                    <dt className="font-semibold text-[var(--a-primary-text)]">{title}</dt>
                    <dd className="mt-1 text-sm text-[var(--a-fg-muted)]">{text}</dd>
                  </div>
                ))}
              </dl>
              <p className="rounded-xl border border-[var(--a-border)] bg-[var(--a-surface)] p-3 text-sm leading-6 text-[var(--a-fg)]">
                {t('teamTab.intro.example', { seats: exampleSize, invitees: exampleSize - 1 })}
              </p>
              <p className="text-sm text-[var(--a-fg-muted)]">{t('teamTab.intro.personalPlanNote')}</p>
              {canCreate ? (
                <Button
                  className="community-touch w-full sm:w-auto"
                  variant="primary"
                  size="md"
                  disabled={!paymentsOpen}
                  onClick={() => openOrder('initial')}
                >
                  <Crown className="h-4 w-4" />
                  {t('teamTab.intro.chooseSeats')}
                </Button>
              ) : (
                <Badge tone="neutral">{t('teamTab.intro.createClosed')}</Badge>
              )}
            </CardContent>
          </Card>
          <TeamQuestions />
        </>
      ) : (
        <>
          {team.status === 'pending' && (
            <Alert tone="warning" title={t('teamTab.pending.title')}>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <span>
                  {pendingCheckout?.recoverable
                    ? t('teamTab.pending.recoverableDesc')
                    : t('teamTab.pending.missingDesc')}
                </span>
                {team.is_owner && (
                  <div className="flex flex-wrap justify-end gap-2">
                    <Button size="xs" variant="ghost" onClick={() => setCancelModalOpen(true)}>
                      {t('teamTab.actions.cancelCreate')}
                    </Button>
                    <Button size="xs" variant="warningSoft" disabled={!paymentsOpen} onClick={replacePendingOrder}>
                      {t('teamTab.actions.replaceOrder')}
                    </Button>
                    {pendingCheckout?.recoverable && (
                      <Button size="xs" variant="primary" onClick={continuePayment}>
                        {t('teamTab.actions.continuePay')}
                      </Button>
                    )}
                  </div>
                )}
              </div>
            </Alert>
          )}

          {team.status !== 'pending' && pendingCheckout && (
            <Alert
              tone="warning"
              title={t('teamTab.pendingCheckout.title', {
                action: t(
                  `teamTab.pendingCheckout.action.${
                    pendingCheckout.action === 'expand'
                      ? 'expand'
                      : pendingCheckout.action === 'change'
                        ? 'change'
                        : pendingCheckout.action === 'renewal'
                          ? 'renewal'
                          : 'initial'
                  }`,
                ),
              })}
            >
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <span>
                  {t('teamTab.pendingCheckout.desc', {
                    package: pendingCheckout.package_name || t('teamTab.planFallback', { id: pendingCheckout.package_id }),
                    seats: pendingCheckout.old_seat_count && pendingCheckout.added_seats
                      ? t('teamTab.pendingCheckout.seatBreakdown', {
                          old: pendingCheckout.old_seat_count,
                          added: pendingCheckout.added_seats,
                          seats: t('seats.count', { count: pendingCheckout.seat_count }),
                        })
                      : t('seats.count', { count: pendingCheckout.seat_count }),
                    amount: pendingCheckout.payable_amount ? formatMoney(pendingCheckout.payable_amount) : '--',
                  })}
                </span>
                <Button
                  size="xs"
                  variant="warningSoft"
                  className="self-start sm:self-center"
                  disabled={!paymentsOpen && !pendingCheckout.recoverable}
                  onClick={continuePayment}
                >
                  {pendingCheckout.recoverable ? t('teamTab.actions.continuePay') : t('teamTab.actions.regenerate')}
                </Button>
              </div>
            </Alert>
          )}

          {team.status === 'expired' && (
            <Alert tone="danger" title={t('teamTab.expired.title')}>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <span>{team.is_owner ? t('teamTab.expired.ownerDesc') : t('teamTab.expired.memberDesc')}</span>
                <Button
                  size="xs"
                  variant="dangerSoft"
                  className="self-start sm:self-center"
                  onClick={() => setExitModalOpen(true)}
                >
                  {team.is_owner ? t('teamTab.actions.disband') : t('teamTab.actions.leave')}
                </Button>
              </div>
            </Alert>
          )}

          <Card className="community-card">
            <CardContent className="community-card-body space-y-5 p-5 sm:p-6">
              <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="team-name text-xl font-bold text-[var(--a-fg)]">{team.team_name}</h2>
                    {team.is_owner && <Badge tone="primary">{t('teamTab.ownerBadge')}</Badge>}
                  </div>
                  {team.status === 'active' && (
                    <p className="mt-1 text-sm text-[var(--a-fg-muted)]">
                      {team.is_owner
                        ? t('teamTab.teamInfo.inviteSummary', { count: availableSeats, pending: outgoing.length })
                        : suspended ? t('teamTab.teamInfo.suspended') : t('teamTab.teamInfo.member')}
                    </p>
                  )}
                </div>
                <div className="team-overview-actions flex flex-wrap gap-2">
                  {team.is_owner ? (
                    <>
                      {canExpand && (
                        <Button
                          size="sm"
                          variant="secondary"
                          className="border-[var(--a-primary-soft-border)] bg-[var(--a-primary-soft)] text-[var(--a-primary-text)]"
                          disabled={!paymentsOpen}
                          onClick={() => openOrder('expand')}
                        >
                          <UsersRound className="h-4 w-4" />
                          {t('teamTab.actions.expand')}
                        </Button>
                      )}
                      {team.status === 'active' && !team.pending_package_id && (
                        <Button size="sm" variant="secondary" disabled={!paymentsOpen} onClick={() => openOrder('change')}>
                          <Settings2 className="h-4 w-4" />
                          {t('teamTab.actions.change')}
                        </Button>
                      )}
                      {(team.status === 'active' || team.status === 'expired') && (
                        <Button size="sm" variant="primary" disabled={!paymentsOpen} onClick={() => openOrder('renewal')}>
                          <CalendarDays className="h-4 w-4" />
                          {t('teamTab.actions.renew')}
                        </Button>
                      )}
                    </>
                  ) : team.status === 'active' ? (
                    <Button size="sm" variant="dangerSoft" onClick={() => setExitModalOpen(true)}>
                      <UserMinus className="h-4 w-4" />
                      {t('teamTab.actions.leave')}
                    </Button>
                  ) : null}
                  {!team.is_owner && team.status === 'active' && !suspended && (
                    <>
                      <Button size="sm" variant="primary" onClick={() => navigate('/jumpns')}>
                        {isAgentStorefront ? t('teamTab.actions.enterService') : t('teamTab.actions.enterChat')}
                      </Button>
                      <Button size="sm" variant="secondary" onClick={() => navigate(isMobileDevice ? '?tab=usage' : '?tab=profile')}>
                        {t('teamTab.actions.viewQuota')}
                      </Button>
                    </>
                  )}
                </div>
              </div>

              <Separator />

              <div className="team-facts grid gap-4 sm:grid-cols-3">
                <div>
                  <p className="text-xs text-[var(--a-fg-muted)]">{t('teamTab.facts.currentPlan')}</p>
                  <p className="mt-1 font-semibold text-[var(--a-fg)]">
                    {team.package_name || t('teamTab.planFallback', { id: team.package_id })}
                  </p>
                  {team.package_level && (
                    <div className="mt-1.5">
                      <Badge tone={getPackageTierTone(team.package_level)}>{team.package_level}</Badge>
                    </div>
                  )}
                </div>
                <div>
                  <p className="text-xs text-[var(--a-fg-muted)]">
                    {team.is_owner ? t('teamTab.facts.usedSeats') : t('teamTab.facts.members')}
                  </p>
                  <p className="mt-1 font-semibold text-[var(--a-fg)]">
                    {t('teamTab.facts.seatUsage', { used: team.is_owner ? occupiedSeats : activeMembers.length, total: team.seat_count })}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[var(--a-fg-muted)]">{t('teamTab.facts.expiresAt')}</p>
                  <p className="mt-1 font-semibold text-[var(--a-fg)]">{formatDate(team.expires_at)}</p>
                </div>
              </div>

              {team.pending_package_id && (
                <Alert tone="info" title={t('teamTab.pendingChange.title')}>
                  {t('teamTab.pendingChange.desc', {
                    package: team.pending_package_name || t('teamTab.planFallback', { id: team.pending_package_id }),
                    seats: t('seats.count', { count: team.pending_seat_count || team.seat_count }),
                    date: formatDate(team.pending_effective_at),
                  })}
                </Alert>
              )}
            </CardContent>
          </Card>

          {pendingInvitations}

          {(team.status === 'active' || team.status === 'expired') && (
            <>
              {team.is_owner && team.status === 'active' && (
                <Card className="community-card">
                  <CardContent className="community-card-body space-y-4 p-5 sm:p-6">
                    <div>
                      <h2 className="font-semibold text-[var(--a-fg)]">{t('teamTab.invite.title')}</h2>
                      <p className="mt-1 text-sm text-[var(--a-fg-muted)]">{t('teamTab.invite.desc')}</p>
                    </div>
                    <div className="team-invite-form flex flex-col gap-2.5 sm:flex-row sm:items-end">
                      <div className="team-email flex-1">
                        <FieldLabel htmlFor="team-invite-email">{t('teamTab.invite.emailLabel')}</FieldLabel>
                        <Input
                          id="team-invite-email"
                          type="email"
                          placeholder={t('teamTab.invite.emailPlaceholder')}
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          onKeyDown={(event) => event.key === 'Enter' && void sendInvite()}
                          startIcon={<MailPlus className="h-4 w-4" />}
                          className="h-10"
                        />
                      </div>
                      <Button
                        variant="primary"
                        className="community-touch team-send h-10 sm:self-end"
                        loading={inviting}
                        disabled={availableSeats <= 0}
                        onClick={() => void sendInvite()}
                      >
                        {t('teamTab.invite.send')}
                      </Button>
                    </div>
                    {availableSeats <= 0 && (
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm text-[var(--a-warning)]">
                          {team.pending_seat_count && team.pending_seat_count < team.seat_count
                            ? t('teamTab.invite.pendingSeatNote', { seats: t('seats.count', { count: team.pending_seat_count }) })
                            : t('teamTab.invite.noSeats')}
                        </p>
                        {canExpand && (
                          <Button size="xs" variant="warningSoft" disabled={!paymentsOpen} onClick={() => openOrder('expand')}>
                            {t('teamTab.actions.expand')}
                          </Button>
                        )}
                      </div>
                    )}
                  </CardContent>
                </Card>
              )}

              <Card className="community-card">
                <CardContent className="community-card-body team-list-body space-y-3 p-5 sm:p-6">
                  <div className="team-members-heading flex items-center justify-between gap-2">
                    <div>
                      <h2 className="font-semibold text-[var(--a-fg)]">{t('teamTab.members.title')}</h2>
                      <p className="mt-1 text-sm text-[var(--a-fg-muted)]">
                        {t('teamTab.members.count', { count: activeMembers.length })}
                        {team.is_owner ? t('teamTab.members.ownerHint') : t('teamTab.members.memberHint')}
                      </p>
                    </div>
                    {team.is_owner && <Badge tone="neutral">{t('teamTab.members.seatsLeft', { count: availableSeats })}</Badge>}
                  </div>
                  <Separator />
                  <div>
                    {activeMembers.map((member) => (
                      <div
                        key={member.id}
                        className="team-row flex flex-col gap-3 border-b border-[var(--a-border)] py-3 last:border-b-0 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="team-row-name truncate font-medium text-[var(--a-fg)]">{memberName(member)}</p>
                            <Badge tone={member.status === 'active' ? 'success' : 'warning'}>
                              {MEMBER_STATUS[member.status] ? t(MEMBER_STATUS[member.status]) : member.status}
                            </Badge>
                            {member.role === 'owner' && <Badge tone="primary">{t('teamTab.ownerBadge')}</Badge>}
                          </div>
                          <p className="mt-1 text-xs text-[var(--a-fg-subtle)]">
                            {t('teamTab.members.joinedAt', { date: formatDate(member.joined_at) })}
                          </p>
                        </div>
                        {team.is_owner && team.status === 'active' && member.role !== 'owner' && (
                          <div className="team-row-actions flex flex-wrap gap-2">
                            <Button
                              size="sm"
                              variant="secondary"
                              loading={actionId === member.id}
                              onClick={() => void memberAction(member, member.status === 'suspended' ? 'resume' : 'suspend')}
                            >
                              {member.status === 'suspended' ? t('teamTab.members.resume') : t('teamTab.members.pause')}
                            </Button>
                            <Button
                              size="sm"
                              variant="dangerSoft"
                              disabled={actionId === member.id}
                              onClick={() => void memberAction(member, 'remove')}
                            >
                              {t('teamTab.members.remove')}
                            </Button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            </>
          )}
        </>
      )}

      {team?.is_owner && team.status === 'active' && <TeamQuestions owner />}

      <Dialog open={orderModalOpen} onOpenChange={setOrderModalOpen}>
        <DialogContent size="lg" className="max-h-[90vh]">
          <DialogHeader>
            <DialogTitle>
              {orderAction === 'initial'
                ? (team?.status === 'pending' ? t('orders.regenerateOrder') : t('orders.createTeam'))
                : orderAction === 'renewal'
                  ? t('teamTab.actions.renew')
                  : orderAction === 'expand'
                    ? t('teamTab.actions.expand')
                    : t('teamTab.actions.change')}
            </DialogTitle>
          </DialogHeader>
          <DialogBody className="space-y-4">
            {orderAction === 'initial' && (
              <div>
                <FieldLabel htmlFor="team-order-name">{t('orders.teamNameLabel')}</FieldLabel>
                <Input
                  id="team-order-name"
                  value={teamName}
                  onChange={(e) => setTeamName(e.target.value)}
                  maxLength={120}
                />
                <p className="mt-1.5 text-xs text-[var(--a-fg-muted)]">{t('orders.teamNameDesc')}</p>
              </div>
            )}
            <div>
              <FieldLabel>{t('orders.planLabel')}</FieldLabel>
              <Select
                value={planId}
                disabled={orderAction === 'expand' || (orderAction === 'renewal' && team?.status === 'active')}
                onValueChange={(nextId) => {
                  setPlanId(nextId);
                  const plan = plans.find((item) => String(item.package_id) === nextId);
                  if (plan) {
                    setSeats((current) => Math.max(
                      Math.max(plan.min_seats, orderAction === 'change' ? occupiedSeats : 0, orderAction === 'expand' ? (team?.seat_count || 0) + 1 : 0),
                      Math.min(plan.max_seats, current),
                    ));
                  }
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder={t('orders.planLabel')}>
                    {selectedPlan ? t('orders.planValue', { name: selectedPlan.package_name, duration: formatDuration('days', selectedPlan.duration) }) : ''}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {plans.map((plan) => (
                    <SelectItem key={String(plan.package_id)} value={String(plan.package_id)}>
                      <div className="flex w-full flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="font-medium text-[var(--a-fg)]">{plan.package_name}</p>
                          <p className="text-xs text-[var(--a-fg-muted)]">
                            {t('orders.planMeta', { duration: formatDuration('days', plan.duration), min: plan.min_seats, max: plan.max_seats })}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          {plan.discount_rate < 1 && <Badge tone="success">{formatDiscount(plan.discount_rate)}</Badge>}
                          <p className="text-sm font-semibold text-[var(--a-fg)]">
                            {t('orders.perPerson', { price: formatMoney(plan.discounted_unit_price) })}
                          </p>
                        </div>
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {isExpansion && team && selectedPlan ? (
              <SeatStepperInput
                id="team-add-seats-input"
                label={t('orders.addSeatsLabel')}
                value={seats - team.seat_count}
                min={seatFloor - team.seat_count}
                max={selectedPlan.max_seats - team.seat_count}
                disabled={creatingOrder}
                onChange={(value) => setSeats(Math.min(selectedPlan.max_seats, Math.max(seatFloor, team.seat_count + Math.trunc(value || 1))))}
                description={t('orders.addSeatsDesc')}
              />
            ) : (
              <SeatStepperInput
                id="team-seats-input"
                label={t('orders.seatsLabel')}
                value={seats}
                min={seatFloor}
                max={orderAction === 'change' && team ? Math.min(selectedPlan?.max_seats || 200, team.seat_count) : selectedPlan?.max_seats || 200}
                disabled={creatingOrder || (orderAction === 'renewal' && team?.status === 'active')}
                onChange={(value) => setSeats(Math.max(seatFloor, Math.trunc(value || 0)))}
                description={
                  orderAction === 'initial'
                    ? t('orders.seatsInitialDesc', { count: seats - 1 })
                    : t('orders.seatsChangeDesc', { count: occupiedSeats })
                }
              />
            )}
            {orderAction === 'expand' ? (
              <div className="grid gap-3 rounded-xl border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-4 sm:grid-cols-3">
                <div>
                  <p className="text-xs text-[var(--a-fg-muted)]">{t('orders.expand.currentSeats')}</p>
                  <p className="mt-1 font-semibold text-[var(--a-fg)]">{t('seats.count', { count: team?.seat_count || 0 })}</p>
                </div>
                <div>
                  <p className="text-xs text-[var(--a-fg-muted)]">{t('orders.expand.added')}</p>
                  <p className="mt-1 font-semibold text-[var(--a-fg)]">
                    {t('orders.expand.addedValue', { seats: t('seats.count', { count: Math.max(0, seats - (team?.seat_count || 0)) }) })}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[var(--a-fg-muted)]">{t('orders.expand.total')}</p>
                  <p className="mt-1 font-semibold text-[var(--a-fg)]">{t('seats.count', { count: seats })}</p>
                </div>
                <div className="sm:col-span-2">
                  <p className="text-xs text-[var(--a-fg-muted)]">{t('orders.expand.cycleValidity')}</p>
                  <p className="mt-1 font-semibold text-[var(--a-fg)]">
                    {t('orders.expand.validUntil', { date: formatDate(expansionEstimate?.cycle_expires_at || team?.expires_at) })}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[var(--a-fg-muted)]">{t('orders.expand.proratedLabel')}</p>
                  <p className="mt-1 font-semibold text-[var(--a-danger)]">
                    {expansionEstimateLoading ? t('orders.expand.loadingQuote') : expansionEstimate ? formatMoney(expansionEstimate.base_amount) : '--'}
                  </p>
                </div>
              </div>
            ) : selectedPlan && quote && (
              <div className="space-y-2 rounded-xl border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-4 text-sm text-[var(--a-fg)]">
                <div className="flex flex-wrap items-center justify-between gap-1">
                  <span>{t('orders.quote.perPerson', { price: formatMoney(selectedPlan.discounted_unit_price), duration: formatDuration('days', selectedPlan.duration) })}</span>
                  {quote.saved > 0 && (
                    <span className="text-[var(--a-success)]">{t('orders.quote.teamDiscount', { discount: formatDiscount(selectedPlan.discount_rate) })}</span>
                  )}
                </div>
                {quote.saved > 0 && (
                  <p className="text-[var(--a-success)]">{t('orders.quote.saved', { count: seats, amount: formatMoney(quote.saved) })}</p>
                )}
                <p className="flex flex-wrap items-center justify-between gap-1 border-t border-[var(--a-border)] pt-2">
                  {t('orders.quote.total', { count: seats })}
                  <strong className="text-xl text-[var(--a-fg)]">{formatMoney(quote.total)}</strong>
                </p>
              </div>
            )}
            {expansionEstimateError && (
              <Alert tone="warning" title={t('orders.expansionErrorTitle')}>
                {expansionEstimateError}
              </Alert>
            )}
            {orderAction === 'renewal' && (
              <Alert
                tone="info"
                title={team?.status === 'expired' ? t('orders.renewal.expiredTitle') : t('orders.renewal.title')}
              >
                {team?.status === 'expired'
                  ? t('orders.renewal.expiredDesc')
                  : t('orders.renewal.desc', { from: formatDate(team?.expires_at), to: formatDate(renewalExpiry) })}
              </Alert>
            )}
            {orderAction === 'change' && !isChangeNoop && (
              <p className="text-sm text-[var(--a-fg-muted)]">{t('orders.changeNote')}</p>
            )}
            {orderAction === 'change' && isChangeNoop && (
              <Alert tone="warning" title={t('orders.noop.title')}>
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <span>{t('orders.noop.desc')}</span>
                  <Button size="xs" variant="warningSoft" className="self-start sm:self-center" onClick={() => openOrder('renewal')}>
                    {t('orders.noop.switchToRenew')}
                  </Button>
                </div>
              </Alert>
            )}
            <UserAgreementConsent isSelected={agreementAccepted} onValueChange={setAgreementAccepted} />
          </DialogBody>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOrderModalOpen(false)}>{t('teamTab.actions.cancel')}</Button>
            <Button
              variant="primary"
              loading={creatingOrder}
              disabled={!selectedPlan || isChangeNoop || (isExpansion && !expansionReady) || (isAgreementRequired && !agreementAccepted)}
              onClick={() => void createOrder()}
            >
              {isExpansion
                ? t('orders.submit.expand')
                : orderAction === 'renewal'
                  ? t('orders.submit.renew')
                  : orderAction === 'initial'
                    ? t('orders.submit.initial')
                    : t('orders.submit.default')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={cancelModalOpen} onOpenChange={setCancelModalOpen}>
        <DialogContent size="sm">
          <DialogHeader>
            <DialogTitle>{t('teamTab.cancelModal.title')}</DialogTitle>
          </DialogHeader>
          <DialogBody>
            <p className="text-sm leading-6 text-[var(--a-fg-muted)]">{t('teamTab.cancelModal.desc')}</p>
          </DialogBody>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setCancelModalOpen(false)}>{t('teamTab.cancelModal.back')}</Button>
            <Button variant="danger" loading={cancellingTeam} onClick={() => void cancelPendingTeam()}>
              {t('teamTab.cancelModal.confirm')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={exitModalOpen} onOpenChange={setExitModalOpen}>
        <DialogContent size="sm">
          <DialogHeader>
            <DialogTitle>{isOwnerDisband ? t('teamTab.actions.disband') : t('teamTab.actions.leave')}</DialogTitle>
          </DialogHeader>
          <DialogBody>
            {isOwnerDisband ? (
              <p className="text-sm leading-6 text-[var(--a-fg-muted)]">
                {t('teamTab.exitModal.disbandDesc', { team: team?.team_name })}
              </p>
            ) : (
              <p className="text-sm leading-6 text-[var(--a-fg-muted)]">
                {t('teamTab.exitModal.leaveDesc', { team: team?.team_name })}
              </p>
            )}
          </DialogBody>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setExitModalOpen(false)}>{t('teamTab.actions.cancel')}</Button>
            <Button variant="danger" loading={exiting} onClick={() => void exitTeam()}>
              {isOwnerDisband ? t('teamTab.exitModal.confirmDisband') : t('teamTab.exitModal.confirmLeave')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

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
    </UserTabShell>
  );
};
