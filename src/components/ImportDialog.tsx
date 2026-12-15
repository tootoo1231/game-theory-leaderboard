import { useState } from 'react'
import { parseImportFile } from '../lib/data'
import type { PlayerInput } from '../lib/types'

export default function ImportDialog({ currentCount, onClose, onImport }: { currentCount: number; onClose: () => void; onImport: (entries: PlayerInput[]) => Promise<void> }) {
  const [entries, setEntries] = useState<PlayerInput[]>([])
  const [filename, setFilename] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const choose = async (file: File | undefined) => {
    if (!file) return
    setError('')
    setEntries([])
    setFilename(file.name)
    try { setEntries(await parseImportFile(file)) } catch (reason) { setError((reason as Error).message) }
  }
  const submit = async () => {
    setBusy(true)
    setError('')
    try { await onImport(entries) } catch (reason) { setError((reason as Error).message) } finally { setBusy(false) }
  }
  return <div className="mask show" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) onClose() }}><div className="modal wide" role="dialog" aria-modal="true" aria-labelledby="import-title">
    <h3 id="import-title">批量导入榜单</h3>
    <label className="file-drop" htmlFor="leaderboard-file"><strong>选择 JSON 或 CSV 文件</strong><span>单次最多 10,000 条；所有记录校验通过后才会写入</span></label>
    <input id="leaderboard-file" className="visually-hidden" type="file" accept=".json,.csv,application/json,text/csv" onChange={event => void choose(event.target.files?.[0])} />
    <div className="hint">JSON 使用 player、total_games、wins、points 等字段，也兼容原页面的 name、total、win、pts 字段。</div>
    {filename && <div className="import-summary"><span>文件：{filename}</span><strong>{entries.length ? `校验通过，共 ${entries.length} 条` : '尚未通过校验'}</strong></div>}
    {entries.length > 0 && <><div className="import-preview"><table><thead><tr><th>玩家</th><th>总场次</th><th>胜场</th><th>积分</th></tr></thead><tbody>{entries.slice(0, 5).map(entry => <tr key={entry.player}><td>{entry.player}</td><td>{entry.total_games}</td><td>{entry.wins}</td><td>{entry.points}</td></tr>)}</tbody></table>{entries.length > 5 && <div className="hint">另还有 {entries.length - 5} 条，未在此预览</div>}</div><div className="warning">导入将原子替换当前 {currentCount} 条记录。若任何一条无效，现有数据不会改变。</div></>}
    {error && <div className="form-error" role="alert">{error}</div>}
    <div className="mfoot"><button className="btn" onClick={onClose}>取消</button><button className="btn primary" disabled={!entries.length || busy} onClick={() => void submit()}>{busy ? '导入中…' : `确认替换为 ${entries.length} 条`}</button></div>
  </div></div>
}
