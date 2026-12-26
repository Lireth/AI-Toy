import { readFileSync, writeFileSync, renameSync } from 'node:fs';
import { resolve } from 'node:path';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';

const WORKSPACE_FILE = process.env.AI_TOY_WORKSPACE_FILE
  ? resolve(process.env.AI_TOY_WORKSPACE_FILE)
  : resolve(import.meta.dirname, '../src/data/workspace.json');
const DATA_VERSION = 1;
const MAX_VISIT_RECORDS = 5000;
const DASHBOARD_MODULES = ['overview', 'categories', 'recent', 'added'];

function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function assertString(value, field) {
  if (typeof value !== 'string') throw new Error(`字段 ${field} 必须是字符串`);
}

function assertNumber(value, field) {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error(`字段 ${field} 必须是数字`);
}

function formatDateTime(timestamp = Date.now()) {
  const d = new Date(timestamp);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function isValidDateTimeString(value) {
  if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value)) return false;
  return !Number.isNaN(new Date(value.replace(' ', 'T')).getTime());
}

function normalizeCreatedAt(value, field) {
  if (typeof value === 'number' && Number.isFinite(value)) return formatDateTime(value);
  if (typeof value === 'string' && isValidDateTimeString(value)) return value;
  throw new Error(`字段 ${field} 格式不正确，应为 YYYY-MM-DD HH:mm:ss`);
}

function normalizeUrl(raw) {
  const value = String(raw ?? '').trim();
  if (!value) return null;
  const withProtocol = /^https?:\/\//i.test(value) ? value : `https://${value}`;
  try {
    const parsed = new URL(withProtocol);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    const host = parsed.hostname;
    if (!host || (!host.includes('.') && host !== 'localhost' && !/^\d+\.\d+\.\d+\.\d+$/.test(host))) return null;
    if (/\s/.test(host)) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function normalizeSequentialIds(items, prefix) {
  const pattern = new RegExp(`^${prefix}_(\\d+)$`);
  let max = 0;
  for (const item of items) {
    const matched = pattern.exec(item.id);
    if (matched) max = Math.max(max, Number(matched[1]));
  }
  const idMap = new Map();
  const normalized = items.map((item) => {
    if (pattern.test(item.id)) return item;
    const nextId = `${prefix}_${String(++max).padStart(3, '0')}`;
    idMap.set(item.id, nextId);
    return { ...item, id: nextId };
  });
  return { items: normalized, idMap };
}

function createId(prefix, existingIds) {
  const pattern = new RegExp(`^${prefix}_(\\d+)$`);
  let max = 0;
  for (const id of existingIds) {
    const matched = pattern.exec(id);
    if (matched) max = Math.max(max, Number(matched[1]));
  }
  return `${prefix}_${String(max + 1).padStart(3, '0')}`;
}

function validateData(raw) {
  if (!isRecord(raw)) throw new Error('数据内容必须是 JSON 对象');
  if (raw.version !== DATA_VERSION) {
    throw new Error(`不支持的数据版本：${String(raw.version)}（当前支持版本 ${DATA_VERSION}）`);
  }
  for (const key of ['pages', 'categories', 'websites', 'visitRecords']) {
    if (!Array.isArray(raw[key])) throw new Error(`数据缺少必要数组字段 ${key}`);
  }
  if (!isRecord(raw.settings) || !isRecord(raw.dashboardLayout) || !Array.isArray(raw.dashboardLayout.modules)) {
    throw new Error('数据缺少设置或首页布局信息');
  }

  const rawPages = raw.pages.map((item, i) => {
    if (!isRecord(item)) throw new Error(`第 ${i + 1} 个页面数据无效`);
    assertString(item.id, 'page.id');
    assertString(item.name, 'page.name');
    if (!item.id || !item.name.trim()) throw new Error('一级页面 ID 和名称不能为空');
    assertString(item.icon, 'page.icon');
    assertString(item.description, 'page.description');
    assertString(item.color, 'page.color');
    assertNumber(item.order, 'page.order');
    return {
      id: item.id,
      name: item.name,
      icon: item.icon,
      description: item.description,
      color: item.color,
      order: item.order,
      createdAt: normalizeCreatedAt(item.createdAt, 'page.createdAt'),
    };
  });
  if (new Set(rawPages.map((p) => p.id)).size !== rawPages.length) throw new Error('一级页面存在重复 ID');
  const { items: pages, idMap: pageIdMap } = normalizeSequentialIds(rawPages, 'page');
  const rawPageIds = new Set(rawPages.map((p) => p.id));

  const rawCategories = raw.categories.map((item, i) => {
    if (!isRecord(item)) throw new Error(`第 ${i + 1} 个分类数据无效`);
    assertString(item.id, 'category.id');
    assertString(item.pageId, 'category.pageId');
    assertString(item.name, 'category.name');
    assertString(item.description, 'category.description');
    assertString(item.color, 'category.color');
    assertNumber(item.order, 'category.order');
    if (!rawPageIds.has(item.pageId)) throw new Error(`分类「${item.name}」所属的一级页面不存在`);
    return {
      id: item.id,
      pageId: item.pageId,
      name: item.name,
      description: item.description,
      color: item.color,
      order: item.order,
      createdAt: normalizeCreatedAt(item.createdAt, 'category.createdAt'),
    };
  });
  if (new Set(rawCategories.map((c) => c.id)).size !== rawCategories.length) throw new Error('二级分类存在重复 ID');
  const { items: normalizedCategories, idMap: categoryIdMap } = normalizeSequentialIds(rawCategories, 'cat');
  const categories = normalizedCategories.map((c) => ({ ...c, pageId: pageIdMap.get(c.pageId) ?? c.pageId }));
  const categoryMap = new Map(categories.map((c) => [c.id, c]));

  const rawWebsites = raw.websites.map((item, i) => {
    if (!isRecord(item)) throw new Error(`第 ${i + 1} 个网站数据无效`);
    assertString(item.id, 'website.id');
    assertString(item.name, 'website.name');
    assertString(item.url, 'website.url');
    assertString(item.icon, 'website.icon');
    assertString(item.description, 'website.description');
    assertString(item.pageId, 'website.pageId');
    assertString(item.categoryId, 'website.categoryId');
    const normalizedUrl = normalizeUrl(item.url);
    if (!item.name.trim() || !normalizedUrl) throw new Error(`网站「${item.name}」的名称或 URL 无效`);
    const pageId = pageIdMap.get(item.pageId) ?? item.pageId;
    const categoryId = categoryIdMap.get(item.categoryId) ?? item.categoryId;
    const category = categoryMap.get(categoryId);
    if (!category || category.pageId !== pageId) throw new Error(`网站「${item.name}」的页面与分类关联不一致`);
    assertNumber(item.order, 'website.order');
    assertNumber(item.visitCount, 'website.visitCount');
    const githubUrl = typeof item.githubUrl === 'string' ? normalizeUrl(item.githubUrl) : null;
    const healthStatus = item.healthStatus === 'ok' || item.healthStatus === 'broken' ? item.healthStatus : 'unknown';
    const healthStatusCode =
      typeof item.healthStatusCode === 'number' && Number.isFinite(item.healthStatusCode)
        ? Math.floor(item.healthStatusCode)
        : null;
    const healthCheckedAt =
      typeof item.healthCheckedAt === 'number' && Number.isFinite(item.healthCheckedAt)
        ? item.healthCheckedAt
        : null;
    const healthFinalUrl = typeof item.healthFinalUrl === 'string' ? normalizeUrl(item.healthFinalUrl) || '' : '';
    return {
      id: item.id,
      name: item.name,
      url: normalizedUrl,
      icon: item.icon,
      description: item.description,
      pageId,
      categoryId,
      githubUrl: githubUrl || '',
      order: item.order,
      createdAt: normalizeCreatedAt(item.createdAt, 'website.createdAt'),
      lastVisitedAt: typeof item.lastVisitedAt === 'number' ? item.lastVisitedAt : null,
      visitCount: item.visitCount,
      healthStatus,
      healthStatusCode,
      healthCheckedAt,
      healthFinalUrl,
    };
  });
  if (new Set(rawWebsites.map((w) => w.id)).size !== rawWebsites.length) throw new Error('网站存在重复 ID');
  const { items: websites, idMap: websiteIdMap } = normalizeSequentialIds(rawWebsites, 'web');

  const rawRecords = raw.visitRecords.map((item) => {
    if (!isRecord(item)) throw new Error('访问记录格式无效');
    assertString(item.id, 'record.id');
    assertString(item.websiteId, 'record.websiteId');
    assertNumber(item.visitedAt, 'record.visitedAt');
    return {
      id: item.id,
      websiteId: websiteIdMap.get(item.websiteId) ?? item.websiteId,
      pageId: typeof item.pageId === 'string' ? (pageIdMap.get(item.pageId) ?? item.pageId) : '',
      categoryId: typeof item.categoryId === 'string' ? (categoryIdMap.get(item.categoryId) ?? item.categoryId) : '',
      visitedAt: item.visitedAt,
    };
  });
  const { items: visitRecords } = normalizeSequentialIds(rawRecords, 'visit');

  const settingsRaw = raw.settings;
  assertString(settingsRaw.accentColor, 'settings.accentColor');
  const knownModules = new Set(DASHBOARD_MODULES);
  const importedModules = raw.dashboardLayout.modules
    .filter((m) => isRecord(m) && typeof m.id === 'string' && knownModules.has(m.id))
    .map((m) => ({ id: m.id, visible: Boolean(m.visible) }));
  const seenModules = new Set(importedModules.map((m) => m.id));
  for (const id of DASHBOARD_MODULES) {
    if (!seenModules.has(id)) importedModules.push({ id, visible: true });
  }

  return {
    version: DATA_VERSION,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : new Date().toISOString(),
    pages,
    categories,
    websites,
    visitRecords: visitRecords.slice(-MAX_VISIT_RECORDS),
    settings: {
      theme: settingsRaw.theme === 'dark' ? 'dark' : 'light',
      accentColor: settingsRaw.accentColor,
      sidebarCollapsed: Boolean(settingsRaw.sidebarCollapsed),
      density: settingsRaw.density === 'compact' ? 'compact' : 'comfortable',
    },
    dashboardLayout: { modules: importedModules },
  };
}

function parseWorkspacePayload(payload) {
  if (!isRecord(payload)) throw new Error('workspace 内容必须是 JSON 对象');
  if ('app' in payload || 'data' in payload) {
    if (payload.app !== 'AI-Toy') throw new Error('这不是 AI-Toy 的快照数据');
    if (payload.version !== DATA_VERSION) throw new Error(`不支持的快照版本：${String(payload.version)}`);
    return validateData(payload.data);
  }
  return validateData(payload);
}

function readWorkspace() {
  const raw = JSON.parse(readFileSync(WORKSPACE_FILE, 'utf8'));
  return { envelope: raw, data: parseWorkspacePayload(raw) };
}

function writeWorkspace(data) {
  const now = new Date().toISOString();
  const envelope = {
    app: 'AI-Toy',
    version: DATA_VERSION,
    exportedAt: now,
    data: { ...data, updatedAt: now, visitRecords: data.visitRecords.slice(-MAX_VISIT_RECORDS) },
  };
  const tmp = `${WORKSPACE_FILE}.${process.pid}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(envelope, null, 2)}\n`, 'utf8');
  renameSync(tmp, WORKSPACE_FILE);
  return envelope;
}

function mutateWorkspace(mutator) {
  const { data } = readWorkspace();
  const result = mutator(data);
  writeWorkspace(data);
  return result;
}

function requireString(args, key) {
  const value = args?.[key];
  if (typeof value !== 'string' || !value.trim()) throw new Error(`参数 ${key} 必须是非空字符串`);
  return value.trim();
}

function optionalString(args, key, fallback = '') {
  const value = args?.[key];
  if (value === undefined) return fallback;
  if (typeof value !== 'string') throw new Error(`参数 ${key} 必须是字符串`);
  return value;
}

function sortByOrder(items) {
  return [...items].sort((a, b) => a.order - b.order);
}

function nextOrder(items) {
  return items.reduce((max, item) => Math.max(max, item.order), -1) + 1;
}

function reorderIds(items, orderedIds) {
  const idSet = new Set(items.map((item) => item.id));
  for (const id of orderedIds) {
    if (!idSet.has(id)) throw new Error(`未知 ID：${id}`);
  }
  const seen = new Set();
  const sequence = [];
  for (const id of orderedIds) {
    if (!seen.has(id)) {
      seen.add(id);
      sequence.push(id);
    }
  }
  for (const item of sortByOrder(items)) {
    if (!seen.has(item.id)) sequence.push(item.id);
  }
  return new Map(sequence.map((id, index) => [id, index]));
}

function summarizeWebsite(website) {
  return {
    id: website.id,
    name: website.name,
    url: website.url,
    icon: website.icon,
    description: website.description,
    pageId: website.pageId,
    categoryId: website.categoryId,
    githubUrl: website.githubUrl || '',
    order: website.order,
    createdAt: website.createdAt,
    lastVisitedAt: website.lastVisitedAt,
    visitCount: website.visitCount,
    healthStatus: website.healthStatus || 'unknown',
    healthStatusCode: website.healthStatusCode ?? null,
    healthCheckedAt: website.healthCheckedAt ?? null,
    healthFinalUrl: website.healthFinalUrl || '',
  };
}

const tools = [
  {
    name: 'get_workspace',
    description: '查看 AI-Toy 站点数据概览：统计、设置、页面及各分类/网站数量。',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'list_pages',
    description: '列出一级页面（含分类数和网站数），按 order 排序。',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'list_categories',
    description: '列出二级分类，可按 pageId 过滤。',
    inputSchema: {
      type: 'object',
      properties: { pageId: { type: 'string', description: '只返回该页面下的分类' } },
      additionalProperties: false,
    },
  },
  {
    name: 'list_websites',
    description: '列出网站，可按 pageId、categoryId 或关键词过滤。',
    inputSchema: {
      type: 'object',
      properties: {
        pageId: { type: 'string' },
        categoryId: { type: 'string' },
        keyword: { type: 'string', description: '匹配名称、URL 或描述' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'add_page',
    description: '新增一级页面，自动生成顺序 ID、createdAt，并排到末尾。',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        icon: { type: 'string', description: 'lucide 图标名，如 BookOpen/Music/Image/Film/Globe/Sparkles', default: 'Globe' },
        description: { type: 'string' },
        color: { type: 'string', description: '十六进制颜色', default: '#FFE15A' },
      },
      required: ['name'],
      additionalProperties: false,
    },
  },
  {
    name: 'update_page',
    description: '修改一级页面的名称、图标、描述或颜色。',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string' },
        name: { type: 'string' },
        icon: { type: 'string' },
        description: { type: 'string' },
        color: { type: 'string' },
      },
      required: ['id'],
      additionalProperties: false,
    },
  },
  {
    name: 'delete_page',
    description: '删除一级页面，并级联删除其下分类、网站和访问记录。',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string' } },
      required: ['id'],
      additionalProperties: false,
    },
  },
  {
    name: 'add_category',
    description: '在指定页面下新增分类。',
    inputSchema: {
      type: 'object',
      properties: {
        pageId: { type: 'string' },
        name: { type: 'string' },
        description: { type: 'string' },
        color: { type: 'string', default: '#FFE15A' },
      },
      required: ['pageId', 'name'],
      additionalProperties: false,
    },
  },
  {
    name: 'update_category',
    description: '修改分类名称、描述、颜色或所属页面（换页面时同步其下网站）。',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string' },
        name: { type: 'string' },
        description: { type: 'string' },
        color: { type: 'string' },
        pageId: { type: 'string' },
      },
      required: ['id'],
      additionalProperties: false,
    },
  },
  {
    name: 'delete_category',
    description: '删除分类。传入 moveToCategoryId 时把其下网站移动到目标分类，否则连同网站和访问记录一起删除。',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string' },
        moveToCategoryId: { type: 'string', description: '可选，网站迁移到的目标分类 ID' },
      },
      required: ['id'],
      additionalProperties: false,
    },
  },
  {
    name: 'add_website',
    description: '新增网站到指定分类，自动补全 URL 协议、生成顺序 ID 与 createdAt。',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        url: { type: 'string' },
        categoryId: { type: 'string' },
        description: { type: 'string' },
        icon: { type: 'string', default: '' },
        githubUrl: { type: 'string', description: '开源项目的 GitHub 仓库地址，留空表示非开源', default: '' },
      },
      required: ['name', 'url', 'categoryId'],
      additionalProperties: false,
    },
  },
  {
    name: 'update_website',
    description: '修改网站字段；更换分类时同步 pageId 并排到目标分类末尾。',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string' },
        name: { type: 'string' },
        url: { type: 'string' },
        icon: { type: 'string' },
        description: { type: 'string' },
        categoryId: { type: 'string' },
        githubUrl: { type: 'string', description: '开源项目的 GitHub 仓库地址，传空字符串清除开源标记' },
      },
      required: ['id'],
      additionalProperties: false,
    },
  },
  {
    name: 'delete_website',
    description: '删除网站及其访问记录。',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string' } },
      required: ['id'],
      additionalProperties: false,
    },
  },
  {
    name: 'reorder',
    description: '重排顺序。pages 为全局页面顺序；categories 可传 pageId 限定页面内顺序；websites 可传 categoryId 限定分类内顺序。',
    inputSchema: {
      type: 'object',
      properties: {
        type: { type: 'string', enum: ['pages', 'categories', 'websites'] },
        orderedIds: { type: 'array', items: { type: 'string' }, description: '期望排在前面的 ID，未列出的保持原有相对顺序追加在后' },
        pageId: { type: 'string', description: '重排分类时限定所属页面' },
        categoryId: { type: 'string', description: '重排网站时限定所属分类' },
      },
      required: ['type', 'orderedIds'],
      additionalProperties: false,
    },
  },
  {
    name: 'get_health_report',
    description: '查看网站链接健康巡检汇总，并按状态（all/unknown/ok/broken）列出网站；默认只返回失效（broken）网站。',
    inputSchema: {
      type: 'object',
      properties: {
        status: { type: 'string', enum: ['all', 'unknown', 'ok', 'broken'], description: '过滤状态，默认 broken' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'export_workspace',
    description: '导出完整 workspace 快照 JSON（与 src/data/workspace.json 同结构）。',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'import_workspace',
    description: '校验并导入完整快照（支持带 app/version/data 的导出包，或纯 data 对象），成功后会覆盖 workspace.json。',
    inputSchema: {
      type: 'object',
      properties: { payload: { type: 'object', description: '导出的快照对象或 AppData 对象' } },
      required: ['payload'],
      additionalProperties: false,
    },
  },
];

function handleTool(name, args = {}) {
  switch (name) {
    case 'get_workspace': {
      const { data } = readWorkspace();
      return {
        path: WORKSPACE_FILE,
        updatedAt: data.updatedAt,
        stats: {
          pages: data.pages.length,
          categories: data.categories.length,
          websites: data.websites.length,
          visitRecords: data.visitRecords.length,
          totalVisits: data.websites.reduce((sum, w) => sum + w.visitCount, 0),
        },
        settings: data.settings,
        dashboardLayout: data.dashboardLayout,
        pages: sortByOrder(data.pages).map((page) => ({
          id: page.id,
          name: page.name,
          icon: page.icon,
          color: page.color,
          order: page.order,
          categoryCount: data.categories.filter((c) => c.pageId === page.id).length,
          websiteCount: data.websites.filter((w) => w.pageId === page.id).length,
        })),
      };
    }

    case 'list_pages': {
      const { data } = readWorkspace();
      return {
        pages: sortByOrder(data.pages).map((page) => ({
          ...page,
          categoryCount: data.categories.filter((c) => c.pageId === page.id).length,
          websiteCount: data.websites.filter((w) => w.pageId === page.id).length,
        })),
      };
    }

    case 'list_categories': {
      const { data } = readWorkspace();
      const pageId = args.pageId;
      const pageOrder = new Map(sortByOrder(data.pages).map((page, index) => [page.id, index]));
      const list = data.categories
        .filter((c) => (pageId ? c.pageId === pageId : true))
        .sort(
          (a, b) =>
            (pageOrder.get(a.pageId) ?? 0) - (pageOrder.get(b.pageId) ?? 0) || a.order - b.order,
        );
      return {
        categories: list.map((c) => ({
          ...c,
          websiteCount: data.websites.filter((w) => w.categoryId === c.id).length,
        })),
      };
    }

    case 'list_websites': {
      const { data } = readWorkspace();
      const keyword = typeof args.keyword === 'string' ? args.keyword.trim().toLowerCase() : '';
      const list = sortByOrder(data.websites).filter((w) => {
        if (args.pageId && w.pageId !== args.pageId) return false;
        if (args.categoryId && w.categoryId !== args.categoryId) return false;
        if (keyword) {
          const text = `${w.name} ${w.url} ${w.description}`.toLowerCase();
          if (!text.includes(keyword)) return false;
        }
        return true;
      });
      return { websites: list.map(summarizeWebsite) };
    }

    case 'add_page': {
      const name = requireString(args, 'name');
      const icon = optionalString(args, 'icon', 'Globe');
      const description = optionalString(args, 'description', '');
      const color = optionalString(args, 'color', '#FFE15A');
      return mutateWorkspace((data) => {
        if (data.pages.some((p) => p.name.trim().toLowerCase() === name.toLowerCase())) {
          throw new Error(`一级页面「${name}」已存在`);
        }
        const page = {
          id: createId('page', data.pages.map((p) => p.id)),
          name,
          icon,
          description,
          color,
          order: nextOrder(data.pages),
          createdAt: formatDateTime(),
        };
        data.pages.push(page);
        return { page };
      });
    }

    case 'update_page': {
      const id = requireString(args, 'id');
      return mutateWorkspace((data) => {
        const page = data.pages.find((p) => p.id === id);
        if (!page) throw new Error(`未找到页面：${id}`);
        if (args.name !== undefined) page.name = requireString(args, 'name');
        if (args.icon !== undefined) page.icon = optionalString(args, 'icon');
        if (args.description !== undefined) page.description = optionalString(args, 'description');
        if (args.color !== undefined) page.color = optionalString(args, 'color');
        return { page };
      });
    }

    case 'delete_page': {
      const id = requireString(args, 'id');
      return mutateWorkspace((data) => {
        const page = data.pages.find((p) => p.id === id);
        if (!page) throw new Error(`未找到页面：${id}`);
        const removedCategoryIds = new Set(data.categories.filter((c) => c.pageId === id).map((c) => c.id));
        const removedWebsiteIds = new Set(data.websites.filter((w) => w.pageId === id).map((w) => w.id));
        data.pages = sortByOrder(data.pages.filter((p) => p.id !== id)).map((p, i) => ({ ...p, order: i }));
        data.categories = data.categories.filter((c) => !removedCategoryIds.has(c.id));
        data.websites = data.websites.filter((w) => !removedWebsiteIds.has(w.id));
        data.visitRecords = data.visitRecords.filter((r) => !removedWebsiteIds.has(r.websiteId));
        return {
          deletedPage: page,
          removedCategories: removedCategoryIds.size,
          removedWebsites: removedWebsiteIds.size,
        };
      });
    }

    case 'add_category': {
      const pageId = requireString(args, 'pageId');
      const name = requireString(args, 'name');
      const description = optionalString(args, 'description', '');
      const color = optionalString(args, 'color', '#FFE15A');
      return mutateWorkspace((data) => {
        if (!data.pages.some((p) => p.id === pageId)) throw new Error(`未找到页面：${pageId}`);
        if (data.categories.some((c) => c.pageId === pageId && c.name.trim().toLowerCase() === name.toLowerCase())) {
          throw new Error(`页面「${pageId}」下已存在分类「${name}」`);
        }
        const siblings = data.categories.filter((c) => c.pageId === pageId);
        const category = {
          id: createId('cat', data.categories.map((c) => c.id)),
          pageId,
          name,
          description,
          color,
          order: nextOrder(siblings),
          createdAt: formatDateTime(),
        };
        data.categories.push(category);
        return { category };
      });
    }

    case 'update_category': {
      const id = requireString(args, 'id');
      return mutateWorkspace((data) => {
        const category = data.categories.find((c) => c.id === id);
        if (!category) throw new Error(`未找到分类：${id}`);
        if (args.name !== undefined) category.name = requireString(args, 'name');
        if (args.description !== undefined) category.description = optionalString(args, 'description');
        if (args.color !== undefined) category.color = optionalString(args, 'color');
        if (args.pageId !== undefined) {
          const nextPageId = requireString(args, 'pageId');
          if (!data.pages.some((p) => p.id === nextPageId)) throw new Error(`未找到页面：${nextPageId}`);
          if (nextPageId !== category.pageId) {
            const siblings = data.categories.filter((c) => c.pageId === nextPageId);
            category.pageId = nextPageId;
            category.order = nextOrder(siblings);
            for (const website of data.websites) {
              if (website.categoryId === category.id) website.pageId = nextPageId;
            }
          }
        }
        return { category };
      });
    }

    case 'delete_category': {
      const id = requireString(args, 'id');
      const moveToCategoryId = args.moveToCategoryId ? requireString(args, 'moveToCategoryId') : undefined;
      return mutateWorkspace((data) => {
        const target = data.categories.find((c) => c.id === id);
        if (!target) throw new Error(`未找到分类：${id}`);
        if (moveToCategoryId && moveToCategoryId === id) throw new Error('目标分类不能是自身');
        let movedWebsites = 0;
        let removedWebsites = 0;
        if (moveToCategoryId) {
          const destination = data.categories.find((c) => c.id === moveToCategoryId);
          if (!destination) throw new Error(`未找到目标分类：${moveToCategoryId}`);
          let order = nextOrder(data.websites.filter((w) => w.categoryId === destination.id));
          for (const website of data.websites) {
            if (website.categoryId === id) {
              website.categoryId = destination.id;
              website.pageId = destination.pageId;
              website.order = order++;
              movedWebsites += 1;
            }
          }
        } else {
          const removedIds = new Set(data.websites.filter((w) => w.categoryId === id).map((w) => w.id));
          removedWebsites = removedIds.size;
          data.websites = data.websites.filter((w) => !removedIds.has(w.id));
          data.visitRecords = data.visitRecords.filter((r) => !removedIds.has(r.websiteId));
        }
        data.categories = data.categories.filter((c) => c.id !== id);
        const siblings = sortByOrder(data.categories.filter((c) => c.pageId === target.pageId));
        siblings.forEach((category, index) => {
          category.order = index;
        });
        return { deletedCategory: target, movedWebsites, removedWebsites };
      });
    }

    case 'add_website': {
      const name = requireString(args, 'name');
      const categoryId = requireString(args, 'categoryId');
      const rawUrl = requireString(args, 'url');
      const url = normalizeUrl(rawUrl);
      if (!url) throw new Error(`URL 格式无效：${rawUrl}`);
      const description = optionalString(args, 'description', '');
      const icon = optionalString(args, 'icon', '');
      const rawGithubUrl = optionalString(args, 'githubUrl', '').trim();
      let githubUrl = '';
      if (rawGithubUrl) {
        githubUrl = normalizeUrl(rawGithubUrl) || '';
        if (!githubUrl) throw new Error(`GitHub 地址格式无效：${rawGithubUrl}`);
      }
      return mutateWorkspace((data) => {
        const category = data.categories.find((c) => c.id === categoryId);
        if (!category) throw new Error(`未找到分类：${categoryId}`);
        if (data.websites.some((w) => w.categoryId === categoryId && w.name.trim().toLowerCase() === name.toLowerCase())) {
          throw new Error(`分类「${categoryId}」下已存在网站「${name}」`);
        }
        const siblings = data.websites.filter((w) => w.categoryId === categoryId);
        const website = {
          id: createId('web', data.websites.map((w) => w.id)),
          name,
          url,
          icon,
          description,
          pageId: category.pageId,
          categoryId,
          githubUrl,
          order: nextOrder(siblings),
          createdAt: formatDateTime(),
          lastVisitedAt: null,
          visitCount: 0,
          healthStatus: 'unknown',
          healthStatusCode: null,
          healthCheckedAt: null,
          healthFinalUrl: '',
        };
        data.websites.push(website);
        return { website };
      });
    }

    case 'update_website': {
      const id = requireString(args, 'id');
      return mutateWorkspace((data) => {
        const website = data.websites.find((w) => w.id === id);
        if (!website) throw new Error(`未找到网站：${id}`);
        if (args.name !== undefined) website.name = requireString(args, 'name');
        if (args.url !== undefined) {
          const url = normalizeUrl(requireString(args, 'url'));
          if (!url) throw new Error('URL 格式无效');
          if (url !== website.url) {
            website.url = url;
            website.healthStatus = 'unknown';
            website.healthStatusCode = null;
            website.healthCheckedAt = null;
            website.healthFinalUrl = '';
          }
        }
        if (args.icon !== undefined) website.icon = optionalString(args, 'icon');
        if (args.description !== undefined) website.description = optionalString(args, 'description');
        if (args.githubUrl !== undefined) {
          const rawGithubUrl = optionalString(args, 'githubUrl').trim();
          if (!rawGithubUrl) {
            website.githubUrl = '';
          } else {
            const githubUrl = normalizeUrl(rawGithubUrl);
            if (!githubUrl) throw new Error('GitHub 地址格式无效');
            website.githubUrl = githubUrl;
          }
        }
        if (args.categoryId !== undefined) {
          const categoryId = requireString(args, 'categoryId');
          const category = data.categories.find((c) => c.id === categoryId);
          if (!category) throw new Error(`未找到分类：${categoryId}`);
          if (categoryId !== website.categoryId) {
            const siblings = data.websites.filter((w) => w.categoryId === categoryId);
            website.categoryId = categoryId;
            website.pageId = category.pageId;
            website.order = nextOrder(siblings);
          }
        }
        return { website };
      });
    }

    case 'delete_website': {
      const id = requireString(args, 'id');
      return mutateWorkspace((data) => {
        const website = data.websites.find((w) => w.id === id);
        if (!website) throw new Error(`未找到网站：${id}`);
        const before = data.visitRecords.length;
        data.websites = data.websites.filter((w) => w.id !== id);
        data.visitRecords = data.visitRecords.filter((r) => r.websiteId !== id);
        return { deletedWebsite: website, removedVisitRecords: before - data.visitRecords.length };
      });
    }

    case 'reorder': {
      const type = requireString(args, 'type');
      if (!['pages', 'categories', 'websites'].includes(type)) throw new Error('type 只能是 pages、categories 或 websites');
      if (!Array.isArray(args.orderedIds) || args.orderedIds.some((id) => typeof id !== 'string')) {
        throw new Error('orderedIds 必须是字符串数组');
      }
      return mutateWorkspace((data) => {
        if (type === 'pages') {
          const orderMap = reorderIds(data.pages, args.orderedIds);
          data.pages = data.pages.map((p) => ({ ...p, order: orderMap.get(p.id) }));
          return { type, count: data.pages.length };
        }
        if (type === 'categories') {
          const scope = args.pageId
            ? data.categories.filter((c) => c.pageId === args.pageId)
            : data.categories;
          if (args.pageId && !data.pages.some((p) => p.id === args.pageId)) throw new Error(`未找到页面：${args.pageId}`);
          const orderMap = reorderIds(scope, args.orderedIds);
          data.categories = data.categories.map((c) => (orderMap.has(c.id) ? { ...c, order: orderMap.get(c.id) } : c));
          return { type, count: scope.length, pageId: args.pageId ?? null };
        }
        const scope = args.categoryId
          ? data.websites.filter((w) => w.categoryId === args.categoryId)
          : data.websites;
        if (args.categoryId && !data.categories.some((c) => c.id === args.categoryId)) {
          throw new Error(`未找到分类：${args.categoryId}`);
        }
        const orderMap = reorderIds(scope, args.orderedIds);
        data.websites = data.websites.map((w) => (orderMap.has(w.id) ? { ...w, order: orderMap.get(w.id) } : w));
        return { type, count: scope.length, categoryId: args.categoryId ?? null };
      });
    }

    case 'get_health_report': {
      const { data } = readWorkspace();
      const status = ['all', 'unknown', 'ok', 'broken'].includes(args.status) ? args.status : 'broken';
      const counts = { total: data.websites.length, ok: 0, broken: 0, unknown: 0 };
      for (const website of data.websites) {
        const current = website.healthStatus === 'ok' || website.healthStatus === 'broken' ? website.healthStatus : 'unknown';
        counts[current] += 1;
      }
      const websites = data.websites.filter(
        (website) => status === 'all' || (website.healthStatus || 'unknown') === status,
      );
      return { status, counts, websites: websites.map(summarizeWebsite) };
    }

    case 'export_workspace': {
      const raw = JSON.parse(readFileSync(WORKSPACE_FILE, 'utf8'));
      const data = parseWorkspacePayload(raw);
      return {
        path: WORKSPACE_FILE,
        exportedAt: new Date().toISOString(),
        payload: {
          app: 'AI-Toy',
          version: DATA_VERSION,
          exportedAt: typeof raw.exportedAt === 'string' ? raw.exportedAt : new Date().toISOString(),
          data,
        },
      };
    }

    case 'import_workspace': {
      if (!isRecord(args.payload)) throw new Error('payload 必须是对象');
      const data = parseWorkspacePayload(args.payload);
      writeWorkspace(data);
      return {
        imported: true,
        stats: {
          pages: data.pages.length,
          categories: data.categories.length,
          websites: data.websites.length,
          visitRecords: data.visitRecords.length,
        },
      };
    }

    default:
      throw new Error(`未知工具：${name}`);
  }
}

const server = new Server(
  { name: 'ai-toy-workspace', version: '1.0.0' },
  { capabilities: { tools: {} } },
);

server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools }));

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;
  try {
    const result = handleTool(name, args ?? {});
    return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
  } catch (error) {
    return {
      isError: true,
      content: [{ type: 'text', text: `操作失败：${error instanceof Error ? error.message : String(error)}` }],
    };
  }
});

const transport = new StdioServerTransport();
await server.connect(transport);
console.error(`[ai-toy-mcp] workspace: ${WORKSPACE_FILE}`);
