import ChampionEffects from './ChampionEffects'
import { formatNumber, PALETTE, winRate } from '../lib/presentation'
import type { Player } from '../lib/types'

export function Avatar({ player, className = '' }: { player: Player; className?: string }) {
  const colors = PALETTE[player.color_index % PALETTE.length]
  return <div className={`av ${className}`} style={{ background: `linear-gradient(135deg,${colors[0]},${colors[1]})`, boxShadow: `0 4px 14px ${colors[0]}55` }}>{player.avatar || Array.from(player.player)[0]}</div>
}

function Change({ value }: { value: number }) {
  if (value > 0) return <span className="chg up">▲ {value}</span>
  if (value < 0) return <span className="chg down">▼ {Math.abs(value)}</span>
  return <span className="chg same">—</span>
}

type Actions = {
  editable: boolean
  onEdit: (player: Player) => void
  onDelete: (player: Player) => void
}

function RowActions({ player, actions }: { player: Player; actions: Actions }) {
  if (!actions.editable) return null
  return <span className="rowact">
    <button className="icobtn" onClick={() => actions.onEdit(player)}>编辑</button>
    <button className="icobtn del" onClick={() => actions.onDelete(player)}>删除</button>
  </span>
}

export function Podium({ players }: { players: Player[] }) {
  if (!players.length) return <div className="podium"><div className="empty">暂无榜单数据</div></div>
  const labels = ['冠军', '亚军', '季军']
  return <div className="podium">{players.slice(0, 3).map((player, index) => <div className={`pod p${index + 1}`} key={player.player}>
    {index === 0 && <>
      <ChampionEffects />
      <svg className="orbit" aria-hidden="true"><defs><linearGradient id="og" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fff3c4" /><stop offset=".55" stopColor="#f5c451" /><stop offset="1" stopColor="#8a5a12" /></linearGradient></defs><rect className="o1" pathLength="100" /><rect className="o2" pathLength="100" /></svg>
      <div className="crown">👑</div>
    </>}
    <div className="rk">{labels[index]} · <b>NO.{index + 1}</b></div>
    <Avatar player={player} />
    <div className="nm">{player.player}</div>
    {player.title && <span className="tg">{player.title}</span>}
    <div className="wr">{winRate(player).toFixed(1)}<small>%</small></div>
    <div className="wrl">胜率 WIN RATE</div>
    <div className="ft"><div><i>总场次</i>{formatNumber(player.total_games)}</div><div><i>冠军次数</i>{formatNumber(player.championships)}</div><div><i>综合积分</i>{formatNumber(player.points)}</div></div>
  </div>)}</div>
}

export function LeaderboardTable({ players, ranks, actions }: { players: Player[]; ranks: Map<string, number>; actions: Actions }) {
  return <div className="tbl-card"><table><thead><tr>
    <th>排名</th><th>变动</th><th>玩家 ID</th><th>总场次</th><th>胜场</th><th>败场</th><th>冠军</th><th>胜率</th><th>积分</th>{actions.editable && <th>操作</th>}
  </tr></thead><tbody>{players.length ? players.map(player => {
    const rank = ranks.get(player.player) || 1
    const rate = winRate(player)
    return <tr key={player.player}>
      <td><span className={`medal ${rank <= 3 ? `m${rank}` : 'mN'}`}>{rank}</span></td>
      <td><Change value={player.rank_change} /></td>
      <td><div className="plyr"><Avatar player={player} /><div><div className="nm">{player.player}</div>{player.title && <div className="tg">{player.title}</div>}</div></div></td>
      <td>{formatNumber(player.total_games)}</td><td>{formatNumber(player.wins)}</td><td>{formatNumber(player.total_games - player.wins)}</td>
      <td className="cr">♛ {formatNumber(player.championships)}</td>
      <td><div className={`wrbar ${rank <= 3 ? 'top3' : ''}`}><div className="bar"><i style={{ width: `${Math.min(rate, 100)}%` }} /></div><span className="pct">{rate.toFixed(1)}%</span></div></td>
      <td className="pts">{formatNumber(player.points)}</td>
      {actions.editable && <td><RowActions player={player} actions={actions} /></td>}
    </tr>
  }) : <tr><td colSpan={actions.editable ? 10 : 9}><div className="empty">没有匹配的玩家</div></td></tr>}</tbody></table>
    <div className="legend"><span><i className="chg up">▲</i>排名上升</span><span><i className="chg down">▼</i>排名下降</span><span><i className="chg same">—</i>排名不变</span><span><i className="gold">♛</i>冠军次数</span></div>
  </div>
}

export function LeaderboardCards({ players, ranks, actions }: { players: Player[]; ranks: Map<string, number>; actions: Actions }) {
  if (!players.length) return <div className="grid"><div className="empty">没有匹配的玩家</div></div>
  return <div className="grid">{players.map(player => {
    const rank = ranks.get(player.player) || 1
    const rate = winRate(player)
    const radius = 27
    const circumference = 2 * Math.PI * radius
    return <div className="gc" key={player.player}>
      <div className="top"><span className="no">NO.{String(rank).padStart(2, '0')}</span><RowActions player={player} actions={actions} /><Change value={player.rank_change} /></div>
      <div className="mid"><Avatar player={player} /><div><div className="nm">{player.player}</div>{player.title && <div className="tg">{player.title}</div>}</div></div>
      <div className="ring"><svg width="64" height="64"><circle cx="32" cy="32" r={radius} fill="none" stroke="rgba(255,255,255,.07)" strokeWidth="5" /><circle cx="32" cy="32" r={radius} fill="none" stroke={PALETTE[player.color_index][1]} strokeWidth="5" strokeLinecap="round" strokeDasharray={circumference} strokeDashoffset={circumference * (1 - Math.min(rate, 100) / 100)} /></svg><div className="rv">{rate.toFixed(0)}%</div></div>
      <div className="wlf">胜 <b>{formatNumber(player.wins)}</b> / 负 <b>{formatNumber(player.total_games - player.wins)}</b> · 冠军 <b>{formatNumber(player.championships)}</b> 次</div>
      <div className="ft"><div><i>总场次</i>{formatNumber(player.total_games)}</div><div><i>胜率</i>{rate.toFixed(1)}%</div><div><i>积分</i>{formatNumber(player.points)}</div></div>
    </div>
  })}</div>
}
