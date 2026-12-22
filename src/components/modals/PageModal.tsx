import { useState } from 'react';
import { Check } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { AppIcon } from '../ui/AppIcon';
import { useAppStore } from '../../stores/useAppStore';
import { useToast } from '../ui/Toast';
import { COLOR_PRESETS, PAGE_ICON_OPTIONS } from '../../constants';
import { cn } from '../../utils';

export function PageModal({ pageId, onClose }: { pageId?: string; onClose: () => void }) {
  const existing = useAppStore((s) => s.data.pages.find((p) => p.id === pageId));
  const pageCount = useAppStore((s) => s.data.pages.length);
  const addPage = useAppStore((s) => s.addPage);
  const updatePage = useAppStore((s) => s.updatePage);
  const { toast } = useToast();

  const [name, setName] = useState(existing?.name || '');
  const [description, setDescription] = useState(existing?.description || '');
  const [icon, setIcon] = useState(existing?.icon || 'Folder');
  const [color, setColor] = useState(existing?.color || COLOR_PRESETS[pageCount % COLOR_PRESETS.length].value);
  const [error, setError] = useState('');

  const submit = () => {
    if (!name.trim()) {
      setError('页面名称不能为空');
      return;
    }
    if (existing) {
      updatePage(existing.id, { name: name.trim(), description: description.trim(), icon, color });
      toast(`已更新一级页面「${name.trim()}」`);
    } else {
      const id = addPage({ name: name.trim(), description: description.trim() || '我的自定义资源空间。', icon, color });
      toast(`已创建一级页面「${name.trim()}」`);
      window.location.hash = `#/page/${encodeURIComponent(id)}`;
    }
    onClose();
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={existing ? '编辑一级页面' : '新建一级页面'}
      subtitle="定制你的资源空间名称、图标与专属强调色"
      eyebrow="CUSTOM SPACE"
      accentColor={color}
      maxWidth="max-w-xl"
      footer={
        <>
          <button type="button" className="nb-btn" onClick={onClose}>取消</button>
          <button type="button" className="nb-btn-dark" onClick={submit}><Check className="h-4 w-4" />保存页面</button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="flex items-center gap-3 rounded-xl border-2 border-line p-3.5" style={{ backgroundColor: color }}>
          <div className="flex h-12 w-12 items-center justify-center rounded-xl border-2 border-[#171717] bg-white text-[#171717] shadow-hard-sm">
            <AppIcon name={icon} className="h-6 w-6" />
          </div>
          <div className="text-[#171717]">
            <p className="text-lg font-black">{name || '页面名称'}</p>
            <p className="text-xs font-medium opacity-80">{description || '专属资源描述会显示在这里'}</p>
          </div>
        </div>

        <div>
          <label htmlFor="page-name" className="nb-label">页面名称 *</label>
          <input id="page-name" data-autofocus className="nb-input" maxLength={16} value={name} placeholder="例如：设计、工具、游戏" onChange={(e) => { setName(e.target.value); setError(''); }} />
        </div>
        <div>
          <label htmlFor="page-desc" className="nb-label">一句话描述</label>
          <input id="page-desc" className="nb-input" maxLength={80} value={description} placeholder="这个页面收纳什么样的网站？" onChange={(e) => setDescription(e.target.value)} />
        </div>
        <div>
          <p className="nb-label">选择图标</p>
          <div className="grid grid-cols-6 gap-2 sm:grid-cols-8">
            {PAGE_ICON_OPTIONS.map((item) => (
              <button
                key={item.value}
                type="button"
                title={item.label}
                onClick={() => setIcon(item.value)}
                className={cn(
                  'flex h-10 items-center justify-center rounded-lg border-2 border-line transition',
                  icon === item.value ? 'bg-lemon text-[#171717] shadow-hard-sm -translate-y-0.5' : 'bg-surface text-ink hover:bg-surfaceAlt',
                )}
              >
                <AppIcon name={item.value} className="h-5 w-5" />
              </button>
            ))}
          </div>
        </div>
        <div>
          <p className="nb-label">主题强调色</p>
          <div className="flex flex-wrap items-center gap-2.5">
            {COLOR_PRESETS.map((preset) => (
              <button
                key={preset.value}
                type="button"
                title={preset.name}
                onClick={() => setColor(preset.value)}
                className={cn(
                  'flex h-9 w-9 items-center justify-center rounded-lg border-2 border-[#171717] transition',
                  color.toLowerCase() === preset.value.toLowerCase() && 'ring-2 ring-[#5478F5] ring-offset-2 ring-offset-[var(--bg-card)]',
                )}
                style={{ backgroundColor: preset.value }}
              >
                {color.toLowerCase() === preset.value.toLowerCase() && <Check className="h-4 w-4 text-[#171717] stroke-[3]" />}
              </button>
            ))}
            <label className="flex cursor-pointer items-center gap-2 text-xs font-bold text-muted">
              自定义
              <input type="color" value={color} onChange={(e) => setColor(e.target.value.toUpperCase())} className="h-9 w-11 cursor-pointer rounded border-2 border-[#171717] bg-transparent p-0.5" />
            </label>
          </div>
        </div>
        {error && <p className="text-xs font-bold text-red-500">{error}</p>}
      </div>
    </Modal>
  );
}
