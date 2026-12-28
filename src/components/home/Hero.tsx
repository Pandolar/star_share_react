import { Fragment, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { appLink, links, models, tasks } from '../../config/homeContent';
import type { HomeOptions } from '../../config/homeContent';
import { Icon } from './Icons';

const noticeKey = 'home:dismissed-announcement';

export function Announcement({ message, speedTest }: { message?: string; speedTest: boolean }) {
  const { t } = useTranslation('home');
  const [hidden, setHidden] = useState(() => {
    try { return localStorage.getItem(noticeKey); } catch { return null; }
  });
  const text = typeof message === 'string' ? message.trim() : t('announcement.default', { version: models[0].version });
  if (!text || hidden === text) return null;
  function close() {
    setHidden(text);
    try { localStorage.setItem(noticeKey, text); } catch { /* Session-only dismissal. */ }
  }
  return (
    <div className="announcement">
      {speedTest ? <a href={links.speedTest}><Icon name="star" /><span>{text}</span><b>{t('announcement.enterNow')}</b><Icon name="arrow" /></a>
        : <a href="#models"><Icon name="star" /><span>{text}</span><b>{t('announcement.exploreModels')}</b><Icon name="arrow" /></a>}
      <button aria-label={t('announcement.dismiss')} onClick={close}><Icon name="cross" /></button>
    </div>
  );
}

interface Branding { logo: string; brand: string }
export function Brand({ logo, brand }: Branding) {
  return <a className="brand" href="#home"><img src={logo} alt="" />{brand}</a>;
}

export function Navigation({ options, signedIn, ...branding }: Branding & { options: HomeOptions; signedIn: boolean }) {
  const { t } = useTranslation('home');
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => {
      if (!toggle.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        toggle.current?.focus();
      }
    };
    document.addEventListener('click', close);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('click', close);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);
  return (
    <header><div className="wrap header-row">
      <Brand {...branding} />
      <nav id="nav" aria-label={t('nav.ariaLabel')} className={open ? 'open' : ''}>
        <a href="#models">{t('nav.models')}</a>
        {options.plans && <a href="#plans">{t('nav.plans')}</a>}
        <a href="#steps">{t('nav.steps')}</a><a href="#faq">{t('nav.faq')}</a>
        <a href={links.download} target="_blank" rel="noopener noreferrer">{t('nav.download')} <Icon name="external" /></a>
        {options.support && <a className="mobile-only" href={options.memberLink('support')}>{t('nav.support')}</a>}
      </nav>
      <div className="actions">
        {options.support && <a className="help" href={options.memberLink('support')}><Icon name="headset" />{t('nav.support')}</a>}
        {signedIn ? <>
          <a href={options.memberLink()}>{t('nav.memberCenter')}</a>
          {options.speedTest && <a className="btn primary-action small" href={links.speedTest}>{t('nav.startChat')} <Icon name="arrow" /></a>}
        </> : <>
          <a href={appLink('/login')}>{t('nav.login')}</a>
          {options.register && <a className="btn primary-action small" href={appLink('/register')}>{t('nav.register')} <Icon name="external" /></a>}
        </>}
        <button className="mobile-only" ref={toggle} aria-controls="nav" aria-expanded={open} aria-label={t('nav.menu')}
          onClick={() => setOpen(!open)}><Icon name={open ? 'cross' : 'menu'} /></button>
      </div>
    </div></header>
  );
}

const waves = Array.from({ length: 30 }, (_, i) => (
  <path key={i} d={`M-10 ${418+i*6} C380 ${260+i*13} 460 ${745-i*8} 955 ${520+i*4} S1340 ${318+i*9} 1520 ${365+i*9}`} />
));

// The SVG and the two CSS grids share four equal-height rows.
const paths = [models, tasks].map((nodes, side) => nodes.map(({ name }, i) => {
  const y = (i + 0.5) * 260 / nodes.length;
  const d = side ? `M500 130 C695 130 700 ${y} 920 ${y}` : `M80 ${y} C300 ${y} 305 130 500 130`;
  return <Fragment key={name}>
    <path className="wire" d={d} />
    <path className="pulse" d={d} pathLength={100} style={{ animationDelay: `-${i * 0.93 + side * 1.3}s` }} />
  </Fragment>;
}));

export function Start({ options }: { options: HomeOptions }) {
  const { t } = useTranslation('home');
  const { speedTest, memberLink } = options;
  return <a className="btn primary-action" href={speedTest ? links.speedTest : memberLink()}>
    <Icon name="chat" />{speedTest ? t('nav.startChat') : t('nav.memberCenter')}<Icon name="arrow" />
  </a>;
}

export function Hero({ options, logo, brand }: Branding & { options: HomeOptions }) {
  const { t } = useTranslation('home');
  const { speedTest, plans } = options;
  const now = new Date();
  const year = now.getFullYear() - 2023 + (now.getMonth() >= 2 ? 1 : 0);
  const duration = typeof window === 'undefined' ? t('hero.operating') : t('hero.operatingYears', { year });
  const center = <><img src={logo} alt="" /><span>{brand}</span></>;
  return (
    <section className="hero" aria-labelledby="title">
      <div className="sky" aria-hidden="true"><svg className="waves" viewBox="0 0 1440 640" preserveAspectRatio="none">{waves}</svg></div>
      <div className="intro wrap">
        <a className="badge" href="#service"><i />{duration}<span />{t('hero.since')}</a>
        <h1 id="title">{t('hero.title1')}<wbr />{t('hero.title2')}<span>{t('hero.title3')}</span></h1>
        <p>{t('hero.subtitle')}<span>{t('hero.direct')}</span></p>
        <div className="hero-links">
          <Start options={options} />
          <a className="btn secondary-action" href={plans ? '#plans' : '#models'}><Icon name="crown" />{plans ? t('hero.viewPlans') : t('nav.models')}</a>
        </div>
      </div>
      <div className="map wrap" role="group" aria-label={speedTest ? t('hero.mapSpeedTestAria') : t('hero.mapAria')}>
        <svg className="lines" viewBox="0 0 1000 260" preserveAspectRatio="none" aria-hidden="true">{paths}</svg>
        <div className="nodes providers">{models.map(({ name, icon }) => {
          const node = <><img src={icon} alt="" />{name}</>;
          return speedTest ? <a key={name} href={links.speedTest}>{node}</a> : <span key={name}>{node}</span>;
        })}</div>
        {speedTest ? <a className="hub" href={links.speedTest} aria-label={t('hero.hubSpeedTestAria', { brand })}>{center}</a> : <span className="hub">{center}</span>}
        <div className="nodes scenarios">{tasks.map(({ name, icon }) => {
          const node = <><Icon name={icon} />{name}</>;
          return speedTest ? <a key={name} href={links.speedTest}>{node}</a> : <span key={name}>{node}</span>;
        })}</div>
      </div>
    </section>
  );
}
