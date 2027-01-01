---
name: ai-toy-site
description: 维护 AI-Toy 导航站的页面、分类与网站数据。用于通过 MCP 工具或直接编辑 src/data/workspace.json 增删改站点条目、调整排序、处理 ID/时间/URL 约定、本地预览回写与构建发布。
---

# AI-Toy 站点维护

## 项目与数据流

- 技术栈：React 18 + TypeScript + Vite + Zustand + Tailwind，纯静态站点。
- 唯一数据源：[src/data/workspace.json](../../src/data/workspace.json)，结构为 `{ app: "AI-Toy", version: 4, exportedAt, data }`，`data` 包含 `pages`、`categories`、`websites`、`visitRecords`、`settings`、`dashboardLayout`、`updatedAt`。旧版 `version: 1` / `version: 2` / `version: 3` 数据在加载/导入/读写时会自动迁移为 v4（前端迁移前会把原始数据备份到 localStorage 的 `ai-toy:pre-migration-backup`，MCP 首次写入前会备份为 `workspace.json.v1.bak`）。
- 部署版本（`npm run build`）从打包进去的 workspace.json 快照只读展示，不读写工作区 localStorage；访客的主题、强调色、密度、侧栏折叠与搜索历史作为本地展示偏好单独保存在 `ai-toy:visitor-preferences:v1` / `ai-toy:search-history:v1`，不会修改共享快照。
- 本地开发（`npm run dev`）会在 localStorage 中维护工作副本，每次改动通过 `/__dev/workspace` 回写 workspace.json；如果 workspace.json 比 localStorage 新（例如被 MCP 或手动修改），刷新页面会自动以快照为准。
- 推送 git 后由 EdgeOne 自动构建部署。

## 数据约定

- ID 固定规则：`前缀_三位序号`，类型独立递增。页面 `page_001`、分类 `cat_001`、网站 `web_001`、访问记录 `visit_001`。新 ID 取该类型现有最大序号 +1，不要使用随机串或时间戳。访问记录允许保留外部上报的唯一 id（例如 `visit_web_001_1700000000000`）以保持幂等，缺失或重复时自动补顺序 ID。
- 访问记录仅保留 `{ id, websiteId, visitedAt }`；v2 起不再冗余保存 `pageId` / `categoryId`，页面与分类归属以网站当前归属为准。
- `createdAt` 格式固定为 `YYYY-MM-DD HH:mm:ss`（本地时间），不要写毫秒时间戳；旧数据加载时会自动转换。
- 网站的 `githubUrl` 为开源项目的 GitHub 仓库地址（http/https），非开源保持空字符串；卡片会显示开源标记并可点击跳转仓库。
- 网站的 `vendor` 为厂商名称，未标注厂商时保持空字符串；非空时导航卡片会显示厂商标签。
- `updatedAt` / `exportedAt` 仍为 ISO 字符串（`new Date().toISOString()`）。
- 关联关系必须完整：网站的 `pageId` 必须等于其 `categoryId` 所属分类的 `pageId`；删除页面/分类/网站时要同步清理其下级数据与 `visitRecords`。
- URL 必须为 http/https，缺协议自动补 `https://`；`lastVisitedAt` 为毫秒时间戳或 `null`；`visitCount` 为非负整数。
- 图标 `icon` 使用 lucide 图标名（如 `BookOpen`、`Music`、`Globe`、`Sparkles`）；颜色为十六进制字符串。
- 链接巡检字段：`healthStatus` 为 `unknown` / `ok` / `broken`，`healthStatusCode` 为 HTTP 状态码或 `null`，`healthCheckedAt` 为毫秒时间戳或 `null`，`healthFinalUrl` 为最终跳转地址或空字符串；新增网站默认 `unknown/null/null/""`，修改 `url` 后会重置为 `unknown`。
- 数据版本 `version` 当前为 `4`，不要随意改动；新增字段或结构调整必须同步更新共享校验模块 `src/shared/workspaceSchema.mjs` 的迁移链。
- 网站 `favorite`（收藏）、`pinned`（分类内置顶）为布尔值，`tags` 为字符串数组（自动去重、单标签最多 24 字符、最多 12 个）；旧版 `isFavorite` / `isPinned` 会在 v2→v3 迁移时转换为新字段。

## 推荐操作方式：MCP 工具

优先使用已配置的 `ai-toy` MCP 服务（仓库根目录配置文件 [.mcp.json](../../.mcp.json)，启动命令 `npm run mcp`，底层脚本 [scripts/mcp-server.mjs](../../scripts/mcp-server.mjs)）。它直接读写 workspace.json，复用与前端一致的校验、顺序 ID 和时间格式，并原子写文件。

若使用的工具不自动读取 `.mcp.json`，手动配置同样的 stdio 服务即可：

```json
{
  "mcpServers": {
    "ai-toy": {
      "command": "node",
      "args": ["scripts/mcp-server.mjs"]
    }
  }
}
```

工作目录需为仓库根目录，或把 `args` 中的脚本路径改为绝对路径。

可用工具：

- 查询：`get_workspace`、`list_pages`、`list_categories`、`list_websites`
- 页面：`add_page`、`update_page`、`delete_page`
- 分类：`add_category`、`update_category`、`delete_category`
- 网站：`add_website`、`update_website`、`delete_website`
- 其他：`reorder`、`get_health_report`、`export_workspace`、`import_workspace`

使用注意：
- 新增网站前先用 `list_categories` 确认 `categoryId` 存在；不确定归属页面时按页面/分类层级查找。
- 删除前先用查询工具确认目标，`delete_page`/`delete_category` 会级联删除下级数据。
- 修改后刷新本地预览页（workspace.json 更新会自动同步到 localStorage）；注意未提交的工作区改动先看 `git status`。
- 可用环境变量 `AI_TOY_WORKSPACE_FILE` 指定其他 workspace 文件路径（测试时使用，避免污染正式数据）。

## 无 MCP 时的直接编辑

1. 先读取 workspace.json，保持现有数组结构与字段完整。
2. 手写新增条目时严格遵循上述 ID、时间、关联规则。
3. 修改后运行 `npm run lint`、`npm test` 和 `npm run build` 验证。
4. 不要手动修改 `dist/` 或 `node_modules/`。

## 常见任务

- 添加导航网站：`add_website { name, url, categoryId, description?, icon?, githubUrl?, vendor? }`，需要新分类时先 `add_category { pageId, name }`。开源项目传入 `githubUrl`，需要显示厂商标签时传入 `vendor`。
- 批量整理：多次调用工具后再用 `reorder { type, orderedIds, pageId?/categoryId? }` 调整顺序。
- 排查数据异常：`get_workspace` 看统计与页面结构，`list_websites` 按 keyword 搜索；校验逻辑参考 [src/services/storage.ts](../../src/services/storage.ts)。

## 质量检查

完成数据改动后执行：

```bash
npm run lint
npm test
npm run build
```

需要部署时由用户确认后再提交并推送 git，不在本 skill 内自动推送。
