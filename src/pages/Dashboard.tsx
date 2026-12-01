import {
  ArrowUpRight, BadgeCheck, Bot, Download, FileText, Loader2, Newspaper,
  Package, Plug, Puzzle, Send, ShieldCheck, Sparkles, Wrench,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api } from '../services/api'
import { copyText } from '../utils/clipboard'
import { clientInstallUrl, tryOpenClient } from '../utils/deeplink'
import { useAssistant } from '../stores/assistant'
import { useAuth } from '../stores/auth'
import { BentoCard } from '../components/BentoCard'
import { ResourceCard, TYPE_META } from '../components/ResourceCard'
import { EmptyState } from '../components/ui/EmptyState'
import { useToast } from '../components/ui/Toast'
import type { Resource, Stats } from '../types'

const TABS = [
  { key: '', label: '全部', icon: Package },
  { key: 'skill', label: 'Skills', icon: FileText },
  { key: 'tool', label: '小工具', icon: Wrench },
  { key: 'plugin', label: '插件', icon: Puzzle },
  { key: 'mcp', label: 'MCP', icon: Plug },
  { key: 'agent', label: 'Agent', icon: Bot },
]

/** 复制给 AI 的安装指令 */
const installPrompt = (name: string) =>
  `请帮我从公司内网 AI Hub 安装/使用「${name}」，先告诉我它解决什么问题、怎么用。`

export function Dashboard() {
  const user = useAuth((s) => s.user)
  const toast = useToast()
  const nav = useNavigate()
  const [stats, setStats] = useState<Stats | null>(null)
  const [resList, setResList] = useState<Resource[]>([])
  const [listLoading, setListLoading] = useState(true)
  const [official, setOfficial] = useState<{ total: number; items: Resource[] } | null>(null)
  const [resType, setResType] = useState('')
  const [order, setOrder] = useState<'downloads' | 'new'>('downloads')
  const [verifiedOnly, setVerifiedOnly] = useState(false)
  const [officialOnly, setOfficialOnly] = useState(false)
  const [briefing, setBriefing] = useState(false)
  const [copiedId, setCopiedId] = useState<number | null>(null)
  const [likedMap, setLikedMap] = useState<Record<number, Pick<Resource, 'likes' | 'liked_by_me'>>>({})
  const [markedMap, setMarkedMap] = useState<Record<number, boolean>>({})
  const [aiInput, setAiInput] = useState('')

  useEffect(() => {
    api.get<never, Stats>('/hub/stats').then(setStats).catch(() => {})
    api.get<never, { total: number; items: Resource[] }>('/resources?created_by=aihub-official&order=downloads&limit=3')
      .then(setOfficial).catch(() => {})
  }, [])

  // 类型/筛选/排序全部走服务端取数
  useEffect(() => {
    setListLoading(true)
    api.get<never, { items: Resource[] }>(
      `/resources?order=${order}&limit=9&type=${resType}&verified=${verifiedOnly ? 1 : 0}${officialOnly ? '&created_by=aihub-official' : ''}`,
    ).then((d) => setResList(d.items)).catch(() => {}).finally(() => setListLoading(false))
  }, [resType, order, verifiedOnly, officialOnly])

  const askAssistant = (text: string) => {
    const st = useAssistant.getState()
    st.setOpen(true)
    window.setTimeout(() => st.send(text), 80)
  }
  const copyInstall = async (r: Resource) => {
    try {
      await copyText(installPrompt(r.name))
      setCopiedId(r.id)
      toast('success', '安装指令已复制，粘贴给 AI 即可')
      window.setTimeout(() => setCopiedId((c) => (c === r.id ? null : c)), 1800)
    } catch { toast('error', '复制失败，请手动选取') }
  }
  const installToClient = (r: Resource) => {
    tryOpenClient(clientInstallUrl(r.type, r.name, r.version), () => {
      toast('info', '未检测到客户端响应，已打开手动安装指南')
      nav(`/resources/${r.id}?install=1`)
    })
  }
  const applyLike = (r: Resource) => {
    setLikedMap((m) => ({ ...m, [r.id]: { likes: r.likes, liked_by_me: r.liked_by_me } }))
  }
  const genBriefing = async () => {
    setBriefing(true)
    try {
      const d = await api.post<never, { title: string }>('/ai/briefing', {}, { timeout: 200000 })
      toast('success', `简报已生成：${d.title}`)
    } catch (e) { toast('error', (e as Error).message) }
    finally { setBriefing(false) }
  }

  const hour = new Date().getHours()
  const greeting = hour < 6 ? '夜深了' : hour < 12 ? '早上好' : hour < 14 ? '中午好' : hour < 18 ? '下午好' : '晚上好'

  const QUICK = [
    '帮我找一个能批量处理 Excel 的技能',
    '把本周工作项整理成周报初稿',
    '有哪些 EAP 排障相关的笔记',
    '生成今日 AI 简报',
  ]

  return (
    <div className="space-y-10 pb-4">
      {/* ═══ 居中 Hero ═══ */}
      <section className="pt-4 text-center sm:pt-8">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-gray-200 bg-white px-3 py-1 text-xs font-medium text-subtle shadow-sm">
          <Sparkles size={12} className="text-brand-500" /> 内网 AI 分享平台 · Skills / 工具 / 插件 / 笔记
        </span>
        <h1 className="mx-auto mt-5 max-w-3xl text-4xl font-bold leading-tight tracking-tight text-ink sm:text-5xl">
          {greeting}，{user?.display_name || user?.username}
          <br />
          让团队的能力 <span className="gradient-text">可复用</span>
        </h1>
        <p className="mx-auto mt-4 max-w-xl text-[15px] leading-7 text-subtle">
          提出你的需求，AI 会告诉你<strong className="text-ink">用什么 Skill、装什么工具、组合哪些插件</strong>——
          上千个技能不用翻，一个对话框全搞定。
        </p>

        {/* AI 主输入框：直接提问，AI 分配技能/工具/插件 */}
        <div className="glass-focal lg-edge mx-auto mt-8 max-w-2xl rounded-2xl px-4 py-3 text-left transition hover:shadow-bentoHover">
          <div className="flex items-center gap-3">
            <Bot size={18} className="shrink-0 text-brand-500" />
            <input
              className="flex-1 border-0 bg-transparent text-[15px] text-ink outline-none placeholder:text-gray-400"
              placeholder="问我任何事：AI 会告诉你用什么技能、装什么工具…"
              value={aiInput}
              onChange={(e) => setAiInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && aiInput.trim()) { askAssistant(aiInput.trim()); setAiInput('') }
              }}
            />
            <button className="btn-primary !py-1.5 text-xs" disabled={!aiInput.trim()}
              onClick={() => { if (aiInput.trim()) { askAssistant(aiInput.trim()); setAiInput('') } }}>
              提问 <Send size={12} className="inline" />
            </button>
          </div>
          <div className="mt-2 flex items-center gap-2 text-[11px] text-gray-400">
            <span>AI 会推荐用什么 Skill、装什么工具、组合哪些插件实现你的需求</span>
            <button className="ml-auto transition hover:text-brand-500"
              onClick={() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }))}>
              全库搜索 Ctrl+K
            </button>
          </div>
        </div>

        {/* 快捷指令 chips */}
        <div className="mx-auto mt-4 flex max-w-2xl flex-wrap justify-center gap-2">
          {QUICK.map((q) => (
            <button key={q} onClick={() => askAssistant(q)}
              className="inline-flex items-center gap-1.5 rounded-full border border-gray-200 bg-white px-3 py-1.5 text-xs text-subtle transition hover:border-brand-400 hover:text-brand-600">
              <Send size={11} className="text-brand-500" /> {q}
            </button>
          ))}
        </div>

        {/* 统计数字：焦点玻璃面板 */}
        <div className="glass-focal lg-edge mx-auto mt-8 flex max-w-2xl items-center justify-center gap-6 rounded-bento px-8 py-5 sm:gap-10">
          {[
            { k: 'Skills', v: stats?.skills ?? 0 },
            { k: '工具', v: stats?.tools ?? 0 },
            { k: '插件', v: stats?.plugins ?? 0 },
            { k: '笔记', v: stats?.memos ?? 0 },
          ].map((s) => (
            <div key={s.k} className="text-center">
              <div className="text-2xl font-bold tabular-nums tracking-tight text-brand-600">{s.v}</div>
              <div className="mt-0.5 text-xs text-subtle">{s.k}</div>
            </div>
          ))}
        </div>
      </section>

      {/* 冷启动引导 */}
      {stats && stats.skills + stats.tools + stats.plugins === 0 && (
        <section className="mx-auto max-w-2xl">
          <BentoCard className="p-5 text-center">
            <p className="text-sm font-bold text-ink">从上传第一个资源开始</p>
            <p className="mt-1 text-xs leading-5 text-subtle">
              把你的 SKILL.md 技能包、脚本或插件传上来（支持拖拽自动识别），全组就能搜索、安装、复用
            </p>
            <div className="mt-3 flex justify-center gap-2">
              <Link to="/resources" className="btn-primary !py-1.5 text-xs">去上传</Link>
              <Link to="/settings" className="btn-ghost !py-1.5 text-xs">先配置我的 AI Key</Link>
            </div>
          </BentoCard>
        </section>
      )}

      {/* ═══ 市场门面：类型 Tab + 卡片网格 + 侧带 ═══ */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-xl font-bold tracking-tight text-ink">市场精选</h2>
              <p className="mt-0.5 text-sm text-subtle">团队沉淀的能力，一键安装到客户端</p>
            </div>
            <Link to="/resources" className="flex items-center gap-1 text-sm text-brand-600 hover:underline">
              全部资源 <ArrowUpRight size={14} />
            </Link>
          </div>

          {/* 类型 Tab */}
          <div className="mb-3 flex flex-wrap gap-1.5">
            {TABS.map((t) => (
              <button key={t.key} onClick={() => setResType(t.key)}
                className={`flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-medium transition ${
                  resType === t.key ? 'bg-brand-600 text-white shadow-bento' : 'border border-gray-100 bg-white text-subtle hover:text-ink'
                }`}>
                <t.icon size={15} /> {t.label}
              </button>
            ))}
          </div>

          {/* 筛选 + 排序 */}
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <button onClick={() => setVerifiedOnly((v) => !v)}
              className={`chip border px-3 py-1.5 transition ${
                verifiedOnly ? 'border-emerald-300 bg-emerald-50 text-emerald-700' : 'border-gray-200 bg-white text-subtle hover:border-emerald-300'
              }`}>
              <ShieldCheck size={12} className="mr-1" /> 已审核
            </button>
            <button onClick={() => setOfficialOnly((v) => !v)}
              className={`chip border px-3 py-1.5 transition ${
                officialOnly ? 'border-brand-300 bg-brand-50 text-brand-700' : 'border-gray-200 bg-white text-subtle hover:border-brand-300'
              }`}>
              <BadgeCheck size={12} className="mr-1" /> 官方
            </button>
            <div className="ml-auto flex gap-1 rounded-xl border border-gray-200 bg-white p-1 text-xs">
              {([['downloads', '热门安装'], ['new', '最新']] as const).map(([k, label]) => (
                <button key={k} onClick={() => setOrder(k)}
                  className={`rounded-lg px-3 py-1 font-medium transition ${order === k ? 'bg-brand-50 text-brand-700' : 'text-subtle hover:text-ink'}`}>
                  {label}
                </button>
              ))}
            </div>
          </div>

          {listLoading ? (
            <div className="flex justify-center py-16"><Loader2 className="animate-spin text-brand-400" size={28} /></div>
          ) : resList.length === 0 ? (
            <BentoCard>
              <EmptyState icon={Package} title="没有符合条件的资源"
                hint="试试切换类型或取消筛选；也可以上传第一个资源"
                action={
                  <button className="btn-ghost" onClick={() => { setResType(''); setVerifiedOnly(false); setOfficialOnly(false) }}>
                    清除筛选
                  </button>
                } />
            </BentoCard>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {resList.map((r0, i) => {
                const r = { ...r0, ...(likedMap[r0.id] ?? {}), bookmarked_by_me: markedMap[r0.id] ?? r0.bookmarked_by_me }
                return (
                  <ResourceCard key={r.id} resource={r} delay={Math.min(i * 0.03, 0.2)}
                    copied={copiedId === r.id}
                    onCopyInstall={copyInstall}
                    onLike={applyLike}
                    onBookmark={(id, b) => setMarkedMap((m) => ({ ...m, [id]: b }))}
                    onInstall={installToClient} />
                )
              })}
            </div>
          )}
        </div>

        {/* ═══ 侧带：官方模板 / AI 简报 / 上传入口 ═══ */}
        <aside className="space-y-4">
          <BentoCard className="p-5">
            <h2 className="mb-1 flex items-center gap-1.5 text-sm font-bold">
              <BadgeCheck size={15} className="text-brand-500" /> 官方模板精选
            </h2>
            <p className="mb-3 text-xs text-subtle">官方内容包 {official?.total ?? 0} 条，开箱即用</p>
            <div className="space-y-1">
              {(official?.items ?? []).map((r) => {
                const meta = TYPE_META[r.type] ?? TYPE_META.skill
                return (
                  <Link key={r.id} to={`/resources/${r.id}`}
                    className="flex items-center gap-2 rounded-xl px-2 py-2 transition hover:bg-brand-50">
                    <span className={`h-2 w-2 shrink-0 rounded-full ${meta.dot}`} />
                    <span className="min-w-0 flex-1 truncate text-sm font-medium text-ink">{r.name}</span>
                    <span className="flex shrink-0 items-center gap-1 text-[11px] text-gray-400" title="安装 / 下载次数">
                      <Download size={11} />{r.downloads}
                    </span>
                  </Link>
                )
              })}
              {official && official.items.length === 0 && (
                <p className="px-2 text-xs text-gray-400">官方内容包尚未导入，可在治理页一键导入</p>
              )}
            </div>
            <Link to="/resources?user=aihub-official" className="btn-ghost mt-3 w-full text-xs">
              浏览全部官方内容 <ArrowUpRight size={13} />
            </Link>
          </BentoCard>

          <div className="hub-band rounded-bento2 p-5">
            <div className="mb-2 inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] font-medium text-white/80">
              <Newspaper size={12} /> AI 每日简报
            </div>
            <h2 className="text-base font-bold tracking-tight text-white">每天 AI 资讯，一键生成中文简报</h2>
            <p className="mt-1 text-xs leading-5 text-white/60">
              已订阅 {stats?.rss_sources ?? 0} 个源 · {stats?.rss_items ?? 0} 条资讯，好内容可转成笔记
            </p>
            <button onClick={genBriefing} disabled={briefing}
              className="btn-primary mt-3 w-full !bg-white !text-brand-700 shadow-lg hover:!bg-white/90">
              {briefing ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />} 生成今日简报
            </button>
            <div className="mt-2 flex gap-2">
              <Link to="/briefings" className="btn-ghost flex-1 !border-white/20 !bg-white/5 !text-white hover:!bg-white/10 text-xs">简报归档</Link>
              <Link to="/news" className="btn-ghost flex-1 !border-white/20 !bg-white/5 !text-white hover:!bg-white/10 text-xs">管理资讯</Link>
            </div>
          </div>

          <BentoCard className="p-5">
            <h2 className="mb-1 text-sm font-bold">分享你的能力</h2>
            <p className="mb-3 text-xs text-subtle">上传技能 / 工具 / 插件，全组可搜索、一键安装</p>
            <div className="flex flex-col gap-2">
              <button onClick={() => askAssistant('我想上传一个自己写的技能/工具，帮我梳理要点')} className="btn-ghost w-full text-xs">
                <Bot size={14} /> 让 AI 帮我整理要上传的内容
              </button>
              <Link to="/resources" className="btn-primary w-full text-xs"><Package size={14} /> 上传资源</Link>
            </div>
          </BentoCard>
        </aside>
      </section>
    </div>
  )
}
