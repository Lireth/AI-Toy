import { useEffect, useMemo, useState } from 'react';
import { DndContext, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { SortableContext, arrayMove, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { AlertTriangle, Edit3, FolderPlus, LayoutList, Plus, Search, Trash2, X } from 'lucide-react';
import { useAppStore } from '../stores/useAppStore';
import { useUiStore } from '../stores/useUiStore';
import { AppIcon } from '../components/ui/AppIcon';
import { EmptyState } from '../components/ui/EmptyState';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { NbSelect } from '../components/ui/NbSelect';
import { DeleteCategoryDialog } from '../components/modals/DeleteCategoryDialog';
import { CategorySection } from '../components/categories/CategorySection';
import { useToast } from '../components/ui/Toast';
import { useUndoSnapshotToast } from '../hooks/useUndoSnapshotToast';
import { cn } from '../utils';
import { IS_LOCAL_DEV } from '../constants';
import type { Category, Website } from '../types';

function SortableCategoryWrapper({
  category,
  websites,
  canSortCategories,
  canSortWebsites,
  onDelete,
  selectable,
  selectedIds,
  onToggleSelect,
}: {
  category: Category;
  websites: Website[];
  canSortCategories: boolean;
  canSortWebsites: boolean;
  onDelete: (id: string) => void;
  selectable?: boolean;
  selectedIds?: Set<string>;
  onToggleSelect?: (websiteId: string) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: category.id, disabled: !canSortCategories });
  return (
    <CategorySection
      category={category}
      websites={websites}
      categoryDragEnabled={canSortCategories}
      websiteDragEnabled={canSortWebsites}
      dragAttributes={attributes}
      dragListeners={listeners}
      innerRef={setNodeRef}
      dragStyle={{ transform: CSS.Transform.toString(transform), transition }}
      isDragging={isDragging}
      onDelete={onDelete}
      selectable={selectable}
      selectedIds={selectedIds}
      onToggleSelect={onToggleSelect}
    />
  );
}

export function PageView({ pageId }: { pageId: string }) {
  const page = useAppStore((s) => s.data.pages.find((p) => p.id === pageId));
  const allPages = useAppStore((s) => s.data.pages);
  const allCategories = useAppStore((s) => s.data.categories);
  const allWebsites = useAppStore((s) => s.data.websites);
  const deletePage = useAppStore((s) => s.deletePage);
  const reorderCategories = useAppStore((s) => s.reorderCategories);
  const batchDeleteWebsites = useAppStore((s) => s.batchDeleteWebsites);
  const batchMoveWebsites = useAppStore((s) => s.batchMoveWebsites);
  const openPageModal = useUiStore((s) => s.openPageModal);
  const openCategoryModal = useUiStore((s) => s.openCategoryModal);
  const openWebsiteModal = useUiStore((s) => s.openWebsiteModal);
  const { toast } = useToast();
  const notifyWithUndo = useUndoSnapshotToast();

  const [selectedCategory, setSelectedCategory] = useState(() => {
    const saved = sessionStorage.getItem('ai-toy:selected-category');
    if (saved) sessionStorage.removeItem('ai-toy:selected-category');
    return saved || 'all';
  });
  const [filterText, setFilterText] = useState('');
  const [sortMode, setSortMode] = useState<'manual' | 'name' | 'visits'>('manual');
  const [onlyBroken, setOnlyBroken] = useState(false);
  const [deletingCategoryId, setDeletingCategoryId] = useState<string | null>(null);
  const [confirmDeletePage, setConfirmDeletePage] = useState(false);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedWebsiteIds, setSelectedWebsiteIds] = useState<Set<string>>(() => new Set());
  const [batchTargetCategoryId, setBatchTargetCategoryId] = useState(() => {
    const firstCategories = allCategories
      .filter((category) => category.pageId === pageId)
      .sort((a, b) => a.order - b.order);
    return firstCategories[0]?.id || '';
  });
  const [confirmBatchDelete, setConfirmBatchDelete] = useState(false);

  useEffect(() => {
    setSelectionMode(false);
    setSelectedWebsiteIds(new Set());
  }, [pageId]);

  const pageCategories = useMemo(
    () => allCategories.filter((c) => c.pageId === pageId).sort((a, b) => a.order - b.order),
    [allCategories, pageId],
  );
  const pageWebsites = useMemo(() => allWebsites.filter((w) => w.pageId === pageId), [allWebsites, pageId]);
  const pageCatsIds = useMemo(() => pageCategories.map((c) => c.id), [pageCategories]);
  const websitesByCategory = useMemo(() => {
    const map = new Map<string, Website[]>();
    for (const website of pageWebsites) {
      const list = map.get(website.categoryId);
      if (list) list.push(website);
      else map.set(website.categoryId, [website]);
    }
    return map;
  }, [pageWebsites]);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }));

  const brokenCount = useMemo(
    () => pageWebsites.filter((w) => w.healthStatus === 'broken').length,
    [pageWebsites],
  );

  const selectedWebsites = useMemo(
    () => pageWebsites.filter((website) => selectedWebsiteIds.has(website.id)),
    [pageWebsites, selectedWebsiteIds],
  );
  const selectedCount = selectedWebsites.length;
  const allSelected = pageWebsites.length > 0 && selectedCount === pageWebsites.length;

  const batchCategoryOptions = useMemo(() => {
    const pageOrder = new Map(
      [...allPages].sort((a, b) => a.order - b.order).map((item, index) => [item.id, index]),
    );
    const pageNameMap = new Map(allPages.map((item) => [item.id, item.name]));
    return [...allCategories]
      .sort(
        (a, b) =>
          (pageOrder.get(a.pageId) ?? 0) - (pageOrder.get(b.pageId) ?? 0) || a.order - b.order,
      )
      .map((category) => ({
        value: category.id,
        label: `${pageNameMap.get(category.pageId) || '未知页面'} / ${category.name}`,
      }));
  }, [allPages, allCategories]);

  const visibleCategories = useMemo(() => {
    const scoped = onlyBroken
      ? pageCategories.filter((c) =>
          (websitesByCategory.get(c.id) ?? []).some((w) => w.healthStatus === 'broken'),
        )
      : pageCategories;
    if (selectedCategory === 'all') return scoped;
    return scoped.filter((c) => c.id === selectedCategory);
  }, [pageCategories, websitesByCategory, selectedCategory, onlyBroken]);

  const getCategoryWebsites = (catId: string) => {
    let list = websitesByCategory.get(catId) ?? [];
    if (onlyBroken) list = list.filter((w) => w.healthStatus === 'broken');
    const q = filterText.trim().toLowerCase();
    if (q) list = list.filter((w) => `${w.name} ${w.description} ${w.url}`.toLowerCase().includes(q));
    if (sortMode === 'name') return [...list].sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'));
    if (sortMode === 'visits') return [...list].sort((a, b) => b.visitCount - a.visitCount);
    return [...list].sort((a, b) => a.order - b.order);
  };

  if (!page) return null;

  const canSortCategories =
    IS_LOCAL_DEV && selectedCategory === 'all' && !filterText.trim() && !onlyBroken && !selectionMode;
  const canSortWebsites =
    IS_LOCAL_DEV && sortMode === 'manual' && !filterText.trim() && !onlyBroken && !selectionMode;

  const toggleWebsiteSelection = (websiteId: string) => {
    setSelectedWebsiteIds((current) => {
      const next = new Set(current);
      if (next.has(websiteId)) next.delete(websiteId);
      else next.add(websiteId);
      return next;
    });
  };

  const handleToggleSelectionMode = () => {
    if (selectionMode) {
      setSelectionMode(false);
      setSelectedWebsiteIds(new Set());
    } else {
      setSelectionMode(true);
    }
  };

  const handleToggleSelectAll = () => {
    if (allSelected) {
      setSelectedWebsiteIds(new Set());
    } else {
      setSelectedWebsiteIds(new Set(pageWebsites.map((website) => website.id)));
    }
  };

  const handleBatchMove = () => {
    if (!selectedCount || !batchTargetCategoryId) return;
    const result = batchMoveWebsites(
      selectedWebsites.map((website) => website.id),
      batchTargetCategoryId,
    );
    if (result.moved > 0) {
      notifyWithUndo(`已移动 ${result.moved} 个网站`, result.snapshotId);
      setSelectedWebsiteIds(new Set());
    } else {
      toast('所选网站已在目标分类中，无需移动', 'info');
    }
  };

  const handleBatchDelete = () => {
    const result = batchDeleteWebsites(selectedWebsites.map((website) => website.id));
    if (result.deleted > 0) {
      notifyWithUndo(`已删除 ${result.deleted} 个网站`, result.snapshotId);
    }
    setSelectedWebsiteIds(new Set());
    setConfirmBatchDelete(false);
  };

  const onCategoryDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = pageCatsIds.indexOf(String(active.id));
    const newIndex = pageCatsIds.indexOf(String(over.id));
    if (oldIndex < 0 || newIndex < 0) return;
    reorderCategories(page.id, arrayMove(pageCatsIds, oldIndex, newIndex));
    toast('分类顺序已保存');
  };

  const handleAddCategory = () => {
    openCategoryModal({ pageId: page.id });
  };

  return (
    <div className="space-y-6">
      {/* 页面主题横幅 */}
      <section className="relative overflow-hidden rounded-3xl border-2 border-[#171717] p-6 shadow-[5px_5px_0_#171717] sm:p-7" style={{ backgroundColor: page.color }}>
        <div className="relative z-10 flex flex-wrap items-start justify-between gap-5">
          <div className="flex min-w-0 items-start gap-4 sm:items-center">
            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border-2 border-[#171717] bg-white shadow-[3px_3px_0_#171717] sm:h-20 sm:w-20">
              <AppIcon name={page.icon} className="h-8 w-8 text-[#171717] sm:h-10 sm:w-10" />
            </div>
            <div className="min-w-0">
              <p className="font-mono text-[10px] font-bold tracking-widest text-[#171717]/75">COLLECTION SPACE · {pageWebsites.length} SITES</p>
              <h2 className="mt-1 text-3xl font-black tracking-tight text-[#171717] sm:text-4xl">{page.name}</h2>
              <p className="mt-1.5 max-w-2xl text-sm font-semibold text-[#171717]/80">{page.description || '为这一主题自由创建二级分类并整理网站。'}</p>
            </div>
          </div>

          {IS_LOCAL_DEV && (
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" className="nb-btn border-[#171717] bg-white text-xs text-[#171717]" onClick={() => openPageModal({ pageId: page.id })}>
                <Edit3 className="h-3.5 w-3.5" /> 编辑页面
              </button>
              <button type="button" className="nb-btn border-[#171717] bg-lemon text-xs text-[#171717]" onClick={handleAddCategory}>
                <FolderPlus className="h-3.5 w-3.5" /> 新建分类
              </button>
              <button type="button" className="nb-btn-dark text-xs" onClick={() => openWebsiteModal({ defaultPageId: page.id, defaultCategoryId: selectedCategory !== 'all' ? selectedCategory : undefined })}>
                <Plus className="h-3.5 w-3.5" /> 添加网站
              </button>
              <button type="button" className="nb-icon-btn border-[#171717] bg-white text-[#171717] hover:bg-coral" onClick={() => setConfirmDeletePage(true)} title="删除一级页面" aria-label="删除一级页面">
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>
      </section>

      {/* 分类筛选与工具栏 */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSelectedCategory('all')}
            className={cn('rounded-xl border-2 border-line px-3 py-1.5 text-xs font-black transition', selectedCategory === 'all' ? 'bg-ink text-paper shadow-hard-sm' : 'bg-surface text-ink hover:bg-surfaceAlt')}
          >
            全部 ({pageCategories.length})
          </button>
          {pageCategories.map((cat) => {
            const active = selectedCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(active ? 'all' : cat.id)}
                className={cn('flex items-center gap-1.5 rounded-xl border-2 border-line px-3 py-1.5 text-xs font-bold transition', active ? 'shadow-hard-sm -translate-y-0.5' : 'bg-surface text-ink hover:bg-surfaceAlt')}
                style={active ? { backgroundColor: cat.color, color: '#171717' } : undefined}
              >
                <span className="h-2 w-2 rounded-full border border-[#171717]" style={{ backgroundColor: cat.color }} />
                {cat.name}
                <span className="opacity-60">{websitesByCategory.get(cat.id)?.length ?? 0}</span>
              </button>
            );
          })}
          {IS_LOCAL_DEV && (
            <button type="button" onClick={handleAddCategory} className="rounded-xl border-2 border-dashed border-line px-3 py-1.5 text-xs font-bold text-muted transition hover:bg-surface hover:text-ink">
              + 分类
            </button>
          )}
        </div>

        <div className="nb-card-flat flex flex-wrap items-center gap-3 p-3">
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <input className="nb-input py-2 pl-9 pr-9" placeholder={`在「${page.name}」中筛选网站…`} value={filterText} onChange={(e) => setFilterText(e.target.value)} />
            {filterText && (
              <button type="button" className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted hover:text-ink" onClick={() => setFilterText('')} aria-label="清除筛选">
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          <div className="flex items-center gap-2 text-xs font-bold text-muted">
            <LayoutList className="h-4 w-4" />
            <NbSelect
              className="w-auto py-2 text-xs"
              ariaLabel="排序方式"
              value={sortMode}
              onChange={(v) => setSortMode(v as typeof sortMode)}
              options={[
                { value: 'manual', label: IS_LOCAL_DEV ? '手动排序（可拖拽）' : '默认排序' },
                { value: 'visits', label: '按访问次数排序' },
                { value: 'name', label: '按名称排序' },
              ]}
            />
          </div>
          <button
            type="button"
            onClick={() => setOnlyBroken((value) => !value)}
            className={cn(
              'nb-btn text-xs',
              onlyBroken ? 'border-[#171717] bg-coral text-[#171717]' : 'text-ink',
            )}
            title="仅显示最近一次巡检判定为失效的链接"
          >
            <AlertTriangle className="h-3.5 w-3.5" />仅看失效链接 ({brokenCount})
          </button>
          {IS_LOCAL_DEV && (
            <button
              type="button"
              onClick={handleToggleSelectionMode}
              className={cn(
                'nb-btn text-xs',
                selectionMode && 'border-[#171717] bg-[#5478F5] text-white',
              )}
              title="多选网站后批量移动或删除"
            >
              {selectionMode ? '退出批量管理' : '批量管理'}
            </button>
          )}
          {IS_LOCAL_DEV && !canSortCategories && selectedCategory === 'all' && !onlyBroken && !selectionMode && (
            <span className="text-[11px] font-semibold text-muted">清除筛选后可拖拽分类</span>
          )}
        </div>

        {IS_LOCAL_DEV && selectionMode && (
          <div className="flex flex-wrap items-center gap-2 rounded-xl border-2 border-[#5478F5] bg-surface p-3 text-xs font-bold shadow-hard-sm">
            <span className="font-black text-ink">批量管理 · 已选 {selectedCount} 个</span>
            <button type="button" className="nb-btn px-2.5 py-1 text-xs" onClick={handleToggleSelectAll}>
              {allSelected ? '取消全选' : '全选本页'}
            </button>
            <button
              type="button"
              className="nb-btn px-2.5 py-1 text-xs"
              disabled={selectedCount === 0}
              onClick={() => setSelectedWebsiteIds(new Set())}
            >
              清空选择
            </button>
            <div className="ml-auto flex flex-wrap items-center gap-2">
              <div className="w-48">
                <NbSelect
                  className="py-1.5 text-xs"
                  ariaLabel="批量移动到分类"
                  value={batchTargetCategoryId}
                  onChange={setBatchTargetCategoryId}
                  options={batchCategoryOptions}
                />
              </div>
              <button
                type="button"
                className="nb-btn px-2.5 py-1 text-xs"
                disabled={selectedCount === 0 || !batchTargetCategoryId}
                onClick={handleBatchMove}
              >
                移动到分类
              </button>
              <button
                type="button"
                className="nb-btn-danger px-2.5 py-1 text-xs"
                disabled={selectedCount === 0}
                onClick={() => setConfirmBatchDelete(true)}
              >
                <Trash2 className="h-3.5 w-3.5" />删除所选
              </button>
            </div>
          </div>
        )}
      </div>

      {/* 分类内容 */}
      {pageCategories.length === 0 ? (
        <div className="nb-card p-6">
          <EmptyState
            title={IS_LOCAL_DEV ? `为「${page.name}」创建第一个二级分类` : '这个空间还没有内容'}
            description={IS_LOCAL_DEV ? '例如网络文学、音乐平台、AI 绘图等，让资源各归其位。' : '当前页面暂未收录任何分类与网站。'}
            action={IS_LOCAL_DEV ? (
              <div className="flex flex-wrap justify-center gap-3">
                <button type="button" className="nb-btn-accent" onClick={handleAddCategory}><FolderPlus className="h-4 w-4" />新建二级分类</button>
                <button type="button" className="nb-btn" onClick={() => openWebsiteModal({ defaultPageId: page.id })}><Plus className="h-4 w-4" />直接添加网站</button>
              </div>
            ) : undefined}
          />
        </div>
      ) : visibleCategories.length === 0 ? (
        <EmptyState
          title={onlyBroken ? '当前没有失效链接' : '该分类不存在或已被删除'}
          description={
            onlyBroken
              ? '可以取消“仅看失效链接”筛选，或到设置页重新巡检全部网站。'
              : '该分类可能刚刚被移除，你可以返回查看其他分类。'
          }
          action={
            <button
              type="button"
              className="nb-btn"
              onClick={() => {
                if (onlyBroken) setOnlyBroken(false);
                setSelectedCategory('all');
              }}
            >
              {onlyBroken ? '查看全部链接' : '查看全部分类'}
            </button>
          }
        />
      ) : (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onCategoryDragEnd}>
          <SortableContext items={pageCatsIds} strategy={verticalListSortingStrategy}>
            <div className="space-y-6">
              {visibleCategories.map((cat) => (
                <SortableCategoryWrapper
                  key={cat.id}
                  category={cat}
                  websites={getCategoryWebsites(cat.id)}
                  canSortCategories={canSortCategories}
                  canSortWebsites={canSortWebsites}
                  onDelete={setDeletingCategoryId}
                  selectable={IS_LOCAL_DEV && selectionMode}
                  selectedIds={selectedWebsiteIds}
                  onToggleSelect={toggleWebsiteSelection}
                />
              ))}
            </div>
          </SortableContext>
        </DndContext>
      )}

      {IS_LOCAL_DEV && deletingCategoryId && <DeleteCategoryDialog categoryId={deletingCategoryId} onClose={() => setDeletingCategoryId(null)} />}

      {IS_LOCAL_DEV && confirmDeletePage && (
        <ConfirmDialog
          open
          onClose={() => setConfirmDeletePage(false)}
          onConfirm={() => {
            const name = page.name;
            deletePage(page.id);
            notifyWithUndo(`已删除一级页面「${name}」`, useAppStore.getState().lastSnapshotId);
            setConfirmDeletePage(false);
            window.location.hash = '#/';
          }}
          title={`删除一级页面「${page.name}」？`}
          description={`将同时删除其下 ${pageCategories.length} 个二级分类、${pageWebsites.length} 个网站及相关访问记录。建议先确认是否仍需保留这些网站。`}
          confirmText="永久删除页面"
        />
      )}

      {IS_LOCAL_DEV && confirmBatchDelete && (
        <ConfirmDialog
          open
          onClose={() => setConfirmBatchDelete(false)}
          onConfirm={handleBatchDelete}
          title={`删除已选择的 ${selectedCount} 个网站？`}
          description="这些网站及其本地访问记录会被一并删除；操作完成后可在提示中点击“撤销”恢复。"
          confirmText="批量删除"
        />
      )}

    </div>
  );
}
