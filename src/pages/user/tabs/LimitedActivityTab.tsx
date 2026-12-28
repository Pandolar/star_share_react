import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Card, CardBody, Spinner } from '@heroui/react';
import { AlertCircle, Sparkles } from 'lucide-react';
import { motion } from 'framer-motion';
import { UserMarkdown } from '../../../components/UserMarkdown';
import i18n from '../../../i18n';
import { announcementApi } from '../../../services/userApi';
import './communityMobile.css';

export const LimitedActivityTab: React.FC = () => {
  const { t } = useTranslation('user-misc');
  const [title, setTitle] = useState('限时活动');
  const [content, setContent] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const response = await announcementApi.getPublicInfo();
      if (response.code !== 20000) throw new Error(response.msg || i18n.t('user-misc:activity.error.loadFailed'));
      setTitle(response.data.limited_activity_title || '限时活动');
      setContent(response.data.limited_activity_content || '');
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : i18n.t('user-misc:activity.error.network'));
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { void load(); }, []);

  return <motion.div initial={false} animate={{ opacity: 1 }} className="community-article space-y-6">
    <div className="community-desktop-heading flex items-center gap-3"><div className="flex h-8 w-8 items-center justify-center rounded-lg bg-warning/10"><Sparkles size={20} className="text-warning" /></div><h1 className="text-2xl font-bold text-default-900">{title}</h1></div>
    <Card className="community-card overflow-visible"><CardBody className="community-card-body p-6">
      {!loading && !error && title !== '限时活动' && <h2 className="community-activity-title hidden text-lg font-semibold text-default-900">{title}</h2>}
      {loading ? <div className="flex items-center justify-center py-12"><Spinner size="lg" color="primary" /><span className="ml-3 text-default-600">{t('activity.loading')}</span></div>
        : error ? <div className="community-article-error flex items-start gap-4 rounded-lg bg-danger/10 p-6"><AlertCircle size={20} className="mt-1 flex-shrink-0 text-danger" /><div><h3 className="mb-2 font-semibold text-danger">{t('activity.loadFailed')}</h3><p className="text-sm text-default-600">{error}</p><button onClick={() => void load()} className="community-touch community-retry mt-3 text-sm text-primary underline hover:text-primary-600">{t('activity.retry')}</button></div></div>
          : content ? <UserMarkdown>{content}</UserMarkdown> : <div className="py-12 text-center text-default-400"><Sparkles size={48} className="mx-auto mb-4 opacity-50" /><p>{t('activity.empty')}</p></div>}
    </CardBody></Card>
  </motion.div>;
};
