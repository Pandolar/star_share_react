import i18n from '../i18n';
import type { SiteModePayload } from '../services/userApi';
import openai from '../assets/home/openai.svg';
import claude from '../assets/home/claude-color.svg';
import gemini from '../assets/home/gemini-color.svg';
import grok from '../assets/home/grok.svg';
import wechat from '../assets/home/wechat.svg';
import alipay from '../assets/home/alipay.svg';

export const models = [
  { name: 'ChatGPT', company: 'OpenAI', icon: openai, version: 'GPT-6.3 Astra',
    get description() { return i18n.t('home:models.chatgpt'); } },
  { name: 'Claude', company: 'Anthropic', icon: claude, version: 'Claude 5.5',
    get description() { return i18n.t('home:models.claude'); } },
  { name: 'Gemini', company: 'Google', icon: gemini, version: 'Gemini 4',
    get description() { return i18n.t('home:models.gemini'); } },
  { name: 'Grok', company: 'xAI', icon: grok, version: 'Grok 4.7',
    get description() { return i18n.t('home:models.grok'); } },
];

export const tasks = [
  { get name() { return i18n.t('home:tasks.qa'); }, icon: 'chat' },
  { get name() { return i18n.t('home:tasks.writing'); }, icon: 'pen' },
  { get name() { return i18n.t('home:tasks.coding'); }, icon: 'code' },
  { get name() { return i18n.t('home:tasks.study'); }, icon: 'book' },
];

export const defaultAnnouncement = i18n.t('home:announcement.default', { version: models[0].version });
export const links = {
  speedTest: '/sharespeedtest',
  download: 'https://app.niceaigc.net',
  guide: 'https://dqr.cn/oCygyY/qvRrPMe',
  art: 'https://art.nice188.com',
};

const appOrigin = 'https://node3.nice188.com';
export const appLink = (path: string) => `${appOrigin}${path.startsWith('/') ? path : `/${path}`}`;

export type HomeSite = Pick<SiteModePayload, 'features' | 'status' | 'payment_methods' | 'logo_url'>;

export interface HomeOptions {
  memberLink: (tab?: 'subscription' | 'orders' | 'team' | 'support') => string;
  purchase: boolean;
  redeem: boolean;
  team: boolean;
  payments: { name: string; icon: string }[];
  paymentText: string;
  plans: boolean;
  speedTest: boolean;
  support: boolean;
  register: boolean;
}

export function homeOptions({ features, status, payment_methods }: HomeSite, signedIn = false): HomeOptions {
  const memberLink: HomeOptions['memberLink'] = tab => {
    const target = tab ? `/user-center?tab=${tab}` : '/user-center';
    return appLink(signedIn ? target : `/login?fromurl=${encodeURIComponent(target)}`);
  };
  const purchase = status === 'active' && !!features.online_purchase;
  const redeem = status === 'active' && !!features.cdk_exchange;
  const team = purchase && !!features.team;
  const payments = purchase ? payment_methods.map(method => method === 'wxpay'
    ? { name: i18n.t('home:paymentMethod.wxpay'), icon: wechat }
    : { name: i18n.t('home:paymentMethod.alipay'), icon: alipay }) : [];
  const paymentText = payments.map(p => p.name).join(i18n.language === 'zh-CN' ? '、' : ', ');
  return { memberLink, purchase, redeem, team, payments, paymentText, plans: purchase || redeem,
    speedTest: !!features.speedtest, support: !!features.customer_service, register: !!features.register };
}

interface Question { question: string; answer: string; link?: string; label?: string }

export function homeQuestions(options: HomeOptions) {
  const versions = models.map(model => model.version).join(i18n.language === 'zh-CN' ? '、' : ', ');
  const questions: Question[] = [
    { question: i18n.t('home:faq.official.q'), answer: i18n.t('home:faq.official.a') },
    { question: i18n.t('home:faq.domestic.q'), answer: i18n.t('home:faq.domestic.a') },
    { question: i18n.t('home:faq.models.q'), answer: i18n.t('home:faq.models.a') },
    { question: i18n.t('home:faq.availableModels.q'), answer: i18n.t('home:faq.availableModels.a', { versions }) },
    { question: i18n.t('home:faq.unlimited.q'), answer: i18n.t('home:faq.unlimited.a') },
  ];
  if (options.purchase) {
    questions.push({ question: i18n.t('home:faq.dayCard.q'), answer: i18n.t('home:faq.dayCard.a'), link: options.memberLink('subscription'), label: i18n.t('home:faq.viewPlans') });
    if (options.paymentText) questions.push({ question: i18n.t('home:faq.payment.q'), answer: i18n.t('home:faq.payment.a', { paymentText: options.paymentText }) });
  }
  questions.push({ question: i18n.t('home:faq.orders.q'), answer: i18n.t('home:faq.orders.a'), link: options.memberLink('orders'), label: i18n.t('home:faq.orderRecords') });
  if (options.team) questions.push({ question: i18n.t('home:faq.team.q'), answer: i18n.t('home:faq.team.a') });
  questions.push(
    { question: i18n.t('home:faq.sync.q'), answer: i18n.t('home:faq.sync.a'), link: links.download, label: i18n.t('home:faq.downloadClient') },
    { question: i18n.t('home:faq.image.q'), answer: i18n.t('home:faq.image.a'), link: links.art, label: i18n.t('home:faq.openNiceArt') },
    { question: i18n.t('home:faq.backup.q'), answer: i18n.t('home:faq.backup.a') },
    { question: i18n.t('home:faq.operation.q'), answer: i18n.t('home:faq.operation.a'), link: options.support ? options.memberLink('support') : undefined, label: i18n.t('home:faq.contactSupport') },
  );
  return questions;
}
