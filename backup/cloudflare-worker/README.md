# Cloudflare Workers 备用统计接口

EdgeOne Pages 的 KV 审核期间，用 Cloudflare Workers + Workers KV 承接全局访问统计。原来的 EdgeOne 接口（`edge-functions/api/[[default]].js`）保持不动，审核通过后改回环境变量即可切回。

## 实现说明

- 入口：[worker.mjs](worker.mjs)，直接复用 `edge-functions/api/[[default]].js` 的统计处理器，路由、幂等去重、分片存储和响应结构与 EdgeOne 版本完全一致。
- 额外做了两件事：
  - 兼容 `/visit`、`/stats` 以及 `/api/visit`、`/api/stats` 两种路径前缀；
  - 补充跨域 CORS 头与 `OPTIONS` 预检（前端在 EdgeOne Pages、Worker 在 Cloudflare，属于跨域请求）。
- KV 绑定名固定为 `STATS_KV`，与原代码中的 `env.STATS_KV` 一致。

## 部署步骤

1. 登录 Cloudflare 控制台，进入 **Workers & Pages → Storage & Databases → KV**，创建一个命名空间（例如 `ai-toy-stats`）。
2. 复制该命名空间的 ID，填到 [wrangler.toml](wrangler.toml) 的 `[[kv_namespaces]].id`。
3. 本地登录并部署（首次会提示安装 wrangler）：

   ```bash
   npx wrangler login
   npx wrangler deploy --config backup/cloudflare-worker/wrangler.toml
   ```

4. 记下部署输出的 Worker 地址，例如 `https://ai-toy-stats.<你的子域>.workers.dev`。
   - 可选：在 Cloudflare 控制台为 Worker 绑定自定义域名，改善国内访问线路。
   - 可选：在 `wrangler.toml` 的 `[vars]` 里填写 `ALLOWED_ORIGINS`（多个来源用英文逗号分隔），限制只允许自己的站点调用；留空表示允许任意来源。
5. 验证接口：

   ```bash
   curl https://ai-toy-stats.<你的子域>.workers.dev/stats
   ```

   正常应返回 `{"websites":{},"records":[]}`，并带有 `access-control-allow-origin` 响应头。

## 切换前端到 Cloudflare

1. 在 EdgeOne Pages 项目的构建环境变量中设置：

   ```text
   VITE_STATS_API_URL=https://ai-toy-stats.<你的子域>.workers.dev
   ```

   末尾不要加 `/`；填 `https://.../api` 也可以，Worker 同时支持两种前缀。

2. 重新构建并部署（`npm run build` 或推送 git 触发 EdgeOne Pages 自动构建）。
3. 打开统计页产生一次访问，确认 Cloudflare KV 中出现 `stats_site:<websiteId>` 分片、统计页数字同步正常。

## 切回 EdgeOne KV

1. 把 EdgeOne Pages 构建环境变量改回：

   ```text
   VITE_STATS_API_URL=/api
   ```

2. 重新构建并部署即可，`edge-functions/api/[[default]].js` 从未改动。
3. 注意 EdgeOne KV 与 Cloudflare KV 的数据不互通：如果需要保留 Cloudflare 期间积累的统计，可在切换前从 Worker 拉取 `GET /stats` 导出记录，再按需写回 EdgeOne 的分片结构（`stats_sites` 索引 + `stats_site:<websiteId>` 分片）。
