import { useEffect, useMemo, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type Workout, type WorkoutEntry, type SetEntry, type Routine } from '../lib/db'
import { e1rm, fmtClock, fmtDay, lastSetsFor, num, setLabel } from '../lib/calc'
import { useExMap, useNow, useSettings, go } from '../lib/hooks'
import { rest, useRest, keepAwake, unlockAudio } from '../lib/rest'
import { autoDriveBackup } from '../lib/drive'
import { finishWorkout, routineChanged, saveRoutineFrom, saveWorkout } from '../lib/workout'
import { ExercisePicker } from '../ui/ExercisePicker'
import { Menu, Sheet, ask, toast } from '../ui/kit'
import { NumField } from '../ui/kit'
import { I } from '../ui/icons'

export function Session() {
  const active = useLiveQuery(async () => (await db.workouts.toArray()).find(w => !w.endedAt) ?? null, [], undefined)
  const [w, setW] = useState<Workout | null>(null)
  const settings = useSettings()
  const loaded = useRef(false)
  useEffect(() => {
    if (active === undefined) return
    if (!loaded.current || !w || active?.id !== w.id) { setW(active); loaded.current = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active])
  useEffect(() => {
    if (!settings.keepAwake) return
    keepAwake(true)
    const v = () => document.visibilityState === 'visible' && keepAwake(true)
    document.addEventListener('visibilitychange', v)
    return () => { document.removeEventListener('visibilitychange', v); keepAwake(false) }
  }, [settings.keepAwake])

  if (active === undefined) return null
  if (!w) return (
    <div className="page"><div className="empty"><h3>No hay ningún entreno en marcha</h3><p>Empieza uno desde Hoy.</p></div><a className="btn dark" href="#/">Ir a Hoy</a></div>
  )
  return <SessionView key={w.id} w={w} setW={setW} />
}

function SessionView({ w, setW }: { w: Workout; setW: (w: Workout) => void }) {
  const exMap = useExMap()
  const settings = useSettings()
  const history = useLiveQuery(() => db.workouts.where('startedAt').below(w.startedAt).toArray(), [w.startedAt], [] as Workout[])
  const routine = useLiveQuery(() => (w.routineId ? db.routines.get(w.routineId) : undefined), [w.routineId])
  const now = useNow(1000)
  const [picker, setPicker] = useState<null | { mode: 'add' } | { mode: 'swap'; i: number }>(null)
  const [menu, setMenu] = useState<number | null>(null)
  const [finish, setFinish] = useState(false)
  const [rename, setRename] = useState(false)
  const [setMenuState, setSetMenu] = useState<{ ei: number; si: number } | null>(null)

  const update = (fn: (d: Workout) => void) => {
    const d: Workout = structuredClone(w)
    fn(d)
    setW(d)
    saveWorkout(d)
  }
  const setSet = (ei: number, si: number, patch: Partial<SetEntry>) => update(d => { Object.assign(d.entries[ei].sets[si], patch) })

  const last = useMemo(() => {
    const m = new Map<string, ReturnType<typeof lastSetsFor>>()
    for (const e of w.entries) if (!m.has(e.exerciseId)) m.set(e.exerciseId, lastSetsFor(history, e.exerciseId))
    return m
  }, [history, w.entries])
  const bests = useMemo(() => {
    const m = new Map<string, number>()
    for (const h of history) for (const e of h.entries) for (const s of e.sets) {
      if (!s.done || s.warmup) continue
      const v = e1rm(s.weight, s.reps, s.rir)
      if (v > (m.get(e.exerciseId) ?? 0)) m.set(e.exerciseId, v)
    }
    return m
  }, [history])

  const ph = (ei: number, si: number): SetEntry | undefined => {
    const e = w.entries[ei]
    const prev = last.get(e.exerciseId)?.sets.filter(s => !s.warmup)
    const own = e.sets[si]
    if (own.warmup) return undefined
    const workIdx = e.sets.slice(0, si).filter(s => !s.warmup).length
    if (prev?.length) return prev[Math.min(workIdx, prev.length - 1)]
    for (let k = si - 1; k >= 0; k--) if (e.sets[k].weight != null || e.sets[k].reps != null) return e.sets[k]
    return undefined
  }

  const toggleDone = (ei: number, si: number) => {
    unlockAudio()
    const s = w.entries[ei].sets[si]
    if (s.done) { setSet(ei, si, { done: false }); return }
    const p = ph(ei, si)
    const weight = s.weight ?? p?.weight
    const reps = s.reps ?? p?.reps
    if (reps == null) { toast('Pon las repeticiones'); return }
    const e = w.entries[ei]
    setSet(ei, si, { done: true, weight, reps, at: Date.now() })
    const v = e1rm(weight, reps, s.rir)
    const best = bests.get(e.exerciseId) ?? 0
    const sessionBest = Math.max(0, ...e.sets.filter((x, k) => k !== si && x.done && !x.warmup).map(x => e1rm(x.weight, x.reps, x.rir)))
    if (!s.warmup && best > 0 && v > best && v > sessionBest) toast(`Récord: 1RM estimado ${num(v)} kg`)
    rest.start(e.rest ?? settings.defaultRest)
  }

  const addSet = (ei: number) => update(d => {
    const sets = d.entries[ei].sets
    const l = sets[sets.length - 1]
    sets.push({ done: false, weight: l?.weight, reps: undefined })
  })

  const moveEntry = (i: number, dir: -1 | 1) => update(d => {
    const j = i + dir
    if (j < 0 || j >= d.entries.length) return
    ;[d.entries[i], d.entries[j]] = [d.entries[j], d.entries[i]]
  })

  const onPick = (ids: string[]) => {
    if (picker?.mode === 'swap') {
      const i = picker.i
      update(d => { d.entries[i].exerciseId = ids[0]; d.entries[i].sets.forEach(s => { if (!s.done) { s.weight = undefined; s.reps = undefined } }) })
    } else {
      update(d => { for (const id of ids) d.entries.push({ exerciseId: id, rest: settings.defaultRest, sets: [{ done: false }, { done: false }, { done: false }] }) })
    }
  }

  const doneSets = w.entries.reduce((a, e) => a + e.sets.filter(s => s.done).length, 0)
  const total = w.entries.reduce((a, e) => a + e.sets.length, 0)

  const discard = async () => {
    if (await ask('¿Descartar el entreno?', 'Se borra esta sesión y todo lo que has marcado en ella.', 'Descartar', true)) {
      await db.workouts.delete(w.id); rest.stop(); go('/')
    }
  }

  return (
    <div className="page full sess">
      <header className="sbar">
        <a className="icon" href="#/" aria-label="Salir (el entreno sigue)"><I n="back" /></a>
        <button className="sname grow" onClick={() => setRename(true)}>
          <b>{w.name}</b>
          <span className="n">{fmtClock((now - w.startedAt) / 1000)} · {doneSets}/{total} series</span>
        </button>
        <button className="btn primary sm" onClick={() => setFinish(true)}>Terminar</button>
      </header>

      {w.entries.map((e, ei) => {
        const ex = exMap.get(e.exerciseId)
        const l = last.get(e.exerciseId)
        let workNo = 0
        return (
          <section className="ex" key={ei + e.exerciseId}>
            <div className="exh">
              <a className="grow" href={`#/ejercicio/${e.exerciseId}`}><h3>{ex?.name ?? 'Ejercicio'}</h3></a>
              <button className="icon" aria-label="Opciones del ejercicio" onClick={() => setMenu(ei)}><I n="dots" /></button>
            </div>
            <p className="exmeta">
              {l ? <>Última vez, {fmtDay(l.t)}: <span className="n">{l.sets.filter(s => !s.warmup).map(setLabel).join('  ·  ')}</span></> : 'Primera vez con este ejercicio'}
            </p>
            {(e.reps || e.note) && <p className="exmeta">{e.reps && <>Objetivo {e.sets.filter(s => !s.warmup).length} × {e.reps}</>}{e.reps && e.note && ' · '}{e.note}</p>}
            <div className="sets" role="table">
              <div className="sr hd" role="row"><span>Serie</span><span>Anterior</span><span>kg</span><span>Reps</span><span>RIR</span><span /></div>
              {e.sets.map((s, si) => {
                const p = ph(ei, si)
                const prevS = l?.sets.filter(x => !x.warmup)[s.warmup ? -1 : workNo]
                const label = s.warmup ? 'C' : String(++workNo)
                return (
                  <div className={'sr' + (s.done ? ' done' : '') + (s.warmup ? ' wu' : '')} role="row" key={si}>
                    <button className="sno n" aria-label={s.warmup ? 'Serie de calentamiento; tocar para cambiar' : `Serie ${label}; tocar para opciones`} onClick={() => setSetMenu({ ei, si })}>{label}</button>
                    <span className="prev n">{prevS ? setLabel(prevS) : '–'}</span>
                    <NumField label="Peso en kg" className="n" value={s.weight} placeholder={p?.weight != null ? num(p.weight, 2) : 'kg'} onChange={v => setSet(ei, si, { weight: v })} />
                    <NumField label="Repeticiones" step="int" className="n" value={s.reps} placeholder={p?.reps != null ? String(p.reps) : '0'} onChange={v => setSet(ei, si, { reps: v })} />
                    <NumField label="RIR" step="int" className="n rir" value={s.rir} placeholder="–" onChange={v => setSet(ei, si, { rir: v })} />
                    <button className={'chk' + (s.done ? ' on' : '')} aria-pressed={s.done} aria-label={s.done ? 'Desmarcar serie' : 'Marcar serie hecha'} onClick={() => toggleDone(ei, si)}><I n="check" /></button>
                  </div>
                )
              })}
            </div>
            <button className="addset" onClick={() => addSet(ei)}><I n="plus" />Añadir serie</button>
          </section>
        )
      })}

      {!w.entries.length && <div className="empty"><h3>Entreno vacío</h3><p>Añade los ejercicios que vayas a hacer hoy.</p></div>}
      <button className="btn dark block" style={{ marginTop: 20 }} onClick={() => setPicker({ mode: 'add' })}><I n="plus" />Añadir ejercicio</button>

      <label className="f" style={{ marginTop: 24 }}>
        <span>Notas del entreno</span>
        <textarea id="w-notes" value={w.notes ?? ''} placeholder="Sensaciones, molestias, material ocupado…" onChange={ev => update(d => { d.notes = ev.target.value })} />
      </label>
      <button className="btn ghost block danger" style={{ marginTop: 16 }} onClick={discard}><I n="trash" />Descartar entreno</button>

      <RestBar />

      <ExercisePicker open={!!picker} multi={picker?.mode === 'add'} title={picker?.mode === 'swap' ? 'Cambiar por…' : 'Añadir ejercicios'} onClose={() => setPicker(null)} onPick={onPick} />

      <Sheet open={menu != null} onClose={() => setMenu(null)} title={menu != null ? exMap.get(w.entries[menu]?.exerciseId)?.name : ''}>
        {menu != null && w.entries[menu] && <EntryMenu e={w.entries[menu]} i={menu} n={w.entries.length}
          onRest={sec => update(d => { d.entries[menu].rest = sec })}
          onReps={r => update(d => { d.entries[menu].reps = r || undefined })}
          onNote={t => update(d => { d.entries[menu].note = t || undefined })}
          onSwap={() => { setPicker({ mode: 'swap', i: menu }); setMenu(null) }}
          onMove={dir => { moveEntry(menu, dir); setMenu(null) }}
          onRemove={async () => {
            const i = menu; setMenu(null)
            if (w.entries[i].sets.some(s => s.done) && !(await ask('¿Quitar el ejercicio?', 'Tiene series marcadas que se perderán.', 'Quitar', true))) return
            update(d => { d.entries.splice(i, 1) })
          }} />}
      </Sheet>

      {SetMenu()}

      <Sheet open={rename} onClose={() => setRename(false)} title="Nombre del entreno">
        <input type="text" id="w-name" defaultValue={w.name} onBlur={ev => update(d => { d.name = ev.target.value.trim() || 'Entreno' })} onKeyDown={ev => ev.key === 'Enter' && (ev.currentTarget.blur(), setRename(false))} />
        <button className="btn dark block" style={{ marginTop: 12 }} onClick={() => setRename(false)}>Listo</button>
      </Sheet>

      <FinishSheet open={finish} onClose={() => setFinish(false)} w={w} routine={routine} />
    </div>
  )

  // --- menú de serie (calentamiento / borrar)
  function SetMenu() {
    if (!setMenuState) return null
    const { ei, si } = setMenuState
    const s = w.entries[ei]?.sets[si]
    if (!s) return null
    return (
      <Sheet open onClose={() => setSetMenu(null)} title="Serie">
        <Menu items={[
          { icon: 'flag', label: s.warmup ? 'Marcar como serie efectiva' : 'Marcar como calentamiento', onClick: () => { setSet(ei, si, { warmup: !s.warmup }); setSetMenu(null) } },
          { icon: 'copy', label: 'Duplicar serie', onClick: () => { update(d => { d.entries[ei].sets.splice(si + 1, 0, { ...s, done: false, at: undefined }) }); setSetMenu(null) } },
          { icon: 'trash', label: 'Borrar serie', danger: true, onClick: () => { update(d => { d.entries[ei].sets.splice(si, 1) }); setSetMenu(null) } },
        ]} />
      </Sheet>
    )
  }
}
function EntryMenu({ e, i, n, onRest, onReps, onNote, onSwap, onMove, onRemove }: {
  e: WorkoutEntry; i: number; n: number; onRest: (s: number) => void; onReps: (r: string) => void; onNote: (t: string) => void
  onSwap: () => void; onMove: (d: -1 | 1) => void; onRemove: () => void
}) {
  const settings = useSettings()
  const r = e.rest ?? settings.defaultRest
  return (
    <>
      <div className="row" style={{ marginBottom: 14 }}>
        <span className="grow" style={{ fontWeight: 600 }}>Descanso</span>
        <button className="icon bg" aria-label="Menos descanso" onClick={() => onRest(Math.max(15, r - 15))}>−</button>
        <b className="n" style={{ fontSize: 26, width: 64, textAlign: 'center' }}>{fmtClock(r)}</b>
        <button className="icon bg" aria-label="Más descanso" onClick={() => onRest(r + 15)}>+</button>
      </div>
      <div className="row" style={{ marginBottom: 14 }}>
        <label className="f grow"><span>Reps objetivo</span><input type="text" id="e-reps" defaultValue={e.reps ?? ''} placeholder="p. ej. 6-8" onBlur={ev => onReps(ev.target.value.trim())} /></label>
      </div>
      <label className="f" style={{ marginBottom: 8 }}><span>Nota del ejercicio</span><input type="text" id="e-note" defaultValue={e.note ?? ''} placeholder="Asiento al 3, agarre…" onBlur={ev => onNote(ev.target.value.trim())} /></label>
      <Menu items={[
        { icon: 'swap', label: 'Cambiar por otro ejercicio', onClick: onSwap },
        ...(i > 0 ? [{ icon: 'up', label: 'Subir', onClick: () => onMove(-1) }] : []),
        ...(i < n - 1 ? [{ icon: 'down', label: 'Bajar', onClick: () => onMove(1) }] : []),
        { icon: 'trash', label: 'Quitar del entreno', danger: true, onClick: onRemove },
      ]} />
    </>
  )
}

export function RestBar() {
  const r = useRest()
  const now = useNow(250)
  if (!r) return null
  const left = (r.end - now) / 1000
  const over = left <= 0
  const pct = Math.max(0, Math.min(100, (left / r.total) * 100))
  return (
    <div className={'rest' + (over ? ' over' : '')} role="timer" aria-live="off">
      <div className="restfill" style={{ width: pct + '%' }} />
      <div className="restin">
        <button className="icon" aria-label="Quitar 15 segundos" onClick={() => rest.add(-15)}><span className="n">−15</span></button>
        <div className="grow restt">
          <b className="n">{over ? '¡Vamos!' : fmtClock(Math.ceil(left))}</b>
          <span>{over ? 'Descanso terminado' : 'Descanso'}</span>
        </div>
        <button className="icon" aria-label="Añadir 15 segundos" onClick={() => rest.add(15)}><span className="n">+15</span></button>
        <button className="icon" aria-label="Cerrar temporizador" onClick={() => rest.stop()}><I n="x" /></button>
      </div>
    </div>
  )
}

function FinishSheet({ open, onClose, w, routine }: { open: boolean; onClose: () => void; w: Workout; routine?: Routine }) {
  const doneSets = w.entries.reduce((a, e) => a + e.sets.filter(s => s.done).length, 0)
  const changed = routine ? routineChanged(routine, w) : true
  const [mode, setMode] = useState<'keep' | 'update' | 'new'>('keep')
  const [name, setName] = useState('')
  useEffect(() => { if (open) { setMode('keep'); setName(routine ? `${routine.name} (variante)` : w.name === 'Entreno libre' ? '' : w.name) } }, [open, routine, w.name])
  const go2 = async () => {
    let ok!: () => void
    autoDriveBackup(new Promise<void>(r => { ok = r }))
    const done = await finishWorkout(w)
    if (mode === 'update' && routine) await saveRoutineFrom(done, routine.name, routine.id)
    if (mode === 'new') await saveRoutineFrom(done, name.trim() || 'Rutina nueva')
    rest.stop()
    ok()
    onClose()
    toast(mode === 'keep' ? 'Entreno guardado' : 'Entreno y rutina guardados')
    go(`/historial/${w.id}`)
  }
  return (
    <Sheet open={open} onClose={onClose} title="Terminar entreno">
      {doneSets === 0 ? (
        <>
          <p className="mute" style={{ marginBottom: 16 }}>No has marcado ninguna serie. Marca alguna con ✓ o descarta el entreno.</p>
          <button className="btn block" onClick={onClose}>Volver</button>
        </>
      ) : (
        <>
          <p className="mute" style={{ marginBottom: 16 }}>{doneSets} series hechas. Las series sin marcar no se guardan.</p>
          {changed && w.entries.length > 0 && (
            <div style={{ marginBottom: 16 }}>
              <p style={{ fontWeight: 700, marginBottom: 8 }}>{routine ? `Has cambiado ejercicios o series respecto a «${routine.name}».` : '¿Quieres guardar este entreno como rutina?'}</p>
              <div className="opts">
                <label><input type="radio" name="fm" checked={mode === 'keep'} onChange={() => setMode('keep')} /> {routine ? 'Solo por hoy, no tocar la rutina' : 'No, solo guardar el entreno'}</label>
                {routine && <label><input type="radio" name="fm" checked={mode === 'update'} onChange={() => setMode('update')} /> Actualizar «{routine.name}» con estos cambios</label>}
                <label><input type="radio" name="fm" checked={mode === 'new'} onChange={() => setMode('new')} /> Guardar como rutina nueva</label>
              </div>
              {mode === 'new' && <input type="text" id="new-routine-name" style={{ marginTop: 10 }} placeholder="Nombre de la rutina" value={name} onChange={e => setName(e.target.value)} />}
            </div>
          )}
          <button className="btn primary block" onClick={go2}><I n="check" />Guardar entreno</button>
        </>
      )}
    </Sheet>
  )
}
