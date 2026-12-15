import { act } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mountLeaderboard } from './mount'

const player = {
  id: '0123456789abcdef0123456789abcdef', player: '只读玩家', title: '宗师', personal_title: '个人 Title', avatar: '只', anonymous: false,
  month_games: 4, month_wins: 3, month_championships: 1, month_points: 50, month_rank_change: 0, month_coins: 30,
  total_games: 10, wins: 7, championships: 1, points: 100, rank_change: 0, total_coins: 70, color_index: 0,
  month_key: '2026-12', season_key: 'S12', games: [], updated_at: '2026-12-15T02:00:00Z',
}
const cleanups: Array<() => void> = []

afterEach(() => {
  while (cleanups.length) cleanups.pop()?.()
  document.body.innerHTML = ''
})

async function mount(canManage: boolean) {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ entries: [player], updated_at: player.updated_at }), { status: 200, headers: { 'Content-Type': 'application/json' } })))
  const container = document.createElement('div')
  document.body.appendChild(container)
  let cleanup = () => {}
  await act(async () => {
    cleanup = mountLeaderboard(container, { canManage })
  })
  cleanups.push(() => { act(() => cleanup()) })
  const host = container.querySelector('[data-game-theory-leaderboard]') as HTMLElement
  return host.shadowRoot as ShadowRoot
}

describe('唯一挂载接口的权限呈现', () => {
  it('默认只读，不显示任何管理按钮或操作列', async () => {
    const shadow = await mount(false)
    expect(shadow.textContent).toContain('只读玩家')
    expect(shadow.textContent).toContain('只读访问')
    expect(shadow.textContent).not.toContain('管理登录')
    expect(shadow.textContent).not.toContain('批量导入')
    expect(shadow.textContent).not.toContain('操作')
  })

  it('宿主授予功能权限后仅显示登录入口，验证前仍不显示写入控件', async () => {
    const shadow = await mount(true)
    expect(shadow.textContent).toContain('管理登录')
    expect(shadow.textContent).not.toContain('批量导入')
    expect(shadow.textContent).not.toContain('＋ 录入玩家')
    expect(fetch).toHaveBeenCalledWith('/api/leaderboard', expect.objectContaining({ headers: { Accept: 'application/json' } }))
  })
})
