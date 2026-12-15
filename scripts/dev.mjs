import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const localCargo = path.resolve(root, '../.toolchain/cargo/bin/cargo.exe')
const hasLocalRust = existsSync(localCargo)
const cargo = process.env.CARGO || (hasLocalRust ? localCargo : 'cargo')
const localToolPaths = [
  path.resolve(root, '../.toolchain/winlibs/mingw64/bin'),
  path.resolve(root, '../.toolchain/rustup/toolchains/stable-x86_64-pc-windows-gnu/lib/rustlib/x86_64-pc-windows-gnu/bin/self-contained'),
].filter(existsSync)
const toolPath = [...localToolPaths, process.env.PATH || ''].join(path.delimiter)
const forwarded = process.argv.slice(2)
const children = []
let stopping = false

function run(command, args, env = {}) {
  const child = spawn(command, args, {
    cwd: root,
    env: { ...process.env, ...env },
    stdio: 'inherit',
    shell: process.platform === 'win32' && command === 'npm',
  })
  children.push(child)
  child.on('exit', code => {
    if (!stopping && code && code !== 0) stop(code)
  })
  return child
}

function stop(code = 0) {
  if (stopping) return
  stopping = true
  for (const child of children) {
    if (!child.killed) child.kill('SIGTERM')
  }
  setTimeout(() => process.exit(code), 250).unref()
}

run(cargo, ['run', '--manifest-path', 'server/Cargo.toml'], {
  PATH: toolPath,
  ...(hasLocalRust ? {
    CARGO_HOME: path.resolve(root, '../.toolchain/cargo'),
    RUSTUP_HOME: path.resolve(root, '../.toolchain/rustup'),
  } : {}),
  LEADERBOARD_ADMIN_TOKEN: process.env.LEADERBOARD_ADMIN_TOKEN || 'development-only-token-change-me',
  LEADERBOARD_SEED_DEMO: process.env.LEADERBOARD_SEED_DEMO || 'true',
  LEADERBOARD_DB: process.env.LEADERBOARD_DB || 'data/leaderboard.sqlite',
})
run('npm', ['run', 'dev:web', '--', ...forwarded])
process.on('SIGINT', () => stop(0))
process.on('SIGTERM', () => stop(0))
process.on('exit', () => {
  for (const child of children) if (!child.killed) child.kill('SIGTERM')
})
