export interface AdminNavItem {
  key: string;
  label: string;
  path: string;
  icon: string;
  permission?: string;
  anyOf?: string[];
  keywords?: string[];
  hidden?: boolean;
}

export interface AdminNavGroup {
  key: string;
  label: string;
  icon: string;
  items: AdminNavItem[];
}

export const adminNavigation: AdminNavGroup[] = [
  {
    key: 'overview',
    label: '系统总览',
    icon: 'activity',
    items: [
      { key: 'performance', label: '性能数据中心', path: '/star-admin/overview/performance', icon: 'activity', permission: 'performance.read', keywords: ['性能', '耗时', '限速', '失败率', '登录', '监控', '告警', 'resource'] },
      { key: 'operations', label: '运营数据中心', path: '/star-admin/overview/operations', icon: 'chart', permission: 'dashboard.read', keywords: ['运营', '收入', '订单', '用户', '用量', '模型', '趋势'] },
    ],
  },
  {
    key: 'user-access',
    label: '用户与权益',
    icon: 'users',
    items: [
      { key: 'users', label: '用户管理', path: '/star-admin/users', icon: 'users', permission: 'user.read', keywords: ['用户', '邮箱', '归属', '注册', '账号'] },
      { key: 'user-packages', label: '用户套餐', path: '/star-admin/user-packages', icon: 'badge', permission: 'user_package.read', keywords: ['套餐权益', '到期', '延期', '冻结'] },
      { key: 'packages', label: '套餐管理', path: '/star-admin/packages', icon: 'package', permission: 'package.read', keywords: ['价格', '商品', '等级'] },
      { key: 'teams', label: '团队管理', path: '/star-admin/teams', icon: 'team', permission: 'team.read', keywords: ['席位', '成员', '共享'] },
      { key: 'cdk', label: 'CDK 管理', path: '/star-admin/cdk', icon: 'card', permission: 'cdk.read', keywords: ['卡密', '兑换码', '批量'] },
    ],
  },
  {
    key: 'growth',
    label: '交易与增长',
    icon: 'growth',
    items: [
      { key: 'orders', label: '订单管理', path: '/star-admin/orders', icon: 'cart', permission: 'order.read', keywords: ['支付', '退款', '履约', '账单'] },
      { key: 'invoices', label: '开票管理', path: '/star-admin/invoices', icon: 'receipt', permission: 'invoice.read', keywords: ['发票', '税号', '财务'] },
      { key: 'invites', label: '邀请与返现', path: '/star-admin/invites', icon: 'gift', anyOf: ['invite.policy.read', 'invite.cashback.read', 'invite.analytics.read', 'invite.reward.read', 'invite.withdrawal.read'], keywords: ['邀请', '奖励', '提现', '返利'] },
    ],
  },
  {
    key: 'channels',
    label: '渠道与站点',
    icon: 'store',
    items: [
      { key: 'distributors', label: '分销商', path: '/star-admin/distributors', icon: 'users', permission: 'distributor.read', keywords: ['代理', '余额', '佣金', '客户'] },
      { key: 'sites', label: '站点管理', path: '/star-admin/sites', icon: 'store', permission: 'site.read', keywords: ['域名', '自营', '白牌', '定价'] },
      { key: 'distributor-customers', label: '分销客户', path: '/star-admin/distributor-customers', icon: 'users', permission: 'distributor.read', keywords: ['归属', '客户列表'], hidden: true },
      { key: 'distributor-orders', label: '分销订单', path: '/star-admin/distributor-orders', icon: 'cart', permission: 'commission.read', keywords: ['代理订单'], hidden: true },
      { key: 'commissions', label: '分销对账', path: '/star-admin/commissions', icon: 'receipt', permission: 'commission.read', keywords: ['分账', '收入', '成本', '冲正'] },
      { key: 'withdrawals', label: '提现管理', path: '/star-admin/withdrawals', icon: 'wallet', permission: 'distributor.withdrawal.manage', keywords: ['打款', '收款', '审核'] },
    ],
  },
  {
    key: 'service-content',
    label: '客服与内容',
    icon: 'headphones',
    items: [
      { key: 'customer-service', label: '在线客服', path: '/star-admin/service', icon: 'headphones', permission: 'customer_service.conversation.read', keywords: ['对话', '聊天', '草稿', 'AI 助手', '管理员'] },
      { key: 'products', label: '客服产品接入', path: '/star-admin/products', icon: 'layers', permission: 'customer_service.knowledge.manage', keywords: ['产品', '密钥', '上下文', 'widget'] },
      { key: 'feedback', label: '工单管理', path: '/star-admin/feedback', icon: 'message', permission: 'feedback.read', keywords: ['反馈', '工单', '问题'] },
      { key: 'articles', label: '文章管理', path: '/star-admin/articles', icon: 'file', permission: 'article.read', keywords: ['帮助', '内容', '发布', '公告'] },
    ],
  },
  {
    key: 'system',
    label: '系统管理',
    icon: 'settings',
    items: [
      { key: 'settings', label: '系统配置', path: '/star-admin/settings', icon: 'settings', permission: 'config.read', keywords: ['设置', '配置', '参数', '邮件', '支付', '快捷回复'] },
      { key: 'administrators', label: '管理员与角色', path: '/star-admin/administrators', icon: 'shield', permission: 'administrator.account.read', keywords: ['权限', '员工', 'MFA', '角色'] },
      { key: 'audit-logs', label: '审计日志', path: '/star-admin/audit-logs', icon: 'scroll', permission: 'audit.read', keywords: ['变更', '操作记录', '管理员审计'] },
      { key: 'runtime-logs', label: '运行日志', path: '/star-admin/runtime-logs', icon: 'file-search', permission: 'runtime_log.read', keywords: ['错误', '日志', '请求ID'] },
      { key: 'security', label: '账号安全', path: '/star-admin/security', icon: 'key', keywords: ['密码', '登录设备', '安全', '二次验证'] },
    ],
  },
];

export const flatAdminNavigation = adminNavigation.flatMap((g) =>
  g.items.map((item) => ({ ...item, groupKey: g.key, groupLabel: g.label })),
);

export function isNavAllowed(
  can: (p?: string) => boolean,
  canAny: (...p: string[]) => boolean,
  item: AdminNavItem,
): boolean {
  return item.anyOf?.length ? canAny(...item.anyOf) : can(item.permission);
}

export function allowedNavigation(
  can: (p?: string) => boolean,
  canAny: (...p: string[]) => boolean,
): AdminNavGroup[] {
  return adminNavigation
    .map((group) => ({ ...group, items: group.items.filter((item) => isNavAllowed(can, canAny, item)) }))
    .filter((group) => group.items.length > 0);
}

export function findActiveItem(
  pathname: string,
): { item: (typeof flatAdminNavigation)[number]; group: AdminNavGroup } | null {
  const items = flatAdminNavigation.filter((i) => !i.hidden);
  let best: null | (typeof flatAdminNavigation)[number] = null;
  for (const item of items) {
    if (
      pathname === item.path ||
      pathname.startsWith(item.path + '/') ||
      (item.path === '/star-admin/overview/operations' && pathname === '/star-admin/overview') ||
      (item.path === '/star-admin/users' && pathname === '/star-admin/users-old')
    ) {
      if (!best || item.path.length > best.path.length) best = item;
    }
  }
  if (!best) return null;
  const group = adminNavigation.find((g) => g.key === best!.groupKey)!;
  return { item: best, group };
}

export function defaultAdminPath(can: (p?: string) => boolean): string {
  if (can('performance.read')) return '/star-admin/overview/performance';
  if (can('dashboard.read')) return '/star-admin/overview/operations';
  for (const group of adminNavigation) {
    const item = group.items.find(
      (i) => !i.hidden && (i.anyOf?.length ? i.anyOf.some((p) => can(p)) : can(i.permission)),
    );
    if (item) return item.path;
  }
  return '/star-admin/security';
}
