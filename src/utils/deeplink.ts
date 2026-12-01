/** AI Hub 客户端 deep-link：唤起本机客户端一键安装 */
export function clientInstallUrl(type: string, name: string, ver?: string): string {
  return `aihub://install?type=${encodeURIComponent(type)}&name=${encodeURIComponent(name)}&ver=${encodeURIComponent(ver || '')}`
}

/**
 * 尝试唤起客户端；无法可靠探测协议是否注册，用 blur/visibility 启发式：
 * 1.5s 内页面失焦/隐藏 → 认为客户端已接管；否则走诚实回退（手动安装指南）。
 */
export function tryOpenClient(url: string, onFallback: () => void): void {
  let left = false
  const mark = () => { left = true }
  const onVis = () => { if (document.hidden) left = true }
  window.addEventListener('blur', mark)
  document.addEventListener('visibilitychange', onVis)
  window.location.href = url
  window.setTimeout(() => {
    window.removeEventListener('blur', mark)
    document.removeEventListener('visibilitychange', onVis)
    if (!left && !document.hidden) onFallback()
  }, 1500)
}
