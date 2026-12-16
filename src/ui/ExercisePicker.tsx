import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, uid, MUSCLES, type Exercise, type Muscle } from '../lib/db'
import { norm } from '../lib/calc'
import { Sheet } from './kit'
import { I } from './icons'

export function ExercisePicker({ open, onClose, onPick, title = 'Añadir ejercicio', multi }: {
  open: boolean; onClose: () => void; onPick: (ids: string[]) => void; title?: string; multi?: boolean
}) {
  const all = useLiveQuery(() => db.exercises.toArray(), [], [] as Exercise[])
  const [q, setQ] = useState('')
  const [m, setM] = useState<Muscle | ''>('')
  const [sel, setSel] = useState<string[]>([])
  const [newMuscle, setNewMuscle] = useState<Muscle>('Otro')
  const list = useMemo(() => {
    const nq = norm(q)
    return all.filter(e => !e.archived && (!m || e.muscle === m) && (!nq || norm(e.name).includes(nq)))
      .sort((a, b) => a.name.localeCompare(b.name, 'es'))
  }, [all, q, m])
  const exact = all.some(e => norm(e.name) === norm(q))
  const close = () => { setQ(''); setSel([]); setM(''); onClose() }
  const pick = (id: string) => {
    if (!multi) { onPick([id]); close(); return }
    setSel(s => s.includes(id) ? s.filter(x => x !== id) : [...s, id])
  }
  const create = async () => {
    const id = uid()
    await db.exercises.add({ id, name: q.trim(), muscle: m || newMuscle })
    pick(id)
  }
  return (
    <Sheet open={open} onClose={close} title={title}>
      <div style={{ position: 'sticky', top: -8, background: 'var(--bg)', paddingBottom: 10, zIndex: 1 }}>
        <input type="search" id="ex-search" placeholder="Buscar o crear ejercicio" value={q} onChange={e => setQ(e.target.value)} autoComplete="off" />
        <div className="chips" style={{ marginTop: 10 }}>
          <button className={!m ? 'on' : ''} onClick={() => setM('')}>Todos</button>
          {MUSCLES.map(x => <button key={x} className={m === x ? 'on' : ''} onClick={() => setM(x)}>{x}</button>)}
        </div>
      </div>
      {q.trim() && !exact && (
        <div className="note" style={{ marginBottom: 12 }}>
          <div className="row wrap">
            <span className="grow">Crear <b>«{q.trim()}»</b></span>
            {!m && <select id="ex-new-muscle" aria-label="Músculo" style={{ width: 'auto', minHeight: 40 }} value={newMuscle} onChange={e => setNewMuscle(e.target.value as Muscle)}>
              {MUSCLES.map(x => <option key={x}>{x}</option>)}
            </select>}
            <button className="btn sm dark" onClick={create}><I n="plus" />Crear</button>
          </div>
        </div>
      )}
      <div className="list">
        {list.map(e => (
          <button key={e.id} className="item" onClick={() => pick(e.id)}>
            <div className="grow"><div className="t">{e.name}</div><div className="s">{e.muscle}</div></div>
            {multi && sel.includes(e.id) ? <span className="tick on"><I n="check" /></span> : <I n="plus" className="chev" />}
          </button>
        ))}
        {!list.length && <p className="empty">Nada con ese nombre. Puedes crearlo arriba.</p>}
      </div>
      {multi && sel.length > 0 && (
        <div style={{ position: 'sticky', bottom: 0, paddingTop: 12, background: 'var(--bg)' }}>
          <button className="btn primary block" onClick={() => { onPick(sel); close() }}>Añadir {sel.length} {sel.length === 1 ? 'ejercicio' : 'ejercicios'}</button>
        </div>
      )}
    </Sheet>
  )
}
