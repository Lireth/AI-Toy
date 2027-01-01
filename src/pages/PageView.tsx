import { useEffect, useMemo, useState } from 'react';
import { DndContext, PointerSensor, closestCenter, useSensor, useSensors, type CollisionDetection, type DragEndEvent } from '@dnd-kit/core';
import { SortableContext, arrayMove, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { AlertTriangle, Edit3, FolderPlus, LayoutList, Plus, Search, Star, Trash2, X } from 'lucide-react';
import { useAppStore } from '../stores/useAppStore';
import { useUiStore } from '../stores/useUiStore';
import { PageHeader } from '../components/layout/PageHeader';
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
import { ensurePinyin } from '../services/pinyin';
import { websiteMatchesFilter } from '../services/search';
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
  const reorderWebsites = useAppStore((s) => s.reorderWebsites);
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
  const [onlyFavorite, setOnlyFavorite] = useState(false);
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
  const [pinyinReady, setPinyinReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void ensurePinyin().then(() => {
      if (!cancelled) setPinyinReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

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
  const categoryById = useMemo(() => new Map(allCategories.map((category) => [category.id, category])), [allCategories]);
  const websiteById = useMemo(() => new Map(allWebsites.map((website) => [website.id, website])), [allWebsites]);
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
  const favoriteCount = useMemo(
    () => pageWebsites.filter((w) => w.favorite).length,
    [pageWebsites],
  );

  const selectedWebsites = useMemo(
    () => pageWebsites.filter((website) => selectedWebsiteIds.has(website.id)),
    [pageWebsites, selectedWebsiteIds],
  );
  const selectedCount = selectedWebsites.length;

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
    const scoped = pageCategories.filter((category) => {
      const list = websitesByCategory.get(category.id) ?? [];
      if (onlyBroken && !list.some((w) => w.healthStatus === 'broken')) return false;
      if (onlyFavorite && !list.some((w) => w.favorite)) return false;
      return true;
    });
    if (selectedCategory === 'all') return scoped;
    return scoped.filter((c) => c.id === selectedCategory);
  }, [pageCategories, websitesByCategory, selectedCategory, onlyBroken, onlyFavorite]);

  const getCategoryWebsites = (catId: string) => {
    let list = websitesByCategory.get(catId) ?? [];
    if (onlyBroken) list = list.filter((w) => w.healthStatus === 'broken');
    if (onlyFavorite) list = list.filter((w) => w.favorite);
    if (filterText.trim()) {
      list = list.filter((w) => websiteMatchesFilter(filterText, w, page, categoryById.get(w.categoryId), pinyinReady));
    }
    if (sortMode === 'name') return [...list].sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'));
    if (sortMode === 'visits') return [...list].sort((a, b) => b.visitCount - a.visitCount);
    return [...list].sort((a, b) => Number(b.pinned) - Number(a.pinned) || a.order - b.order);
  };

  const visibleWebsites = useMemo(() => {
    const hasQuery = Boolean(filterText.trim());
    const result: Website[] = [];
    for (const category of visibleCategories) {
      for (const website of websitesByCategory.get(category.id) ?? []) {
        if (onlyBroken && website.healthStatus !== 'broken') continue;
        if (onlyFavorite && !website.favorite) continue;
        if (hasQuery && !websiteMatchesFilter(filterText, website, page, categoryById.get(website.categoryId), pinyinReady)) continue;
        result.push(website);
      }
    }
    return result;
  }, [visibleCategories, websitesByCategory, onlyBroken, onlyFavorite, filterText, page, categoryById, pinyinReady]);
  const allSelected =
    visibleWebsites.length > 0 && visibleWebsites.every((website) => selectedWebsiteIds.has(website.id));

  if (!page) return null;

  const canSortCategories =
    IS_LOCAL_DEV && selectedCategory === 'all' && !filterText.trim() && !onlyBroken && !onlyFavorite && !selectionMode;
  const canSortWebsites =
    IS_LOCAL_DEV && sortMode === 'manual' && !filterText.trim() && !onlyBroken && !onlyFavorite && !selectionMode;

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
    setSelectedWebsiteIds((current) => {
      const next = new Set(current);
      for (const website of visibleWebsites) {
        if (allSelected) next.delete(website.id);
        else next.add(website.id);
      }
      return next;
    });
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
    const activeId = String(active.id);
    const overId = String(over.id);
    if (pageCatsIds.includes(activeId)) {
      const oldIndex = pageCatsIds.indexOf(activeId);
      const newIndex = pageCatsIds.indexOf(overId);
      if (oldIndex < 0 || newIndex < 0) return;
      reorderCategories(page.id, arrayMove(pageCatsIds, oldIndex, newIndex));
      toast('分类顺序已保存');
      return;
    }
    const activeWebsite = websiteById.get(activeId);
    if (!activeWebsite) return;
    let targetCategoryId: string | undefined;
    let overWebsiteId: string | undefined;
    if (overId.startsWith('drop-cat-')) {
      targetCategoryId = overId.slice('drop-cat-'.length);
    } else {
      const overWebsite = websiteById.get(overId);
      if (!overWebsite) return;
      targetCategoryId = overWebsite.categoryId;
      overWebsiteId = overWebsite.id;
    }
    if (!targetCategoryId || !categoryById.has(targetCategoryId)) return;
    if (activeWebsite.categoryId !== targetCategoryId) {
      const result = batchMoveWebsites([activeId], targetCategoryId);
      if (result.moved > 0) {
        notifyWithUndo(
          `已移动到「${categoryById.get(targetCategoryId)?.name || '目标分类'}」`,
          result.snapshotId,
        );
      }
      return;
    }
    if (!overWebsiteId) return;
    const orderedIds = getCategoryWebsites(targetCategoryId).map((website) => website.id);
    const oldIndex = orderedIds.indexOf(activeId);
    const newIndex = orderedIds.indexOf(overWebsiteId);
    if (oldIndex < 0 || newIndex < 0 || oldIndex === newIndex) return;
    reorderWebsites(arrayMove(orderedIds, oldIndex, newIndex), targetCategoryId);
    toast('网站顺序已保存');
  };

  const collisionDetection: CollisionDetection = (args) => {
    const activeId = String(args.active.id);
    const draggingCategory = pageCatsIds.includes(activeId);
    const activeWebsite = draggingCategory ? undefined : websiteById.get(activeId);
    const droppableContainers = args.droppableContainers.filter((container) => {
      const id = String(container.id);
      if (draggingCategory) return pageCatsIds.includes(id);
      // 同分类内拖拽只与卡片碰撞以保持排序；跨分类时允许落到其他分类容器
      if (activeWebsite && id === `drop-cat-${activeWebsite.categoryId}`) return false;
      return !pageCatsIds.includes(id);
    });
    return closestCenter({ ...args, droppableContainers });
  };

  const handleAddCategory = () => {
    openCategoryModal({ pageId: page.id });
  };

  return (
    <div className="ui-page-stack">
      {/* 页面标题区 */}
      <PageHeader
        color={page.color}
        icon={<AppIcon name={page.icon} className="h-5 w-5" />}
        eyebrow={`COLLECTION SPACE · ${pageWebsites.length} SITES`}
        title={page.name}
        description={page.description || '为这一主题自由创建二级分类并整理网站。'}
        actions={
          IS_LOCAL_DEV ? (
            <>
              <button type="button" className="nb-btn text-xs" onClick={() => openPageModal({ pageId: page.id })}>
                <Edit3 className="h-3.5 w-3.5" /> 编辑页面
              </button>
              <button type="button" className="nb-btn text-xs" onClick={handleAddCategory}>
                <FolderPlus className="h-3.5 w-3.5" /> 新建分类
              </button>
              <button type="button" className="nb-btn-accent text-xs" onClick={() => openWebsiteModal({ defaultPageId: page.id, defaultCategoryId: selectedCategory !== 'all' ? selectedCategory : undefined })}>
                <Plus className="h-3.5 w-3.5" /> 添加网站
              </button>
              <button type="button" className="nb-icon-btn h-8 w-8 hover:border-danger hover:bg-danger-soft hover:text-danger" onClick={() => setConfirmDeletePage(true)} title="删除一级页面" aria-label="删除一级页面">
                <Trash2 className="h-4 w-4" />
              </button>
            </>
          ) : undefined
        }
      />

      {/* 分类筛选与工具栏 */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSelectedCategory('all')}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors',
              selectedCategory === 'all'
                ? 'border-accent bg-accent-soft text-accent'
                : 'border-line bg-surface text-muted hover:border-line-strong hover:text-ink',
            )}
          >
            全部
            <span className="text-[11px] opacity-70">{pageCategories.length}</span>
          </button>
          {pageCategories.map((cat) => {
            const active = selectedCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(active ? 'all' : cat.id)}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors',
                  active
                    ? 'border-accent bg-accent-soft text-accent'
                    : 'border-line bg-surface text-muted hover:border-line-strong hover:text-ink',
                )}
              >
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: cat.color }} />
                {cat.name}
                <span className="text-[11px] opacity-70">{websitesByCategory.get(cat.id)?.length ?? 0}</span>
              </button>
            );
          })}
          {IS_LOCAL_DEV && (
            <button type="button" onClick={handleAddCategory} className="rounded-full border border-dashed border-line px-3 py-1.5 text-xs font-medium text-muted transition-colors hover:border-line-strong hover:bg-surface hover:text-ink">
              + 分类
            </button>
          )}
        </div>

        <div className="nb-card-flat flex flex-wrap items-center gap-2.5 p-3">
          <div className="relative min-w-[180px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" />
            <input className="nb-input py-2 pl-9 pr-9" aria-label={`在「${page.name}」中筛选网站`} placeholder={`在「${page.name}」中筛选网站…`} value={filterText} onChange={(e) => setFilterText(e.target.value)} />
            {filterText && (
              <button type="button" className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted transition-colors hover:text-ink" onClick={() => setFilterText('')} aria-label="清除筛选">
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          <div className="flex items-center gap-2 text-xs font-medium text-muted">
            <LayoutList className="h-4 w-4" />
            <NbSelect
              size="sm"
              width="auto"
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
              onlyBroken && 'border-danger bg-danger-soft text-danger hover:border-danger hover:bg-danger-soft',
            )}
            title="仅显示最近一次巡检判定为失效的链接"
          >
            <AlertTriangle className="h-3.5 w-3.5" />仅看失效链接 ({brokenCount})
          </button>
          <button
            type="button"
            onClick={() => setOnlyFavorite((value) => !value)}
            className={cn(
              'nb-btn text-xs',
              onlyFavorite && 'border-accent bg-accent-soft text-accent hover:border-accent hover:bg-accent-soft',
            )}
            title="仅显示已收藏的网站"
          >
            <Star className="h-3.5 w-3.5" />仅看收藏 ({favoriteCount})
          </button>
          {IS_LOCAL_DEV && (
            <button
              type="button"
              onClick={handleToggleSelectionMode}
              className={cn(
                'nb-btn text-xs',
                selectionMode && 'border-accent bg-accent-soft text-accent hover:border-accent hover:bg-accent-soft',
              )}
              title="多选网站后批量移动或删除"
            >
              {selectionMode ? '退出批量管理' : '批量管理'}
            </button>
          )}
          {IS_LOCAL_DEV && !canSortCategories && selectedCategory === 'all' && !onlyBroken && !onlyFavorite && !selectionMode && (
            <span className="text-[11px] font-medium text-subtle">清除筛选后可拖拽分类</span>
          )}
        </div>

        {IS_LOCAL_DEV && selectionMode && (
          <div className="flex flex-wrap items-center gap-2 rounded-card border border-accent bg-accent-soft p-3 text-xs font-medium">
            <span className="font-semibold text-ink">批量管理 · 已选 {selectedCount} 个</span>
            <button type="button" className="nb-btn px-2.5 py-1 text-xs" onClick={handleToggleSelectAll}>
              {allSelected ? '取消全选' : `全选当前可见 (${visibleWebsites.length})`}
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
              <div className="w-full sm:w-48">
                <NbSelect
                  size="sm"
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
          title={onlyBroken ? '当前没有失效链接' : onlyFavorite ? '当前没有收藏的网站' : '该分类不存在或已被删除'}
          description={
            onlyBroken
              ? '可以取消“仅看失效链接”筛选，或到设置页重新巡检全部网站。'
              : onlyFavorite
                ? '可以通过网站卡片的更多操作菜单收藏常逛的站点。'
                : '该分类可能刚刚被移除，你可以返回查看其他分类。'
          }
          action={
            <button
              type="button"
              className="nb-btn"
              onClick={() => {
                if (onlyBroken) setOnlyBroken(false);
                if (onlyFavorite) setOnlyFavorite(false);
                setSelectedCategory('all');
              }}
            >
              {onlyBroken ? '查看全部链接' : onlyFavorite ? '查看全部网站' : '查看全部分类'}
            </button>
          }
        />
      ) : (
        <DndContext sensors={sensors} collisionDetection={collisionDetection} onDragEnd={onCategoryDragEnd}>
          <SortableContext items={pageCatsIds} strategy={verticalListSortingStrategy}>
            <div className="space-y-4 sm:space-y-5">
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
