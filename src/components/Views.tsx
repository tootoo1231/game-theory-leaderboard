import ChampionEffects from './ChampionEffects'
import { formatNumber, PALETTE, statsFor, winRate } from '../lib/presentation'
import type { BoardMode, Player } from '../lib/types'

export function Avatar({ player, className = '' }: { player: Player; className?: string }) {
  const colors = PALETTE[player.color_index % PALETTE.length]
  return <div className={`av ${className}`} style={{ background: `linear-gradient(135deg,${colors[0]},${colors[1]})`, boxShadow: `0 4px 14px ${colors[0]}55` }}>{player.avatar || Array.from(player.player)[0]}</div>
}

function Change({ value }: { value: number }) {
  if (value > 0) return <span className="chg up">▲ {value}</span>
  if (value < 0) return <span className="chg down">▼ {Math.abs(value)}</span>
  return <span className="chg same">—</span>
}

function PlayerName({ player, onOpen }: { player: Player; onOpen: (player: Player) => void }) {
  return <div className="name-line"><button className="player-link" title="查看个人战绩" onClick={() => onOpen(player)}>{player.player}</button>{player.anonymous && player.player !== '匿名' && <span className="anonymous-badge">匿名</span>}</div>
}

type Actions = {
  editable: boolean
  onEdit: (player: Player) => void
  onDelete: (player: Player) => void
  onRecord: (player: Player) => void
  onToggleAnonymous: (player: Player) => void
}

function RowActions({ player, actions }: { player: Player; actions: Actions }) {
  if (!actions.editable) return null
  return <span className="rowact">
    <button className="icobtn" onClick={() => actions.onEdit(player)}>资料</button>
    <button className="icobtn" onClick={() => actions.onRecord(player)}>对局</button>
    <button className="icobtn" title="只改变公开身份显示，不影响成绩和排名" onClick={() => actions.onToggleAnonymous(player)}>{player.anonymous ? '公开' : '匿名'}</button>
    <button className="icobtn del" onClick={() => actions.onDelete(player)}>删除</button>
  </span>
}

type ViewProps = {
  players: Player[]
  mode: BoardMode
  onOpen: (player: Player) => void
}

function PodiumEffects({ rank }: { rank: number }) {
  if (rank === 1) return <>
    <ChampionEffects />
    <svg className="orbit" aria-hidden="true"><defs><linearGradient id="og" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fff3c4" /><stop offset=".55" stopColor="#f5c451" /><stop offset="1" stopColor="#8a5a12" /></linearGradient></defs><rect className="o1" pathLength="100" /><rect className="o2" pathLength="100" /></svg>
    <div className="crown">👑</div>
  </>
  const silver = rank === 2
  return <>
    <ChampionEffects variant={silver ? 'silver' : 'bronze'} />
    <svg className="orbit medal-orbit" aria-hidden="true"><defs><linearGradient id={silver ? 'sg' : 'bg'} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={silver ? '#f0f7ff' : '#ffd1a6'} /><stop offset=".55" stopColor={silver ? '#9fc3dc' : '#cd8f5a'} /><stop offset="1" stopColor={silver ? '#52718c' : '#744021'} /></linearGradient></defs><rect className="o1" pathLength="100" /><rect className="o2" pathLength="100" /></svg>
    <div className="medal-crown">{silver ? '🥈' : '🥉'}</div>
  </>
}

export function Podium({ players, mode, onOpen }: ViewProps) {
  if (!players.length) return <div className="podium"><div className="empty">暂无榜单数据</div></div>
  const labels = ['冠军', '亚军', '季军']
  return <div className="podium">{players.slice(0, 3).map((player, index) => {
    const stats = statsFor(player, mode)
    return <div className={`pod p${index + 1}`} key={player.id}>
      <PodiumEffects rank={index + 1} />
      <div className="rk">{labels[index]} · <b>NO.{index + 1}</b></div>
      <Avatar player={player} />
      <div className="nm"><PlayerName player={player} onOpen={onOpen} /></div>
      {player.title && <span className="tg">{player.title}</span>}
      <div className="wr">{winRate(stats).toFixed(1)}<small>%</small></div>
      <div className="wrl">胜率 WIN RATE</div>
      <div className="ft"><div><i>{mode === 'monthly' ? '月度场次' : '赛季场次'}</i>{formatNumber(stats.games)}</div><div><i>冠军次数</i>{formatNumber(stats.championships)}</div><div><i>综合积分</i>{formatNumber(stats.points)}</div></div>
    </div>
  })}</div>
}

export function LeaderboardTable({ players, ranks, mode, actions, onOpen }: ViewProps & { ranks: Map<string, number>; actions: Actions }) {
  return <div className="tbl-card"><table><thead><tr>
    <th>排名</th><th>变动</th><th>玩家 ID</th><th>个人 Title</th><th>{mode === 'monthly' ? '月度场次' : '赛季场次'}</th><th>胜场</th><th>败场</th><th>冠军</th><th>胜率</th><th>累计获取空屋币</th><th>积分</th>{actions.editable && <th>操作</th>}
  </tr></thead><tbody>{players.length ? players.map(player => {
    const rank = ranks.get(player.id) || 1
    const stats = statsFor(player, mode)
    const rate = winRate(stats)
    return <tr key={player.id}>
      <td><span className={`medal ${rank <= 3 ? `m${rank}` : 'mN'}`}>{rank}</span></td>
      <td><Change value={stats.rankChange} /></td>
      <td><div className="plyr"><Avatar player={player} /><div><div className="nm"><PlayerName player={player} onOpen={onOpen} /></div>{player.title && <div className="tg">{player.title}</div>}</div></div></td>
      <td className="personal-title-cell">{player.personal_title || '—'}</td>
      <td>{formatNumber(stats.games)}</td><td>{formatNumber(stats.wins)}</td><td>{formatNumber(stats.games - stats.wins)}</td>
      <td className="cr">♛ {formatNumber(stats.championships)}</td>
      <td><div className={`wrbar ${rank <= 3 ? 'top3' : ''}`}><div className="bar"><i style={{ width: `${Math.min(rate, 100)}%` }} /></div><span className="pct">{rate.toFixed(1)}%</span></div></td>
      <td className="coins">◈ {formatNumber(stats.coins)}</td>
      <td className="pts">{formatNumber(stats.points)}</td>
      {actions.editable && <td><RowActions player={player} actions={actions} /></td>}
    </tr>
  }) : <tr><td colSpan={actions.editable ? 12 : 11}><div className="empty">没有匹配的玩家</div></td></tr>}</tbody></table>
    <div className="legend"><span><i className="chg up">▲</i>排名上升</span><span><i className="chg down">▼</i>排名下降</span><span><i className="chg same">—</i>排名不变</span><span><i className="gold">♛</i>冠军次数</span><span><i className="gold">◈</i>累计获取空屋币</span></div>
  </div>
}

export function LeaderboardCards({ players, ranks, mode, actions, onOpen }: ViewProps & { ranks: Map<string, number>; actions: Actions }) {
  if (!players.length) return <div className="grid"><div className="empty">没有匹配的玩家</div></div>
  return <div className="grid">{players.map(player => {
    const rank = ranks.get(player.id) || 1
    const stats = statsFor(player, mode)
    const rate = winRate(stats)
    const radius = 27
    const circumference = 2 * Math.PI * radius
    return <div className="gc" key={player.id}>
      <div className="top"><span className="no">NO.{String(rank).padStart(2, '0')}</span><RowActions player={player} actions={actions} /><Change value={stats.rankChange} /></div>
      <div className="mid"><Avatar player={player} /><div><div className="nm"><PlayerName player={player} onOpen={onOpen} /></div>{player.title && <div className="tg">{player.title}</div>}</div></div>
      <div className="ring"><svg width="64" height="64"><circle cx="32" cy="32" r={radius} fill="none" stroke="rgba(255,255,255,.07)" strokeWidth="5" /><circle cx="32" cy="32" r={radius} fill="none" stroke={PALETTE[player.color_index][1]} strokeWidth="5" strokeLinecap="round" strokeDasharray={circumference} strokeDashoffset={circumference * (1 - Math.min(rate, 100) / 100)} /></svg><div className="rv">{rate.toFixed(0)}%</div></div>
      <div className="wlf">胜 <b>{formatNumber(stats.wins)}</b> / 负 <b>{formatNumber(stats.games - stats.wins)}</b> · 冠军 <b>{formatNumber(stats.championships)}</b> 次</div>
      <div className="ft"><div><i>场次</i>{formatNumber(stats.games)}</div><div><i>胜率</i>{rate.toFixed(1)}%</div><div><i>积分</i>{formatNumber(stats.points)}</div><div><i>累计获取空屋币</i>{formatNumber(stats.coins)}</div></div>
    </div>
  })}</div>
}
