import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertCircle, Sparkles } from 'lucide-react';
import { Card, CardContent } from '../../../admin/ui';
import { ArticleSkeleton } from '../components/UserLoadingSkeleton';
import { UserTabShell } from '../components/UserTabHeader';
import { readUserCache, writeUserCache } from '../stores/useUserCenterCache';
import { UserMarkdown } from '../../../components/UserMarkdown';
import i18n from '../../../i18n';
import { announcementApi } from '../../../services/userApi';
import './communityMobile.css';

export const LimitedActivityTab: React.FC = () => {
  const { t } = useTranslation('user-misc');
  const defaultTitle = t('user-center:nav.activity');
  const cachedInfo = readUserCache('publicInfo');
  const [customTitle, setCustomTitle] = useState(() => cachedInfo?.limited_activity_title ?? '');
  const [content, setContent] = useState(() => cachedInfo?.limited_activity_content ?? '');
  const [loading, setLoading] = useState(() => cachedInfo?.limited_activity_content === undefined);
  const [error, setError] = useState('');

  const load = async () => {
    const existing = readUserCache('publicInfo');
    const hasCache = existing?.limited_activity_content !== undefined;
    if (!hasCache) setLoading(true);
    setError('');
    try {
      const response = await announcementApi.getPublicInfo();
      if (response.code !== 20000) throw new Error(response.msg || i18n.t('user-misc:activity.error.loadFailed'));
      const nextTitle = (response.data.limited_activity_title || '').trim();
      const nextContent = response.data.limited_activity_content || '';
      setCustomTitle(nextTitle);
      setContent(nextContent);
      writeUserCache('publicInfo', {
        ...existing,
        limited_activity_title: nextTitle,
        limited_activity_content: nextContent,
      });
    } catch (loadError) {
      if (!hasCache) {
        setError(loadError instanceof Error ? loadError.message : i18n.t('user-misc:activity.error.network'));
      }
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    void load();
  }, []);

  const title = customTitle || defaultTitle;
  return (
    <UserTabShell
      tone="warning"
      icon={<Sparkles />}
      title={title}
      subtitle={t('activity.subtitle')}
      mobileClassName="community-article"
    >
      <Card className="community-card overflow-visible">
        <CardContent className="community-card-body p-6">
          {!loading && !error && Boolean(customTitle) && customTitle !== defaultTitle && (
            <h2 className="community-activity-title hidden text-lg font-semibold text-[var(--a-fg)]">{customTitle}</h2>
          )}
          {loading ? (
            <ArticleSkeleton label={t('activity.loading')} />
          ) : error ? (
            <div className="community-article-error flex items-start gap-4 rounded-xl border border-[var(--a-danger-border)] bg-[var(--a-danger-soft)] p-6">
              <AlertCircle size={20} className="mt-1 flex-shrink-0 text-[var(--a-danger)]" />
              <div>
                <h3 className="mb-2 font-semibold text-[var(--a-danger)]">{t('activity.loadFailed')}</h3>
                <p className="text-sm text-[var(--a-fg-muted)]">{error}</p>
                <button
                  type="button"
                  onClick={() => void load()}
                  className="community-touch community-retry mt-3 text-sm font-medium text-[var(--a-primary-text)] underline hover:opacity-80"
                >
                  {t('activity.retry')}
                </button>
              </div>
            </div>
          ) : content ? (
            <UserMarkdown>{content}</UserMarkdown>
          ) : (
            <div className="py-12 text-center text-[var(--a-fg-subtle)]">
              <Sparkles size={48} className="mx-auto mb-4 opacity-50" />
              <p>{t('activity.empty')}</p>
            </div>
          )}
        </CardContent>
      </Card>
    </UserTabShell>
  );
};
