import { Fragment, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { defaultAnnouncement, links, models, tasks } from '../../config/homeContent';
import type { HomeOptions } from '../../config/homeContent';
import { Icon } from './Icons';

const noticeKey = 'home:dismissed-announcement';

export function Announcement({ message, speedTest }: { message?: string; speedTest: boolean }) {
  const [hidden, setHidden] = useState(() => {
    try { return localStorage.getItem(noticeKey); } catch { return null; }
  });
  const text = typeof message === 'string' ? message.trim() : defaultAnnouncement;
  if (!text || hidden === text) return null;
  function close() {
    setHidden(text);
    try { localStorage.setItem(noticeKey, text); } catch { /* Session-only dismissal. */ }
  }
  return (
    <div className="announcement">
      {speedTest ? <Link to="/sharespeedtest"><Icon name="star" /><span>{text}</span><b>立即测速</b><Icon name="arrow" /></Link>
        : <a href="#models"><Icon name="star" /><span>{text}</span><b>探索最新模型</b><Icon name="arrow" /></a>}
      <button aria-label="关闭公告" onClick={close}><Icon name="cross" /></button>
    </div>
  );
}

interface Branding { logo: string; brand: string }
export function Brand({ logo, brand }: Branding) {
  return <a className="brand" href="#home"><img src={logo} alt="" />{brand}</a>;
}

export function Navigation({ options, signedIn, ...branding }: Branding & { options: HomeOptions; signedIn: boolean }) {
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
      <nav id="nav" aria-label="主导航" className={open ? 'open' : ''}>
        <a href="#models">模型广场</a>
        {options.plans && <a href="#plans">会员套餐</a>}
        <a href="#steps">快速上手</a><a href="#faq">常见问题</a>
        <a href={links.download} target="_blank" rel="noopener noreferrer">客户端下载 <Icon name="external" /></a>
        {options.support && <Link className="mobile-only" to={options.memberLink('support')}>在线客服</Link>}
      </nav>
      <div className="actions">
        {options.support && <Link className="help" to={options.memberLink('support')}><Icon name="headset" />在线客服</Link>}
        {signedIn ? <>
          <Link to={options.memberLink()}>会员中心</Link>
          {options.speedTest && <Link className="btn primary-action small" to="/sharespeedtest">开始对话 <Icon name="arrow" /></Link>}
        </> : <>
          <Link to="/login">登录</Link>
          {options.register && <Link className="btn primary-action small" to="/register">注册账号 <Icon name="external" /></Link>}
        </>}
        <button className="mobile-only" ref={toggle} aria-controls="nav" aria-expanded={open} aria-label="导航菜单"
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
  const { speedTest, memberLink } = options;
  return <Link className="btn primary-action" to={speedTest ? '/sharespeedtest' : memberLink()}>
    <Icon name="chat" />{speedTest ? '开始对话' : '会员中心'}<Icon name="arrow" />
  </Link>;
}

export function Hero({ options, logo, brand }: Branding & { options: HomeOptions }) {
  const { paymentText, speedTest, plans } = options;
  const now = new Date();
  const year = now.getFullYear() - 2023 + (now.getMonth() >= 2 ? 1 : 0);
  const duration = typeof window === 'undefined' ? '稳定运营' : `稳定运营第 ${year} 年`;
  const center = <><img src={logo} alt="" /><span>{brand}</span></>;
  return (
    <section className="hero" aria-labelledby="title">
      <div className="sky" aria-hidden="true"><svg className="waves" viewBox="0 0 1440 640" preserveAspectRatio="none">{waves}</svg></div>
      <div className="intro wrap">
        <a className="badge" href="#service"><i />{duration}<span />始于 2023 年</a>
        <h1 id="title">一个入口，<wbr />畅用<span>全球 AI</span></h1>
        <p>一站式 ChatGPT 镜像聚合平台，<span>国内直连{paymentText && `，支持${paymentText}`}。</span></p>
        <div className="hero-links">
          <Start options={options} />
          <a className="btn secondary-action" href={plans ? '#plans' : '#models'}><Icon name="crown" />{plans ? '查看套餐' : '模型广场'}</a>
        </div>
      </div>
      <div className="map wrap" role="group" aria-label={speedTest ? '点击任一模型或场景，测速后进入对话' : '模型和使用场景'}>
        <svg className="lines" viewBox="0 0 1000 260" preserveAspectRatio="none" aria-hidden="true">{paths}</svg>
        <div className="nodes providers">{models.map(({ name, icon }) => {
          const node = <><img src={icon} alt="" />{name}</>;
          return speedTest ? <Link key={name} to="/sharespeedtest">{node}</Link> : <span key={name}>{node}</span>;
        })}</div>
        {speedTest ? <Link className="hub" to="/sharespeedtest" aria-label={`${brand} 测速并开始对话`}>{center}</Link> : <span className="hub">{center}</span>}
        <div className="nodes scenarios">{tasks.map(({ name, icon }) => {
          const node = <><Icon name={icon} />{name}</>;
          return speedTest ? <Link key={name} to="/sharespeedtest">{node}</Link> : <span key={name}>{node}</span>;
        })}</div>
      </div>
    </section>
  );
}
