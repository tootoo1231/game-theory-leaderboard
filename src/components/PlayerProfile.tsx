import { allTimeStats, monthlySummaries } from '../lib/data'
import { formatGameTime, formatNumber, statsFor, winRate } from '../lib/presentation'
import type { Player } from '../lib/types'
import { Avatar } from './Views'

export default function PlayerProfile({ player, loading, error, isAdmin, onBack, onEdit, onRecord }: {
  player: Player | null
  loading: boolean
  error: string
  isAdmin: boolean
  onBack: () => void
  onEdit: (player: Player) => void
  onRecord: (player: Player) => void
}) {
  if (loading) return <div className="profile"><button className="btn" onClick={onBack}>← 返回榜单</button><div className="empty">正在读取个人战绩…</div></div>
  if (error || !player) return <div className="profile"><button className="btn" onClick={onBack}>← 返回榜单</button><div className="state-banner error">{error || '玩家不存在'}</div></div>

  const monthly = statsFor(player, 'monthly')
  const season = statsFor(player, 'season')
  const allTime = allTimeStats(player.games)
  const summaries = monthlySummaries(player.games)
  const games = [...player.games].sort((a, b) => b.played_at.localeCompare(a.played_at))
  return <div className="profile">
    <div className="profile-toolbar"><button className="btn" onClick={onBack}>← 返回榜单</button>{isAdmin && <div className="profile-actions"><button className="btn" onClick={() => onEdit(player)}>设置个人资料</button><button className="btn primary" onClick={() => onRecord(player)}>＋ 补录对局</button></div>}</div>
    <section className="profile-hero"><Avatar player={player} /><div className="profile-identity"><div className="eyebrow">PLAYER PERFORMANCE PROFILE</div><h1>{player.personal_title || '个人战绩详情'}</h1><div className="profile-id">个人 ID：<strong>{player.player}</strong>{player.anonymous && <span className="anonymous-badge">匿名</span>}</div>{player.title && <div className="profile-title">个人称号：{player.title}</div>}{player.personal_title && <div className="profile-title">个人 Title：{player.personal_title}</div>}</div><div className="profile-periods"><span>月度周期 {player.month_key}</span><span>赛季 {player.season_key}</span></div></section>

    <div className="sec"><h2>周期战绩</h2><span>MONTHLY & SEASON</span></div>
    <div className="stats profile-stats">
      <div className="stat c1"><div className="lb">本月场次</div><div className="vl">{formatNumber(monthly.games)}<small>场</small></div><div className="nt">月度榜单，跨月自动重置</div></div>
      <div className="stat c2"><div className="lb">本月胜率</div><div className="vl">{winRate(monthly).toFixed(1)}<small>%</small></div><div className="nt">胜 {monthly.wins} / 负 {monthly.games - monthly.wins}</div></div>
      <div className="stat c3"><div className="lb">本月累计获取空屋币</div><div className="vl">{formatNumber(monthly.coins)}<small>枚</small></div><div className="nt">本月累计获得</div></div>
      <div className="stat c4"><div className="lb">本月积分</div><div className="vl">{formatNumber(monthly.points)}</div><div className="nt">月度榜排名依据</div></div>
      <div className="stat c1"><div className="lb">赛季累计场次</div><div className="vl">{formatNumber(season.games)}<small>场</small></div><div className="nt">当前 {player.season_key} 赛季</div></div>
      <div className="stat c2"><div className="lb">赛季累计胜率</div><div className="vl">{winRate(season).toFixed(1)}<small>%</small></div><div className="nt">胜 {season.wins} / 负 {season.games - season.wins}</div></div>
      <div className="stat c3"><div className="lb">赛季累计获取空屋币</div><div className="vl">{formatNumber(season.coins)}<small>枚</small></div><div className="nt">当前赛季累计获得</div></div>
      <div className="stat c4"><div className="lb">赛季冠军</div><div className="vl">{formatNumber(season.championships)}<small>次</small></div><div className="nt">赛季积分 {formatNumber(season.points)}</div></div>
    </div>

    <div className="alltime-strip"><div><span>已记录历史对局</span><strong>{formatNumber(allTime.games)} 场</strong></div><div><span>历史累计胜率</span><strong>{winRate(allTime).toFixed(1)}%</strong></div><div><span>历史累计获取空屋币</span><strong>{formatNumber(allTime.coins)} 枚</strong></div><div><span>历史第一名</span><strong>{formatNumber(allTime.championships)} 次</strong></div></div>

    <div className="sec"><h2>逐月表现</h2><span>MONTHLY HISTORY</span></div>
    <div className="tbl-card profile-table"><table><thead><tr><th>月份</th><th>场次</th><th>胜场</th><th>胜率</th><th>累计获取空屋币</th></tr></thead><tbody>{summaries.length ? summaries.map(summary => <tr key={summary.month}><td>{summary.month}</td><td>{summary.games}</td><td>{summary.wins}</td><td>{winRate(summary).toFixed(1)}%</td><td className="coins">◈ {formatNumber(summary.coins)}</td></tr>) : <tr><td colSpan={5}><div className="empty">暂无可统计的历史对局</div></td></tr>}</tbody></table></div>

    <div className="sec"><h2>历史游戏情况</h2><span>MATCH HISTORY · {games.length} 场</span></div>
    <div className="tbl-card profile-table"><table><thead><tr><th>时间</th><th>结果</th><th>对应名次</th><th>积分</th><th>累计获取空屋币</th><th>游戏名称</th></tr></thead><tbody>{games.length ? games.map(game => <tr key={game.id}><td>{formatGameTime(game.played_at)}</td><td><span className={`game-result ${game.won ? 'won' : 'lost'}`}>{game.won ? '胜利' : '失败'}</span></td><td>第 {game.rank} / {game.participants} 名</td><td>{game.points > 0 ? '+' : ''}{formatNumber(game.points)}</td><td className="coins">◈ {formatNumber(game.coins)}</td><td className="game-note">{game.note || '—'}</td></tr>) : <tr><td colSpan={6}><div className="empty">暂无对局明细{isAdmin ? '，可点击右上角「补录对局」' : ''}</div></td></tr>}</tbody></table></div>
  </div>
}
