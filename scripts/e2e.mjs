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
  await expect(desktop.getByRole('columnheader', { name: '个人 Title', exact: true })).toBeVisible()
  await expect(desktop.getByRole('columnheader', { name: '累计获取空屋币', exact: true })).toBeVisible()
  await expect(desktop.locator('.pod.p2 canvas.fx.silver')).toBeVisible()
  await expect(desktop.locator('.pod.p3 canvas.fx.bronze')).toBeVisible()
  await expect(desktop.locator('.personal-title-cell').first()).toHaveText('空屋策略研究员')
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
  await desktop.getByLabel('玩家 ID（独立字符串）*').fill('界面新增玩家')
  await desktop.getByLabel('赛季累计场次', { exact: true }).fill('10')
  await desktop.getByLabel('赛季累计胜场', { exact: true }).fill('6')
  await desktop.getByLabel('赛季综合积分', { exact: true }).fill('800')
  await desktop.getByRole('button', { name: '保存', exact: true }).click()
  await expect(desktop.getByText('已录入新玩家')).toBeVisible()
  await expect(desktop.getByText('界面新增玩家').first()).toBeVisible()

  await desktop.getByRole('tab', { name: /历史总榜/ }).click()
  await expect(desktop.getByRole('heading', { name: '赛季三甲' })).toBeVisible()
  await desktop.getByRole('tab', { name: /月度战绩榜/ }).click()
  await expect(desktop.getByRole('heading', { name: '月度三甲' })).toBeVisible()

  await desktop.getByRole('button', { name: '导入玩家', exact: true }).first().click()
  await expect(desktop.locator('.profile-id strong')).toHaveText('导入玩家')
  await desktop.getByRole('button', { name: '设置个人资料' }).click()
  await desktop.getByLabel('个人称号', { exact: true }).fill('博弈宗师')
  await desktop.getByLabel('个人 Title', { exact: true }).fill('空屋策略研究员')
  await desktop.getByRole('button', { name: '保存', exact: true }).click()
  await expect(desktop.getByText('已保存玩家资料与成绩')).toBeVisible()
  await expect(desktop.getByRole('heading', { name: '空屋策略研究员' })).toBeVisible()
  await expect(desktop.getByText('个人称号：博弈宗师')).toBeVisible()

  await desktop.getByRole('button', { name: '＋ 补录对局' }).click()
  await desktop.getByLabel('本场名次 *').fill('1')
  await desktop.getByLabel('参赛人数 *').fill('8')
  await desktop.getByLabel('获得空屋币', { exact: true }).fill('25')
  await desktop.getByLabel('本场积分', { exact: true }).fill('100')
  await desktop.getByLabel('游戏名称', { exact: true }).fill('关键决策测试')
  await desktop.getByRole('button', { name: '保存对局' }).click()
  await expect(desktop.getByText('对局已保存，月度与赛季数据已同步更新')).toBeVisible()
  await expect(desktop.getByText('关键决策测试')).toBeVisible()
  await expect(desktop.locator('.profile-stats .stat').first().locator('.vl')).toContainText('21')
  await desktop.screenshot({ path: path.join(output, 'leaderboard-profile-desktop.png'), fullPage: true })
  await desktop.getByRole('button', { name: '← 返回榜单' }).click()

  const importedRow = desktop.getByRole('row').filter({ has: desktop.getByRole('button', { name: '导入玩家', exact: true }) })
  await importedRow.getByRole('button', { name: '匿名', exact: true }).click()
  await expect(desktop.getByText('已显示为匿名，成绩与排名保持不变')).toBeVisible()
  await expect(importedRow.getByRole('button', { name: '导入玩家', exact: true })).toBeVisible()

  const publicPage = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
  publicPage.on('pageerror', error => errors.push(error.message))
  await publicPage.goto(`${base}/?readonly=1`, { waitUntil: 'networkidle' })
  await expect(publicPage.locator('.pod.p1 .player-link')).toHaveText('匿名')
  await expect(publicPage.locator('.pod.p1 .ft div').nth(2)).toContainText('1,100')
  await expect(publicPage.getByText('导入玩家', { exact: true })).toHaveCount(0)
  await expect(publicPage.getByText('空屋策略研究员', { exact: true })).toHaveCount(0)
  await publicPage.locator('.pod.p1 .player-link').click()
  await expect(publicPage.locator('.profile-id strong')).toHaveText('匿名')
  await expect(publicPage.getByText('关键决策测试')).toBeVisible()
  await expect(publicPage.getByText('导入玩家', { exact: true })).toHaveCount(0)
  await publicPage.close()

  const downloads = []
  desktop.on('download', download => downloads.push(download))
  await desktop.getByRole('button', { name: '导出当前榜' }).click()
  await expect.poll(() => downloads.length).toBe(2)
  expect(downloads.map(download => download.suggestedFilename()).sort()).toEqual(['博弈之巅月度榜单.csv', '博弈之巅月度榜单.json'])

  await desktop.getByRole('button', { name: '批量导入' }).click()
  await desktop.locator('#leaderboard-file').setInputFiles({ name: 'invalid.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify([{ ...entries[0], wins: 99 }])) })
  await expect(desktop.getByText(/胜场不能大于总场次/)).toBeVisible()
  await expect(desktop.getByRole('button', { name: '确认替换为 0 条' })).toBeDisabled()
  await desktop.getByRole('button', { name: '取消', exact: true }).click()
  expect(errors).toEqual([])

  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 })
  mobile.on('pageerror', error => errors.push(error.message))
  await mobile.goto(`${base}/?readonly=1`, { waitUntil: 'networkidle' })
  await expect(mobile.getByText('只读访问', { exact: true })).toBeVisible()
  await expect(mobile.getByRole('button', { name: '管理登录' })).toHaveCount(0)
  await expect(mobile.getByRole('button', { name: '批量导入' })).toHaveCount(0)
  await mobile.screenshot({ path: path.join(output, 'leaderboard-mobile.png'), fullPage: true })
  await mobile.locator('.pod.p1 .player-link').click()
  await expect(mobile.locator('.profile-id strong')).toHaveText('匿名')
  await mobile.screenshot({ path: path.join(output, 'leaderboard-profile-mobile.png'), fullPage: true })
  expect(errors).toEqual([])
  console.log('E2E passed: dual boards, profiles, game recording, server-side anonymity, import/export, read-only and mobile layouts.')
} finally {
  if (browser) await browser.close()
  stopServer()
  await new Promise(resolve => setTimeout(resolve, 1_000))
  for (const suffix of ['', '-shm', '-wal']) rmSync(path.join(root, `data/e2e.sqlite${suffix}`), { force: true })
}
