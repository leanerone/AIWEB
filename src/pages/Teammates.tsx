import { Bot, Plus, Play, Pause, RefreshCw, Loader2, ExternalLink, GitBranch, Activity, TrendingUp } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../services/api'
import { BentoCard } from '../components/BentoCard'
import { EmptyState } from '../components/ui/EmptyState'
import { useToast } from '../components/ui/Toast'
import type { TeammateCard, TeammateDashboardData, TeammateTypeMeta } from '../types'

export function Teammates() {
  const toast = useToast()
  const [data, setData] = useState<TeammateDashboardData | null>(null)
  const [loading, setLoading] = useState(true)
  const [creating, setCreating] = useState(false)
  const [newName, setNewName] = useState('')
  const [newType, setNewType] = useState('')
  const [newDesc, setNewDesc] = useState('')

  const load = () => {
    setLoading(true)
    api.get<never, TeammateDashboardData>('/teammates/dashboard')
      .then(setData)
      .catch((e) => toast('error', e.message))
      .finally(() => setLoading(false))
  }

  useEffect(() => { load() }, [])

  const handleCreate = async () => {
    if (!newName.trim() || !newType) {
      toast('error', '请填写队友名称并选择类型')
      return
    }
    try {
      await api.post('/teammates', { name: newName.trim(), type: newType, description: newDesc.trim() })
      toast('success', '队友已创建')
      setCreating(false); setNewName(''); setNewType(''); setNewDesc('')
      load()
    } catch (e) { toast('error', (e as Error).message) }
  }

  const toggleStatus = async (t: TeammateCard) => {
    const next = t.status === 'active' ? 'paused' : 'active'
    try {
      await api.put(`/teammates/${t.id}`, { status: next })
      toast('success', next === 'active' ? '已激活' : '已暂停')
      load()
    } catch (e) { toast('error', (e as Error).message) }
  }

  const manualRun = async (t: TeammateCard) => {
    try {
      const d = await api.post<never, { output_summary: string; status: string; id: number }>(
        `/teammates/${t.id}/run`, {})
      toast(d.status === 'done' ? 'success' : 'info',
        d.status === 'done' ? `✅ ${d.output_summary || '执行完成'}` :
          d.status === 'failed' ? '❌ 执行失败，请查看详情' : '执行中…')
      load()
    } catch (e) { toast('error', (e as Error).message) }
  }

  return (
    <div className="space-y-8 pb-4">
      {/* ═══ Hero 区 ═══ */}
      <section>
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">AI 队友工作台</h1>
            <p className="mt-1 text-sm text-subtle">
              自动化协作伙伴：PMO / 代码研发 / PR 审查 / 安全扫描 · 对接微软 Azure DevOps
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={load} className="chip border px-3 py-1.5 text-xs hover:border-brand-300">
              <RefreshCw size={12} className="mr-1" /> 刷新
            </button>
            <button onClick={() => setCreating(true)} className="btn-primary text-sm">
              <Plus size={14} /> 添加 AI 队友
            </button>
          </div>
        </div>

        {/* 统计卡 */}
        {data && (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              { label: '队友总数', v: data.stats.teammates_total, icon: Bot },
              { label: '活跃中', v: data.stats.teammates_active, icon: Activity },
              { label: '关联仓库', v: data.stats.repos_count, icon: GitBranch },
              { label: '本周完成', v: data.stats.tasks_done_week, icon: TrendingUp },
            ].map(({ label, v, icon: Icon }) => (
              <BentoCard key={label} className="flex items-center gap-3 p-4">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-100 text-brand-600">
                  <Icon size={18} />
                </span>
                <div>
                  <div className="text-2xl font-bold tabular-nums text-ink">{v}</div>
                  <div className="text-xs text-subtle">{label}</div>
                </div>
              </BentoCard>
            ))}
          </div>
        )}
      </section>

      {/* ═══ 队友卡网格 ═══ */}
      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-bold tracking-tight text-ink">空间概览</h2>
        </div>

        {loading ? (
          <div className="flex justify-center py-20"><Loader2 size={28} className="animate-spin text-brand-400" /></div>
        ) : !data || data.teammates.length === 0 ? (
          <BentoCard>
            <EmptyState icon={Bot} title="还没有 AI 队友"
              hint="添加第一个队友，让 AI 帮你自动审查 PR、扫描漏洞、分析项目进度"
              action={<button className="btn-primary text-xs" onClick={() => setCreating(true)}>
                <Plus size={13} /> 添加队友
              </button>} />
          </BentoCard>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {data.teammates.map((t) => (
              <TeammateCardView key={t.id} t={t} onRun={() => manualRun(t)} onToggle={() => toggleStatus(t)} />
            ))}
          </div>
        )}
      </section>

      {/* ═══ DevOps 配置提示 ═══ */}
      {data && data.teammates.length > 0 && data.stats.repos_count === 0 && (
        <section className="rounded-bento border border-brand-100 bg-brand-50/50 p-4">
          <p className="text-sm font-medium text-brand-700">💡 还没有关联仓库</p>
          <p className="mt-1 text-xs text-brand-600">
            进入每个队友的详情页 →「关联仓库」添加 Azure DevOps 的项目/仓库。
            后端需在 <code className="rounded bg-white px-1.5">backend/.env</code> 配置
            <code className="rounded bg-white px-1.5">AZURE_DEVOPS_ORG</code> 和
            <code className="rounded bg-white px-1.5">AZURE_DEVOPS_PAT</code>。
          </p>
        </section>
      )}

      {/* ═══ 新建队友弹窗 ═══ */}
      {creating && data && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4">
          <BentoCard className="w-full max-w-md space-y-4 p-6">
            <h3 className="text-base font-bold text-ink">添加 AI 队友</h3>

            <div>
              <label className="mb-1 block text-xs font-medium text-subtle">队友类型</label>
              <div className="grid grid-cols-2 gap-2">
                {(data.available_types as TeammateTypeMeta[]).map((at) => (
                  <button key={at.key} onClick={() => setNewType(at.key)}
                    className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-left text-sm transition ${
                      newType === at.key ? 'border-brand-400 bg-brand-50 text-ink' : 'border-gray-200 text-subtle hover:border-brand-200'
                    }`}>
                    <span className="text-lg">{at.emoji}</span>
                    <span className="font-medium">{at.label}</span>
                  </button>
                ))}
              </div>
              {newType && (
                <p className="mt-2 text-xs text-subtle">
                  {data.available_types.find((x) => x.key === newType)?.desc}
                </p>
              )}
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-subtle">名称</label>
              <input className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm outline-none focus:border-brand-400"
                placeholder="如：EAP PR 审查队友" value={newName}
                onChange={(e) => setNewName(e.target.value)} />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-subtle">描述（可选）</label>
              <textarea className="h-20 w-full resize-none rounded-xl border border-gray-200 px-3 py-2 text-sm outline-none focus:border-brand-400"
                placeholder="这个队友要帮你做什么？" value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)} />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button className="btn-ghost text-xs" onClick={() => { setCreating(false); setNewName(''); setNewType('') }}>取消</button>
              <button className="btn-primary text-xs" onClick={handleCreate}>创建</button>
            </div>
          </BentoCard>
        </div>
      )}
    </div>
  )
}

/** 单个队友卡片 */
function TeammateCardView({ t, onRun, onToggle }: {
  t: TeammateCard; onRun: () => void; onToggle: () => void
}) {
  const active = t.status === 'active'
  return (
    <BentoCard className="group relative p-5 transition hover:shadow-bentoHover">
      {/* 状态徽标 */}
      <div className={`absolute right-4 top-4 flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium ${
        active ? 'bg-emerald-50 text-emerald-600' : 'bg-gray-100 text-gray-400'
      }`}>
        <span className={`h-1.5 w-1.5 rounded-full ${active ? 'bg-emerald-500' : 'bg-gray-300'}`} />
        {active ? '空闲中' : '已暂停'}
      </div>

      {/* 头像 + 名称 */}
      <Link to={`/teammates/${t.id}`} className="block">
        <div className="flex items-center gap-3">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl text-2xl shadow-bento"
            style={{ backgroundImage: 'var(--brand-grad)' }}>
            {t.avatar_emoji}
          </span>
          <div className="min-w-0">
            <h3 className="truncate text-sm font-bold text-ink group-hover:text-brand-600">{t.name}</h3>
            <p className="truncate text-xs text-subtle">{t.type_label}</p>
          </div>
        </div>

        <p className="mt-3 line-clamp-2 text-xs leading-5 text-subtle">
          {t.description || t.type_desc}
        </p>
      </Link>

      {/* 统计 */}
      <div className="mt-4 grid grid-cols-3 gap-1 rounded-xl bg-gray-50 p-2 text-center">
        <div>
          <div className="text-sm font-bold text-brand-600">{t.repos_count}</div>
          <div className="text-[10px] text-subtle">关联仓库</div>
        </div>
        <div>
          <div className="text-sm font-bold text-brand-600">{t.tasks_done}</div>
          <div className="text-[10px] text-subtle">已完成</div>
        </div>
        <div>
          <div className="text-sm font-bold text-brand-600">{t.tasks_total}</div>
          <div className="text-[10px] text-subtle">总任务</div>
        </div>
      </div>

      {/* 最近一条任务摘要 */}
      {t.last_task_summary && (
        <div className="mt-3 rounded-xl border border-gray-100 px-3 py-2">
          <p className="truncate text-[11px] text-gray-400">最近一次</p>
          <p className="truncate text-xs text-subtle">{t.last_task_summary}</p>
        </div>
      )}

      {/* 操作 */}
      <div className="mt-4 flex gap-2">
        <button onClick={onRun} disabled={!active}
          className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-brand-600 px-3 py-2 text-xs font-medium text-white transition hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-50">
          <Play size={12} /> 立即执行
        </button>
        <button onClick={onToggle}
          className={`rounded-xl border px-3 py-2 text-xs transition ${
            active ? 'border-gray-200 text-subtle hover:border-amber-300 hover:text-amber-600'
                   : 'border-gray-200 text-subtle hover:border-emerald-300 hover:text-emerald-600'
          }`}>
          {active ? <Pause size={12} /> : <Play size={12} />}
        </button>
        <Link to={`/teammates/${t.id}`}
          className="rounded-xl border border-gray-200 px-3 py-2 text-subtle hover:border-brand-300 hover:text-brand-600">
          <ExternalLink size={12} />
        </Link>
      </div>
    </BentoCard>
  )
}
