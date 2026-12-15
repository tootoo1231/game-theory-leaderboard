use chrono::DateTime;
use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use uuid::Uuid;

pub const MAX_ENTRIES: usize = 10_000;
pub const MAX_GAMES_PER_PLAYER: usize = 5_000;
const MAX_COUNTER: i64 = 2_000_000_000;

fn new_id() -> String {
    Uuid::new_v4().simple().to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct GameRecord {
    #[serde(default = "new_id")]
    pub id: String,
    pub played_at: String,
    #[serde(default)]
    pub won: bool,
    pub rank: i64,
    pub participants: i64,
    #[serde(default)]
    pub coins: i64,
    #[serde(default)]
    pub points: i64,
    #[serde(default)]
    pub note: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct PlayerInput {
    pub player: String,
    #[serde(default)]
    pub title: String,
    #[serde(default)]
    pub personal_title: String,
    #[serde(default)]
    pub avatar: String,
    #[serde(default)]
    pub anonymous: bool,
    #[serde(default)]
    pub month_games: i64,
    #[serde(default)]
    pub month_wins: i64,
    #[serde(default)]
    pub month_championships: i64,
    #[serde(default)]
    pub month_points: i64,
    #[serde(default)]
    pub month_rank_change: i64,
    #[serde(default)]
    pub month_coins: i64,
    pub total_games: i64,
    pub wins: i64,
    #[serde(default)]
    pub championships: i64,
    pub points: i64,
    #[serde(default)]
    pub rank_change: i64,
    #[serde(default)]
    pub total_coins: i64,
    #[serde(default)]
    pub color_index: i64,
    #[serde(default)]
    pub games: Vec<GameRecord>,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
pub struct Player {
    pub id: String,
    pub player: String,
    pub title: String,
    pub personal_title: String,
    pub avatar: String,
    pub anonymous: bool,
    pub month_games: i64,
    pub month_wins: i64,
    pub month_championships: i64,
    pub month_points: i64,
    pub month_rank_change: i64,
    pub month_coins: i64,
    pub total_games: i64,
    pub wins: i64,
    pub championships: i64,
    pub points: i64,
    pub rank_change: i64,
    pub total_coins: i64,
    pub color_index: i64,
    pub month_key: String,
    pub season_key: String,
    pub games: Vec<GameRecord>,
    pub updated_at: String,
}

impl Player {
    /// Anonymous mode is enforced at the public API boundary, not only in CSS.
    pub fn public_view(mut self) -> Self {
        self.games.clear();
        if self.anonymous {
            self.player = "匿名".into();
            self.title.clear();
            self.personal_title.clear();
            self.avatar = "匿".into();
        }
        self
    }

    pub fn public_profile(mut self) -> Self {
        if self.anonymous {
            self.player = "匿名".into();
            self.title.clear();
            self.personal_title.clear();
            self.avatar = "匿".into();
        }
        self
    }
}

#[derive(Debug, Deserialize)]
#[serde(tag = "action", rename_all = "snake_case")]
pub enum ManageRequest {
    Validate,
    List,
    Profile { player: String },
    Replace { entries: Vec<PlayerInput> },
    Upsert { entry: PlayerInput },
    Delete { player: String },
    SetAnonymous { player: String, anonymous: bool },
    RecordGame { player: String, game: GameRecord },
    ResetSeason { season: String },
}

fn text_len(value: &str) -> usize {
    value.chars().count()
}

pub fn validate_game(game: &GameRecord) -> Result<(), String> {
    if game.id.is_empty() || text_len(&game.id) > 64 {
        return Err("对局 ID 无效".into());
    }
    DateTime::parse_from_rfc3339(&game.played_at).map_err(|_| "对局时间必须是 RFC 3339 格式".to_string())?;
    if game.rank < 1 || game.participants < game.rank || game.participants > 100_000 {
        return Err("对局名次或参赛人数无效".into());
    }
    if !(0..=MAX_COUNTER).contains(&game.coins) || !(-MAX_COUNTER..=MAX_COUNTER).contains(&game.points) {
        return Err("对局空屋币或积分超出有效范围".into());
    }
    if text_len(&game.note) > 200 {
        return Err("对局备注不能超过 200 个字符".into());
    }
    Ok(())
}

pub fn validate_player(entry: &PlayerInput) -> Result<(), String> {
    if entry.player.is_empty() || entry.player.trim() != entry.player {
        return Err("玩家名称不能为空，且首尾不能包含空白字符".into());
    }
    if text_len(&entry.player) > 80 || text_len(&entry.title) > 80 || text_len(&entry.personal_title) > 80 {
        return Err(format!("玩家「{}」的名称、称号或个人 Title 超过 80 个字符", entry.player));
    }
    if text_len(&entry.avatar) > 8 {
        return Err(format!("玩家「{}」的头像字超过 8 个字符", entry.player));
    }
    let counters = [
        entry.month_games, entry.month_wins, entry.month_championships,
        entry.total_games, entry.wins, entry.championships,
        entry.month_coins, entry.total_coins,
    ];
    if counters.iter().any(|value| !(0..=MAX_COUNTER).contains(value)) {
        return Err(format!("玩家「{}」的场次、冠军次数或空屋币超出有效范围", entry.player));
    }
    if entry.month_wins > entry.month_games || entry.wins > entry.total_games {
        return Err(format!("玩家「{}」的胜场不能大于总场次", entry.player));
    }
    let signed = [entry.month_points, entry.month_rank_change, entry.points, entry.rank_change];
    if signed.iter().any(|value| !(-MAX_COUNTER..=MAX_COUNTER).contains(value)) {
        return Err(format!("玩家「{}」的积分或排名变动超出有效范围", entry.player));
    }
    if !(0..=11).contains(&entry.color_index) {
        return Err(format!("玩家「{}」的头像配色必须在 0 到 11 之间", entry.player));
    }
    if entry.games.len() > MAX_GAMES_PER_PLAYER {
        return Err(format!("玩家「{}」的对局历史超过 {MAX_GAMES_PER_PLAYER} 条", entry.player));
    }
    for game in &entry.games {
        validate_game(game)?;
    }
    Ok(())
}

pub fn validate_entries(entries: &[PlayerInput]) -> Result<(), String> {
    if entries.len() > MAX_ENTRIES {
        return Err(format!("单次最多导入 {MAX_ENTRIES} 条记录"));
    }
    let mut players = HashSet::with_capacity(entries.len());
    for entry in entries {
        validate_player(entry)?;
        if !players.insert(entry.player.as_str()) {
            return Err(format!("玩家名称重复：{}", entry.player));
        }
    }
    Ok(())
}

pub fn validate_season(season: &str) -> Result<(), String> {
    if season.is_empty() || season.trim() != season || text_len(season) > 24 {
        return Err("赛季标识不能为空、不能含首尾空白，且最长 24 个字符".into());
    }
    Ok(())
}
