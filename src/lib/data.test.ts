import { describe, expect, it } from 'vitest'
import { allTimeStats, monthlySummaries, normalizePlayer, parseCsv, parseJson, rankPlayers, toCsv, toJson, validateEntries } from './data'
import type { PlayerInput } from './types'

const record: PlayerInput = {
  player: '孤影丶Aleph', title: '宗师', personal_title: '策略研究员', avatar: '孤', anonymous: false,
  month_games: 8, month_wins: 6, month_championships: 2, month_points: 500, month_rank_change: 1, month_coins: 80,
  total_games: 20, wins: 15, championships: 3, points: 1000, rank_change: 2, total_coins: 200, color_index: 4, games: [],
}

describe('榜单导入导出', () => {
  it('兼容原 HTML 的 JSON 字段，并将玩家标识作为字符串保留', () => {
    const [entry] = parseJson('[{"name":"001","tag":"宗师","av":"零","total":10,"win":6,"champ":1,"pts":900,"chg":-1,"ci":2}]')
    expect(entry).toEqual({
      player: '001', title: '宗师', personal_title: '', avatar: '零', anonymous: false,
      month_games: 10, month_wins: 6, month_championships: 1, month_points: 900, month_rank_change: -1, month_coins: 0,
      total_games: 10, wins: 6, championships: 1, points: 900, rank_change: -1, total_coins: 0, color_index: 2, games: [],
    })
  })

  it('CSV 可处理 BOM、逗号、双引号并无损往返普通文本', () => {
    const entries = [{ ...record, player: '玩家,甲', title: '他说"你好"' }]
    const csv = toCsv(entries)
    expect(csv.charCodeAt(0)).toBe(0xFEFF)
    expect(parseCsv(csv)).toEqual(entries)
  })

  it('JSON 导出保持完整字段', () => {
    expect(parseJson(toJson([record]))).toEqual([record])
  })

  it('拒绝重复名称、非法数字和胜场超过总场次', () => {
    expect(() => validateEntries([record, record])).toThrow('重复')
    expect(() => validateEntries([{ ...record, wins: 21 }])).toThrow('胜场')
    expect(() => normalizePlayer({ ...record, points: 'not-a-number' })).not.toThrow()
    expect(() => validateEntries([normalizePlayer({ ...record, points: 'not-a-number' })])).toThrow('无效数字')
  })

  it('CSV 导出防止电子表格公式注入', () => {
    expect(toCsv([{ ...record, player: '=HYPERLINK("bad")' }])).toContain('"\'=HYPERLINK')
  })
})

describe('排名与个人战绩统计', () => {
  it('依次比较积分、胜率、冠军次数与总场次', () => {
    const lowRate = { ...record, player: '低胜率', total_games: 10, wins: 5 }
    const highRate = { ...record, player: '高胜率', total_games: 10, wins: 8 }
    expect(rankPlayers([lowRate, highRate]).map(entry => entry.player)).toEqual(['高胜率', '低胜率'])
  })

  it('月度榜和赛季榜使用各自独立的积分', () => {
    const monthlyLeader = { ...record, player: '月度第一', month_points: 1200, points: 100 }
    const seasonLeader = { ...record, player: '赛季第一', month_points: 100, points: 1200 }
    expect(rankPlayers([seasonLeader, monthlyLeader], 'monthly')[0].player).toBe('月度第一')
    expect(rankPlayers([monthlyLeader, seasonLeader], 'season')[0].player).toBe('赛季第一')
  })

  it('逐月汇总和历史累计以北京时间及对局明细计算', () => {
    const games = [
      { id: 'g1', played_at: '2026-11-30T16:30:00.000Z', won: true, rank: 1, participants: 8, coins: 20, points: 100, note: '' },
      { id: 'g2', played_at: '2026-12-01T02:00:00.000Z', won: false, rank: 3, participants: 8, coins: 5, points: 20, note: '' },
    ]
    expect(monthlySummaries(games)).toEqual([
      { month: '2026-12', games: 2, wins: 1, coins: 25 },
    ])
    expect(allTimeStats(games)).toEqual({ games: 2, wins: 1, coins: 25, championships: 1 })
  })
})
