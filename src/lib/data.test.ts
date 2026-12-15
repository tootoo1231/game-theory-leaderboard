import { describe, expect, it } from 'vitest'
import { normalizePlayer, parseCsv, parseJson, rankPlayers, toCsv, toJson, validateEntries } from './data'

const record = { player: '孤影丶Aleph', title: '宗师', avatar: '孤', total_games: 20, wins: 15, championships: 3, points: 1000, rank_change: 2, color_index: 4 }

describe('榜单导入导出', () => {
  it('兼容原 HTML 的 JSON 字段，并将玩家标识作为字符串保留', () => {
    const [entry] = parseJson('[{"name":"001","tag":"宗师","av":"零","total":10,"win":6,"champ":1,"pts":900,"chg":-1,"ci":2}]')
    expect(entry).toEqual({ player: '001', title: '宗师', avatar: '零', total_games: 10, wins: 6, championships: 1, points: 900, rank_change: -1, color_index: 2 })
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

describe('排名规则', () => {
  it('依次比较积分、胜率、冠军次数与总场次', () => {
    const lowRate = { ...record, player: '低胜率', total_games: 10, wins: 5 }
    const highRate = { ...record, player: '高胜率', total_games: 10, wins: 8 }
    expect(rankPlayers([lowRate, highRate]).map(entry => entry.player)).toEqual(['高胜率', '低胜率'])
  })
})
