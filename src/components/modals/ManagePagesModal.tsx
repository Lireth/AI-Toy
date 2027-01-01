import { useState } from 'react';
import { DndContext, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { SortableContext, arrayMove, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { ArrowDown, ArrowUp, Edit3, GripVertical, Plus, Trash2 } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { AppIcon } from '../ui/AppIcon';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { useAppStore } from '../../stores/useAppStore';
import { useToast } from '../ui/Toast';
import { useUndoSnapshotToast } from '../../hooks/useUndoSnapshotToast';
import { getContrastText } from '../../utils';
import type { Page } from '../../types';

function SortablePageRow({
  page,
  count,
  onEdit,
  onDelete,
  onMove,
}: {
  page: Page;
  count: number;
  onEdit: () => void;
  onDelete: () => void;
  onMove: (dir: -1 | 1) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: page.id });
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`flex items-center gap-2 rounded-card border border-line bg-surface p-2.5 transition-shadow ${isDragging ? 'z-10 opacity-85 shadow-md' : ''}`}
    >
      <button type="button" className="cursor-grab touch-none rounded-md p-1 text-muted transition-colors hover:bg-surfaceAlt hover:text-ink active:cursor-grabbing" {...attributes} {...listeners} aria-label={`拖拽排序 ${page.name}`}>
        <GripVertical className="h-4 w-4" />
      </button>
      <span
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-btn"
        style={{ backgroundColor: page.color, color: getContrastText(page.color) }}
      >
        <AppIcon name={page.icon} className="h-4 w-4" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-ink">{page.name}</p>
        <p className="text-[11px] font-medium text-muted">{count} 个网站</p>
      </div>
      <button type="button" className="nb-icon-btn h-8 w-8" onClick={() => onMove(-1)} title="上移" aria-label={`上移 ${page.name}`}><ArrowUp className="h-3.5 w-3.5" /></button>
      <button type="button" className="nb-icon-btn h-8 w-8" onClick={() => onMove(1)} title="下移" aria-label={`下移 ${page.name}`}><ArrowDown className="h-3.5 w-3.5" /></button>
      <button type="button" className="nb-icon-btn h-8 w-8" onClick={onEdit} title="编辑页面" aria-label={`编辑页面 ${page.name}`}><Edit3 className="h-3.5 w-3.5" /></button>
      <button type="button" className="nb-icon-btn h-8 w-8 hover:border-danger hover:bg-danger-soft hover:text-danger" onClick={onDelete} title="删除页面" aria-label={`删除页面 ${page.name}`}><Trash2 className="h-3.5 w-3.5" /></button>
    </div>
  );
}

export function ManagePagesModal({ onClose, onEditPage, onAddPage }: { onClose: () => void; onEditPage: (id: string) => void; onAddPage: () => void }) {
  const pages = useAppStore((s) => s.data.pages);
  const websites = useAppStore((s) => s.data.websites);
  const categories = useAppStore((s) => s.data.categories);
  const reorderPages = useAppStore((s) => s.reorderPages);
  const deletePage = useAppStore((s) => s.deletePage);
  const { toast } = useToast();
  const notifyWithUndo = useUndoSnapshotToast();
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const sorted = [...pages].sort((a, b) => a.order - b.order);
  const ids = sorted.map((p) => p.id);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));

  const onDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = ids.indexOf(String(active.id));
    const newIndex = ids.indexOf(String(over.id));
    reorderPages(arrayMove(ids, oldIndex, newIndex));
    toast('一级页面顺序已更新');
  };

  const moveBy = (index: number, dir: -1 | 1) => {
    const next = index + dir;
    if (next < 0 || next >= ids.length) return;
    reorderPages(arrayMove(ids, index, next));
  };

  const deleting = pages.find((p) => p.id === deletingId);
  const deletingWebCount = websites.filter((w) => w.pageId === deletingId).length;
  const deletingCatCount = categories.filter((c) => c.pageId === deletingId).length;

  return (
    <>
      <Modal
        open
        onClose={onClose}
        title="管理一级页面"
        subtitle="拖拽手柄或使用箭头调整侧边栏顺序"
        eyebrow="SPACES ORDER"
        maxWidth="max-w-xl"
        footer={
          <>
            <button type="button" className="nb-btn" onClick={onAddPage}><Plus className="h-4 w-4" />新建页面</button>
            <button type="button" className="nb-btn-accent" onClick={onClose}>完成</button>
          </>
        }
      >
        {sorted.length === 0 ? (
          <p className="py-6 text-center text-sm font-medium text-muted">暂无一级页面，点击「新建页面」开始创建。</p>
        ) : (
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
            <SortableContext items={ids} strategy={verticalListSortingStrategy}>
              <div className="space-y-2.5">
                {sorted.map((page, index) => (
                  <SortablePageRow
                    key={page.id}
                    page={page}
                    count={websites.filter((w) => w.pageId === page.id).length}
                    onEdit={() => onEditPage(page.id)}
                    onDelete={() => setDeletingId(page.id)}
                    onMove={(dir) => moveBy(index, dir)}
                  />
                ))}
              </div>
            </SortableContext>
          </DndContext>
        )}
      </Modal>

      {deleting && (
        <ConfirmDialog
          open
          onClose={() => setDeletingId(null)}
          onConfirm={() => {
            deletePage(deleting.id);
            notifyWithUndo(
              `已删除一级页面「${deleting.name}」及其下资源`,
              useAppStore.getState().lastSnapshotId,
            );
            setDeletingId(null);
            if (window.location.hash.includes(deleting.id)) window.location.hash = '#/';
          }}
          title={`删除一级页面「${deleting.name}」？`}
          description={`该页面包含 ${deletingCatCount} 个二级分类、${deletingWebCount} 个网站。删除页面会一并删除这些关联分类、网站及其访问记录。`}
          confirmText="确认删除页面"
        />
      )}
    </>
  );
}
