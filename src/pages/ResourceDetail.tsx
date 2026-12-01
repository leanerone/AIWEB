import { ArrowLeft, BadgeCheck, Bot, Check, Code2, Copy, Cpu, Download, ExternalLink, FileCode, Heart, History, Loader2, MessageSquare, Pencil, Plug, Package, Send, Settings2, Share2, ShieldCheck, Terminal, Trash2, Zap } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { api } from '../services/api'
import { useAssistant } from '../stores/assistant'
import { useAuth } from '../stores/auth'
import { useToast } from '../components/ui/Toast'
import { downloadText } from '../utils/time'
import { copyText } from '../utils/clipboard'
import { clientInstallUrl, tryOpenClient } from '../utils/deeplink'
import { BentoCard } from '../components/BentoCard'
import { BookmarkButton } from '../components/BookmarkButton'
import { MarkdownView } from '../components/MarkdownView'
import { NotesLinkCard } from '../components/NotesLinkCard'
import { ConfirmDialog } from '../components/ui/ConfirmDialog'
import type { Resource } from '../types'

interface CommentItem { id: number; content: string; created_by: string; created_at: string }

interface RecipeData {
  recipes: Record<string, string>
  selected: string
  env: { key: string; description: string; required: boolean }[]
}

const CLIENT_META: Record<string, { label: string; icon: typeof Bot; file: string }> = {
  claude_desktop: { label: 'Claude Desktop', icon: Bot, file: 'claude_desktop_config.json' },
  zcode: { label: 'ZCode', icon: Code2, file: 'ZCode MCP 配置' },
  dsh: { label: 'DeepSeek Harness', icon: Terminal, file: 'dsh 技能 / MCP 目录' },
  raw: { label: '命令行 / 其他', icon: Settings2, file: '安装命令' },
}
const clientMeta = (c: string) => CLIENT_META[c] ?? { label: c, icon: Cpu, file: '运行时配置' }

/** MCP/Agent/Skill 安装面板:deep-link 一键安装 + 按客户端生成配置块,一键复制 */
function InstallPanel({ resourceId, rtype, rname, rversion, highlight }: {
  resourceId: number; rtype: string; rname: string; rversion?: string; highlight?: boolean
}) {
  const toast = useToast()
  const [data, setData] = useState<RecipeData | null>(null)
  const [client, setClient] = useState('')
  const [copied, setCopied] = useState(false)
  const [fallback, setFallback] = useState(false)

  useEffect(() => {
    api.get<never, RecipeData>(`/resources/${resourceId}/install-recipe`)
      .then((d) => { setData(d); setClient(Object.keys(d.recipes)[0] || '') })
      .catch(() => {})
  }, [resourceId])

  if (!data || !Object.keys(data.recipes).length) return null

  const cfg = data.recipes[client] ?? data.selected
  const cm = clientMeta(client)

  const installToClient = () => {
    tryOpenClient(clientInstallUrl(rtype, rname, rversion), () => {
      setFallback(true)
      toast('info', '未检测到客户端，请复制下方配置手动安装')
      document.getElementById('install-config')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    })
  }

  return (
    <BentoCard id="install" className={`p-5 ${highlight ? 'ring-2 ring-brand-400' : ''}`} delay={0.1}>
      <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-1.5 text-sm font-bold">
          <Plug size={15} className="text-sky-500" /> 一键安装
        </h2>
        <button className="btn-primary !py-1.5 text-xs" onClick={installToClient}>
          <Zap size={13} /> 安装到客户端
        </button>
      </div>
      <p className="mb-3 text-xs text-subtle">
        唤起本机客户端一键安装；未安装客户端时，选择客户端类型复制配置块手动安装。环境变量只列名称，真实值在你本机填写
      </p>
      {fallback && (
        <div className="mb-3 rounded-xl bg-brand-50 px-3 py-2 text-[11px] text-brand-700 dark:bg-brand-500/10 dark:text-brand-300">
          未检测到客户端响应——请按下方配置块手动安装，或先下载安装包
        </div>
      )}
      <div className="mb-3 flex flex-wrap gap-1.5">
        {Object.keys(data.recipes).map((c) => {
          const m = clientMeta(c)
          return (
            <button key={c} onClick={() => setClient(c)}
              className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium transition ${
                client === c ? 'bg-brand-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-brand-50 hover:text-brand-700'
              }`}>
              <m.icon size={13} /> {m.label}
            </button>
          )
        })}
      </div>
      {data.env.length > 0 && (
        <div className="mb-3 rounded-xl bg-amber-50 px-3 py-2 text-[11px] text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">
          需要环境变量:{data.env.map((e) => `${e.key}${e.required ? '' : '(可选)'}`).join('、')} —— 在你本机填真实值,平台不存储
        </div>
      )}
      <div id="install-config" className={`overflow-hidden rounded-xl border ${fallback ? 'border-brand-400' : 'border-gray-800'}`}>
        <div className="flex items-center justify-between bg-gray-800 px-3 py-1.5 text-[11px] text-gray-300">
          <span className="flex items-center gap-1.5"><FileCode size={12} /> {cm.file}</span>
          <span className="text-gray-300">{client === 'raw' || client.startsWith('runtime:') ? 'SHELL' : 'CONFIG'}</span>
        </div>
        <pre className="max-h-56 overflow-auto bg-gray-900 p-3 text-[11px] leading-5 text-emerald-200">{cfg}</pre>
      </div>
      <div className="mt-2 flex justify-end gap-2">
        <button className="btn-ghost !py-1.5 text-xs"
          onClick={() => downloadText(`install-${rname}-${client}.txt`, cfg)}>
          <Download size={12} /> 下载配置
        </button>
        <button className="btn-primary !py-1.5 text-xs"
          onClick={async () => {
            try {
              await copyText(cfg)
              setCopied(true)
              toast('success', '安装配置已复制')
              window.setTimeout(() => setCopied(false), 1500)
            } catch { toast('error', '复制失败，请手动选取') }
          }}>
          {copied ? <Check size={13} /> : <Copy size={13} />} {copied ? '已复制' : '复制配置'}
        </button>
      </div>
    </BentoCard>
  )
}
interface VersionItem { id: number; name: string; summary: string; tags: string[]; file_name: string | null; updated_by: string; created_at: string }

const TYPE_LABEL: Record<string, string> = { skill: 'Skill', tool: '工具', plugin: '插件', mcp: 'MCP', agent: 'Agent' }
const TYPE_BADGE: Record<string, string> = {
  skill: 'bg-brand-100 text-brand-700',
  tool: 'bg-emerald-100 text-emerald-700',
  plugin: 'bg-amber-100 text-amber-700',
  mcp: 'bg-sky-100 text-sky-700',
  agent: 'bg-violet-100 text-violet-700',
}

export function ResourceDetail() {
  const { id } = useParams()
  const [params] = useSearchParams()
  const nav = useNavigate()
  const me = useAuth((s) => s.user)
  const toast = useToast()
  const [r, setR] = useState<Resource | null>(null)
  const [confirmDel, setConfirmDel] = useState(false)
  const [comments, setComments] = useState<CommentItem[]>([])
  const [versions, setVersions] = useState<VersionItem[]>([])
  const [restoring, setRestoring] = useState(false)
  const [newComment, setNewComment] = useState('')
  const [sending, setSending] = useState(false)
  const [editOpen, setEditOpen] = useState(false)
  const [editBusy, setEditBusy] = useState(false)
  const [edit, setEdit] = useState({ type: 'skill', name: '', summary: '', content: '', tags: '', external_url: '' })

  const loadComments = (id: number) => {
    api.get<never, CommentItem[]>(`/resources/${id}/comments`).then(setComments).catch(() => {})
    api.get<never, VersionItem[]>(`/resources/${id}/versions`).then(setVersions).catch(() => {})
  }

  useEffect(() => {
    api.get<never, Resource>(`/resources/${id}`).then((d) => {
      setR(d)
      loadComments(d.id)
    }).catch((e) => toast('error', (e as Error).message))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  // 从市场卡片「安装到客户端」回退进来时，滚动定位到安装面板
  useEffect(() => {
    if (r && params.get('install') === '1') {
      const t = window.setTimeout(() => {
        document.getElementById('install')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      }, 350)
      return () => window.clearTimeout(t)
    }
  }, [r, params])

  // Esc 关闭编辑弹窗（与 ConfirmDialog / Layout 浮层同一交互约定）
  useEffect(() => {
    if (!editOpen) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setEditOpen(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [editOpen])

  const submitComment = async () => {
    const content = newComment.trim()
    if (!content || !r) return
    setSending(true)
    try {
      const c = await api.post<never, CommentItem>(`/resources/${r.id}/comments`, { content })
      setComments((list) => [...list, c])
      setNewComment('')
    } catch (e) {
      toast('error', (e as Error).message)
    } finally {
      setSending(false)
    }
  }

  const download = () => {
    const token = localStorage.getItem('aiweb_token')
    fetch(`/api/resources/${id}/download`, { headers: { Authorization: `Bearer ${token}` } })
      .then(async (resp) => {
        if (!resp.ok) throw new Error('下载失败')
        const blob = await resp.blob()
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = r?.file_name || 'download'
        a.click()
        URL.revokeObjectURL(url)
        setR((p) => (p ? { ...p, downloads: p.downloads + 1 } : p))
      })
      .catch((e) => toast('error', e.message))
  }

  const del = async () => {
    try {
      await api.delete(`/resources/${id}`)
      toast('success', '已删除')
      nav('/resources')
    } catch (e) {
      toast('error', (e as Error).message)
    }
  }

  if (!r) {
    return (
      <div className="space-y-4" data-testid="detail-skeleton">
        <div className="h-5 w-28 animate-pulse rounded-lg bg-gray-200/70" />
        <div className="rounded-bento border border-gray-100 bg-white p-6 shadow-bento">
          <div className="flex items-center gap-2">
            <div className="h-5 w-16 animate-pulse rounded-full bg-gray-200/70" />
            <div className="h-5 w-16 animate-pulse rounded-full bg-gray-200/70" />
          </div>
          <div className="mt-3 h-7 w-2/3 animate-pulse rounded-lg bg-gray-200/70" />
          <div className="mt-2 h-4 w-1/2 animate-pulse rounded bg-gray-100" />
          <div className="mt-4 h-3 w-40 animate-pulse rounded bg-gray-100" />
        </div>
        <div className="rounded-bento border border-gray-100 bg-white p-6 shadow-bento">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="mb-3 h-4 animate-pulse rounded bg-gray-100" style={{ width: `${90 - i * 15}%` }} />
          ))}
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <Link to="/resources" className="inline-flex items-center gap-1 text-sm text-subtle hover:text-brand-600">
        <ArrowLeft size={15} /> 返回资源库
      </Link>

      <BentoCard className="p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className={`chip ${TYPE_BADGE[r.type] ?? 'bg-gray-100 text-gray-600'}`}>{TYPE_LABEL[r.type] ?? '资源'}</span>
              {r.type === 'mcp' || r.type === 'agent' ? (
                <span className={r.verified ? 'chip-verified' : 'chip-pending'}
                  title={r.verified ? '管理员已审核' : '公开 MCP/Agent 未经管理员审核,安装前请自查清单'}>
                  {r.verified ? <><ShieldCheck size={11} className="mr-1" />已审核</> : '未审核'}
                </span>
              ) : null}
              {r.created_by === 'aihub-official' && (
                <span className="chip-info" title="AI Hub 官方内容包"><BadgeCheck size={11} className="mr-1" />官方</span>
              )}
              {r.license && <span className="chip border border-emerald-200 bg-emerald-50 text-emerald-700" title="开源许可">{r.license}{r.version ? ` · v${r.version}` : ''}</span>}
              {r.tags.map((t) => <span key={t} className="chip bg-gray-100 text-gray-600">#{t}</span>)}
            </div>
            <h1 className="mt-2 text-2xl font-bold tracking-tight">{r.name}</h1>
            <p className="mt-1 text-sm text-subtle">{r.summary}</p>
            <p className="mt-2 text-xs text-gray-400">
              {r.author || r.created_by} · {r.created_at} · {r.views} 浏览 · {r.downloads} 下载
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              className={r.liked_by_me ? 'btn bg-rose-50 text-rose-600 border border-rose-100' : 'btn-ghost'}
              onClick={async () => {
                try {
                  const d = await api.post<never, { likes: number; liked_by_me: boolean }>(`/resources/${r.id}/like`)
                  setR({ ...r, likes: d.likes, liked_by_me: d.liked_by_me })
                } catch (e) { toast('error', (e as Error).message) }
              }}
            >
              <Heart size={15} fill={r.liked_by_me ? 'currentColor' : 'none'} /> {r.likes}
            </button>
            {r.source_type === 'upload' && (
              <button className="btn-primary" onClick={download}><Download size={15} /> 下载附件</button>
            )}
            {r.external_url && (
              <a className="btn-ghost" href={r.external_url} target="_blank" rel="noreferrer">
                <ExternalLink size={15} /> 打开外链
              </a>
            )}
            <BookmarkButton targetType="resource" targetId={r.id}
              bookmarked={!!r.bookmarked_by_me}
              onToggle={(b) => setR({ ...r, bookmarked_by_me: b })} withText />
            <button className="btn-ghost" title="复制本页内网链接"
              onClick={async () => {
                try {
                  await copyText(location.href)
                  toast('success', '链接已复制，可发给同事')
                } catch { toast('error', '复制失败，请手动选取') }
              }}>
              <Share2 size={15} /> 分享
            </button>
            {(me?.role === 'admin' || me?.username === r.created_by) && (
              <>
                <button className="btn-ghost" onClick={() => {
                  setEdit({ type: r.type, name: r.name, summary: r.summary, content: r.content,
                    tags: r.tags.join(','), external_url: r.external_url || '' })
                  setEditOpen(true)
                }}><Pencil size={15} /> 编辑</button>
                <button className="btn-danger" onClick={() => setConfirmDel(true)}><Trash2 size={15} /> 删除</button>
              </>
            )}
          </div>
        </div>
      </BentoCard>

      {['mcp', 'agent', 'skill'].includes(r.type) && (
        <InstallPanel resourceId={r.id} rtype={r.type} rname={r.name} rversion={r.version}
          highlight={params.get('install') === '1'} />
      )}

      {me?.role === 'admin' && (r.type === 'mcp' || r.type === 'agent') && r.visibility !== 'private' && (
        <BentoCard className="p-4" delay={0.09}>
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-ink">治理:清单审核</span>
            <VerifyToggle id={r.id} verified={!!r.verified} />
          </div>
        </BentoCard>
      )}

      {r.content && (
        <BentoCard className="p-6" delay={0.08}>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-bold">详细介绍</h2>
            <div className="flex gap-2">
              <button className="btn-ghost !py-1.5 text-xs" title="下载安装包(zip):含清单文件与全客户端安装指南"
                onClick={async () => {
                  const token = localStorage.getItem('aiweb_token')
                  try {
                    const resp = await fetch(`/api/resources/${r.id}/download-bundle`, { headers: { Authorization: `Bearer ${token}` } })
                    if (!resp.ok) throw new Error('下载失败')
                    const blob = await resp.blob()
                    const url = URL.createObjectURL(blob)
                    const a = document.createElement('a')
                    a.href = url
                    a.download = `${r.type}-${r.name}.zip`
                    a.click()
                    URL.revokeObjectURL(url)
                    toast('success', '安装包已下载')
                  } catch (e) { toast('error', (e as Error).message) }
                }}>
                <Package size={13} /> 安装包
              </button>
              <button className="btn-ghost !py-1.5 text-xs" title="生成符合 Agent Skills 标准的 SKILL.md，放进 ~/.agents/skills/ 即可用"
                onClick={() => {
                  const fm = [
                    '---',
                    `name: ${r.name}`,
                    `description: ${r.summary || r.name}`,
                    r.license ? `license: ${r.license}` : 'license: MIT',
                    r.version ? `version: ${r.version}` : 'version: 1.0.0',
                    r.tags.length ? `tags: [${r.tags.join(', ')}]` : '',
                    '---',
                    '',
                  ].filter(Boolean).join(String.fromCharCode(10))
                  downloadText(`SKILL-${r.name}.md`, fm + String.fromCharCode(10) + r.content)
                  toast('success', 'SKILL.md 已下载')
                }}>
                <Download size={13} /> SKILL.md
              </button>
              <button className="btn-ghost !py-1.5 text-xs"
                onClick={async () => {
                  try {
                    await copyText(`请帮我从公司内网 AI Hub 安装/使用「${r.name}」，先告诉我它解决什么问题、怎么用。`)
                    toast('success', '安装指令已复制，粘贴给 AI 即可')
                  } catch { toast('error', '复制失败') }
                }}>
                <Copy size={13} /> 复制安装指令
              </button>
              <button className="btn-ghost !py-1.5 text-xs"
                onClick={() => {
                  const st = useAssistant.getState()
                  st.setOpen(true)
                  window.setTimeout(() => st.send(`请帮我从公司内网 AI Hub 安装/使用「${r.name}」，先告诉我它解决什么问题、怎么用。`), 60)
                }}>
                <Bot size={13} /> 问 AI 助手
              </button>
            </div>
          </div>
          <MarkdownView text={r.content} />
        </BentoCard>
      )}

      {(me?.role === 'admin' || me?.username === r.created_by) && versions.length > 0 && (
        <BentoCard className="p-5" delay={0.14}>
          <h2 className="mb-1 flex items-center gap-1.5 text-sm font-bold">
            <History size={15} className="text-violet-500" /> 历史版本 <span className="text-xs text-gray-400">({versions.length})</span>
          </h2>
          <p className="mb-3 text-xs text-subtle">每次更新前的自动快照，可一键回滚；回滚前当前内容也会被快照</p>
          <div className="space-y-1.5">
            {versions.map((v) => (
              <div key={v.id} className="flex items-center gap-2.5 rounded-xl bg-gray-50 px-3 py-2 dark:bg-white/5">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{v.name}</p>
                  <p className="truncate text-[11px] text-gray-400">{v.summary || '（无简介）'}</p>
                  <p className="text-[11px] text-gray-400">{v.updated_by} · {v.created_at}</p>
                </div>
                <button className="btn-ghost shrink-0 !px-2.5 !py-1 text-xs" disabled={restoring}
                  onClick={async () => {
                    if (!window.confirm(`回滚到 ${v.created_at} 的版本？当前内容会先被快照。`)) return
                    setRestoring(true)
                    try {
                      await api.post(`/resources/${r.id}/restore/${v.id}`)
                      toast('success', '已回滚，页面即将刷新')
                      window.setTimeout(() => window.location.reload(), 600)
                    } catch (e) { toast('error', (e as Error).message) } finally { setRestoring(false) }
                  }}>回滚</button>
              </div>
            ))}
          </div>
        </BentoCard>
      )}

      <BentoCard className="p-5" delay={0.12}>
        <h2 className="mb-3 text-sm font-bold">关联 Notes 链接</h2>
        <p className="mb-3 text-xs text-subtle">该资源相关的 Notes 工作记录，粘贴链接自动解析，点击即可唤起 Notes 客户端</p>
        <NotesLinkCard onSaved={() => toast('success', '链接已入库')} />
      </BentoCard>

      <BentoCard className="p-5" delay={0.16}>
        <h2 className="mb-3 flex items-center gap-1.5 text-sm font-bold">
          <MessageSquare size={15} className="text-brand-500" /> 讨论 <span className="text-xs text-gray-400">({comments.length})</span>
        </h2>
        <div className="space-y-2">
          {comments.map((c) => (
            <div key={c.id} className="group flex items-start gap-2.5 rounded-xl bg-gray-50 px-3.5 py-2.5">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-brand-100 text-xs font-bold text-brand-700">
                {(c.created_by || 'U').slice(0, 1).toUpperCase()}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-xs text-subtle">
                  <b className="text-ink">{c.created_by}</b> · {c.created_at}
                </p>
                <p className="mt-0.5 whitespace-pre-wrap text-sm leading-6">{c.content}</p>
              </div>
              <button className="hidden shrink-0 rounded-lg p-1 text-red-400 hover:bg-red-50 group-hover:block"
                onClick={async () => {
                  try {
                    await api.delete(`/resources/comments/${c.id}`)
                    setComments((list) => list.filter((x) => x.id !== c.id))
                  } catch (e) { toast('error', (e as Error).message) }
                }}><Trash2 size={13} /></button>
            </div>
          ))}
          {comments.length === 0 && <p className="pb-1 text-xs text-gray-400">还没有讨论，说说你的使用心得或问题吧</p>}
        </div>
        <div className="mt-3 flex gap-2">
          <input className="input flex-1" placeholder="写下你的评论，回车发送…" value={newComment}
            onChange={(e) => setNewComment(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && !e.shiftKey && submitComment()} />
          <button className="btn-primary shrink-0" onClick={submitComment} disabled={sending || !newComment.trim()}>
            {sending ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}
          </button>
        </div>
      </BentoCard>

      {/* 编辑弹窗 */}
      {editOpen && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-ink/30 p-4 backdrop-blur-sm" onClick={() => setEditOpen(false)}>
          <div className="max-h-[88vh] w-full max-w-lg overflow-y-auto glass-modal lg-edge rounded-bento2 p-6"
            role="dialog" aria-modal="true" aria-label="编辑资源"
            onClick={(e) => e.stopPropagation()}>
            <h2 className="mb-4 text-lg font-bold">编辑资源</h2>
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <select className="input cursor-pointer" value={edit.type}
                  onChange={(e) => setEdit({ ...edit, type: e.target.value })}>
                  <option value="skill">Skill</option>
                  <option value="tool">小工具</option>
                  <option value="plugin">插件</option>
                </select>
                <input className="input" placeholder="名称" value={edit.name}
                  onChange={(e) => setEdit({ ...edit, name: e.target.value })} />
              </div>
              <input className="input" placeholder="一句话简介" value={edit.summary}
                onChange={(e) => setEdit({ ...edit, summary: e.target.value })} />
              <textarea className="input min-h-[130px]" placeholder="详细介绍（Markdown）" value={edit.content}
                onChange={(e) => setEdit({ ...edit, content: e.target.value })} />
              <input className="input" placeholder="标签，逗号分隔" value={edit.tags}
                onChange={(e) => setEdit({ ...edit, tags: e.target.value })} />
              <input className="input" placeholder="外链地址" value={edit.external_url}
                onChange={(e) => setEdit({ ...edit, external_url: e.target.value })} />
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button className="btn-ghost" onClick={() => setEditOpen(false)}>取消</button>
              <button className="btn-primary" disabled={editBusy}
                onClick={async () => {
                  setEditBusy(true)
                  try {
                    const d = await api.put<never, Resource>(`/resources/${r!.id}`, {
                      type: edit.type, name: edit.name, summary: edit.summary, content: edit.content,
                      tags: edit.tags.split(/[,，]/).map((t) => t.trim()).filter(Boolean),
                      author: r!.author, source_type: r!.source_type, external_url: edit.external_url || null,
                    })
                    setR({ ...r!, ...d })
                    setEditOpen(false)
                    toast('success', '已保存')
                  } catch (e) {
                    toast('error', (e as Error).message)
                  } finally {
                    setEditBusy(false)
                  }
                }}>
                {editBusy && <Loader2 size={15} className="animate-spin" />} 保存
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmDel} danger
        title="删除资源"
        message={`确定删除「${r.name}」吗？附件也会一并删除，不可恢复。`}
        onConfirm={() => { setConfirmDel(false); del() }}
        onCancel={() => setConfirmDel(false)}
      />
    </div>
  )
}

function VerifyToggle({ id, verified }: { id: number; verified: boolean }) {
  const toast = useToast()
  const [v, setV] = useState(verified)
  const [busy, setBusy] = useState(false)
  return (
    <button className={`btn !py-1.5 text-xs ${v ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-amber-50 text-amber-700 border border-amber-200'}`}
      disabled={busy}
      onClick={async () => {
        setBusy(true)
        try {
          const d = await api.post<never, { verified: boolean }>(`/admin/verify/${id}`, { verified: !v })
          setV(d.verified)
          toast('success', d.verified ? '已标记为已审核' : '已撤销审核')
        } catch (e) { toast('error', (e as Error).message) } finally { setBusy(false) }
      }}>
      {v ? '✓ 已审核(点击撤销)' : '⚠ 未审核(点击通过)'}
    </button>
  )
}
