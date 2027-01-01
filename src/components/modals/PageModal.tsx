import { useState } from 'react';
import { Check } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { AppIcon } from '../ui/AppIcon';
import { useAppStore } from '../../stores/useAppStore';
import { useToast } from '../ui/Toast';
import { COLOR_PRESETS, PAGE_ICON_OPTIONS } from '../../constants';
import { cn, getContrastText } from '../../utils';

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
          <button type="button" className="nb-btn-accent" onClick={submit}><Check className="h-4 w-4" />保存页面</button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="flex items-center gap-3 rounded-card border border-line p-3.5" style={{ backgroundColor: color, color: getContrastText(color) }}>
          <div className="flex h-11 w-11 items-center justify-center rounded-btn bg-white/90 text-[#171717]">
            <AppIcon name={icon} className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="truncate text-base font-semibold">{name || '页面名称'}</p>
            <p className="truncate text-xs font-medium opacity-80">{description || '专属资源描述会显示在这里'}</p>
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
                  'flex h-10 items-center justify-center rounded-btn border transition-colors',
                  icon === item.value
                    ? 'border-accent bg-accent-soft text-accent'
                    : 'border-line bg-surface text-muted hover:bg-surfaceAlt hover:text-ink',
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
            <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-muted">
              自定义
              <input type="color" value={color} onChange={(e) => setColor(e.target.value.toUpperCase())} className="h-8 w-10 cursor-pointer rounded-btn border border-line bg-transparent p-0.5" />
            </label>
          </div>
        </div>
        {error && <p className="text-xs font-medium text-danger">{error}</p>}
      </div>
    </Modal>
  );
}
