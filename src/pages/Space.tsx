import { BadgeCheck, Download, Eye, FileUp, Globe, Heart, Loader2, Lock, Mail, Notebook, Package, Plus } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api } from '../services/api'
import { useAuth } from '../stores/auth'
import { BentoCard } from '../components/BentoCard'
import { BookmarkButton } from '../components/BookmarkButton'
import { StatCard } from '../components/StatCard'
import { TYPE_LABEL, TYPE_META } from '../components/ResourceCard'
import { EmptyState } from '../components/ui/EmptyState'
import { Memos } from './Memos'
import type { BookmarkItem, Memo, Resource } from '../types'

const TABS = [
  { key: 'uploads', label: '我的上传', icon: FileUp },
  { key: 'favorites', label: '我的收藏', icon: Heart },
  { key: 'notes', label: '笔记', icon: Notebook },
  { key: 'links', label: 'Notes 链接', icon: Mail },
] as const
type TabKey = (typeof TABS)[number]['key']

/** 我的空间：概览统计条 + 上传 / 收藏 / 笔记 / Notes 链接一处聚合 */
export function Space() {
  const user = useAuth((s) => s.user)
  const [params, setParams] = useSearchParams()
  const raw = params.get('tab')
  const tab: TabKey = TABS.some((t) => t.key === raw) ? (raw as TabKey) : 'uploads'

  const [mine, setMine] = useState<Resource[]>([])
  const [mineLoading, setMineLoading] = useState(true)
  const [favCount, setFavCount] = useState(0)
  const [noteCount, setNoteCount] = useState(0)

  const loadStats = () => {
    const username = user?.username || ''
    if (!username) return
    api.get<never, { items: Resource[] }>(`/resources?created_by=${encodeURIComponent(username)}&limit=200`)
      .then((d) => setMine(d.items)).catch(() => {}).finally(() => setMineLoading(false))
    Promise.all([
      api.get<never, { items: BookmarkItem[] }>('/bookmarks?type=resource'),
      api.get<never, { items: BookmarkItem[] }>('/bookmarks?type=memo'),
    ]).then(([a, b]) => setFavCount(a.items.length + b.items.length)).catch(() => {})
    api.get<never, { total: number }>(`/memos?created_by=${encodeURIComponent(username)}&limit=1`)
      .then((d) => setNoteCount(d.total)).catch(() => {})
  }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { loadStats() }, [user?.username])

  const privateCount = mine.filter((r) => r.visibility === 'private').length

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="mr-auto text-xl font-bold tracking-tight">我的空间</h1>
        <Link to="/resources" className="btn-primary"><Plus size={16} /> 上传资源</Link>
      </div>

      {/* 概览统计条（全部真实数据；「已安装」计数待 M1 客户端遥测接入，不展示估算） */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard icon={FileUp} label="我的上传" value={mine.length} tone="brand" />
        <StatCard icon={Lock} label="私有草稿" value={privateCount} tone="amber" delay={0.05} />
        <StatCard icon={Heart} label="我的收藏" value={favCount} tone="rose" delay={0.1} />
        <StatCard icon={Notebook} label="我的笔记" value={noteCount} tone="emerald" delay={0.15} />
      </div>

      <div className="flex gap-1 overflow-x-auto rounded-2xl border border-gray-100 bg-white p-1">
        {TABS.map(({ key, label, icon: Icon }) => (
          <button key={key} onClick={() => setParams(key === 'uploads' ? {} : { tab: key }, { replace: true })}
            className={`flex shrink-0 items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-medium transition ${
              tab === key ? 'bg-brand-50 text-brand-700' : 'text-subtle hover:bg-gray-50 hover:text-ink'}`}>
            <Icon size={15} /> {label}
          </button>
        ))}
      </div>

      {tab === 'uploads' && <MyUploads items={mine} loading={mineLoading} />}
      {tab === 'favorites' && <MyFavorites onChanged={loadStats} />}
      {tab === 'notes' && <Memos section="notes" onChanged={loadStats} />}
      {tab === 'links' && <Memos section="links" onChanged={loadStats} />}
    </div>
  )
}

function Spinner() {
  return <div className="flex justify-center py-16"><Loader2 className="animate-spin text-brand-400" size={26} /></div>
}

/** 我的上传：含私有草稿（后端 created_by 过滤 + 可见性守卫） */
function MyUploads({ items, loading }: { items: Resource[]; loading: boolean }) {
  if (loading) return <Spinner />
  if (!items.length) return (
    <EmptyState icon={Package} title="还没有上传"
      hint="技能、工具、MCP 都可以先传到自己的私有空间，成熟后再提交公开审核"
      action={<Link to="/resources" className="btn-primary"><Plus size={15} /> 上传第一个资源</Link>} />
  )
  return (
    <div className="space-y-2">
      {items.map((r, i) => (
        <BentoCard key={r.id} delay={Math.min(i * 0.03, 0.3)} className="flex items-center gap-3 p-4">
          <span className={`chip shrink-0 ${TYPE_META[r.type]?.chip ?? 'bg-gray-100 text-gray-600'}`}>{TYPE_LABEL[r.type] || r.type}</span>
          <div className="min-w-0 flex-1">
            <Link to={`/resources/${r.id}`} className="flex items-center gap-1.5 text-sm font-semibold hover:text-brand-600">
              {r.visibility === 'private'
                ? <Lock size={13} className="shrink-0 text-amber-600" />
                : <Globe size={13} className="shrink-0 text-emerald-600" />}
              <span className="truncate">{r.name}</span>
              {r.verified && <BadgeCheck size={14} className="shrink-0 text-emerald-600" />}
            </Link>
            <p className="truncate text-[11px] text-gray-400">{r.summary || '无摘要'} · 更新于 {r.updated_at}</p>
          </div>
          <div className="hidden shrink-0 items-center gap-3 text-[11px] text-subtle sm:flex">
            <span className="flex items-center gap-1"><Download size={12} /> {r.downloads}</span>
            <span className="flex items-center gap-1"><Eye size={12} /> {r.views}</span>
            <span className="flex items-center gap-1"><Heart size={12} /> {r.likes}</span>
          </div>
          <Link to={`/resources/${r.id}`} className="btn-ghost shrink-0 !px-3 !py-1.5 text-xs">管理</Link>
        </BentoCard>
      ))}
    </div>
  )
}

/** 我的收藏：资源 + 笔记（/bookmarks 真实数据，取消收藏即刷新） */
function MyFavorites({ onChanged }: { onChanged?: () => void }) {
  const [res, setRes] = useState<BookmarkItem[]>([])
  const [memos, setMemos] = useState<BookmarkItem[]>([])
  const [loading, setLoading] = useState(true)
  const load = () => Promise.all([
    api.get<never, { items: BookmarkItem[] }>('/bookmarks?type=resource'),
    api.get<never, { items: BookmarkItem[] }>('/bookmarks?type=memo'),
  ]).then(([a, b]) => { setRes(a.items); setMemos(b.items) }).catch(() => {}).finally(() => setLoading(false))
  useEffect(() => { load() }, [])

  if (loading) return <Spinner />
  if (!res.length && !memos.length) return (
    <EmptyState icon={Heart} title="还没有收藏"
      hint="在资源卡片或笔记上点书签图标，就会收进这里" />
  )
  return (
    <div className="space-y-4">
      {res.length > 0 && (
        <div className="space-y-2">
          <h2 className="text-xs font-semibold text-subtle">资源 · {res.length}</h2>
          {res.map((b) => {
            const r = b.target as Resource
            return (
              <BentoCard key={b.bookmark_id} className="flex items-center gap-3 p-4">
                <span className={`chip shrink-0 ${TYPE_META[r.type]?.chip ?? 'bg-gray-100 text-gray-600'}`}>{TYPE_LABEL[r.type] || r.type}</span>
                <Link to={`/resources/${r.id}`} className="min-w-0 flex-1 truncate text-sm font-semibold hover:text-brand-600">{r.name}</Link>
                <span className="hidden text-[11px] text-gray-400 sm:block">收藏于 {b.bookmarked_at}</span>
                <BookmarkButton targetType="resource" targetId={r.id} size={14} bookmarked onToggle={() => { load(); onChanged?.() }} />
              </BentoCard>
            )
          })}
        </div>
      )}
      {memos.length > 0 && (
        <div className="space-y-2">
          <h2 className="text-xs font-semibold text-subtle">笔记 · {memos.length}</h2>
          {memos.map((b) => {
            const m = b.target as Memo
            return (
              <BentoCard key={b.bookmark_id} className="flex items-center gap-3 p-4">
                <Notebook size={15} className="shrink-0 text-emerald-500" />
                <Link to="/space?tab=notes" className="min-w-0 flex-1 truncate text-sm font-semibold hover:text-brand-600">{m.title}</Link>
                <span className="hidden text-[11px] text-gray-400 sm:block">收藏于 {b.bookmarked_at}</span>
                <BookmarkButton targetType="memo" targetId={m.id} size={14} bookmarked onToggle={() => { load(); onChanged?.() }} />
              </BentoCard>
            )
          })}
        </div>
      )}
    </div>
  )
}
