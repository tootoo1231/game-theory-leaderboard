import type { Player, PlayerInput } from './types'

const MAX_COUNTER = 2_000_000_000
export const MAX_ENTRIES = 10_000

type UnknownRecord = Record<string, unknown>

function asText(value: unknown): string {
  return value == null ? '' : String(value).trim()
}

function asNumber(value: unknown, fallback = 0): number {
  if (value == null || value === '') return fallback
  return typeof value === 'number' ? value : Number(String(value).trim())
}

export function normalizePlayer(value: unknown): PlayerInput {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('每条玩家记录都必须是对象')
  }
  const record = value as UnknownRecord
  const entry: PlayerInput = {
    player: asText(record.player ?? record.name),
    title: asText(record.title ?? record.tag),
    avatar: asText(record.avatar ?? record.av),
    total_games: asNumber(record.total_games ?? record.total, Number.NaN),
    wins: asNumber(record.wins ?? record.win, Number.NaN),
    championships: asNumber(record.championships ?? record.champ),
    points: asNumber(record.points ?? record.pts, Number.NaN),
    rank_change: asNumber(record.rank_change ?? record.chg),
    color_index: asNumber(record.color_index ?? record.ci),
  }
  if (!entry.avatar) entry.avatar = Array.from(entry.player)[0] || ''
  return entry
}

export function validateEntries(entries: PlayerInput[]): void {
  if (entries.length > MAX_ENTRIES) throw new Error(`单次最多导入 ${MAX_ENTRIES} 条记录`)
  const names = new Set<string>()
  for (const entry of entries) {
    if (!entry.player || entry.player.trim() !== entry.player) {
      throw new Error('玩家名称不能为空，且首尾不能包含空白字符')
    }
    if (Array.from(entry.player).length > 80 || Array.from(entry.title).length > 80) {
      throw new Error(`玩家「${entry.player}」的名称或称号超过 80 个字符`)
    }
    if (Array.from(entry.avatar).length > 8) throw new Error(`玩家「${entry.player}」的头像字过长`)
    const numeric = [entry.total_games, entry.wins, entry.championships, entry.points, entry.rank_change, entry.color_index]
    if (numeric.some(value => !Number.isSafeInteger(value))) {
      throw new Error(`玩家「${entry.player}」包含无效数字`)
    }
    if (entry.total_games < 0 || entry.total_games > MAX_COUNTER || entry.wins < 0 || entry.wins > MAX_COUNTER || entry.championships < 0 || entry.championships > MAX_COUNTER) {
      throw new Error(`玩家「${entry.player}」的场次或冠军次数超出有效范围`)
    }
    if (entry.wins > entry.total_games) throw new Error(`玩家「${entry.player}」的胜场不能大于总场次`)
    if (Math.abs(entry.points) > MAX_COUNTER || Math.abs(entry.rank_change) > MAX_COUNTER) {
      throw new Error(`玩家「${entry.player}」的积分或排名变动超出有效范围`)
    }
    if (entry.color_index < 0 || entry.color_index > 11) throw new Error(`玩家「${entry.player}」的头像配色无效`)
    if (names.has(entry.player)) throw new Error(`玩家名称重复：${entry.player}`)
    names.add(entry.player)
  }
}

export function rankPlayers<T extends PlayerInput>(entries: T[]): T[] {
  return [...entries].sort((a, b) => {
    const aRate = a.total_games ? a.wins / a.total_games : 0
    const bRate = b.total_games ? b.wins / b.total_games : 0
    return b.points - a.points || bRate - aRate || b.championships - a.championships || b.total_games - a.total_games || a.player.localeCompare(b.player)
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
      if (char === '"' && source[index + 1] === '"') {
        cell += '"'
        index += 1
      } else if (char === '"') quoted = false
      else cell += char
    } else if (char === '"') quoted = true
    else if (char === ',') {
      row.push(cell)
      cell = ''
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && source[index + 1] === '\n') index += 1
      row.push(cell)
      if (row.some(value => value.trim() !== '')) rows.push(row)
      row = []
      cell = ''
    } else cell += char
  }
  if (quoted) throw new Error('CSV 存在未闭合的引号')
  row.push(cell)
  if (row.some(value => value.trim() !== '')) rows.push(row)
  return rows
}

const HEADER_ALIASES: Record<string, string> = {
  player: 'player', name: 'player', 玩家: 'player', 玩家id: 'player',
  title: 'title', tag: 'title', 称号: 'title', 头衔: 'title',
  avatar: 'avatar', av: 'avatar', 头像字: 'avatar',
  totalgames: 'total_games', total: 'total_games', 总场次: 'total_games',
  wins: 'wins', win: 'wins', 胜场: 'wins',
  championships: 'championships', champ: 'championships', 冠军: 'championships', 冠军次数: 'championships',
  points: 'points', pts: 'points', 综合积分: 'points', 积分: 'points',
  rankchange: 'rank_change', chg: 'rank_change', 排名变动: 'rank_change',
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
    try {
      return normalizePlayer(record)
    } catch (error) {
      throw new Error(`CSV 第 ${rowIndex + 2} 行：${(error as Error).message}`)
    }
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
  const header = ['玩家', '称号', '头像字', '总场次', '胜场', '冠军次数', '综合积分', '排名变动', '头像配色']
  const rows = entries.map(entry => [entry.player, entry.title, entry.avatar, entry.total_games, entry.wins, entry.championships, entry.points, entry.rank_change, entry.color_index])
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

export function exportEntries(entries: Player[]): void {
  const ranked = rankPlayers(entries)
  download(toCsv(ranked), '博弈之巅排行榜.csv', 'text/csv;charset=utf-8')
  download(toJson(ranked), '博弈之巅排行榜.json', 'application/json;charset=utf-8')
}
