import type { ReactNode } from 'react';
import { DndContext, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { SortableContext, arrayMove, rectSortingStrategy, useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import type { Website } from '../../types';
import { useAppStore } from '../../stores/useAppStore';
import { IS_LOCAL_DEV } from '../../constants';
import { WebsiteCard } from './WebsiteCard';

function SortableItem({
  website,
  accentColor,
  showCategory,
  compact,
  enabled,
  selectable,
  selected,
  onToggleSelect,
}: {
  website: Website;
  accentColor?: string;
  showCategory?: boolean;
  compact?: boolean;
  enabled: boolean;
  selectable?: boolean;
  selected?: boolean;
  onToggleSelect?: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: website.id, disabled: !enabled });
  return (
    <WebsiteCard
      website={website}
      accentColor={accentColor}
      showCategory={showCategory}
      compact={compact}
      sortableEnabled={enabled}
      selectable={selectable}
      selected={selected}
      onToggleSelect={onToggleSelect}
      innerRef={setNodeRef}
      dragAttributes={attributes}
      dragListeners={listeners}
      isDragging={isDragging}
      dragStyle={{ transform: CSS.Transform.toString(transform), transition }}
    />
  );
}

interface SortableWebsiteGridProps {
  websites: Website[];
  showCategory?: boolean;
  compact?: boolean;
  enabled?: boolean;
  categoryId?: string;
  onReorder?: (orderedIds: string[]) => void;
  minCardWidth?: string;
  emptyState?: ReactNode;
  selectable?: boolean;
  selectedIds?: Set<string>;
  onToggleSelect?: (websiteId: string) => void;
}

export function SortableWebsiteGrid({
  websites,
  showCategory = false,
  compact = false,
  enabled = true,
  categoryId,
  onReorder,
  minCardWidth = '230px',
  emptyState,
  selectable = false,
  selectedIds,
  onToggleSelect,
}: SortableWebsiteGridProps) {
  const pages = useAppStore((s) => s.data.pages);
  const reorderWebsites = useAppStore((s) => s.reorderWebsites);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));
  const ids = websites.map((w) => w.id);
  const sortable = IS_LOCAL_DEV && enabled;

  if (!websites.length) return <>{emptyState}</>;

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = ids.indexOf(String(active.id));
    const newIndex = ids.indexOf(String(over.id));
    if (oldIndex < 0 || newIndex < 0) return;
    const next = arrayMove(ids, oldIndex, newIndex);
    if (onReorder) onReorder(next);
    else reorderWebsites(next, categoryId);
  };

  const grid = (
    <div className="grid gap-4" style={{ gridTemplateColumns: `repeat(auto-fill, minmax(min(100%, ${minCardWidth}), 1fr))` }}>
      {websites.map((website) => {
        const accentColor = pages.find((p) => p.id === website.pageId)?.color || '#FFE15A';
        const selected = selectedIds?.has(website.id) ?? false;
        const toggleSelect = () => onToggleSelect?.(website.id);
        return sortable ? (
          <SortableItem
            key={website.id}
            website={website}
            accentColor={accentColor}
            showCategory={showCategory}
            compact={compact}
            enabled
            selectable={selectable}
            selected={selected}
            onToggleSelect={toggleSelect}
          />
        ) : (
          <WebsiteCard
            key={website.id}
            website={website}
            accentColor={accentColor}
            showCategory={showCategory}
            compact={compact}
            sortableEnabled={false}
            selectable={selectable}
            selected={selected}
            onToggleSelect={toggleSelect}
          />
        );
      })}
    </div>
  );

  if (!sortable) return grid;

  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
      <SortableContext items={ids} strategy={rectSortingStrategy}>
        {grid}
      </SortableContext>
    </DndContext>
  );
}
