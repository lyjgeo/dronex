# 项目上下文

### 版本技术栈

- **Framework**: Next.js 16 (App Router)
- **Core**: React 19
- **Language**: TypeScript 5
- **UI 组件**: shadcn/ui (基于 Radix UI)
- **Styling**: Tailwind CSS 4

## 目录结构

```
├── public/                 # 静态资源
├── scripts/                # 构建与启动脚本
│   ├── build.sh            # 构建脚本
│   ├── dev.sh              # 开发环境启动脚本
│   ├── prepare.sh          # 预处理脚本
│   └── start.sh            # 生产环境启动脚本
├── src/
│   ├── app/                # 页面路由与布局
│   ├── components/ui/      # Shadcn UI 组件库
│   ├── hooks/              # 自定义 Hooks
│   ├── lib/                # 工具库
│   │   └── utils.ts        # 通用工具函数 (cn)
│   └── server.ts           # 自定义服务端入口
├── next.config.ts          # Next.js 配置
├── package.json            # 项目依赖管理
└── tsconfig.json           # TypeScript 配置
```

- 项目文件（如 app 目录、pages 目录、components 等）默认初始化到 `src/` 目录下。

## 包管理规范

**仅允许使用 pnpm** 作为包管理器，**严禁使用 npm 或 yarn**。
**常用命令**：
- 安装依赖：`pnpm add <package>`
- 安装开发依赖：`pnpm add -D <package>`
- 安装所有依赖：`pnpm install`
- 移除依赖：`pnpm remove <package>`

## 开发规范

### 编码规范

- 默认按 TypeScript `strict` 心智写代码；优先复用当前作用域已声明的变量、函数、类型和导入，禁止引用未声明标识符或拼错变量名。
- 禁止隐式 `any` 和 `as any`；函数参数、返回值、解构项、事件对象、`catch` 错误在使用前应有明确类型或先完成类型收窄，并清理未使用的变量和导入。

### next.config 配置规范

- 配置的路径不要写死绝对路径，必须使用 path.resolve(__dirname, ...)、import.meta.dirname 或 process.cwd() 动态拼接。

### Hydration 问题防范

1. 严禁在 JSX 渲染逻辑中直接使用 typeof window、Date.now()、Math.random() 等动态数据。**必须使用 'use client' 并配合 useEffect + useState 确保动态内容仅在客户端挂载后渲染**；同时严禁非法 HTML 嵌套（如 <p> 嵌套 <div>）。
2. **禁止使用 head 标签**，优先使用 metadata，详见文档：https://nextjs.org/docs/app/api-reference/functions/generate-metadata
   1. 三方 CSS、字体等资源可在 `globals.css` 中顶部通过 `@import` 引入或使用 next/font
   2. preload, preconnect, dns-prefetch 通过 ReactDOM 的 preload、preconnect、dns-prefetch 方法引入
   3. json-ld 可阅读 https://nextjs.org/docs/app/guides/json-ld

## UI 设计与组件规范 (UI & Styling Standards)

- 模板默认预装核心组件库 `shadcn/ui`，位于`src/components/ui/`目录下
- Next.js 项目**必须默认**采用 shadcn/ui 组件、风格和规范，**除非用户指定用其他的组件和规范。**

## SkyQuest UAV 复刻架构

- 本项目按用户指定保留 SkyQuest UAV 原站 HTML 结构、内容区块和 CSS；原站视觉优先于默认组件风格。
- `data/products/`、`data/collections/`、`data/articles/`、`data/pages/`、`data/policies/` 是唯一内容数据源，页面通过 `src/lib/repositories/` 读取，不在组件中重复硬编码商品或文章。
- `public/skyquest/images/` 与 `public/skyquest/fonts/` 为对应原站素材；原始 URL、下载状态和字节数见 `data/audit/assets.json`、`data/audit/fonts.json`。
- 原站可执行内联脚本必须以 `type="text/sq-script"` 惰性输出，由 `src/components/source-runtime.tsx` 在 React 水合后执行。禁止恢复为 SSR 阶段直接执行，否则会再次产生 DOM 水合不一致。
- 原站配置器通过本地 fetch 适配器接入 `CartProvider`，只写 `skyquest-demo-cart-v1` localStorage；禁止恢复原站 `/cart/add.js` 网络请求、真实订单或支付。
- Supabase 公共连接配置使用 `NEXT_PUBLIC_SUPABASE_URL` 与 `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`（兼容 `NEXT_PUBLIC_SUPABASE_ANON_KEY`）；浏览器严禁使用 Service Role Key。
- 管理状态存放在独立的 `public.storefront_admin_state` 单行 JSONB 表中，只保存产品覆盖和店铺设置；不得覆盖既有 `products`、`orders`、`payments`、SKU 或 DJI 导入数据。
- `/admin/login` 使用现有 Supabase Auth 用户密码登录，并查询 `public.user_roles` 的 `admin` / `super_admin` 角色；表的 RLS 是写权限最终边界，只有管理员可插入或更新。
- 远端状态同步到本地 localStorage 仅用于前台运行时缓存；Supabase 已配置时保存必须先成功写入远端，失败要显示错误，不得显示保存成功。

## 本地后台与前台同步

- `/admin` 提供总览、产品列表与编辑、订单、客户、内容、目录分析和设置页面；共用 `src/components/admin/shell.tsx` 与 `src/app/admin/admin.css`。
- 后台修改只持久化到版本化 localStorage `dronex-admin-state-v1`，不是跨设备数据库。`src/lib/admin/store.ts` 定义 Repository 边界、状态清洗与商品覆盖函数；`src/components/admin-provider.tsx` 统一向后台和前台广播状态。
- 可编辑字段仅包括产品标题、发布状态、产品可供货状态、变体价格和变体可供货状态，以及店铺名称、邮箱、地址和前台公告。价格内部以美分整数保存，后台表单以 USD 显示。
- 产品卡片、集合、详情 DOM、普通商品提交、批量配置器和购物车必须共用覆盖逻辑。新增商品购买路径时，不得直接绕过 `localAdminRepository` / `applyStorefrontVariantOverride` 使用原始价格。
- 原站无可核实库存数量，因此只管理有货/缺货；订单与客户没有真实来源时保持空状态。禁止生成模拟订单、客户、销售额、库存量或支付成功结果。
- `supabase/migrations/007_storefront_admin_state.sql` 新增独立管理状态表；上线前必须先处理旧库 005/006 已执行但迁移历史未登记的问题，不能重跑这两份 SQL。当前 Admin UI 先通过 Supabase Auth + RLS 保护写操作；在启用敏感后台数据前，必须补齐基于 `@supabase/ssr` 的服务端会话与路由保护。不要把浏览器 localStorage 当作共享后端或认证机制。

- `data/audit/site-inventory.json` 是原站 134 个入口的权威清单，`delivery-report.json` 汇总最终数量和验证结果。

## 运行与审计

- 开发：`pnpm install && pnpm dev`，端口由 `DEPLOY_RUN_PORT` 决定。
- 生产：`pnpm build && pnpm start`。
- 重新提取：`node scripts/skyquest/extract.mjs && node scripts/skyquest/localize-fonts.mjs`。扫描器使用 `/tmp/skyquest-cache` 缓存并限制请求速率。
- 内容/链接/素材审计：`node scripts/skyquest/content-audit.mjs`。
- 全路由 HTTP 审计：`node scripts/skyquest/http-audit.mjs`。
- 浏览器交互审计：`pnpm exec playwright test --config=playwright.config.cjs --reporter=json > data/audit/browser-results.json 2>&1`。
- 汇总报告：`node scripts/skyquest/finalize-report.mjs --build-passed`（仅在本次生产构建确实通过后使用）。
