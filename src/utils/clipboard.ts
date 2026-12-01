/**
 * 带降级的剪贴板写入。
 * navigator.clipboard 仅在安全上下文（HTTPS / localhost）可用；
 * 公司内网 HTTP 部署时回退 execCommand('copy')，保证复制按钮可用。
 */
export async function copyText(text: string): Promise<void> {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text)
      return
    } catch { /* 权限被拒等，落入下方降级 */ }
  }
  const ta = document.createElement('textarea')
  ta.value = text
  ta.setAttribute('readonly', '')
  ta.style.position = 'fixed'
  ta.style.left = '-9999px'
  ta.style.opacity = '0'
  document.body.appendChild(ta)
  ta.focus()
  ta.select()
  try {
    if (!document.execCommand('copy')) throw new Error('copy command rejected')
  } finally {
    ta.remove()
  }
}
