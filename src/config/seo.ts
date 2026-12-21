import { homeOptions, homeQuestions, models } from './homeContent';
import type { HomeSite } from './homeContent';
import share from '../assets/home/share.jpg';
import logo from '../assets/logo.png';

// Only the canonical public storefront serves the pre-rendered entry.
export const canonical = 'https://nice188.com/';
export const shareImage = new URL(share, canonical).href;
export const shareAlt = 'NiceAIGC · ChatGPT、Claude、Gemini、Grok 多模型 AI 聚合平台';

export function homeSEOConfig(site: HomeSite, brand: string) {
  const options = homeOptions(site);
  const title = 'NiceAIGC | ChatGPT、Claude、Gemini 国内镜像直连与 AI 中转';
  const description = [
    `${brand} 是一站式 ChatGPT 镜像与 AI 对话中转平台，国内直连 GPT、Claude、Gemini 和 Grok，用于问答、写作、编程和学习研究。`,
    options.purchase && `提供低价天卡、多等级会员${options.team ? '和团队套餐' : ''}。`,
    options.paymentText && `支持${options.paymentText}。`,
    '自 2023 年 3 月起运营。',
  ].filter(Boolean).join('');
  const keywords = [brand, 'ChatGPT 镜像站', 'GPT 中转', 'AI 中转', 'ChatGPT 国内直连', 'Claude 镜像', 'Gemini 镜像',
    '多模型 AI 聚合平台', ...models.map(m => m.version), options.purchase && '低价天卡', options.team && '团队套餐', options.paymentText].filter(Boolean).join(', ');
  const graph = [
    { '@type': 'Organization', '@id': canonical + '#organization', name: brand, url: canonical, logo: new URL(logo, canonical).href },
    { '@type': 'WebSite', name: brand, url: canonical, inLanguage: 'zh-CN', publisher: { '@id': canonical + '#organization' } },
    { '@type': 'WebApplication', name: brand, url: canonical, description, applicationCategory: 'ProductivityApplication', operatingSystem: 'Web' },
    { '@type': 'ItemList', name: '模型广场', itemListElement: models.map((m, i) => ({ '@type': 'ListItem', position: i + 1, name: m.name + ' · ' + m.version })) },
    { '@type': 'FAQPage', mainEntity: homeQuestions(options).map(q => ({ '@type': 'Question', name: q.question,
      acceptedAnswer: { '@type': 'Answer', text: q.answer } })) },
  ];
  return { title, description, keywords, structuredData: JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }).replace(/</g, '\\u003c') };
}
