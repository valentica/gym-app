import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type Workout } from '../lib/db'
import { e1rm, fmtDate, fmtDur, fmtTime, kg, num, setCount, setLabel, tonnage, workSets } from '../lib/calc'
import { go, useActive, useExMap, useSettings, useWorkouts } from '../lib/hooks'
import { prsInWorkout, saveRoutineFrom, saveWorkout, startWorkout } from '../lib/workout'
import { Back, Menu, NumField, Sheet, ask, toast } from '../ui/kit'
import { I } from '../ui/icons'

const MONTHS = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre']

export function History() {
  const ws = useWorkouts()
  const exMap = useExMap()
  const [n, setN] = useState(60)
  if (!ws) return null
  const done = ws.filter(w => w.endedAt)
  let lastM = ''
  return (
    <div className="page">
      <div className="head"><h1>Historial</h1><span className="mute n" style={{ fontSize: 22 }}>{done.length}</span></div>
      {!done.length && <div className="empty"><h3>Aún no hay entrenos</h3><p>Cuando termines uno aparecerá aquí. También puedes importar tu historial de Liftoff desde Ajustes.</p></div>}
      {done.slice(0, n).map(w => {
        const d = new Date(w.startedAt)
        const m = `${MONTHS[d.getMonth()]} ${d.getFullYear()}`
        const head = m !== lastM ? (lastM = m) : null
        return (
          <div key={w.id}>
            {head && <h3 className="mhead">{head}</h3>}
            <a className="item" href={`#/historial/${w.id}`}>
              <div className="hd"><b className="n">{d.getDate()}</b><span>{fmtDate(w.startedAt).split(' ')[0]}</span></div>
              <div className="grow">
                <div className="t">{w.name}</div>
                <div className="s">{w.entries.map(e => exMap.get(e.exerciseId)?.name).filter(Boolean).join(', ')}</div>
                <div className="s">{fmtDur(w.endedAt! - w.startedAt)} · {setCount(w)} series · {kg(tonnage(w))}</div>
              </div>
            </a>
          </div>
        )
      })}
      {done.length > n && <button className="btn ghost block" style={{ marginTop: 16 }} onClick={() => setN(n + 60)}>Ver más</button>}
    </div>
  )
}

export function WorkoutDetail({ id }: { id: string }) {
  const w = useLiveQuery(() => db.workouts.get(id), [id])
  const all = useWorkouts()
  const exMap = useExMap()
  const settings = useSettings()
  const active = useActive()
  const [edit, setEdit] = useState(false)
  const [menu, setMenu] = useState(false)
  const [saveAs, setSaveAs] = useState(false)
  if (w === undefined || !all) return null
  if (!w) return <div className="page"><Back to="#/historial" /><p className="empty">Este entreno ya no existe.</p></div>
  const prs = prsInWorkout(w, all)
  const upd = (fn: (d: Workout) => void) => { const d = structuredClone(w); fn(d); saveWorkout(d) }
  const dur = (w.endedAt ?? Date.now()) - w.startedAt

  return (
    <div className="page">
      <div className="head"><Back to="#/historial" /><div className="grow" />
        {edit ? <button className="btn dark sm" onClick={() => setEdit(false)}><I n="check" />Hecho</button>
          : <button className="icon bg" aria-label="Opciones" onClick={() => setMenu(true)}><I n="dots" /></button>}
      </div>
      {edit ? <input type="text" id="wd-name" className="title-in" aria-label="Nombre" defaultValue={w.name} onBlur={e => upd(d => { d.name = e.target.value.trim() || 'Entreno' })} />
        : <h1>{w.name}</h1>}
      <p className="mute" style={{ marginTop: 6 }}>{fmtDate(w.startedAt)} · {fmtTime(w.startedAt)}{w.source ? ` · importado de ${w.source}` : ''}</p>
      {edit && <label className="f" style={{ marginTop: 12 }}><span>Fecha</span>
        <input type="datetime-local" id="wd-date" className="dt" defaultValue={new Date(w.startedAt - new Date(w.startedAt).getTimezoneOffset() * 60000).toISOString().slice(0, 16)}
          onChange={e => { const t = new Date(e.target.value).getTime(); if (!isNaN(t)) upd(d => { const len = (d.endedAt ?? t) - d.startedAt; d.startedAt = t; d.endedAt = t + len }) }} /></label>}

      <div className="figs" style={{ marginTop: 20 }}>
        <div><b>{fmtDur(dur).replace(' min', '′').replace(' h ', 'h ')}</b><span>Duración</span></div>
        <div><b>{setCount(w)}</b><span>Series</span></div>
        <div><b>{kg(tonnage(w)).replace(' kg', '')}<small>{tonnage(w) >= 10000 ? '' : ' kg'}</small></b><span>Tonelaje</span></div>
      </div>

      {prs.length > 0 && (
        <div className="prs">
          {prs.map((p, i) => <div key={i}><span className="tag pr">Récord</span> <b>{exMap.get(p.exerciseId)?.name}</b> · {p.kind} <span className="n">{num(p.value)} kg</span></div>)}
        </div>
      )}

      {w.entries.map((e, ei) => {
        const ex = exMap.get(e.exerciseId)
        const best = Math.max(0, ...workSets(e.sets).map(s => e1rm(s.weight, s.reps, s.rir)))
        let k = 0
        return (
          <section key={ei} className="wde">
            <div className="row">
              <a className="grow" href={`#/ejercicio/${e.exerciseId}`} style={{ textDecoration: 'none' }}><h3>{ex?.name ?? 'Ejercicio'}</h3></a>
              {best > 0 && <span className="mute tiny">1RM est. <b className="n" style={{ fontSize: 17, color: 'var(--ink)' }}>{num(best)}</b></span>}
              {edit && <button className="icon" aria-label="Quitar ejercicio" onClick={() => upd(d => { d.entries.splice(ei, 1) })}><I n="trash" /></button>}
            </div>
            {e.note && <p className="mute small">{e.note}</p>}
            {!edit ? (
              <div className="wds">{e.sets.map((s, si) => <span key={si} className={'n' + (s.warmup ? ' wu' : '')}><i>{s.warmup ? 'C' : ++k}</i>{setLabel(s)}</span>)}</div>
            ) : (
              <div className="sets">
                <div className="sr hd ed"><span /><span>kg</span><span>Reps</span><span>RIR</span><span /></div>
                {e.sets.map((s, si) => (
                  <div className="sr ed" key={si}>
                    <span className="sno n" style={{ display: 'grid', placeItems: 'center' }}>{s.warmup ? 'C' : si + 1}</span>
                    <NumField label="kg" className="n" value={s.weight} onChange={v => upd(d => { d.entries[ei].sets[si].weight = v })} />
                    <NumField label="Reps" step="int" className="n" value={s.reps} onChange={v => upd(d => { d.entries[ei].sets[si].reps = v })} />
                    <NumField label="RIR" step="int" className="n rir" value={s.rir} placeholder="–" onChange={v => upd(d => { d.entries[ei].sets[si].rir = v })} />
                    <button className="icon" aria-label="Borrar serie" onClick={() => upd(d => { d.entries[ei].sets.splice(si, 1) })}><I n="x" /></button>
                  </div>
                ))}
                <button className="addset" onClick={() => upd(d => { const l = d.entries[ei].sets.at(-1); d.entries[ei].sets.push({ done: true, weight: l?.weight, reps: l?.reps }) })}><I n="plus" />Añadir serie</button>
              </div>
            )}
          </section>
        )
      })}
      {(w.notes || edit) && (edit
        ? <label className="f" style={{ marginTop: 20 }}><span>Notas</span><textarea id="wd-notes" defaultValue={w.notes ?? ''} onBlur={e => upd(d => { d.notes = e.target.value })} /></label>
        : <p className="note" style={{ marginTop: 20 }}>{w.notes}</p>)}

      <Sheet open={menu} onClose={() => setMenu(false)} title="Entreno">
        <Menu items={[
          { icon: 'edit', label: 'Editar series y fecha', onClick: () => { setEdit(true); setMenu(false) } },
          ...(!active ? [{ icon: 'play', label: 'Repetir este entreno', onClick: async () => {
            await startWorkout({ id: '', name: w.name, order: 0, updatedAt: 0, items: w.entries.map(e => ({ exerciseId: e.exerciseId, sets: e.sets.filter(s => !s.warmup).length || 1, rest: e.rest ?? settings.defaultRest, reps: e.reps })) })
            const a = (await db.workouts.toArray()).find(x => !x.endedAt)
            if (a) { a.routineId = w.routineId; await db.workouts.put(a) }
            go('/sesion')
          } }] : []),
          { icon: 'save', label: 'Guardar como rutina', onClick: () => { setMenu(false); setSaveAs(true) } },
          { icon: 'trash', label: 'Borrar entreno', danger: true, onClick: async () => {
            setMenu(false)
            if (await ask('¿Borrar este entreno?', 'No se puede deshacer (salvo que tengas una copia de seguridad).', 'Borrar', true)) { await db.workouts.delete(w.id); go('/historial') }
          } },
        ]} />
      </Sheet>
      <Sheet open={saveAs} onClose={() => setSaveAs(false)} title="Guardar como rutina">
        <input type="text" id="sa-name" defaultValue={w.name} />
        <button className="btn primary block" style={{ marginTop: 12 }} onClick={async () => {
          const name = (document.getElementById('sa-name') as HTMLInputElement).value.trim() || w.name
          await saveRoutineFrom(w, name); setSaveAs(false); toast(`Rutina «${name}» creada`)
        }}>Guardar</button>
      </Sheet>
    </div>
  )
}
