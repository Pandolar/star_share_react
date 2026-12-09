# StarShare 前端

StarShare 的网页端：用户前台（套餐购买、卡密兑换、用户中心、团队、客服）、管理后台、代理控制台，以及白牌和代理站点的展示。后端在独立仓库 `star`。

> 本文只描述框架和约定，不记录字段、配置值、接口参数等细节——这些变化频繁，**以代码为准**。历史变更看 `git log`。

## 技术栈

- React 19 · TypeScript · CRA + CRACO · React Router 7
- HeroUI v2（UI 组件）· Tailwind CSS（布局）· Lucide（图标）
- 包管理只用 **pnpm**

## 目录结构

```
src/
  App.tsx            全部路由（页面按需懒加载）
  pages/             页面：用户前台、auth/、user/、admin/（管理后台）、distributor/（代理控制台）、embed/
  components/        组件：通用组件，以及 admin/、distributor/、site/、user/、chat/ 等分区
  services/          接口调用：adminApi（管理员）、distributorApi / siteApi（代理端）、userApi（普通用户）等
  contexts/          全局状态：管理员登录与权限、白牌/站点模式等
  types/             类型定义
  config/            少量前端常量（不决定售价和权限）
  utils/  hooks/  styles/
  setupProxy.js      开发时把 /star/*、/u/* 转发到后端
public/              静态页面、Service Worker、脚本（js/ns_nextc.js 由 nsjs 仓库构建后复制进来）
build/               生产构建产物，随代码一起提交
```

三套界面：

- 用户前台：`/`、`/login`、`/user-center` 等。站点模式（自营 / 白牌 / 代理站）由后端按访问域名返回，前端只负责展示。
- 管理后台：`/star-admin/*`。菜单和按钮按管理员权限显示，真正的权限校验在后端。
- 代理控制台：`/distributor/*`。

## 开发

```bash
pnpm install
BROWSER=none pnpm start              # http://localhost:3000，默认连 http://localhost:18188 的后端
# 连别的后端：REACT_APP_PROXY_TARGET=http://host:port pnpm start
```

检查：

```bash
pnpm type-check
pnpm lint
CI=false pnpm build
```

## 构建与发布

- 静态资源 CDN 域名在 `.env.production`，构建时写入产物；页面入口、Service Worker 和接口仍走本站同源。
- 发布流程：构建 → 提交 `build/` 并推送 master → 服务器执行 `deploy-star-share.sh`（从 GitHub 拉取，校验后原子切换）。
- master 推送后，GitHub Actions（`.github/workflows/frontend-build.yml`）会重新构建，核对提交的产物是否一致。

## 开发约定

- 管理后台和代理控制台的交互控件用 HeroUI 组件；确认操作用 `Modal`；不要在 `Card` 里再套 `Card`。
- 新增后台页面需要同时改：页面文件、`App.tsx` 路由、对应 Layout 菜单，以及需要的 API 服务和类型。
- 价格、权限、站点归属一律以后端返回为准，前端不做最终判断。
- 页面 SEO（标题、描述、分享卡片）用 `components/SEOHead.tsx`，各页配置集中在 `config/seo.ts`。
- 测试文件不提交、不推送。
- 本文件只写框架；功能用法和变更说明不要写进 README。
