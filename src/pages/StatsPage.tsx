import { useMemo, useState } from 'react';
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
import { ArrowUpRight, BarChart3, CalendarDays, Clock3, MousePointerClick, Plus, Trophy, TrendingUp } from 'lucide-react';
import { useAppStore } from '../stores/useAppStore';
import { useUiStore } from '../stores/useUiStore';
import { SiteIcon } from '../components/ui/SiteIcon';
import { EmptyState } from '../components/ui/EmptyState';
import { formatDateKey, formatTime, getDomain } from '../utils';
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
    <div className="rounded-xl border-2 border-[#171717] bg-white px-3 py-2 text-xs text-[#171717] shadow-[3px_3px_0_#171717]">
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
  const openWebsiteModal = useUiStore((s) => s.openWebsiteModal);
  const [range, setRange] = useState<7 | 14>(7);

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
    for (const website of websites) {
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
    for (const record of records) {
      const visitedAt = record.visitedAt;
      if (visitedAt >= todayStart) todayCount += 1;
      if (visitedAt >= weekStart) weekCount += 1;
      if (visitedAt >= rangeStart && visitedAt < tomorrowStart) {
        const key = formatDateKey(visitedAt);
        dayCounts.set(key, (dayCounts.get(key) ?? 0) + 1);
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

    const ranking = websites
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

    const websiteMap = new Map(websites.map((website) => [website.id, website]));
    const recentRecords = [...records]
      .sort((a, b) => b.visitedAt - a.visitedAt)
      .slice(0, 12)
      .map((record) => ({ record, website: websiteMap.get(record.websiteId) }))
      .filter(
        (item): item is { record: typeof item.record; website: NonNullable<typeof item.website> } =>
          Boolean(item.website),
      );

    return { todayCount, weekCount, totalVisits, exploredCount, daily, ranking, pageVisits, categoryVisits, recentRecords };
  }, [websites, pages, categories, records, range]);

  const kpis = [
    { label: '累计访问次数', value: stats.totalVisits, note: '所有网站访问总和', color: '#FFE15A', icon: <MousePointerClick className="h-5 w-5" /> },
    { label: '今日访问', value: stats.todayCount, note: '仅统计从 AI-Toy 点击', color: '#A8DDB5', icon: <CalendarDays className="h-5 w-5" /> },
    { label: '近 7 日访问', value: stats.weekCount, note: '最近一周导航行为', color: '#C4A7FF', icon: <TrendingUp className="h-5 w-5" /> },
    { label: '已探索网站', value: `${stats.exploredCount} / ${websites.length}`, note: '至少打开过一次的网站', color: '#FF746C', icon: <Trophy className="h-5 w-5" /> },
  ];

  const maxRankVisits = stats.ranking[0]?.visitCount || 1;
  const maxCatVisits = stats.categoryVisits[0]?.count || 1;

  return (
    <div className="space-y-6">
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border-2 border-[#171717] bg-mint p-6 text-[#171717] shadow-[5px_5px_0_#171717] sm:p-7">
        <div className="flex items-center gap-4">
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl border-2 border-[#171717] bg-white shadow-hard-sm">
            <BarChart3 className="h-8 w-8 text-[#171717]" />
          </div>
          <div>
            <p className="font-mono text-[10px] font-bold tracking-widest">LOCAL ANALYTICS</p>
            <h2 className="text-3xl font-black tracking-tight sm:text-4xl">访问统计</h2>
            <p className="mt-1 text-sm font-semibold opacity-80">只记录你通过 AI-Toy 点击导航的行为，不追踪离开后的浏览。</p>
          </div>
        </div>
        {IS_LOCAL_DEV && <button type="button" className="nb-btn-dark" onClick={() => openWebsiteModal()}><Plus className="h-4 w-4" />添加网站</button>}
      </section>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        {kpis.map((item) => (
          <div key={item.label} className="nb-card p-4 sm:p-5">
            <div className="flex items-center justify-between">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl border-2 border-[#171717] text-[#171717]" style={{ backgroundColor: item.color }}>{item.icon}</span>
              <span className="font-mono text-[9px] font-bold text-muted">LOCAL</span>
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
                {websites.slice(0, 4).map((w) => (
                  <a key={w.id} href={w.url} target="_blank" rel="noopener noreferrer" onClick={() => recordVisit(w.id)} className="nb-btn text-xs">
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
              {([7, 14] as const).map((days) => (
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
                    <Pie data={stats.pageVisits} dataKey="count" nameKey="name" innerRadius={52} outerRadius={80} startAngle={90} endAngle={450} stroke="#171717" strokeWidth={2} paddingAngle={3}>
                      {stats.pageVisits.map((item) => <Cell key={item.name} fill={item.color} />)}
                    </Pie>
                    <Tooltip content={<ChartTooltip />} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="mt-2 space-y-1.5">
                {stats.pageVisits.map((item) => (
                  <div key={item.name} className="flex items-center justify-between text-xs font-bold">
                    <span className="flex items-center gap-2 text-ink"><span className="h-3 w-3 rounded-sm border border-[#171717]" style={{ backgroundColor: item.color }} />{item.name}</span>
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
          <span className="font-mono text-xs font-bold text-muted">{records.length} RECORDS</span>
        </div>
        {stats.recentRecords.length ? (
          <div className="divide-y divide-line/15">
            {stats.recentRecords.map(({ record, website }) => (
              <a
                key={record.id}
                href={website.url}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => recordVisit(website.id)}
                className="flex items-center gap-3 px-5 py-3 transition hover:bg-surfaceAlt"
              >
                <SiteIcon name={website.name} url={website.url} icon={website.icon} size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-black text-ink">{website.name}</p>
                  <p className="font-mono text-[10px] text-muted">{getDomain(website.url)}</p>
                </div>
                <span className="font-mono text-xs font-bold text-muted">{formatTime(record.visitedAt)}</span>
                <ArrowUpRight className="h-4 w-4 text-muted" />
              </a>
            ))}
          </div>
        ) : (
          <div className="p-5"><EmptyState compact title="暂无访问记录" description="每次通过 AI-Toy 打开网站都会留下一条时间记录。" /></div>
        )}
      </div>
    </div>
  );
}
