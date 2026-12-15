use serde::{Deserialize, Serialize};
use std::collections::HashSet;

pub const MAX_ENTRIES: usize = 10_000;
const MAX_COUNTER: i64 = 2_000_000_000;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct PlayerInput {
    pub player: String,
    #[serde(default)]
    pub title: String,
    #[serde(default)]
    pub avatar: String,
    pub total_games: i64,
    pub wins: i64,
    #[serde(default)]
    pub championships: i64,
    pub points: i64,
    #[serde(default)]
    pub rank_change: i64,
    #[serde(default)]
    pub color_index: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct Player {
    pub player: String,
    pub title: String,
    pub avatar: String,
    pub total_games: i64,
    pub wins: i64,
    pub championships: i64,
    pub points: i64,
    pub rank_change: i64,
    pub color_index: i64,
    pub updated_at: String,
}

#[derive(Debug, Deserialize)]
#[serde(tag = "action", rename_all = "snake_case")]
pub enum ManageRequest {
    Validate,
    Replace { entries: Vec<PlayerInput> },
    Upsert { entry: PlayerInput },
    Delete { player: String },
}

fn text_len(value: &str) -> usize {
    value.chars().count()
}

pub fn validate_player(entry: &PlayerInput) -> Result<(), String> {
    if entry.player.is_empty() || entry.player.trim() != entry.player {
        return Err("玩家名称不能为空，且首尾不能包含空白字符".into());
    }
    if text_len(&entry.player) > 80 || text_len(&entry.title) > 80 {
        return Err(format!("玩家「{}」的名称或称号超过 80 个字符", entry.player));
    }
    if text_len(&entry.avatar) > 8 {
        return Err(format!("玩家「{}」的头像字超过 8 个字符", entry.player));
    }
    let counters = [entry.total_games, entry.wins, entry.championships];
    if counters.iter().any(|value| !(0..=MAX_COUNTER).contains(value)) {
        return Err(format!("玩家「{}」的场次或冠军次数超出有效范围", entry.player));
    }
    if entry.wins > entry.total_games {
        return Err(format!("玩家「{}」的胜场不能大于总场次", entry.player));
    }
    if !(-MAX_COUNTER..=MAX_COUNTER).contains(&entry.points)
        || !(-MAX_COUNTER..=MAX_COUNTER).contains(&entry.rank_change)
    {
        return Err(format!("玩家「{}」的积分或排名变动超出有效范围", entry.player));
    }
    if !(0..=11).contains(&entry.color_index) {
        return Err(format!("玩家「{}」的头像配色必须在 0 到 11 之间", entry.player));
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
