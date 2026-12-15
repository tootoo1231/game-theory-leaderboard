import { chromium, expect } from '@playwright/test'
import { spawn, spawnSync } from 'node:child_process'
import { mkdirSync, rmSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const base = 'http://127.0.0.1:7100'
const output = path.join(root, 'test-results')
mkdirSync(output, { recursive: true })
let server
let browser

async function waitForServer() {
  for (let attempt = 0; attempt < 180; attempt += 1) {
    try {
      const response = await fetch(`${base}/api/leaderboard`)
      if (response.ok) return
    } catch { /* The development servers are still starting. */ }
    if (server.exitCode !== null) throw new Error('开发服务提前退出')
    await new Promise(resolve => setTimeout(resolve, 500))
  }
  throw new Error('开发服务启动超时')
}

function stopServer() {
  if (!server || server.exitCode !== null) return
  if (process.platform === 'win32') spawnSync('taskkill', ['/F', '/T', '/PID', String(server.pid)], { stdio: 'ignore' })
  else server.kill('SIGTERM')
}

try {
  try { await fetch(base); throw new Error('7100 端口已有服务，请先停止后再运行 E2E 测试') } catch (error) {
    if (error.message.includes('7100')) throw error
  }
  server = spawn('npm', ['run', 'dev', '--', '--port', '7100', '--strictPort'], {
    cwd: root,
    env: { ...process.env, LEADERBOARD_DB: 'data/e2e.sqlite', LEADERBOARD_SEED_DEMO: 'true', LEADERBOARD_ADMIN_TOKEN: 'development-only-token-change-me' },
    stdio: 'ignore',
    shell: process.platform === 'win32',
  })
  await waitForServer()
  browser = await chromium.launch({ channel: process.env.E2E_BROWSER || 'msedge', headless: true })

  const desktop = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 })
  const errors = []
  desktop.on('pageerror', error => errors.push(error.message))
  await desktop.goto(base, { waitUntil: 'networkidle' })
  await expect(desktop.getByText('孤影丶Aleph').first()).toBeVisible()
  await expect(desktop.getByRole('button', { name: '管理登录' })).toBeVisible()
  await desktop.getByRole('button', { name: '管理登录' }).click()
  await desktop.getByLabel('排行榜管理令牌').fill('development-only-token-change-me')
  await desktop.getByRole('button', { name: '验证并解锁' }).click()
  await expect(desktop.getByText('管理模式', { exact: true })).toBeVisible()
  await expect(desktop.getByRole('button', { name: '批量导入' })).toBeVisible()
  await desktop.screenshot({ path: path.join(output, 'leaderboard-desktop.png'), fullPage: true })

  const entries = [
    { player: '001', title: '字符串编号', avatar: '零', total_games: 12, wins: 8, championships: 2, points: 900, rank_change: 1, color_index: 1 },
    { player: '导入玩家', title: '宗师', avatar: '导', total_games: 20, wins: 15, championships: 3, points: 1000, rank_change: 0, color_index: 0 },
  ]
  await desktop.getByRole('button', { name: '批量导入' }).click()
  await desktop.locator('#leaderboard-file').setInputFiles({ name: 'entries.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(entries)) })
  await expect(desktop.getByText('校验通过，共 2 条')).toBeVisible()
  await desktop.getByRole('button', { name: '确认替换为 2 条' }).click()
  await expect(desktop.getByText('已原子导入 2 条记录')).toBeVisible()
  await expect(desktop.getByText('导入玩家').first()).toBeVisible()
  await expect(desktop.getByText('孤影丶Aleph')).toHaveCount(0)

  await desktop.getByRole('button', { name: '＋ 录入玩家' }).click()
  await desktop.getByLabel('玩家名称（纯字符串）*').fill('界面新增玩家')
  await desktop.getByLabel('总场次 *').fill('10')
  await desktop.getByLabel('胜场 *').fill('6')
  await desktop.getByLabel('综合积分 *').fill('800')
  await desktop.getByRole('button', { name: '保存', exact: true }).click()
  await expect(desktop.getByText('已录入新玩家')).toBeVisible()
  await expect(desktop.getByText('界面新增玩家').first()).toBeVisible()

  const downloads = []
  desktop.on('download', download => downloads.push(download))
  await desktop.getByRole('button', { name: '导出榜单' }).click()
  await expect.poll(() => downloads.length).toBe(2)
  expect(downloads.map(download => download.suggestedFilename()).sort()).toEqual(['博弈之巅排行榜.csv', '博弈之巅排行榜.json'])

  await desktop.getByRole('button', { name: '批量导入' }).click()
  await desktop.locator('#leaderboard-file').setInputFiles({ name: 'invalid.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify([{ ...entries[0], wins: 99 }])) })
  await expect(desktop.getByText(/胜场不能大于总场次/)).toBeVisible()
  await expect(desktop.getByRole('button', { name: '确认替换为 0 条' })).toBeDisabled()
  expect(errors).toEqual([])

  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 })
  await mobile.goto(`${base}/?readonly=1`, { waitUntil: 'networkidle' })
  await expect(mobile.getByText('只读访问', { exact: true })).toBeVisible()
  await expect(mobile.getByRole('button', { name: '管理登录' })).toHaveCount(0)
  await expect(mobile.getByRole('button', { name: '批量导入' })).toHaveCount(0)
  await mobile.screenshot({ path: path.join(output, 'leaderboard-mobile.png'), fullPage: true })
  console.log('E2E passed: read-only UI, admin login, import, upsert, export, validation, mobile layout.')
} finally {
  if (browser) await browser.close()
  stopServer()
  await new Promise(resolve => setTimeout(resolve, 1_000))
  for (const suffix of ['', '-shm', '-wal']) rmSync(path.join(root, `data/e2e.sqlite${suffix}`), { force: true })
}
