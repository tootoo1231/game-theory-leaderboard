import { useState, type FormEvent } from 'react'

export default function SeasonForm({ currentSeason, onClose, onReset }: { currentSeason: string; onClose: () => void; onReset: (season: string) => Promise<void> }) {
  const [season, setSeason] = useState(currentSeason)
  const [confirmed, setConfirmed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!season.trim() || season.trim().length > 24) return setError('赛季标识不能为空，且最长 24 个字符')
    setBusy(true)
    setError('')
    try { await onReset(season.trim()) } catch (reason) { setError((reason as Error).message) } finally { setBusy(false) }
  }
  return <div className="mask show" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) onClose() }}><div className="modal small" role="dialog" aria-modal="true" aria-labelledby="season-form-title">
    <h3 id="season-form-title">切换赛季并重置历史总榜</h3>
    <p className="modal-note">当前赛季：{currentSeason}。重置只会清零赛季累计场次、胜场、冠军、空屋币和积分，不影响当月榜单，也不会删除个人历史对局。</p>
    <form onSubmit={submit}><div className="fld"><label htmlFor="season-name">新赛季标识</label><input id="season-name" autoFocus required maxLength={24} value={season} onChange={event => setSeason(event.target.value)} placeholder="如：S13" /></div>
      <label className="check-label confirm"><input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} />我确认重置所有玩家的赛季总榜成绩</label>
      {error && <div className="form-error" role="alert">{error}</div>}
      <div className="mfoot"><button type="button" className="btn" onClick={onClose}>取消</button><button className="btn danger" disabled={!confirmed || busy}>{busy ? '重置中…' : '确认切换赛季'}</button></div>
    </form>
  </div></div>
}
