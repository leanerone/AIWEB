import { ChevronDown, ChevronRight, KeyRound, Loader2, Save, ShieldCheck } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../services/api'
import { useAuth } from '../stores/auth'
import { BentoCard } from '../components/BentoCard'
import { useToast } from '../components/ui/Toast'
import type { MyAiConfigData } from '../types'

/** 个人 AI 设置：每人自己的 Key（加密存储），折叠轻量入口 */
function MyAiConfig() {
  const toast = useToast()
  const me = useAuth((s) => s.user)
  const [cfg, setCfg] = useState<MyAiConfigData | null>(null)
  const [apiKey, setApiKey] = useState('')
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [testing, setTesting] = useState(false)
  const [testResult, setTestResult] = useState('')

  const load = () => api.get<never, MyAiConfigData>('/me/ai-config').then(setCfg).catch(() => {})
  useEffect(() => { load() }, [])

  const save = async () => {
    if (!cfg) return
    setBusy(true)
    try {
      const body: Record<string, unknown> = {
        api_base: cfg.api_base, model: cfg.model,
        system_prompt: cfg.system_prompt, auto_exec: cfg.auto_exec,
      }
      if (apiKey && apiKey !== '********') body.api_key = apiKey
      await api.put('/me/ai-config', body)
      toast('success', '个人 AI 设置已保存')
      setApiKey('')
      load()
    } catch (e) {
      toast('error', (e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const sourceLabel = {
    user: '✓ 使用你的个人 Key',
    global: '回落管理员配置的全局 Key',
    env: '回落服务端 .env 配置',
  }[cfg?.effective.source ?? 'env']

  return (
    <BentoCard className="h-fit p-6" delay={0.04}>
      <button className="mb-1 flex w-full items-center gap-2 text-left" onClick={() => setOpen((v) => !v)}>
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-50 text-brand-600"><KeyRound size={17} /></span>
        <span className="mr-auto">
          <span className="block text-sm font-bold">个人 AI 设置</span>
          <span className="block text-[11px] text-subtle">
            {cfg?.effective.has_key ? sourceLabel : '未配置 Key —— 悬浮助手 / 简报等功能需要'}
          </span>
        </span>
        {cfg?.effective.has_key && <span className="chip bg-emerald-50 text-emerald-700">Key 就绪</span>}
        {open ? <ChevronDown size={16} className="text-gray-400" /> : <ChevronRight size={16} className="text-gray-400" />}
      </button>
      {open && cfg && (
        <div className="space-y-3 border-t border-gray-100 pt-3">
          <div>
            <label className="mb-1 block text-xs text-subtle">API Key（仅本人可见，加密存储）</label>
            <input className="input" type="password" placeholder={cfg.api_key || 'sk-...'}
              value={apiKey} onChange={(e) => setApiKey(e.target.value)} />
            <p className="mt-1 text-[11px] text-gray-400">留空不修改；填写后优先于全局配置生效</p>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs text-subtle">API Base（可选，默认同全局）</label>
              <input className="input" placeholder="https://api.openai.com/v1" value={cfg.api_base}
                onChange={(e) => setCfg({ ...cfg, api_base: e.target.value })} />
            </div>
            <div>
              <label className="mb-1 block text-xs text-subtle">模型（可选）</label>
              <input className="input" placeholder={cfg.effective.model || 'gpt-4o-mini'} value={cfg.model}
                onChange={(e) => setCfg({ ...cfg, model: e.target.value })} />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs text-subtle">助手人设（可选，只对你生效）</label>
            <textarea className="input min-h-[64px]" placeholder="例：回答简洁专业，使用中文。"
              value={cfg.system_prompt} onChange={(e) => setCfg({ ...cfg, system_prompt: e.target.value })} />
          </div>
          <label className="flex cursor-pointer items-center gap-2 text-xs text-subtle">
            <input type="checkbox" className="h-4 w-4 rounded border-gray-300" checked={cfg.auto_exec}
              onChange={(e) => setCfg({ ...cfg, auto_exec: e.target.checked })} />
            助手写操作自动执行（关闭时每次写操作都会先征求你的确认）
          </label>
          <p className="rounded-xl bg-gray-50 px-3 py-2 text-xs text-subtle">
            当前生效：{cfg.effective.api_base} · {cfg.effective.model || '默认模型'} · {sourceLabel}
          </p>
          {testResult && (
            <p className={`rounded-xl px-3 py-2 text-xs ${testResult.startsWith('✓') ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>
              {testResult}
            </p>
          )}
          <div className="flex gap-2">
            <button className="btn-primary flex-1" onClick={save} disabled={busy}>
              {busy ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />} 保存
            </button>
            <button className="btn-ghost flex-1" disabled={testing}
              onClick={async () => {
                setTesting(true)
                setTestResult('')
                try {
                  // 拦截器已解包信封：成功直接返回 {base, model, count}，失败走 catch
                  const r = await api.get<never, { base: string; model: string; count: number }>('/ai/test')
                  setTestResult(`✓ 连接成功：${r.base} · ${r.model} · 可用模型 ${r.count} 个`)
                } catch (e) {
                  setTestResult(`✗ ${(e as Error).message}`)
                } finally {
                  setTesting(false)
                }
              }}>
              {testing ? <Loader2 size={15} className="animate-spin" /> : null} 测试连接
            </button>
          </div>
          {me?.role === 'admin' && (
            <p className="text-[11px] text-gray-400">
              管理员提示：全局兜底 Key 请配置在 backend/.env（AI_API_KEY），此界面不再保存全局键。
            </p>
          )}
        </div>
      )}
    </BentoCard>
  )
}

export function Settings() {
  const isAdmin = useAuth((s) => s.user?.role === 'admin')
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="mr-auto text-xl font-bold tracking-tight">个人设置</h1>
        <p className="text-xs text-gray-400">RSS 订阅已移至「资讯」页</p>
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <MyAiConfig />
        {isAdmin && (
          <BentoCard className="h-fit p-6" delay={0.1}>
            <div className="flex items-start gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600"><ShieldCheck size={17} /></span>
              <div className="min-w-0 flex-1">
                <h2 className="text-sm font-bold">治理后台</h2>
                <p className="mt-1 text-xs text-subtle">资源审核、成员管理与数据备份已移至治理区</p>
              </div>
              <Link to="/admin" className="btn-primary shrink-0 !px-3 !py-1.5 text-xs">进入</Link>
            </div>
          </BentoCard>
        )}
      </div>
    </div>
  )
}
