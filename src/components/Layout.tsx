import { AnimatePresence, motion } from 'framer-motion'
import { Activity, Bell, Bot, CheckCheck, FolderHeart, Heart, Loader2, LogOut, MessageCircle, Moon, Search, Settings as SettingsIcon, ShieldCheck, Store, Sun, Cpu } from 'lucide-react'
import { Suspense, useEffect, useRef, useState } from 'react'
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { api } from '../services/api'
import { useAuth } from '../stores/auth'
import { FloatingAssistant } from './Assistant/FloatingAssistant'
import { useAssistant } from '../stores/assistant'
import { BackToTop } from './BackToTop'
import { CommandPalette } from './CommandPalette'
import { MegaMenu } from './MegaMenu'
import { ErrorBoundary } from './ui/ErrorBoundary'
import { useLiquidGlass } from '../hooks/useLiquidGlass'
import type { NotificationItem } from '../types'

/** 四区导航（市场/AI队友/我的空间/用量/治理）；市场在目录/详情/简报/资讯页同样高亮 */
const NAV: { to: string; label: string; icon: typeof Store; admin?: boolean }[] = [
  { to: '/', label: '市场', icon: Store },
  { to: '/teammates', label: 'AI 队友', icon: Cpu },
  { to: '/space', label: '我的空间', icon: FolderHeart },
  { to: '/usage', label: '用量', icon: Activity },
  { to: '/admin', label: '治理', icon: ShieldCheck, admin: true },
]

function PageLoader() {
  return (
    <div className="flex min-h-[40vh] items-center justify-center">
      <Loader2 size={26} className="animate-spin text-brand-400" />
    </div>
  )
}

export function Layout() {
  const { user, clear } = useAuth()
  const nav = useNavigate()
  const location = useLocation()
  const [menuOpen, setMenuOpen] = useState(false)
  // 明亮为默认主题（SkillHub 风）；用户手动切换会记住偏好
  const [dark, setDark] = useState(() => localStorage.getItem('aiweb_theme') === 'dark')
  const [unread, setUnread] = useState(0)
  const [notifOpen, setNotifOpen] = useState(false)
  const [notifItems, setNotifItems] = useState<NotificationItem[]>([])
  const notifTimer = useRef<number | undefined>(undefined)
  const notifWrapRef = useRef<HTMLDivElement>(null)
  const menuWrapRef = useRef<HTMLDivElement>(null)
  // 两个下拉都是条件渲染，必须用 enabled 让 effect 在挂载后重跑
  const notifGlassRef = useLiquidGlass<HTMLDivElement>({ radius: 16, level: 'elevated', enabled: notifOpen })
  const menuGlassRef = useLiquidGlass<HTMLDivElement>({ radius: 16, level: 'elevated', enabled: menuOpen })

  // 浮层通用关闭：Esc / 点击外部（键盘与触屏可达；不再依赖 mouseleave）
  useEffect(() => {
    if (!menuOpen && !notifOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setMenuOpen(false); setNotifOpen(false) }
    }
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node
      if (menuOpen && menuWrapRef.current && !menuWrapRef.current.contains(t)) setMenuOpen(false)
      if (notifOpen && notifWrapRef.current && !notifWrapRef.current.contains(t)) setNotifOpen(false)
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('pointerdown', onDown)
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('pointerdown', onDown) }
  }, [menuOpen, notifOpen])

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark)
    localStorage.setItem('aiweb_theme', dark ? 'dark' : 'light')
  }, [dark])

  useEffect(() => {
    // Ctrl/⌘+J 全局唤起/收起 AI 助手（与 ⌘K 搜索并列）
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'j') {
        e.preventDefault()
        useAssistant.getState().toggle()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const loadUnread = () =>
    api.get<never, { unread: number }>('/notifications/unread-count')
      .then((d) => setUnread(d.unread)).catch(() => {})

  useEffect(() => {
    loadUnread()
    notifTimer.current = window.setInterval(loadUnread, 60_000) // 每分钟轮询未读数
    return () => window.clearInterval(notifTimer.current)
  }, [location.pathname])

  const openNotif = async () => {
    setMenuOpen(false)
    setNotifOpen((v) => !v)
    if (!notifOpen) {
      const d = await api.get<never, { unread: number; items: NotificationItem[] }>(
        '/notifications?limit=20').catch(() => null)
      if (d) { setNotifItems(d.items); setUnread(d.unread) }
    }
  }

  const markRead = async (ids?: number[]) => {
    try {
      await api.post('/notifications/read', ids ? { ids } : { all: true })
      setNotifItems((list) => list.map((n) => (!ids || ids.includes(n.id) ? { ...n, read: true } : n)))
      loadUnread()
    } catch { /* 静默失败即可 */ }
  }

  const gotoNotif = async (n: NotificationItem) => {
    if (!n.read) markRead([n.id])
    setNotifOpen(false)
    if (n.ref_type === 'resource' && n.ref_id) nav(`/resources/${n.ref_id}`)
    else if (n.ref_type === 'memo') nav('/space?tab=notes')
    else nav('/')
  }

  const logout = () => {
    clear()
    nav('/login')
  }

  return (
    <div className="min-h-full">
      <header className="sticky top-0 z-50 border-b border-gray-100 bg-white/80 backdrop-blur-lg">
        <div className="mx-auto flex h-16 max-w-[1200px] items-center gap-3 px-4 sm:gap-6 sm:px-8">
          <Link to="/" className="group flex items-center gap-2.5" aria-label="返回首页">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl text-white shadow-bento transition-transform group-hover:-translate-y-0.5" style={{ backgroundImage: 'var(--brand-grad)' }}>
              <Bot size={19} />
            </span>
            <span className="text-lg font-semibold tracking-tight text-ink">AI Hub</span>
          </Link>

          <MegaMenu />
          {/* 窄屏顶栏占位（导航移到底部 Tab） */}
          <div className="flex-1 lg:hidden" />

          <button
            className="hidden items-center gap-2 rounded-xl border border-gray-100 bg-white px-3 py-1.5 text-xs text-gray-400 shadow-sm transition hover:border-brand-200 md:flex"
            onClick={() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }))}
          >
            <Search size={13} /> 搜索 <kbd className="rounded bg-gray-100 px-1 text-[10px]">Ctrl K</kbd>
          </button>

          <div className="relative" ref={notifWrapRef}>
            <button
              className="relative rounded-xl border border-gray-100 bg-white p-2 text-subtle shadow-sm transition hover:border-brand-200 hover:text-brand-600"
              title="通知中心"
              onClick={openNotif}
            >
              <Bell size={16} />
              {unread > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white">
                  {unread > 99 ? '99+' : unread}
                </span>
              )}
            </button>
            {notifOpen && (
              <div className="glass-pop lg-edge absolute right-0 mt-2 w-80 overflow-hidden rounded-2xl" ref={notifGlassRef}>
                <div className="flex items-center justify-between border-b border-gray-100 px-4 py-2.5">
                  <span className="text-sm font-bold">通知中心</span>
                  {unread > 0 && (
                    <button className="flex items-center gap-1 text-xs text-brand-600 hover:underline"
                      onClick={() => markRead()}>
                      <CheckCheck size={13} /> 全部已读
                    </button>
                  )}
                </div>
                <div className="max-h-80 overflow-y-auto">
                  {notifItems.length === 0 ? (
                    <p className="px-4 py-8 text-center text-xs text-gray-400">暂无通知</p>
                  ) : notifItems.map((n) => (
                    <button key={n.id} onClick={() => gotoNotif(n)}
                      className={`flex w-full items-start gap-2.5 border-b border-gray-50 px-4 py-3 text-left transition hover:bg-gray-50 ${n.read ? 'opacity-60' : ''}`}>
                      <span className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
                        n.ntype === 'like' ? 'bg-rose-50 text-rose-500'
                        : n.ntype === 'comment' ? 'bg-brand-50 text-brand-600'
                        : 'bg-gray-100 text-gray-500'}`}>
                        {n.ntype === 'like' ? <Heart size={13} fill="currentColor" />
                        : n.ntype === 'comment' ? <MessageCircle size={13} />
                        : <Bell size={13} />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-xs font-medium text-ink">{n.title}</span>
                        {n.content && <span className="mt-0.5 block line-clamp-2 text-[11px] text-subtle">{n.content}</span>}
                        <span className="mt-1 block text-[10px] text-gray-400">{n.created_at}</span>
                      </span>
                      {!n.read && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-rose-500" />}
                    </button>
                  ))}
                </div>
                <button className="w-full border-t border-gray-100 py-2 text-xs text-subtle hover:text-brand-600"
                  onClick={() => { setNotifOpen(false); nav('/') }}>
                  查看今日动态 →
                </button>
              </div>
            )}
          </div>

          <button
            className="rounded-xl border border-gray-100 bg-white p-2 text-subtle shadow-sm transition hover:border-brand-200 hover:text-brand-600"
            title={dark ? '切换到明亮模式' : '切换到深色模式'}
            onClick={() => setDark((v) => !v)}
          >
            {dark ? <Sun size={16} /> : <Moon size={16} />}
          </button>

          <div className="relative" ref={menuWrapRef}>
            <button
              className="flex items-center gap-2 rounded-xl border border-gray-100 bg-white px-3 py-1.5 text-sm shadow-sm transition hover:border-brand-200"
              onClick={() => { setNotifOpen(false); setMenuOpen((v) => !v) }}
            >
              <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-brand-100 text-xs font-bold text-brand-700">
                {(user?.display_name || 'U').slice(0, 1).toUpperCase()}
              </span>
              <span className="max-w-[120px] truncate">{user?.display_name || user?.username}</span>
            </button>
            {menuOpen && (
              <div className="glass-pop lg-edge absolute right-0 mt-2 w-44 rounded-2xl p-1.5" ref={menuGlassRef}>
                <div className="px-3 py-2 text-xs text-subtle">
                  {user?.domain ? `${user.domain} \\ ` : ''}{user?.username}
                </div>
                <button className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm text-ink hover:bg-gray-50"
                  onClick={() => { setMenuOpen(false); nav('/settings') }}>
                  <SettingsIcon size={15} /> 个人设置
                </button>
                {user?.role === 'admin' && (
                  <button className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm text-ink hover:bg-gray-50"
                    onClick={() => { setMenuOpen(false); nav('/admin') }}>
                    <ShieldCheck size={15} /> 治理后台
                  </button>
                )}
                <button className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm text-red-600 hover:bg-red-50" onClick={logout}>
                  <LogOut size={15} /> 退出登录
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      <CommandPalette />

      <main className="mx-auto max-w-[1200px] px-6 py-7">
        <AnimatePresence mode="wait">
          <motion.div
            key={location.pathname}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.22, ease: 'easeOut' }}
          >
            <ErrorBoundary resetKey={location.pathname}>
              <Suspense fallback={<PageLoader />}>
                <Outlet />
              </Suspense>
            </ErrorBoundary>
          </motion.div>
        </AnimatePresence>
      </main>

      <footer className="py-8 pb-24 text-center text-xs text-subtle lg:pb-8">AI Hub · 内网 AI 能力市场</footer>
      <BackToTop />
      <FloatingAssistant />

      {/* 移动端底部 Tab 导航（四区；桌面走顶栏 MegaMenu） */}
      <nav className="fixed inset-x-0 bottom-0 z-50 border-t border-gray-100 bg-white/80 pb-[env(safe-area-inset-bottom)] backdrop-blur-lg lg:hidden">
        <div className={`grid ${user?.role === 'admin' ? 'grid-cols-4' : 'grid-cols-3'}`}>
          {NAV.filter((n) => !n.admin || user?.role === 'admin').map(({ to, label, icon: Icon }) => {
            const active = to === '/'
              ? location.pathname === '/' || location.pathname.startsWith('/resources')
                || location.pathname.startsWith('/briefings') || location.pathname.startsWith('/news')
              : location.pathname.startsWith(to)
            return (
              <Link key={to} to={to}
                className={`flex flex-col items-center gap-0.5 py-2.5 text-[11px] font-medium transition-colors ${active ? 'text-brand-600' : 'text-subtle'}`}>
                <Icon size={19} strokeWidth={active ? 2.2 : 1.8} />
                {label}
              </Link>
            )
          })}
        </div>
      </nav>
    </div>
  )
}
