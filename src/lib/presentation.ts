export const PALETTE = [
  ['#7c3aed', '#a78bfa'], ['#0891b2', '#22d3ee'], ['#d97706', '#fbbf24'],
  ['#db2777', '#f472b6'], ['#059669', '#34d399'], ['#2563eb', '#60a5fa'],
  ['#dc2626', '#f87171'], ['#7c2d12', '#fb923c'], ['#4d7c0f', '#a3e635'],
  ['#0f766e', '#2dd4bf'], ['#9333ea', '#c084fc'], ['#475569', '#94a3b8'],
]

export const formatNumber = (value: number) => value.toLocaleString('en-US')
export const winRate = (player: { total_games: number; wins: number }) => player.total_games ? player.wins / player.total_games * 100 : 0
