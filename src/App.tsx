import { lazy, useEffect, type ReactNode } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { Layout } from './components/Layout'
import { useAssistant } from './stores/assistant'
import { useAuth } from './stores/auth'
import { Dashboard } from './pages/Dashboard'
import { Login } from './pages/Login'

// 路由级代码分割：首屏只加载 Dashboard/Login，其余页面按需加载（Suspense+ErrorBoundary 在 Layout）
const Resources = lazy(() => import('./pages/Resources').then((m) => ({ default: m.Resources })))
const ResourceDetail = lazy(() => import('./pages/ResourceDetail').then((m) => ({ default: m.ResourceDetail })))
const Space = lazy(() => import('./pages/Space').then((m) => ({ default: m.Space })))
const Usage = lazy(() => import('./pages/Usage').then((m) => ({ default: m.Usage })))
const Admin = lazy(() => import('./pages/Admin').then((m) => ({ default: m.Admin })))
const News = lazy(() => import('./pages/News').then((m) => ({ default: m.News })))
const Briefings = lazy(() => import('./pages/Briefings').then((m) => ({ default: m.Briefings })))
const Settings = lazy(() => import('./pages/Settings').then((m) => ({ default: m.Settings })))
const Teammates = lazy(() => import('./pages/Teammates').then((m) => ({ default: m.Teammates })))
const TeammateDetail = lazy(() => import('./pages/TeammateDetail').then((m) => ({ default: m.TeammateDetail })))

function RequireAuth({ children }: { children: ReactNode }) {
  const token = useAuth((s) => s.token)
  const location = useLocation()
  if (!token) return <Navigate to="/login" state={{ from: location.pathname }} replace />
  return <>{children}</>
}

function RequireAdmin({ children }: { children: ReactNode }) {
  const role = useAuth((s) => s.user?.role)
  if (role !== 'admin') return <Navigate to="/" replace />
  return <>{children}</>
}

/** /chat 已退役为悬浮助手：旧链接进入时自动展开助手并回到首页 */
function AssistantRedirect() {
  useEffect(() => { useAssistant.getState().setOpen(true) }, [])
  return <Navigate to="/" replace />
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route element={<RequireAuth><Layout /></RequireAuth>}>
        <Route path="/" element={<Dashboard />} />
        <Route path="/resources" element={<Resources />} />
        <Route path="/resources/:id" element={<ResourceDetail />} />
        <Route path="/space" element={<Space />} />
        <Route path="/usage" element={<Usage />} />
        <Route path="/admin" element={<RequireAdmin><Admin /></RequireAdmin>} />
        {/* 旧路由重定向：笔记并入我的空间 */}
        <Route path="/memos" element={<Navigate to="/space?tab=notes" replace />} />
        <Route path="/news" element={<News />} />
        <Route path="/chat" element={<AssistantRedirect />} />
        <Route path="/briefings" element={<Briefings />} />
        <Route path="/teammates" element={<Teammates />} />
        <Route path="/teammates/:id" element={<TeammateDetail />} />
        <Route path="/settings" element={<Settings />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
