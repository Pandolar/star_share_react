import React, { useCallback, useEffect, useState } from 'react';
import { Check, X } from 'lucide-react';
import siteApi from '../../../services/siteApi';
import type { SiteDomainRule } from '../../../types/site';
import { ErrorState, LoadingState } from '../../components';
import {
  adminToast,
  Alert,
  Badge,
  Button,
  ConfirmDialog,
  type ConfirmRequest,
} from '../../ui';

interface Props {
  siteId: number;
  canManage: boolean;
  /** 审批完成后通知父组件重新加载站点 */
  onChanged: () => void;
}

interface ReviewPayload {
  site_id: number;
  domains: string[];
  domain_rules: SiteDomainRule[];
  pending_domain_rules: SiteDomainRule[] | null;
}

const ruleLabel = (rule: SiteDomainRule) =>
  rule.include_subdomains ? `*.${rule.hostname}` : rule.hostname;

/** 管理员侧：审批代理提交的域名变更 */
export const AdminDomainReview: React.FC<Props> = ({ siteId, canManage, onChanged }) => {
  const [data, setData] = useState<ReviewPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<'' | 'approve' | 'reject'>('');
  const [error, setError] = useState('');
  const [confirmation, setConfirmation] = useState<ConfirmRequest | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    setError('');
    siteApi
      .getDomainReview(siteId)
      .then((response) => {
        if (response.code !== 20000) throw new Error(response.msg || '待审域名加载失败');
        setData(response.data ?? null);
      })
      .catch((caught) => setError(caught instanceof Error ? caught.message : '待审域名加载失败'))
      .finally(() => setLoading(false));
  }, [siteId]);

  useEffect(() => {
    setConfirmation(null);
    load();
  }, [load]);

  const decide = async (action: 'approve' | 'reject') => {
    if (busy) return;
    setBusy(action);
    setError('');
    try {
      const response = await siteApi.decideDomainReview(siteId, action);
      if (response.code !== 20000) throw new Error(response.msg || '操作失败');
      adminToast.success(action === 'approve' ? '域名变更已生效' : '已驳回域名变更');
      const payload = response.data;
      if (payload) setData(payload);
      onChanged();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '操作失败');
    } finally {
      setBusy('');
    }
  };

  if (loading) return <LoadingState label="正在加载域名…" />;
  if (error && !data) return <ErrorState message={error} onRetry={load} />;

  const pending = data?.pending_domain_rules || null;
  const removed = (data?.domain_rules || []).filter(
    (rule) => !(pending || []).some((next) => next.hostname === rule.hostname),
  );
  const added = (pending || []).filter(
    (rule) => !(data?.domain_rules || []).some((live) => live.hostname === rule.hostname),
  );

  const confirmDecision = (action: 'approve' | 'reject') => {
    if (!canManage || !pending || busy) return;
    const approve = action === 'approve';
    setConfirmation({
      title: approve ? '通过域名变更' : '驳回域名变更',
      description: `站点 #${siteId} · 待审批域名：${pending.map(ruleLabel).join('、') || '无（移除现有域名）'}\n${
        approve ? '通过后立即生效，请确认 DNS 解析与证书已配置。' : '驳回后保留当前生效域名。'
      }`,
      confirmLabel: approve ? '通过并生效' : '确认驳回',
      danger: !approve,
      onConfirm: () => decide(action),
    });
  };

  return (
    <div className="space-y-4">
      {error && <Alert tone="danger" title={error} />}

      <div className="rounded-xl border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-4">
        <h3 className="text-sm font-semibold text-[var(--a-fg)]">当前生效域名</h3>
        <div className="mt-2.5 flex flex-wrap gap-2">
          {(data?.domain_rules || []).map((rule) => (
            <Badge key={rule.hostname} tone="success">
              {ruleLabel(rule)}
            </Badge>
          ))}
          {!data?.domain_rules.length && (
            <span className="text-xs text-[var(--a-fg-muted)]">尚未绑定域名</span>
          )}
        </div>
      </div>

      {pending ? (
        <div className="space-y-3">
          <div className="rounded-xl border border-[var(--a-warning-border)] bg-[var(--a-warning-soft)] p-4">
            <p className="text-sm font-semibold text-[var(--a-warning)]">
              代理提交的域名变更，等待审批
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              {pending.map((rule) => (
                <Badge key={rule.hostname} tone="warning">
                  {ruleLabel(rule)}
                </Badge>
              ))}
            </div>
            {added.length > 0 && (
              <p className="mt-2.5 text-xs text-[var(--a-fg)]">
                新增：{added.map(ruleLabel).join('、')}
              </p>
            )}
            {removed.length > 0 && (
              <p className="mt-1 text-xs text-[var(--a-fg)]">
                移除：{removed.map(ruleLabel).join('、')}
              </p>
            )}
            <p className="mt-2 text-xs text-[var(--a-fg-muted)]">
              通过后域名立即生效。请先确认 DNS 解析与网关证书已经配置好，否则用户访问会失败。
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="primary"
              size="sm"
              disabled={!canManage || Boolean(busy)}
              loading={busy === 'approve'}
              onClick={() => confirmDecision('approve')}
            >
              <Check className="h-3.5 w-3.5" />
              通过并生效
            </Button>
            <Button
              variant="dangerSoft"
              size="sm"
              disabled={!canManage || Boolean(busy)}
              loading={busy === 'reject'}
              onClick={() => confirmDecision('reject')}
            >
              <X className="h-3.5 w-3.5" />
              驳回
            </Button>
          </div>
        </div>
      ) : (
        <Alert tone="info" title="没有待审批的域名变更">
          代理在自己后台提交域名后，会出现在这里等待审批。
        </Alert>
      )}

      <ConfirmDialog request={canManage ? confirmation : null} onClose={() => setConfirmation(null)} />
    </div>
  );
};
