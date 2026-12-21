import { useEffect, useState } from 'react';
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
  const site = useWhiteLabel();
  const { search } = useLocation();
  if (site.loading) return <div className="min-h-screen bg-white" aria-busy="true" />;
  const identity = siteIdentity(site);
  if (!identity) return (
    <main className="mx-auto max-w-xl p-8" role="alert">
      <h1 className="text-xl font-semibold">站点配置暂时不可用</h1>
      <button className="mt-4 text-primary" onClick={() => window.location.reload()}>重新加载</button>
    </main>
  );
  if (identity !== 'self') return <Navigate replace to={{ pathname: '/login', search }} />;
  return <>
    <SEOHead site={site} brand={siteBrand(site)} />
    {isWeChatBrowser() ? (
      <ForceBrowserPage siteName="" customTitle="需要在浏览器中打开"
        customDescription="暂不支持在微信内置浏览器中访问。请您使用浏览器打开本页面，享受完整功能。" />
    ) : <SelfHome />}
  </>;
}
