import { ArrowLeft, Play, Pause, PlayCircle, RefreshCw, Loader2, Trash2, Plus, GitBranch, Clock, AlertTriangle, CheckCircle, XCircle, ChevronDown, ChevronUp } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api } from '../services/api'
import { BentoCard } from '../components/BentoCard'
import { MarkdownView } from '../components/MarkdownView'
import { EmptyState } from '../components/ui/EmptyState'
import { useToast } from '../components/ui/Toast'
import type { TeammateCard, TeammateRepoItem, TeammateRuleItem, TeammateTaskItem } from '../types'

interface TeammateDetailResp extends TeammateCard {
  repos: TeammateRepoItem[]
  rules: TeammateRuleItem[]
}

export function TeammateDetail() {
  const { id } = useParams()
  const nav = useNavigate()
  const toast = useToast()
  const [teammate, setTeammate] = useState<TeammateDetailResp | null>(null)
  const [tasks, setTasks] = useState<TeammateTaskItem[]>([])
  const [expandedTaskId, setExpandedTaskId] = useState<number | null>(null)
  const [running, setRunning] = useState(false)
  const [showAddRepo, setShowAddRepo] = useState(false)
  const [showAddRule, setShowAddRule] = useState(false)
  const [repoForm, setRepoForm] = useState({ project_name: '', repo_name: '', repo_url: '' })
  const [ruleForm, setRuleForm] = useState({ rule_key: '', rule_label: '', config: {} })

  const load = () => {
    if (!id) return
    api.get<never, TeammateDetailResp>(`/teammates/${id}`)
      .then(setTeammate).catch((e) => toast('error', e.message))
    api.get<never, TeammateTaskItem[]>(`/teammates/${id}/tasks?limit=30`)
      .then(setTasks).catch(() => {})
  }

  useEffect(() => { load() }, [id])

  const runNow = async () => {
    if (!id) return
    setRunning(true)
    try {
      const d = await api.post<never, TeammateTaskItem>(`/teammates/${id}/run`, {})
      toast(d.status === 'done' ? 'success' : d.status === 'failed' ? 'error' : 'info',
        d.status === 'done' ? '✅ 执行完成' : d.status === 'failed' ? `❌ ${d.error_message || '执行失败'}` : '执行中')
      load()
    } catch (e) { toast('error', (e as Error).message) }
    finally { setRunning(false) }
  }

  const togglePause = async () => {
    if (!teammate) return
    const next = teammate.status === 'active' ? 'paused' : 'active'
    try {
      await api.put(`/teammates/${teammate.id}`, { status: next })
      toast('success', next === 'active' ? '已激活' : '已暂停')
      load()
    } catch (e) { toast('error', (e as Error).message) }
  }

  const addRepo = async () => {
    if (!id) return
    if (!repoForm.project_name.trim() || !repoForm.repo_name.trim()) {
      toast('error', '请填写项目名和仓库名'); return
    }
    try {
      await api.post(`/teammates/${id}/repos`, repoForm)
      toast('success', '仓库已关联')
      setShowAddRepo(false); setRepoForm({ project_name: '', repo_name: '', repo_url: '' })
      load()
    } catch (e) { toast('error', (e as Error).message) }
  }

  const removeRepo = async (rid: number) => {
    if (!id) return
    try {
      await api.delete(`/teammates/${id}/repos/${rid}`)
      toast('success', '已移除')
      load()
    } catch (e) { toast('error', (e as Error).message) }
  }

  const addRule = async () => {
    if (!id) return
    if (!ruleForm.rule_key.trim()) { toast('error', '请填写规则 Key'); return }
    try {
      await api.post(`/teammates/${id}/rules`, { ...ruleForm, enabled: true })
      toast('success', '规则已添加')
      setShowAddRule(false); setRuleForm({ rule_key: '', rule_label: '', config: {} })
      load()
    } catch (e) { toast('error', (e as Error).message) }
  }

  const toggleRule = async (r: TeammateRuleItem) => {
    if (!id) return
    try {
      await api.put(`/teammates/${id}/rules/${r.id}`, { ...r, enabled: !r.enabled })
      load()
    } catch (e) { toast('error', (e as Error).message) }
  }

  const deleteTeammate = async () => {
    if (!teammate) return
    if (!confirm(`确定要删除 AI 队友「${teammate.name}」吗？关联的仓库/规则/任务记录一并清除。`)) return
    try {
      await api.delete(`/teammates/${teammate.id}`)
      toast('success', '已删除')
      nav('/teammates')
    } catch (e) { toast('error', (e as Error).message) }
  }

  if (!teammate) {
    return <div className="flex justify-center py-20"><Loader2 size={28} className="animate-spin text-brand-400" /></div>
  }

  const active = teammate.status === 'active'

  return (
    <div className="space-y-6 pb-4">
      {/* 返回按钮 */}
      <Link to="/teammates" className="inline-flex items-center gap-1 text-sm text-subtle hover:text-brand-600">
        <ArrowLeft size={14} /> 返回工作台
      </Link>

      {/* 头部信息 */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <BentoCard className="lg:col-span-2 flex items-start gap-5 p-6">
          <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl text-3xl shadow-bento"
            style={{ backgroundImage: 'var(--brand-grad)' }}>
            {teammate.avatar_emoji}
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-bold text-ink">{teammate.name}</h1>
              <span className="rounded-full bg-brand-100 px-2 py-0.5 text-[10px] font-medium text-brand-700">
                {teammate.type_label}
              </span>
              <span className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                active ? 'bg-emerald-50 text-emerald-600' : 'bg-gray-100 text-gray-400'
              }`}>{active ? '空闲中' : '已暂停'}</span>
            </div>
            <p className="mt-2 text-sm leading-6 text-subtle">
              {teammate.description || teammate.type_desc}
            </p>

            <div className="mt-4 flex flex-wrap gap-2">
              <button onClick={runNow} disabled={running || !active}
                className="btn-primary text-sm disabled:opacity-50">
                {running ? <Loader2 size={13} className="animate-spin" /> : <PlayCircle size={13} />}
                {running ? '执行中…' : '立即执行一次'}
              </button>
              <button onClick={togglePause} className="btn-ghost text-sm">
                {active ? <Pause size={13} /> : <Play size={13} />}
                {active ? '暂停' : '激活'}
              </button>
              <button onClick={() => setShowAddRepo(true)} className="btn-ghost text-sm">
                <GitBranch size={13} /> 关联仓库
              </button>
              <button onClick={deleteTeammate}
                className="ml-auto rounded-xl border border-red-100 px-3 py-1.5 text-xs text-red-500 hover:bg-red-50">
                <Trash2 size={12} /> 删除
              </button>
            </div>
          </div>
        </BentoCard>

        {/* 统计 */}
        <BentoCard className="space-y-3 p-5">
          <h3 className="flex items-center gap-1.5 text-sm font-bold text-ink">
            <Clock size={13} className="text-brand-500" /> 使用统计
          </h3>
          {[
            { label: '关联仓库', v: teammate.repos_count },
            { label: '已完成任务', v: teammate.tasks_done },
            { label: '总任务数', v: teammate.tasks_total },
          ].map((s) => (
            <div key={s.label} className="flex items-baseline justify-between border-b border-gray-100 pb-2 last:border-b-0">
              <span className="text-xs text-subtle">{s.label}</span>
              <span className="text-lg font-bold tabular-nums text-brand-600">{s.v}</span>
            </div>
          ))}
        </BentoCard>
      </section>

      {/* 关联仓库 */}
      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-bold text-ink">关联仓库</h2>
          <button onClick={() => setShowAddRepo(true)} className="chip border px-3 py-1.5 text-xs hover:border-brand-300">
            <Plus size={12} className="mr-1" /> 添加仓库
          </button>
        </div>
        {teammate.repos.length === 0 ? (
          <BentoCard className="p-5">
            <EmptyState icon={GitBranch} title="还没有关联仓库"
              hint="添加 Azure DevOps 项目/仓库，队友才能从中拉取 PR / Work Item / 依赖"
              action={<button className="btn-primary text-xs" onClick={() => setShowAddRepo(true)}>
                <Plus size={12} /> 添加仓库
              </button>} />
          </BentoCard>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {teammate.repos.map((r) => (
              <BentoCard key={r.id} className="flex items-center gap-3 p-4">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-100 text-brand-600">
                  <GitBranch size={16} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-ink">{r.project_name} / {r.repo_name}</p>
                  {r.repo_url && (
                    <a href={r.repo_url} target="_blank" rel="noreferrer"
                      className="truncate text-xs text-subtle hover:text-brand-600">
                      {r.repo_url}
                    </a>
                  )}
                </div>
                <button onClick={() => removeRepo(r.id)}
                  className="rounded-lg border border-gray-100 p-1.5 text-gray-400 hover:border-red-200 hover:text-red-500">
                  <Trash2 size={12} />
                </button>
              </BentoCard>
            ))}
          </div>
        )}
      </section>

      {/* 规则配置 */}
      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-bold text-ink">规则配置</h2>
          <button onClick={() => setShowAddRule(true)} className="chip border px-3 py-1.5 text-xs hover:border-brand-300">
            <Plus size={12} className="mr-1" /> 添加规则
          </button>
        </div>
        <BentoCard className="p-5">
          {teammate.rules.length === 0 ? (
            <p className="py-4 text-center text-xs text-subtle">暂无规则，队友按默认行为运行。可添加规则微调。</p>
          ) : (
            <div className="divide-y divide-gray-100">
              {teammate.rules.map((r) => (
                <div key={r.id} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
                  <label className="flex items-center gap-2">
                    <input type="checkbox" checked={r.enabled} onChange={() => toggleRule(r)}
                      className="h-4 w-4 rounded accent-brand-600" />
                  </label>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-ink">
                      {r.rule_label || r.rule_key}
                    </p>
                    {Object.keys(r.config).length > 0 && (
                      <p className="truncate text-xs text-subtle">
                        {JSON.stringify(r.config)}
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </BentoCard>
      </section>

      {/* 任务历史 */}
      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-bold text-ink">任务历史</h2>
          <button onClick={load} className="chip border px-3 py-1.5 text-xs hover:border-brand-300">
            <RefreshCw size={12} className="mr-1" /> 刷新
          </button>
        </div>
        {tasks.length === 0 ? (
          <BentoCard className="p-5">
            <EmptyState icon={Clock} title="暂无执行记录"
              hint="点击「立即执行一次」让队友跑起来" />
          </BentoCard>
        ) : (
          <div className="space-y-3">
            {tasks.map((task) => (
              <TaskRow key={task.id} task={task}
                expanded={expandedTaskId === task.id}
                onToggle={() => setExpandedTaskId(expandedTaskId === task.id ? null : task.id)} />
            ))}
          </div>
        )}
      </section>

      {/* ═══ 添加仓库弹窗 ═══ */}
      {showAddRepo && (
        <Modal title="关联 Azure DevOps 仓库" onClose={() => setShowAddRepo(false)}>
          <div className="space-y-3">
            <Field label="项目名 (Project)">
              <input className="inp" placeholder="如：EAP-Framework" value={repoForm.project_name}
                onChange={(e) => setRepoForm({ ...repoForm, project_name: e.target.value })} />
            </Field>
            <Field label="仓库名 (Repo)">
              <input className="inp" placeholder="如：eap-services" value={repoForm.repo_name}
                onChange={(e) => setRepoForm({ ...repoForm, repo_name: e.target.value })} />
            </Field>
            <Field label="仓库 URL（可选，用于跳转）">
              <input className="inp" placeholder="https://dev.azure.com/org/project/_git/repo" value={repoForm.repo_url}
                onChange={(e) => setRepoForm({ ...repoForm, repo_url: e.target.value })} />
            </Field>
            <div className="flex justify-end gap-2 pt-2">
              <button className="btn-ghost text-xs" onClick={() => setShowAddRepo(false)}>取消</button>
              <button className="btn-primary text-xs" onClick={addRepo}>保存</button>
            </div>
          </div>
        </Modal>
      )}

      {/* ═══ 添加规则弹窗 ═══ */}
      {showAddRule && (
        <Modal title="添加规则" onClose={() => setShowAddRule(false)}>
          <div className="space-y-3">
            <Field label="规则 Key">
              <input className="inp" placeholder="如：review_mode" value={ruleForm.rule_key}
                onChange={(e) => setRuleForm({ ...ruleForm, rule_key: e.target.value })} />
            </Field>
            <Field label="显示标签">
              <input className="inp" placeholder="如：审查模式" value={ruleForm.rule_label}
                onChange={(e) => setRuleForm({ ...ruleForm, rule_label: e.target.value })} />
            </Field>
            <div className="flex justify-end gap-2 pt-2">
              <button className="btn-ghost text-xs" onClick={() => setShowAddRule(false)}>取消</button>
              <button className="btn-primary text-xs" onClick={addRule}>添加</button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}

function TaskRow({ task, expanded, onToggle }: {
  task: TeammateTaskItem; expanded: boolean; onToggle: () => void
}) {
  const statusIcon = task.status === 'done' ? <CheckCircle size={14} className="text-emerald-500" />
    : task.status === 'failed' ? <XCircle size={14} className="text-red-500" />
    : <Loader2 size={14} className="animate-spin text-brand-500" />

  const statusText = task.status === 'done' ? '完成' : task.status === 'failed' ? '失败' : '运行中'
  const triggerLabel = task.trigger_type === 'manual' ? '手动触发'
    : task.trigger_type === 'webhook' ? 'Webhook' : '定时自动'

  return (
    <BentoCard className="p-0">
      <button onClick={onToggle} className="flex w-full items-center gap-3 px-4 py-3 text-left">
        {statusIcon}
        <span className="flex-1 truncate text-sm font-medium text-ink">
          {task.output_summary || task.input_summary || `${triggerLabel} 任务`}
        </span>
        <span className="text-[11px] text-subtle">{statusText} · {triggerLabel}</span>
        {expanded ? <ChevronUp size={14} className="text-gray-400" /> : <ChevronDown size={14} className="text-gray-400" />}
      </button>
      {expanded && (
        <div className="border-t border-gray-100 p-4">
          <div className="mb-3 flex flex-wrap gap-3 text-xs text-subtle">
            <span>开始：{task.started_at?.replace('T', ' ')}</span>
            {task.completed_at && <span>完成：{task.completed_at.replace('T', ' ')}</span>}
            <span>来源：{task.trigger_source || '-'}</span>
            {Object.keys(task.metrics || {}).length > 0 && (
              <span>指标：{JSON.stringify(task.metrics)}</span>
            )}
          </div>
          {task.error_message && (
            <div className="mb-3 flex items-start gap-2 rounded-xl border border-red-100 bg-red-50 p-3">
              <AlertTriangle size={14} className="mt-0.5 shrink-0 text-red-500" />
              <pre className="whitespace-pre-wrap break-words text-xs text-red-600">{task.error_message}</pre>
            </div>
          )}
          {task.output_detail && (
            <div className="rounded-xl bg-gray-50 p-3">
              <MarkdownView text={task.output_detail} />
            </div>
          )}
        </div>
      )}
    </BentoCard>
  )
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4" onClick={onClose}>
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-bentoHover" onClick={(e) => e.stopPropagation()}>
        <h3 className="mb-4 text-base font-bold text-ink">{title}</h3>
        {children}
      </div>
    </div>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-medium text-subtle">{label}</span>
      {children}
    </label>
  )
}
