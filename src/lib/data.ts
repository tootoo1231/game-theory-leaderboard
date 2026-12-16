import type { BoardMode, GameRecord, Player, PlayerInput } from './types'

const MAX_COUNTER = 2_000_000_000
export const MAX_ENTRIES = 10_000
export const MAX_GAMES_PER_PLAYER = 5_000

type UnknownRecord = Record<string, unknown>

function asText(value: unknown): string {
  return value == null ? '' : String(value).trim()
}

function asNumber(value: unknown, fallback = 0): number {
  if (value == null || value === '') return fallback
  return typeof value === 'number' ? value : Number(String(value).trim())
}

function asBoolean(value: unknown): boolean {
  return value === true || value === 1 || value === '1' || value === 'true' || value === '是'
}

export function newGameId(): string {
  return globalThis.crypto?.randomUUID?.().replaceAll('-', '') || `${Date.now()}${Math.random().toString(16).slice(2)}`
}

export function normalizeGame(value: unknown): GameRecord {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('每条对局记录都必须是对象')
  const record = value as UnknownRecord
  const parsedDate = new Date(asText(record.played_at ?? record.date))
  return {
    id: asText(record.id) || newGameId(),
    played_at: Number.isNaN(parsedDate.getTime()) ? '' : parsedDate.toISOString(),
    won: asBoolean(record.won ?? record.win),
    rank: asNumber(record.rank, Number.NaN),
    participants: asNumber(record.participants, Number.NaN),
    coins: asNumber(record.coins),
    points: asNumber(record.points),
    note: asText(record.note),
  }
}

export function normalizePlayer(value: unknown): PlayerInput {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('每条玩家记录都必须是对象')
  const record = value as UnknownRecord
  const games = record.games == null ? [] : (Array.isArray(record.games) ? record.games.map(normalizeGame) : (() => { throw new Error('games 必须是对局数组') })())
  const entry: PlayerInput = {
    player: asText(record.player ?? record.name),
    title: asText(record.title ?? record.tag),
    personal_title: asText(record.personal_title ?? record.personalTitle),
    avatar: asText(record.avatar ?? record.av),
    anonymous: asBoolean(record.anonymous),
    month_games: asNumber(record.month_games ?? record.total_games ?? record.total, Number.NaN),
    month_wins: asNumber(record.month_wins ?? record.wins ?? record.win, Number.NaN),
    month_championships: asNumber(record.month_championships ?? record.championships ?? record.champ),
    month_points: asNumber(record.month_points ?? record.points ?? record.pts, Number.NaN),
    month_rank_change: asNumber(record.month_rank_change ?? record.rank_change ?? record.chg),
    month_coins: asNumber(record.month_coins ?? record.total_coins ?? record.coins),
    total_games: asNumber(record.total_games ?? record.total, Number.NaN),
    wins: asNumber(record.wins ?? record.win, Number.NaN),
    championships: asNumber(record.championships ?? record.champ),
    points: asNumber(record.points ?? record.pts, Number.NaN),
    rank_change: asNumber(record.rank_change ?? record.chg),
    total_coins: asNumber(record.total_coins ?? record.coins),
    color_index: asNumber(record.color_index ?? record.ci),
    games,
  }
  if (!entry.avatar) entry.avatar = Array.from(entry.player)[0] || ''
  return entry
}

export function validateGame(game: GameRecord): void {
  if (!game.id || Array.from(game.id).length > 64) throw new Error('对局 ID 无效')
  if (!game.played_at || Number.isNaN(new Date(game.played_at).getTime())) throw new Error('对局时间无效')
  const numeric = [game.rank, game.participants, game.coins, game.points]
  if (numeric.some(value => !Number.isSafeInteger(value))) throw new Error('对局名次、人数、空屋币和积分必须是有效整数')
  if (game.rank < 1 || game.participants < game.rank || game.participants > 100_000) throw new Error('对局名次或参赛人数无效')
  if (game.coins < 0 || game.coins > MAX_COUNTER || Math.abs(game.points) > MAX_COUNTER) throw new Error('对局空屋币或积分超出有效范围')
  if (Array.from(game.note).length > 200) throw new Error('对局备注不能超过 200 个字符')
}

export function validateEntries(entries: PlayerInput[]): void {
  if (entries.length > MAX_ENTRIES) throw new Error(`单次最多导入 ${MAX_ENTRIES} 条记录`)
  const names = new Set<string>()
  for (const entry of entries) {
    if (!entry.player || entry.player.trim() !== entry.player) throw new Error('玩家名称不能为空，且首尾不能包含空白字符')
    if (Array.from(entry.player).length > 80 || Array.from(entry.title).length > 80 || Array.from(entry.personal_title).length > 80) {
      throw new Error(`玩家「${entry.player}」的名称、称号或个人 Title 超过 80 个字符`)
    }
    if (Array.from(entry.avatar).length > 8) throw new Error(`玩家「${entry.player}」的头像字过长`)
    const numeric = [
      entry.month_games, entry.month_wins, entry.month_championships, entry.month_points, entry.month_rank_change, entry.month_coins,
      entry.total_games, entry.wins, entry.championships, entry.points, entry.rank_change, entry.total_coins, entry.color_index,
    ]
    if (numeric.some(value => !Number.isSafeInteger(value))) throw new Error(`玩家「${entry.player}」包含无效数字`)
    const counters = [entry.month_games, entry.month_wins, entry.month_championships, entry.month_coins, entry.total_games, entry.wins, entry.championships, entry.total_coins]
    if (counters.some(value => value < 0 || value > MAX_COUNTER)) throw new Error(`玩家「${entry.player}」的场次、冠军次数或空屋币超出有效范围`)
    if (entry.month_wins > entry.month_games || entry.wins > entry.total_games) throw new Error(`玩家「${entry.player}」的胜场不能大于总场次`)
    if ([entry.month_points, entry.month_rank_change, entry.points, entry.rank_change].some(value => Math.abs(value) > MAX_COUNTER)) {
      throw new Error(`玩家「${entry.player}」的积分或排名变动超出有效范围`)
    }
    if (entry.color_index < 0 || entry.color_index > 11) throw new Error(`玩家「${entry.player}」的头像配色无效`)
    if (entry.games.length > MAX_GAMES_PER_PLAYER) throw new Error(`玩家「${entry.player}」的对局历史超过 ${MAX_GAMES_PER_PLAYER} 条`)
    entry.games.forEach(validateGame)
    if (names.has(entry.player)) throw new Error(`玩家名称重复：${entry.player}`)
    names.add(entry.player)
  }
}

export function rankPlayers<T extends PlayerInput>(entries: T[], mode: BoardMode = 'season'): T[] {
  const stats = (entry: T) => mode === 'monthly' ? {
    games: entry.month_games, wins: entry.month_wins, championships: entry.month_championships, points: entry.month_points,
  } : { games: entry.total_games, wins: entry.wins, championships: entry.championships, points: entry.points }
  return [...entries].sort((a, b) => {
    const aStats = stats(a)
    const bStats = stats(b)
    const aRate = aStats.games ? aStats.wins / aStats.games : 0
    const bRate = bStats.games ? bStats.wins / bStats.games : 0
    return bStats.points - aStats.points || bRate - aRate || bStats.championships - aStats.championships || bStats.games - aStats.games || a.player.localeCompare(b.player)
  })
}

export function parseJson(text: string): PlayerInput[] {
  const value = JSON.parse(text.replace(/^\uFEFF/, '')) as unknown
  const container = value && typeof value === 'object' && !Array.isArray(value) ? (value as UnknownRecord).entries : null
  const records: unknown[] | null = Array.isArray(value) ? value : (Array.isArray(container) ? container : null)
  if (!records) throw new Error('JSON 必须是玩家数组，或包含 entries 数组')
  const entries = records.map(normalizePlayer)
  validateEntries(entries)
  return entries
}

function csvRows(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  const source = text.replace(/^\uFEFF/, '')
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index]
    if (quoted) {
      if (char === '"' && source[index + 1] === '"') { cell += '"'; index += 1 } else if (char === '"') quoted = false
      else cell += char
    } else if (char === '"') quoted = true
    else if (char === ',') { row.push(cell); cell = '' }
    else if (char === '\n' || char === '\r') {
      if (char === '\r' && source[index + 1] === '\n') index += 1
      row.push(cell)
      if (row.some(value => value.trim() !== '')) rows.push(row)
      row = []; cell = ''
    } else cell += char
  }
  if (quoted) throw new Error('CSV 存在未闭合的引号')
  row.push(cell)
  if (row.some(value => value.trim() !== '')) rows.push(row)
  return rows
}

const HEADER_ALIASES: Record<string, string> = {
  player: 'player', name: 'player', 玩家: 'player', 玩家id: 'player',
  title: 'title', tag: 'title', 称号: 'title', 头衔: 'title', 个人称号: 'title',
  personaltitle: 'personal_title', 个人title: 'personal_title',
  avatar: 'avatar', av: 'avatar', 头像字: 'avatar', anonymous: 'anonymous', 匿名: 'anonymous',
  monthgames: 'month_games', 月度场次: 'month_games', monthwins: 'month_wins', 月度胜场: 'month_wins',
  monthchampionships: 'month_championships', 月度冠军: 'month_championships', monthpoints: 'month_points', 月度积分: 'month_points',
  monthrankchange: 'month_rank_change', 月度排名变动: 'month_rank_change', monthcoins: 'month_coins', 月度空屋币: 'month_coins', 月度累计获取空屋币: 'month_coins',
  totalgames: 'total_games', total: 'total_games', 总场次: 'total_games', 赛季场次: 'total_games',
  wins: 'wins', win: 'wins', 胜场: 'wins', 赛季胜场: 'wins',
  championships: 'championships', champ: 'championships', 冠军: 'championships', 冠军次数: 'championships', 赛季冠军: 'championships',
  points: 'points', pts: 'points', 综合积分: 'points', 积分: 'points', 赛季积分: 'points',
  rankchange: 'rank_change', chg: 'rank_change', 排名变动: 'rank_change', 赛季排名变动: 'rank_change',
  totalcoins: 'total_coins', coins: 'total_coins', 空屋币: 'total_coins', 累计获取空屋币: 'total_coins', 赛季空屋币: 'total_coins', 赛季累计获取空屋币: 'total_coins',
  colorindex: 'color_index', ci: 'color_index', 头像配色: 'color_index',
}

export function parseCsv(text: string): PlayerInput[] {
  const rows = csvRows(text)
  if (rows.length < 2) throw new Error('CSV 至少需要表头和一行玩家数据')
  const headers = rows[0].map(header => HEADER_ALIASES[header.trim().toLowerCase().replace(/[\s_]/g, '')] || '')
  for (const required of ['player', 'total_games', 'wins', 'points']) {
    if (!headers.includes(required)) throw new Error(`CSV 缺少必填列：${required}`)
  }
  const entries = rows.slice(1).map((row, rowIndex) => {
    if (row.length !== rows[0].length) throw new Error(`CSV 第 ${rowIndex + 2} 行的列数与表头不一致`)
    const record: UnknownRecord = {}
    headers.forEach((header, index) => { if (header) record[header] = row[index] })
    try { return normalizePlayer(record) } catch (error) { throw new Error(`CSV 第 ${rowIndex + 2} 行：${(error as Error).message}`) }
  })
  validateEntries(entries)
  return entries
}

export async function parseImportFile(file: File): Promise<PlayerInput[]> {
  const text = await file.text()
  const looksJson = file.name.toLowerCase().endsWith('.json') || /^[\s\uFEFF]*[[{]/.test(text)
  return looksJson ? parseJson(text) : parseCsv(text)
}

function spreadsheetSafe(value: string): string {
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value
}

function csvCell(value: string | number): string {
  const text = typeof value === 'string' ? spreadsheetSafe(value) : String(value)
  return `"${text.replace(/"/g, '""')}"`
}

export function toCsv(entries: PlayerInput[]): string {
  const header = ['玩家', '个人称号', '个人Title', '头像字', '匿名', '月度场次', '月度胜场', '月度冠军', '月度积分', '月度排名变动', '月度累计获取空屋币', '赛季场次', '赛季胜场', '赛季冠军', '赛季积分', '赛季排名变动', '赛季累计获取空屋币', '头像配色']
  const rows = entries.map(entry => [entry.player, entry.title, entry.personal_title, entry.avatar, entry.anonymous ? '是' : '否', entry.month_games, entry.month_wins, entry.month_championships, entry.month_points, entry.month_rank_change, entry.month_coins, entry.total_games, entry.wins, entry.championships, entry.points, entry.rank_change, entry.total_coins, entry.color_index])
  return `\uFEFF${[header, ...rows].map(row => row.map(csvCell).join(',')).join('\r\n')}`
}

export function toJson(entries: PlayerInput[]): string {
  return JSON.stringify(entries, null, 2)
}

function download(content: string, name: string, type: string): void {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = name
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 2_000)
}

export function exportEntries(entries: Player[], mode: BoardMode): void {
  const ranked = rankPlayers(entries, mode)
  const label = mode === 'monthly' ? '月度榜单' : '历史总榜'
  download(toCsv(ranked), `博弈之巅${label}.csv`, 'text/csv;charset=utf-8')
  download(toJson(ranked), `博弈之巅${label}.json`, 'application/json;charset=utf-8')
}

export function monthlySummaries(games: GameRecord[]) {
  const months = new Map<string, { month: string; games: number; wins: number; coins: number }>()
  for (const game of games) {
    const parts = new Intl.DateTimeFormat('en', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit' }).formatToParts(new Date(game.played_at))
    const year = parts.find(part => part.type === 'year')?.value || '未知'
    const month = parts.find(part => part.type === 'month')?.value || '未知'
    const key = `${year}-${month}`
    const current = months.get(key) || { month: key, games: 0, wins: 0, coins: 0 }
    current.games += 1
    current.wins += game.won ? 1 : 0
    current.coins += game.coins
    months.set(key, current)
  }
  return [...months.values()].sort((a, b) => b.month.localeCompare(a.month))
}

export function allTimeStats(games: GameRecord[]) {
  return games.reduce((stats, game) => ({
    games: stats.games + 1,
    wins: stats.wins + (game.won ? 1 : 0),
    coins: stats.coins + game.coins,
    championships: stats.championships + (game.rank === 1 ? 1 : 0),
  }), { games: 0, wins: 0, coins: 0, championships: 0 })
}
