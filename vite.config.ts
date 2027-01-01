import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { onRequest as handleEdgeFunction } from './edge-functions/api/[[default]].js';
import { DATA_VERSION, parseExportPayload } from './src/shared/workspaceSchema.mjs';

const WORKSPACE_FILE = resolve(import.meta.dirname, 'src/data/workspace.json');
const WRITEBACK_ENDPOINT = '/__dev/workspace';
const DEV_EDGE_API_PATHS = new Set(['/api/metadata', '/api/favicon', '/api/link-check']);
const MAX_BODY_BYTES = 5 * 1024 * 1024;
const LOOPBACK_ADDRESSES = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
const LOOPBACK_HOSTNAMES = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);
const DEV_WRITEBACK_TOKEN = randomBytes(16).toString('hex');

function loadThemeDefaults() {
  const fallback = { theme: 'system', accentColor: '#6577D8', density: 'comfortable' };
  try {
    const snapshot = JSON.parse(readFileSync(WORKSPACE_FILE, 'utf8'));
    return parseExportPayload(snapshot).settings;
  } catch {
    return fallback;
  }
}

/** 把快照中的默认外观注入首屏脚本，避免部署版加载后主题跳变。 */
function themeDefaultsPlugin(defaults: ReturnType<typeof loadThemeDefaults>): Plugin {
  let production = false;
  const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char]!);
  return {
    name: 'ai-toy-theme-defaults',
    configResolved(config) {
      production = config.command === 'build';
    },
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        return html
          .replaceAll('__AI_TOY_APP_MODE__', production ? 'production' : 'development')
          .replaceAll('__AI_TOY_DEFAULT_THEME__', escapeHtml(defaults.theme))
          .replaceAll('__AI_TOY_DEFAULT_ACCENT__', escapeHtml(defaults.accentColor))
          .replaceAll('__AI_TOY_DEFAULT_DENSITY__', escapeHtml(defaults.density));
      },
    },
  };
}

function isAllowedOrigin(origin: string | undefined): boolean {
  if (!origin) return true;
  try {
    const parsed = new URL(origin);
    return (parsed.protocol === 'http:' || parsed.protocol === 'https:') && LOOPBACK_HOSTNAMES.has(parsed.hostname);
  } catch {
    return false;
  }
}

function normalizeWorkspacePayload(payload: unknown) {
  if (typeof payload !== 'object' || payload === null) return null;
  const record = payload as Record<string, unknown>;
  if (record.app !== 'AI-Toy' || record.version !== DATA_VERSION || !('data' in record)) return null;
  try {
    const validated = parseExportPayload(record);
    return {
      app: 'AI-Toy' as const,
      version: DATA_VERSION,
      exportedAt: typeof record.exportedAt === 'string' ? record.exportedAt : new Date().toISOString(),
      data: { ...validated, updatedAt: new Date().toISOString() },
    };
  } catch {
    return null;
  }
}

/** 本地开发时把界面变更回写到 src/data/workspace.json，供 git 推送后由 EdgeOne 部署生效 */
function workspaceWritebackPlugin(): Plugin {
  return {
    name: 'ai-toy-workspace-writeback',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use(WRITEBACK_ENDPOINT, (req, res) => {
        const send = (status: number, body: Record<string, unknown>) => {
          res.statusCode = status;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify(body));
        };

        if (req.method !== 'POST') return send(405, { ok: false, error: 'Method Not Allowed' });
        if (!LOOPBACK_ADDRESSES.has(req.socket.remoteAddress ?? '')) {
          return send(403, { ok: false, error: '只允许本机访问回写接口' });
        }
        if (!isAllowedOrigin(req.headers.origin)) {
          return send(403, { ok: false, error: '只允许来自本地开发页面的回写请求' });
        }
        const contentType = String(req.headers['content-type'] || '').toLowerCase();
        if (!contentType.startsWith('application/json')) {
          return send(415, { ok: false, error: '回写请求必须使用 application/json' });
        }
        if (req.headers['x-ai-toy-token'] !== DEV_WRITEBACK_TOKEN) {
          return send(403, { ok: false, error: '回写令牌无效' });
        }

        const chunks: Buffer[] = [];
        let size = 0;
        let aborted = false;
        req.on('data', (chunk: Buffer) => {
          size += chunk.length;
          if (size > MAX_BODY_BYTES) {
            aborted = true;
            send(413, { ok: false, error: '数据体积超出限制' });
            req.destroy();
            return;
          }
          chunks.push(chunk);
        });
        req.on('error', (error) => {
          if (!aborted) send(500, { ok: false, error: String(error) });
        });
        req.on('end', () => {
          if (aborted) return;
          let payload: unknown;
          try {
            payload = JSON.parse(Buffer.concat(chunks).toString('utf8'));
          } catch {
            return send(400, { ok: false, error: '请求体不是有效的 JSON' });
          }
          const envelope = normalizeWorkspacePayload(payload);
          if (!envelope) {
            return send(400, { ok: false, error: '数据格式不符合 AI-Toy 快照约定' });
          }
          const content = `${JSON.stringify(envelope, null, 2)}\n`;
          writeFile(WORKSPACE_FILE, content, 'utf8')
            .then(() => send(200, { ok: true, path: WORKSPACE_FILE }))
            .catch((error: unknown) => send(500, { ok: false, error: String(error) }));
        });
      });

      // 本地开发复用边缘函数中的元数据/图标代理逻辑，避免浏览器直连公共 CORS 代理
      server.middlewares.use((req, res, next) => {
        const path = (req.url ?? '').split('?')[0];
        if (!DEV_EDGE_API_PATHS.has(path)) return next();
        const host = req.headers.host || 'localhost';
        const request = new Request(`http://${host}${req.url ?? ''}`, { method: req.method ?? 'GET' });
        void handleEdgeFunction({ request, env: {} })
          .then(async (response) => {
            res.statusCode = response.status;
            response.headers.forEach((value, key) => res.setHeader(key, value));
            res.end(Buffer.from(await response.arrayBuffer()));
          })
          .catch((error: unknown) => {
            res.statusCode = 502;
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            res.end(JSON.stringify({ error: 'DEV_PROXY_FAILED', message: String(error) }));
          });
      });
    },
  };
}

/** 构建时生成 robots.txt，并在配置了 VITE_SITE_URL 时生成 sitemap.xml */
function seoFilesPlugin(siteUrlInput: string): Plugin {
  const siteUrl = siteUrlInput.trim().replace(/\/+$/, '');
  return {
    name: 'ai-toy-seo-files',
    apply: 'build',
    generateBundle() {
      const robots = ['User-agent: *', 'Allow: /'];
      if (siteUrl) robots.push('', `Sitemap: ${siteUrl}/sitemap.xml`);
      this.emitFile({ type: 'asset', fileName: 'robots.txt', source: `${robots.join('\n')}\n` });
      if (siteUrl) {
        this.emitFile({
          type: 'asset',
          fileName: 'sitemap.xml',
          source: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${siteUrl}/</loc><changefreq>weekly</changefreq></url>\n</urlset>\n`,
        });
      }
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  return {
    base: './',
    define: {
      __AI_TOY_WRITEBACK_TOKEN__: JSON.stringify(DEV_WRITEBACK_TOKEN),
    },
    plugins: [react(), themeDefaultsPlugin(loadThemeDefaults()), workspaceWritebackPlugin(), seoFilesPlugin(env.VITE_SITE_URL || '')],
    server: {
      host: 'localhost',
      port: 5173,
      watch: {
        // 回写 workspace.json 时不要让开发服务器整页刷新
        ignored: ['**/src/data/workspace.json'],
      },
    },
    build: {
      rolldownOptions: {
        output: {
          codeSplitting: {
            // react 组优先捕获，charts 递归收拢 recharts 依赖，避免与懒加载页面 chunk 形成循环依赖
            includeDependenciesRecursively: false,
            groups: [
              { name: 'charts', test: /[\\/]node_modules[\\/]recharts[\\/]/, priority: 20, includeDependenciesRecursively: true },
              { name: 'dnd', test: /[\\/]node_modules[\\/]@dnd-kit[\\/]/, priority: 20 },
              { name: 'react', test: /[\\/]node_modules[\\/](react-dom|react|scheduler)[\\/]/, priority: 30 },
            ],
          },
        },
      },
    },
  };
});
