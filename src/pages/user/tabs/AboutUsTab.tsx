import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Building2, RefreshCw } from 'lucide-react';
import { Button, Card, CardContent, RollingNumber } from '../../../admin/ui';
import { ArticleSkeleton } from '../components/UserLoadingSkeleton';
import { UserTabShell } from '../components/UserTabHeader';
import { readUserCache, writeUserCache } from '../stores/useUserCenterCache';
import i18n from '../../../i18n';
import { UserMarkdown } from '../../../components/UserMarkdown';
import { announcementApi } from '../../../services/userApi';
import './communityMobile.css';

// 运营起点：2023-03-21 12:00:00（+08:00）
const SITE_ONLINE_AT = new Date('2023-03-21T12:00:00+08:00').getTime();

interface UptimeParts {
  years: number;
  months: number;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
}

const getUptimeParts = (now: number): UptimeParts => {
  let seconds = Math.max(0, Math.floor((now - SITE_ONLINE_AT) / 1000));
  const years = Math.floor(seconds / (365 * 86400));
  seconds -= years * 365 * 86400;
  const months = Math.floor(seconds / (30 * 86400));
  seconds -= months * 30 * 86400;
  const days = Math.floor(seconds / 86400);
  seconds -= days * 86400;
  const hours = Math.floor(seconds / 3600);
  seconds -= hours * 3600;
  const minutes = Math.floor(seconds / 60);
  seconds -= minutes * 60;
  return { years, months, days, hours, minutes, seconds };
};

const pad2 = (value: number): string => String(value).padStart(2, '0');

const UptimeTicker: React.FC = () => {
  const { t } = useTranslation('user-misc', { keyPrefix: 'about' });
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const parts = getUptimeParts(now);
  const cells = [
    ...(parts.years > 0 ? [{ key: 'years', value: String(parts.years), unit: t('unit.years') }] : []),
    ...(parts.months > 0 || parts.years > 0 ? [{ key: 'months', value: String(parts.months), unit: t('unit.months') }] : []),
    ...(parts.days > 0 || parts.months > 0 || parts.years > 0 ? [{ key: 'days', value: String(parts.days), unit: t('unit.days') }] : []),
    { key: 'hours', value: pad2(parts.hours), unit: t('unit.hours') },
    { key: 'minutes', value: pad2(parts.minutes), unit: t('unit.minutes') },
    { key: 'seconds', value: pad2(parts.seconds), unit: t('unit.seconds'), live: true },
  ];

  return (
    <div className="mt-6 rounded-xl border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-4 sm:p-5">
      <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-[13.5px] font-semibold text-[var(--a-fg)]">
          <span className="relative flex h-2.5 w-2.5">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[var(--a-success)] opacity-50" />
            <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-[var(--a-success)]" />
          </span>
          <span>{t('uptimeTitle')}</span>
        </div>
        <span className="rounded-md border border-[var(--a-border)] bg-[var(--a-surface)] px-2 py-0.5 font-mono text-[11.5px] text-[var(--a-fg-muted)]">
          {t('uptimeSince')}
        </span>
      </div>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-6 sm:gap-2.5">
        {cells.map((cell) => (
          <div
            key={cell.key}
            className="flex flex-col items-center justify-center rounded-lg border border-[var(--a-border)] bg-[var(--a-surface)] px-2 py-2.5 text-center"
          >
            <span
              className={`text-xl font-bold leading-7 tabular-nums sm:text-2xl ${
                cell.live ? 'text-[var(--a-primary-text)]' : 'text-[var(--a-fg)]'
              }`}
            >
              <RollingNumber value={cell.value} styledParts={false} />
            </span>
            <span className="mt-0.5 text-[11.5px] font-medium text-[var(--a-fg-muted)]">
              {cell.unit}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};

export const AboutUsTab: React.FC = () => {
  const { t } = useTranslation('user-misc');
  const cachedInfo = readUserCache('publicInfo');
  const [content, setContent] = useState(() => cachedInfo?.about_us ?? '');
  const [loading, setLoading] = useState(() => cachedInfo?.about_us === undefined);
  const [error, setError] = useState('');

  const load = async () => {
    const existing = readUserCache('publicInfo');
    const hasCache = existing?.about_us !== undefined;
    if (!hasCache) setLoading(true);
    setError('');
    try {
      const response = await announcementApi.getPublicInfo();
      if (response.code !== 20000) throw new Error(response.msg || i18n.t('user-misc:about.error.loadFailed'));
      const nextAbout = response.data.about_content || '';
      setContent(nextAbout);
      writeUserCache('publicInfo', { ...existing, about_us: nextAbout });
    } catch (requestError) {
      if (!hasCache) {
        setError(requestError instanceof Error ? requestError.message : i18n.t('user-misc:about.error.network'));
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  return (
    <UserTabShell
      icon={<Building2 />}
      title={t('about.title')}
      subtitle={t('about.subtitle')}
      mobileClassName="community-article"
    >
      <Card className="community-card">
        <CardContent className="community-card-body p-6 sm:p-8">
          {loading ? (
            <ArticleSkeleton label={t('about.loading')} />
          ) : error ? (
            <div className="flex flex-col items-center gap-4 py-12 text-center">
              <p className="text-sm text-[var(--a-danger)]">{error}</p>
              <Button className="community-touch" size="sm" variant="secondary" onClick={() => void load()}>
                <RefreshCw className="h-4 w-4" />
                {t('about.retry')}
              </Button>
            </div>
          ) : content ? (
            <UserMarkdown>{content}</UserMarkdown>
          ) : (
            <div className="py-12 text-center text-[var(--a-fg-subtle)]">{t('about.empty')}</div>
          )}
          <UptimeTicker />
        </CardContent>
      </Card>
    </UserTabShell>
  );
};
