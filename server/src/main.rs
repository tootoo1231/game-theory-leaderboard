mod auth;
mod db;
mod domain;

use axum::{
    extract::{DefaultBodyLimit, State},
    http::{header, HeaderMap, HeaderValue, StatusCode},
    response::{IntoResponse, Response},
    routing::{get, post},
    Json, Router,
};
use domain::{ManageRequest, Player};
use serde::Serialize;
use std::{env, net::SocketAddr, path::PathBuf, sync::Arc};
use tower_http::services::{ServeDir, ServeFile};

#[derive(Clone)]
struct AppState {
    db_path: Arc<PathBuf>,
    admin_token: Arc<str>,
}

#[derive(Serialize)]
struct ListResponse {
    entries: Vec<Player>,
    updated_at: String,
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
    db::initialize_path(&db_path, seed_demo).unwrap_or_else(|error| {
        eprintln!("SQLite 初始化失败：{error}");
        std::process::exit(2);
    });

    let static_dir = PathBuf::from(env::var("LEADERBOARD_STATIC_DIR").unwrap_or_else(|_| "dist".into()));
    let bind = env::var("LEADERBOARD_BIND").unwrap_or_else(|_| "127.0.0.1:3001".into());
    let address: SocketAddr = bind.parse().unwrap_or_else(|_| {
        eprintln!("LEADERBOARD_BIND 格式无效");
        std::process::exit(2);
    });

    let state = AppState { db_path: Arc::new(db_path), admin_token: Arc::from(admin_token) };
    let app = Router::new()
        .route("/api/leaderboard", get(list_entries))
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
    let entries = tokio::task::spawn_blocking(move || db::list_path(&path))
        .await
        .map_err(ApiError::internal)?
        .map_err(ApiError::internal)?;
    let updated_at = entries.iter().map(|entry| entry.updated_at.as_str()).max().unwrap_or("").to_owned();
    let mut response = Json(ListResponse { entries, updated_at }).into_response();
    response.headers_mut().insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    response.headers_mut().insert(header::X_CONTENT_TYPE_OPTIONS, HeaderValue::from_static("nosniff"));
    Ok(response)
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
        return Ok(Json(ManageResponse { ok: true, count: 0 }).into_response());
    }

    let path = Arc::clone(&state.db_path);
    let result = tokio::task::spawn_blocking(move || match request {
        ManageRequest::Validate => unreachable!(),
        ManageRequest::Replace { entries } => db::replace_path(&path, &entries),
        ManageRequest::Upsert { entry } => db::upsert_path(&path, &entry),
        ManageRequest::Delete { player } => db::delete_path(&path, &player),
    })
    .await
    .map_err(ApiError::internal)?;

    match result {
        Ok(count) => {
            let mut response = Json(ManageResponse { ok: true, count }).into_response();
            response.headers_mut().insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
            Ok(response)
        }
        Err(message) if message.starts_with("玩家") || message.starts_with("单次") || message.starts_with("无效") => {
            Err(ApiError::bad_request(message))
        }
        Err(error) => Err(ApiError::internal(error)),
    }
}
