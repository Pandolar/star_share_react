import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate, useLocation } from 'react-router-dom';
import { useWhiteLabel } from '../contexts/WhiteLabelContext';
import { siteBrand, siteIdentity } from '../utils/siteBrand';
import { isWeChatBrowser } from '../utils/weChatUtils';
import { getCookie } from '../utils/cookies';
import { announcementApi } from '../services/userApi';
import type { HomeInfo } from '../types/homeInfo';
import ForceBrowserPage from '../components/ForceBrowserPage';
import Landing from '../components/home/Landing';
import SEOHead from '../components/SEOHead';
import '../components/home/landing.css';

function SelfHome() {
  const site = useWhiteLabel();
  const [info, setInfo] = useState<HomeInfo>({});
  useEffect(() => {
    let active = true;
    announcementApi.getPublicAndHomeInfo().then(({ data }) => {
      if (active && data.home_info) setInfo(data.home_info);
    }).catch(() => { /* The optional banner and contact settings must not block the homepage. */ });
    return () => { active = false; };
  }, []);

  return <Landing site={site} brand={siteBrand(site)} info={info}
    signedIn={Boolean(getCookie('xuserid') && getCookie('xtoken'))} />;
}

export default function HomePage() {
  const { t } = useTranslation('home');
  const site = useWhiteLabel();
  const { search } = useLocation();
  if (site.loading) return <div className="min-h-screen bg-white" aria-busy="true" />;
  const identity = siteIdentity(site);
  if (!identity) return (
    <main className="mx-auto max-w-xl p-8" role="alert">
      <h1 className="text-xl font-semibold">{t('homePage.unavailable')}</h1>
      <button className="mt-4 text-blue-600 hover:text-blue-700 font-medium" onClick={() => window.location.reload()}>{t('homePage.reload')}</button>
    </main>
  );
  if (identity !== 'self') return <Navigate replace to={{ pathname: '/login', search }} />;
  return <>
    <SEOHead site={site} brand={siteBrand(site)} />
    {isWeChatBrowser() ? (
      <ForceBrowserPage siteName="" customTitle={t('homePage.wechatTitle')}
        customDescription={t('homePage.wechatDescription')} />
    ) : <SelfHome />}
  </>;
}
