use crate::domain::{validate_entries, validate_game, validate_player, validate_season, GameRecord, Player, PlayerInput};
use chrono::{DateTime, FixedOffset, Utc};
use rusqlite::{params, Connection, Row};
use std::{collections::HashSet, path::Path, time::Duration};
use uuid::Uuid;

const SCHEMA: &str = r#"
CREATE TABLE IF NOT EXISTS leaderboard_entries (
    public_id          TEXT NOT NULL,
    player             TEXT PRIMARY KEY NOT NULL,
    title              TEXT NOT NULL DEFAULT '',
    personal_title     TEXT NOT NULL DEFAULT '',
    avatar             TEXT NOT NULL DEFAULT '',
    anonymous          INTEGER NOT NULL DEFAULT 0 CHECK (anonymous IN (0, 1)),
    month_games        INTEGER NOT NULL DEFAULT 0 CHECK (month_games >= 0),
    month_wins         INTEGER NOT NULL DEFAULT 0 CHECK (month_wins >= 0 AND month_wins <= month_games),
    month_championships INTEGER NOT NULL DEFAULT 0 CHECK (month_championships >= 0),
    month_points       INTEGER NOT NULL DEFAULT 0,
    month_rank_change  INTEGER NOT NULL DEFAULT 0,
    month_coins        INTEGER NOT NULL DEFAULT 0 CHECK (month_coins >= 0),
    total_games        INTEGER NOT NULL DEFAULT 0 CHECK (total_games >= 0),
    wins               INTEGER NOT NULL DEFAULT 0 CHECK (wins >= 0 AND wins <= total_games),
    championships      INTEGER NOT NULL DEFAULT 0 CHECK (championships >= 0),
    points             INTEGER NOT NULL DEFAULT 0,
    rank_change        INTEGER NOT NULL DEFAULT 0,
    total_coins        INTEGER NOT NULL DEFAULT 0 CHECK (total_coins >= 0),
    color_index        INTEGER NOT NULL DEFAULT 0 CHECK (color_index BETWEEN 0 AND 11),
    month_key          TEXT NOT NULL DEFAULT '',
    season_key         TEXT NOT NULL DEFAULT '',
    games_json         TEXT NOT NULL DEFAULT '[]',
    updated_at         TEXT NOT NULL
) WITHOUT ROWID
"#;

const COLUMNS: &str = "public_id, player, title, personal_title, avatar, anonymous,
    month_games, month_wins, month_championships, month_points, month_rank_change, month_coins,
    total_games, wins, championships, points, rank_change, total_coins, color_index,
    month_key, season_key, games_json, updated_at";
const DEMO_DATA: &str = include_str!("../../examples/leaderboard.json");

pub struct LeaderboardData {
    pub entries: Vec<Player>,
    pub season: String,
}

pub fn initialize_path(path: &Path, seed_demo: bool, month: &str, default_season: &str) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let mut connection = open(path)?;
    connection.execute_batch("PRAGMA journal_mode = WAL;").map_err(|e| e.to_string())?;
    initialize_connection(&mut connection, seed_demo, month, default_season)
}

fn open(path: &Path) -> Result<Connection, String> {
    let connection = Connection::open(path).map_err(|e| e.to_string())?;
    connection.busy_timeout(Duration::from_secs(5)).map_err(|e| e.to_string())?;
    Ok(connection)
}

fn initialize_connection(connection: &mut Connection, seed_demo: bool, month: &str, default_season: &str) -> Result<(), String> {
    connection.execute_batch(SCHEMA).map_err(|e| e.to_string())?;
    migrate_columns(connection, month, default_season)?;
    if seed_demo {
        let count: i64 = connection.query_row("SELECT COUNT(*) FROM leaderboard_entries", [], |row| row.get(0)).map_err(|e| e.to_string())?;
        if count == 0 {
            let mut entries: Vec<PlayerInput> = serde_json::from_str(DEMO_DATA).map_err(|e| e.to_string())?;
            for entry in &mut entries {
                if entry.month_games == 0 && entry.total_games > 0 {
                    entry.month_games = entry.total_games;
                    entry.month_wins = entry.wins;
                    entry.month_championships = entry.championships;
                    entry.month_points = entry.points;
                    entry.month_rank_change = entry.rank_change;
                }
            }
            replace_in(connection, &entries, month, default_season)?;
        }
    }
    Ok(())
}

fn migrate_columns(connection: &Connection, month: &str, default_season: &str) -> Result<(), String> {
    let mut statement = connection.prepare("PRAGMA table_info(leaderboard_entries)").map_err(|e| e.to_string())?;
    let columns = statement.query_map([], |row| row.get::<_, String>(1)).map_err(|e| e.to_string())?
        .collect::<Result<HashSet<_>, _>>().map_err(|e| e.to_string())?;
    let migrations = [
        ("public_id", "TEXT NOT NULL DEFAULT ''"),
        ("personal_title", "TEXT NOT NULL DEFAULT ''"),
        ("anonymous", "INTEGER NOT NULL DEFAULT 0"),
        ("month_games", "INTEGER NOT NULL DEFAULT 0"),
        ("month_wins", "INTEGER NOT NULL DEFAULT 0"),
        ("month_championships", "INTEGER NOT NULL DEFAULT 0"),
        ("month_points", "INTEGER NOT NULL DEFAULT 0"),
        ("month_rank_change", "INTEGER NOT NULL DEFAULT 0"),
        ("month_coins", "INTEGER NOT NULL DEFAULT 0"),
        ("total_coins", "INTEGER NOT NULL DEFAULT 0"),
        ("month_key", "TEXT NOT NULL DEFAULT ''"),
        ("season_key", "TEXT NOT NULL DEFAULT ''"),
        ("games_json", "TEXT NOT NULL DEFAULT '[]'"),
    ];
    for (name, definition) in migrations {
        if !columns.contains(name) {
            connection.execute_batch(&format!("ALTER TABLE leaderboard_entries ADD COLUMN {name} {definition}"))
                .map_err(|e| e.to_string())?;
        }
    }
    if !columns.contains("month_key") {
        connection.execute(
            "UPDATE leaderboard_entries SET month_games=total_games, month_wins=wins,
             month_championships=championships, month_points=points, month_rank_change=rank_change, month_key=?1",
            [month],
        ).map_err(|e| e.to_string())?;
    }
    connection.execute("UPDATE leaderboard_entries SET season_key=?1 WHERE season_key=''", [default_season]).map_err(|e| e.to_string())?;

    let missing_ids = connection.query_row("SELECT COUNT(*) FROM leaderboard_entries WHERE public_id=''", [], |row| row.get::<_, i64>(0)).map_err(|e| e.to_string())?;
    if missing_ids > 0 {
        let mut query = connection.prepare("SELECT player FROM leaderboard_entries WHERE public_id=''").map_err(|e| e.to_string())?;
        let players = query.query_map([], |row| row.get::<_, String>(0)).map_err(|e| e.to_string())?
            .collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())?;
        for player in players {
            connection.execute("UPDATE leaderboard_entries SET public_id=?1 WHERE player=?2", params![Uuid::new_v4().simple().to_string(), player]).map_err(|e| e.to_string())?;
        }
    }
    connection.execute_batch("CREATE UNIQUE INDEX IF NOT EXISTS idx_leaderboard_public_id ON leaderboard_entries(public_id)").map_err(|e| e.to_string())?;
    Ok(())
}

fn reset_expired_month(connection: &Connection, month: &str) -> Result<(), String> {
    connection.execute(
        "UPDATE leaderboard_entries SET month_games=0, month_wins=0, month_championships=0,
         month_points=0, month_rank_change=0, month_coins=0, month_key=?1, updated_at=?2 WHERE month_key<>?1",
        params![month, Utc::now().to_rfc3339()],
    ).map(|_| ()).map_err(|e| e.to_string())
}

fn current_season(connection: &Connection, default_season: &str) -> Result<String, String> {
    connection.query_row(
        "SELECT season_key FROM leaderboard_entries WHERE season_key<>'' LIMIT 1",
        [], |row| row.get(0),
    ).map_err(|error| if error == rusqlite::Error::QueryReturnedNoRows { default_season.into() } else { error.to_string() })
}

pub fn list_path(path: &Path, month: &str, default_season: &str) -> Result<LeaderboardData, String> {
    let connection = open(path)?;
    reset_expired_month(&connection, month)?;
    let season = current_season(&connection, default_season)?;
    Ok(LeaderboardData { entries: list(&connection, false)?, season })
}

fn row_to_player(row: &Row<'_>, include_games: bool) -> rusqlite::Result<Player> {
    let games_json: String = row.get(21)?;
    let games = if include_games {
        serde_json::from_str(&games_json).map_err(|error| rusqlite::Error::FromSqlConversionFailure(21, rusqlite::types::Type::Text, Box::new(error)))?
    } else {
        Vec::new()
    };
    Ok(Player {
        id: row.get(0)?, player: row.get(1)?, title: row.get(2)?, personal_title: row.get(3)?,
        avatar: row.get(4)?, anonymous: row.get::<_, i64>(5)? != 0,
        month_games: row.get(6)?, month_wins: row.get(7)?, month_championships: row.get(8)?,
        month_points: row.get(9)?, month_rank_change: row.get(10)?, month_coins: row.get(11)?,
        total_games: row.get(12)?, wins: row.get(13)?, championships: row.get(14)?,
        points: row.get(15)?, rank_change: row.get(16)?, total_coins: row.get(17)?,
        color_index: row.get(18)?, month_key: row.get(19)?, season_key: row.get(20)?,
        games, updated_at: row.get(22)?,
    })
}

fn list(connection: &Connection, include_games: bool) -> Result<Vec<Player>, String> {
    let sql = format!("SELECT {COLUMNS} FROM leaderboard_entries ORDER BY points DESC, player ASC");
    let mut statement = connection.prepare(&sql).map_err(|e| e.to_string())?;
    let rows = statement.query_map([], |row| row_to_player(row, include_games)).map_err(|e| e.to_string())?;
    rows.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
}

fn query_player(connection: &Connection, column: &str, value: &str) -> Result<Player, String> {
    let sql = format!("SELECT {COLUMNS} FROM leaderboard_entries WHERE {column}=?1");
    connection.query_row(&sql, [value], |row| row_to_player(row, true))
        .map_err(|error| if error == rusqlite::Error::QueryReturnedNoRows { "玩家不存在".into() } else { error.to_string() })
}

pub fn public_profile_path(path: &Path, public_id: &str, month: &str) -> Result<Player, String> {
    let connection = open(path)?;
    reset_expired_month(&connection, month)?;
    query_player(&connection, "public_id", public_id)
}

pub fn admin_profile_path(path: &Path, player: &str, month: &str) -> Result<Player, String> {
    let connection = open(path)?;
    reset_expired_month(&connection, month)?;
    query_player(&connection, "player", player)
}

pub fn replace_path(path: &Path, entries: &[PlayerInput], month: &str, season: &str) -> Result<usize, String> {
    replace_in(&mut open(path)?, entries, month, season)
}

fn replace_in(connection: &mut Connection, entries: &[PlayerInput], month: &str, season: &str) -> Result<usize, String> {
    validate_entries(entries)?;
    let transaction = connection.transaction().map_err(|e| e.to_string())?;
    transaction.execute("DELETE FROM leaderboard_entries", []).map_err(|e| e.to_string())?;
    let now = Utc::now().to_rfc3339();
    for entry in entries {
        insert(&transaction, entry, month, season, &now)?;
    }
    transaction.commit().map_err(|e| e.to_string())?;
    Ok(entries.len())
}

fn insert(connection: &Connection, entry: &PlayerInput, month: &str, season: &str, now: &str) -> Result<(), String> {
    let games_json = serde_json::to_string(&entry.games).map_err(|e| e.to_string())?;
    connection.execute(
        "INSERT INTO leaderboard_entries
         (public_id, player, title, personal_title, avatar, anonymous,
          month_games, month_wins, month_championships, month_points, month_rank_change, month_coins,
          total_games, wins, championships, points, rank_change, total_coins, color_index,
          month_key, season_key, games_json, updated_at)
         VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17,?18,?19,?20,?21,?22,?23)",
        params![
            Uuid::new_v4().simple().to_string(), entry.player, entry.title, entry.personal_title, entry.avatar, entry.anonymous,
            entry.month_games, entry.month_wins, entry.month_championships, entry.month_points, entry.month_rank_change, entry.month_coins,
            entry.total_games, entry.wins, entry.championships, entry.points, entry.rank_change, entry.total_coins, entry.color_index,
            month, season, games_json, now
        ],
    ).map(|_| ()).map_err(|e| e.to_string())
}

pub fn upsert_path(path: &Path, entry: &PlayerInput, month: &str, default_season: &str) -> Result<usize, String> {
    validate_player(entry)?;
    let connection = open(path)?;
    let season = current_season(&connection, default_season)?;
    let games_json = serde_json::to_string(&entry.games).map_err(|e| e.to_string())?;
    let now = Utc::now().to_rfc3339();
    connection.execute(
        "INSERT INTO leaderboard_entries
         (public_id, player, title, personal_title, avatar, anonymous,
          month_games, month_wins, month_championships, month_points, month_rank_change, month_coins,
          total_games, wins, championships, points, rank_change, total_coins, color_index,
          month_key, season_key, games_json, updated_at)
         VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17,?18,?19,?20,?21,?22,?23)
         ON CONFLICT(player) DO UPDATE SET
          title=excluded.title, personal_title=excluded.personal_title, avatar=excluded.avatar, anonymous=excluded.anonymous,
          month_games=excluded.month_games, month_wins=excluded.month_wins, month_championships=excluded.month_championships,
          month_points=excluded.month_points, month_rank_change=excluded.month_rank_change, month_coins=excluded.month_coins,
          total_games=excluded.total_games, wins=excluded.wins, championships=excluded.championships,
          points=excluded.points, rank_change=excluded.rank_change, total_coins=excluded.total_coins,
          color_index=excluded.color_index, month_key=excluded.month_key, season_key=excluded.season_key,
          updated_at=excluded.updated_at",
        params![
            Uuid::new_v4().simple().to_string(), entry.player, entry.title, entry.personal_title, entry.avatar, entry.anonymous,
            entry.month_games, entry.month_wins, entry.month_championships, entry.month_points, entry.month_rank_change, entry.month_coins,
            entry.total_games, entry.wins, entry.championships, entry.points, entry.rank_change, entry.total_coins, entry.color_index,
            month, season, games_json, now
        ],
    ).map_err(|e| e.to_string())?;
    Ok(1)
}

pub fn set_anonymous_path(path: &Path, player: &str, anonymous: bool) -> Result<usize, String> {
    open(path)?.execute(
        "UPDATE leaderboard_entries SET anonymous=?1, updated_at=?2 WHERE player=?3",
        params![anonymous, Utc::now().to_rfc3339(), player],
    ).map_err(|e| e.to_string())
}

pub fn record_game_path(path: &Path, player: &str, game: &GameRecord, month: &str) -> Result<usize, String> {
    record_game_in(&mut open(path)?, player, game, month)
}

fn record_game_in(connection: &mut Connection, player: &str, game: &GameRecord, month: &str) -> Result<usize, String> {
    validate_game(game)?;
    reset_expired_month(connection, month)?;
    let transaction = connection.transaction().map_err(|e| e.to_string())?;
    let mut current = query_player(&transaction, "player", player)?;
    let played_at = DateTime::parse_from_rfc3339(&game.played_at).map_err(|e| e.to_string())?;
    let offset = FixedOffset::east_opt(8 * 3600).expect("valid fixed offset");
    let game_month = played_at.with_timezone(&offset).format("%Y-%m").to_string();
    if game_month == current.month_key {
        current.month_games += 1;
        current.month_wins += i64::from(game.won);
        current.month_championships += i64::from(game.rank == 1);
        current.month_points += game.points;
        current.month_coins += game.coins;
    }
    current.total_games += 1;
    current.wins += i64::from(game.won);
    current.championships += i64::from(game.rank == 1);
    current.points += game.points;
    current.total_coins += game.coins;
    current.games.push(game.clone());
    let input = player_input(&current);
    validate_player(&input)?;
    let games_json = serde_json::to_string(&current.games).map_err(|e| e.to_string())?;
    transaction.execute(
        "UPDATE leaderboard_entries SET month_games=?1, month_wins=?2, month_championships=?3,
         month_points=?4, month_coins=?5, total_games=?6, wins=?7, championships=?8, points=?9,
         total_coins=?10, games_json=?11, updated_at=?12 WHERE player=?13",
        params![current.month_games, current.month_wins, current.month_championships, current.month_points, current.month_coins,
            current.total_games, current.wins, current.championships, current.points, current.total_coins,
            games_json, Utc::now().to_rfc3339(), player],
    ).map_err(|e| e.to_string())?;
    transaction.commit().map_err(|e| e.to_string())?;
    Ok(1)
}

fn player_input(player: &Player) -> PlayerInput {
    PlayerInput {
        player: player.player.clone(), title: player.title.clone(), personal_title: player.personal_title.clone(),
        avatar: player.avatar.clone(), anonymous: player.anonymous,
        month_games: player.month_games, month_wins: player.month_wins, month_championships: player.month_championships,
        month_points: player.month_points, month_rank_change: player.month_rank_change, month_coins: player.month_coins,
        total_games: player.total_games, wins: player.wins, championships: player.championships,
        points: player.points, rank_change: player.rank_change, total_coins: player.total_coins,
        color_index: player.color_index, games: player.games.clone(),
    }
}

pub fn reset_season_path(path: &Path, season: &str, month: &str) -> Result<usize, String> {
    validate_season(season)?;
    let connection = open(path)?;
    reset_expired_month(&connection, month)?;
    connection.execute(
        "UPDATE leaderboard_entries SET total_games=0, wins=0, championships=0, points=0,
         rank_change=0, total_coins=0, season_key=?1, updated_at=?2",
        params![season, Utc::now().to_rfc3339()],
    ).map_err(|e| e.to_string())
}

pub fn delete_path(path: &Path, player: &str) -> Result<usize, String> {
    if player.is_empty() || player.trim() != player || player.chars().count() > 80 {
        return Err("无效的玩家名称".into());
    }
    open(path)?.execute("DELETE FROM leaderboard_entries WHERE player=?1", [player]).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn entry(player: &str, points: i64) -> PlayerInput {
        PlayerInput {
            player: player.into(), title: "测试称号".into(), personal_title: "测试 Title".into(),
            avatar: player.chars().next().unwrap().to_string(), anonymous: false,
            month_games: 10, month_wins: 6, month_championships: 1, month_points: points,
            month_rank_change: 0, month_coins: 50,
            total_games: 10, wins: 6, championships: 1, points, rank_change: 0, total_coins: 100,
            color_index: 0, games: vec![],
        }
    }

    fn game() -> GameRecord {
        GameRecord { id: "game-1".into(), played_at: "2026-12-15T03:00:00Z".into(), won: true,
            rank: 1, participants: 8, coins: 20, points: 100, note: "测试对局".into() }
    }

    fn database() -> Connection {
        let mut db = Connection::open_in_memory().unwrap();
        initialize_connection(&mut db, false, "2026-12", "S12").unwrap();
        db
    }

    #[test]
    fn uses_one_table_string_keys_and_opaque_public_ids() {
        let mut db = database();
        replace_in(&mut db, &[entry("Player", 10), entry("player", 20), entry("孤影丶Aleph", 30)], "2026-12", "S12").unwrap();
        let table_count: i64 = db.query_row("SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'", [], |r| r.get(0)).unwrap();
        assert_eq!(table_count, 1);
        let players = list(&db, false).unwrap();
        assert_eq!(players.len(), 3);
        assert!(players.iter().all(|player| player.id.len() == 32 && player.id != player.player));
        assert!(players.iter().any(|player| player.player == "孤影丶Aleph"));
    }

    #[test]
    fn rejects_invalid_or_duplicate_entries() {
        let mut invalid = entry("甲", 10);
        invalid.wins = 11;
        assert!(validate_entries(&[invalid]).is_err());
        assert!(validate_entries(&[entry("甲", 10), entry("甲", 20)]).is_err());
    }

    #[test]
    fn failed_replacement_preserves_previous_data() {
        let mut db = database();
        replace_in(&mut db, &[entry("旧数据", 10)], "2026-12", "S12").unwrap();
        let mut invalid = entry("新数据", 20);
        invalid.wins = 99;
        assert!(replace_in(&mut db, &[invalid], "2026-12", "S12").is_err());
        assert_eq!(list(&db, false).unwrap()[0].player, "旧数据");
    }

    #[test]
    fn monthly_reset_does_not_clear_season_or_match_history() {
        let mut db = database();
        replace_in(&mut db, &[entry("玩家", 100)], "2026-11", "S12").unwrap();
        db.execute("UPDATE leaderboard_entries SET month_key='2026-11', games_json=?1", [serde_json::to_string(&vec![game()]).unwrap()]).unwrap();
        reset_expired_month(&db, "2026-12").unwrap();
        let player = query_player(&db, "player", "玩家").unwrap();
        assert_eq!(player.month_games, 0);
        assert_eq!(player.total_games, 10);
        assert_eq!(player.games.len(), 1);
    }

    #[test]
    fn season_reset_preserves_month_and_match_history() {
        let mut db = database();
        let mut value = entry("玩家", 100);
        value.games = vec![game()];
        replace_in(&mut db, &[value], "2026-12", "S12").unwrap();
        reset_season_in(&db, "S13").unwrap();
        let player = query_player(&db, "player", "玩家").unwrap();
        assert_eq!(player.total_games, 0);
        assert_eq!(player.month_games, 10);
        assert_eq!(player.season_key, "S13");
        assert_eq!(player.games.len(), 1);
    }

    #[test]
    fn recording_a_game_updates_both_periods_and_coins() {
        let mut db = database();
        replace_in(&mut db, &[entry("玩家", 100)], "2026-12", "S12").unwrap();
        record_game_in(&mut db, "玩家", &game(), "2026-12").unwrap();
        let player = query_player(&db, "player", "玩家").unwrap();
        assert_eq!((player.month_games, player.month_wins), (11, 7));
        assert_eq!((player.total_games, player.wins), (11, 7));
        assert_eq!((player.month_coins, player.total_coins), (70, 120));
        assert_eq!(player.games.len(), 1);
    }

    #[test]
    fn anonymous_public_views_do_not_leak_identity() {
        let mut db = database();
        let mut value = entry("真实姓名", 100);
        value.anonymous = true;
        replace_in(&mut db, &[value], "2026-12", "S12").unwrap();
        let public = query_player(&db, "player", "真实姓名").unwrap().public_view();
        assert_eq!(public.player, "匿名");
        assert!(public.title.is_empty() && public.personal_title.is_empty());
        assert_eq!(public.points, 100);
    }

    fn reset_season_in(connection: &Connection, season: &str) -> Result<usize, String> {
        connection.execute(
            "UPDATE leaderboard_entries SET total_games=0, wins=0, championships=0, points=0, rank_change=0, total_coins=0, season_key=?1",
            [season],
        ).map_err(|e| e.to_string())
    }

}
