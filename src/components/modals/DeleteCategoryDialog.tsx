import { useState } from 'react';
import { FolderInput, Trash2 } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { NbSelect } from '../ui/NbSelect';
import { useAppStore } from '../../stores/useAppStore';
import { useToast } from '../ui/Toast';
import { useUndoSnapshotToast } from '../../hooks/useUndoSnapshotToast';
import { cn } from '../../utils';

export function DeleteCategoryDialog({ categoryId, onClose }: { categoryId: string; onClose: () => void }) {
  const category = useAppStore((s) => s.data.categories.find((c) => c.id === categoryId));
  const categories = useAppStore((s) => s.data.categories);
  const pages = useAppStore((s) => s.data.pages);
  const websites = useAppStore((s) => s.data.websites);
  const deleteCategory = useAppStore((s) => s.deleteCategory);
  const { toast } = useToast();
  const notifyWithUndo = useUndoSnapshotToast();

  const insideWebsites = websites.filter((w) => w.categoryId === categoryId);
  const otherCategories = categories
    .filter((c) => c.id !== categoryId)
    .sort((a, b) => (a.pageId === category?.pageId ? -1 : 0) - (b.pageId === category?.pageId ? -1 : 0) || a.order - b.order);

  const [mode, setMode] = useState<'move' | 'delete'>(otherCategories.length ? 'move' : 'delete');
  const [targetId, setTargetId] = useState(otherCategories[0]?.id || '');

  if (!category) return null;

  const handleConfirm = () => {
    const ok = deleteCategory(category.id, mode === 'move' ? { mode: 'move', targetCategoryId: targetId } : { mode: 'delete' });
    if (!ok) {
      toast('目标分类无效，请选择其他分类', 'error');
      return;
    }
    notifyWithUndo(
      `已删除分类「${category.name}」${insideWebsites.length && mode === 'move' ? '，网站已安全迁移' : ''}`,
      useAppStore.getState().lastSnapshotId,
    );
    onClose();
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={`删除分类「${category.name}」？`}
      subtitle={insideWebsites.length ? `该分类下有 ${insideWebsites.length} 个网站，请选择如何处理` : '这是一个空分类，删除不会影响任何网站'}
      eyebrow="DELETE CATEGORY"
      maxWidth="max-w-lg"
      footer={
        <>
          <button type="button" className="nb-btn" onClick={onClose}>取消</button>
          <button type="button" className="nb-btn-danger" onClick={handleConfirm} disabled={insideWebsites.length > 0 && mode === 'move' && !targetId}>
            <Trash2 className="h-4 w-4" />确认删除
          </button>
        </>
      }
    >
      {insideWebsites.length === 0 ? (
        <p className="text-sm font-medium leading-relaxed text-muted">分类及其排序信息将被移除，操作完成后可在提示中点击“撤销”恢复。</p>
      ) : (
        <div className="space-y-3">
          {otherCategories.length > 0 && (
            <label className={cn('block cursor-pointer rounded-card border p-3.5 transition-colors', mode === 'move' ? 'border-accent bg-accent-soft' : 'border-line bg-surface hover:bg-surfaceAlt')}>
              <div className="flex items-center gap-2.5">
                <input type="radio" name="delete-strategy" checked={mode === 'move'} onChange={() => setMode('move')} className="accent-accent" />
                <FolderInput className="h-4 w-4 text-accent" />
                <span className="text-sm font-semibold text-ink">迁移网站到其他分类（推荐）</span>
              </div>
              {mode === 'move' && (
                <div className="mt-2.5 pl-6">
                  <NbSelect
                    ariaLabel="选择迁移目标分类"
                    value={targetId}
                    onChange={setTargetId}
                    options={otherCategories.map((cat) => {
                      const page = pages.find((p) => p.id === cat.pageId);
                      return { value: cat.id, label: `${page?.name || '未知页面'} / ${cat.name}` };
                    })}
                  />
                </div>
              )}
            </label>
          )}

          <label className={cn('block cursor-pointer rounded-card border p-3.5 transition-colors', mode === 'delete' ? 'border-danger bg-danger-soft' : 'border-line bg-surface hover:bg-surfaceAlt')}>
            <div className="flex items-center gap-2.5">
              <input type="radio" name="delete-strategy" checked={mode === 'delete'} onChange={() => setMode('delete')} className="accent-accent" />
              <Trash2 className="h-4 w-4 text-danger" />
              <span className="text-sm font-semibold text-ink">连同分类下的 {insideWebsites.length} 个网站一起删除</span>
            </div>
            {mode === 'delete' && (
              <p className="mt-2 pl-7 text-xs font-medium text-danger">警告：相关网站与访问记录将一并移除，操作完成后可在提示中点击“撤销”恢复。</p>
            )}
          </label>
        </div>
      )}
    </Modal>
  );
}
