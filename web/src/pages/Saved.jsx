import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Bookmark } from 'lucide-react'
import { get } from '../api'
import { Avatar, Empty, Modal, Spinner } from '../components/ui'
import { MessageText } from '../components/messages'
import { timeShort } from '../util'

export default function SavedModal({ onClose }) {
  const [list, setList] = useState(null)
  const [error, setError] = useState('')
  const nav = useNavigate()
  useEffect(() => { get('/api/saved').then(setList).catch((e) => setError(e.message)) }, [])
  const open = (m) => { onClose(); m.channel_id ? nav(`/app/teams/c/${m.channel_id}?msg=${m.parent_id || m.id}`) : nav(`/app/chat/${m.conversation_id}`) }
  return (
    <Modal title="Saved messages" onClose={onClose} width={620}>
      {error ? <div className="form-error" role="alert">{error}</div> : list === null ? <Spinner /> : list.length === 0 ? <Empty icon={Bookmark} title="Nothing saved yet" text="Use ••• › Save on any message to keep it here." /> :
        list.map((m) => (
          <button key={m.id} className="search-hit" onClick={() => open(m)}>
            <Avatar user={m.sender} size={30} />
            <span className="grow"><span className="row between"><b>{m.sender.name}</b><small className="muted">{timeShort(m.created_at)}</small></span><MessageText text={m.body} /></span>
          </button>
        ))}
    </Modal>
  )
}
