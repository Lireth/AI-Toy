import type { CSSProperties, ReactNode } from 'react';
import { SortableContext, rectSortingStrategy, useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import type { Website } from '../../types';
import { useAppStore } from '../../stores/useAppStore';
import { IS_LOCAL_DEV } from '../../constants';
import { WebsiteCard, WEBSITE_CARD_WIDTH } from './WebsiteCard';

const GRID_STYLE: CSSProperties = {
  gridTemplateColumns: `repeat(auto-fill, minmax(min(100%, ${WEBSITE_CARD_WIDTH}px), ${WEBSITE_CARD_WIDTH}px))`,
};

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
  emptyState,
  selectable = false,
  selectedIds,
  onToggleSelect,
}: SortableWebsiteGridProps) {
  const pages = useAppStore((s) => s.data.pages);
  const ids = websites.map((w) => w.id);
  const sortable = IS_LOCAL_DEV && enabled;

  if (!websites.length) return <>{emptyState}</>;

  const grid = (
    <div className="grid gap-4" style={GRID_STYLE}>
      {websites.map((website) => {
        const accentColor = pages.find((p) => p.id === website.pageId)?.color || '#6577D8';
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
    <SortableContext items={ids} strategy={rectSortingStrategy}>
      {grid}
    </SortableContext>
  );
}
