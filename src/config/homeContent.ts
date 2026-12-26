import type { SiteModePayload } from '../services/userApi';
import openai from '../assets/home/openai.svg';
import claude from '../assets/home/claude-color.svg';
import gemini from '../assets/home/gemini-color.svg';
import grok from '../assets/home/grok.svg';
import wechat from '../assets/home/wechat.svg';
import alipay from '../assets/home/alipay.svg';

export const models = [
  { name: 'ChatGPT', company: 'OpenAI', icon: openai, version: 'GPT-6.3 Astra',
    description: '本站主推的 GPT 系列，适合日常问答、复杂推理、内容创作和代码开发。' },
  { name: 'Claude', company: 'Anthropic', icon: claude, version: 'Claude 5.5',
    description: '适合阅读长文、提炼会议要点、润色文案，也可以用来审查代码。' },
  { name: 'Gemini', company: 'Google', icon: gemini, version: 'Gemini 4',
    description: '从知识问答到学习研究，帮你梳理资料、比较观点、制定学习计划。' },
  { name: 'Grok', company: 'xAI', icon: grok, version: 'Grok 4.7',
    description: '适合开放式问答和创意构思，试着从不同角度分析同一个问题。' },
];

export const tasks = [
  { name: '日常问答', icon: 'chat' }, { name: '文案写作', icon: 'pen' },
  { name: '代码编程', icon: 'code' }, { name: '学习研究', icon: 'book' },
];

export const defaultAnnouncement = `${models[0].version} 已上线`;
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
    ? { name: '微信支付', icon: wechat }
    : { name: '支付宝', icon: alipay }) : [];
  const paymentText = payments.map(p => p.name).join('、');
  return { memberLink, purchase, redeem, team, payments, paymentText, plans: purchase || redeem,
    speedTest: !!features.speedtest, support: !!features.customer_service, register: !!features.register };
}

interface Question { question: string; answer: string; link?: string; label?: string }

export function homeQuestions(options: HomeOptions) {
  const questions: Question[] = [
    { question: 'NiceAIGC 是 ChatGPT 官网吗？', answer: '不是。NiceAIGC 是独立运营的 ChatGPT 镜像与多模型 AI 聚合平台，提供对话中转服务。本站会员与模型厂商的官方订阅不互通。' },
    { question: '在国内怎么使用 ChatGPT？需要海外账号吗？', answer: '用系统浏览器打开本站，登录 NiceAIGC 账号即可，无需另行注册海外账号。若在微信里打开，请先切换到系统浏览器。' },
    { question: '除了 ChatGPT，其他模型都是怎么集成的？', answer: '本站主打 ChatGPT 系列模型。Claude、Gemini 等其他系列模型通过第三方接入，部分功能可能还不完善，因此更推荐使用 GPT 系列模型。' },
    { question: '支持哪些大模型？', answer: `目前提供 ${models.map(model => model.version).join('、')} 等模型，具体版本和可用功能以对话页为准。` },
    { question: '开通会员后，所有模型都能无限使用吗？', answer: '不同套餐的模型范围、使用次数和有效期不同，请在会员中心核对当前权益。' },
  ];
  if (options.purchase) {
    questions.push({ question: '有没有低价天卡，可以先体验一天吗？', answer: '可以。首次体验或临时使用可选择低价天卡，长期使用可按需求挑选不同等级和时长的套餐。', link: options.memberLink('subscription'), label: '查看套餐' });
    if (options.paymentText) questions.push({ question: '支持哪些国内支付方式？', answer: `当前支持${options.paymentText}，可用渠道以结算页为准。` });
  }
  questions.push({ question: '怎么查看订单和会员有效期？', answer: '登录会员中心可查看套餐状态与有效期，付款记录可在「我的订单」中查询。', link: options.memberLink('orders'), label: '订单记录' });
  if (options.team) questions.push({ question: '团队套餐需要共享账号吗？', answer: '不需要。每位成员使用自己的账号，额度按账号计算。团队管理页不能查看其他成员的聊天记录。个人套餐尚未到期时，需等套餐结束后再加入团队。' });
  questions.push(
    { question: '手机和电脑可以同步聊天记录吗？', answer: '支持多端同步，登录同一账号即可接着聊。', link: links.download, label: '下载客户端' },
    { question: '可以使用 AI 生成图片吗？', answer: '可以使用对话页中支持绘图的模型。专业绘图也可以使用 NiceArt，按量独立计费，不包含在本站会员套餐内。', link: links.art, label: '打开 NiceArt' },
    { question: '聊天记录需要自己备份吗？', answer: '建议及时复制或导出重要对话并在本地保存。请勿在对话中提交密码、验证码等敏感资料。' },
    { question: '平台运营多久了？遇到问题怎么处理？', answer: 'NiceAIGC 自 2023 年 3 月起运营。反馈问题时请说明故障时间和错误提示，不要发送密码或验证码。', link: options.support ? options.memberLink('support') : undefined, label: '联系在线客服' },
  );
  return questions;
}
