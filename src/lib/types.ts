export type PlayerInput = {
  player: string
  title: string
  avatar: string
  total_games: number
  wins: number
  championships: number
  points: number
  rank_change: number
  color_index: number
}

export type Player = PlayerInput & { updated_at: string }

export type ListResponse = {
  entries: Player[]
  updated_at: string
}

export type ManageRequest =
  | { action: 'validate' }
  | { action: 'replace'; entries: PlayerInput[] }
  | { action: 'upsert'; entry: PlayerInput }
  | { action: 'delete'; player: string }
