export type BoardMode = 'monthly' | 'season'

export type GameRecord = {
  id: string
  played_at: string
  won: boolean
  rank: number
  participants: number
  coins: number
  points: number
  note: string
}

export type PlayerInput = {
  player: string
  title: string
  personal_title: string
  avatar: string
  anonymous: boolean
  month_games: number
  month_wins: number
  month_championships: number
  month_points: number
  month_rank_change: number
  month_coins: number
  total_games: number
  wins: number
  championships: number
  points: number
  rank_change: number
  total_coins: number
  color_index: number
  games: GameRecord[]
}

export type Player = PlayerInput & {
  id: string
  month_key: string
  season_key: string
  updated_at: string
}

export type ListResponse = {
  entries: Player[]
  updated_at: string
  month: string
  season: string
}

export type ProfileResponse = { entry: Player }
export type MutationResponse = { ok: boolean; count: number }

export type ManageRequest =
  | { action: 'validate' }
  | { action: 'list' }
  | { action: 'profile'; player: string }
  | { action: 'replace'; entries: PlayerInput[] }
  | { action: 'upsert'; entry: PlayerInput }
  | { action: 'delete'; player: string }
  | { action: 'set_anonymous'; player: string; anonymous: boolean }
  | { action: 'record_game'; player: string; game: GameRecord }
  | { action: 'reset_season'; season: string }
