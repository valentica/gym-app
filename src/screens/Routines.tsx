import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, uid, type Routine } from '../lib/db'
import { fmtClock } from '../lib/calc'
import { go, useActive, useExMap, useSettings } from '../lib/hooks'
import { TEMPLATES, addTemplate } from '../lib/seed'
import { startWorkout } from '../lib/workout'
import { ExercisePicker } from '../ui/ExercisePicker'
import { Back, Sheet, ask, toast } from '../ui/kit'
import { I } from '../ui/icons'

export function Routines() {
  const routines = useLiveQuery(() => db.routines.orderBy('order').toArray(), [])
  const exMap = useExMap()
  const [tpl, setTpl] = useState(false)
  if (!routines) return null
  const create = async () => {
    const id = uid()
    const max = routines.at(-1)?.order ?? 0
    await db.routines.add({ id, name: 'Rutina nueva', items: [], order: max + 1, updatedAt: Date.now() })
    go(`/rutinas/${id}`)
  }
  const move = async (i: number, dir: -1 | 1) => {
    const a = routines[i], b = routines[i + dir]
    if (!b) return
    await db.transaction('rw', db.routines, async () => {
      await db.routines.update(a.id, { order: b.order })
      await db.routines.update(b.id, { order: a.order })
    })
  }
  return (
    <div className="page">
      <div className="head"><h1>Rutinas</h1><button className="btn primary sm" onClick={create}><I n="plus" />Nueva</button></div>
      {routines.length === 0 && (
        <div className="empty"><h3>Sin rutinas todavía</h3><p>Crea una desde cero o parte de una plantilla y ajústala a tu gusto.</p></div>
      )}
      <div className="list">
        {routines.map((r, i) => (
          <div key={r.id} className="item">
            <a className="grow" href={`#/rutinas/${r.id}`} style={{ textDecoration: 'none' }}>
              <div className="t">{r.name}</div>
              <div className="s">{r.items.length} ejercicios · {r.items.reduce((a, x) => a + x.sets, 0)} series · {r.items.map(x => exMap.get(x.exerciseId)?.name).filter(Boolean).join(', ')}</div>
            </a>
            <div className="ord">
              <button className="icon" aria-label="Subir" disabled={i === 0} onClick={() => move(i, -1)}><I n="up" /></button>
              <button className="icon" aria-label="Bajar" disabled={i === routines.length - 1} onClick={() => move(i, 1)}><I n="down" /></button>
            </div>
          </div>
        ))}
      </div>
      <button className="btn ghost block" style={{ marginTop: 16 }} onClick={() => setTpl(true)}>Añadir desde plantilla</button>
      <p className="mute small" style={{ marginTop: 16 }}>Durante un entreno puedes cambiar, añadir o quitar ejercicios. Al terminar te pregunta si quieres actualizar la rutina o guardarla como una nueva.</p>
      <Sheet open={tpl} onClose={() => setTpl(false)} title="Plantillas">
        <p className="mute" style={{ marginBottom: 12 }}>Se añaden como rutinas normales: luego cambias ejercicios, series y reps a tu gusto.</p>
        <div className="list">
          {TEMPLATES.map((t, i) => (
            <button key={t.name} className="item" onClick={async () => { await addTemplate(i); setTpl(false); toast(`Añadidas: ${t.routines.map(r => r[0]).join(', ')}`) }}>
              <div className="grow"><div className="t">{t.name}</div><div className="s">{t.routines.map(r => r[0]).join(' · ')}</div></div>
              <I n="plus" className="chev" />
            </button>
          ))}
        </div>
      </Sheet>
    </div>
  )
}

export function RoutineEdit({ id }: { id: string }) {
  const r = useLiveQuery(() => db.routines.get(id), [id])
  const exMap = useExMap()
  const settings = useSettings()
  const active = useActive()
  const [pick, setPick] = useState<null | 'add' | number>(null)
  if (r === undefined) return null
  if (!r) return <div className="page"><Back to="#/rutinas" /><p className="empty">Esta rutina ya no existe.</p></div>
  const save = (patch: Partial<Routine>) => db.routines.update(id, { ...patch, updatedAt: Date.now() })
  const items = r.items
  const setItem = (i: number, p: Partial<Routine['items'][number]>) => save({ items: items.map((x, k) => k === i ? { ...x, ...p } : x) })
  const moveItem = (i: number, d: -1 | 1) => { const a = [...items]; const j = i + d; if (j < 0 || j >= a.length) return; [a[i], a[j]] = [a[j], a[i]]; save({ items: a }) }
  return (
    <div className="page">
      <div className="head"><Back to="#/rutinas" /><div className="grow" />
        <button className="btn primary sm" disabled={!!active || !items.length} onClick={async () => { await startWorkout(r); go('/sesion') }}><I n="play" />Empezar</button>
      </div>
      <input type="text" id="r-name" className="title-in" aria-label="Nombre de la rutina" defaultValue={r.name} key={r.id} onBlur={e => save({ name: e.target.value.trim() || 'Rutina' })} />
      <div className="list" style={{ marginTop: 16 }}>
        {items.map((it, i) => {
          const ex = exMap.get(it.exerciseId)
          return (
            <div key={i + it.exerciseId} className="ri">
              <div className="row">
                <div className="grow"><b>{ex?.name ?? '—'}</b><div className="s mute tiny">{ex?.muscle}</div></div>
                <button className="icon" aria-label="Subir" disabled={i === 0} onClick={() => moveItem(i, -1)}><I n="up" /></button>
                <button className="icon" aria-label="Bajar" disabled={i === items.length - 1} onClick={() => moveItem(i, 1)}><I n="down" /></button>
                <button className="icon" aria-label="Cambiar ejercicio" onClick={() => setPick(i)}><I n="swap" /></button>
                <button className="icon" aria-label="Quitar" onClick={() => save({ items: items.filter((_, k) => k !== i) })}><I n="trash" /></button>
              </div>
              <div className="rif">
                <div className="stp"><span>Series</span>
                  <div className="row"><button className="icon bg" aria-label="Menos series" onClick={() => setItem(i, { sets: Math.max(1, it.sets - 1) })}>−</button><b className="n">{it.sets}</b><button className="icon bg" aria-label="Más series" onClick={() => setItem(i, { sets: Math.min(12, it.sets + 1) })}>+</button></div>
                </div>
                <label className="stp"><span>Reps</span><input type="text" id={`ri-reps-${i}`} defaultValue={it.reps ?? ''} placeholder="8-12" onBlur={e => setItem(i, { reps: e.target.value.trim() || undefined })} /></label>
                <div className="stp"><span>Descanso</span>
                  <div className="row"><button className="icon bg" aria-label="Menos descanso" onClick={() => setItem(i, { rest: Math.max(15, (it.rest ?? settings.defaultRest) - 15) })}>−</button><b className="n">{fmtClock(it.rest ?? settings.defaultRest)}</b><button className="icon bg" aria-label="Más descanso" onClick={() => setItem(i, { rest: (it.rest ?? settings.defaultRest) + 15 })}>+</button></div>
                </div>
              </div>
            </div>
          )
        })}
      </div>
      <button className="btn dark block" style={{ marginTop: 16 }} onClick={() => setPick('add')}><I n="plus" />Añadir ejercicios</button>
      <div className="row" style={{ marginTop: 28 }}>
        <button className="btn ghost grow" onClick={async () => {
          const nid = uid(); const max = (await db.routines.orderBy('order').last())?.order ?? 0
          await db.routines.add({ ...r, id: nid, name: r.name + ' (copia)', order: max + 1, updatedAt: Date.now() }); go(`/rutinas/${nid}`); toast('Rutina duplicada')
        }}><I n="copy" />Duplicar</button>
        <button className="btn ghost grow danger" onClick={async () => {
          if (await ask('¿Borrar rutina?', 'Tus entrenos pasados se mantienen.', 'Borrar', true)) { await db.routines.delete(id); go('/rutinas') }
        }}><I n="trash" />Borrar</button>
      </div>
      <ExercisePicker open={pick != null} multi={pick === 'add'} title={pick === 'add' ? 'Añadir ejercicios' : 'Cambiar por…'} onClose={() => setPick(null)}
        onPick={ids => {
          if (pick === 'add') save({ items: [...items, ...ids.map(x => ({ exerciseId: x, sets: 3, reps: '8-12' }))] })
          else if (typeof pick === 'number') setItem(pick, { exerciseId: ids[0] })
        }} />
    </div>
  )
}
