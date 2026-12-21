import { Fragment, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { homeOptions, homeQuestions, links } from '../../config/homeContent';
import type { HomeOptions, HomeSite } from '../../config/homeContent';
import type { HomeInfo } from '../../types/homeInfo';
import { Announcement, Brand, Hero, Navigation, Start } from './Hero';
import { Icon, Symbols } from './Icons';
import ModelCatalog from './ModelCatalog';
import selfLogo from '../../assets/logo.png';

function Services({ options }: { options: HomeOptions }) {
  const { speedTest, paymentText, team, plans } = options;
  const items = [
    speedTest ? ['speed', '国内直连', '自动测速，优选线路', '/sharespeedtest'] : ['chat', '模型广场', '查看模型和示例', '#models'],
    paymentText ? ['wallet', '便捷支付', paymentText, '#plans'] : ['book', '快速上手', '查看使用步骤', '#steps'],
    ['devices', '多端同步', '电脑和手机随时切换', links.download],
    team ? ['team', '团队套餐', '统一付费，独立额度', '#plans'] : plans && !paymentText
      ? ['crown', '会员套餐', '查看开通方式', '#plans'] : ['headset', '常见问题', '了解使用须知', '#faq'],
  ];
  return <section className="benefits" id="service" aria-label="平台服务"><div className="wrap">
    {items.map(([icon, title, detail, href]) => {
      const content = <><Icon name={icon} /><div><h3>{title}</h3><p>{detail}</p></div></>;
      return href.startsWith('/') ? <Link key={title} to={href}>{content}</Link> : <a key={title} href={href}>{content}</a>;
    })}
  </div></section>;
}

function Plans({ options }: { options: HomeOptions }) {
  const { purchase, team, redeem, payments } = options;
  return <section className="plans" id="plans"><div className="wrap section">
    <div className="section-head">
      <div><h2>会员套餐</h2>
        {purchase && <p>多种会员等级和使用时长，按需挑选，丰俭由人。只想先体验一天？可以选低价天卡。</p>}
      </div>
      {payments.length > 0 && <div className="pay">{payments.map(({ name, icon }) => (
        <Fragment key={name}><img src={icon} alt="" />{name}</Fragment>
      ))}</div>}
    </div>
    {purchase && <div className="plan-grid">
      <article>
        <span>01 / 个人</span><h3>自己用</h3>
        <p>按使用频率选套餐，在会员中心查看可用模型、使用次数和有效期。</p>
        <ul><li>个人账号独立使用</li><li>在线购买、续费和查询订单</li><li>手机、电脑同步对话记录</li></ul>
        <Link className="btn primary-action" to={options.memberLink('subscription')}>查看个人套餐与价格 <Icon name="arrow" /></Link>
      </article>
      {team && <article>
        <span>02 / 团队</span><h3>和团队一起用</h3>
        <p>适合工作室、课题组和企业。选好套餐与人数后，查看总价和人均费用。</p>
        <ul><li>按注册邮箱邀请，无需共享密码</li><li>每个账号单独计算使用次数</li><li>创建者统一付款、管理席位和续费</li></ul>
        <Link className="btn secondary-action" to={options.memberLink('team')}>查看团队套餐与价格 <Icon name="arrow" /></Link>
      </article>}
    </div>}
    {redeem && <div className="redeem">已有激活码？<Link to="/redeem">直接兑换 <Icon name="external" /></Link></div>}
  </div></section>;
}

function Steps({ options, signedIn }: { options: HomeOptions; signedIn: boolean }) {
  const create = !signedIn && options.register;
  return <section id="steps" className="wrap section split">
    <div><h2>快速上手</h2><a className="text-link" href={links.guide}>查看使用手册 <Icon name="external" /></a></div>
    <ol>
      <li>
        <h3><Link to={signedIn ? options.memberLink() : create ? '/register' : '/login'}>
          {signedIn ? '查看会员中心' : create ? '注册 NiceAIGC 账号' : '登录账号'} <Icon name="external" />
        </Link></h3>
        <p>{create && '用常用邮箱注册，已有账号可以直接登录。'}电脑和手机使用同一个账号。</p>
      </li>
      {options.plans && <li>
        <h3><a href="#plans">选择开通方式 <Icon name="arrow" /></a></h3>
        <p>{[options.purchase && '在线购买', options.redeem && '兑换激活码'].filter(Boolean).join('或')}即可开通。
          {options.team && '收到团队邀请的成员，登录后到「组织团队」接受邀请。'}</p>
      </li>}
      {options.speedTest && <li>
        <h3><Link to="/sharespeedtest">打开对话页 <Icon name="external" /></Link></h3>
        <p>平台自动测速并跳转到优选线路。选择当前套餐可用的模型，输入第一个问题。</p>
      </li>}
    </ol>
  </section>;
}

function Questions({ options }: { options: HomeOptions }) {
  return <section id="faq" className="wrap section split">
    <div><h2>常见问题</h2>
      {options.support && <Link className="text-link" to={options.memberLink('support')}>联系在线客服 <Icon name="external" /></Link>}
    </div>
    <div className="questions">
      {homeQuestions(options).map(({ question, answer, link, label }) => (
        <details key={question}>
          <summary>{question}</summary>
          <p>{answer}{link && (link.startsWith('/') ? <Link to={link}>{label}</Link> : <a href={link}>{label}</a>)}</p>
        </details>
      ))}
    </div>
  </section>;
}

interface LandingProps { site: HomeSite; brand: string; signedIn: boolean; info: HomeInfo }

export default function Landing({ site, brand, signedIn, info }: LandingProps) {
  const options = homeOptions(site, signedIn);
  const logo = site.logo_url || selfLogo;
  const email = info.siteInfo?.contactInfo?.email?.trim();
  const icp = info.siteInfo?.icpNumber?.trim();
  useEffect(() => {
    if (window.location.hash) document.getElementById(window.location.hash.slice(1))?.scrollIntoView();
  }, []);
  return <div className="nice-home" id="home">
    <Symbols />
    <Announcement message={info.announcement} speedTest={options.speedTest} />
    <Navigation brand={brand} logo={logo} options={options} signedIn={signedIn} />
    <main>
      <Hero brand={brand} logo={logo} options={options} />
      <Services options={options} />
      <ModelCatalog speedTest={options.speedTest} />
      {options.plans && <Plans options={options} />}
      <Steps options={options} signedIn={signedIn} />
      <Questions options={options} />
      {options.speedTest && <section className="closing"><h2>今天，想和 AI 聊点什么？</h2><Start options={options} /></section>}
    </main>
    <footer className="wrap">
      <Brand logo={logo} brand={brand} />
      <div>
        <Link to={options.memberLink()}>会员中心</Link>
        {options.redeem && <Link to="/redeem">激活码兑换</Link>}
        {options.support && <Link to={options.memberLink('support')}>在线客服</Link>}
        {email && <a href={`mailto:${email}`}>{email}</a>}
        {icp && <a href="https://beian.miit.gov.cn/">{icp}</a>}
      </div>
      <small>© 2023{typeof window !== 'undefined' && `–${new Date().getFullYear()}`} {brand}</small>
    </footer>
  </div>;
}
