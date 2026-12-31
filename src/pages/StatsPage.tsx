import { useEffect, useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowUpRight, BarChart3, CalendarDays, Clock3, Download, MousePointerClick, Plus, Trash2, Trophy, TrendingUp } from 'lucide-react';
import { useAppStore } from '../stores/useAppStore';
import { useUiStore } from '../stores/useUiStore';
import { PageHeader } from '../components/layout/PageHeader';
import { SiteIcon } from '../components/ui/SiteIcon';
import { EmptyState } from '../components/ui/EmptyState';
import { NbSelect } from '../components/ui/NbSelect';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { useToast } from '../components/ui/Toast';
import { useUndoSnapshotToast } from '../hooks/useUndoSnapshotToast';
import { cn, formatDateKey, formatDateTime, formatTime, getDomain } from '../utils';
import { escapeCsvCell } from '../utils/csv';
import { IS_LOCAL_DEV } from '../constants';

interface TooltipPayloadItem {
  value?: number;
  name?: string;
  payload?: { fullLabel?: string; label?: string; count?: number; name?: string };
}

function ChartTooltip({ active, payload }: { active?: boolean; payload?: TooltipPayloadItem[] }) {
  if (!active || !payload?.length) return null;
  const item = payload[0];
  return (
    <div className="rounded-xl border-2 border-line bg-surface px-3 py-2 text-xs text-ink shadow-hard-sm">
      <p className="font-bold">{item.payload?.fullLabel || item.payload?.name || item.payload?.label}</p>
      <p className="mt-0.5 font-mono font-black">访问 {item.value ?? 0} 次</p>
    </div>
  );
}

export function StatsPage() {
  const websites = useAppStore((s) => s.data.websites);
  const pages = useAppStore((s) => s.data.pages);
  const categories = useAppStore((s) => s.data.categories);
  const records = useAppStore((s) => s.data.visitRecords);
  const recordVisit = useAppStore((s) => s.recordVisit);
  const clearVisitHistory = useAppStore((s) => s.clearVisitHistory);
  const openWebsiteModal = useUiStore((s) => s.openWebsiteModal);
  const { toast } = useToast();
  const notifyWithUndo = useUndoSnapshotToast();
  const [range, setRange] = useState<7 | 14 | 30 | 90>(7);
  const [filterPageId, setFilterPageId] = useState('all');
  const [filterCategoryId, setFilterCategoryId] = useState('all');
  const [filterWebsiteId, setFilterWebsiteId] = useState('all');
  const [recordPage, setRecordPage] = useState(1);
  const [confirmClear, setConfirmClear] = useState(false);

  const filterActive = filterPageId !== 'all' || filterCategoryId !== 'all' || filterWebsiteId !== 'all';
  const filteredWebsites = useMemo(() => {
    if (!filterActive) return websites;
    return websites.filter(
      (website) =>
        (filterPageId === 'all' || website.pageId === filterPageId) &&
        (filterCategoryId === 'all' || website.categoryId === filterCategoryId) &&
        (filterWebsiteId === 'all' || website.id === filterWebsiteId),
    );
  }, [websites, filterActive, filterPageId, filterCategoryId, filterWebsiteId]);
  const filteredRecords = useMemo(() => {
    if (!filterActive) return records;
    const ids = new Set(filteredWebsites.map((website) => website.id));
    return records.filter((record) => ids.has(record.websiteId));
  }, [records, filterActive, filteredWebsites]);
  const pageNameById = useMemo(() => new Map(pages.map((page) => [page.id, page.name])), [pages]);
  const pageFilterOptions = useMemo(
    () => [
      { value: 'all', label: '全部页面' },
      ...[...pages].sort((a, b) => a.order - b.order).map((page) => ({ value: page.id, label: page.name })),
    ],
    [pages],
  );
  const categoryFilterOptions = useMemo(() => {
    const list = categories
      .filter((category) => filterPageId === 'all' || category.pageId === filterPageId)
      .sort((a, b) => a.order - b.order);
    return [
      { value: 'all', label: '全部分类' },
      ...list.map((category) => ({
        value: category.id,
        label:
          filterPageId === 'all'
            ? `${pageNameById.get(category.pageId) || '未知页面'} / ${category.name}`
            : category.name,
      })),
    ];
  }, [categories, filterPageId, pageNameById]);
  const websiteFilterOptions = useMemo(() => {
    const list = websites
      .filter(
        (website) =>
          (filterPageId === 'all' || website.pageId === filterPageId) &&
          (filterCategoryId === 'all' || website.categoryId === filterCategoryId),
      )
      .sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'));
    return [
      { value: 'all', label: '全部网站' },
      ...list.map((website) => ({ value: website.id, label: website.name })),
    ];
  }, [websites, filterPageId, filterCategoryId]);

  useEffect(() => {
    setRecordPage(1);
  }, [filterPageId, filterCategoryId, filterWebsiteId]);

  const stats = useMemo(() => {
    const dayMs = 86_400_000;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayStart = today.getTime();
    const tomorrowStart = todayStart + dayMs;
    const weekStart = todayStart - 6 * dayMs;
    const rangeStart = todayStart - (range - 1) * dayMs;

    let totalVisits = 0;
    let exploredCount = 0;
    const pageVisitCounts = new Map<string, number>();
    const categoryVisitCounts = new Map<string, number>();
    for (const website of filteredWebsites) {
      totalVisits += website.visitCount;
      if (website.visitCount > 0) {
        exploredCount += 1;
        pageVisitCounts.set(website.pageId, (pageVisitCounts.get(website.pageId) ?? 0) + website.visitCount);
        categoryVisitCounts.set(
          website.categoryId,
          (categoryVisitCounts.get(website.categoryId) ?? 0) + website.visitCount,
        );
      }
    }

    let todayCount = 0;
    let weekCount = 0;
    const dayCounts = new Map<string, number>();
    const hourCounts = new Array<number>(24).fill(0);
    for (const record of filteredRecords) {
      const visitedAt = record.visitedAt;
      if (visitedAt >= todayStart) todayCount += 1;
      if (visitedAt >= weekStart) weekCount += 1;
      if (visitedAt >= rangeStart && visitedAt < tomorrowStart) {
        const key = formatDateKey(visitedAt);
        dayCounts.set(key, (dayCounts.get(key) ?? 0) + 1);
        hourCounts[new Date(visitedAt).getHours()] += 1;
      }
    }

    const daily = [];
    for (let i = range - 1; i >= 0; i -= 1) {
      const d = new Date(todayStart - i * dayMs);
      const key = formatDateKey(d.getTime());
      daily.push({
        key,
        label: `${d.getMonth() + 1}/${d.getDate()}`,
        fullLabel: `${d.getMonth() + 1}月${d.getDate()}日`,
        count: dayCounts.get(key) ?? 0,
      });
    }

    const ranking = filteredWebsites
      .filter((website) => website.visitCount > 0)
      .sort((a, b) => b.visitCount - a.visitCount)
      .slice(0, 8);

    const pageVisits = pages
      .map((page) => ({
        name: page.name,
        count: pageVisitCounts.get(page.id) ?? 0,
        color: page.color,
      }))
      .filter((page) => page.count > 0);

    const pageNameMap = new Map(pages.map((page) => [page.id, page.name]));
    const categoryVisits = categories
      .map((category) => ({
        category,
        pageName: pageNameMap.get(category.pageId) || '',
        count: categoryVisitCounts.get(category.id) ?? 0,
      }))
      .filter((item) => item.count > 0)
      .sort((a, b) => b.count - a.count)
      .slice(0, 8);

    const websiteMap = new Map(filteredWebsites.map((website) => [website.id, website]));
    const recentRecords = [...filteredRecords]
      .sort((a, b) => b.visitedAt - a.visitedAt)
      .map((record) => ({ record, website: websiteMap.get(record.websiteId) }))
      .filter(
        (item): item is { record: typeof item.record; website: NonNullable<typeof item.website> } =>
          Boolean(item.website),
      );

    let streak = 0;
    for (let i = daily.length - 1; i >= 0; i -= 1) {
      if (daily[i].count > 0) streak += 1;
      else break;
    }

    return { todayCount, weekCount, totalVisits, exploredCount, daily, hourCounts, ranking, pageVisits, categoryVisits, recentRecords, streak };
  }, [filteredWebsites, pages, categories, filteredRecords, range]);

  const RECORDS_PAGE_SIZE = 10;
  const totalRecordPages = Math.max(1, Math.ceil(stats.recentRecords.length / RECORDS_PAGE_SIZE));
  const currentRecordPage = Math.min(recordPage, totalRecordPages);
  const pagedRecords = stats.recentRecords.slice(
    (currentRecordPage - 1) * RECORDS_PAGE_SIZE,
    currentRecordPage * RECORDS_PAGE_SIZE,
  );

  const kpis = [
    { label: '累计访问次数', value: stats.totalVisits, note: '当前筛选范围站点访问总和', color: '#FFE15A', icon: <MousePointerClick className="h-5 w-5" /> },
    { label: '今日访问', value: stats.todayCount, note: '仅统计从 AI-Toy 点击', color: '#A8DDB5', icon: <CalendarDays className="h-5 w-5" /> },
    { label: '近 7 日访问', value: stats.weekCount, note: '最近一周导航行为', color: '#C4A7FF', icon: <TrendingUp className="h-5 w-5" /> },
    { label: '已探索网站', value: `${stats.exploredCount} / ${filteredWebsites.length}`, note: '至少打开过一次的网站', color: '#FF746C', icon: <Trophy className="h-5 w-5" /> },
  ];

  const maxRankVisits = stats.ranking[0]?.visitCount || 1;
  const maxCatVisits = stats.categoryVisits[0]?.count || 1;
  const maxHourCount = Math.max(1, ...stats.hourCounts);

  const handleExportCsv = () => {
    if (!filteredRecords.length) {
      toast('当前筛选下没有可导出的访问记录', 'info');
      return;
    }
    const websiteMap = new Map(websites.map((website) => [website.id, website]));
    const categoryNameById = new Map(categories.map((category) => [category.id, category.name]));
    const header = ['记录ID', '网站名称', '网站地址', '所属页面', '所属分类', '访问时间', 'ISO时间'];
    const rows = [...filteredRecords]
      .sort((a, b) => b.visitedAt - a.visitedAt)
      .map((record) => {
        const site = websiteMap.get(record.websiteId);
        return [
          record.id,
          site?.name || '已删除网站',
          site?.url || '',
          site ? pageNameById.get(site.pageId) || '' : '',
          site ? categoryNameById.get(site.categoryId) || '' : '',
          formatDateTime(record.visitedAt),
          new Date(record.visitedAt).toISOString(),
        ]
          .map((cell) => escapeCsvCell(String(cell)))
          .join(',');
      });
    const blob = new Blob([`\uFEFF${header.join(',')}\n${rows.join('\n')}`], {
      type: 'text/csv;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `ai-toy-visits-${new Date().toISOString().slice(0, 10)}.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
    toast(`已导出 ${rows.length} 条访问记录`);
  };

  const handleClearVisits = () => {
    const result = clearVisitHistory();
    if (result.cleared > 0 || result.snapshotId) {
      notifyWithUndo(`已清空本地访问记录${result.cleared ? `（${result.cleared} 条）` : ''}`, result.snapshotId);
    } else {
      toast('当前没有访问记录需要清空', 'info');
    }
    setConfirmClear(false);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        color="#A8DDB5"
        icon={<BarChart3 className="h-8 w-8 text-[#171717]" />}
        eyebrow="LOCAL ANALYTICS"
        title="访问统计"
        description="只记录你通过 AI-Toy 点击导航的行为，不追踪离开后的浏览；本地最多保留最近 5000 条记录。"
        actions={
          <>
          <button
            type="button"
            className="nb-btn border-[#171717] bg-white text-xs text-[#171717]"
            onClick={handleExportCsv}
            title="导出当前筛选范围内的访问记录为 CSV"
          >
            <Download className="h-4 w-4" />导出 CSV
          </button>
          {IS_LOCAL_DEV && (
            <button
              type="button"
              className="nb-btn border-[#171717] bg-white text-xs text-[#171717] hover:bg-coral"
              onClick={() => setConfirmClear(true)}
            >
              <Trash2 className="h-4 w-4" />清空访问记录
            </button>
          )}
          {IS_LOCAL_DEV && (
            <button type="button" className="nb-btn-dark" onClick={() => openWebsiteModal()}>
              <Plus className="h-4 w-4" />添加网站
            </button>
          )}
          </>
        }
      />

      <div className="nb-card-flat flex flex-wrap items-center gap-3 p-3">
        <span className="font-mono text-[11px] font-bold uppercase tracking-widest text-muted">FILTER</span>
        <div className="w-44">
          <NbSelect
            size="sm"
            ariaLabel="按一级页面筛选"
            value={filterPageId}
            onChange={(value) => {
              setFilterPageId(value);
              setFilterCategoryId('all');
              setFilterWebsiteId('all');
            }}
            options={pageFilterOptions}
          />
        </div>
        <div className="w-56">
          <NbSelect
            size="sm"
            ariaLabel="按二级分类筛选"
            value={filterCategoryId}
            onChange={(value) => {
              setFilterCategoryId(value);
              setFilterWebsiteId('all');
            }}
            options={categoryFilterOptions}
          />
        </div>
        <div className="w-52">
          <NbSelect
            size="sm"
            ariaLabel="按网站筛选"
            value={filterWebsiteId}
            onChange={setFilterWebsiteId}
            options={websiteFilterOptions}
          />
        </div>
        {filterActive && (
          <button
            type="button"
            className="text-xs font-bold text-[#5478F5] hover:underline"
            onClick={() => {
              setFilterPageId('all');
              setFilterCategoryId('all');
              setFilterWebsiteId('all');
            }}
          >
            清除筛选
          </button>
        )}
        <span className="ml-auto font-mono text-[11px] font-bold text-muted">
          当前范围：{filteredWebsites.length} 个网站 · {filteredRecords.length} 条记录
        </span>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        {kpis.map((item) => (
          <div key={item.label} className="nb-card p-4 sm:p-5">
            <div className="flex items-center justify-between">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl border-2 border-[#171717] text-[#171717]" style={{ backgroundColor: item.color }}>{item.icon}</span>
              <span className="font-mono text-[11px] font-bold text-muted">LOCAL</span>
            </div>
            <p className="mt-3 font-display text-2xl font-black text-ink sm:text-3xl">{item.value}</p>
            <p className="mt-1 text-xs font-black text-ink">{item.label}</p>
            <p className="mt-0.5 text-[11px] text-muted">{item.note}</p>
          </div>
        ))}
      </div>

      {stats.totalVisits === 0 && (
        <div className="nb-card bg-surfaceAlt/40 p-5">
          <EmptyState
            compact
            title="还没有导航访问记录，统计图正等待你的第一次点击"
            description="从下方入口随便打开一个网站试试，数据会立即出现在这里。"
            action={
              <div className="flex flex-wrap justify-center gap-2">
                {filteredWebsites.slice(0, 4).map((w) => (
                  <a key={w.id} href={w.url} target="_blank" rel="noopener noreferrer" onClick={() => recordVisit(w.id)} onAuxClick={(event) => { if (event.button === 1) recordVisit(w.id); }} className="nb-btn text-xs">
                    {w.name} <ArrowUpRight className="h-3 w-3" />
                  </a>
                ))}
              </div>
            }
          />
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-3">
        {/* 趋势图 */}
        <div className="nb-card p-5 sm:p-6 xl:col-span-2">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-lg font-black text-ink">每日访问趋势</h3>
              <p className="text-xs text-muted">基于本地 VisitRecord 聚合</p>
            </div>
            <div className="flex rounded-xl border-2 border-line bg-surfaceAlt p-1">
              {([7, 14, 30, 90] as const).map((days) => (
                <button
                  key={days}
                  type="button"
                  onClick={() => setRange(days)}
                  className={`rounded-lg px-3 py-1 text-xs font-black transition ${range === days ? 'bg-ink text-paper shadow-hard-sm' : 'text-muted hover:text-ink'}`}
                >
                  近 {days} 天
                </button>
              ))}
            </div>
          </div>
          <div className="h-[270px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={stats.daily} margin={{ top: 12, right: 12, left: -22, bottom: 0 }}>
                <defs>
                  <linearGradient id="visitFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#5478F5" stopOpacity={0.45} />
                    <stop offset="100%" stopColor="#5478F5" stopOpacity={0.04} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="4 4" vertical={false} stroke="var(--text-muted)" strokeOpacity={0.22} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: 'var(--text-muted)', fontWeight: 700 }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: 'var(--text-muted)', fontWeight: 700 }} axisLine={false} tickLine={false} />
                <Tooltip content={<ChartTooltip />} />
                <Area type="monotone" dataKey="count" stroke="#5478F5" strokeWidth={3} fill="url(#visitFill)" activeDot={{ r: 6, fill: '#FFE15A', stroke: '#171717', strokeWidth: 2 }} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* 一级页面分布 */}
        <div className="nb-card p-5 sm:p-6">
          <h3 className="text-lg font-black text-ink">一级页面访问占比</h3>
          <p className="text-xs text-muted">按各页面下网站累计访问汇总</p>
          {stats.pageVisits.length ? (
            <>
              <div className="mt-2 h-[190px]">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={stats.pageVisits} dataKey="count" nameKey="name" innerRadius={52} outerRadius={80} startAngle={90} endAngle={450} stroke="var(--border-color)" strokeWidth={2} paddingAngle={3}>
                      {stats.pageVisits.map((item) => <Cell key={item.name} fill={item.color} />)}
                    </Pie>
                    <Tooltip content={<ChartTooltip />} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="mt-2 space-y-1.5">
                {stats.pageVisits.map((item) => (
                  <div key={item.name} className="flex items-center justify-between text-xs font-bold">
                    <span className="flex items-center gap-2 text-ink"><span className="h-3 w-3 rounded-sm border border-line" style={{ backgroundColor: item.color }} />{item.name}</span>
                    <span className="font-mono text-muted">{item.count}</span>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div className="mt-6"><EmptyState compact title="暂无分布数据" description="产生访问后会自动生成占比图。" /></div>
          )}
        </div>
      </div>

      {/* 访问时段分布 */}
      <div className="nb-card p-5 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-lg font-black text-ink">访问时段分布</h3>
            <p className="text-xs text-muted">按 24 小时统计近 {range} 天内的访问活跃时段</p>
          </div>
          <span className="font-mono text-[11px] font-bold text-muted">HOURLY · 0-23</span>
        </div>
        <div className="flex items-end gap-1 sm:gap-1.5">
          {stats.hourCounts.map((count, hour) => (
            <div
              key={hour}
              className="flex min-w-0 flex-1 flex-col items-center gap-1"
              title={`${hour}:00 - ${hour}:59 · 访问 ${count} 次`}
            >
              <div className="flex h-28 w-full items-end">
                <div
                  className={cn(
                    'w-full rounded-t border-2 transition-all',
                    count > 0 ? 'border-line bg-[#5478F5]' : 'border-line/50 bg-surfaceAlt',
                  )}
                  style={{
                    height: count > 0 ? `${Math.max(8, (count / maxHourCount) * 100)}%` : '4px',
                  }}
                />
              </div>
              <span className="font-mono text-[11px] font-bold text-muted">
                {hour % 3 === 0 ? hour : ''}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* 访问热力图 */}
      <div className="nb-card p-5 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-lg font-black text-ink">访问热力图</h3>
            <p className="text-xs text-muted">近 {range} 天每日访问次数 · 连续访问 {stats.streak} 天</p>
          </div>
          <span className="font-mono text-[11px] font-bold text-muted">HEATMAP · {range} DAYS</span>
        </div>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(26px,1fr))] gap-1.5">
          {stats.daily.map((day) => {
            const count = day.count;
            const levelClass =
              count === 0
                ? 'bg-surfaceAlt border-line/40'
                : count <= 1
                  ? 'bg-[#A8DDB5] border-line'
                  : count <= 3
                    ? 'bg-[#7DD3FC] border-line'
                    : count <= 6
                      ? 'bg-[#5478F5] border-line'
                      : 'bg-[#FF746C] border-line';
            return (
              <div
                key={day.key}
                title={`${day.fullLabel}：访问 ${count} 次`}
                aria-label={`${day.fullLabel}：访问 ${count} 次`}
                className={cn('aspect-square rounded-md border-2 transition-colors', levelClass)}
              />
            );
          })}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* 排行榜 */}
        <div className="nb-card p-5 sm:p-6">
          <div className="mb-4 flex items-center gap-2">
            <Trophy className="h-5 w-5" />
            <h3 className="text-lg font-black text-ink">网站访问排行榜</h3>
          </div>
          {stats.ranking.length ? (
            <div className="space-y-3">
              {stats.ranking.map((w, index) => {
                const color = pages.find((p) => p.id === w.pageId)?.color || '#FFE15A';
                return (
                  <div key={w.id} className="flex items-center gap-3">
                    <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border-2 border-line font-mono text-xs font-black ${index < 3 ? 'bg-lemon text-[#171717]' : 'bg-surfaceAlt text-muted'}`}>{index + 1}</span>
                    <SiteIcon name={w.name} url={w.url} icon={w.icon} size="sm" accentColor={color} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2 text-xs font-black">
                        <span className="truncate text-ink">{w.name}</span>
                        <span className="font-mono text-muted">{w.visitCount} 次</span>
                      </div>
                      <div className="mt-1.5 h-2 overflow-hidden rounded-full border border-line bg-surfaceAlt">
                        <div className="h-full bg-[#5478F5]" style={{ width: `${Math.max(8, (w.visitCount / maxRankVisits) * 100)}%` }} />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <EmptyState compact title="榜单虚位以待" description="访问任何收录网站后，这里会出现热度排行。" />
          )}
        </div>

        {/* 二级分类访问统计 */}
        <div className="nb-card p-5 sm:p-6">
          <div className="mb-4 flex items-center gap-2">
            <TrendingUp className="h-5 w-5" />
            <h3 className="text-lg font-black text-ink">二级分类访问统计</h3>
          </div>
          {stats.categoryVisits.length ? (
            <div className="space-y-3.5">
              {stats.categoryVisits.map(({ category, pageName, count }) => (
                <div key={category.id}>
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span className="text-ink">{category.name} <span className="font-normal text-muted">/ {pageName}</span></span>
                    <span className="font-mono text-muted">{count}</span>
                  </div>
                  <div className="mt-1.5 h-2.5 overflow-hidden rounded-md border-2 border-line bg-surfaceAlt">
                    <div className="h-full" style={{ width: `${Math.max(6, (count / maxCatVisits) * 100)}%`, backgroundColor: category.color }} />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState compact title="暂无分类访问数据" description="分类下的网站被打开后，会自动汇总到这里。" />
          )}
        </div>
      </div>

      {/* 最近访问记录 */}
      <div className="nb-card overflow-hidden">
        <div className="flex items-center justify-between border-b-2 border-line px-5 py-4">
          <div className="flex items-center gap-2">
            <Clock3 className="h-5 w-5" />
            <h3 className="text-lg font-black text-ink">最近访问记录</h3>
          </div>
          <span className="font-mono text-xs font-bold text-muted">{filteredRecords.length} RECORDS</span>
        </div>
        {pagedRecords.length ? (
          <>
            <div className="divide-y divide-line/15">
              {pagedRecords.map(({ record, website }) => (
                <a
                  key={record.id}
                  href={website.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => recordVisit(website.id)}
                  onAuxClick={(event) => {
                    if (event.button === 1) recordVisit(website.id);
                  }}
                  className="flex items-center gap-3 px-5 py-3 transition hover:bg-surfaceAlt"
                >
                  <SiteIcon name={website.name} url={website.url} icon={website.icon} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-black text-ink">{website.name}</p>
                    <p className="font-mono text-[11px] text-muted">{getDomain(website.url)}</p>
                  </div>
                  <span className="font-mono text-xs font-bold text-muted">{formatTime(record.visitedAt)}</span>
                  <ArrowUpRight className="h-4 w-4 text-muted" />
                </a>
              ))}
            </div>
            {totalRecordPages > 1 && (
              <div className="flex items-center justify-between border-t-2 border-line/15 px-5 py-3 text-xs font-bold text-muted">
                <button
                  type="button"
                  className="nb-btn px-2.5 py-1 text-xs"
                  disabled={currentRecordPage <= 1}
                  onClick={() => setRecordPage((page) => Math.max(1, page - 1))}
                >
                  上一页
                </button>
                <span className="font-mono">第 {currentRecordPage} / {totalRecordPages} 页</span>
                <button
                  type="button"
                  className="nb-btn px-2.5 py-1 text-xs"
                  disabled={currentRecordPage >= totalRecordPages}
                  onClick={() => setRecordPage((page) => Math.min(totalRecordPages, page + 1))}
                >
                  下一页
                </button>
              </div>
            )}
          </>
        ) : (
          <div className="p-5"><EmptyState compact title="暂无访问记录" description="每次通过 AI-Toy 打开网站都会留下一条时间记录。" /></div>
        )}
      </div>

      {IS_LOCAL_DEV && confirmClear && (
        <ConfirmDialog
          open
          onClose={() => setConfirmClear(false)}
          onConfirm={handleClearVisits}
          title="清空本地访问记录？"
          description="将清空当前浏览器保存的访问记录明细，并把所有网站的累计访问次数与最近访问时间重置为未访问；操作完成后可在提示中点击“撤销”完整恢复。"
          confirmText="确认清空"
        />
      )}
    </div>
  );
}
