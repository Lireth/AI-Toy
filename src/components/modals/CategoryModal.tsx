import { useState } from 'react';
import { Check } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { NbSelect } from '../ui/NbSelect';
import { useAppStore } from '../../stores/useAppStore';
import { useToast } from '../ui/Toast';
import { COLOR_PRESETS } from '../../constants';
import { cn, getContrastText } from '../../utils';

export function CategoryModal({ categoryId, pageId: defaultPageId, onClose }: { categoryId?: string; pageId?: string; onClose: () => void }) {
  const pages = useAppStore((s) => s.data.pages);
  const categories = useAppStore((s) => s.data.categories);
  const existing = useAppStore((s) => s.data.categories.find((c) => c.id === categoryId));
  const addCategory = useAppStore((s) => s.addCategory);
  const updateCategory = useAppStore((s) => s.updateCategory);
  const { toast } = useToast();

  const sortedPages = [...pages].sort((a, b) => a.order - b.order);
  const initialPageId = existing?.pageId || defaultPageId || sortedPages[0]?.id || '';
  const [name, setName] = useState(existing?.name || '');
  const [description, setDescription] = useState(existing?.description || '');
  const [color, setColor] = useState(existing?.color || COLOR_PRESETS[3].value);
  const [pageId, setPageId] = useState(initialPageId);
  const [error, setError] = useState('');

  const submit = () => {
    if (!name.trim()) {
      setError('分类名称不能为空');
      return;
    }
    const duplicate = categories.some((c) => c.pageId === pageId && c.id !== categoryId && c.name.trim().toLowerCase() === name.trim().toLowerCase());
    if (duplicate) {
      setError('该页面下已存在同名分类，请换一个名称');
      return;
    }
    if (existing) {
      updateCategory(existing.id, { name: name.trim(), description: description.trim(), color });
      toast(`分类「${name.trim()}」已更新`);
    } else {
      addCategory({ name: name.trim(), description: description.trim(), color, pageId });
      toast(`已创建分类「${name.trim()}」`);
    }
    onClose();
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={existing ? '编辑二级分类' : '新建二级分类'}
      subtitle="在同一主题下整理细分资源"
      eyebrow="SUB COLLECTION"
      accentColor={color}
      maxWidth="max-w-lg"
      footer={
        <>
          <button type="button" className="nb-btn" onClick={onClose}>取消</button>
          <button type="button" className="nb-btn-accent" onClick={submit}><Check className="h-4 w-4" />保存分类</button>
        </>
      }
    >
      <div className="space-y-4">
        <div>
          <label htmlFor="cat-name" className="nb-label">分类名称 *</label>
          <input id="cat-name" data-autofocus className="nb-input" maxLength={24} value={name} placeholder="例如：AI 绘图、无损音乐、配色工具" onChange={(e) => { setName(e.target.value); setError(''); }} />
        </div>
        <div>
          <label htmlFor="cat-desc" className="nb-label">分类描述</label>
          <input id="cat-desc" className="nb-input" maxLength={60} value={description} placeholder="可选，简短说明分类用途" onChange={(e) => setDescription(e.target.value)} />
        </div>
        <div>
          <label htmlFor="cat-page" className="nb-label">所属一级页面</label>
          <NbSelect
            id="cat-page"
            disabled={Boolean(existing)}
            value={pageId}
            onChange={setPageId}
            options={sortedPages.map((p) => ({ value: p.id, label: p.name }))}
          />
        </div>
        <div>
          <p className="nb-label">分类标签色</p>
          <div className="flex flex-wrap gap-2.5">
            {COLOR_PRESETS.map((preset) => (
              <button
                key={preset.value}
                type="button"
                title={preset.name}
                aria-label={`使用${preset.name}`}
                onClick={() => setColor(preset.value)}
                className={cn(
                  'flex h-8 w-8 items-center justify-center rounded-btn border border-line transition-transform hover:scale-105',
                  color.toLowerCase() === preset.value.toLowerCase() && 'ring-2 ring-accent ring-offset-2 ring-offset-surface',
                )}
                style={{ backgroundColor: preset.value }}
              >
                {color.toLowerCase() === preset.value.toLowerCase() && (
                  <Check className="h-3.5 w-3.5 stroke-[3]" style={{ color: getContrastText(preset.value) }} />
                )}
              </button>
            ))}
          </div>
        </div>
        {error && <p className="text-xs font-medium text-danger">{error}</p>}
      </div>
    </Modal>
  );
}
