import { mountLeaderboard } from './lib'
import './demo.css'

const container = document.getElementById('root')
if (!container) throw new Error('缺少 #root 挂载容器')

// This switch belongs only to the standalone demo. Production hosts pass their
// existing feature-management permission directly to the same mount function.
const readOnly = new URLSearchParams(window.location.search).get('readonly') === '1'
mountLeaderboard(container, { canManage: !readOnly })
