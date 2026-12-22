import { useMemo, useState } from 'react';
import { Heart, Plus, Search, Sparkles } from 'lucide-react';
import { useAppStore } from '../stores/useAppStore';
import { useUiStore } from '../stores/useUiStore';
import { SortableWebsiteGrid } from '../components/websites/SortableWebsiteGrid';
import { EmptyState } from '../components/ui/EmptyState';
import { IS_LOCAL_DEV } from '../constants';

export function FavoritesPage() {
  const allWebsites = useAppStore((s) => s.data.websites);
  const favorites = useMemo(() => allWebsites.filter((w) => w.isFavorite), [allWebsites]);
  const openWebsiteModal = useUiStore((s) => s.openWebsiteModal);
  const [query, setQuery] = useState('');
  const [sortMode, setSortMode] = useState<'manual' | 'visits' | 'name'>('manual');

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = q ? favorites.filter((w) => `${w.name} ${w.description} ${w.url}`.toLowerCase().includes(q)) : [...favorites];
    if (sortMode === 'visits') return filtered.sort((a, b) => b.visitCount - a.visitCount);
    if (sortMode === 'name') return filtered.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'));
    return filtered.sort((a, b) => a.order - b.order);
  }, [favorites, query, sortMode]);

  const reorderFavorites = (ids: string[]) => {
    // 使用数据层重排：收藏夹顺序即网站手动 order 顺序
    useAppStore.getState().reorderWebsites(ids);
  };

  return (
    <div className="space-y-6">
      <section className="stripes flex flex-wrap items-center justify-between gap-4 rounded-3xl border-2 border-[#171717] bg-coral p-6 shadow-[5px_5px_0_#171717] text-[#171717] sm:p-7">
        <div className="flex items-center gap-4">
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl border-2 border-[#171717] bg-white shadow-hard-sm">
            <Heart className="h-8 w-8 fill-[#FF746C] text-[#171717]" />
          </div>
          <div>
            <p className="font-mono text-[10px] font-bold tracking-widest">PINNED & LOVED</p>
            <h2 className="text-3xl font-black tracking-tight sm:text-4xl">收藏夹</h2>
            <p className="mt-1 text-sm font-semibold opacity-80">共 {favorites.length} 个精选网站 · 拖动卡片右上角手柄即可调整顺序</p>
          </div>
        </div>
        {IS_LOCAL_DEV && (
          <button type="button" className="nb-btn-dark" onClick={() => openWebsiteModal()}>
            <Plus className="h-4 w-4" /> 添加网站
          </button>
        )}
      </section>

      {favorites.length > 0 && (
        <div className="nb-card-flat flex flex-wrap items-center gap-3 p-3">
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <input className="nb-input py-2 pl-9" placeholder="在收藏夹中搜索…" value={query} onChange={(e) => setQuery(e.target.value)} />
          </div>
          <select className="nb-input w-auto py-2 text-xs font-bold" value={sortMode} onChange={(e) => setSortMode(e.target.value as typeof sortMode)}>
            <option value="manual">手动排序（可拖拽）</option>
            <option value="visits">最常访问优先</option>
            <option value="name">按名称排序</option>
          </select>
          <span className="flex items-center gap-1 text-xs font-semibold text-muted"><Sparkles className="h-3.5 w-3.5" /> 显示 {visible.length} 个</span>
        </div>
      )}

      <SortableWebsiteGrid
        websites={visible}
        showCategory
        enabled={sortMode === 'manual' && !query.trim()}
        onReorder={reorderFavorites}
        minCardWidth="250px"
        emptyState={
          <div className="nb-card p-6">
            <EmptyState
              title={favorites.length ? '没有匹配的收藏网站' : '收藏夹还没有网站'}
              description={favorites.length ? '试试更短的关键词，或清空搜索条件。' : '在任意网站卡片上点击爱心图标，就能在这里集中找到它。'}
              action={favorites.length ? <button type="button" className="nb-btn" onClick={() => setQuery('')}>清空搜索</button> : <a href="#/" className="nb-btn-accent">返回首页发现资源</a>}
            />
          </div>
        }
      />
    </div>
  );
}
