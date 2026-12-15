import { useState, type FormEvent } from 'react'

export default function AdminLogin({ onClose, onLogin }: { onClose: () => void; onLogin: (token: string) => Promise<void> }) {
  const [token, setToken] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!token) return setError('请输入管理令牌')
    setBusy(true)
    setError('')
    try { await onLogin(token) } catch (reason) { setError((reason as Error).message) } finally { setBusy(false) }
  }
  return <div className="mask show" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) onClose() }}><div className="modal small" role="dialog" aria-modal="true" aria-labelledby="login-title">
    <h3 id="login-title">管理权限验证</h3>
    <p className="modal-note">此令牌仅用于排行榜功能，与网站注册账号无关。它只保存在当前页面内存中，刷新后需重新验证。</p>
    <form onSubmit={submit}><div className="fld"><label htmlFor="admin-token">排行榜管理令牌</label><input id="admin-token" autoFocus type="password" autoComplete="current-password" value={token} onChange={event => setToken(event.target.value)} placeholder="输入独立管理令牌" /></div>
      {error && <div className="form-error" role="alert">{error}</div>}
      <div className="mfoot"><button type="button" className="btn" onClick={onClose}>取消</button><button className="btn primary" disabled={busy}>{busy ? '验证中…' : '验证并解锁'}</button></div>
    </form>
  </div></div>
}
