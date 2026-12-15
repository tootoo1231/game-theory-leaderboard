import { createRoot } from 'react-dom/client'
import App from '../App'
import styles from '../styles/leaderboard.css?raw'

export type LeaderboardMountOptions = {
  /** The host application's single permission input for this feature. */
  canManage?: boolean
}

/**
 * Mounts one isolated leaderboard instance. The returned function disposes it.
 * No player data or mutation methods leak into the host application's scope.
 */
export function mountLeaderboard(
  container: HTMLElement,
  { canManage = false }: LeaderboardMountOptions = {},
): () => void {
  if (!(container instanceof HTMLElement)) {
    throw new TypeError('mountLeaderboard 需要一个有效的 HTMLElement 容器')
  }

  const host = document.createElement('div')
  host.dataset.gameTheoryLeaderboard = ''
  const shadow = host.attachShadow({ mode: 'open' })
  const style = document.createElement('style')
  style.textContent = styles
  const mountPoint = document.createElement('div')
  mountPoint.className = 'gtl-root'
  shadow.append(style, mountPoint)
  container.appendChild(host)

  const root = createRoot(mountPoint)
  root.render(<App canManage={canManage} />)

  return () => {
    root.unmount()
    host.remove()
  }
}
