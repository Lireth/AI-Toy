import { useMemo, useRef, useState, type ChangeEvent } from 'react';
import { Check, Loader2, Sparkles, Upload } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { NbSelect } from '../ui/NbSelect';
import { useToast } from '../ui/Toast';
import { useAppStore, type BatchWebsiteInput } from '../../stores/useAppStore';
import { useUndoSnapshotToast } from '../../hooks/useUndoSnapshotToast';
import { fetchSiteMetadata } from '../../services/metadata';
import {
  buildImportPreview,
  parseBookmarkHtml,
  parseUrlList,
  type ImportPreviewEntry,
  type ImportPreviewStatus,
  type ParsedImportEntry,
} from '../../services/bookmarkImport';
import { MAX_IMPORT_FILE_BYTES } from '../../constants';
import { cn, titleFromDomain } from '../../utils';

type SourceMode = 'urls' | 'bookmarks';
type CategoryMode = 'existing' | 'new';

const STATUS_LABEL: Record<ImportPreviewStatus, string> = {
  ready: '可导入',
  'duplicate-existing': '已存在',
  'duplicate-batch': '批次内重复',
  invalid: '无效',
};

interface ResolvedImportEntry {
  url: string;
  name: string;
  description: string;
  icon: string;
  folder: string;
}

export function BatchImportModal({ onClose }: { onClose: () => void }) {
  const pages = useAppStore((s) => s.data.pages);
  const categories = useAppStore((s) => s.data.categories);
  const websites = useAppStore((s) => s.data.websites);
  const importWebsitesBatch = useAppStore((s) => s.importWebsitesBatch);
  const { toast } = useToast();
  const notifyWithUndo = useUndoSnapshotToast();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const sortedPages = useMemo(() => [...pages].sort((a, b) => a.order - b.order), [pages]);
  const [mode, setMode] = useState<SourceMode>('urls');
  const [urlText, setUrlText] = useState('');
  const [bookmarkEntries, setBookmarkEntries] = useState<ParsedImportEntry[]>([]);
  const [fileName, setFileName] = useState('');

  const [pageId, setPageId] = useState(() => [...pages].sort((a, b) => a.order - b.order)[0]?.id || '');
  const initialCategories = categories.filter((c) => c.pageId === pageId).sort((a, b) => a.order - b.order);
  const [categoryMode, setCategoryMode] = useState<CategoryMode>(initialCategories.length ? 'existing' : 'new');
  const [categoryId, setCategoryId] = useState(initialCategories[0]?.id || '');
  const [newCategoryName, setNewCategoryName] = useState('默认分类');

  const [groupByFolder, setGroupByFolder] = useState(false);
  const [fetchMetadata, setFetchMetadata] = useState(true);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [error, setError] = useState('');

  const pageCategories = useMemo(
    () => categories.filter((c) => c.pageId === pageId).sort((a, b) => a.order - b.order),
    [categories, pageId],
  );

  const parsedEntries = useMemo(
    () => (mode === 'urls' ? parseUrlList(urlText) : bookmarkEntries),
    [mode, urlText, bookmarkEntries],
  );
  const preview = useMemo(() => buildImportPreview(parsedEntries, websites), [parsedEntries, websites]);
  const readyEntries = useMemo(
    () => preview.entries.filter((entry): entry is ImportPreviewEntry & { status: 'ready' } => entry.status === 'ready'),
    [preview.entries],
  );
  const hasFolders = useMemo(() => parsedEntries.some((entry) => entry.folder.trim()), [parsedEntries]);

  const handlePageChange = (nextPageId: string) => {
    setPageId(nextPageId);
    const nextCategories = categories
      .filter((c) => c.pageId === nextPageId)
      .sort((a, b) => a.order - b.order);
    setCategoryId(nextCategories[0]?.id || '');
    setCategoryMode(nextCategories.length ? 'existing' : 'new');
  };

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (file.size > MAX_IMPORT_FILE_BYTES) {
      setError(`书签文件超过 ${MAX_IMPORT_FILE_BYTES / 1024 / 1024}MB 限制，请拆分后再导入`);
      return;
    }
    try {
      const text = await file.text();
      setBookmarkEntries(parseBookmarkHtml(text));
      setFileName(file.name);
      setError('');
      setMode('bookmarks');
    } catch (err) {
      setError(err instanceof Error ? err.message : '读取书签文件失败');
    }
  };

  const resolveEntries = async (entries: ImportPreviewEntry[]): Promise<ResolvedImportEntry[]> => {
    const resolved: ResolvedImportEntry[] = entries.map((entry) => ({
      url: entry.url,
      name: entry.name.trim(),
      description: '',
      icon: '',
      folder: entry.folder.trim(),
    }));
    if (!fetchMetadata) return resolved;

    let cursor = 0;
    let done = 0;
    setProgress({ done: 0, total: resolved.length });
    const worker = async () => {
      while (cursor < resolved.length) {
        const index = cursor;
        cursor += 1;
        const item = resolved[index];
        try {
          const meta = await fetchSiteMetadata(item.url);
          if (!item.name && meta.title) item.name = meta.title;
          if (meta.source !== 'fallback') {
            item.description = meta.description || '';
            item.icon = meta.favicon && /^https?:\/\//i.test(meta.favicon) ? meta.favicon : '';
          }
        } catch {
          // 识别失败时保留书签名称与运行时图标兜底
        } finally {
          done += 1;
          setProgress({ done, total: resolved.length });
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(4, resolved.length) }, () => worker()));
    return resolved;
  };

  const handleImport = async () => {
    if (busy) return;
    if (!pageId) {
      setError('请先创建或选择一个一级页面');
      return;
    }
    const usingDefaultCategory = !(groupByFolder && hasFolders);
    if (usingDefaultCategory) {
      if (categoryMode === 'new' && !newCategoryName.trim()) {
        setError('请输入新分类名称');
        return;
      }
      if (categoryMode === 'existing' && !categoryId) {
        setError('请选择目标分类');
        return;
      }
    }
    if (!readyEntries.length) {
      setError(parsedEntries.length ? '没有可导入的新网站（全部无效或已存在）' : '请先粘贴 URL 或选择书签文件');
      return;
    }

    setBusy(true);
    setError('');
    setProgress({ done: 0, total: fetchMetadata ? readyEntries.length : 0 });
    try {
      const resolved = await resolveEntries(readyEntries);
      const defaultCategoryName = newCategoryName.trim().slice(0, 24) || '默认分类';
      const items: BatchWebsiteInput[] = resolved.map((entry) => {
        const folderName = groupByFolder && entry.folder ? entry.folder.slice(0, 24) : '';
        const useExistingCategory = !folderName && categoryMode === 'existing';
        return {
          name: entry.name || titleFromDomain(entry.url),
          url: entry.url,
          description: entry.description,
          icon: entry.icon,
          pageId,
          categoryId: useExistingCategory ? categoryId : undefined,
          categoryName: useExistingCategory ? undefined : folderName || defaultCategoryName,
        };
      });
      const result = importWebsitesBatch(items);
      if (result.imported > 0) {
        notifyWithUndo(
          `已导入 ${result.imported} 个网站${result.createdCategories ? `，新建 ${result.createdCategories} 个分类` : ''}${result.skipped ? `，跳过 ${result.skipped} 个重复或无效条目` : ''}`,
          result.snapshotId,
        );
        onClose();
      } else {
        setError(`没有导入任何网站${result.skipped ? `（跳过 ${result.skipped} 个重复或无效条目）` : ''}`);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : '批量导入失败';
      setError(message);
      toast(message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleClose = () => {
    if (!busy) onClose();
  };

  return (
    <Modal
      open
      onClose={handleClose}
      title="批量导入网站"
      subtitle="支持浏览器书签 HTML 或粘贴 URL 列表，自动去重并可选补全站点信息"
      eyebrow="BULK IMPORT"
      accentColor="#A8DDB5"
      maxWidth="max-w-3xl"
      footer={
        <>
          <button type="button" className="nb-btn" onClick={handleClose} disabled={busy}>取消</button>
          <button type="button" className="nb-btn-dark" onClick={() => void handleImport()} disabled={busy || readyEntries.length === 0}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
            {busy
              ? progress.total > 0
                ? `处理中 ${progress.done}/${progress.total}`
                : '正在导入…'
              : `导入 ${readyEntries.length} 个网站`}
          </button>
        </>
      }
    >
      <div className="space-y-5">
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="nb-label mb-0">导入来源</p>
            <div className="flex rounded-xl border-2 border-line bg-surfaceAlt p-1">
              {([
                { value: 'urls', label: '粘贴 URL 列表' },
                { value: 'bookmarks', label: '书签 HTML 文件' },
              ] as const).map((item) => (
                <button
                  key={item.value}
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setMode(item.value);
                    setError('');
                  }}
                  className={cn(
                    'rounded-lg px-3 py-1 text-xs font-black transition',
                    mode === item.value ? 'bg-ink text-paper shadow-hard-sm' : 'text-muted hover:text-ink',
                  )}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {mode === 'urls' ? (
            <textarea
              aria-label="粘贴网址列表，每行一个网址"
              className="nb-input mt-2 min-h-[130px] resize-y font-mono text-xs leading-relaxed"
              placeholder={'每行一个网址，可附带名称：\n示例站点 | https://example.com\nDocs https://docs.example.com\nhttps://unsplash.com'}
              value={urlText}
              onChange={(e) => {
                setUrlText(e.target.value);
                setError('');
              }}
              disabled={busy}
            />
          ) : (
            <div className="mt-2 flex flex-wrap items-center gap-3 rounded-xl border-2 border-dashed border-line bg-surfaceAlt/40 p-4">
              <input
                ref={fileInputRef}
                type="file"
                accept=".html,.htm,text/html"
                className="hidden"
                onChange={(event) => void handleFileChange(event)}
              />
              <button type="button" className="nb-btn text-xs" disabled={busy} onClick={() => fileInputRef.current?.click()}>
                <Upload className="h-3.5 w-3.5" />选择书签 HTML 文件
              </button>
              <span className="text-xs font-semibold text-muted">
                {fileName ? `已读取：${fileName}` : '支持 Chrome / Edge / Firefox 导出的书签 HTML，最大 5MB'}
              </span>
            </div>
          )}
        </div>

        {preview.counts.total > 0 && (
          <div>
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
              <span className="nb-tag bg-surfaceAlt text-ink">共 {preview.counts.total} 条</span>
              <span className="nb-tag bg-mint text-[#171717]">可导入 {preview.counts.ready}</span>
              <span className="nb-tag bg-surface text-muted">已存在 {preview.counts.duplicateExisting}</span>
              <span className="nb-tag bg-surface text-muted">批次内重复 {preview.counts.duplicateBatch}</span>
              <span className="nb-tag bg-coral/50 text-[#171717]">无效 {preview.counts.invalid}</span>
            </div>
            <div className="mt-2 max-h-48 space-y-1.5 overflow-y-auto rounded-xl border-2 border-line bg-surfaceAlt/40 p-2">
              {preview.entries.slice(0, 100).map((entry, index) => (
                <div
                  key={`${entry.raw}-${index}`}
                  className="flex items-center gap-2 rounded-lg border border-line/40 bg-surface px-2.5 py-1.5 text-xs"
                >
                  <span
                    className={cn(
                      'shrink-0 rounded border px-1.5 py-0.5 text-[11px] font-black',
                      entry.status === 'ready'
                        ? 'border-[#171717] bg-mint text-[#171717]'
                        : entry.status === 'invalid'
                          ? 'border-[#171717] bg-coral/50 text-[#171717]'
                          : 'border-line bg-surfaceAlt text-muted',
                    )}
                  >
                    {STATUS_LABEL[entry.status]}
                  </span>
                  <span className="min-w-0 flex-1 truncate font-bold text-ink">
                    {entry.name || (entry.url ? titleFromDomain(entry.url) : entry.raw || '无效地址')}
                  </span>
                  {entry.folder && (
                    <span className="hidden shrink-0 rounded bg-surfaceAlt px-1.5 py-0.5 text-[11px] font-bold text-muted sm:inline">
                      {entry.folder}
                    </span>
                  )}
                  <span className="min-w-0 max-w-[45%] truncate font-mono text-[11px] text-muted">
                    {entry.url || entry.raw}
                  </span>
                </div>
              ))}
              {preview.entries.length > 100 && (
                <p className="px-1 py-1 text-[11px] text-muted">仅展示前 100 条，共 {preview.entries.length} 条</p>
              )}
            </div>
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="batch-page" className="nb-label">导入到一级页面</label>
            <NbSelect
              id="batch-page"
              value={pageId}
              onChange={handlePageChange}
              disabled={busy}
              options={sortedPages.map((page) => ({ value: page.id, label: page.name }))}
            />
          </div>
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label htmlFor="batch-category" className="nb-label mb-0">默认二级分类</label>
              {pageCategories.length > 0 && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setCategoryMode((value) => (value === 'existing' ? 'new' : 'existing'))}
                  className="text-xs font-bold text-[#5478F5] hover:underline"
                >
                  {categoryMode === 'existing' ? '+ 新建分类' : '选择已有分类'}
                </button>
              )}
            </div>
            {categoryMode === 'new' || pageCategories.length === 0 ? (
              <input
                className="nb-input"
                placeholder="新分类名称（默认：默认分类）"
                maxLength={24}
                value={newCategoryName}
                onChange={(e) => {
                  setNewCategoryName(e.target.value);
                  setError('');
                }}
                disabled={busy}
              />
            ) : (
              <NbSelect
                id="batch-category"
                value={categoryId}
                onChange={(value) => {
                  setCategoryId(value);
                  setError('');
                }}
                disabled={busy}
                options={pageCategories.map((category) => ({ value: category.id, label: category.name }))}
              />
            )}
          </div>
        </div>

        {hasFolders && (
          <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border-2 border-line bg-surfaceAlt/40 p-3 text-xs font-semibold text-ink">
            <input
              type="checkbox"
              className="mt-0.5 accent-[#171717]"
              checked={groupByFolder}
              onChange={(e) => setGroupByFolder(e.target.checked)}
              disabled={busy}
            />
            <span>按书签文件夹自动匹配/创建二级分类（没有文件夹的条目使用上方默认分类）</span>
          </label>
        )}

        <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border-2 border-line bg-surfaceAlt/40 p-3 text-xs font-semibold text-ink">
          <input
            type="checkbox"
            className="mt-0.5 accent-[#171717]"
            checked={fetchMetadata}
            onChange={(e) => setFetchMetadata(e.target.checked)}
            disabled={busy}
          />
          <span className="flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5" />导入时自动识别站点标题、描述与图标（条目较多时会较慢，识别失败自动使用书签名称与域名）
          </span>
        </label>

        {busy && progress.total > 0 && (
          <div>
            <div className="flex items-center justify-between text-xs font-bold text-muted">
              <span>正在识别站点信息…</span>
              <span className="font-mono">{progress.done}/{progress.total}</span>
            </div>
            <div className="mt-1.5 h-2 overflow-hidden rounded-full border-2 border-line bg-surface">
              <div
                className="h-full bg-lemon transition-all duration-300"
                style={{ width: `${Math.round((progress.done / progress.total) * 100)}%` }}
              />
            </div>
          </div>
        )}

        {error && <p className="rounded-lg border-2 border-line bg-coral/30 px-3 py-2 text-xs font-bold text-ink">{error}</p>}

        <p className="text-[11px] leading-relaxed text-muted">
          导入前会自动创建历史快照，导入后可在提示中点击“撤销”回滚；已存在的网站 URL（忽略协议、www、末尾斜杠与 # 锚点）以及批次内重复项会自动跳过。
        </p>
      </div>
    </Modal>
  );
}
