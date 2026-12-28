import { Fragment, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { appLink, homeOptions, homeQuestions, links } from '../../config/homeContent';
import type { HomeOptions, HomeSite } from '../../config/homeContent';
import type { HomeInfo } from '../../types/homeInfo';
import { Announcement, Brand, Hero, Navigation, Start } from './Hero';
import { Icon, Symbols } from './Icons';
import ModelCatalog from './ModelCatalog';
import selfLogo from '../../assets/logo.png';

function Services({ options }: { options: HomeOptions }) {
  const { t } = useTranslation('home');
  const { speedTest, paymentText, team, plans } = options;
  const items = [
    speedTest ? ['speed', t('services.directTitle'), t('services.directDesc'), links.speedTest] : ['chat', t('nav.models'), t('services.modelsDesc'), '#models'],
    paymentText ? ['wallet', t('services.payTitle'), t('services.payDesc'), '#plans'] : ['book', t('nav.steps'), t('services.startDesc'), '#steps'],
    ['devices', t('services.syncTitle'), t('services.syncDesc'), links.download],
    team ? ['team', t('services.teamTitle'), t('services.teamDesc'), '#plans'] : plans && !paymentText
      ? ['crown', t('nav.plans'), t('services.plansDesc'), '#plans'] : ['headset', t('nav.faq'), t('services.faqDesc'), '#faq'],
  ];
  return <section className="benefits" id="service" aria-label={t('services.ariaLabel')}><div className="wrap">
    {items.map(([icon, title, detail, href]) => {
      const content = <><Icon name={icon} /><div><h3>{title}</h3><p>{detail}</p></div></>;
      return <a key={title} href={href}>{content}</a>;
    })}
  </div></section>;
}

function Plans({ options }: { options: HomeOptions }) {
  const { t } = useTranslation('home');
  const { purchase, team, redeem, payments } = options;
  return <section className="plans" id="plans"><div className="wrap section">
    <div className="section-head">
      <div><h2>{t('nav.plans')}</h2>
        {purchase && <p>{t('plans.description')}</p>}
      </div>
      {payments.length > 0 && <div className="pay">{payments.map(({ name, icon }) => (
        <Fragment key={name}><img src={icon} alt="" />{name}</Fragment>
      ))}</div>}
    </div>
    {purchase && <div className="plan-grid">
      <article>
        <span>{t('plans.personalBadge')}</span><h3>{t('plans.personalTitle')}</h3>
        <p>{t('plans.personalDesc')}</p>
        <ul><li>{t('plans.personalF1')}</li><li>{t('plans.personalF2')}</li><li>{t('plans.personalF3')}</li></ul>
        <a className="btn primary-action" href={options.memberLink('subscription')}>{t('plans.personalCta')} <Icon name="arrow" /></a>
      </article>
      {team && <article>
        <span>{t('plans.teamBadge')}</span><h3>{t('plans.teamTitle')}</h3>
        <p>{t('plans.teamDesc')}</p>
        <ul><li>{t('plans.teamF1')}</li><li>{t('plans.teamF2')}</li><li>{t('plans.teamF3')}</li></ul>
        <a className="btn secondary-action" href={options.memberLink('team')}>{t('plans.teamCta')} <Icon name="arrow" /></a>
      </article>}
    </div>}
    {redeem && <div className="redeem">{t('plans.redeemPrefix')}<a href={appLink('/redeem')}>{t('plans.redeemAction')} <Icon name="external" /></a></div>}
  </div></section>;
}

function Steps({ options, signedIn }: { options: HomeOptions; signedIn: boolean }) {
  const { t } = useTranslation('home');
  const create = !signedIn && options.register;
  return <section id="steps" className="wrap section split">
    <div><h2>{t('nav.steps')}</h2><a className="text-link" href={links.guide}>{t('steps.guide')} <Icon name="external" /></a></div>
    <ol>
      <li>
        <h3><a href={signedIn ? options.memberLink() : create ? appLink('/register') : appLink('/login')}>
          {signedIn ? t('steps.signedIn') : create ? t('steps.signUp') : t('steps.login')} <Icon name="external" />
        </a></h3>
        <p>{create && t('steps.registerHint')}{t('steps.sameAccount')}</p>
      </li>
      {options.plans && <li>
        <h3><a href="#plans">{t('steps.chooseMethod')} <Icon name="arrow" /></a></h3>
        <p>{[options.purchase && t('steps.purchaseOption'), options.redeem && t('steps.redeemOption')].filter(Boolean).join(t('steps.or'))}{t('steps.activateSuffix')}
          {options.team && t('steps.teamInviteNote')}</p>
      </li>}
      {options.speedTest && <li>
        <h3><a href={links.speedTest}>{t('steps.openChat')} <Icon name="external" /></a></h3>
        <p>{t('steps.openChatDesc')}</p>
      </li>}
    </ol>
  </section>;
}

function Questions({ options }: { options: HomeOptions }) {
  const { t } = useTranslation('home');
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  return <section id="faq" className="wrap section split">
    <div><h2>{t('nav.faq')}</h2>
      {options.support && <a className="text-link" href={options.memberLink('support')}>{t('questions.contactSupport')} <Icon name="external" /></a>}
    </div>
    <div className="questions">
      {homeQuestions(options).map(({ question, answer, link, label }, index) => {
        const open = openIndex === index;
        const panelId = `faq-panel-${index}`;
        const buttonId = `faq-question-${index}`;
        return (
          <div className={`question${open ? ' open' : ''}`} key={question}>
            <button type="button" className="question-toggle" id={buttonId} aria-expanded={open} aria-controls={panelId}
              onClick={() => setOpenIndex(open ? null : index)}>
              <span>{question}</span>
              <span className="question-mark" aria-hidden="true" />
            </button>
            <div className="question-panel" id={panelId} role="region" aria-labelledby={buttonId} aria-hidden={!open}>
              <div className="question-body">
                <p>{answer}{link && <a href={link}>{label}</a>}</p>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  </section>;
}

interface LandingProps { site: HomeSite; brand: string; signedIn: boolean; info: HomeInfo }

export default function Landing({ site, brand, signedIn, info }: LandingProps) {
  const { t } = useTranslation('home');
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
      {options.speedTest && <section className="closing"><h2>{t('closing.title')}</h2><Start options={options} /></section>}
    </main>
    <footer className="wrap">
      <Brand logo={logo} brand={brand} />
      <div>
        <a href={options.memberLink()}>{t('nav.memberCenter')}</a>
        {options.redeem && <a href={appLink('/redeem')}>{t('footer.redeem')}</a>}
        {options.support && <a href={options.memberLink('support')}>{t('nav.support')}</a>}
        {email && <a href={`mailto:${email}`}>{email}</a>}
        {icp && <a href="https://beian.miit.gov.cn/">{icp}</a>}
      </div>
      <small>© 2023–2027 {brand}</small>
    </footer>
  </div>;
}
