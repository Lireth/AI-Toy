import { useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, CornerDownLeft, Search, X } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { SiteIcon } from '../ui/SiteIcon';
import { EmptyState } from '../ui/EmptyState';
import { useAppStore } from '../../stores/useAppStore';
import { useUiStore } from '../../stores/useUiStore';
import { searchWebsites, type SearchResult } from '../../services/search';
import { cn, getDomain } from '../../utils';
import { IS_LOCAL_DEV } from '../../constants';

export function GlobalSearch() {
  const open = useUiStore((s) => s.searchOpen);
  return open ? <GlobalSearchInner onClose={() => useUiStore.getState().setSearchOpen(false)} /> : null;
}

function GlobalSearchInner({ onClose }: { onClose: () => void }) {
  const pages = useAppStore((s) => s.data.pages);
  const categories = useAppStore((s) => s.data.categories);
  const websites = useAppStore((s) => s.data.websites);
  const recordVisit = useAppStore((s) => s.recordVisit);
  const openWebsiteModal = useUiStore((s) => s.openWebsiteModal);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);

  const results: SearchResult[] = useMemo(() => {
    if (!query.trim()) {
      return websites
        .filter((w) => w.isPinned || w.isFavorite)
        .sort((a, b) => Number(b.isPinned) - Number(a.isPinned) || b.visitCount - a.visitCount)
        .slice(0, 6)
        .map((website) => ({
          website,
          page: pages.find((p) => p.id === website.pageId),
          category: categories.find((c) => c.id === website.categoryId),
          score: 0,
        }));
    }
    return searchWebsites(query, pages, categories, websites, 40);
  }, [query, pages, categories, websites]);

  useEffect(() => setActiveIndex(0), [query]);

  const visitResult = (index: number) => {
    const target = results[index];
    if (!target) return;
    recordVisit(target.website.id);
    window.open(target.website.url, '_blank', 'noopener,noreferrer');
    onClose();
  };

  return (
    <Modal open onClose={onClose} title="全局搜索" eyebrow="QUICK FIND · CTRL / ⌘ + K" accentColor="#FFE15A" maxWidth="max-w-2xl">
      <div className="relative">
        <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-muted" />
        <input
          data-autofocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setActiveIndex((i) => (results.length ? (i + 1) % results.length : 0));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setActiveIndex((i) => (results.length ? (i - 1 + results.length) % results.length : 0));
            } else if (e.key === 'Enter') {
              e.preventDefault();
              visitResult(activeIndex);
            }
          }}
          placeholder="搜索网站名称、描述、域名或分类…"
          className="nb-input h-13 py-3.5 pl-12 pr-12 text-base font-bold shadow-hard-sm"
        />
        {query && (
          <button type="button" onClick={() => setQuery('')} className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 text-muted hover:bg-surfaceAlt" aria-label="清空搜索">
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      <div className="mt-3 flex items-center justify-between px-1 text-xs font-bold text-muted">
        <span>{query.trim() ? `找到 ${results.length} 个相关网站` : '常用与收藏 · 快速直达'}</span>
        <span className="hidden font-mono text-[10px] sm:block">↑↓ 选择 · ENTER 打开</span>
      </div>

      <div className="mt-2.5 max-h-[46vh] min-h-[180px] space-y-2 overflow-y-auto pr-1">
        {results.length > 0 ? (
          results.map(({ website, page, category }, index) => (
            <a
              key={website.id}
              href={website.url}
              target="_blank"
              rel="noopener noreferrer"
              onMouseEnter={() => setActiveIndex(index)}
              onClick={(e) => {
                e.preventDefault();
                visitResult(index);
              }}
              className={cn(
                'flex items-center gap-3.5 rounded-xl border-2 border-line p-3 transition-all',
                activeIndex === index ? 'bg-lemon text-[#171717] shadow-hard-sm -translate-x-0.5 -translate-y-0.5' : 'bg-surface text-ink hover:bg-surfaceAlt',
              )}
            >
              <SiteIcon name={website.name} url={website.url} icon={website.icon} size="sm" accentColor={page?.color || '#FFE15A'} />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={cn('text-sm font-black', activeIndex === index ? 'text-[#171717]' : 'text-ink')}>{website.name}</span>
                  <span className={cn('rounded border px-1.5 py-0.5 text-[10px] font-bold', activeIndex === index ? 'border-[#171717]/40 text-[#171717]' : 'border-line text-muted')}>
                    {page?.name || '未分组'} / {category?.name || '未分类'}
                  </span>
                </div>
                <p className={cn('mt-0.5 truncate text-xs', activeIndex === index ? 'text-[#2B2822]' : 'text-muted')}>{website.description || getDomain(website.url)}</p>
              </div>
              <ArrowUpRight className={cn('h-4 w-4 shrink-0', activeIndex === index ? 'text-[#171717]' : 'text-muted')} />
            </a>
          ))
        ) : (
          <EmptyState
            compact
            title={`没有找到与「${query}」相关的网站`}
            description={IS_LOCAL_DEV ? '换个关键词试试，例如分类名、域名或用途；也可以立即把它添加进来。' : '换个关键词试试，例如分类名、网站域名或资源用途。'}
            action={
              IS_LOCAL_DEV ? (
                <button
                  type="button"
                  className="nb-btn-accent"
                  onClick={() => {
                    onClose();
                    openWebsiteModal();
                  }}
                >
                  + 添加「{query.slice(0, 20)}」
                </button>
              ) : (
                <button type="button" className="nb-btn" onClick={() => setQuery('')}>清空关键词</button>
              )
            }
          />
        )}
      </div>

      <div className="mt-3 flex items-center justify-between border-t-2 border-dashed border-line/40 pt-3 text-[11px] font-semibold text-muted">
        <span>快捷键：按 Ctrl/⌘ + K 或 / 唤起搜索</span>
        <span className="inline-flex items-center gap-1"><CornerDownLeft className="h-3 w-3" /> 直接访问</span>
      </div>
    </Modal>
  );
}
