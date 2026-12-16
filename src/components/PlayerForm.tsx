import { useState, type FormEvent } from 'react'
import { PALETTE } from '../lib/presentation'
import { validateEntries } from '../lib/data'
import type { Player, PlayerInput } from '../lib/types'

const emptyPlayer: PlayerInput = {
  player: '', title: '', personal_title: '', avatar: '', anonymous: false,
  month_games: 0, month_wins: 0, month_championships: 0, month_points: 0, month_rank_change: 0, month_coins: 0,
  total_games: 0, wins: 0, championships: 0, points: 0, rank_change: 0, total_coins: 0, color_index: 0, games: [],
}

type NumericField = 'month_games' | 'month_wins' | 'month_championships' | 'month_points' | 'month_rank_change' | 'month_coins' | 'total_games' | 'wins' | 'championships' | 'points' | 'rank_change' | 'total_coins'

export default function PlayerForm({ player, onClose, onSave }: { player: Player | null; onClose: () => void; onSave: (entry: PlayerInput) => Promise<void> }) {
  const [entry, setEntry] = useState<PlayerInput>(() => player ? {
    player: player.player, title: player.title, personal_title: player.personal_title, avatar: player.avatar, anonymous: player.anonymous,
    month_games: player.month_games, month_wins: player.month_wins, month_championships: player.month_championships,
    month_points: player.month_points, month_rank_change: player.month_rank_change, month_coins: player.month_coins,
    total_games: player.total_games, wins: player.wins, championships: player.championships, points: player.points,
    rank_change: player.rank_change, total_coins: player.total_coins, color_index: player.color_index, games: player.games || [],
  } : emptyPlayer)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const update = (field: keyof PlayerInput, value: string | number | boolean) => setEntry(current => ({ ...current, [field]: value }))
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const candidate = { ...entry, player: entry.player.trim(), title: entry.title.trim(), personal_title: entry.personal_title.trim(), avatar: entry.avatar.trim() || Array.from(entry.player.trim())[0] || '' }
    try { validateEntries([candidate]) } catch (reason) { setError((reason as Error).message); return }
    setBusy(true)
    setError('')
    try { await onSave(candidate) } catch (reason) { setError((reason as Error).message) } finally { setBusy(false) }
  }
  const numberField = (field: NumericField, label: string) => <div className="fld"><label htmlFor={`field-${field}`}>{label}</label><input id={`field-${field}`} type="number" required value={entry[field]} onChange={event => update(field, event.target.value === '' ? Number.NaN : Number(event.target.value))} /></div>
  return <div className="mask show" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) onClose() }}><div className="modal wide" role="dialog" aria-modal="true" aria-labelledby="player-form-title">
    <h3 id="player-form-title">{player ? '设置玩家资料与成绩' : '录入玩家'}</h3>
    <form onSubmit={submit}>
      <fieldset><legend>个人信息</legend><div className="frow">
        <div className="fld full"><label htmlFor="field-player">玩家 ID（独立字符串）*</label><input id="field-player" autoFocus required maxLength={80} readOnly={Boolean(player)} value={entry.player} onChange={event => update('player', event.target.value)} placeholder="如：孤影丶Aleph" />{player && <div className="hint">字符串主键不可修改；如需改名，请删除后重新录入。</div>}</div>
        <div className="fld"><label htmlFor="field-title">个人称号</label><input id="field-title" maxLength={80} value={entry.title} onChange={event => update('title', event.target.value)} placeholder="如：宗师 · 全场焦点" /></div>
        <div className="fld"><label htmlFor="field-personal-title">个人 Title</label><input id="field-personal-title" maxLength={80} value={entry.personal_title} onChange={event => update('personal_title', event.target.value)} placeholder="如：空屋策略研究员" /></div>
        <div className="fld"><label htmlFor="field-avatar">头像字</label><input id="field-avatar" maxLength={8} value={entry.avatar} onChange={event => update('avatar', event.target.value)} placeholder="默认取名称首字" /></div>
        <div className="fld check-field"><label className="check-label"><input type="checkbox" checked={entry.anonymous} onChange={event => update('anonymous', event.target.checked)} />公开页面显示为匿名</label><div className="hint">不影响任何成绩、积分或排名。</div></div>
        <div className="fld full"><label>头像配色</label><div className="colors">{PALETTE.map((colors, index) => <button type="button" aria-label={`配色 ${index + 1}`} key={colors[0]} className={`copt ${entry.color_index === index ? 'sel' : ''}`} style={{ background: `linear-gradient(135deg,${colors[0]},${colors[1]})` }} onClick={() => update('color_index', index)} />)}</div></div>
      </div></fieldset>
      <fieldset><legend>月度战绩</legend><div className="frow three">
        {numberField('month_games', '月度场次')}{numberField('month_wins', '月度胜场')}{numberField('month_championships', '月度冠军')}
        {numberField('month_points', '月度积分')}{numberField('month_rank_change', '月度排名变动')}{numberField('month_coins', '月度累计获取空屋币')}
      </div></fieldset>
      <fieldset><legend>赛季历史总榜战绩</legend><div className="frow three">
        {numberField('total_games', '赛季累计场次')}{numberField('wins', '赛季累计胜场')}{numberField('championships', '赛季冠军次数')}
        {numberField('points', '赛季综合积分')}{numberField('rank_change', '赛季排名变动')}{numberField('total_coins', '赛季累计获取空屋币')}
      </div></fieldset>
      {error && <div className="form-error" role="alert">{error}</div>}<div className="mfoot"><button type="button" className="btn" onClick={onClose}>取消</button><button className="btn primary" disabled={busy}>{busy ? '保存中…' : '保存'}</button></div>
    </form>
  </div></div>
}
