#!/usr/bin/env python3
"""Real HTTP/SQLite smoke test; starts and always stops its own server."""
from __future__ import annotations

import json
import os
from pathlib import Path
import sqlite3
import subprocess
import sys
import tempfile
import time
from urllib.error import HTTPError
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parent.parent
BASE = "http://127.0.0.1:3101"
TOKEN = "integration-test-token-32-chars-long"


def request(path: str, method: str = "GET", payload=None, token: str | None = None):
    body = None if payload is None else json.dumps(payload, ensure_ascii=False).encode("utf-8")
    headers = {"Accept": "application/json"}
    if body is not None:
        headers["Content-Type"] = "application/json"
    if token:
        headers["Authorization"] = f"Bearer {token}"
    try:
        with urlopen(Request(BASE + path, data=body, headers=headers, method=method), timeout=5) as response:
            return response.status, response.read(), dict(response.headers)
    except HTTPError as error:
        return error.code, error.read(), dict(error.headers)


def json_request(*args, **kwargs):
    status, body, headers = request(*args, **kwargs)
    return status, json.loads(body), headers


def stop_process(process: subprocess.Popen):
    if process.poll() is not None:
        return
    if os.name == "nt":
        subprocess.run(["taskkill", "/F", "/T", "/PID", str(process.pid)], capture_output=True)
    else:
        process.terminate()
    try:
        process.wait(timeout=10)
    except subprocess.TimeoutExpired:
        process.kill()
        process.wait(timeout=5)
    # Windows may release SQLite file handles just after the process tree exits.
    time.sleep(1)


def main():
    data_dir = ROOT / "data"
    data_dir.mkdir(exist_ok=True)
    local_cargo = ROOT.parent / ".toolchain" / "cargo" / "bin" / "cargo.exe"
    cargo = str(local_cargo) if local_cargo.exists() else "cargo"
    env = os.environ.copy()
    if local_cargo.exists():
        mingw = ROOT.parent / ".toolchain" / "winlibs" / "mingw64" / "bin"
        self_contained = ROOT.parent / ".toolchain" / "rustup" / "toolchains" / "stable-x86_64-pc-windows-gnu" / "lib" / "rustlib" / "x86_64-pc-windows-gnu" / "bin" / "self-contained"
        env["PATH"] = os.pathsep.join([str(mingw), str(self_contained), env.get("PATH", "")])
        env["CARGO_HOME"] = str(ROOT.parent / ".toolchain" / "cargo")
        env["RUSTUP_HOME"] = str(ROOT.parent / ".toolchain" / "rustup")
    with tempfile.TemporaryDirectory(prefix="smoke-", dir=data_dir) as temporary:
        database = Path(temporary) / "leaderboard.sqlite"
        env.update({
            "LEADERBOARD_ADMIN_TOKEN": TOKEN,
            "LEADERBOARD_DB": str(database),
            "LEADERBOARD_BIND": "127.0.0.1:3101",
            "LEADERBOARD_STATIC_DIR": "dist",
            "LEADERBOARD_SEED_DEMO": "true",
        })
        process = subprocess.Popen(
            [cargo, "run", "--quiet", "--manifest-path", "server/Cargo.toml"],
            cwd=ROOT, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        )
        try:
            for _ in range(90):
                if process.poll() is not None:
                    raise AssertionError("Rust server exited before becoming ready")
                try:
                    status, payload, _ = json_request("/api/leaderboard")
                    if status == 200:
                        break
                except OSError:
                    pass
                time.sleep(0.5)
            else:
                raise AssertionError("Rust server did not become ready")

            assert len(payload["entries"]) == 15, "Demo data was not seeded"
            assert payload["entries"][0]["player"] == "孤影丶Aleph"
            for bad_token in (None, "definitely-wrong-token"):
                status, _, _ = json_request("/api/leaderboard/manage", "POST", {"action": "validate"}, bad_token)
                assert status == 401, f"Invalid management token returned {status}"
            status, _, _ = json_request("/api/leaderboard/manage", "POST", {"action": "validate"}, TOKEN)
            assert status == 200

            entries = [
                {"player": "001", "title": "字符串编号", "avatar": "零", "total_games": 12, "wins": 8, "championships": 2, "points": 900, "rank_change": 1, "color_index": 1},
                {"player": "孤影丶Aleph", "title": "宗师", "avatar": "孤", "total_games": 20, "wins": 15, "championships": 3, "points": 1000, "rank_change": 0, "color_index": 0},
            ]
            status, payload, _ = json_request("/api/leaderboard/manage", "POST", {"action": "replace", "entries": entries}, TOKEN)
            assert status == 200 and payload["count"] == 2
            status, payload, _ = json_request("/api/leaderboard")
            assert status == 200 and [row["player"] for row in payload["entries"]] == ["孤影丶Aleph", "001"]

            _, admin, _ = json_request("/api/leaderboard/manage", "POST", {"action": "list"}, TOKEN)
            aleph = next(row for row in admin["entries"] if row["player"] == "孤影丶Aleph")
            public_id = aleph["id"]
            assert len(public_id) == 32 and aleph["points"] == 1000
            status, _, _ = json_request("/api/leaderboard/manage", "POST", {"action": "set_anonymous", "player": "孤影丶Aleph", "anonymous": True}, TOKEN)
            assert status == 200
            _, public, _ = json_request("/api/leaderboard")
            anonymous = next(row for row in public["entries"] if row["id"] == public_id)
            assert anonymous["player"] == "匿名" and anonymous["title"] == "" and anonymous["personal_title"] == ""
            assert anonymous["avatar"] == "匿" and anonymous["points"] == 1000
            assert "孤影丶Aleph" not in json.dumps(public, ensure_ascii=False), "Public list leaked anonymous identity"
            _, profile, _ = json_request(f"/api/leaderboard/player/{public_id}")
            assert profile["entry"]["player"] == "匿名" and profile["entry"]["title"] == ""
            _, admin, _ = json_request("/api/leaderboard/manage", "POST", {"action": "list"}, TOKEN)
            assert any(row["player"] == "孤影丶Aleph" and row["anonymous"] for row in admin["entries"])

            from datetime import datetime, timedelta, timezone
            game = {
                "id": "smoke-game-1", "played_at": datetime.now(timezone(timedelta(hours=8))).isoformat(),
                "won": True, "rank": 1, "participants": 8, "coins": 25, "points": 100, "note": "冒烟测试对局",
            }
            status, _, _ = json_request("/api/leaderboard/manage", "POST", {"action": "record_game", "player": "孤影丶Aleph", "game": game}, TOKEN)
            assert status == 200
            _, profile, _ = json_request("/api/leaderboard/manage", "POST", {"action": "profile", "player": "孤影丶Aleph"}, TOKEN)
            entry = profile["entry"]
            assert (entry["month_games"], entry["month_wins"], entry["month_coins"]) == (1, 1, 25)
            assert (entry["total_games"], entry["wins"], entry["total_coins"]) == (21, 16, 25)
            assert len(entry["games"]) == 1 and entry["games"][0]["note"] == "冒烟测试对局"
            _, public_profile, _ = json_request(f"/api/leaderboard/player/{public_id}")
            assert public_profile["entry"]["player"] == "匿名" and len(public_profile["entry"]["games"]) == 1

            status, _, _ = json_request("/api/leaderboard/manage", "POST", {"action": "reset_season", "season": "S13"}, TOKEN)
            assert status == 200
            _, profile, _ = json_request("/api/leaderboard/manage", "POST", {"action": "profile", "player": "孤影丶Aleph"}, TOKEN)
            entry = profile["entry"]
            assert (entry["total_games"], entry["wins"], entry["points"], entry["total_coins"]) == (0, 0, 0, 0)
            assert entry["month_games"] == 1 and entry["season_key"] == "S13" and len(entry["games"]) == 1
            _, public, _ = json_request("/api/leaderboard")
            assert public["season"] == "S13"
            status, _, _ = json_request("/api/leaderboard/manage", "POST", {"action": "set_anonymous", "player": "孤影丶Aleph", "anonymous": False}, TOKEN)
            assert status == 200

            invalid = [{"player": "非法记录", "title": "", "avatar": "", "total_games": 1, "wins": 2, "championships": 0, "points": 1, "rank_change": 0, "color_index": 0}]
            status, _, _ = json_request("/api/leaderboard/manage", "POST", {"action": "replace", "entries": invalid}, TOKEN)
            assert status == 400
            _, payload, _ = json_request("/api/leaderboard")
            assert len(payload["entries"]) == 2, "Failed replacement changed existing data"

            status, _, _ = json_request("/api/leaderboard/manage", "POST", {"action": "delete", "player": "001"}, TOKEN)
            assert status == 200
            _, payload, _ = json_request("/api/leaderboard")
            assert len(payload["entries"]) == 1 and payload["entries"][0]["player"] == "孤影丶Aleph"

            connection = sqlite3.connect(database)
            try:
                tables = connection.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").fetchall()
                assert tables == [("leaderboard_entries",)], tables
                player_type = connection.execute("SELECT typeof(player) FROM leaderboard_entries").fetchone()[0]
                assert player_type == "text"
            finally:
                connection.close()

            status, body, _ = request("/")
            assert status == 200 and b'<div id="root"></div>' in body
            print("Smoke test passed: anonymity, profiles, game recording, season reset, protected writes, atomic import and one SQLite table.")
        finally:
            stop_process(process)


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        print(f"Smoke test failed: {error}", file=sys.stderr)
        raise
