import { Component, type ReactNode } from 'react'
import { RefreshCw, TriangleAlert } from 'lucide-react'

interface Props { children: ReactNode; resetKey?: string }
interface State { error: Error | null }

/** 页面级错误边界：渲染错误 / 懒加载失败时兜底，路由切换（resetKey 变化）自动复位 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidUpdate(prev: Props) {
    if (this.state.error && prev.resetKey !== this.props.resetKey) this.setState({ error: null })
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="flex flex-col items-center gap-4 py-24 text-center">
        <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-red-50 text-red-500">
          <TriangleAlert size={26} />
        </span>
        <div>
          <h2 className="text-base font-bold text-ink">页面出了点问题</h2>
          <p className="mt-1 max-w-md text-xs text-subtle">{this.state.error.message || '渲染异常'}</p>
        </div>
        <div className="flex gap-2">
          <button className="btn-ghost" onClick={() => this.setState({ error: null })}>
            <RefreshCw size={15} /> 重试
          </button>
          <button className="btn-primary" onClick={() => location.reload()}>刷新页面</button>
        </div>
      </div>
    )
  }
}
