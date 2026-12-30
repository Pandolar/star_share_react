import React, { useEffect, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { Alert, Badge, Button, FieldLabel, Textarea } from '../../admin/ui';
import type { DistributorSite, SiteDomainRule } from '../../types/site';

interface Props {
  site: DistributorSite;
  busy?: boolean;
  /** 提交域名变更；成功返回 true，父组件负责刷新站点 */
  onSubmit: (rules: SiteDomainRule[]) => Promise<boolean>;
}

/** 把域名输入规整成 hostname：去协议、路径、端口和末尾点 */
const normalizeHost = (value: string) =>
  value
    .trim()
    .toLowerCase()
    .replace(/^[a-z]+:\/\//, '')
    .replace(/[/?#].*$/, '')
    .replace(/:\d+$/, '')
    .replace(/\.$/, '');

const HOST_PATTERN = /^(?=.{1,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/;

const sameRules = (a: SiteDomainRule[], b: SiteDomainRule[]) =>
  a.length === b.length &&
  a.every((rule) =>
    b.some(
      (other) =>
        other.hostname === rule.hostname &&
        other.include_subdomains === rule.include_subdomains,
    ),
  );

const toText = (rules: SiteDomainRule[]) =>
  rules.map((rule) => (rule.include_subdomains ? `*.${rule.hostname}` : rule.hostname)).join('\n');

/** 每行一个域名；`*.example.com` 表示连子域名一起接管 */
const parseText = (text: string): { rules: SiteDomainRule[]; error: string } => {
  const rules: SiteDomainRule[] = [];
  const seen = new Set<string>();
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    const suffix = line.startsWith('*.');
    const host = normalizeHost(suffix ? line.slice(2) : line);
    if (!HOST_PATTERN.test(host)) return { rules: [], error: `域名格式不正确：${line}` };
    if (seen.has(host)) return { rules: [], error: `域名重复：${host}` };
    seen.add(host);
    rules.push({ hostname: host, include_subdomains: suffix });
  }
  if (!rules.length) return { rules: [], error: '至少保留一个域名' };
  return { rules, error: '' };
};

export default function DistributorDomainEditor({ site, busy = false, onSubmit }: Props) {
  const live =
    site.domain_rules || site.domains.map((hostname) => ({ hostname, include_subdomains: false }));
  const pending = site.pending_domain_rules || null;
  const baseline = pending || live;
  const [text, setText] = useState(() => toText(baseline));
  const [formError, setFormError] = useState('');

  // 站点或待审内容变化时同步输入框，避免父组件刷新后还显示旧草稿
  useEffect(() => {
    setText(toText(pending || live));
    setFormError('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [site.id, site.revision, JSON.stringify(pending), JSON.stringify(live)]);

  const parsed = parseText(text);
  const dirty = !parsed.error && !sameRules(parsed.rules, baseline);
  const withdrawn = Boolean(pending) && !parsed.error && sameRules(parsed.rules, live);
  const allowed = site.permissions?.edit_domains === true;
  const errorText = formError || (text.trim() ? parsed.error : '');
  const isInvalid = Boolean(formError || (dirty && parsed.error));

  const submit = async () => {
    if (parsed.error) {
      setFormError(parsed.error);
      return;
    }
    setFormError('');
    await onSubmit(parsed.rules);
  };

  return (
    <div className="space-y-3">
      <div>
        <h3 className="font-semibold text-[var(--a-fg)]">访问域名</h3>
        <p className="mt-1 text-xs text-[var(--a-fg-muted)]">
          每行一个域名，改完提交后由管理员审批才生效；`*.example.com` 这样的写法会连子域名一起接管。
          域名只是访问入口，公告、功能与售价等配置对所有域名共用，不需要重复设置。
        </p>
      </div>

      {!allowed && (
        <Alert tone="warning" title="当前站点未开通自定义域名">
          域名由管理员统一维护。需要新增或调整域名，请联系管理员。
        </Alert>
      )}

      <div className="flex flex-wrap gap-2">
        {live.map((rule) => (
          <Badge key={`live-${rule.hostname}`} tone="success">
            {rule.include_subdomains ? `*.${rule.hostname}` : rule.hostname}
          </Badge>
        ))}
        {!live.length && (
          <span className="text-sm text-[var(--a-fg-subtle)]">尚未绑定任何域名</span>
        )}
      </div>

      {pending && (
        <div className="rounded-lg border border-[var(--a-warning-border)] bg-[var(--a-warning-soft)] p-3">
          <p className="text-sm font-medium text-[var(--a-warning)]">待审批的域名变更</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {pending.map((rule) => (
              <Badge key={`pending-${rule.hostname}`} tone="warning">
                {rule.include_subdomains ? `*.${rule.hostname}` : rule.hostname}
              </Badge>
            ))}
          </div>
          <p className="mt-2 text-xs text-[var(--a-fg-muted)]">
            审批通过后才会生效。把下面的内容改回当前域名再提交，就等于撤回这次申请。
          </p>
        </div>
      )}

      {allowed && (
        <div className="space-y-3">
          <div>
            <FieldLabel htmlFor={`domain-list-${site.id}`}>域名列表</FieldLabel>
            <Textarea
              id={`domain-list-${site.id}`}
              rows={3}
              value={text}
              disabled={busy}
              aria-invalid={isInvalid}
              className={isInvalid ? 'border-[var(--a-danger)]' : undefined}
              onChange={(event) => {
                setText(event.target.value);
                setFormError('');
              }}
            />
            {errorText ? (
              <p role="alert" className="mt-1 text-xs text-[var(--a-danger)]">
                {errorText}
              </p>
            ) : (
              <p className="mt-1 text-xs text-[var(--a-fg-subtle)]">一行一个，保存后提交审批。</p>
            )}
          </div>

          {withdrawn && <Alert tone="info" title="提交后会撤回当前的待审申请" />}
          {!withdrawn && dirty && parsed.error === '' && (
            <Alert tone="info" title="确认后提交，等待管理员审批">
              审批期间线上域名保持不变。
            </Alert>
          )}

          <div className="flex flex-wrap gap-2">
            <Button
              variant="primary"
              size="sm"
              loading={busy}
              disabled={!dirty || Boolean(parsed.error) || busy}
              onClick={() => void submit()}
            >
              {withdrawn ? '撤回申请' : '提交域名变更'}
            </Button>
            {dirty && (
              <Button
                size="sm"
                variant="secondary"
                disabled={busy}
                onClick={() => {
                  setText(toText(baseline));
                  setFormError('');
                }}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                还原
              </Button>
            )}
          </div>
        </div>
      )}

      <p className="text-xs text-[var(--a-fg-subtle)]">
        新增域名后还需要在 DNS 与网关侧配置好解析和证书，用户才能访问；这一步由管理员完成。
      </p>
    </div>
  );
}
