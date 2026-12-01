import { BadgeCheck, Check, Copy, Download, Heart, Lock, ShieldCheck, Zap } from 'lucide-react'
import type { MouseEvent } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../services/api'
import { timeAgo } from '../utils/time'
import { BentoCard } from './BentoCard'
import { BookmarkButton } from './BookmarkButton'
import { useToast } from './ui/Toast'
import type { Resource } from '../types'

export const TYPE_LABEL: Record<string, string> = { skill: 'Skill', tool: '工具', plugin: '插件', mcp: 'MCP', agent: 'Agent' }
export const TYPE_META: Record<string, { dot: string; chip: string }> = {
  skill: { dot: 'bg-brand-500', chip: 'bg-brand-50 text-brand-700' },
  tool: { dot: 'bg-emerald-500', chip: 'bg-emerald-50 text-emerald-700' },
  plugin: { dot: 'bg-amber-500', chip: 'bg-amber-50 text-amber-700' },
  mcp: { dot: 'bg-sky-500', chip: 'bg-sky-50 text-sky-700' },
  agent: { dot: 'bg-violet-500', chip: 'bg-violet-50 text-violet-700' },
}

/** 官方内容包标记（seed_content 播种账号） */
export const isOfficial = (r: Resource) => r.created_by === 'aihub-official'

interface Props {
  resource: Resource
  delay?: number
  /** 复制安装指令的成功态（由父级 copiedId 控制） */
  copied?: boolean
  onCopyInstall?: (r: Resource) => void
  /** 点赞 API 成功后回调，父级同步列表状态 */
  onLike?: (r: Resource) => void
  onBookmark?: (id: number, bookmarked: boolean) => void
  onTagClick?: (tag: string) => void
  activeTag?: string
  /** 「安装到客户端」deep-link，父级负责回退导航 */
  onInstall?: (r: Resource) => void
}

/** 市场统一资源卡：类型徽章 + 官方/审核徽章 + 私有锁 + 安装数 + 一键安装 */
export function ResourceCard({ resource: r, delay = 0, copied, onCopyInstall, onLike, onBookmark, onTagClick, activeTag, onInstall }: Props) {
  const toast = useToast()
  const meta = TYPE_META[r.type] ?? TYPE_META.skill
  const needsVerify = r.type === 'mcp' || r.type === 'agent'

  const like = async (e: MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    try {
      const d = await api.post<never, { likes: number; liked_by_me: boolean }>(`/resources/${r.id}/like`)
      onLike?.({ ...r, likes: d.likes, liked_by_me: d.liked_by_me })
    } catch (err) {
      toast('error', (err as Error).message)
    }
  }

  return (
    <BentoCard delay={delay} hoverLift className="p-0">
      <div className="flex h-full flex-col p-5">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className={`chip ${meta.chip}`}>
            <span className={`mr-1.5 inline-block h-1.5 w-1.5 rounded-full ${meta.dot}`} />{TYPE_LABEL[r.type] ?? '资源'}
          </span>
          {isOfficial(r) && (
            <span className="chip-info" title="AI Hub 官方内容包"><BadgeCheck size={11} className="mr-1" />官方</span>
          )}
          {needsVerify && r.visibility !== 'private' && (
            r.verified
              ? <span className="chip-verified" title="管理员已审核"><ShieldCheck size={11} className="mr-1" />已审核</span>
              : <span className="chip-pending" title="公开 MCP/Agent 未经管理员审核，安装前请自查清单">未审核</span>
          )}
          <span className="ml-auto flex shrink-0 items-center gap-1 text-[11px] text-gray-400" title="安装 / 下载次数">
            {r.visibility === 'private' && <Lock size={12} className="text-amber-600" />}
            <Download size={12} />{r.downloads}
          </span>
        </div>

        <Link to={`/resources/${r.id}`} className="mt-3 block">
          <h3 className="truncate text-[15px] font-bold text-ink transition-colors hover:text-brand-600">{r.name}</h3>
        </Link>
        <p className="mt-1 line-clamp-2 min-h-[2.5rem] text-[13px] leading-5 text-subtle">
          {r.summary || r.content.slice(0, 60) || '（无描述）'}
        </p>

        <div className="mt-3 flex flex-wrap gap-1.5">
          {r.license && <span className="chip border border-emerald-200 bg-emerald-50 text-emerald-700" title="开源许可">{r.license}</span>}
          {r.tags.slice(0, 3).map((t) => (
            <span key={t}
              className={`chip ${onTagClick ? 'cursor-pointer' : ''} transition ${
                activeTag === t ? 'bg-brand-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-brand-50 hover:text-brand-700'
              }`}
              onClick={onTagClick ? () => onTagClick(t) : undefined}>
              #{t}
            </span>
          ))}
        </div>

        <div className="mt-4 flex items-center justify-between border-t border-gray-100 pt-3">
          <span className="min-w-0 truncate text-[11px] text-gray-400" title={r.created_at}>
            {r.created_by} · {timeAgo(r.created_at)}
          </span>
          <span className="flex shrink-0 items-center gap-1">
            {onCopyInstall && (
              <button title="复制给 AI 的安装指令" onClick={() => onCopyInstall(r)}
                className="rounded-lg p-1.5 text-subtle transition hover:bg-brand-50 hover:text-brand-600">
                {copied ? <Check size={14} className="text-emerald-500" /> : <Copy size={14} />}
              </button>
            )}
            {onBookmark && (
              <BookmarkButton targetType="resource" targetId={r.id} size={14}
                bookmarked={!!r.bookmarked_by_me} onToggle={(b) => onBookmark(r.id, b)} />
            )}
            {onLike && (
              <button onClick={like} title={r.liked_by_me ? '取消点赞' : '点赞'}
                className={`flex items-center gap-1 rounded-lg px-1.5 py-0.5 text-[11px] transition ${
                  r.liked_by_me ? 'text-rose-600' : 'text-gray-400 hover:text-rose-600'
                }`}>
                <Heart size={13} fill={r.liked_by_me ? 'currentColor' : 'none'} /> {r.likes}
              </button>
            )}
          </span>
        </div>

        {onInstall && (
          <button className="btn-primary mt-3 w-full !py-1.5 text-xs" onClick={() => onInstall(r)}>
            <Zap size={13} /> 安装到客户端
          </button>
        )}
      </div>
    </BentoCard>
  )
}
