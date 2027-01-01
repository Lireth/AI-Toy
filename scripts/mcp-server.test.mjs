import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DASHBOARD_MODULE_META } from '../src/constants';
import { createInitialData } from '../src/services/seed';
import { parseExportPayload } from '../src/services/storage';

const MCP_SERVER = resolve('scripts/mcp-server.mjs');

function writeWorkspaceEnvelope(data) {
  const dir = mkdtempSync(join(tmpdir(), 'ai-toy-mcp-'));
  const file = join(dir, 'workspace.json');
  const envelope = {
    app: 'AI-Toy',
    version: 1,
    exportedAt: new Date().toISOString(),
    data,
  };
  writeFileSync(file, `${JSON.stringify(envelope, null, 2)}\n`, 'utf8');
  return { dir, file };
}

async function startMcpServer(workspaceData) {
  const { dir, file } = writeWorkspaceEnvelope(workspaceData);
  const child = spawn(process.execPath, [MCP_SERVER], {
    env: { ...process.env, AI_TOY_WORKSPACE_FILE: file },
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  let buffer = '';
  let stderr = '';
  let nextId = 1;
  const pending = new Map();

  child.stderr.on('data', (chunk) => {
    stderr += chunk.toString('utf8');
  });

  child.stdout.on('data', (chunk) => {
    buffer += chunk.toString('utf8');
    let index;
    while ((index = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, index).trim();
      buffer = buffer.slice(index + 1);
      if (!line) continue;
      const message = JSON.parse(line);
      const pendingRequest = pending.get(message.id);
      if (pendingRequest) {
        pending.delete(message.id);
        pendingRequest.resolve(message);
      }
    }
  });

  child.once('exit', (code) => {
    for (const { reject } of pending.values()) {
      reject(new Error(`MCP 服务提前退出（code=${code}）：${stderr}`));
    }
    pending.clear();
  });

  function send(method, params) {
    const id = nextId++;
    return new Promise((resolvePromise, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`MCP 请求超时：${method}\n${stderr}`));
      }, 5000);
      pending.set(id, {
        resolve: (message) => {
          clearTimeout(timer);
          resolvePromise(message);
        },
        reject: (error) => {
          clearTimeout(timer);
          reject(error);
        },
      });
      child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
    });
  }

  async function callTool(name, args = {}) {
    const response = await send('tools/call', { name, arguments: args });
    const result = response.result;
    if (result.isError) {
      return { isError: true, error: result.content[0].text };
    }
    return { isError: false, data: JSON.parse(result.content[0].text) };
  }

  async function stop() {
    if (child.exitCode === null) {
      const exited = new Promise((resolveExit) => child.once('exit', resolveExit));
      child.kill();
      await exited;
    }
    rmSync(dir, { recursive: true, force: true });
  }

  try {
    await send('initialize', {
      protocolVersion: '2024-11-05',
      capabilities: {},
      clientInfo: { name: 'ai-toy-contract-test', version: '1.0.0' },
    });
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`);
  } catch (error) {
    await stop();
    throw error;
  }

  return {
    file,
    send,
    callTool,
    stop,
    readWorkspace: () => JSON.parse(readFileSync(file, 'utf8')),
  };
}

describe('MCP 服务与前端数据契约', () => {
  it('工具契约不含已废弃的置顶/常用字段，仪表盘模块与前端一致', async () => {
    const client = await startMcpServer(createInitialData(true));
    try {
      const toolsResponse = await client.send('tools/list', {});
      const serializedTools = JSON.stringify(toolsResponse.result.tools);
      expect(serializedTools).not.toMatch(/isPinned|frequent|pinnedWebsites/);
      expect(serializedTools).toMatch(/favorite/);
      expect(serializedTools).toMatch(/pinned/);
      expect(serializedTools).toMatch(/tags/);

      const workspace = await client.callTool('get_workspace');
      expect(workspace.isError).toBe(false);
      expect(workspace.data.stats).not.toHaveProperty('pinnedWebsites');
      expect(workspace.data.dashboardLayout.modules.map((m) => m.id)).toEqual(
        DASHBOARD_MODULE_META.map((m) => m.id),
      );
    } finally {
      await client.stop();
    }
  });

  it('add_website 支持空 githubUrl，update_website 可设置并清空 githubUrl，写入结果可被前端校验', async () => {
    const client = await startMcpServer(createInitialData(true));
    try {
      const categories = await client.callTool('list_categories', { pageId: 'page_001' });
      expect(categories.isError).toBe(false);
      const categoryId = categories.data.categories[0].id;

      const added = await client.callTool('add_website', {
        name: 'Contract Test Site',
        url: 'contract.example.com',
        categoryId,
        githubUrl: '',
        vendor: '  测试厂商  ',
      });
      expect(added.isError).toBe(false);
      expect(added.data.website.githubUrl).toBe('');
      expect(added.data.website.vendor).toBe('测试厂商');
      expect(added.data.website).not.toHaveProperty('isPinned');
      expect(added.data.website).toMatchObject({ favorite: false, pinned: false, tags: [] });

      const websiteId = added.data.website.id;
      const setGithub = await client.callTool('update_website', {
        id: websiteId,
        githubUrl: 'https://github.com/owner/repo',
      });
      expect(setGithub.isError).toBe(false);
      expect(setGithub.data.website.githubUrl).toBe('https://github.com/owner/repo');

      const clearGithub = await client.callTool('update_website', { id: websiteId, githubUrl: '' });
      expect(clearGithub.isError).toBe(false);
      expect(clearGithub.data.website.githubUrl).toBe('');

      const setVendor = await client.callTool('update_website', { id: websiteId, vendor: '新厂商' });
      expect(setVendor.isError).toBe(false);
      expect(setVendor.data.website.vendor).toBe('新厂商');

      const clearVendor = await client.callTool('update_website', { id: websiteId, vendor: '' });
      expect(clearVendor.isError).toBe(false);
      expect(clearVendor.data.website.vendor).toBe('');

      const flags = await client.callTool('update_website', {
        id: websiteId,
        favorite: true,
        pinned: true,
        tags: ['AI', 'ai', '工具'],
      });
      expect(flags.isError).toBe(false);
      expect(flags.data.website).toMatchObject({ favorite: true, pinned: true, tags: ['AI', '工具'] });

      const file = client.readWorkspace();
      expect(JSON.stringify(file.data.websites)).not.toContain('isPinned');
      const validated = parseExportPayload(file);
      const restored = validated.websites.find((w) => w.id === websiteId);
      expect(restored).toBeDefined();
      expect(restored.githubUrl).toBe('');
      expect(restored).not.toHaveProperty('isPinned');
    } finally {
      await client.stop();
    }
  });

  it('读取含旧字段的快照后会剥离 isPinned 与 frequent 并保持前端可解析', async () => {
    const legacy = createInitialData(true);
    legacy.websites[0].isPinned = true;
    legacy.dashboardLayout.modules.push({ id: 'frequent', visible: true });
    const client = await startMcpServer(legacy);
    try {
      const workspace = await client.callTool('get_workspace');
      expect(workspace.isError).toBe(false);
      expect(workspace.data.dashboardLayout.modules.map((m) => m.id)).toEqual(
        DASHBOARD_MODULE_META.map((m) => m.id),
      );

      const addedPage = await client.callTool('add_page', { name: '契约测试页面' });
      expect(addedPage.isError).toBe(false);

      const file = client.readWorkspace();
      expect(JSON.stringify(file.data.websites)).not.toContain('isPinned');
      expect(file.data.dashboardLayout.modules.map((m) => m.id)).toEqual(
        DASHBOARD_MODULE_META.map((m) => m.id),
      );
      expect(() => parseExportPayload(file)).not.toThrow();
    } finally {
      await client.stop();
    }
  });

  it('健康巡检字段可经 MCP 保留与汇总，修改网站 URL 后自动重置', async () => {
    const data = createInitialData(true);
    const target = data.websites[0];
    target.healthStatus = 'broken';
    target.healthStatusCode = 404;
    target.healthCheckedAt = 1700000000000;
    target.healthFinalUrl = 'https://new.example.com/';
    const client = await startMcpServer(data);
    try {
      const report = await client.callTool('get_health_report', {});
      expect(report.isError).toBe(false);
      expect(report.data.counts.broken).toBe(1);
      expect(report.data.websites[0]).toMatchObject({
        id: target.id,
        healthStatus: 'broken',
        healthStatusCode: 404,
        healthCheckedAt: 1700000000000,
        healthFinalUrl: 'https://new.example.com/',
      });

      const updated = await client.callTool('update_website', { id: target.id, url: 'https://changed.example.com' });
      expect(updated.isError).toBe(false);
      expect(updated.data.website).toMatchObject({
        healthStatus: 'unknown',
        healthStatusCode: null,
        healthCheckedAt: null,
        healthFinalUrl: '',
      });
    } finally {
      await client.stop();
    }
  });

  it('写入旧版 v1 工作区时自动迁移到 v2 并生成备份文件', async () => {
    const legacy = createInitialData(true);
    legacy.version = 1;
    const site = legacy.websites[0];
    legacy.visitRecords = [
      {
        id: 'visit_001',
        websiteId: site.id,
        pageId: site.pageId,
        categoryId: site.categoryId,
        visitedAt: 1700000000000,
      },
    ];
    const client = await startMcpServer(legacy);
    try {
      const added = await client.callTool('add_page', { name: '迁移测试页面' });
      expect(added.isError).toBe(false);
      const file = client.readWorkspace();
      expect(file.version).toBe(4);
      expect(file.data.version).toBe(4);
      expect(file.data.visitRecords).toEqual([
        { id: 'visit_001', websiteId: site.id, visitedAt: 1700000000000 },
      ]);

      const backupFile = `${client.file}.v1.bak`;
      expect(existsSync(backupFile)).toBe(true);
      const backup = JSON.parse(readFileSync(backupFile, 'utf8'));
      expect(backup.version).toBe(1);
      expect(backup.data.visitRecords[0]).toHaveProperty('pageId');
    } finally {
      await client.stop();
    }
  });

  it('list_categories 先按页面顺序分组，再按分类 order 排序', async () => {
    const client = await startMcpServer(createInitialData(true));
    try {
      const pages = await client.callTool('list_pages');
      expect(pages.isError).toBe(false);
      const pageIndex = new Map(pages.data.pages.map((page, index) => [page.id, index]));

      const categories = await client.callTool('list_categories');
      expect(categories.isError).toBe(false);
      const list = categories.data.categories;
      expect(list.length).toBeGreaterThan(0);

      const indexes = list.map((category) => pageIndex.get(category.pageId));
      expect(indexes).toEqual([...indexes].sort((a, b) => a - b));

      for (const page of pages.data.pages) {
        const orders = list
          .filter((category) => category.pageId === page.id)
          .map((category) => category.order);
        expect(orders).toEqual([...orders].sort((a, b) => a - b));
      }
    } finally {
      await client.stop();
    }
  });

  it('更新操作校验重名与重复 URL，跨页面移动分类检查目标页面同名分类', async () => {
    const data = createInitialData(true);
    const client = await startMcpServer(data);
    try {
      const dupPage = await client.callTool('update_page', { id: 'page_002', name: data.pages[0].name });
      expect(dupPage.isError).toBe(true);
      expect(dupPage.error).toMatch(/已存在/);

      const sourceCategory = data.categories.find((category) => category.pageId === 'page_002');
      const targetCategoryName = data.categories.find((category) => category.pageId === 'page_001').name;
      const dupCategory = await client.callTool('update_category', {
        id: sourceCategory.id,
        pageId: 'page_001',
        name: targetCategoryName,
      });
      expect(dupCategory.isError).toBe(true);
      expect(dupCategory.error).toMatch(/已存在分类/);

      const siteA = data.websites[0];
      const siteB = data.websites.find((site) => site.categoryId === siteA.categoryId && site.id !== siteA.id);
      const dupUrl = await client.callTool('update_website', { id: siteB.id, url: siteA.url });
      expect(dupUrl.isError).toBe(true);
      expect(dupUrl.error).toMatch(/URL 已存在/);

      const dupSiteName = await client.callTool('update_website', { id: siteB.id, name: siteA.name });
      expect(dupSiteName.isError).toBe(true);
      expect(dupSiteName.error).toMatch(/已存在网站/);

      const dupAddUrl = await client.callTool('add_website', {
        name: '重复 URL 站点',
        url: siteA.url,
        categoryId: siteA.categoryId,
      });
      expect(dupAddUrl.isError).toBe(true);
      expect(dupAddUrl.error).toMatch(/URL 已存在/);
    } finally {
      await client.stop();
    }
  });

  it('写入前校验非法字段，失败时保持工作区文件不变且后续操作不受影响', async () => {
    const client = await startMcpServer(createInitialData(true));
    try {
      const before = readFileSync(client.file, 'utf8');

      const badAdd = await client.callTool('add_page', { name: '非法颜色页面', color: 'not-a-color' });
      expect(badAdd.isError).toBe(true);
      expect(badAdd.error).toMatch(/十六进制/);
      expect(readFileSync(client.file, 'utf8')).toBe(before);

      const badUpdate = await client.callTool('update_page', { id: 'page_001', color: 'red' });
      expect(badUpdate.isError).toBe(true);
      expect(badUpdate.error).toMatch(/十六进制/);
      expect(readFileSync(client.file, 'utf8')).toBe(before);

      const ok = await client.callTool('add_page', { name: '正常页面', color: '#FFE15A' });
      expect(ok.isError).toBe(false);
      expect(() => parseExportPayload(client.readWorkspace())).not.toThrow();
    } finally {
      await client.stop();
    }
  });
});
