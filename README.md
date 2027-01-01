# AI-Toy

个人数字资源导航站与管理工作台——「收藏你的数字世界」。

React 18 + TypeScript + Vite 6 + Zustand + Tailwind CSS 构建的纯静态 SPA（Hash 路由），数据集中维护在仓库内的 `workspace.json`，部署到 EdgeOne Pages。

## 主要功能

- **多级资源空间**：一级页面 → 二级分类 → 网站卡片，支持拖拽排序、批量移动与批量删除
- **全局搜索**：`Ctrl / ⌘ + K` 或 `/` 唤起，支持名称、域名、分类、拼音全拼/首字母与子序列模糊匹配、搜索历史与快捷命令
- **批量导入**：浏览器书签 HTML 或多行 URL 文本，自动去重、按文件夹/名称匹配分类并抓取站点元数据
- **访问统计**：本地访问记录（最多 5000 条）、趋势/占比/时段图表、按页面与分类筛选、CSV 导出、清空（可撤销）
- **链接健康巡检**：服务端检测状态码与重定向地址，失效链接在卡片与资源页标记
- **Logo 自动抓取**：服务端元数据、浏览器直连 HTML 与图片探测三路并行兜底
- **历史快照与撤销**：开发模式下删除/导入/重置前自动快照（最多 10 份）
- **外观**：浅色/深色/跟随系统主题、强调色、布局密度、侧栏折叠；部署版访客偏好（含强调色）仅保存在当前浏览器
- **离线可用**：生产构建注册 Service Worker，缓存应用壳与静态资源，断网时仍可打开已访问过的导航页

## 快速开始

```bash
npm install
npm run dev       # 本地预览 http://localhost:5173
npm run build     # tsc -b && vite build，产物输出到 dist/
npm run preview   # 预览构建产物
npm run lint      # ESLint
npm test          # Vitest（前端、边缘函数与 MCP 契约测试）
npm run mcp       # 启动工作区维护 MCP 服务（stdio）
```

## 数据与运行模式

- 唯一数据源是 [`src/data/workspace.json`](src/data/workspace.json)，结构为 `{ app: "AI-Toy", version: 4, exportedAt, data }`，校验/迁移/归一化统一由 [`src/shared/workspaceSchema.mjs`](src/shared/workspaceSchema.mjs) 提供。
- **本地开发**：使用 localStorage 工作副本，每次改动会回写到 `src/data/workspace.json`（仅本机、带随机令牌校验）；若快照比本地副本新，刷新后以快照为准。
- **部署版本**：构建时将 `workspace.json` 快照固化进产物并只读展示；访客的主题、密度、侧栏折叠与搜索历史单独保存在 localStorage，不会改动共享数据。
- **数据维护与约定**：ID、时间格式、关联关系、MCP 工具用法等详见 [`skills/ai-toy-site/SKILL.md`](skills/ai-toy-site/SKILL.md)；MCP 服务配置见 [`.mcp.json`](.mcp.json)。

## 部署（EdgeOne Pages）

- 仅面向 EdgeOne Pages 部署：`npm run build` 输出 `dist/`，仓库根目录的 [`edge-functions/api/[[default]].js`](edge-functions/api/%5B%5Bdefault%5D%5D.js) 提供边缘函数。
- 可选全局访问统计：在 EdgeOne Pages 项目中绑定 KV 命名空间 `STATS_KV`，并配置环境变量 `VITE_STATS_API_URL=/api`（见 [`.env.example`](.env.example)）；留空则不上报、不拉取。
- 边缘函数路由：`POST /api/visit`、`GET /api/stats`、`GET /api/metadata`、`GET /api/favicon`、`GET /api/link-check`。本地开发时 Vite 中间件会复用元数据/图标/链接检测逻辑。

## 目录结构

```text
src/
  components/     # 布局、弹窗、搜索命令面板、网站卡片、通用 UI
  pages/          # DashboardPage、PageView、StatsPage、SettingsPage
  services/       # 存储、搜索/拼音、元数据、链接巡检、统计 API、快照、偏好、种子数据
  stores/         # useAppStore（业务数据）、useUiStore（界面状态）
  shared/         # workspaceSchema.mjs：前后端与 MCP 共用的数据契约
  data/           # workspace.json 数据快照
  assets/fonts/   # 自托管拉丁子集字体
edge-functions/   # EdgeOne Pages 边缘函数
scripts/          # MCP 服务及其测试
skills/           # 站点维护说明（SKILL.md）
```

## 质量检查

提交前执行 `npm run lint`、`npm test`、`npm run build`；CI 工作流见 [`.github/workflows/ci.yml`](.github/workflows/ci.yml)。
