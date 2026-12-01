import { BadgeCheck, DatabaseBackup, Loader2, Package, ShieldCheck, UserPlus, Users } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../services/api'
import { useAuth } from '../stores/auth'
import { BentoCard } from '../components/BentoCard'
import { TYPE_LABEL, TYPE_META, isOfficial } from '../components/ResourceCard'
import { EmptyState } from '../components/ui/EmptyState'
import { useToast } from '../components/ui/Toast'
import type { Resource } from '../types'

interface UserItem { id: number; username: string; display_name: string; role: string; department: string }

type GovFilter = 'all' | 'pending' | 'verified'

/** 资源治理：公开 MCP/Agent 的 verified 审核切换（完整审批队列 M2 落地） */
function ResourceGovernance() {
  const toast = useToast()
  const [items, setItems] = useState<Resource[]>([])
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState<number | null>(null)
  const [filter, setFilter] = useState<GovFilter>('all')

  const load = () => {
    Promise.all([
      api.get<never, { items: Resource[] }>('/resources?type=mcp&limit=100'),
      api.get<never, { items: Resource[] }>('/resources?type=agent&limit=100'),
    ]).then(([a, b]) => setItems([...a.items, ...b.items].filter((r) => r.visibility === 'public')))
      .catch(() => {})
      .finally(() => setLoading(false))
  }
  useEffect(() => { load() }, [])

  const toggle = async (r: Resource) => {
    setBusyId(r.id)
    try {
      const d = await api.post<never, { id: number; verified: boolean }>(`/admin/verify/${r.id}`, { verified: !r.verified })
      setItems((list) => list.map((x) => (x.id === r.id ? { ...x, verified: d.verified } : x)))
      toast('success', d.verified ? '已标记为已审核' : '已撤销审核标记')
    } catch (e) {
      toast('error', (e as Error).message)
    } finally {
      setBusyId(null)
    }
  }

  const pending = items.filter((r) => !r.verified).length
  const shown = filter === 'all' ? items : items.filter((r) => (filter === 'pending' ? !r.verified : r.verified))
  const FILTERS: { key: GovFilter; label: string; count: number }[] = [
    { key: 'all', label: '全部', count: items.length },
    { key: 'pending', label: '未审核', count: pending },
    { key: 'verified', label: '已审核', count: items.length - pending },
  ]

  return (
    <BentoCard className="h-fit p-6" delay={0.04}>
      <div className="mb-4 flex items-center gap-2">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600"><ShieldCheck size={17} /></span>
        <h2 className="text-sm font-bold">资源治理</h2>
        <span className="chip-info">管理员</span>
        {!loading && items.length > 0 && (pending > 0
          ? <span className="chip-pending ml-auto shrink-0">{pending} 待审</span>
          : <span className="chip-verified ml-auto shrink-0">全部已审</span>)}
      </div>

      {!loading && items.length > 0 && (
        <div className="mb-3 flex gap-1 rounded-xl border border-gray-100 bg-gray-50 p-1">
          {FILTERS.map((f) => (
            <button key={f.key} onClick={() => setFilter(f.key)}
              className={`flex-1 rounded-lg px-2 py-1.5 text-xs font-medium transition ${
                filter === f.key ? 'bg-brand-50 text-brand-700' : 'text-subtle hover:text-ink'}`}>
              {f.label} <span className="tabular-nums">{f.count}</span>
            </button>
          ))}
        </div>
      )}

      {loading ? (
        <div className="flex justify-center py-10"><Loader2 className="animate-spin text-brand-400" size={24} /></div>
      ) : shown.length === 0 ? (
        <EmptyState icon={Package}
          title={items.length === 0 ? '暂无公开 MCP/Agent' : '该筛选下暂无资源'}
          hint={items.length === 0 ? '上传并公开 MCP/Agent 后，这里进行审核标记' : '切换上方筛选查看其他状态'} />
      ) : (
        <div className="space-y-1.5">
          {shown.map((r) => {
            const meta = TYPE_META[r.type] ?? TYPE_META.skill
            return (
              <div key={r.id} className="flex items-center gap-2 rounded-xl bg-gray-50 px-3 py-2 text-sm">
                <span className={`chip shrink-0 ${meta.chip}`}>{TYPE_LABEL[r.type] ?? r.type}</span>
                <div className="min-w-0 flex-1">
                  <Link to={`/resources/${r.id}`} className="block truncate font-medium hover:text-brand-600">{r.name}</Link>
                  <p className="flex items-center gap-1.5 text-[11px] text-gray-400">
                    <span className="truncate">{r.created_by}</span>
                    {isOfficial(r) && <span className="chip-info shrink-0 !px-1.5 !py-0 text-[10px]">官方</span>}
                  </p>
                </div>
                {r.verified
                  ? <span className="chip-verified shrink-0">已审核</span>
                  : <span className="chip-pending shrink-0">未审核</span>}
                <button className="btn-ghost shrink-0 !px-2.5 !py-1 text-xs" disabled={busyId === r.id}
                  onClick={() => toggle(r)}>
                  {busyId === r.id ? <Loader2 size={13} className="animate-spin" /> : <BadgeCheck size={13} />}
                  {r.verified ? '撤销' : '审核'}
                </button>
              </div>
            )
          })}
        </div>
      )}
      <p className="mt-3 text-[11px] text-gray-400">审核队列（提交公开 → 自动安检 → 人工审批）在 M2 落地</p>
    </BentoCard>
  )
}

/** 成员管理（自设置页迁入：治理区统一入口） */
function MemberAdmin() {
  const me = useAuth((s) => s.user)
  const toast = useToast()
  const [users, setUsers] = useState<UserItem[]>([])
  const [form, setForm] = useState({ username: '', display_name: '', password: '', role: 'user' })
  const [busy, setBusy] = useState(false)

  const load = () => api.get<never, UserItem[]>('/auth/users').then(setUsers).catch(() => {})
  useEffect(() => { load() }, [])

  if (me?.role !== 'admin') return null

  const create = async () => {
    if (!form.username.trim() || !form.password) { toast('info', '用户名和密码必填'); return }
    setBusy(true)
    try {
      await api.post('/auth/users', form)
      toast('success', '成员已创建')
      setForm({ username: '', display_name: '', password: '', role: 'user' })
      load()
    } catch (e) {
      toast('error', (e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <BentoCard className="h-fit p-6" delay={0.1}>
      <div className="mb-4 flex items-center gap-2">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-100 text-violet-600"><Users size={17} /></span>
        <h2 className="text-sm font-bold">成员管理</h2>
        <span className="chip-info">管理员</span>
        <span className="chip ml-auto shrink-0 bg-gray-100 text-gray-600 tabular-nums">{users.length} 人</span>
      </div>
      <div className="mb-3 space-y-1.5">
        {users.map((u) => (
          <div key={u.id} className="flex items-center gap-2 rounded-xl bg-gray-50 px-3 py-2 text-sm">
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{u.display_name || u.username}</p>
              <p className="text-[11px] text-gray-400">{u.username}{u.department ? ` · ${u.department}` : ''}</p>
            </div>
            {u.role === 'admin' && <span className="chip bg-violet-100 text-violet-700">admin</span>}
          </div>
        ))}
      </div>
      <div className="space-y-2 border-t border-gray-100 pt-3">
        <div className="grid grid-cols-2 gap-2">
          <input className="input" placeholder="用户名（域账号）" value={form.username}
            onChange={(e) => setForm({ ...form, username: e.target.value })} />
          <input className="input" placeholder="显示名" value={form.display_name}
            onChange={(e) => setForm({ ...form, display_name: e.target.value })} />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <input className="input" type="password" placeholder="初始密码" value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })} />
          <select className="input cursor-pointer" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
            <option value="user">普通成员</option>
            <option value="admin">管理员</option>
          </select>
        </div>
        <button className="btn-primary w-full" onClick={create} disabled={busy}>
          {busy ? <Loader2 size={15} className="animate-spin" /> : <UserPlus size={15} />} 创建成员
        </button>
      </div>
    </BentoCard>
  )
}

/** 数据与内容维护：官方内容包导入 + SQLite 备份（自成员卡拆出，治理操作统一归口） */
function DataMaintenance() {
  const toast = useToast()
  const [seeding, setSeeding] = useState(false)

  const seed = async () => {
    setSeeding(true)
    try {
      await api.post('/admin/seed-content', {})
      toast('success', '官方内容包已导入（幂等，不覆盖人工改动）')
    } catch (e) { toast('error', (e as Error).message) }
    finally { setSeeding(false) }
  }

  const backup = () => {
    const token = localStorage.getItem('aiweb_token')
    fetch('/api/admin/backup', { headers: { Authorization: `Bearer ${token}` } })
      .then(async (r) => {
        if (!r.ok) throw new Error('备份下载失败')
        const blob = await r.blob()
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = 'aiweb-backup.sqlite'
        a.click()
        URL.revokeObjectURL(url)
        toast('success', '备份已下载')
      })
      .catch((e) => toast('error', e.message))
  }

  return (
    <BentoCard className="p-6" delay={0.16}>
      <div className="mb-4 flex items-center gap-2">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-50 text-sky-600"><DatabaseBackup size={17} /></span>
        <h2 className="text-sm font-bold">数据与内容维护</h2>
        <span className="chip-info">管理员</span>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="rounded-xl bg-gray-50 p-4">
          <p className="flex items-center gap-1.5 text-sm font-semibold"><Package size={15} className="text-brand-600" /> 官方内容包</p>
          <p className="mt-1 text-xs leading-5 text-subtle">23 条官方 Skill / MCP / Agent 模板。幂等导入，不覆盖人工改动，可重复执行以补齐新增条目。</p>
          <button className="btn-ghost mt-3 w-full" disabled={seeding} onClick={seed}>
            {seeding ? <Loader2 size={15} className="animate-spin" /> : <Package size={15} />} 导入 / 更新官方内容包
          </button>
        </div>
        <div className="rounded-xl bg-gray-50 p-4">
          <p className="flex items-center gap-1.5 text-sm font-semibold"><DatabaseBackup size={15} className="text-emerald-600" /> 数据备份</p>
          <p className="mt-1 text-xs leading-5 text-subtle">SQLite 全量备份（backup API 一致性快照）。服务端每日自动备份保留 7 份，此处可手动下载存档。</p>
          <button className="btn-ghost mt-3 w-full" onClick={backup}>
            <DatabaseBackup size={15} /> 下载数据备份（SQLite）
          </button>
        </div>
      </div>
    </BentoCard>
  )
}

export function Admin() {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="mr-auto text-xl font-bold tracking-tight">治理</h1>
        <p className="text-xs text-gray-400">资源审核 · 成员与角色 · 数据维护</p>
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <ResourceGovernance />
        <MemberAdmin />
      </div>
      <DataMaintenance />
    </div>
  )
}
