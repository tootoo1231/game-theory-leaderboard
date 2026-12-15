# 博弈之巅 · 玩家排行榜

从原始单文件排行榜升级而来的独立功能模块：**React/JavaScript + Rust + SQLite**。包含月度战绩榜、赛季历史总榜、玩家资料、个人战绩详情、批量导入导出和响应式界面，数据由服务端统一持久化。

## 权限、匿名与封装

- 对宿主网站只暴露一个挂载接口：`mountLeaderboard(container, { canManage })`。
- `canManage` 是宿主网站授予本功能的唯一权限输入；普通访客传 `false` 或省略。
- React 页面运行在 **Shadow DOM** 中，样式和 DOM 与宿主隔离；返回的清理函数用于卸载。
- 未通过管理令牌验证时，即使 `canManage=true`，也只显示“管理登录”，不显示写入控件。
- 所有写操作都经过同一个 `POST /api/leaderboard/manage` 接口，并由 Rust 后端校验独立 Bearer 令牌。前端状态不是安全边界。
- 管理令牌只保存在当前页面内存中，不写入 `localStorage`，刷新后需要重新验证。
- 普通访客只能读取榜单和个人详情，不能录入、编辑、删除、补录、导入或导出。
- 管理员可随时切换匿名状态。匿名不改变成绩、积分或排名；Rust 公共 API 会隐藏真实玩家 ID、个人称号、个人 Title 和头像，管理员接口仍保留真实资料。
- 每位玩家有随机 32 位 `public_id`。公开个人详情只通过该 ID 访问，URL 不使用真实玩家名。

## 双榜单与个人战绩

- **月度战绩榜**：按北京时间（UTC+8）跨月自动清零场次、胜场、冠军、积分、排名变动和空屋币。
- **历史总榜**：管理员在“赛季设置”中切换赛季时清零；月度数据与逐场历史不受影响。
- 玩家资料分别包含 `title`（个人称号）和 `personal_title`（个人 Title）。
- 点击玩家可查看月度/赛季场次、胜率、积分、空屋币、已记录历史累计、逐月汇总及每场名次。
- 管理员可补录对局。本月对局同步更新月度榜；所有新对局更新当前赛季，并追加到个人历史。最多保留 5,000 条/玩家。

## SQLite 单表与字符串玩家

数据库只有一张业务表：`leaderboard_entries`。没有用户表、会话表、迁移表、独立对局表或外键。

`player` 是区分大小写的 `TEXT PRIMARY KEY`，仅作为独立字符串处理，例如 `001` 会原样保留。它**不关联、不查询、不依赖宿主网站的注册用户**。

其他字段包括公开 ID、称号、个人 Title、头像字、匿名状态、双周期统计、空屋币、月份、赛季、配色和更新时间。逐场历史以 JSON 数组存放在同一行的 `games_json` 字段中。数据库约束要求胜场不超过对应场次。

## 本地开发

要求：Node.js 20+、Rust stable（含可用的 C 编译工具）。

```bash
npm install
npm run dev -- --port 7100
```

打开 `http://localhost:7100/`。开发脚本会同时启动 Vite 和 Rust 服务。

开发环境默认参数：

- 管理令牌：`development-only-token-change-me`（**只能用于本地开发**）
- 首次启动且数据库为空时，载入 `examples/leaderboard.json` 中的 15 条示例数据
- SQLite 文件：`data/leaderboard.sqlite`
- 初始赛季：`S12`

只读页面预览：`http://localhost:7100/?readonly=1`。这个查询参数只属于独立演示页，生产宿主直接使用 `canManage`。

## 生产运行

```bash
npm ci
npm run build
```

设置环境变量后启动：

```bash
LEADERBOARD_ADMIN_TOKEN='替换为至少32字节的密码学随机令牌' \
LEADERBOARD_BIND='127.0.0.1:3001' \
LEADERBOARD_DB='data/leaderboard.sqlite' \
LEADERBOARD_STATIC_DIR='dist' \
LEADERBOARD_SEED_DEMO='false' \
LEADERBOARD_SEASON='S12' \
npm start
```

Windows PowerShell 可使用 `$env:LEADERBOARD_ADMIN_TOKEN='...'` 等形式逐项设置。生产环境务必使用 HTTPS、独立随机令牌，并将服务放在现有网站的反向代理之后。不要把管理令牌写进宿主 JavaScript、HTML 或仓库。

Rust 默认同源提供 `dist` 静态文件与 API。若嵌入现有网站，将 `/api/leaderboard`、`/api/leaderboard/player/*` 和 `/api/leaderboard/manage` 反向代理到该服务即可。

## 挂载到现有网站

构建产物：`dist/lib/leaderboard.js`。它是自包含 ES Module，React 与样式均已封装，无需额外 CSS 文件。

```html
<div id="leaderboard"></div>
<script type="module">
  import { mountLeaderboard } from '/features/leaderboard/leaderboard.js'

  // 由宿主现有的功能权限计算；其他所有用户必须为 false。
  const canManage = currentUser.permissions.includes('leaderboard:manage')
  const unmount = mountLeaderboard(
    document.querySelector('#leaderboard'),
    { canManage }
  )

  // 页面卸载时调用：unmount()
</script>
```

该库只导出 `mountLeaderboard` 及其参数类型，不暴露玩家数组、CRUD 方法或管理令牌。

## 批量导入与导出

管理员可在界面中选择 JSON 或 CSV，单次最多 10,000 条。导入前先校验并预览，确认后由 SQLite 事务**原子替换**整张榜单；任何一条无效都会拒绝整批数据，旧数据不变。

JSON 示例：

```json
[
  {
    "player": "001",
    "title": "宗师",
    "personal_title": "空屋策略研究员",
    "avatar": "零",
    "anonymous": false,
    "month_games": 8,
    "month_wins": 6,
    "month_championships": 2,
    "month_points": 500,
    "month_rank_change": 1,
    "month_coins": 80,
    "total_games": 20,
    "wins": 15,
    "championships": 3,
    "points": 1000,
    "rank_change": 1,
    "total_coins": 200,
    "color_index": 0,
    "games": [
      {
        "id": "game-001",
        "played_at": "2026-12-15T02:00:00Z",
        "won": true,
        "rank": 1,
        "participants": 8,
        "coins": 25,
        "points": 100,
        "note": "决赛记录"
      }
    ]
  }
]
```

旧数据可只提供赛季字段；前端导入会把这些值同时作为首月数据。也兼容原始 HTML 的 `name/tag/av/total/win/champ/pts/chg/ci` 字段。CSV 必填列为 `玩家,总场次,胜场,综合积分`，其余字段可省略。完整可编辑示例见 `examples/leaderboard.json`。

“导出当前榜”按当前月度榜或历史总榜排序，同时下载 CSV 和 JSON。JSON 包含对局历史，适合完整备份；CSV 不包含逐场历史，并会对公式开头的文本加前导单引号，降低电子表格公式注入风险。

## HTTP 接口

### `GET /api/leaderboard`

公共只读，返回 `{ "entries": [...], "updated_at": "...", "month": "2026-12", "season": "S12" }`，响应带 `Cache-Control: no-store`。公共列表不返回逐场历史，匿名身份在服务端投影中隐藏。

### `GET /api/leaderboard/player/{public_id}`

公共个人详情，返回 `{ "entry": { ... } }`，包含统计与逐场历史。匿名玩家同样隐藏真实身份资料。

### `POST /api/leaderboard/manage`

需要请求头：`Authorization: Bearer <LEADERBOARD_ADMIN_TOKEN>`。

请求体使用 `action` 区分操作：

```json
{ "action": "validate" }
{ "action": "list" }
{ "action": "profile", "player": "001" }
{ "action": "replace", "entries": [] }
{ "action": "upsert", "entry": {} }
{ "action": "delete", "player": "001" }
{ "action": "set_anonymous", "player": "001", "anonymous": true }
{ "action": "record_game", "player": "001", "game": {} }
{ "action": "reset_season", "season": "S13" }
```

无令牌或令牌错误返回 401；非法数据返回 400。请求体上限 12 MB，记录上限 10,000 条。

## 验证

```bash
npm run lint          # JavaScript/TypeScript 规范
npm test              # 前端数据、双榜统计与权限测试
npm run build         # 演示页和单文件挂载库
npm run test:server   # Rust 权限、匿名、周期重置、单表与事务测试
npm run test:smoke    # 真实 HTTP + SQLite 端到端测试（Python 3）
npm run test:e2e      # 真实浏览器双榜、资料、对局、匿名和移动端测试（默认 Edge）
```

E2E 可通过 `E2E_BROWSER=chrome` 改用 Chrome。测试会启动自己的临时服务，并在结束后清理进程和测试数据库。

## 目录

```text
src/lib/index.ts               唯一公共挂载出口
src/lib/mount.tsx              Shadow DOM 封装
src/components/PlayerProfile.tsx  个人战绩详情
src/components/PlayerForm.tsx     玩家资料与双周期成绩管理
src/components/GameForm.tsx       对局补录
src/components/SeasonForm.tsx     赛季切换
server/src/main.rs             Rust HTTP 服务、公共匿名投影与权限边界
server/src/db.rs               SQLite 单表、周期重置、对局历史与测试
examples/                      可导入示例数据
scripts/                       开发、HTTP 冒烟与浏览器测试
```
