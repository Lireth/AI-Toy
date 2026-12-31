import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Github, Link2, Loader2, Sparkles, Wand2 } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { NbSelect } from '../ui/NbSelect';
import { SiteIcon } from '../ui/SiteIcon';
import { useAppStore } from '../../stores/useAppStore';
import { useToast } from '../ui/Toast';
import { getDomain, getFaviconUrl, normalizeTags, normalizeUrl, titleFromDomain } from '../../utils';
import { fetchSiteMetadata } from '../../services/metadata';
import { getImportUrlKey } from '../../services/bookmarkImport';

interface WebsiteModalProps {
  websiteId?: string;
  defaultPageId?: string;
  defaultCategoryId?: string;
  initialUrl?: string;
  initialName?: string;
  onClose: () => void;
}

export function WebsiteModal({ websiteId, defaultPageId, defaultCategoryId, initialUrl, initialName, onClose }: WebsiteModalProps) {
  const pages = useAppStore((s) => s.data.pages);
  const categories = useAppStore((s) => s.data.categories);
  const existing = useAppStore((s) => s.data.websites.find((w) => w.id === websiteId));
  const addWebsite = useAppStore((s) => s.addWebsite);
  const updateWebsite = useAppStore((s) => s.updateWebsite);
  const addCategory = useAppStore((s) => s.addCategory);
  const { toast } = useToast();

  const sortedPages = useMemo(() => [...pages].sort((a, b) => a.order - b.order), [pages]);
  const initialPageId = existing?.pageId || defaultPageId || sortedPages[0]?.id || '';

  const [url, setUrl] = useState(existing?.url || initialUrl || '');
  const [name, setName] = useState(existing?.name || initialName || '');
  const [description, setDescription] = useState(existing?.description || '');
  const [tagsText, setTagsText] = useState(existing?.tags?.join(', ') || '');
  const [icon, setIcon] = useState(existing?.icon || '');
  const [pageId, setPageId] = useState(initialPageId);
  const [categoryId, setCategoryId] = useState(() => {
    const initialCats = categories.filter((c) => c.pageId === initialPageId).sort((a, b) => a.order - b.order);
    const candidate = existing?.categoryId || defaultCategoryId;
    return candidate && initialCats.some((c) => c.id === candidate) ? candidate : initialCats[0]?.id || '';
  });
  const [isOpenSource, setIsOpenSource] = useState(Boolean(existing?.githubUrl));
  const [githubUrl, setGithubUrl] = useState(existing?.githubUrl || '');
  const [newCategoryName, setNewCategoryName] = useState('');
  const [useNewCategory, setUseNewCategory] = useState(false);
  const [status, setStatus] = useState<'idle' | 'loading' | 'success' | 'fallback' | 'invalid'>('idle');
  const [partialMeta, setPartialMeta] = useState(false);
  const [error, setError] = useState('');

  const manualFields = useRef({
    name: Boolean(existing) || Boolean(initialName),
    description: Boolean(existing),
    icon: Boolean(existing),
  });
  const requestSeq = useRef(0);
  const pageCategories = useMemo(
    () => categories.filter((c) => c.pageId === pageId).sort((a, b) => a.order - b.order),
    [categories, pageId],
  );

  useEffect(() => {
    const normalized = normalizeUrl(url);
    if (!normalized) {
      setStatus(url.trim() ? 'invalid' : 'idle');
      return;
    }
    const seq = ++requestSeq.current;
    const controller = new AbortController();
    setStatus('loading');
    setPartialMeta(false);
    const timer = window.setTimeout(async () => {
      const result = await fetchSiteMetadata(normalized, controller.signal);
      if (seq !== requestSeq.current || controller.signal.aborted) return;
      // 只填充真正抓取到的内容，抓不到的字段保持留空，保存时自动使用默认值
      if (!manualFields.current.name) setName(result.title || '');
      if (!manualFields.current.description) setDescription(result.description || '');
      if (!manualFields.current.icon) setIcon(result.source === 'fallback' ? '' : result.favicon || '');
      setPartialMeta(result.source !== 'fallback' && !result.title && !result.description);
      setStatus(result.source === 'fallback' ? 'fallback' : 'success');
    }, 850);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [url]);

  const handlePageChange = (nextPageId: string) => {
    setPageId(nextPageId);
    const first = categories.filter((c) => c.pageId === nextPageId).sort((a, b) => a.order - b.order)[0];
    setCategoryId(first?.id || '');
    setUseNewCategory(!first);
  };

  const handleSubmit = () => {
    const normalized = normalizeUrl(url);
    if (!normalized) {
      setError('请输入有效的网站 URL，例如 https://example.com');
      return;
    }
    if (!name.trim()) {
      setError('请填写网站名称，或稍候片刻让系统自动识别');
      return;
    }
    if (!pageId) {
      setError('请先创建一个一级页面');
      return;
    }
    const urlKey = getImportUrlKey(normalized);
    const duplicate = urlKey
      ? useAppStore
          .getState()
          .data.websites.find((w) => w.id !== existing?.id && getImportUrlKey(w.url) === urlKey)
      : undefined;
    if (duplicate) {
      setError(`该网址已收录为「${duplicate.name}」，可在列表中直接编辑它，无需重复添加`);
      return;
    }

    const normalizedGithub = isOpenSource ? normalizeUrl(githubUrl) : null;
    if (isOpenSource && (!normalizedGithub || !/^(www\.)?github\.com$/i.test(new URL(normalizedGithub).hostname))) {
      setError('勾选开源后请填写有效的 GitHub 仓库地址，例如 https://github.com/owner/repo');
      return;
    }

    let finalCategoryId = categoryId;
    if (useNewCategory || !finalCategoryId) {
      const catName = newCategoryName.trim() || '默认分类';
      const pageCats = categories.filter((c) => c.pageId === pageId);
      finalCategoryId = pageCats.length && !useNewCategory
        ? pageCats[0].id
        : addCategory({ name: catName, pageId, description: '', color: '#FFE15A' });
    }

    const payload = {
      name: name.trim(),
      url: normalized,
      icon: icon.trim(),
      description: description.trim() || `${getDomain(normalized)} 导航入口`,
      pageId,
      categoryId: finalCategoryId,
      githubUrl: isOpenSource ? normalizedGithub! : '',
      tags: normalizeTags(tagsText.split(/[,，、;；\s]+/)),
    };

    if (existing) {
      updateWebsite(existing.id, payload);
      toast(`已保存「${payload.name}」的修改`);
    } else {
      addWebsite(payload);
      toast(`已将「${payload.name}」加入 AI-Toy`);
    }
    onClose();
  };

  const normalizedPreviewUrl = normalizeUrl(url);
  const [iconPreviewUrl, setIconPreviewUrl] = useState(
    () => normalizeUrl(existing?.url || '') || 'https://example.com',
  );
  useEffect(() => {
    if (!normalizedPreviewUrl) return;
    const timer = window.setTimeout(() => setIconPreviewUrl(normalizedPreviewUrl), 350);
    return () => window.clearTimeout(timer);
  }, [normalizedPreviewUrl]);
  const previewUrl = normalizedPreviewUrl || 'https://example.com';
  const previewName = name || titleFromDomain(previewUrl);
  const previewIcon = icon || getFaviconUrl(iconPreviewUrl);

  return (
    <Modal
      open
      onClose={onClose}
      title={existing ? '编辑网站' : '添加新网站'}
      subtitle="粘贴链接即可自动识别，识别失败也可随时手动修改"
      eyebrow="RESOURCE CURATOR"
      accentColor="#FFE15A"
      maxWidth="max-w-2xl"
      footer={
        <>
          <button type="button" className="nb-btn" onClick={onClose}>取消</button>
          <button type="button" className="nb-btn-dark" onClick={handleSubmit}>
            <Check className="h-4 w-4" />
            {existing ? '保存修改' : '确认收藏'}
          </button>
        </>
      }
    >
      <div className="space-y-5">
        <div>
          <label htmlFor="site-url" className="nb-label">网站 URL *</label>
          <div className="relative">
            <Link2 className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <input
              id="site-url"
              data-autofocus
              className="nb-input pl-10 pr-10 font-mono"
              placeholder="https://example.com 或直接输入 example.com"
              value={url}
              onChange={(e) => {
                setUrl(e.target.value);
                setError('');
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleSubmit();
                }
              }}
            />
            {status === 'loading' && <Loader2 className="absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-[#5478F5]" />}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs font-semibold">
            {status === 'loading' && <span className="text-[#5478F5]">正在尝试读取站点标题、图标与描述…</span>}
            {status === 'success' && !partialMeta && (
              <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300">
                <Sparkles className="h-3.5 w-3.5" /> 已自动识别并填充，你可以继续修改
              </span>
            )}
            {status === 'success' && partialMeta && (
              <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-300">
                <Sparkles className="h-3.5 w-3.5" /> 已获取网站图标；名称与描述未能识别，可手动填写
              </span>
            )}
            {status === 'fallback' && (
              <span className="text-amber-700 dark:text-amber-300">未能自动获取网站信息，字段已留空，可手动填写（描述留空将使用默认文案）</span>
            )}
            {status === 'invalid' && url.trim() && <span className="text-red-600 dark:text-red-300">URL 格式似乎不正确，请检查域名</span>}
            {status === 'idle' && <span className="text-muted">支持自动补全 https:// 前缀</span>}
          </div>
        </div>

        {/* 实时预览 */}
        <div className="rounded-xl border-2 border-line bg-surfaceAlt p-3.5">
          <p className="mb-2.5 font-mono text-[11px] font-bold uppercase tracking-widest text-muted">LIVE PREVIEW · 卡片预览</p>
          <div className="flex items-center gap-3 rounded-xl border-2 border-line bg-surface p-3 shadow-hard-sm">
            <SiteIcon name={previewName} url={iconPreviewUrl} icon={previewIcon} accentColor="#FFE15A" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-black text-ink">{name || '网站名称预览'}</p>
              <p className="mt-0.5 line-clamp-1 text-xs text-muted">{description || '这里会显示网站的简短描述…'}</p>
              <p className="mt-1 font-mono text-[11px] font-bold text-muted">{getDomain(previewUrl)}</p>
            </div>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="site-name" className="nb-label">网站名称 *</label>
            <input
              id="site-name"
              className="nb-input"
              value={name}
              maxLength={60}
              placeholder="例如：Unsplash"
              onChange={(e) => {
                manualFields.current.name = true;
                setName(e.target.value);
              }}
            />
          </div>
          <div>
            <label htmlFor="site-icon" className="nb-label">网站图标 URL 或 Emoji</label>
            <div className="flex gap-2">
              <input
                id="site-icon"
                className="nb-input"
                value={icon}
                placeholder="留空自动获取，或填 🎨"
                onChange={(e) => {
                  manualFields.current.icon = true;
                  setIcon(e.target.value);
                }}
              />
              <button
                type="button"
                className="nb-icon-btn h-[42px] w-[42px]"
                title="自动重新获取图标"
                onClick={() => {
                  manualFields.current.icon = false;
                  const seq = ++requestSeq.current;
                  void fetchSiteMetadata(previewUrl).then((result) => {
                    if (seq !== requestSeq.current) return;
                    setIcon(result.source === 'fallback' ? '' : result.favicon || '');
                    setPartialMeta(result.source !== 'fallback' && !result.title && !result.description);
                    setStatus(result.source === 'fallback' ? 'fallback' : 'success');
                  });
                }}
              >
                <Wand2 className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>

        <div>
          <label htmlFor="site-desc" className="nb-label">简短描述</label>
          <textarea
            id="site-desc"
            className="nb-input resize-none"
            rows={2}
            maxLength={160}
            placeholder="用一句话描述这个网站为什么值得收藏…"
            value={description}
            onChange={(e) => {
              manualFields.current.description = true;
              setDescription(e.target.value);
            }}
          />
        </div>

        <div>
          <label htmlFor="site-tags" className="nb-label">标签</label>
          <input
            id="site-tags"
            className="nb-input"
            maxLength={120}
            placeholder="用逗号或空格分隔，例如：AI, 设计, 工具"
            value={tagsText}
            onChange={(e) => setTagsText(e.target.value)}
          />
          <p className="mt-1.5 text-xs text-muted">最多 12 个标签，每个最多 24 个字符</p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="site-page" className="nb-label">所属一级页面</label>
            <NbSelect
              id="site-page"
              value={pageId}
              onChange={handlePageChange}
              options={sortedPages.map((p) => ({ value: p.id, label: p.name }))}
            />
          </div>
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label htmlFor="site-category" className="nb-label mb-0">所属二级分类 *</label>
              {pageCategories.length > 0 && (
                <button
                  type="button"
                  className="text-xs font-bold text-[#5478F5] hover:underline"
                  onClick={() => setUseNewCategory((v) => !v)}
                >
                  {useNewCategory ? '选择已有分类' : '+ 新建分类'}
                </button>
              )}
            </div>
            {useNewCategory || pageCategories.length === 0 ? (
              <input
                className="nb-input"
                placeholder={pageCategories.length === 0 ? '新分类名称（默认：默认分类）' : '输入新分类名称'}
                value={newCategoryName}
                onChange={(e) => setNewCategoryName(e.target.value)}
              />
            ) : (
              <NbSelect
                id="site-category"
                value={categoryId}
                onChange={setCategoryId}
                options={pageCategories.map((c) => ({ value: c.id, label: c.name }))}
              />
            )}
          </div>
        </div>

        <div className="flex flex-wrap gap-3 pt-1">
          <label className={`flex cursor-pointer items-center gap-2 rounded-xl border-2 border-line px-3.5 py-2 text-xs font-extrabold transition ${isOpenSource ? 'bg-lemon text-[#171717]' : 'bg-surface text-ink'}`}>
            <input type="checkbox" className="sr-only" checked={isOpenSource} onChange={(e) => setIsOpenSource(e.target.checked)} />
            <Github className="h-4 w-4" /> 开源项目
          </label>
        </div>

        {isOpenSource && (
          <div>
            <label htmlFor="site-github" className="nb-label">GitHub 仓库地址 *</label>
            <input
              id="site-github"
              className="nb-input font-mono"
              placeholder="https://github.com/owner/repo"
              value={githubUrl}
              onChange={(e) => setGithubUrl(e.target.value)}
            />
            <p className="mt-1.5 text-xs text-muted">保存后网站卡片会出现开源标记，点击即可访问仓库</p>
          </div>
        )}

        {error && <p className="rounded-lg border-2 border-line bg-coral/30 px-3 py-2 text-xs font-bold text-ink">{error}</p>}
      </div>
    </Modal>
  );
}
