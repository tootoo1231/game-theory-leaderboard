import { useState, type FormEvent } from 'react'
import { newGameId, validateGame } from '../lib/data'
import type { GameRecord, Player } from '../lib/types'

function localDateTimeNow(): string {
  const date = new Date()
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset())
  return date.toISOString().slice(0, 16)
}

export default function GameForm({ player, onClose, onSave }: { player: Player; onClose: () => void; onSave: (game: GameRecord) => Promise<void> }) {
  const [playedAt, setPlayedAt] = useState(localDateTimeNow)
  const [won, setWon] = useState(true)
  const [rank, setRank] = useState(1)
  const [participants, setParticipants] = useState(8)
  const [coins, setCoins] = useState(0)
  const [points, setPoints] = useState(0)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const game: GameRecord = { id: newGameId(), played_at: new Date(playedAt).toISOString(), won, rank, participants, coins, points, note: note.trim() }
    try { validateGame(game) } catch (reason) { setError((reason as Error).message); return }
    setBusy(true)
    setError('')
    try { await onSave(game) } catch (reason) { setError((reason as Error).message) } finally { setBusy(false) }
  }
  return <div className="mask show" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) onClose() }}><div className="modal" role="dialog" aria-modal="true" aria-labelledby="game-form-title">
    <h3 id="game-form-title">补录对局 · {player.player}</h3>
    <p className="modal-note">本月对局会同步更新月度榜；所有新对局都会更新当前赛季总榜，并永久保留在个人对局历史中。</p>
    <form onSubmit={submit}><div className="frow">
      <div className="fld full"><label htmlFor="game-time">对局时间 *</label><input id="game-time" type="datetime-local" required value={playedAt} onChange={event => setPlayedAt(event.target.value)} /></div>
      <div className="fld"><label htmlFor="game-result">对局结果</label><select id="game-result" value={won ? 'win' : 'loss'} onChange={event => setWon(event.target.value === 'win')}><option value="win">胜利</option><option value="loss">失败</option></select></div>
      <div className="fld"><label htmlFor="game-rank">本场名次 *</label><input id="game-rank" type="number" min="1" required value={rank} onChange={event => setRank(Number(event.target.value))} /></div>
      <div className="fld"><label htmlFor="game-participants">参赛人数 *</label><input id="game-participants" type="number" min="1" required value={participants} onChange={event => setParticipants(Number(event.target.value))} /></div>
      <div className="fld"><label htmlFor="game-coins">获得空屋币</label><input id="game-coins" type="number" min="0" value={coins} onChange={event => setCoins(Number(event.target.value))} /></div>
      <div className="fld full"><label htmlFor="game-points">本场积分</label><input id="game-points" type="number" value={points} onChange={event => setPoints(Number(event.target.value))} /></div>
      <div className="fld full"><label htmlFor="game-note">游戏名称</label><input id="game-note" maxLength={200} value={note} onChange={event => setNote(event.target.value)} placeholder="例如：空屋争霸、周末决赛" /></div>
    </div>{error && <div className="form-error" role="alert">{error}</div>}<div className="mfoot"><button type="button" className="btn" onClick={onClose}>取消</button><button className="btn primary" disabled={busy}>{busy ? '保存中…' : '保存对局'}</button></div></form>
  </div></div>
}
