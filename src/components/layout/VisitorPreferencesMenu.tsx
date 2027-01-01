import { useRef, useState } from 'react';
import { Check, SlidersHorizontal } from 'lucide-react';
import { useAppStore } from '../../stores/useAppStore';
import { useClickOutside } from '../../hooks/useClickOutside';
import { COLOR_PRESETS } from '../../constants';
import { cn, getContrastText } from '../../utils';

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
        className="nb-icon-btn h-9 w-9"
        onClick={() => setOpen((value) => !value)}
        aria-label="显示偏好设置"
        aria-expanded={open}
        title="显示偏好设置"
      >
        <SlidersHorizontal className="h-4 w-4" />
      </button>

      {open && (
        <div className="absolute right-0 top-11 z-50 w-64 rounded-card border border-line bg-surface p-4 text-ink shadow-lg animate-pop-in">
          <p className="ui-eyebrow">DISPLAY PREFERENCES</p>
          <p className="mt-1 text-sm font-semibold text-ink">本地展示偏好</p>
          <p className="mt-0.5 text-xs leading-relaxed text-muted">
            仅保存在当前浏览器，不会修改共享导航数据。
          </p>

          <div className="mt-3.5">
            <p className="nb-label">主题模式</p>
            <div className="grid grid-cols-3 gap-1.5">
              {(['light', 'dark', 'system'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => updateSettings({ theme: mode })}
                  className={cn(
                    'flex items-center justify-center gap-1 rounded-btn border px-2 py-1.5 text-xs font-medium transition-colors',
                    settings.theme === mode
                      ? 'border-accent bg-accent-soft text-accent'
                      : 'border-line bg-surface text-muted hover:bg-surfaceAlt hover:text-ink',
                  )}
                >
                  {mode === 'light' ? '浅色' : mode === 'dark' ? '深色' : '系统'}
                  {settings.theme === mode && <Check className="h-3 w-3" />}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-3.5">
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
                    'flex h-7 w-7 items-center justify-center rounded-btn border border-line transition-transform hover:scale-105',
                    settings.accentColor.toLowerCase() === preset.value.toLowerCase() && 'ring-2 ring-accent ring-offset-1 ring-offset-surface',
                  )}
                  style={{ backgroundColor: preset.value }}
                >
                  {settings.accentColor.toLowerCase() === preset.value.toLowerCase() && (
                    <Check className="h-3.5 w-3.5" style={{ color: getContrastText(preset.value) }} />
                  )}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-3.5">
            <p className="nb-label">布局密度</p>
            <div className="grid grid-cols-2 gap-1.5">
              {([
                { value: 'comfortable', label: '宽松' },
                { value: 'compact', label: '紧凑' },
              ] as const).map((item) => (
                <button
                  key={item.value}
                  type="button"
                  onClick={() => updateSettings({ density: item.value })}
                  className={cn(
                    'rounded-btn border px-2 py-1.5 text-xs font-medium transition-colors',
                    settings.density === item.value
                      ? 'border-accent bg-accent-soft text-accent'
                      : 'border-line bg-surface text-muted hover:bg-surfaceAlt hover:text-ink',
                  )}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-3.5 flex items-center justify-between rounded-btn border border-line bg-surfaceAlt px-2.5 py-2">
            <span className="text-xs font-medium text-ink">折叠侧边栏</span>
            <button
              type="button"
              role="switch"
              aria-checked={settings.sidebarCollapsed}
              aria-label="切换折叠侧边栏"
              onClick={() => updateSettings({ sidebarCollapsed: !settings.sidebarCollapsed })}
              className={cn(
                'flex h-5 w-9 items-center rounded-full border border-line p-0.5 transition-colors',
                settings.sidebarCollapsed ? 'bg-accent-solid' : 'bg-surfaceAlt',
              )}
            >
              <span
                className={cn(
                  'h-3.5 w-3.5 rounded-full bg-white shadow-xs transition-transform',
                  settings.sidebarCollapsed && 'translate-x-4',
                )}
              />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
