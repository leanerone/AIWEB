import { Download, Eye, Heart, MessageSquare, Sparkles, TrendingUp } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { api } from '../services/api'
import { useAuth } from '../stores/auth'
import { BentoCard } from '../components/BentoCard'
import { StatCard } from '../components/StatCard'
import type { ChatSessionItem, Resource, Stats } from '../types'

const dayKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/** 用量页：个人真实交互统计 + 近 30 天趋势（自绘 SVG，零依赖）；token 级计量 M3 接入，不展示估算数据 */
export function Usage() {
  const user = useAuth((s) => s.user)
  const [mine, setMine] = useState<Resource[]>([])
  const [sessions, setSessions] = useState<ChatSessionItem[]>([])
  const [stats, setStats] = useState<Stats | null>(null)

  useEffect(() => {
    const username = user?.username || ''
    api.get<never, { items: Resource[] }>(`/resources?created_by=${encodeURIComponent(username)}&limit=200`)
      .then((d) => setMine(d.items)).catch(() => {})
    api.get<never, ChatSessionItem[]>('/chat/sessions').then(setSessions).catch(() => {})
    api.get<never, Stats>('/hub/stats').then(setStats).catch(() => {})
  }, [user?.username])

  const sum = (k: 'downloads' | 'views' | 'likes') => mine.reduce((a, r) => a + (r[k] || 0), 0)

  // 近 30 天双序列：AI 会话（会话创建日）× 新增资源（资源创建日），全部真实数据
  const trend = useMemo(() => {
    const days: string[] = []
    for (let i = 29; i >= 0; i--) {
      const d = new Date()
      d.setDate(d.getDate() - i)
      days.push(dayKey(d))
    }
    const chat: Record<string, number> = {}
    const upload: Record<string, number> = {}
    sessions.forEach((s) => { const k = s.created_at.slice(0, 10); chat[k] = (chat[k] || 0) + 1 })
    mine.forEach((r) => { const k = r.created_at.slice(0, 10); upload[k] = (upload[k] || 0) + 1 })
    const rows = days.map((day) => ({ day, chat: chat[day] || 0, upload: upload[day] || 0 }))
    const max = Math.max(1, ...rows.map((r) => Math.max(r.chat, r.upload)))
    return {
      rows, max,
      chatTotal: rows.reduce((a, r) => a + r.chat, 0),
      uploadTotal: rows.reduce((a, r) => a + r.upload, 0),
    }
  }, [sessions, mine])

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="mr-auto text-xl font-bold tracking-tight">用量</h1>
        <p className="text-xs text-gray-400">个人视角 · 平台实时统计</p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard icon={MessageSquare} label="我的 AI 会话" value={sessions.length} tone="brand" />
        <StatCard icon={Download} label="我的资源 · 总下载" value={sum('downloads')} tone="emerald" delay={0.05} />
        <StatCard icon={Eye} label="我的资源 · 总浏览" value={sum('views')} tone="sky" delay={0.1} />
        <StatCard icon={Heart} label="我的资源 · 总点赞" value={sum('likes')} tone="rose" delay={0.15} />
      </div>

      <BentoCard className="p-6" delay={0.2}>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-1.5 text-sm font-bold">
              <TrendingUp size={15} className="text-brand-500" /> 近 30 天趋势
            </h2>
            <p className="mt-0.5 text-xs text-subtle">AI 会话 {trend.chatTotal} 次 · 新增资源 {trend.uploadTotal} 个（真实数据）</p>
          </div>
          <div className="flex items-center gap-4 text-xs text-subtle">
            <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-brand-500" /> AI 会话</span>
            <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-emerald-400" /> 新增资源</span>
          </div>
        </div>
        <svg viewBox="0 0 600 150" className="w-full" role="img" aria-label="近 30 天 AI 会话与新增资源趋势柱状图">
          {[0.25, 0.5, 0.75, 1].map((f) => (
            <line key={f} x1="0" x2="600" y1={120 - 110 * f} y2={120 - 110 * f}
              className="stroke-gray-100 dark:stroke-white/10" strokeWidth="1" />
          ))}
          {trend.rows.map((r, i) => {
            const x = i * 20
            const hc = (r.chat / trend.max) * 110
            const hu = (r.upload / trend.max) * 110
            return (
              <g key={r.day}>
                <title>{`${r.day}：AI 会话 ${r.chat} · 新增资源 ${r.upload}`}</title>
                <rect x={x + 2} y={120 - hc} width="7" height={r.chat ? Math.max(hc, 2) : 0} rx="2" className="fill-brand-500" />
                <rect x={x + 11} y={120 - hu} width="7" height={r.upload ? Math.max(hu, 2) : 0} rx="2" className="fill-emerald-400" />
              </g>
            )
          })}
          <line x1="0" x2="600" y1="120" y2="120" className="stroke-gray-200 dark:stroke-white/15" />
          {[0, 14, 29].map((i) => (
            <text key={i} x={i * 20 + 9} y="138" textAnchor="middle" className="fill-gray-500 text-[10px] dark:fill-gray-400">
              {trend.rows[i].day.slice(5)}
            </text>
          ))}
        </svg>
        {trend.chatTotal === 0 && trend.uploadTotal === 0 && (
          <p className="mt-2 text-center text-xs text-gray-400">近 30 天暂无会话或上传——去市场装一个技能，或向 AI 助手发起对话</p>
        )}
      </BentoCard>

      <BentoCard className="p-6" delay={0.25}>
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-100 text-violet-600"><Sparkles size={18} /></span>
          <div className="min-w-0">
            <h2 className="text-sm font-bold">AI token 计量</h2>
            <p className="mt-1 text-xs leading-5 text-subtle">
              模型级 token 用量、按人流量聚合将在 M3 接入（网关精确计量 + 客户端遥测双通道）。
              当前展示的是平台真实交互统计，不展示估算数据。
            </p>
          </div>
          <span className="chip chip-pending ml-auto shrink-0">M3 规划</span>
        </div>
      </BentoCard>

      {stats && (
        <BentoCard className="p-6" delay={0.3}>
          <h2 className="mb-3 text-sm font-bold">平台概览</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              { label: 'Skills', value: stats.skills },
              { label: '工具', value: stats.tools },
              { label: '插件', value: stats.plugins },
              { label: '笔记', value: stats.memos },
              { label: 'AI 会话', value: stats.chats },
              { label: '内容卡', value: stats.cards },
              { label: '资讯条目', value: stats.rss_items },
              { label: 'RSS 源', value: stats.rss_sources },
            ].map((s) => (
              <div key={s.label} className="rounded-xl bg-gray-50 px-3 py-2.5">
                <p className="text-lg font-bold tabular-nums tracking-tight">{s.value}</p>
                <p className="text-[11px] text-subtle">{s.label}</p>
              </div>
            ))}
          </div>
        </BentoCard>
      )}
    </div>
  )
}
