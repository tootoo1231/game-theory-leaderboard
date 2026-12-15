use crate::domain::{validate_entries, validate_player, Player, PlayerInput};
use chrono::Utc;
use rusqlite::{params, Connection};
use std::{path::Path, time::Duration};

const SCHEMA: &str = r#"
CREATE TABLE IF NOT EXISTS leaderboard_entries (
    player        TEXT PRIMARY KEY NOT NULL,
    title         TEXT NOT NULL DEFAULT '',
    avatar        TEXT NOT NULL DEFAULT '',
    total_games   INTEGER NOT NULL CHECK (total_games >= 0),
    wins          INTEGER NOT NULL CHECK (wins >= 0 AND wins <= total_games),
    championships INTEGER NOT NULL DEFAULT 0 CHECK (championships >= 0),
    points        INTEGER NOT NULL,
    rank_change   INTEGER NOT NULL DEFAULT 0,
    color_index   INTEGER NOT NULL DEFAULT 0 CHECK (color_index BETWEEN 0 AND 11),
    updated_at    TEXT NOT NULL
) WITHOUT ROWID
"#;

const DEMO_DATA: &str = include_str!("../../examples/leaderboard.json");

pub fn initialize_path(path: &Path, seed_demo: bool) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let mut connection = open(path)?;
    connection
        .execute_batch("PRAGMA journal_mode = WAL;")
        .map_err(|e| e.to_string())?;
    initialize_connection(&mut connection, seed_demo)
}

fn open(path: &Path) -> Result<Connection, String> {
    let connection = Connection::open(path).map_err(|e| e.to_string())?;
    connection
        .busy_timeout(Duration::from_secs(5))
        .map_err(|e| e.to_string())?;
    Ok(connection)
}

fn initialize_connection(connection: &mut Connection, seed_demo: bool) -> Result<(), String> {
    connection.execute_batch(SCHEMA).map_err(|e| e.to_string())?;
    if seed_demo {
        let count: i64 = connection
            .query_row("SELECT COUNT(*) FROM leaderboard_entries", [], |row| row.get(0))
            .map_err(|e| e.to_string())?;
        if count == 0 {
            let entries: Vec<PlayerInput> = serde_json::from_str(DEMO_DATA).map_err(|e| e.to_string())?;
            replace(connection, &entries)?;
        }
    }
    Ok(())
}

pub fn list_path(path: &Path) -> Result<Vec<Player>, String> {
    list(&open(path)?)
}

fn list(connection: &Connection) -> Result<Vec<Player>, String> {
    let mut statement = connection
        .prepare(
            "SELECT player, title, avatar, total_games, wins, championships, points,
                    rank_change, color_index, updated_at
             FROM leaderboard_entries
             ORDER BY points DESC,
                      CASE WHEN total_games = 0 THEN 0.0 ELSE CAST(wins AS REAL) / total_games END DESC,
                      championships DESC, total_games DESC, player ASC",
        )
        .map_err(|e| e.to_string())?;
    let rows = statement
        .query_map([], |row| {
            Ok(Player {
                player: row.get(0)?,
                title: row.get(1)?,
                avatar: row.get(2)?,
                total_games: row.get(3)?,
                wins: row.get(4)?,
                championships: row.get(5)?,
                points: row.get(6)?,
                rank_change: row.get(7)?,
                color_index: row.get(8)?,
                updated_at: row.get(9)?,
            })
        })
        .map_err(|e| e.to_string())?;
    rows.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
}

pub fn replace_path(path: &Path, entries: &[PlayerInput]) -> Result<usize, String> {
    replace(&mut open(path)?, entries)
}

fn replace(connection: &mut Connection, entries: &[PlayerInput]) -> Result<usize, String> {
    validate_entries(entries)?;
    let transaction = connection.transaction().map_err(|e| e.to_string())?;
    transaction
        .execute("DELETE FROM leaderboard_entries", [])
        .map_err(|e| e.to_string())?;
    let now = Utc::now().to_rfc3339();
    for entry in entries {
        insert(&transaction, entry, &now)?;
    }
    transaction.commit().map_err(|e| e.to_string())?;
    Ok(entries.len())
}

fn insert(connection: &Connection, entry: &PlayerInput, now: &str) -> Result<(), String> {
    connection
        .execute(
            "INSERT INTO leaderboard_entries
             (player, title, avatar, total_games, wins, championships, points, rank_change, color_index, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
            params![
                entry.player, entry.title, entry.avatar, entry.total_games, entry.wins,
                entry.championships, entry.points, entry.rank_change, entry.color_index, now
            ],
        )
        .map(|_| ())
        .map_err(|e| e.to_string())
}

pub fn upsert_path(path: &Path, entry: &PlayerInput) -> Result<usize, String> {
    validate_player(entry)?;
    let connection = open(path)?;
    let now = Utc::now().to_rfc3339();
    connection
        .execute(
            "INSERT INTO leaderboard_entries
             (player, title, avatar, total_games, wins, championships, points, rank_change, color_index, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)
             ON CONFLICT(player) DO UPDATE SET
                title = excluded.title, avatar = excluded.avatar,
                total_games = excluded.total_games, wins = excluded.wins,
                championships = excluded.championships, points = excluded.points,
                rank_change = excluded.rank_change, color_index = excluded.color_index,
                updated_at = excluded.updated_at",
            params![
                entry.player, entry.title, entry.avatar, entry.total_games, entry.wins,
                entry.championships, entry.points, entry.rank_change, entry.color_index, now
            ],
        )
        .map_err(|e| e.to_string())?;
    Ok(1)
}

pub fn delete_path(path: &Path, player: &str) -> Result<usize, String> {
    if player.is_empty() || player.trim() != player || player.chars().count() > 80 {
        return Err("无效的玩家名称".into());
    }
    open(path)?
        .execute("DELETE FROM leaderboard_entries WHERE player = ?1", [player])
        .map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn entry(player: &str, points: i64) -> PlayerInput {
        PlayerInput {
            player: player.into(), title: "测试".into(), avatar: player.chars().next().unwrap().to_string(),
            total_games: 10, wins: 6, championships: 1, points, rank_change: 0, color_index: 0,
        }
    }

    #[test]
    fn uses_exactly_one_table_and_plain_string_player_keys() {
        let mut db = Connection::open_in_memory().unwrap();
        initialize_connection(&mut db, false).unwrap();
        replace(&mut db, &[entry("Player", 10), entry("player", 20), entry("孤影丶Aleph", 30)]).unwrap();
        let table_count: i64 = db.query_row(
            "SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'", [], |r| r.get(0)
        ).unwrap();
        assert_eq!(table_count, 1);
        assert_eq!(list(&db).unwrap().len(), 3);
        let stored: String = db.query_row(
            "SELECT player FROM leaderboard_entries WHERE player = ?1", ["孤影丶Aleph"], |r| r.get(0)
        ).unwrap();
        assert_eq!(stored, "孤影丶Aleph");
    }

    #[test]
    fn rejects_invalid_or_duplicate_entries() {
        let mut invalid = entry("甲", 10);
        invalid.wins = 11;
        assert!(validate_entries(&[invalid]).is_err());
        assert!(validate_entries(&[entry("甲", 10), entry("甲", 20)]).is_err());
    }

    #[test]
    fn failed_replacement_leaves_previous_data_untouched() {
        let mut db = Connection::open_in_memory().unwrap();
        initialize_connection(&mut db, false).unwrap();
        replace(&mut db, &[entry("旧数据", 10)]).unwrap();
        let mut invalid = entry("新数据", 20);
        invalid.wins = 99;
        assert!(replace(&mut db, &[invalid]).is_err());
        assert_eq!(list(&db).unwrap()[0].player, "旧数据");
    }
}
