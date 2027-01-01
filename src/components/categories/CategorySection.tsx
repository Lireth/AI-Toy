import { useState } from 'react';
import { useDroppable, type DraggableAttributes } from '@dnd-kit/core';
import type { SyntheticListenerMap } from '@dnd-kit/core/dist/hooks/utilities';
import { ChevronDown, Edit3, FolderOpen, GripVertical, Plus, Trash2 } from 'lucide-react';
import type { Category, Website } from '../../types';
import { SortableWebsiteGrid } from '../websites/SortableWebsiteGrid';
import { EmptyState } from '../ui/EmptyState';
import { useUiStore } from '../../stores/useUiStore';
import { cn, getContrastText } from '../../utils';
import { IS_LOCAL_DEV } from '../../constants';

interface CategorySectionProps {
  category: Category;
  websites: Website[];
  categoryDragEnabled: boolean;
  websiteDragEnabled: boolean;
  dragAttributes?: DraggableAttributes;
  dragListeners?: SyntheticListenerMap;
  innerRef?: (node: HTMLElement | null) => void;
  dragStyle?: React.CSSProperties;
  isDragging?: boolean;
  onDelete: (categoryId: string) => void;
  selectable?: boolean;
  selectedIds?: Set<string>;
  onToggleSelect?: (websiteId: string) => void;
}

export function CategorySection({
  category,
  websites,
  categoryDragEnabled,
  websiteDragEnabled,
  dragAttributes,
  dragListeners,
  innerRef,
  dragStyle,
  isDragging,
  onDelete,
  selectable = false,
  selectedIds,
  onToggleSelect,
}: CategorySectionProps) {
  const openWebsiteModal = useUiStore((s) => s.openWebsiteModal);
  const openCategoryModal = useUiStore((s) => s.openCategoryModal);
  const [expanded, setExpanded] = useState(true);
  const { setNodeRef: setDropRef, isOver } = useDroppable({
    id: `drop-cat-${category.id}`,
    disabled: !websiteDragEnabled,
  });
  const setSectionRef = (node: HTMLElement | null) => {
    innerRef?.(node);
    setDropRef(node);
  };

  return (
    <section
      ref={setSectionRef}
      style={dragStyle}
      className={cn(
        'nb-card overflow-visible transition-shadow',
        isDragging && 'z-30 rotate-[0.5deg] opacity-95 shadow-lg',
        isOver && !isDragging && 'border-accent ring-2 ring-accent-soft-strong',
      )}
    >
      <div className="flex flex-wrap items-center gap-2.5 rounded-t-card border-b border-line bg-surface px-4 py-3 sm:gap-3 sm:px-5">
        {categoryDragEnabled && dragListeners && (
          <button
            type="button"
            className="flex h-8 w-7 cursor-grab touch-none items-center justify-center rounded-md text-muted transition-colors hover:bg-surfaceAlt hover:text-ink active:cursor-grabbing"
            title="拖拽调整分类顺序"
            aria-label={`拖拽排序分类 ${category.name}`}
            {...dragAttributes}
            {...dragListeners}
          >
            <GripVertical className="h-4 w-4" />
          </button>
        )}
        <span
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-btn"
          style={{ backgroundColor: category.color, color: getContrastText(category.color) }}
        >
          <FolderOpen className="h-4 w-4" />
        </span>
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="flex min-w-0 flex-1 items-center gap-2 text-left"
          aria-expanded={expanded}
          aria-label={`${expanded ? '收起' : '展开'}分类 ${category.name}`}
        >
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-semibold tracking-tight text-ink">{category.name}</h3>
              <span className="nb-tag">{websites.length} 个网站</span>
            </div>
            <p className="mt-0.5 truncate text-xs font-medium text-muted">
              {category.description || (IS_LOCAL_DEV ? '点击右侧按钮为这个分类添加网站' : '这个分类还没有简介')}
            </p>
          </div>
          <ChevronDown className={cn('h-4 w-4 shrink-0 text-muted transition-transform', !expanded && '-rotate-90')} />
        </button>

        <div className="flex items-center gap-1.5 sm:gap-2">
          {IS_LOCAL_DEV && (
            <>
              <button type="button" className="nb-btn-accent px-3 py-1.5 text-xs" onClick={() => openWebsiteModal({ defaultPageId: category.pageId, defaultCategoryId: category.id })}>
                <Plus className="h-3.5 w-3.5" /> 添加网站
              </button>
              <button type="button" className="nb-icon-btn h-8 w-8" onClick={() => openCategoryModal({ categoryId: category.id })} title="编辑分类" aria-label={`编辑分类 ${category.name}`}>
                <Edit3 className="h-4 w-4" />
              </button>
              <button type="button" className="nb-icon-btn h-8 w-8 hover:border-danger hover:bg-danger-soft hover:text-danger" onClick={() => onDelete(category.id)} title="删除分类" aria-label={`删除分类 ${category.name}`}>
                <Trash2 className="h-4 w-4" />
              </button>
            </>
          )}
        </div>
      </div>

      {expanded && (
        <div className="ui-card-padding">
          <SortableWebsiteGrid
            websites={websites}
            enabled={websiteDragEnabled}
            selectable={selectable}
            selectedIds={selectedIds}
            onToggleSelect={onToggleSelect}
            emptyState={
              <EmptyState
                compact
                title="这个分类还是空的"
                description={IS_LOCAL_DEV ? '添加第一个网站，或从其他分类移动资源过来。' : '这个分类暂时还没有收录网站。'}
                action={IS_LOCAL_DEV ? (
                  <button type="button" className="nb-btn" onClick={() => openWebsiteModal({ defaultPageId: category.pageId, defaultCategoryId: category.id })}>
                    <Plus className="h-4 w-4" /> 添加网站
                  </button>
                ) : undefined}
              />
            }
          />
        </div>
      )}
    </section>
  );
}
