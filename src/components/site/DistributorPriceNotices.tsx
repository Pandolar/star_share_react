import React, { useEffect, useRef, useState } from 'react';
import { Alert, Badge, Button } from '../../admin/ui';
import siteApi, { siteData } from '../../services/siteApi';
import type { PriceNotice } from '../../types/site';
import { showToast } from '../Toast';
import { yen } from './distributorPricing';

function Notice({
  notice,
  focused,
  onRead,
}: {
  notice: PriceNotice;
  focused: boolean;
  onRead: (id: number) => void;
}) {
  const [busy, setBusy] = useState(false);
  const details = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    if (!focused || !details.current) return;
    details.current.open = true;
    details.current.scrollIntoView({ block: 'start' });
  }, [focused]);

  const acknowledge = async () => {
    setBusy(true);
    try {
      siteData(await siteApi.ackPriceNotice(notice.id));
      onRead(notice.id);
    } catch (error) {
      showToast(error instanceof Error ? error.message : '无法标记已读', 'error');
    } finally {
      setBusy(false);
    }
  };

  const timestamp = /(?:Z|[+-]\d\d:\d\d)$/.test(notice.created_at)
    ? new Date(notice.created_at).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' })
    : notice.created_at.replace('T', ' ').slice(0, 19);

  return (
    <details
      ref={details}
      className="scroll-mt-4 rounded-lg border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-3"
    >
      <summary className="cursor-pointer text-sm text-[var(--a-fg)]">
        <span className="ml-1 mr-2 font-medium">
          {notice.site_name} · {notice.changes.length} 项变更
        </span>
        <time className="mr-2 tabular-nums text-[var(--a-fg-muted)]" dateTime={notice.created_at}>
          {timestamp}
        </time>
        <Badge tone={notice.read ? 'neutral' : 'warning'}>
          {notice.read ? '已读' : '未读'}
        </Badge>
      </summary>
      <ul className="mt-3 divide-y divide-[var(--a-border)] text-sm">
        {notice.changes.map((change) => (
          <li key={change.package_id} className="space-y-1 py-2">
            <p className="font-medium text-[var(--a-fg)]">{change.name}</p>
            <p className="tabular-nums text-[var(--a-fg)]">
              售价 {yen(change.old_price)} → {yen(change.new_price)}
            </p>
            <p className="tabular-nums text-[var(--a-fg)]">
              预计收益 {yen(change.old_profit)} → {yen(change.new_profit)}
            </p>
            <p className="text-[var(--a-fg-muted)]">{change.reason}</p>
          </li>
        ))}
      </ul>
      {!notice.read && (
        <div className="mt-2">
          <Button size="xs" variant="secondary" loading={busy} onClick={() => void acknowledge()}>
            标记已读
          </Button>
        </div>
      )}
    </details>
  );
}

export default function DistributorPriceNotices({
  siteId,
  focusId,
  refresh,
}: {
  siteId: number;
  focusId: number | null;
  refresh: number;
}) {
  const [notices, setNotices] = useState<PriceNotice[]>([]);
  const [open, setOpen] = useState(Boolean(focusId));
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [page, setPage] = useState(1);
  const [unread, setUnread] = useState(0);
  const [more, setMore] = useState(false);

  useEffect(() => {
    if (focusId) setOpen(true);
  }, [focusId]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    void siteApi
      .getPriceNotices(siteId, page, !open, focusId || undefined)
      .then((response) => {
        if (!active) return;
        const data = siteData(response);
        setNotices(data.items);
        setUnread(data.unread);
        setMore(data.has_more);
      })
      .catch((caught) => {
        if (active) setError(caught instanceof Error ? caught.message : '无法加载调价通知');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [siteId, refresh, retry, open, page, focusId]);

  return (
    <section className="space-y-3 rounded-xl border border-[var(--a-border)] bg-[var(--a-surface)] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex flex-wrap items-center gap-2 font-semibold text-[var(--a-fg)]">
          <span>本站调价通知</span>
          {unread > 0 && <Badge tone="warning">{unread} 条未读</Badge>}
        </h2>
        <Button
          size="xs"
          variant="secondary"
          aria-expanded={open}
          onClick={() => {
            setPage(1);
            setOpen(!open);
          }}
        >
          {open ? '收起通知' : '查看通知与历史'}
        </Button>
      </div>

      {error && (
        <Alert tone="danger" title={error}>
          <div className="mt-2">
            <Button size="xs" variant="outline" onClick={() => setRetry(retry + 1)}>
              重试
            </Button>
          </div>
        </Alert>
      )}

      {open &&
        (notices.length ? (
          notices.map((notice) => (
            <Notice
              key={notice.id}
              notice={notice}
              focused={notice.id === focusId}
              onRead={(id) => {
                setNotices((rows) =>
                  rows.map((row) => (row.id === id ? { ...row, read: true } : row)),
                );
                setUnread((count) => Math.max(0, count - 1));
              }}
            />
          ))
        ) : (
          !error && (
            <p className="text-sm text-[var(--a-fg-muted)]" role="status">
              {loading ? '正在加载通知…' : '暂无调价通知。'}
            </p>
          )
        ))}

      {open && (page > 1 || more) && (
        <div className="flex items-center gap-2 text-sm text-[var(--a-fg-muted)]">
          <Button
            size="xs"
            variant="outline"
            disabled={loading || page <= 1}
            onClick={() => setPage(page - 1)}
          >
            上一页
          </Button>
          <span className="tabular-nums">第 {page} 页</span>
          <Button
            size="xs"
            variant="outline"
            disabled={loading || !more}
            onClick={() => setPage(page + 1)}
          >
            下一页
          </Button>
        </div>
      )}
    </section>
  );
}
