/**
 * 公告通知Tab页面
 * 显示系统公告和用户通知信息
 */
import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Bell, AlertCircle } from 'lucide-react';
import { Card, CardContent } from '../../../admin/ui';
import { ArticleSkeleton } from '../components/UserLoadingSkeleton';
import { UserTabShell } from '../components/UserTabHeader';
import { readUserCache, writeUserCache } from '../stores/useUserCenterCache';
import { UserMarkdown } from '../../../components/UserMarkdown';
import i18n from '../../../i18n';
import { announcementApi } from '../../../services/userApi';
import './communityMobile.css';

export const AnnouncementTab: React.FC = () => {
  const { t } = useTranslation('user-misc');
  const cachedNotice = readUserCache('announcement');
  const [notice, setNotice] = useState<string>(() => cachedNotice ?? '');
  const [loading, setLoading] = useState(() => cachedNotice === undefined);
  const [error, setError] = useState<string>('');

  // 获取公告信息（有缓存时无感后台刷新）
  const fetchNotice = async () => {
    const hasCache = readUserCache('announcement') !== undefined;
    try {
      if (!hasCache) setLoading(true);
      setError('');
      const response = await announcementApi.getPublicInfo();

      if (response.code === 20000) {
        const next = response.data.notice || '';
        setNotice(next);
        writeUserCache('announcement', next);
      } else if (!hasCache) {
        setError(response.msg || i18n.t('user-misc:announcement.error.loadFailed'));
      }
    } catch (err) {
      if (!hasCache) {
        setError(err instanceof Error ? err.message : i18n.t('user-misc:announcement.error.network'));
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchNotice();
  }, []);

  return (
    <UserTabShell
      icon={<Bell />}
      title={t('announcement.title')}
      subtitle={t('announcement.subtitle')}
      mobileClassName="community-article"
    >
      {/* 公告内容 */}
      <Card className="community-card overflow-visible">
        <CardContent className="community-card-body p-6">
          {loading ? (
            <ArticleSkeleton label={t('announcement.loading')} />
          ) : error ? (
            <div className="community-article-error flex items-start gap-4 rounded-xl border border-[var(--a-danger-border)] bg-[var(--a-danger-soft)] p-6">
              <AlertCircle size={20} className="mt-1 flex-shrink-0 text-[var(--a-danger)]" />
              <div>
                <h3 className="mb-2 font-semibold text-[var(--a-danger)]">{t('announcement.loadFailed')}</h3>
                <p className="text-sm text-[var(--a-fg-muted)]">{error}</p>
                <button
                  type="button"
                  onClick={fetchNotice}
                  className="community-touch community-retry mt-3 text-sm font-medium text-[var(--a-primary-text)] underline hover:opacity-80"
                >
                  {t('announcement.retry')}
                </button>
              </div>
            </div>
          ) : notice ? (
            <UserMarkdown>{notice}</UserMarkdown>
          ) : (
            <div className="py-12 text-center text-[var(--a-fg-subtle)]">
              <Bell size={48} className="mx-auto mb-4 opacity-50" />
              <p>{t('announcement.empty')}</p>
            </div>
          )}
        </CardContent>
      </Card>
    </UserTabShell>
  );
};
