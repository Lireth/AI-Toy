import { useState } from 'react';
import {
  Activity,
  ArrowDown,
  ArrowUp,
  Camera,
  Check,
  Download,
  Edit3,
  Eye,
  EyeOff,
  HardDrive,
  History,
  ImageUp,
  Monitor,
  Moon,
  Palette,
  RefreshCw,
  RotateCcw,
  Sun,
  Upload,
} from 'lucide-react';
import { useAppStore } from '../stores/useAppStore';
import { useUiStore } from '../stores/useUiStore';
import { PageHeader } from '../components/layout/PageHeader';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { useToast } from '../components/ui/Toast';
import { useUndoSnapshotToast } from '../hooks/useUndoSnapshotToast';
import { COLOR_PRESETS, DASHBOARD_MODULE_META, DATA_VERSION, STORAGE_KEY, VISIT_RECORDS_KEY } from '../constants';
import { serializeExport } from '../services/storage';
import { buildBookmarksHtml, buildMarkdownExport } from '../services/exportFormats';
import { fetchWebsitesLogos } from '../services/metadata';
import { checkWebsitesLinks, getStaleHealthTargets, healthFromResult } from '../services/linkHealth';
import { MAX_SNAPSHOTS, type SnapshotRecord } from '../services/snapshots';
import { BatchImportModal } from '../components/modals/BatchImportModal';
import { cn, formatDateTime, getContrastText } from '../utils';

export function SettingsPage() {
  const settings = useAppStore((s) => s.data.settings);
  const modules = useAppStore((s) => s.data.dashboardLayout.modules);
  const websites = useAppStore((s) => s.data.websites);
  const websitesCount = websites.length;
  const missingLogosCount = websites.filter((w) => !w.icon.trim()).length;
  const recordsCount = useAppStore((s) => s.data.visitRecords.length);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const updateWebsite = useAppStore((s) => s.updateWebsite);
  const batchUpdateWebsiteHealth = useAppStore((s) => s.batchUpdateWebsiteHealth);
  const batchUpdateWebsiteIcons = useAppStore((s) => s.batchUpdateWebsiteIcons);
  const setModuleVisible = useAppStore((s) => s.setDashboardModuleVisible);
  const moveModule = useAppStore((s) => s.moveDashboardModule);
  const resetDemoData = useAppStore((s) => s.resetDemoData);
  const snapshots = useAppStore((s) => s.snapshots);
  const createManualSnapshot = useAppStore((s) => s.createManualSnapshot);
  const restoreSnapshot = useAppStore((s) => s.restoreSnapshot);
  const triggerImport = useUiStore((s) => s.triggerImport);
  const openWebsiteModal = useUiStore((s) => s.openWebsiteModal);
  const { toast } = useToast();
  const notifyWithUndo = useUndoSnapshotToast();

  const [confirmReset, setConfirmReset] = useState(false);
  const [restoringSnapshot, setRestoringSnapshot] = useState<SnapshotRecord | null>(null);
  const [batchImportOpen, setBatchImportOpen] = useState(false);
  const [logoFetching, setLogoFetching] = useState(false);
  const [logoProgress, setLogoProgress] = useState({ done: 0, total: 0 });
  const [linkChecking, setLinkChecking] = useState(false);
  const [linkProgress, setLinkProgress] = useState({ done: 0, total: 0 });

  const brokenWebsites = websites.filter((website) => website.healthStatus === 'broken');
  const healthyCount = websites.filter((website) => website.healthStatus === 'ok').length;
  const unknownCount = websites.length - brokenWebsites.length - healthyCount;

  const handleExport = () => {
    const data = useAppStore.getState().data;
    const blob = new Blob([serializeExport(data)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ai-toy-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast('完整数据已导出为 JSON 文件');
  };

  const downloadText = (filename: string, content: string, type: string) => {
    const blob = new Blob([content], { type });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportBookmarks = () => {
    const data = useAppStore.getState().data;
    downloadText(
      `ai-toy-bookmarks-${new Date().toISOString().slice(0, 10)}.html`,
      buildBookmarksHtml(data),
      'text/html;charset=utf-8',
    );
    toast('已导出浏览器书签 HTML，可导入 Chrome / Edge / Firefox');
  };

  const handleExportMarkdown = () => {
    const data = useAppStore.getState().data;
    downloadText(
      `ai-toy-nav-${new Date().toISOString().slice(0, 10)}.md`,
      buildMarkdownExport(data),
      'text/markdown;charset=utf-8',
    );
    toast('已导出 Markdown 导航清单');
  };

  const handleCheckLinks = async (scope: 'all' | 'stale' = 'all') => {
    if (linkChecking) return;
    const allTargets = useAppStore.getState().data.websites;
    const targets = scope === 'stale' ? getStaleHealthTargets(allTargets) : allTargets;
    if (!targets.length) {
      toast(scope === 'stale' ? '所有链接都在有效期内，无需巡检' : '还没有收录网站需要巡检', 'info');
      return;
    }
    setLinkChecking(true);
    setLinkProgress({ done: 0, total: targets.length });
    try {
      const pending: Record<string, ReturnType<typeof healthFromResult>> = {};
      let pendingCount = 0;
      const flush = () => {
        if (!pendingCount) return;
        batchUpdateWebsiteHealth({ ...pending });
        for (const key of Object.keys(pending)) delete pending[key];
        pendingCount = 0;
      };
      const summary = await checkWebsitesLinks(targets, {
        concurrency: 4,
        onResult: (id, result) => {
          pending[id] = healthFromResult(result);
          pendingCount += 1;
          if (pendingCount >= 8) flush();
        },
        onProgress: (done, total) => setLinkProgress({ done, total }),
      });
      flush();
      toast(
        `链接巡检完成：正常 ${summary.ok} 个，异常 ${summary.broken} 个`,
        summary.broken > 0 ? 'info' : 'success',
      );
    } catch (err) {
      toast(err instanceof Error ? err.message : '链接巡检失败', 'error');
    } finally {
      setLinkChecking(false);
    }
  };

  const handleFetchLogos = async (overwrite: boolean) => {
    if (logoFetching) return;
    const targets = useAppStore.getState().data.websites;
    setLogoFetching(true);
    setLogoProgress({ done: 0, total: overwrite ? targets.length : targets.filter((w) => !w.icon.trim()).length });
    try {
      const pending: Record<string, string> = {};
      let pendingCount = 0;
      const flush = () => {
        if (!pendingCount) return;
        batchUpdateWebsiteIcons({ ...pending });
        for (const key of Object.keys(pending)) delete pending[key];
        pendingCount = 0;
      };
      const summary = await fetchWebsitesLogos(targets, {
        overwrite,
        onUpdate: (id, icon) => {
          pending[id] = icon;
          pendingCount += 1;
          if (pendingCount >= 8) flush();
        },
        onProgress: (done, total) => setLogoProgress({ done, total }),
      });
      flush();
      const parts = [`更新 ${summary.updated} 个`];
      if (summary.failed > 0) parts.push(`${summary.failed} 个未能识别（访问时仍会自动显示域名图标）`);
      toast(`Logo 抓取完成：${parts.join('，')}`);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Logo 抓取失败', 'error');
    } finally {
      setLogoFetching(false);
    }
  };

  let storageSizeKb: string;
  try {
    const coreRaw = localStorage.getItem(STORAGE_KEY) || '';
    const visitsRaw = localStorage.getItem(VISIT_RECORDS_KEY) || '';
    storageSizeKb = ((new Blob([coreRaw, visitsRaw]).size) / 1024).toFixed(1);
  } catch {
    storageSizeKb = '-';
  }

  return (
    <div className="ui-page-stack">
      <PageHeader
        color="#6577D8"
        icon={<Palette className="h-5 w-5" />}
        eyebrow="MAKE IT YOURS"
        title="外观设置"
        description="所有更改立即生效，并自动保存到当前浏览器。"
      />

      <div className="grid gap-4 lg:grid-cols-2 lg:gap-5">
        {/* 外观主题与强调色 */}
        <section className="nb-card space-y-5 p-5">
          <div>
            <h3 className="ui-section-title flex items-center gap-2"><Sun className="h-4 w-4 text-accent" />主题模式</h3>
            <p className="ui-section-subtitle">浅色、深色或跟随系统，切换后立即预览效果</p>
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
              {([
                { mode: 'light', title: '浅色主题', sub: 'Light', bg: '#f4f5f7', card: '#ffffff', text: '#1b1f27', line: '#e4e7ec', icon: <Sun className="h-4 w-4" /> },
                { mode: 'dark', title: '深色主题', sub: 'Dark', bg: '#0f1115', card: '#171a20', text: '#e7e9ee', line: '#282d36', icon: <Moon className="h-4 w-4" /> },
                { mode: 'system', title: '跟随系统', sub: 'Auto', bg: '#f4f5f7', card: '#ffffff', text: '#1b1f27', line: '#e4e7ec', icon: <Monitor className="h-4 w-4" /> },
              ] as const).map((item) => {
                const active = settings.theme === item.mode;
                return (
                  <button
                    key={item.mode}
                    type="button"
                    onClick={() => updateSettings({ theme: item.mode })}
                    className={cn(
                      'rounded-card border p-2.5 text-left transition-colors',
                      active
                        ? 'border-accent bg-accent-soft'
                        : 'border-line bg-surface hover:border-line-strong hover:bg-surfaceAlt',
                    )}
                  >
                    <div className="rounded-btn border p-2.5" style={{ backgroundColor: item.bg, borderColor: item.line }}>
                      <div className="mb-2 h-2 w-8 rounded-sm" style={{ backgroundColor: settings.accentColor }} />
                      <div className="grid grid-cols-3 gap-1.5">
                        <div className="col-span-2 h-7 rounded-sm border" style={{ backgroundColor: item.card, borderColor: item.line }} />
                        <div className="h-7 rounded-sm" style={{ backgroundColor: settings.accentColor, opacity: 0.85 }} />
                      </div>
                      <p className="mt-2 text-xs font-semibold" style={{ color: item.text }}>{item.sub}</p>
                    </div>
                    <div className="mt-2.5 flex items-center justify-between px-0.5 text-xs font-semibold text-ink">
                      <span className="flex items-center gap-1.5">{item.icon}{item.title}</span>
                      {active && <span className="flex h-4 w-4 items-center justify-center rounded-full bg-accent-solid text-accent-fg"><Check className="h-2.5 w-2.5 stroke-[3]" /></span>}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="border-t border-line pt-5">
            <h3 className="text-sm font-semibold text-ink">全局强调色</h3>
            <p className="mt-0.5 text-xs text-muted">影响主按钮、选中状态、图表与高亮；默认使用柔和靛蓝</p>
            <div className="mt-3 flex flex-wrap items-center gap-2.5">
              {COLOR_PRESETS.map((preset) => {
                const active = settings.accentColor.toLowerCase() === preset.value.toLowerCase();
                return (
                  <button
                    key={preset.value}
                    type="button"
                    title={preset.name}
                    aria-label={`使用${preset.name}强调色`}
                    onClick={() => updateSettings({ accentColor: preset.value })}
                    className={cn(
                      'flex h-9 w-9 items-center justify-center rounded-btn border border-line transition-transform hover:scale-105',
                      active && 'ring-2 ring-accent ring-offset-2 ring-offset-surface',
                    )}
                    style={{ backgroundColor: preset.value }}
                  >
                    {active && <Check className="h-4 w-4 stroke-[3]" style={{ color: getContrastText(preset.value) }} />}
                  </button>
                );
              })}
              <label className="flex cursor-pointer items-center gap-2 rounded-btn border border-line px-2.5 py-1.5 text-xs font-medium text-muted transition-colors hover:border-line-strong hover:text-ink">
                自选色
                <input type="color" value={settings.accentColor} onChange={(e) => updateSettings({ accentColor: e.target.value.toUpperCase() })} className="h-6 w-8 cursor-pointer border-0 bg-transparent p-0" aria-label="自定义强调色" />
              </label>
            </div>
          </div>
        </section>

        {/* 布局与侧栏 */}
        <section className="nb-card space-y-5 p-5">
          <div>
            <h3 className="ui-section-title">布局与侧栏</h3>
            <p className="ui-section-subtitle">根据屏幕尺寸与浏览习惯调整工作区密度</p>
          </div>

          <div className="rounded-card border border-line bg-surfaceAlt p-4">
            <p className="text-sm font-semibold text-ink">布局密度</p>
            <p className="mt-0.5 text-xs text-muted">紧凑模式会缩短卡片描述并收紧留白</p>
            <div className="mt-3 grid grid-cols-2 gap-3">
              {([
                { value: 'comfortable', label: '宽松舒适', sub: '适合桌面浏览' },
                { value: 'compact', label: '紧凑高效', sub: '一屏更多网站' },
              ] as const).map((item) => {
                const active = settings.density === item.value;
                return (
                  <button
                    key={item.value}
                    type="button"
                    onClick={() => updateSettings({ density: item.value })}
                    className={cn(
                      'rounded-card border p-3 text-left transition-colors',
                      active
                        ? 'border-accent bg-accent-soft'
                        : 'border-line bg-surface hover:border-line-strong hover:bg-surfaceAlt',
                    )}
                  >
                    <p className={cn('flex items-center justify-between text-sm font-semibold', active ? 'text-accent' : 'text-ink')}>
                      {item.label}
                      {active && <Check className="h-3.5 w-3.5" />}
                    </p>
                    <p className="mt-0.5 text-xs font-medium text-muted">{item.sub}</p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-between gap-4 rounded-card border border-line bg-surfaceAlt p-4">
            <div>
              <p className="text-sm font-semibold text-ink">折叠侧边栏</p>
              <p className="mt-0.5 text-xs text-muted">仅保留图标，为内容区让出空间</p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.sidebarCollapsed}
              aria-label="切换折叠侧边栏"
              onClick={() => updateSettings({ sidebarCollapsed: !settings.sidebarCollapsed })}
              className={cn(
                'flex h-6 w-11 shrink-0 items-center rounded-full border border-line p-0.5 transition-colors',
                settings.sidebarCollapsed ? 'bg-accent-solid' : 'bg-surface',
              )}
            >
              <span className={cn('h-4 w-4 rounded-full bg-white shadow-xs transition-transform', settings.sidebarCollapsed && 'translate-x-5')} />
            </button>
          </div>
        </section>
      </div>

      {/* 首页模块 */}
      <section className="nb-card p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="ui-section-title">首页仪表盘模块</h3>
            <p className="ui-section-subtitle">控制首页各模块的显示状态与排列顺序（欢迎区与快捷入口始终保留）</p>
          </div>
          <button type="button" className="nb-btn px-2.5 py-1.5 text-xs" onClick={() => { modules.forEach((m) => !m.visible && setModuleVisible(m.id, true)); toast('已显示全部首页模块'); }}>
            全部显示
          </button>
        </div>
        <div className="grid gap-2.5 md:grid-cols-2">
          {modules.map((item, index) => {
            const meta = DASHBOARD_MODULE_META.find((m) => m.id === item.id)!;
            return (
              <div key={item.id} className={cn('flex items-center gap-3 rounded-card border border-line p-3', item.visible ? 'bg-surface' : 'bg-surfaceAlt opacity-75')}>
                <button
                  type="button"
                  onClick={() => setModuleVisible(item.id, !item.visible)}
                  className={cn(
                    'flex h-8 w-8 shrink-0 items-center justify-center rounded-btn border transition-colors',
                    item.visible ? 'border-accent bg-accent-soft text-accent' : 'border-line bg-surface text-muted',
                  )}
                  title={item.visible ? '隐藏模块' : '显示模块'}
                  aria-label={`${item.visible ? '隐藏' : '显示'}${meta.name}`}
                >
                  {item.visible ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
                </button>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-ink">{meta.name}</p>
                  <p className="truncate text-xs text-muted">{meta.description}</p>
                </div>
                <button type="button" className="nb-icon-btn h-8 w-8" disabled={index === 0} onClick={() => moveModule(item.id, -1)} title="上移模块" aria-label={`上移${meta.name}`}><ArrowUp className="h-3.5 w-3.5" /></button>
                <button type="button" className="nb-icon-btn h-8 w-8" disabled={index === modules.length - 1} onClick={() => moveModule(item.id, 1)} title="下移模块" aria-label={`下移${meta.name}`}><ArrowDown className="h-3.5 w-3.5" /></button>
              </div>
            );
          })}
        </div>
      </section>

      {/* 数据管理 */}
      <section className="nb-card p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h3 className="ui-section-title flex items-center gap-2"><HardDrive className="h-4 w-4 text-accent" />本地数据与备份</h3>
            <p className="mt-1 text-xs text-muted">当前收录 {websitesCount} 个网站 · {recordsCount} 条访问记录 · 已占用约 {storageSizeKb} KB</p>
          </div>
          <span className="nb-tag bg-success-soft text-success">SCHEMA V{DATA_VERSION}</span>
        </div>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div className="rounded-card border border-line bg-surfaceAlt p-4">
            <p className="text-sm font-semibold text-ink">导出 JSON 备份</p>
            <p className="mt-1 text-xs leading-relaxed text-muted">完整导出页面、分类、网站、访问记录、外观与首页布局设置。</p>
            <div className="mt-4 flex flex-wrap gap-2">
              <button type="button" className="nb-btn-accent text-xs" onClick={handleExport}><Download className="h-4 w-4" />立即导出</button>
              <button type="button" className="nb-btn text-xs" onClick={handleExportBookmarks}><Download className="h-3.5 w-3.5" />导出书签 HTML</button>
              <button type="button" className="nb-btn text-xs" onClick={handleExportMarkdown}><Download className="h-3.5 w-3.5" />导出 Markdown</button>
            </div>
          </div>
          <div className="rounded-card border border-line bg-surfaceAlt p-4">
            <p className="text-sm font-semibold text-ink">从 JSON 恢复</p>
            <p className="mt-1 text-xs leading-relaxed text-muted">导入前自动检查文件格式、版本与关联关系，二次确认后才覆盖。</p>
            <button type="button" className="nb-btn mt-4 text-xs" onClick={triggerImport}><Upload className="h-4 w-4" />选择 JSON 文件</button>
          </div>
        </div>

        {/* Logo 自动抓取 */}
        <div className="mt-4 rounded-card border border-line bg-surfaceAlt p-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-2 text-sm font-semibold text-ink"><ImageUp className="h-4 w-4 text-accent" />网站 Logo 自动抓取</p>
              <p className="mt-1 text-xs leading-relaxed text-muted">
                逐个读取站点元数据并保存官方 Logo 地址；当前收录 {websitesCount} 个网站，{missingLogosCount} 个缺少 Logo。抓取结果会自动回写数据快照，推送后即可在部署版本生效。
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap gap-2">
              <button type="button" className="nb-btn text-xs" disabled={logoFetching || missingLogosCount === 0} onClick={() => void handleFetchLogos(false)}>
                <ImageUp className="h-4 w-4" />抓取缺失 Logo
              </button>
              <button type="button" className="nb-btn text-xs" disabled={logoFetching || websitesCount === 0} onClick={() => void handleFetchLogos(true)}>
                <RefreshCw className={cn('h-4 w-4', logoFetching && 'animate-spin')} />全部重新抓取
              </button>
            </div>
          </div>
          {logoFetching && (
            <div className="mt-3">
              <div className="flex items-center justify-between text-xs font-medium text-muted">
                <span>正在抓取，请稍候…</span>
                <span className="font-mono">{logoProgress.done}/{logoProgress.total}</span>
              </div>
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface">
                <div
                  className="h-full rounded-full bg-accent-solid transition-all duration-300"
                  style={{ width: logoProgress.total > 0 ? `${Math.round((logoProgress.done / logoProgress.total) * 100)}%` : '0%' }}
                />
              </div>
            </div>
          )}
        </div>

        {/* 批量导入 */}
        <div className="mt-4 flex flex-wrap items-start justify-between gap-4 rounded-card border border-line bg-surfaceAlt p-4">
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-2 text-sm font-semibold text-ink"><Upload className="h-4 w-4 text-accent" />批量导入网站</p>
            <p className="mt-1 text-xs leading-relaxed text-muted">
              支持导入浏览器导出的书签 HTML 文件或直接粘贴 URL 列表，自动过滤已存在站点与批次内重复项，可选用书签文件夹自动匹配分类并批量识别标题、描述与图标。
            </p>
          </div>
          <button type="button" className="nb-btn shrink-0 text-xs" onClick={() => setBatchImportOpen(true)}>
            <Upload className="h-4 w-4" />开始批量导入
          </button>
        </div>

        {/* 链接健康巡检 */}
        <div className="mt-4 rounded-card border border-line bg-surfaceAlt p-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-2 text-sm font-semibold text-ink"><Activity className="h-4 w-4 text-accent" />链接健康巡检</p>
              <p className="mt-1 text-xs leading-relaxed text-muted">
                服务端逐个检测收录网站的可达性、HTTP 状态码与重定向地址；失效链接会在页面卡片与资源页中标记，可一键编辑替换或更新为最新地址，巡检结果会自动写回数据快照。
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs font-semibold">
                <span className="nb-tag bg-success-soft text-success">正常 {healthyCount}</span>
                <span className="nb-tag bg-danger-soft text-danger">失效 {brokenWebsites.length}</span>
                <span className="nb-tag">未检测 {unknownCount}</span>
              </div>
            </div>
            <div className="flex shrink-0 flex-wrap gap-2">
              <button
                type="button"
                className="nb-btn shrink-0 text-xs"
                disabled={linkChecking || websitesCount === 0}
                onClick={() => void handleCheckLinks('all')}
              >
                {linkChecking ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Activity className="h-4 w-4" />}
                {linkChecking ? `巡检中 ${linkProgress.done}/${linkProgress.total}` : '巡检全部网站'}
              </button>
              <button
                type="button"
                className="nb-btn shrink-0 text-xs"
                disabled={linkChecking || websitesCount === 0}
                onClick={() => void handleCheckLinks('stale')}
                title="仅巡检从未检测或超过 7 天未检测的链接"
              >
                <RefreshCw className="h-3.5 w-3.5" />巡检过期/失效
              </button>
            </div>
          </div>
          {linkChecking && (
            <div className="mt-3">
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface">
                <div
                  className="h-full rounded-full bg-accent-solid transition-all duration-300"
                  style={{ width: linkProgress.total > 0 ? `${Math.round((linkProgress.done / linkProgress.total) * 100)}%` : '0%' }}
                />
              </div>
            </div>
          )}
          {brokenWebsites.length > 0 && (
            <div className="mt-3 space-y-2">
              {brokenWebsites.map((website) => (
                <div key={website.id} className="flex flex-wrap items-center gap-2 rounded-btn border border-line bg-surface p-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-ink">{website.name}</p>
                    <p className="mt-0.5 truncate font-mono text-xs text-muted">
                      {website.url}
                      {website.healthStatusCode ? ` · HTTP ${website.healthStatusCode}` : ' · 无法访问'}
                      {website.healthCheckedAt ? ` · ${formatDateTime(website.healthCheckedAt)}` : ''}
                    </p>
                  </div>
                  {website.healthFinalUrl && website.healthFinalUrl !== website.url && (
                    <button
                      type="button"
                      className="nb-btn px-2.5 py-1 text-xs"
                      onClick={() => {
                        updateWebsite(website.id, { url: website.healthFinalUrl });
                        toast(`已将「${website.name}」更新为最新地址`);
                      }}
                    >
                      <RefreshCw className="h-3.5 w-3.5" />更新地址
                    </button>
                  )}
                  <button
                    type="button"
                    className="nb-btn px-2.5 py-1 text-xs"
                    onClick={() => openWebsiteModal({ websiteId: website.id })}
                  >
                    <Edit3 className="h-3.5 w-3.5" />编辑修复
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 历史快照与回滚 */}
        <div className="mt-4 rounded-card border border-line bg-surfaceAlt p-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-2 text-sm font-semibold text-ink"><History className="h-4 w-4 text-accent" />历史快照与回滚</p>
              <p className="mt-1 text-xs leading-relaxed text-muted">
                删除页面/分类/网站、导入或重置前会自动保留最近 {MAX_SNAPSHOTS} 份工作区快照；快照包含页面、分类、网站与外观布局，不保存访问记录明细。也可以随时手动创建当前状态快照。
              </p>
            </div>
            <button
              type="button"
              className="nb-btn shrink-0 text-xs"
              onClick={() => {
                const id = createManualSnapshot();
                toast(id ? '已创建当前状态快照' : '快照创建失败：本地存储空间不足', id ? 'success' : 'error');
              }}
            >
              <Camera className="h-4 w-4" />创建快照
            </button>
          </div>
          {snapshots.length > 0 ? (
            <div className="mt-3 space-y-2">
              {[...snapshots].reverse().map((snapshot) => (
                <div key={snapshot.id} className="flex flex-wrap items-center gap-3 rounded-btn border border-line bg-surface p-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-ink">{snapshot.title}</p>
                    <p className="mt-0.5 font-mono text-xs font-medium text-muted">
                      {formatDateTime(snapshot.createdAt)} · {snapshot.summary.pages} 页面 / {snapshot.summary.categories} 分类 / {snapshot.summary.websites} 网站
                    </p>
                  </div>
                  <button
                    type="button"
                    className="nb-btn px-2.5 py-1 text-xs"
                    onClick={() => setRestoringSnapshot(snapshot)}
                  >
                    <RotateCcw className="h-3.5 w-3.5" />恢复
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <p className="mt-3 text-xs font-medium text-muted">暂无历史快照。删除、导入或重置前会自动创建，也可以点击“创建快照”手动保存。</p>
          )}
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-4 rounded-card border border-danger bg-danger-soft p-4">
          <div>
            <p className="text-sm font-semibold text-ink">重置为初始演示数据</p>
            <p className="mt-0.5 text-xs text-muted">恢复默认的四个页面、分类、示例网站与初始外观设置。</p>
          </div>
          <button type="button" className="nb-btn-danger text-xs" onClick={() => setConfirmReset(true)}><RotateCcw className="h-4 w-4" />重置数据</button>
        </div>
      </section>

      {confirmReset && (
        <ConfirmDialog
          open
          onClose={() => setConfirmReset(false)}
          onConfirm={() => {
            try {
              resetDemoData();
              notifyWithUndo('已恢复初始演示数据', useAppStore.getState().lastSnapshotId);
            } catch (err) {
              toast(err instanceof Error ? err.message : '重置失败', 'error');
            }
            setConfirmReset(false);
            window.location.hash = '#/';
          }}
          title="确定重置为初始数据？"
          description="当前所有自定义页面、分类、网站和访问记录将被初始演示数据替换。建议在操作前先导出 JSON 备份。"
          confirmText="确认重置"
        >
          <button type="button" className="nb-btn w-full text-xs" onClick={handleExport}><Download className="h-3.5 w-3.5" />先下载当前数据备份</button>
        </ConfirmDialog>
      )}

      {batchImportOpen && <BatchImportModal onClose={() => setBatchImportOpen(false)} />}

      {restoringSnapshot && (
        <ConfirmDialog
          open
          danger={false}
          onClose={() => setRestoringSnapshot(null)}
          onConfirm={() => {
            const ok = restoreSnapshot(restoringSnapshot.id);
            toast(
              ok ? `已恢复到快照「${restoringSnapshot.title}」` : '恢复失败：快照数据校验未通过或存储写入失败',
              ok ? 'success' : 'error',
            );
            setRestoringSnapshot(null);
          }}
          title={`恢复到快照「${restoringSnapshot.title}」？`}
          description={`将把当前工作区替换为 ${formatDateTime(restoringSnapshot.createdAt)} 的状态（${restoringSnapshot.summary.pages} 个页面、${restoringSnapshot.summary.categories} 个分类、${restoringSnapshot.summary.websites} 个网站）。当前未快照的改动会丢失，建议先手动创建快照。`}
          confirmText="确认恢复"
        />
      )}
    </div>
  );
}
