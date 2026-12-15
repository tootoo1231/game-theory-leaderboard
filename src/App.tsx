import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import AdminLogin from './components/AdminLogin'
import ImportDialog from './components/ImportDialog'
import PlayerForm from './components/PlayerForm'
import { LeaderboardCards, LeaderboardTable, Podium } from './components/Views'
import { ApiError, listEntries, manageEntries } from './lib/api'
import { exportEntries, rankPlayers } from './lib/data'
import { formatNumber } from './lib/presentation'
import type { ManageRequest, Player, PlayerInput } from './lib/types'

export default function App({ canManage }: { canManage: boolean }) {
  const [players, setPlayers] = useState<Player[]>([])
  const [updatedAt, setUpdatedAt] = useState('')
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [search, setSearch] = useState('')
  const [view, setView] = useState<'table' | 'card'>('table')
  const [token, setToken] = useState('')
  const [loginOpen, setLoginOpen] = useState(false)
  const [editor, setEditor] = useState<Player | null | undefined>(undefined)
  const [importOpen, setImportOpen] = useState(false)
  const [toast, setToast] = useState('')
  const toastTimer = useRef<number | undefined>(undefined)

  const notify = useCallback((message: string) => {
    window.clearTimeout(toastTimer.current)
    setToast(message)
    toastTimer.current = window.setTimeout(() => setToast(''), 2_600)
  }, [])

  useEffect(() => () => window.clearTimeout(toastTimer.current), [])

  const refresh = useCallback(async (signal?: AbortSignal) => {
    setLoadError('')
    try {
      const response = await listEntries(signal)
      setPlayers(response.entries)
      setUpdatedAt(response.updated_at)
    } catch (reason) {
      if ((reason as Error).name !== 'AbortError') setLoadError((reason as Error).message)
    } finally {
      if (!signal?.aborted) setLoading(false)
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    void refresh(controller.signal)
    return () => controller.abort()
  }, [refresh])

  const ranked = useMemo(() => rankPlayers(players), [players])
  const filtered = useMemo(() => {
    const query = search.trim().toLocaleLowerCase()
    return query ? ranked.filter(player => `${player.player}\n${player.title}`.toLocaleLowerCase().includes(query)) : ranked
  }, [ranked, search])
  const ranks = useMemo(() => new Map(ranked.map((player, index) => [player.player, index + 1])), [ranked])
  const isAdmin = canManage && Boolean(token)
  const actions = {
    editable: isAdmin,
    onEdit: (player: Player) => setEditor(player),
    onDelete: (player: Player) => {
      if (!window.confirm(`确定删除玩家「${player.player}」吗？`)) return
      void mutate({ action: 'delete', player: player.player }).then(() => notify('已删除玩家')).catch(reason => notify((reason as Error).message))
    },
  }

  async function mutate(request: ManageRequest) {
    try {
      await manageEntries(request, token)
      await refresh()
    } catch (reason) {
      if (reason instanceof ApiError && reason.status === 401) {
        setToken('')
        setEditor(undefined)
        setImportOpen(false)
        setLoginOpen(true)
      }
      throw reason
    }
  }

  const login = async (candidate: string) => {
    await manageEntries({ action: 'validate' }, candidate)
    setToken(candidate)
    setLoginOpen(false)
    notify('管理权限已解锁')
  }

  const savePlayer = async (entry: PlayerInput) => {
    await mutate({ action: 'upsert', entry })
    setEditor(undefined)
    notify(editor ? '已保存玩家修改' : '已录入新玩家')
  }

  const importPlayers = async (entries: PlayerInput[]) => {
    await mutate({ action: 'replace', entries })
    setImportOpen(false)
    notify(`已原子导入 ${entries.length} 条记录`)
  }

  const totalGames = players.reduce((sum, player) => sum + player.total_games, 0)
  const totalWins = players.reduce((sum, player) => sum + player.wins, 0)
  const totalChampions = players.reduce((sum, player) => sum + player.championships, 0)
  const averageRate = totalGames ? (totalWins / totalGames * 100).toFixed(1) : '0.0'
  const champions = players.filter(player => player.championships > 0).length

  return <div className="wrap">
    <header>
      <div className="logo">★</div>
      <div className="title"><h1>博弈之巅 · 玩家排行榜</h1><p>Player Game Theory Leaderboard / Season 12</p></div>
      <div className="hd-right">
        <span className={`access ${isAdmin ? 'admin' : ''}`}>{isAdmin ? '管理模式' : '只读访问'}</span>
        <span className="season">S12 · 巅峰赛季</span>
        <input className="search" aria-label="搜索玩家" placeholder="🔍 搜索玩家 ID / 昵称" value={search} onChange={event => setSearch(event.target.value)} />
        {canManage && !token && <button className="btn primary" onClick={() => setLoginOpen(true)}>管理登录</button>}
        {isAdmin && <>
          <button className="btn primary" onClick={() => setEditor(null)}>＋ 录入玩家</button>
          <button className="btn" onClick={() => setImportOpen(true)}>批量导入</button>
          <button className="btn" onClick={() => { exportEntries(players); notify('已导出 CSV 与 JSON 文件') }}>导出榜单</button>
          <button className="btn ghost" title="退出管理模式" onClick={() => { setToken(''); notify('已退出管理模式') }}>退出管理</button>
        </>}
      </div>
    </header>

    {loadError && <div className="state-banner error" role="alert"><span>榜单加载失败：{loadError}</span><button className="btn ghost" onClick={() => { setLoading(true); void refresh() }}>重试</button></div>}
    {loading && <div className="state-banner">正在从服务端读取榜单…</div>}

    <div className="stats">
      <div className="stat c1"><div className="lb">参赛玩家</div><div className="vl">{formatNumber(players.length)}<small>人</small></div><div className="nt">本赛季在册对战玩家</div></div>
      <div className="stat c2"><div className="lb">累计对局</div><div className="vl">{formatNumber(totalGames)}<small>场</small></div><div className="nt">全服累计对局场次</div></div>
      <div className="stat c3"><div className="lb">平均胜率</div><div className="vl">{averageRate}<small>%</small></div><div className="nt">全服对局加权均值</div></div>
      <div className="stat c4"><div className="lb">冠军产生</div><div className="vl">{formatNumber(totalChampions)}<small>次</small></div><div className="nt">共 {champions} 人曾夺冠</div></div>
    </div>

    <div className="sec"><h2>赛季三甲</h2><span>TOP 3 · 根据综合积分</span><span className="right">{updatedAt ? `数据更新于 ${new Date(updatedAt).toLocaleString('zh-CN', { hour12: false })}` : '暂无更新记录'}</span></div>
    <Podium players={ranked} />

    <div className="sec"><h2>完整排行榜</h2><span>Full Ranking</span><div className="right"><div className="toggle"><button className={view === 'table' ? 'on' : ''} onClick={() => setView('table')}>经典表格</button><button className={view === 'card' ? 'on' : ''} onClick={() => setView('card')}>紧凑卡片</button></div></div></div>
    {view === 'table' ? <LeaderboardTable players={filtered} ranks={ranks} actions={actions} /> : <LeaderboardCards players={filtered} ranks={ranks} actions={actions} />}

    <footer>排名规则：按综合积分降序；积分相同则依次比较胜率 → 冠军次数 → 总场次。胜率 = 胜场 ÷ 总场次，保留 1 位小数。<br />数据由服务端 SQLite 单表统一保存 · 玩家名称仅为字符串，不关联网站注册用户 · 普通访客只读</footer>

    {loginOpen && <AdminLogin onClose={() => setLoginOpen(false)} onLogin={login} />}
    {editor !== undefined && <PlayerForm key={editor?.player || 'new'} player={editor} onClose={() => setEditor(undefined)} onSave={savePlayer} />}
    {importOpen && <ImportDialog currentCount={players.length} onClose={() => setImportOpen(false)} onImport={importPlayers} />}
    <div className={`toast ${toast ? 'show' : ''}`} role="status" aria-live="polite">{toast}</div>
  </div>
}
