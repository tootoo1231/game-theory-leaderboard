# 博弈之巅 · 玩家排行榜

从原始单文件排行榜升级而来的独立功能模块：**React/JavaScript + Rust + SQLite**。页面保留原来的赛季三甲、统计、搜索、表格/卡片视图和响应式设计，数据改由服务端统一持久化。

## 权限与封装

- 对宿主网站只暴露一个挂载接口：`mountLeaderboard(container, { canManage })`。
- `canManage` 是宿主网站授予本功能的唯一权限输入；普通访客传 `false` 或省略。
- React 页面运行在 **Shadow DOM** 中，样式和 DOM 与宿主隔离；返回的清理函数用于卸载。
- 未通过管理令牌验证时，即使 `canManage=true`，也只显示“管理登录”，不显示写入控件。
- 所有写操作都经过同一个 `POST /api/leaderboard/manage` 接口，并由 Rust 后端校验独立 Bearer 令牌。前端状态不是安全边界。
- 管理令牌只保存在当前页面内存中，不写入 `localStorage`，刷新后需要重新验证。
- 普通访客只能调用公共只读接口，不能录入、编辑、删除、导入或导出。

## SQLite 单表与字符串玩家

数据库只有一张业务表：`leaderboard_entries`。没有用户表、会话表、迁移表或外键。

`player` 是区分大小写的 `TEXT PRIMARY KEY`，仅作为独立字符串处理，例如 `001` 会原样保留。它**不关联、不查询、不依赖宿主网站的注册用户**。

其他字段包括称号、头像字、总场次、胜场、冠军次数、积分、排名变动、配色和更新时间。数据库约束要求胜场不超过总场次。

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
npm start
```

Windows PowerShell 可使用 `$env:LEADERBOARD_ADMIN_TOKEN='...'` 等形式逐项设置。生产环境务必使用 HTTPS、独立随机令牌，并将服务放在现有网站的反向代理之后。不要把管理令牌写进宿主 JavaScript、HTML 或仓库。

Rust 默认同源提供 `dist` 静态文件与 API。若嵌入现有网站，将 `/api/leaderboard` 和 `/api/leaderboard/manage` 反向代理到该服务即可。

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
    "avatar": "零",
    "total_games": 20,
    "wins": 15,
    "championships": 3,
    "points": 1000,
    "rank_change": 1,
    "color_index": 0
  }
]
```

也兼容原始 HTML 的 `name/tag/av/total/win/champ/pts/chg/ci` 字段。CSV 必填列为 `玩家,总场次,胜场,综合积分`，其余字段可省略。完整可编辑示例见 `examples/leaderboard.json`。

“导出榜单”同时下载 CSV 和 JSON。JSON 用于无损备份；CSV 会对公式开头的文本加前导单引号，降低电子表格公式注入风险。

## HTTP 接口

### `GET /api/leaderboard`

公共只读，返回 `{ "entries": [...], "updated_at": "..." }`，响应带 `Cache-Control: no-store`。

### `POST /api/leaderboard/manage`

需要请求头：`Authorization: Bearer <LEADERBOARD_ADMIN_TOKEN>`。

请求体使用 `action` 区分操作：

```json
{ "action": "validate" }
{ "action": "replace", "entries": [] }
{ "action": "upsert", "entry": {} }
{ "action": "delete", "player": "001" }
```

无令牌或令牌错误返回 401；非法数据返回 400。请求体上限 12 MB，记录上限 10,000 条。

## 验证

```bash
npm run lint          # JavaScript/TypeScript 规范
npm test              # 前端数据与权限测试
npm run build         # 演示页和单文件挂载库
npm run test:server   # Rust 权限、单表、字符串主键、事务回滚测试
npm run test:smoke    # 真实 HTTP + SQLite 端到端测试（Python 3）
npm run test:e2e      # 真实浏览器管理流程和移动端测试（默认 Edge）
```

E2E 可通过 `E2E_BROWSER=chrome` 改用 Chrome。测试会启动自己的临时服务，并在结束后清理进程和测试数据库。

## 目录

```text
src/lib/index.ts          唯一公共挂载出口
src/lib/mount.tsx         Shadow DOM 封装
src/components/           只读视图与管理界面
server/src/main.rs        Rust HTTP 服务与权限边界
server/src/db.rs          SQLite 单表、事务与测试
examples/                 可导入示例数据
scripts/                  开发、HTTP 冒烟与浏览器测试
```
