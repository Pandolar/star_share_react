import React, { useEffect, useState } from 'react';
import { Helmet } from 'react-helmet-async';
import { useLocation } from 'react-router-dom';
import { useWhiteLabel } from '../contexts/WhiteLabelContext';
import { useIsMobile } from '../hooks/useIsMobile';
import { siteBrand, siteIdentity } from '../utils/siteBrand';
import { mobileInstall } from '../utils/installPolicy';
import selfLogo from '../assets/logo.png';

const neutralIcon = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
const publicUrl = process.env.PUBLIC_URL || '';
const sitePages: Record<string, string> = {
  '/login': '登录',
  '/register': '注册',
  '/forgot-password': '找回密码',
  '/redeem': '兑换激活码',
  '/handle_callback': '登录回调',
  '/sharespeedtest': '线路测速',
  '/jumpns': '进入服务',
  '/customer-service': '在线客服',
  '/embed/chat': '在线客服',
  '/distributor': '分销中心',
  '/distributor/login': '分销商登录',
  '/distributor/home': '分销概览',
  '/distributor/sites': '站点管理',
  '/distributor/products': '商品管理',
  '/distributor/customers': '客户管理',
  '/distributor/orders': '订单记录',
  '/distributor/earnings': '收益记录',
  '/distributor/sub-accounts': '子账号',
  '/distributor/cards': '卡密管理',
  '/distributor/guide': '分销指南',
  '/distributor/security': '账号与安全',
  '/star-admin': '管理后台',
  '/star-admin/login': '管理员登录',
  '/star-admin/service': '客服工作台',
  '/star-admin/overview': '数据概览',
  '/star-admin/users': '用户管理',
  '/star-admin/packages': '套餐管理',
  '/star-admin/user-packages': '用户套餐',
  '/star-admin/teams': '团队管理',
  '/star-admin/orders': '订单管理',
  '/star-admin/invoices': '发票管理',
  '/star-admin/cdk': '激活码管理',
  '/star-admin/products': '商品管理',
  '/star-admin/distributors': '分销商管理',
  '/star-admin/distributor-customers': '分销客户',
  '/star-admin/distributor-orders': '分销订单',
  '/star-admin/sites': '站点管理',
  '/star-admin/commissions': '佣金管理',
  '/star-admin/withdrawals': '提现管理',
  '/star-admin/audit-logs': '审计日志',
  '/star-admin/runtime-logs': '运行日志',
  '/star-admin/articles': '文章管理',
  '/star-admin/settings': '系统设置',
  '/star-admin/invites': '邀请管理',
  '/star-admin/feedback': '反馈管理',
  '/star-admin/administrators': '管理员管理',
  '/star-admin/security': '账号与安全',
};
const centerPages = {
  overview: '概览',
  subscription: '订阅套餐',
  orders: '我的订单',
  profile: '个人主页',
  usage: '使用额度',
  account: '账号与安全',
  redeem: '兑换激活码',
  announcements: '公告通知',
  team: '组织团队',
  activity: '限时活动',
  invite: '邀请好友',
  feedback: '问题反馈',
  preferences: '偏好设置',
  support: '在线客服',
  about: '关于我们',
};

function absoluteIcon(path: string) {
  if (!path.trim()) return '';
  try {
    return new URL(path, window.location.origin).href;
  } catch {
    return '';
  }
}

function centerPageTitle(search: string, isMobile: boolean) {
  const params = new URLSearchParams(search);
  const actionTab = isMobile ? 'usage' : 'profile';
  const tab = params.get('tab') || (params.get('action') === 'reset_quota' ? actionTab : '');
  if (isMobile && tab === 'profile') return '我的';
  if (Object.prototype.hasOwnProperty.call(centerPages, tab)) return centerPages[tab as keyof typeof centerPages];
  return isMobile ? centerPages.overview : centerPages.subscription;
}

function useSiteManifest(brand: string, icon: string, iconSize: string) {
  const [brandedManifest, setBrandedManifest] = useState<{ brand: string; icon: string; iconSize: string; href: string }>();
  useEffect(() => {
    if (!mobileInstall || (!brand && !icon)) {
      setBrandedManifest(undefined);
      return;
    }
    const startUrl = new URL('/', window.location.origin).href;
    const icons = icon ? [{ src: icon, sizes: iconSize }] : [];
    const manifest = {
      id: startUrl,
      start_url: startUrl,
      scope: startUrl,
      short_name: brand || '网站',
      name: brand || '网站',
      display: 'standalone',
      theme_color: '#ffffff',
      background_color: '#ffffff',
      icons,
    };
    const url = URL.createObjectURL(new Blob([JSON.stringify(manifest)], { type: 'application/manifest+json' }));
    setBrandedManifest({ brand, icon, iconSize, href: url });
    return () => URL.revokeObjectURL(url);
  }, [brand, icon, iconSize]);
  return brandedManifest?.brand === brand && brandedManifest.icon === icon && brandedManifest.iconSize === iconSize
    ? brandedManifest.href : undefined;
}

export default function SiteHead() {
  const site = useWhiteLabel();
  const { pathname, search } = useLocation();
  const isMobile = useIsMobile();
  const identity = siteIdentity(site);
  const brand = siteBrand(site);
  const logo = identity ? absoluteIcon(site.logo_url) : '';
  const isSelf = identity === 'self';
  const image = logo || (isSelf ? absoluteIcon(selfLogo) : '');
  const manifest = useSiteManifest(brand, image, isSelf && !logo ? '256x256' : 'any');
  const path = pathname.replace(/\/+$/, '').toLowerCase() || '/';
  const isHome = path === '/';
  const page = path === '/user-center' ? centerPageTitle(search, isMobile) : sitePages[path] || '首页';
  const title = isHome ? brand || '首页' : brand ? `${page} - ${brand}` : page;
  const selfHome = isHome && isSelf;
  const favicon = logo || (isSelf ? `${publicUrl}/favicon.ico` : neutralIcon);

  // React 19 + react-helmet-async v3 hoists <link rel="icon"> without removing the static
  // neutral placeholder in index.html, causing Chrome to stick to the blank 1x1 GIF.
  // Sync the single canonical icon link in document.head directly so favicon always updates.
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const links = Array.from(document.head.querySelectorAll<HTMLLinkElement>('link[rel="icon"], link[rel="shortcut icon"]'));
    let link = links[0];
    if (!link) {
      link = document.createElement('link');
      link.rel = 'icon';
      document.head.appendChild(link);
    }
    for (let i = 1; i < links.length; i += 1) {
      links[i].remove();
    }
    if (link.getAttribute('href') !== favicon) {
      link.setAttribute('href', favicon);
    }
  }, [favicon]);

  return (
    <>
      <Helmet>
        {!selfHome && <title>{title}</title>}
        {!selfHome && <meta property="og:title" content={title} />}
        {!selfHome && <meta property="og:type" content="website" />}
        {!selfHome && <meta name="twitter:title" content={title} />}
        {!selfHome && brand && <meta property="og:site_name" content={brand} />}
        {!selfHome && image && <meta property="og:image" content={image} />}
        {!selfHome && image && <meta name="twitter:image" content={image} />}
        {!selfHome && !site.loading && <meta name="robots" content="noindex, follow" />}
        <meta name="theme-color" content={selfHome ? '#fafbfc' : '#ffffff'} />
        {brand && <meta name="application-name" content={brand} />}
        {manifest && <link rel="manifest" href={manifest} />}
      </Helmet>
    </>
  );
}
