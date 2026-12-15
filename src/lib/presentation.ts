import type { BoardMode, PlayerInput } from './types'

export const PALETTE = [
  ['#7c3aed', '#a78bfa'], ['#0891b2', '#22d3ee'], ['#d97706', '#fbbf24'],
  ['#db2777', '#f472b6'], ['#059669', '#34d399'], ['#2563eb', '#60a5fa'],
  ['#dc2626', '#f87171'], ['#7c2d12', '#fb923c'], ['#4d7c0f', '#a3e635'],
  ['#0f766e', '#2dd4bf'], ['#9333ea', '#c084fc'], ['#475569', '#94a3b8'],
]

export const formatNumber = (value: number) => value.toLocaleString('en-US')
export const winRate = (stats: { games: number; wins: number }) => stats.games ? stats.wins / stats.games * 100 : 0

export function statsFor(player: PlayerInput, mode: BoardMode) {
  return mode === 'monthly' ? {
    games: player.month_games,
    wins: player.month_wins,
    championships: player.month_championships,
    points: player.month_points,
    rankChange: player.month_rank_change,
    coins: player.month_coins,
  } : {
    games: player.total_games,
    wins: player.wins,
    championships: player.championships,
    points: player.points,
    rankChange: player.rank_change,
    coins: player.total_coins,
  }
}

export function formatGameTime(value: string): string {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString('zh-CN', { hour12: false })
}
