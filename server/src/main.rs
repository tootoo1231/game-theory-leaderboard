mod auth;
mod db;
mod domain;

use axum::{
    extract::{DefaultBodyLimit, Path as AxumPath, State},
    http::{header, HeaderMap, HeaderValue, StatusCode},
    response::{IntoResponse, Response},
    routing::{get, post},
    Json, Router,
};
use chrono::{FixedOffset, Utc};
use domain::{ManageRequest, Player};
use serde::Serialize;
use std::{env, net::SocketAddr, path::PathBuf, sync::Arc};
use tower_http::services::{ServeDir, ServeFile};

#[derive(Clone)]
struct AppState {
    db_path: Arc<PathBuf>,
    admin_token: Arc<str>,
    default_season: Arc<str>,
}

#[derive(Serialize)]
struct ListResponse {
    entries: Vec<Player>,
    updated_at: String,
    month: String,
    season: String,
}

#[derive(Serialize)]
struct ProfileResponse {
    entry: Player,
}

#[derive(Serialize)]
struct ManageResponse {
    ok: bool,
    count: usize,
}

struct ApiError {
    status: StatusCode,
    message: String,
}

impl ApiError {
    fn bad_request(message: String) -> Self {
        Self { status: StatusCode::BAD_REQUEST, message }
    }

    fn unauthorized() -> Self {
        Self { status: StatusCode::UNAUTHORIZED, message: "管理令牌无效或已失效".into() }
    }

    fn not_found() -> Self {
        Self { status: StatusCode::NOT_FOUND, message: "玩家不存在".into() }
    }

    fn internal(error: impl std::fmt::Display) -> Self {
        eprintln!("leaderboard server error: {error}");
        Self { status: StatusCode::INTERNAL_SERVER_ERROR, message: "服务器暂时无法处理请求".into() }
    }
}

impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        (self.status, Json(serde_json::json!({ "error": self.message }))).into_response()
    }
}

fn current_month() -> String {
    let offset = FixedOffset::east_opt(8 * 3600).expect("valid Beijing offset");
    Utc::now().with_timezone(&offset).format("%Y-%m").to_string()
}

fn no_store(mut response: Response) -> Response {
    response.headers_mut().insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    response.headers_mut().insert(header::X_CONTENT_TYPE_OPTIONS, HeaderValue::from_static("nosniff"));
    response
}

fn list_response(data: db::LeaderboardData, public: bool, month: String) -> Response {
    let updated_at = data.entries.iter().map(|entry| entry.updated_at.as_str()).max().unwrap_or("").to_owned();
    let entries = if public { data.entries.into_iter().map(Player::public_view).collect() } else { data.entries };
    no_store(Json(ListResponse { entries, updated_at, month, season: data.season }).into_response())
}

#[tokio::main]
async fn main() {
    let admin_token = env::var("LEADERBOARD_ADMIN_TOKEN").unwrap_or_else(|_| {
        eprintln!("必须设置 LEADERBOARD_ADMIN_TOKEN（至少 16 个字符）");
        std::process::exit(2);
    });
    if admin_token.len() < 16 {
        eprintln!("LEADERBOARD_ADMIN_TOKEN 必须至少包含 16 个字符");
        std::process::exit(2);
    }

    let db_path = PathBuf::from(env::var("LEADERBOARD_DB").unwrap_or_else(|_| "data/leaderboard.sqlite".into()));
    let seed_demo = env::var("LEADERBOARD_SEED_DEMO").is_ok_and(|value| value == "true");
    let default_season = env::var("LEADERBOARD_SEASON").unwrap_or_else(|_| "S12".into());
    domain::validate_season(&default_season).unwrap_or_else(|error| {
        eprintln!("LEADERBOARD_SEASON 无效：{error}");
        std::process::exit(2);
    });
    db::initialize_path(&db_path, seed_demo, &current_month(), &default_season).unwrap_or_else(|error| {
        eprintln!("SQLite 初始化失败：{error}");
        std::process::exit(2);
    });

    let static_dir = PathBuf::from(env::var("LEADERBOARD_STATIC_DIR").unwrap_or_else(|_| "dist".into()));
    let bind = env::var("LEADERBOARD_BIND").unwrap_or_else(|_| "127.0.0.1:3001".into());
    let address: SocketAddr = bind.parse().unwrap_or_else(|_| {
        eprintln!("LEADERBOARD_BIND 格式无效");
        std::process::exit(2);
    });

    let state = AppState {
        db_path: Arc::new(db_path), admin_token: Arc::from(admin_token), default_season: Arc::from(default_season),
    };
    let app = Router::new()
        .route("/api/leaderboard", get(list_entries))
        .route("/api/leaderboard/player/{id}", get(public_profile))
        .route("/api/leaderboard/manage", post(manage_entries))
        .layer(DefaultBodyLimit::max(12 * 1024 * 1024))
        .fallback_service(ServeDir::new(&static_dir).fallback(ServeFile::new(static_dir.join("index.html"))))
        .with_state(state);

    let listener = tokio::net::TcpListener::bind(address).await.unwrap_or_else(|error| {
        eprintln!("无法监听 {address}：{error}");
        std::process::exit(2);
    });
    println!("排行榜服务已启动：http://{address}");
    axum::serve(listener, app).await.expect("HTTP 服务异常退出");
}

async fn list_entries(State(state): State<AppState>) -> Result<Response, ApiError> {
    let path = Arc::clone(&state.db_path);
    let season = Arc::clone(&state.default_season);
    let month = current_month();
    let query_month = month.clone();
    let data = tokio::task::spawn_blocking(move || db::list_path(&path, &query_month, &season))
        .await.map_err(ApiError::internal)?.map_err(ApiError::internal)?;
    Ok(list_response(data, true, month))
}

async fn public_profile(
    State(state): State<AppState>,
    AxumPath(id): AxumPath<String>,
) -> Result<Response, ApiError> {
    if id.len() > 64 { return Err(ApiError::not_found()); }
    let path = Arc::clone(&state.db_path);
    let month = current_month();
    let entry = tokio::task::spawn_blocking(move || db::public_profile_path(&path, &id, &month))
        .await.map_err(ApiError::internal)?.map_err(|error| if error == "玩家不存在" { ApiError::not_found() } else { ApiError::internal(error) })?;
    Ok(no_store(Json(ProfileResponse { entry: entry.public_profile() }).into_response()))
}

enum ManageOutput {
    List(db::LeaderboardData),
    Profile(Player),
    Count(usize),
}

async fn manage_entries(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(request): Json<ManageRequest>,
) -> Result<Response, ApiError> {
    if !auth::is_authorized(&headers, &state.admin_token) {
        return Err(ApiError::unauthorized());
    }
    if matches!(request, ManageRequest::Validate) {
        return Ok(no_store(Json(ManageResponse { ok: true, count: 0 }).into_response()));
    }

    let path = Arc::clone(&state.db_path);
    let default_season = Arc::clone(&state.default_season);
    let month = current_month();
    let output = tokio::task::spawn_blocking(move || {
        let query_month = month.as_str();
        match request {
            ManageRequest::Validate => unreachable!(),
            ManageRequest::List => db::list_path(&path, query_month, &default_season).map(ManageOutput::List),
            ManageRequest::Profile { player } => db::admin_profile_path(&path, &player, query_month).map(ManageOutput::Profile),
            ManageRequest::Replace { entries } => db::replace_path(&path, &entries, query_month, &default_season).map(ManageOutput::Count),
            ManageRequest::Upsert { entry } => db::upsert_path(&path, &entry, query_month, &default_season).map(ManageOutput::Count),
            ManageRequest::Delete { player } => db::delete_path(&path, &player).map(ManageOutput::Count),
            ManageRequest::SetAnonymous { player, anonymous } => db::set_anonymous_path(&path, &player, anonymous).map(ManageOutput::Count),
            ManageRequest::RecordGame { player, game } => db::record_game_path(&path, &player, &game, query_month).map(ManageOutput::Count),
            ManageRequest::ResetSeason { season } => db::reset_season_path(&path, &season, query_month).map(ManageOutput::Count),
        }
    }).await.map_err(ApiError::internal)?;

    match output {
        Ok(ManageOutput::List(data)) => Ok(list_response(data, false, current_month())),
        Ok(ManageOutput::Profile(entry)) => Ok(no_store(Json(ProfileResponse { entry }).into_response())),
        Ok(ManageOutput::Count(count)) => Ok(no_store(Json(ManageResponse { ok: true, count }).into_response())),
        Err(message) if message == "玩家不存在" => Err(ApiError::not_found()),
        Err(message) if ["玩家", "单次", "无效", "赛季", "对局"].iter().any(|prefix| message.starts_with(prefix)) => {
            Err(ApiError::bad_request(message))
        }
        Err(error) => Err(ApiError::internal(error)),
    }
}
