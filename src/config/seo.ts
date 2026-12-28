import i18n from '../i18n';
import { homeOptions, homeQuestions, models } from './homeContent';
import type { HomeSite } from './homeContent';
import share from '../assets/home/share.jpg';
import logo from '../assets/logo.png';

// Only the canonical public storefront serves the pre-rendered entry.
export const canonical = 'https://nice188.com/';
export const shareImage = new URL(share, canonical).href;
export const shareAlt = i18n.t('home:seo.shareAlt');

export function homeSEOConfig(site: HomeSite, brand: string) {
  const options = homeOptions(site);
  const title = i18n.t('home:seo.title');
  const description = [
    i18n.t('home:seo.description.intro', { brand }),
    options.purchase && i18n.t(options.team ? 'home:seo.description.purchaseWithTeam' : 'home:seo.description.purchase'),
    options.paymentText && i18n.t('home:seo.description.payment', { paymentText: options.paymentText }),
    i18n.t('home:seo.description.operating'),
  ].filter(Boolean).join('');
  const keywords = [brand,
    i18n.t('home:seo.keywords.chatgptMirror'),
    i18n.t('home:seo.keywords.gptRelay'),
    i18n.t('home:seo.keywords.aiRelay'),
    i18n.t('home:seo.keywords.chatgptDirect'),
    i18n.t('home:seo.keywords.claudeMirror'),
    i18n.t('home:seo.keywords.geminiMirror'),
    i18n.t('home:seo.keywords.aggregation'),
    ...models.map(m => m.version),
    options.purchase && i18n.t('home:seo.keywords.dayPass'),
    options.team && i18n.t('home:seo.keywords.teamPlan'),
    options.paymentText].filter(Boolean).join(', ');
  const graph = [
    { '@type': 'Organization', '@id': canonical + '#organization', name: brand, url: canonical, logo: new URL(logo, canonical).href },
    { '@type': 'WebSite', name: brand, url: canonical, inLanguage: i18n.language, publisher: { '@id': canonical + '#organization' } },
    { '@type': 'WebApplication', name: brand, url: canonical, description, applicationCategory: 'ProductivityApplication', operatingSystem: 'Web' },
    { '@type': 'ItemList', name: i18n.t('home:nav.models'), itemListElement: models.map((m, i) => ({ '@type': 'ListItem', position: i + 1, name: m.name + ' · ' + m.version })) },
    { '@type': 'FAQPage', mainEntity: homeQuestions(options).map(q => ({ '@type': 'Question', name: q.question,
      acceptedAnswer: { '@type': 'Answer', text: q.answer } })) },
  ];
  return { title, description, keywords, structuredData: JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }).replace(/</g, '\\u003c') };
}
