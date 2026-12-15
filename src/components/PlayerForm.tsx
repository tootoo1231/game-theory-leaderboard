import { useState, type FormEvent } from 'react'
import { PALETTE } from '../lib/presentation'
import { validateEntries } from '../lib/data'
import type { Player, PlayerInput } from '../lib/types'

const emptyPlayer: PlayerInput = { player: '', title: '', avatar: '', total_games: 0, wins: 0, championships: 0, points: 0, rank_change: 0, color_index: 0 }

export default function PlayerForm({ player, onClose, onSave }: { player: Player | null; onClose: () => void; onSave: (entry: PlayerInput) => Promise<void> }) {
  const [entry, setEntry] = useState<PlayerInput>(() => player ? {
    player: player.player, title: player.title, avatar: player.avatar, total_games: player.total_games,
    wins: player.wins, championships: player.championships, points: player.points, rank_change: player.rank_change, color_index: player.color_index,
  } : emptyPlayer)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const update = (field: keyof PlayerInput, value: string | number) => setEntry(current => ({ ...current, [field]: value }))
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const candidate = { ...entry, player: entry.player.trim(), title: entry.title.trim(), avatar: entry.avatar.trim() || Array.from(entry.player.trim())[0] || '' }
    try { validateEntries([candidate]) } catch (reason) { setError((reason as Error).message); return }
    setBusy(true)
    setError('')
    try { await onSave(candidate) } catch (reason) { setError((reason as Error).message) } finally { setBusy(false) }
  }
  const numberField = (field: keyof PlayerInput, label: string, required = false) => <div className="fld"><label htmlFor={`field-${field}`}>{label}{required && ' *'}</label><input id={`field-${field}`} type="number" required={required} value={entry[field]} onChange={event => update(field, event.target.value === '' ? Number.NaN : Number(event.target.value))} /></div>
  return <div className="mask show" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) onClose() }}><div className="modal" role="dialog" aria-modal="true" aria-labelledby="player-form-title">
    <h3 id="player-form-title">{player ? '编辑玩家' : '录入玩家'}</h3>
    <form onSubmit={submit}><div className="frow">
      <div className="fld full"><label htmlFor="field-player">玩家名称（纯字符串）*</label><input id="field-player" autoFocus required maxLength={80} readOnly={Boolean(player)} value={entry.player} onChange={event => update('player', event.target.value)} placeholder="如：孤影丶Aleph" />{player && <div className="hint">字符串主键不可修改；如需改名，请删除后重新录入。</div>}</div>
      <div className="fld"><label htmlFor="field-title">称号 / 头衔</label><input id="field-title" maxLength={80} value={entry.title} onChange={event => update('title', event.target.value)} /></div>
      <div className="fld"><label htmlFor="field-avatar">头像字</label><input id="field-avatar" maxLength={8} value={entry.avatar} onChange={event => update('avatar', event.target.value)} placeholder="默认取名称首字" /></div>
      {numberField('total_games', '总场次', true)}{numberField('wins', '胜场', true)}{numberField('championships', '冠军次数')}{numberField('points', '综合积分', true)}{numberField('rank_change', '排名变动（正升负降）')}
      <div className="fld full"><label>头像配色</label><div className="colors">{PALETTE.map((colors, index) => <button type="button" aria-label={`配色 ${index + 1}`} key={colors[0]} className={`copt ${entry.color_index === index ? 'sel' : ''}`} style={{ background: `linear-gradient(135deg,${colors[0]},${colors[1]})` }} onClick={() => update('color_index', index)} />)}</div></div>
    </div>{error && <div className="form-error" role="alert">{error}</div>}<div className="mfoot"><button type="button" className="btn" onClick={onClose}>取消</button><button className="btn primary" disabled={busy}>{busy ? '保存中…' : '保存'}</button></div></form>
  </div></div>
}
