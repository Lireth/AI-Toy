import { useDeferredValue, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Activity,
  ArrowUpRight,
  BarChart3,
  CornerDownLeft,
  Download,
  FolderPlus,
  Home,
  Moon,
  Plus,
  Search,
  Settings2,
  SlidersHorizontal,
  Sun,
  X,
} from 'lucide-react';
import { Modal } from '../ui/Modal';
import { SiteIcon } from '../ui/SiteIcon';
import { AppIcon } from '../ui/AppIcon';
import { EmptyState } from '../ui/EmptyState';
import { useAppStore } from '../../stores/useAppStore';
import { useUiStore } from '../../stores/useUiStore';
import { searchPages, searchWebsites, type PageSearchResult, type SearchResult } from '../../services/search';
import { ensurePinyin } from '../../services/pinyin';
import { clearSearchHistory, loadSearchHistory, rememberSearch } from '../../services/searchHistory';
import { serializeExport } from '../../services/storage';
import { checkWebsitesLinks, healthFromResult } from '../../services/linkHealth';
import { useToast } from '../ui/Toast';
import { cn, getContrastText, getDomain, normalizeUrl } from '../../utils';
import { IS_LOCAL_DEV } from '../../constants';

interface CommandAction {
  id: string;
  label: string;
  description: string;
  keywords: string;
  icon: ReactNode;
  run: () => void;
}

type PaletteItem =
  | { type: 'website'; key: string; result: SearchResult }
  | { type: 'page'; key: string; result: PageSearchResult }
  | { type: 'action'; key: string; action: CommandAction };

interface PaletteSection {
  title: string;
  items: PaletteItem[];
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function HighlightedText({ text, query }: { text: string; query: string }) {
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!tokens.length || !text) return <>{text}</>;
  const pattern = new RegExp(`(${tokens.map(escapeRegExp).join('|')})`, 'gi');
  const parts = text.split(pattern);
  return (
    <>
      {parts.map((part, index) =>
        tokens.includes(part.toLowerCase()) ? (
          <mark key={`${part}-${index}`} className="rounded bg-accent-soft-strong px-0.5 text-accent">
            {part}
          </mark>
        ) : (
          <span key={`${part}-${index}`}>{part}</span>
        ),
      )}
    </>
  );
}

export function GlobalSearch() {
  const open = useUiStore((s) => s.searchOpen);
  return open ? <GlobalSearchInner onClose={() => useUiStore.getState().setSearchOpen(false)} /> : null;
}

function GlobalSearchInner({ onClose }: { onClose: () => void }) {
  const pages = useAppStore((s) => s.data.pages);
  const categories = useAppStore((s) => s.data.categories);
  const websites = useAppStore((s) => s.data.websites);
  const theme = useAppStore((s) => s.data.settings.theme);
  const density = useAppStore((s) => s.data.settings.density);
  const recordVisit = useAppStore((s) => s.recordVisit);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const openWebsiteModal = useUiStore((s) => s.openWebsiteModal);
  const openPageModal = useUiStore((s) => s.openPageModal);
  const { toast } = useToast();
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [history, setHistory] = useState<string[]>(() => loadSearchHistory());
  const [, setPinyinReady] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    void ensurePinyin().then(() => {
      if (!cancelled) setPinyinReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const deferredQuery = useDeferredValue(query);
  const trimmedQuery = deferredQuery.trim();

  const actions: CommandAction[] = [];
  if (IS_LOCAL_DEV) {
    actions.push({
      id: 'add-website',
      label: '添加网站',
      description: '打开网站收录表单',
      keywords: 'add website new url 新建 添加 网站 收录',
      icon: <Plus className="h-4 w-4" />,
      run: () => {
        onClose();
        openWebsiteModal();
      },
    });
    actions.push({
      id: 'add-page',
      label: '新建一级页面',
      description: '创建一个新的资源空间',
      keywords: 'new page folder 新建 页面 空间',
      icon: <FolderPlus className="h-4 w-4" />,
      run: () => {
        onClose();
        openPageModal();
      },
    });
  }
  actions.push({
    id: 'open-stats',
    label: '访问统计',
    description: '查看访问趋势与排行榜',
    keywords: 'stats analytics 统计 访问 排行 趋势',
    icon: <BarChart3 className="h-4 w-4" />,
    run: () => {
      onClose();
      window.location.hash = '#/stats';
    },
  });
  if (IS_LOCAL_DEV) {
    actions.push({
      id: 'check-links',
      label: '巡检全部链接',
      description: '检测所有收录网站的可达性与失效链接',
      keywords: 'health check link 巡检 链接 检测 失效 健康',
      icon: <Activity className="h-4 w-4" />,
      run: () => {
        onClose();
        const targets = useAppStore.getState().data.websites;
        if (!targets.length) {
          toast('还没有收录网站需要巡检', 'info');
          return;
        }
        toast(`开始巡检 ${targets.length} 个链接…`, 'info');
        void checkWebsitesLinks(targets, { concurrency: 4 })
          .then((summary) => {
            const updates: Record<string, ReturnType<typeof healthFromResult>> = {};
            for (const [id, result] of Object.entries(summary.results)) {
              updates[id] = healthFromResult(result);
            }
            useAppStore.getState().batchUpdateWebsiteHealth(updates);
            toast(
              `链接巡检完成：正常 ${summary.ok} 个，异常 ${summary.broken} 个`,
              summary.broken > 0 ? 'info' : 'success',
            );
          })
          .catch((error: unknown) => {
            toast(error instanceof Error ? error.message : '链接巡检失败', 'error');
          });
      },
    });
  }
  actions.push({
    id: 'toggle-density',
    label: density === 'compact' ? '切换为宽松布局' : '切换为紧凑布局',
    description: '在宽松与紧凑布局密度之间切换',
    keywords: 'density compact comfortable 密度 布局 紧凑 宽松',
    icon: <SlidersHorizontal className="h-4 w-4" />,
    run: () => {
      onClose();
      updateSettings({ density: density === 'compact' ? 'comfortable' : 'compact' });
    },
  });
  actions.push({
    id: 'export-backup',
    label: '导出 JSON 备份',
    description: '下载当前完整数据快照',
    keywords: 'export backup json 导出 备份 下载 数据',
    icon: <Download className="h-4 w-4" />,
    run: () => {
      onClose();
      const data = useAppStore.getState().data;
      const blob = new Blob([serializeExport(data)], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `ai-toy-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      toast('完整数据已导出为 JSON 文件');
    },
  });
  if (IS_LOCAL_DEV) {
    actions.push({
      id: 'toggle-theme',
      label: theme === 'light' ? '切换到深色主题' : '切换到浅色主题',
      description: '切换浅色 / 深色外观',
      keywords: 'theme dark light 主题 深色 浅色 外观 切换',
      icon: theme === 'light' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />,
      run: () => {
        onClose();
        updateSettings({ theme: theme === 'light' ? 'dark' : 'light' });
      },
    });
    actions.push({
      id: 'open-settings',
      label: '外观设置',
      description: '主题、布局与数据管理',
      keywords: 'settings appearance 设置 外观 数据 备份',
      icon: <Settings2 className="h-4 w-4" />,
      run: () => {
        onClose();
        window.location.hash = '#/settings';
      },
    });
  }
  actions.push({
    id: 'open-home',
    label: '返回首页',
    description: '打开首页仪表盘',
    keywords: 'home dashboard 首页 仪表盘 返回',
    icon: <Home className="h-4 w-4" />,
    run: () => {
      onClose();
      window.location.hash = '#/';
    },
  });

  const tokens = trimmedQuery.toLowerCase().split(/\s+/).filter(Boolean);
  const matchedActions = tokens.length
    ? actions.filter((action) => {
        const text = `${action.label} ${action.description} ${action.keywords}`.toLowerCase();
        return tokens.every((token) => text.includes(token));
      })
    : actions;

  const pageResults = trimmedQuery ? searchPages(trimmedQuery, pages, 5) : [];
  const websiteResults = trimmedQuery ? searchWebsites(trimmedQuery, pages, categories, websites, 20) : [];
  const frequentResults: SearchResult[] = trimmedQuery
    ? []
    : websites
        .slice()
        .sort((a, b) => b.visitCount - a.visitCount)
        .slice(0, 6)
        .map((website) => ({
          website,
          page: pages.find((page) => page.id === website.pageId),
          category: categories.find((category) => category.id === website.categoryId),
          score: 0,
        }));

  const sections: PaletteSection[] = [];
  if (!trimmedQuery) {
    if (frequentResults.length) {
      sections.push({
        title: '常访网站',
        items: frequentResults.map((result) => ({ type: 'website', key: `web-${result.website.id}`, result })),
      });
    }
    if (actions.length) {
      sections.push({
        title: '快捷操作',
        items: actions.map((action) => ({ type: 'action', key: `action-${action.id}`, action })),
      });
    }
  } else {
    if (matchedActions.length) {
      sections.push({
        title: '快捷操作',
        items: matchedActions.map((action) => ({ type: 'action', key: `action-${action.id}`, action })),
      });
    }
    if (pageResults.length) {
      sections.push({
        title: '页面跳转',
        items: pageResults.map((result) => ({ type: 'page', key: `page-${result.page.id}`, result })),
      });
    }
    if (websiteResults.length) {
      sections.push({
        title: '网站结果',
        items: websiteResults.map((result) => ({ type: 'website', key: `web-${result.website.id}`, result })),
      });
    }
  }

  const flatItems = sections.flatMap((section) => section.items);
  const currentIndex = flatItems.length ? Math.min(activeIndex, flatItems.length - 1) : 0;
  const totalResults = matchedActions.length + pageResults.length + websiteResults.length;

  useEffect(() => setActiveIndex(0), [query]);

  useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>('[data-active="true"]');
    el?.scrollIntoView?.({ block: 'nearest' });
  }, [currentIndex]);

  const executeItem = (item: PaletteItem | undefined) => {
    if (!item) return;
    if (trimmedQuery) {
      setHistory(rememberSearch(trimmedQuery));
    }
    if (item.type === 'website') {
      recordVisit(item.result.website.id);
      window.open(item.result.website.url, '_blank', 'noopener,noreferrer');
      onClose();
      return;
    }
    if (item.type === 'page') {
      onClose();
      window.location.hash = `#/page/${encodeURIComponent(item.result.page.id)}`;
      return;
    }
    item.action.run();
  };

  const moveActive = (delta: number) => {
    if (!flatItems.length) return;
    setActiveIndex((current) => {
      const base = Math.min(current, flatItems.length - 1);
      return (base + delta + flatItems.length) % flatItems.length;
    });
  };

  return (
    <Modal open onClose={onClose} title="全局搜索" eyebrow="QUICK FIND · COMMAND PALETTE · CTRL / ⌘ + K" maxWidth="max-w-2xl">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" />
        <input
          data-autofocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              moveActive(1);
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              moveActive(-1);
            } else if (e.key === 'Enter') {
              e.preventDefault();
              executeItem(flatItems[currentIndex]);
            }
          }}
          placeholder="搜索网站、拼音/首字母、分类，或输入操作名称…"
          className="h-12 w-full rounded-card border border-line bg-surface pl-10 pr-10 text-sm font-medium text-ink shadow-xs transition-colors placeholder:text-subtle focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent-soft-strong"
        />
        {query && (
          <button type="button" onClick={() => setQuery('')} className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-muted transition-colors hover:bg-surfaceAlt hover:text-ink" aria-label="清空搜索">
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      <div className="mt-3 flex items-center justify-between px-1 text-xs font-medium text-muted">
        <span>
          {trimmedQuery
            ? `找到 ${totalResults} 个结果`
            : '常访网站 · 快捷操作'}
        </span>
        <span className="hidden font-mono text-[11px] text-subtle sm:block">↑↓ 选择 · ENTER 执行</span>
      </div>

      {!trimmedQuery && history.length > 0 && (
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5 px-1">
          <span className="text-[11px] font-medium text-subtle">最近搜索</span>
          {history.map((term) => (
            <button
              key={term}
              type="button"
              onClick={() => setQuery(term)}
              className="rounded-full border border-line bg-surface px-2.5 py-0.5 text-[11px] font-medium text-muted transition-colors hover:border-line-strong hover:text-ink"
            >
              {term}
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              clearSearchHistory();
              setHistory([]);
            }}
            className="ml-auto text-[11px] font-medium text-muted transition-colors hover:text-ink"
          >
            清空
          </button>
        </div>
      )}

      <div ref={listRef} className="mt-3 max-h-[46vh] min-h-[180px] space-y-4 overflow-y-auto pr-1">
        {flatItems.length > 0 ? (
          sections.map((section) => (
            <div key={section.title}>
              <p className="ui-eyebrow mb-1.5 px-1">
                {section.title} · {section.items.length}
              </p>
              <div className="space-y-0.5">
                {section.items.map((item) => {
                  const index = flatItems.indexOf(item);
                  const active = currentIndex === index;
                  const itemClass = cn(
                    'flex items-center gap-3 rounded-btn border px-3 py-2.5 transition-colors',
                    active
                      ? 'border-accent bg-accent-soft text-ink'
                      : 'border-transparent text-ink hover:bg-surfaceAlt',
                  );

                  if (item.type === 'action') {
                    return (
                      <button
                        key={item.key}
                        type="button"
                        data-active={active}
                        onMouseEnter={() => setActiveIndex(index)}
                        onClick={() => executeItem(item)}
                        className={cn(itemClass, 'w-full text-left')}
                      >
                        <span
                          className={cn(
                            'flex h-8 w-8 shrink-0 items-center justify-center rounded-btn border',
                            active ? 'border-accent bg-surface text-accent' : 'border-line bg-surfaceAlt text-muted',
                          )}
                        >
                          {item.action.icon}
                        </span>
                        <div className="min-w-0 flex-1">
                          <span className="text-sm font-semibold text-ink">{item.action.label}</span>
                          <p className="mt-0.5 truncate text-xs text-muted">{item.action.description}</p>
                        </div>
                        <CornerDownLeft className={cn('h-4 w-4 shrink-0', active ? 'text-accent' : 'text-subtle')} />
                      </button>
                    );
                  }

                  if (item.type === 'page') {
                    const { page } = item.result;
                    return (
                      <a
                        key={item.key}
                        href={`#/page/${encodeURIComponent(page.id)}`}
                        data-active={active}
                        onMouseEnter={() => setActiveIndex(index)}
                        onClick={(event) => {
                          event.preventDefault();
                          executeItem(item);
                        }}
                        className={itemClass}
                      >
                        <span
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-btn"
                          style={{ backgroundColor: page.color, color: getContrastText(page.color) }}
                        >
                          <AppIcon name={page.icon} className="h-4 w-4" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <span className="text-sm font-semibold text-ink">
                            <HighlightedText text={page.name} query={trimmedQuery} />
                          </span>
                          <p className="mt-0.5 truncate text-xs text-muted">
                            <HighlightedText text={page.description || '资源空间'} query={trimmedQuery} />
                          </p>
                        </div>
                        <ArrowUpRight className={cn('h-4 w-4 shrink-0', active ? 'text-accent' : 'text-subtle')} />
                      </a>
                    );
                  }

                  const { website, page, category } = item.result;
                  return (
                    <a
                      key={item.key}
                      href={website.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-active={active}
                      onMouseEnter={() => setActiveIndex(index)}
                      onClick={(event) => {
                        event.preventDefault();
                        executeItem(item);
                      }}
                      onAuxClick={(event) => {
                        if (event.button === 1) recordVisit(website.id);
                      }}
                      className={itemClass}
                    >
                      <SiteIcon name={website.name} url={website.url} icon={website.icon} size="sm" accentColor={page?.color || '#6577D8'} />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-ink">
                            <HighlightedText text={website.name} query={trimmedQuery} />
                          </span>
                          <span className="rounded-tag bg-surfaceAlt px-1.5 py-0.5 text-[11px] font-medium text-muted">
                            {page?.name || '未分组'} / {category?.name || '未分类'}
                          </span>
                        </div>
                        <p className="mt-0.5 truncate text-xs text-muted">
                          <HighlightedText text={website.description || getDomain(website.url)} query={trimmedQuery} />
                        </p>
                      </div>
                      <ArrowUpRight className={cn('h-4 w-4 shrink-0', active ? 'text-accent' : 'text-subtle')} />
                    </a>
                  );
                })}
              </div>
            </div>
          ))
        ) : (
          <EmptyState
            compact
            title={`没有找到与「${trimmedQuery}」相关的结果`}
            description={IS_LOCAL_DEV ? '换个关键词试试，例如分类名、域名、拼音首字母或操作名称；也可以立即添加网站。' : '换个关键词试试，例如分类名、网站域名、拼音首字母或用途。'}
            action={
              IS_LOCAL_DEV ? (
                <button
                  type="button"
                  className="nb-btn-accent"
                  onClick={() => {
                    const q = trimmedQuery;
                    const asUrl = normalizeUrl(q);
                    onClose();
                    openWebsiteModal(asUrl ? { initialUrl: asUrl } : { initialName: q });
                  }}
                >
                  + 添加「{query.slice(0, 20)}」
                </button>
              ) : (
                <button type="button" className="nb-btn" onClick={() => setQuery('')}>
                  清空关键词
                </button>
              )
            }
          />
        )}
      </div>

      <div className="mt-3 flex items-center justify-between border-t border-line pt-3 text-[11px] font-medium text-subtle">
        <span>快捷键：按 Ctrl/⌘ + K 或 / 唤起，↑↓ 选择，ENTER 执行</span>
        <span className="inline-flex items-center gap-1"><CornerDownLeft className="h-3 w-3" /> 直接访问 / 执行</span>
      </div>
    </Modal>
  );
}
