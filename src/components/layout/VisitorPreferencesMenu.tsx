import { useRef, useState } from 'react';
import { Check, SlidersHorizontal } from 'lucide-react';
import { useAppStore } from '../../stores/useAppStore';
import { useClickOutside } from '../../hooks/useClickOutside';
import { COLOR_PRESETS } from '../../constants';
import { cn } from '../../utils';

/** 只读部署版访客的本地展示偏好菜单：仅影响当前浏览器，不改写共享快照 */
export function VisitorPreferencesMenu() {
  const settings = useAppStore((s) => s.data.settings);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  useClickOutside(containerRef, () => setOpen(false), open);

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        className="nb-icon-btn h-11 w-11"
        onClick={() => setOpen((value) => !value)}
        aria-label="显示偏好设置"
        aria-expanded={open}
        title="显示偏好设置"
      >
        <SlidersHorizontal className="h-4.5 w-4.5" />
      </button>

      {open && (
        <div className="absolute right-0 top-[52px] z-50 w-64 rounded-xl border-2 border-line bg-surface p-3.5 text-ink shadow-hard-lg animate-pop-in">
          <p className="font-mono text-[11px] font-bold uppercase tracking-widest text-muted">DISPLAY PREFERENCES</p>
          <p className="mt-1 text-xs font-black text-ink">本地展示偏好</p>
          <p className="mt-0.5 text-[11px] leading-relaxed text-muted">
            仅保存在当前浏览器，不会修改共享导航数据。
          </p>

          <div className="mt-3">
            <p className="nb-label">主题模式</p>
            <div className="grid grid-cols-3 gap-2">
              {(['light', 'dark', 'system'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => updateSettings({ theme: mode })}
                  className={cn(
                    'flex items-center justify-center gap-1.5 rounded-lg border-2 border-line px-2 py-1.5 text-xs font-black transition',
                    settings.theme === mode
                      ? 'bg-lemon text-[#171717] shadow-hard-sm'
                      : 'bg-surface text-ink hover:bg-surfaceAlt',
                  )}
                >
                  {mode === 'light' ? '浅色' : mode === 'dark' ? '深色' : '系统'}
                  {settings.theme === mode && <Check className="h-3.5 w-3.5" />}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-3">
            <p className="nb-label">强调色</p>
            <div className="flex flex-wrap gap-1.5">
              {COLOR_PRESETS.map((preset) => (
                <button
                  key={preset.value}
                  type="button"
                  title={preset.name}
                  aria-label={`使用${preset.name}强调色`}
                  onClick={() => updateSettings({ accentColor: preset.value })}
                  className={cn(
                    'flex h-7 w-7 items-center justify-center rounded-lg border-2 border-[#171717] transition',
                    settings.accentColor.toLowerCase() === preset.value.toLowerCase() &&
                      'ring-2 ring-[#5478F5] ring-offset-1 ring-offset-[var(--bg-card)]',
                  )}
                  style={{ backgroundColor: preset.value }}
                >
                  {settings.accentColor.toLowerCase() === preset.value.toLowerCase() && (
                    <Check className="h-3.5 w-3.5 text-[#171717] stroke-[3]" />
                  )}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-3">
            <p className="nb-label">布局密度</p>
            <div className="grid grid-cols-2 gap-2">
              {([
                { value: 'comfortable', label: '宽松' },
                { value: 'compact', label: '紧凑' },
              ] as const).map((item) => (
                <button
                  key={item.value}
                  type="button"
                  onClick={() => updateSettings({ density: item.value })}
                  className={cn(
                    'rounded-lg border-2 border-line px-2 py-1.5 text-xs font-black transition',
                    settings.density === item.value
                      ? 'bg-lemon text-[#171717] shadow-hard-sm'
                      : 'bg-surface text-ink hover:bg-surfaceAlt',
                  )}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-3 flex items-center justify-between rounded-lg border-2 border-line bg-surfaceAlt/50 px-2.5 py-2">
            <span className="text-xs font-bold text-ink">折叠侧边栏</span>
            <button
              type="button"
              role="switch"
              aria-checked={settings.sidebarCollapsed}
              aria-label="切换折叠侧边栏"
              onClick={() => updateSettings({ sidebarCollapsed: !settings.sidebarCollapsed })}
              className={cn(
                'flex h-6 w-11 items-center rounded-full border-2 border-line p-0.5 transition',
                settings.sidebarCollapsed ? 'bg-lemon' : 'bg-surface',
              )}
            >
              <span
                className={cn(
                  'h-4 w-4 rounded-full border-2 border-line bg-white transition-transform',
                  settings.sidebarCollapsed && 'translate-x-5',
                )}
              />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
