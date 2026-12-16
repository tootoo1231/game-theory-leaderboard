import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import AdminLogin from './components/AdminLogin'
import GameForm from './components/GameForm'
import ImportDialog from './components/ImportDialog'
import PlayerForm from './components/PlayerForm'
import PlayerProfile from './components/PlayerProfile'
import SeasonForm from './components/SeasonForm'
import { LeaderboardCards, LeaderboardTable, Podium } from './components/Views'
import { ApiError, getPublicProfile, listEntries, manageEntries } from './lib/api'
import { exportEntries, rankPlayers } from './lib/data'
import { formatNumber, statsFor } from './lib/presentation'
import type { BoardMode, GameRecord, ListResponse, ManageRequest, Player, PlayerInput, ProfileResponse } from './lib/types'

export default function App({ canManage }: { canManage: boolean }) {
  const [players, setPlayers] = useState<Player[]>([])
  const [updatedAt, setUpdatedAt] = useState('')
  const [month, setMonth] = useState('')
  const [season, setSeason] = useState('')
  const [mode, setMode] = useState<BoardMode>('monthly')
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [search, setSearch] = useState('')
  const [view, setView] = useState<'table' | 'card'>('table')
  const [token, setToken] = useState('')
  const [loginOpen, setLoginOpen] = useState(false)
  const [editor, setEditor] = useState<Player | null | undefined>(undefined)
  const [recordFor, setRecordFor] = useState<Player | null>(null)
  const [importOpen, setImportOpen] = useState(false)
  const [seasonOpen, setSeasonOpen] = useState(false)
  const [profile, setProfile] = useState<Player | null>(null)
  const [profileVisible, setProfileVisible] = useState(false)
  const [profileLoading, setProfileLoading] = useState(false)
  const [profileError, setProfileError] = useState('')
  const [toast, setToast] = useState('')
  const toastTimer = useRef<number | undefined>(undefined)
  const isAdmin = canManage && Boolean(token)

  const notify = useCallback((message: string) => {
    window.clearTimeout(toastTimer.current)
    setToast(message)
    toastTimer.current = window.setTimeout(() => setToast(''), 2_600)
  }, [])
  useEffect(() => () => window.clearTimeout(toastTimer.current), [])

  const closeProfile = useCallback(() => {
    setProfileVisible(false)
    setProfile(null)
    setProfileError('')
  }, [])

  const refresh = useCallback(async (signal?: AbortSignal) => {
    setLoadError('')
    try {
      const response = isAdmin ? await manageEntries<ListResponse>({ action: 'list' }, token) : await listEntries(signal)
      setPlayers(response.entries)
      setUpdatedAt(response.updated_at)
      setMonth(response.month)
      setSeason(response.season)
    } catch (reason) {
      if ((reason as Error).name === 'AbortError') return
      if (reason instanceof ApiError && reason.status === 401) {
        setToken('')
        closeProfile()
      }
      setLoadError((reason as Error).message)
    } finally {
      if (!signal?.aborted) setLoading(false)
    }
  }, [isAdmin, token, closeProfile])

  useEffect(() => {
    const controller = new AbortController()
    void refresh(controller.signal)
    return () => controller.abort()
  }, [refresh])

  const ranked = useMemo(() => rankPlayers(players, mode), [players, mode])
  const filtered = useMemo(() => {
    const query = search.trim().toLocaleLowerCase()
    return query ? ranked.filter(player => `${player.player}\n${player.title}\n${player.personal_title}`.toLocaleLowerCase().includes(query)) : ranked
  }, [ranked, search])
  const ranks = useMemo(() => new Map(ranked.map((player, index) => [player.id, index + 1])), [ranked])

  const openProfile = useCallback(async (player: Player) => {
    setProfileVisible(true)
    setProfileLoading(true)
    setProfileError('')
    setProfile(null)
    try {
      const response = isAdmin ? await manageEntries<ProfileResponse>({ action: 'profile', player: player.player }, token) : await getPublicProfile(player.id)
      setProfile(response.entry)
    } catch (reason) {
      setProfileError((reason as Error).message)
    } finally {
      setProfileLoading(false)
    }
  }, [isAdmin, token])

  async function mutate(request: ManageRequest) {
    try {
      await manageEntries(request, token)
      await refresh()
    } catch (reason) {
      if (reason instanceof ApiError && reason.status === 401) {
        setToken('')
        setEditor(undefined)
        setRecordFor(null)
        setImportOpen(false)
        setSeasonOpen(false)
        closeProfile()
        setLoginOpen(true)
      }
      throw reason
    }
  }

  const actions = {
    editable: isAdmin,
    onEdit: (player: Player) => setEditor(player),
    onRecord: (player: Player) => setRecordFor(player),
    onToggleAnonymous: (player: Player) => {
      void mutate({ action: 'set_anonymous', player: player.player, anonymous: !player.anonymous })
        .then(() => {
          notify(player.anonymous ? '已取消匿名，公开显示玩家资料' : '已显示为匿名，成绩与排名保持不变')
          if (profileVisible) void openProfile(player)
        })
        .catch(reason => notify((reason as Error).message))
    },
    onDelete: (player: Player) => {
      if (!window.confirm(`确定删除玩家「${player.player}」及其对局历史吗？`)) return
      void mutate({ action: 'delete', player: player.player }).then(() => {
        if (profileVisible) closeProfile()
        notify('已删除玩家')
      }).catch(reason => notify((reason as Error).message))
    },
  }

  const login = async (candidate: string) => {
    await manageEntries({ action: 'validate' }, candidate)
    setToken(candidate)
    setLoginOpen(false)
    notify('管理权限已解锁')
  }

  const savePlayer = async (entry: PlayerInput) => {
    const editing = editor
    await mutate({ action: 'upsert', entry })
    setEditor(undefined)
    notify(editing ? '已保存玩家资料与成绩' : '已录入新玩家')
    if (profileVisible && editing) void openProfile(editing)
  }

  const recordGame = async (game: GameRecord) => {
    if (!recordFor) return
    const player = recordFor
    await mutate({ action: 'record_game', player: player.player, game })
    setRecordFor(null)
    notify('对局已保存，月度与赛季数据已同步更新')
    if (profileVisible) void openProfile(player)
  }

  const importPlayers = async (entries: PlayerInput[]) => {
    await mutate({ action: 'replace', entries })
    setImportOpen(false)
    closeProfile()
    notify(`已原子导入 ${entries.length} 条记录`)
  }

  const resetSeason = async (nextSeason: string) => {
    await mutate({ action: 'reset_season', season: nextSeason })
    setSeasonOpen(false)
    closeProfile()
    notify(`已切换至 ${nextSeason}，历史总榜已重置`)
  }

  const totals = useMemo(() => players.reduce((sum, player) => {
    const stats = statsFor(player, mode)
    return { games: sum.games + stats.games, wins: sum.wins + stats.wins, coins: sum.coins + stats.coins, championships: sum.championships + stats.championships }
  }, { games: 0, wins: 0, coins: 0, championships: 0 }), [players, mode])
  const averageRate = totals.games ? (totals.wins / totals.games * 100).toFixed(1) : '0.0'
  const boardName = mode === 'monthly' ? '月度战绩榜' : '历史总榜'

  return <div className="wrap">
    {profileVisible ? <PlayerProfile player={profile} loading={profileLoading} error={profileError} isAdmin={isAdmin} onBack={closeProfile} onEdit={setEditor} onRecord={setRecordFor} /> : <>
      <header>
        <div className="logo">★</div>
        <div className="title"><h1>博弈之巅 · 玩家排行榜</h1><p>Player Game Theory Leaderboard / {season || 'Season'}</p></div>
        <div className="hd-right">
          <span className={`access ${isAdmin ? 'admin' : ''}`}>{isAdmin ? '管理模式' : '只读访问'}</span>
          <span className="season">{season || '—'} · {month || '—'}</span>
          <input className="search" aria-label="搜索玩家" placeholder="🔍 搜索玩家 ID / 称号 / Title" value={search} onChange={event => setSearch(event.target.value)} />
          {canManage && !token && <button className="btn primary" onClick={() => setLoginOpen(true)}>管理登录</button>}
          {isAdmin && <>
            <button className="btn primary" onClick={() => setEditor(null)}>＋ 录入玩家</button>
            <button className="btn" onClick={() => setImportOpen(true)}>批量导入</button>
            <button className="btn" onClick={() => { exportEntries(players, mode); notify(`已导出${boardName} CSV 与 JSON`) }}>导出当前榜</button>
            <button className="btn" onClick={() => setSeasonOpen(true)}>赛季设置</button>
            <button className="btn ghost" title="退出管理模式" onClick={() => { setToken(''); closeProfile(); notify('已退出管理模式') }}>退出管理</button>
          </>}
        </div>
      </header>

      <div className="board-tabs" role="tablist" aria-label="榜单周期">
        <button role="tab" aria-selected={mode === 'monthly'} className={mode === 'monthly' ? 'active' : ''} onClick={() => setMode('monthly')}><strong>{month || '本月'} · 月度战绩榜</strong><span>北京时间跨月自动重置</span></button>
        <button role="tab" aria-selected={mode === 'season'} className={mode === 'season' ? 'active' : ''} onClick={() => setMode('season')}><strong>{season || '当前赛季'} · 历史总榜</strong><span>赛季切换时重置，对局历史保留</span></button>
      </div>

      {loadError && <div className="state-banner error" role="alert"><span>榜单加载失败：{loadError}</span><button className="btn ghost" onClick={() => { setLoading(true); void refresh() }}>重试</button></div>}
      {loading && <div className="state-banner">正在从服务端读取榜单…</div>}

      <div className="stats">
        <div className="stat c1"><div className="lb">上榜玩家</div><div className="vl">{formatNumber(players.length)}<small>人</small></div><div className="nt">匿名玩家保留原排名</div></div>
        <div className="stat c2"><div className="lb">{mode === 'monthly' ? '本月累计对局' : '赛季累计对局'}</div><div className="vl">{formatNumber(totals.games)}<small>场</small></div><div className="nt">全服累计对局场次</div></div>
        <div className="stat c3"><div className="lb">平均胜率</div><div className="vl">{averageRate}<small>%</small></div><div className="nt">全服对局加权均值</div></div>
        <div className="stat c4"><div className="lb">累计获取空屋币</div><div className="vl">{formatNumber(totals.coins)}<small>枚</small></div><div className="nt">同期冠军共 {formatNumber(totals.championships)} 次</div></div>
      </div>

      <div className="sec"><h2>{mode === 'monthly' ? '月度三甲' : '赛季三甲'}</h2><span>TOP 3 · 根据综合积分</span><span className="right">{updatedAt ? `数据更新于 ${new Date(updatedAt).toLocaleString('zh-CN', { hour12: false })}` : '暂无更新记录'}</span></div>
      <Podium players={ranked} mode={mode} onOpen={openProfile} />

      <div className="sec"><h2>{boardName}</h2><span>Full Ranking · 点击玩家查看个人战绩</span><div className="right"><div className="toggle"><button className={view === 'table' ? 'on' : ''} onClick={() => setView('table')}>经典表格</button><button className={view === 'card' ? 'on' : ''} onClick={() => setView('card')}>紧凑卡片</button></div></div></div>
      {view === 'table' ? <LeaderboardTable players={filtered} ranks={ranks} mode={mode} actions={actions} onOpen={openProfile} /> : <LeaderboardCards players={filtered} ranks={ranks} mode={mode} actions={actions} onOpen={openProfile} />}

      <footer>当前为{boardName}：按综合积分降序；积分相同则依次比较胜率 → 冠军次数 → 场次。匿名只隐藏公开身份，不影响排名。<br />SQLite 单表存储 · 月度榜北京时间跨月自动重置 · 历史总榜随赛季重置 · 玩家 ID 不关联网站注册用户</footer>
    </>}

    {loginOpen && <AdminLogin onClose={() => setLoginOpen(false)} onLogin={login} />}
    {editor !== undefined && <PlayerForm key={editor?.player || 'new'} player={editor} onClose={() => setEditor(undefined)} onSave={savePlayer} />}
    {recordFor && <GameForm player={recordFor} onClose={() => setRecordFor(null)} onSave={recordGame} />}
    {importOpen && <ImportDialog currentCount={players.length} onClose={() => setImportOpen(false)} onImport={importPlayers} />}
    {seasonOpen && <SeasonForm currentSeason={season} onClose={() => setSeasonOpen(false)} onReset={resetSeason} />}
    <div className={`toast ${toast ? 'show' : ''}`} role="status" aria-live="polite">{toast}</div>
  </div>
}
