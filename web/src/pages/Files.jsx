import { useEffect, useState } from 'react'
import { Download, Trash2, Files as FilesIcon, Search } from 'lucide-react'
import { del, fileUrl, get } from '../api'
import { useApp } from '../store'
import { bytes, timeShort } from '../util'
import { Empty, Spinner } from '../components/ui'

export function FileTable({ source, showWhere = false }) {
  const { user, toast, on } = useApp()
  const [rows, setRows] = useState(null)
  const [q, setQ] = useState('')
  const load = () => get(source).then(setRows).catch(() => setRows([]))
  useEffect(() => { load() }, [source]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => on('message:update', load), [on, source]) // eslint-disable-line react-hooks/exhaustive-deps
  if (rows === null) return <Spinner />
  if (!rows.length) return <Empty icon={FilesIcon} title="No files yet" text="Files shared in messages show up here." />
  const shown = rows.filter((f) => !q || f.filename.toLowerCase().includes(q.toLowerCase()))
  const remove = async (f) => {
    if (!window.confirm(`Delete ${f.filename}?`)) return
    try { await del(`/api/files/${f.id}`); load() } catch (e) { toast(e.message, 'error') }
  }
  return (
    <div className="file-table">
      <div className="panel-search wide"><Search size={15} /><input placeholder="Filter files" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      <table>
        <thead><tr><th>Name</th>{showWhere && <th>Shared in</th>}<th>Shared by</th><th>Date</th><th>Size</th><th /></tr></thead>
        <tbody>
          {shown.map((f) => {
            const canDelete = f.uploader_id === user.id || user.role === 'admin'
            return (
              <tr key={f.id}>
                <td><a href={fileUrl(f.id, true)} target="_blank" rel="noreferrer">{f.filename}</a></td>
                {showWhere && <td className="muted">{f.where}</td>}
                <td>{f.uploader}</td>
                <td className="muted">{timeShort(f.created_at)}</td>
                <td className="muted">{bytes(f.size)}</td>
                <td>
                  <div className="file-actions">
                    <a className="icon-btn" href={fileUrl(f.id)} title="Download"><Download size={16} /></a>
                    {canDelete
                      ? <button className="icon-btn" title="Delete" onClick={() => remove(f)}><Trash2 size={16} /></button>
                      : <span aria-hidden="true" />}
                  </div>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

export default function Files() {
  return (
    <div className="page">
      <div className="page-head"><h2>Files</h2><span className="muted">Everything shared with you in chats and channels</span></div>
      <div className="scroll pad"><FileTable source="/api/files" showWhere /></div>
    </div>
  )
}
