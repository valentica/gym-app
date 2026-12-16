import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, MUSCLES, type Muscle, type Workout } from '../lib/db'
import { exerciseHistory, fmtDay, kg, num, records, weeklyStats, norm } from '../lib/calc'
import { useExMap, useSettings, useWorkouts, go } from '../lib/hooks'
import { BarChart, HBars, LineChart } from '../ui/charts'
import { Back, Menu, Sheet, ask, toast } from '../ui/kit'
import { I } from '../ui/icons'

export function Progress() {
  const ws = useWorkouts()
  const exMap = useExMap()
  const settings = useSettings()
  const [tab, setTab] = useState<'res' | 'ex' | 'rec'>('res')
  const [weeks, setWeeks] = useState(12)
  const done = useMemo(() => (ws ?? []).filter(w => w.endedAt), [ws])
  const stats = useMemo(() => weeklyStats(done, exMap, weeks), [done, exMap, weeks])
  if (!ws) return null

  const target = settings.weeklyTarget
  const past = stats.slice(0, -1) // semanas completas
  const lastN = past.slice(-4)
  const adh = past.length ? Math.round(100 * past.reduce((a, w) => a + Math.min(w.sessions, target), 0) / (past.length * target)) : 0
  const avgSets = lastN.length ? lastN.reduce((a, w) => a + w.sets, 0) / lastN.length : 0
  const avgTon = lastN.length ? lastN.reduce((a, w) => a + w.tonnage, 0) / lastN.length : 0
  const wl = (t: number) => { const d = new Date(t); return `${d.getDate()}/${d.getMonth() + 1}` }

  // volumen por músculo: media de las últimas 4 semanas completas + frecuencia
  const muscleRows = MUSCLES.map(m => {
    const sets = lastN.reduce((a, w) => a + (w.byMuscle[m] ?? 0), 0) / Math.max(1, lastN.length)
    return { m, sets }
  }).filter(r => r.sets > 0).sort((a, b) => b.sets - a.sets)
  const freq = new Map<Muscle, number>()
  const cutoff = lastN[0]?.start ?? 0
  const lastStart = stats.at(-1)?.start ?? Date.now()
  for (const w of done) {
    if (w.startedAt < cutoff || w.startedAt >= lastStart) continue
    const ms = new Set(w.entries.map(e => exMap.get(e.exerciseId)?.muscle ?? 'Otro'))
    ms.forEach(m => freq.set(m, (freq.get(m) ?? 0) + 1))
  }

  return (
    <div className="page">
      <div className="head"><h1>Progreso</h1><a className="btn sm dark" href="#/ia"><I n="spark" />Análisis IA</a></div>
      <div className="seg" style={{ marginBottom: 20 }}>
        <button className={tab === 'res' ? 'on' : ''} onClick={() => setTab('res')}>Resumen</button>
        <button className={tab === 'ex' ? 'on' : ''} onClick={() => setTab('ex')}>Ejercicios</button>
        <button className={tab === 'rec' ? 'on' : ''} onClick={() => setTab('rec')}>Récords</button>
      </div>
      {!done.length && <div className="empty"><h3>Todavía no hay datos</h3><p>Las gráficas aparecen al terminar tu primer entreno o al importar tu historial.</p></div>}

      {tab === 'res' && done.length > 0 && (
        <>
          <div className="figs">
            <div><b>{adh}<small>%</small></b><span>Adherencia</span></div>
            <div><b>{num(avgSets, 0)}</b><span>Series/semana</span></div>
            <div><b>{kg(avgTon).replace(' kg', '')}<small>{avgTon >= 10000 ? '' : ' kg'}</small></b><span>Tonelaje/semana</span></div>
          </div>
          <p className="mute tiny" style={{ marginTop: 6 }}>Medias de las últimas 4 semanas completas.</p>

          <div className="seg" style={{ margin: '20px 0 0' }}>
            {[8, 12, 26, 52].map(n => <button key={n} className={weeks === n ? 'on' : ''} onClick={() => setWeeks(n)}>{n} sem</button>)}
          </div>

          <section className="card sec">
            <h2>Entrenos por semana</h2>
            <p className="mute"><b>Adherencia</b> es cuánto cumples lo que te propones: de los {target} entrenos semanales que tienes como objetivo, qué porcentaje hiciste. Cambia el objetivo en Ajustes.</p>
            <BarChart label="Entrenos por semana" data={stats.map((w, i) => ({ key: w.start, label: wl(w.start), v: w.sessions, now: i === stats.length - 1, tip: `semana del ${fmtDay(w.start)}` }))} target={target} targetLabel={`objetivo ${target}`} />
          </section>

          <section className="card sec">
            <h2>Volumen por músculo</h2>
            <p className="mute"><b>Volumen</b> = series efectivas a la semana por grupo muscular (los secundarios cuentan media serie). La franja verde marca 10–20 series, el rango que suele usarse como referencia para hipertrofia. <b>Frecuencia</b> = días por semana que lo trabajas.</p>
            <HBars band={[10, 20]} rows={muscleRows.map(r => ({ label: r.m, v: r.sets, sub: `${num(r.sets, 0)} · ${num((freq.get(r.m) ?? 0) / Math.max(1, lastN.length), 1)}×` }))} />
            <p className="mute tiny" style={{ marginTop: 8 }}>Series por semana · veces por semana (media 4 semanas)</p>
          </section>

          <section className="card sec">
            <h2>Series por semana</h2>
            <p className="mute">Todas las series efectivas, sin contar calentamientos.</p>
            <BarChart label="Series por semana" data={stats.map((w, i) => ({ key: w.start, label: wl(w.start), v: w.sets, now: i === stats.length - 1, tip: `semana del ${fmtDay(w.start)}` }))} />
          </section>

          <section className="card sec">
            <h2>Tonelaje semanal</h2>
            <p className="mute"><b>Tonelaje</b> = kilos × repeticiones sumados. Se parece al volumen pero premia cargas altas; útil para ver tendencias, no para comparar músculos.</p>
            <BarChart label="Tonelaje semanal" fmt={v => v >= 1000 ? `${num(v / 1000, 0)}t` : String(Math.round(v))} data={stats.map((w, i) => ({ key: w.start, label: wl(w.start), v: w.tonnage, now: i === stats.length - 1, tip: `semana del ${fmtDay(w.start)}` }))} />
          </section>
        </>
      )}

      {tab === 'ex' && <ExerciseList workouts={done} />}
      {tab === 'rec' && <RecordList workouts={done} />}
    </div>
  )
}

function ExerciseList({ workouts }: { workouts: Workout[] }) {
  const exMap = useExMap()
  const [q, setQ] = useState('')
  const rows = useMemo(() => {
    const last = new Map<string, { t: number; n: number }>()
    for (const w of workouts) for (const e of w.entries) {
      if (!e.sets.some(s => s.done)) continue
      const c = last.get(e.exerciseId)
      last.set(e.exerciseId, { t: Math.max(c?.t ?? 0, w.startedAt), n: (c?.n ?? 0) + 1 })
    }
    return [...last.entries()].map(([id, v]) => ({ id, ...v, ex: exMap.get(id) })).filter(r => r.ex).sort((a, b) => b.t - a.t)
  }, [workouts, exMap])
  const nq = norm(q)
  return (
    <>
      <input type="search" id="exl-q" placeholder="Buscar ejercicio" value={q} onChange={e => setQ(e.target.value)} style={{ marginBottom: 8 }} />
      <div className="list">
        {rows.filter(r => !nq || norm(r.ex!.name).includes(nq)).map(r => (
          <a key={r.id} className="item" href={`#/ejercicio/${r.id}`}>
            <div className="grow"><div className="t">{r.ex!.name}</div><div className="s">{r.ex!.muscle} · {r.n} sesiones · última {fmtDay(r.t)}</div></div>
            <I n="chev" className="chev" />
          </a>
        ))}
      </div>
      <a className="btn ghost block" style={{ marginTop: 16 }} href="#/ejercicios">Todos los ejercicios</a>
    </>
  )
}

function RecordList({ workouts }: { workouts: Workout[] }) {
  const exMap = useExMap()
  const rows = useMemo(() => {
    const ids = new Set(workouts.flatMap(w => w.entries.map(e => e.exerciseId)))
    return [...ids].map(id => ({ id, ex: exMap.get(id), r: records(exerciseHistory(workouts, id)) }))
      .filter(x => x.ex && (x.r.e1rm || x.r.maxReps))
      .sort((a, b) => (b.r.e1rm?.t ?? b.r.maxReps?.t ?? 0) - (a.r.e1rm?.t ?? a.r.maxReps?.t ?? 0))
  }, [workouts, exMap])
  return (
    <>
      <p className="mute small" style={{ marginBottom: 10 }}>Ordenados por el récord más reciente. 1RM estimado con la fórmula de Epley a partir de tu mejor serie (hasta 15 reps, sumando el RIR si lo apuntas).</p>
      <div className="list">
        {rows.map(({ id, ex, r }) => (
          <a key={id} className="item" href={`#/ejercicio/${id}`}>
            <div className="grow">
              <div className="t">{ex!.name}</div>
              <div className="s">{r.maxW ? `Máx. ${num(r.maxW.v, 2)} kg` : `Máx. ${r.maxReps?.v} reps`}{r.e1rm ? ` · mejor serie ${num(r.e1rm.s.weight, 2)}×${r.e1rm.s.reps} · ${fmtDay(r.e1rm.t)}` : ''}</div>
            </div>
            {r.e1rm && <div className="recv"><b className="n">{num(r.e1rm.v, 0)}</b><span>1RM est.</span></div>}
          </a>
        ))}
      </div>
    </>
  )
}

export function ExerciseDetail({ id }: { id: string }) {
  const ex = useLiveQuery(() => db.exercises.get(id), [id])
  const ws = useWorkouts()
  const exMap = useExMap()
  const [metric, setMetric] = useState<'e1rm' | 'maxW' | 'vol'>('e1rm')
  const [menu, setMenu] = useState(false)
  const [edit, setEdit] = useState(false)
  const [merge, setMerge] = useState(false)
  const hist = useMemo(() => exerciseHistory((ws ?? []).filter(w => w.endedAt), id), [ws, id])
  if (ex === undefined || !ws) return null
  if (!ex) return <div className="page"><Back /><p className="empty">Ejercicio no encontrado.</p></div>
  const rec = records(hist)
  const hasW = hist.some(p => p.maxW > 0)
  const m = !hasW ? 'reps' : metric
  const data = hist.map(p => ({
    t: p.t,
    v: m === 'e1rm' ? p.e1rm : m === 'maxW' ? p.maxW : m === 'vol' ? p.vol : p.maxReps,
    tip: `${num(p.top.weight, 2)}×${p.top.reps}`,
  })).filter(p => p.v > 0)
  const first = data[0]?.v, lastV = data.at(-1)?.v
  const change = first && lastV && data.length > 1 ? ((lastV - first) / first) * 100 : null
  const others = [...exMap.values()].filter(e => e.id !== id && !e.archived).sort((a, b) => a.name.localeCompare(b.name, 'es'))

  return (
    <div className="page">
      <div className="head"><Back to="#/progreso" /><div className="grow" /><button className="icon bg" aria-label="Opciones" onClick={() => setMenu(true)}><I n="dots" /></button></div>
      <h1>{ex.name}</h1>
      <p className="mute" style={{ marginTop: 6 }}>{ex.muscle}{ex.secondary?.length ? ` · también ${ex.secondary.join(', ')}` : ''} · {hist.length} sesiones</p>
      {ex.notes && <p className="note" style={{ marginTop: 12 }}>{ex.notes}</p>}

      {hist.length === 0 ? <div className="empty">Aún no has hecho este ejercicio.</div> : (
        <>
          <div className="figs" style={{ marginTop: 20 }}>
            {rec.e1rm && <div><b>{num(rec.e1rm.v, 0)}<small> kg</small></b><span>1RM estimado</span></div>}
            {rec.maxW && <div><b>{num(rec.maxW.v, 2)}<small> kg</small></b><span>Peso máximo</span></div>}
            {!hasW && rec.maxReps && <div><b>{rec.maxReps.v}</b><span>Reps máximas</span></div>}
            {change != null && <div><b style={{ color: change >= 0 ? 'var(--green)' : 'var(--red)' }}>{change >= 0 ? '+' : ''}{num(change, 0)}<small>%</small></b><span>desde {fmtDay(data[0].t)}</span></div>}
          </div>
          {hasW && <div className="seg" style={{ margin: '20px 0 12px' }}>
            <button className={metric === 'e1rm' ? 'on' : ''} onClick={() => setMetric('e1rm')}>1RM est.</button>
            <button className={metric === 'maxW' ? 'on' : ''} onClick={() => setMetric('maxW')}>Peso máx.</button>
            <button className={metric === 'vol' ? 'on' : ''} onClick={() => setMetric('vol')}>Tonelaje</button>
          </div>}
          <LineChart label={`Evolución de ${ex.name}`} data={data} fmt={v => m === 'vol' ? (v >= 1000 ? `${num(v / 1000, 1)}t` : String(Math.round(v))) : num(v, v < 20 ? 1 : 0)} height={220} />

          <section className="sec">
            <h2>Sesiones</h2>
            <div className="list">
              {[...hist].reverse().slice(0, 40).map(p => {
                const w = ws.find(x => x.startedAt === p.t)
                const sets = w?.entries.filter(e => e.exerciseId === id).flatMap(e => e.sets.filter(s => s.done && !s.warmup)) ?? []
                return (
                  <a key={p.t} className="item" href={w ? `#/historial/${w.id}` : undefined}>
                    <div className="hd"><b className="n">{new Date(p.t).getDate()}</b><span>{fmtDay(p.t).split(' ')[1]}</span></div>
                    <div className="grow"><div className="n" style={{ fontSize: 19 }}>{sets.map(s => `${num(s.weight, 2)}×${s.reps}`).join('  ')}</div>
                      <div className="s">{p.e1rm ? `1RM est. ${num(p.e1rm, 0)} kg · ` : ''}{kg(p.vol)}</div></div>
                  </a>
                )
              })}
            </div>
          </section>
        </>
      )}

      <Sheet open={menu} onClose={() => setMenu(false)} title={ex.name}>
        <Menu items={[
          { icon: 'edit', label: 'Editar nombre, músculo y notas', onClick: () => { setMenu(false); setEdit(true) } },
          { icon: 'swap', label: 'Fusionar con otro ejercicio', onClick: () => { setMenu(false); setMerge(true) } },
          { icon: 'trash', label: ex.archived ? 'Volver a mostrar en la lista' : 'Ocultar de la lista', onClick: async () => { await db.exercises.update(id, { archived: !ex.archived }); setMenu(false); toast(ex.archived ? 'Visible otra vez' : 'Oculto. Su historial se mantiene.') } },
        ]} />
      </Sheet>
      <Sheet open={edit} onClose={() => setEdit(false)} title="Editar ejercicio">
        <div className="stack">
          <label className="f"><span>Nombre</span><input type="text" id="exe-name" defaultValue={ex.name} onBlur={e => db.exercises.update(id, { name: e.target.value.trim() || ex.name })} /></label>
          <label className="f"><span>Músculo principal</span><select id="exe-muscle" value={ex.muscle} onChange={e => db.exercises.update(id, { muscle: e.target.value as Muscle })}>{MUSCLES.map(x => <option key={x}>{x}</option>)}</select></label>
          <div className="f"><span className="mute small" style={{ fontWeight: 600 }}>Secundarios (cuentan media serie)</span>
            <div className="chips wrapchips" style={{ marginTop: 6 }}>
              {MUSCLES.filter(x => x !== ex.muscle).map(x => {
                const on = ex.secondary?.includes(x)
                return <button key={x} className={on ? 'on' : ''} onClick={() => db.exercises.update(id, { secondary: on ? ex.secondary!.filter(y => y !== x) : [...(ex.secondary ?? []), x] })}>{x}</button>
              })}
            </div>
          </div>
          <label className="f"><span>Notas</span><textarea id="exe-notes" defaultValue={ex.notes ?? ''} placeholder="Ajustes de máquina, técnica…" onBlur={e => db.exercises.update(id, { notes: e.target.value.trim() || undefined })} /></label>
          <button className="btn dark block" onClick={() => setEdit(false)}>Listo</button>
        </div>
      </Sheet>
      <Sheet open={merge} onClose={() => setMerge(false)} title="Fusionar con…">
        <p className="mute" style={{ marginBottom: 12 }}>Todo el historial de «{ex.name}» pasará al ejercicio que elijas, y este desaparecerá. Útil si tienes el mismo ejercicio con dos nombres.</p>
        <div className="list">
          {others.map(o => (
            <button key={o.id} className="item" onClick={async () => {
              if (!(await ask(`¿Fusionar en «${o.name}»?`, 'No se puede deshacer.', 'Fusionar', true))) return
              await db.transaction('rw', db.workouts, db.routines, db.exercises, async () => {
                await db.workouts.toCollection().modify(w => { w.entries.forEach(e => { if (e.exerciseId === id) e.exerciseId = o.id }) })
                await db.routines.toCollection().modify(r => { r.items.forEach(e => { if (e.exerciseId === id) e.exerciseId = o.id }) })
                await db.exercises.delete(id)
              })
              setMerge(false); toast('Ejercicios fusionados'); go(`/ejercicio/${o.id}`)
            }}><div className="grow"><div className="t">{o.name}</div><div className="s">{o.muscle}</div></div></button>
          ))}
        </div>
      </Sheet>
    </div>
  )
}

export function ExercisesAll() {
  const all = useLiveQuery(() => db.exercises.toArray(), [])
  const [q, setQ] = useState('')
  const [show, setShow] = useState(false)
  if (!all) return null
  const nq = norm(q)
  const list = all.filter(e => (show || !e.archived) && (!nq || norm(e.name).includes(nq))).sort((a, b) => a.muscle.localeCompare(b.muscle) || a.name.localeCompare(b.name, 'es'))
  let lastM = ''
  return (
    <div className="page">
      <div className="head"><Back to="#/progreso" /><h1>Ejercicios</h1></div>
      <input type="search" id="exa-q" placeholder="Buscar" value={q} onChange={e => setQ(e.target.value)} />
      <label className="switch"><span className="grow">Mostrar ocultos</span><input type="checkbox" id="exa-arch" checked={show} onChange={e => setShow(e.target.checked)} /></label>
      {list.map(e => {
        const h = e.muscle !== lastM ? (lastM = e.muscle) : null
        return <div key={e.id}>{h && <h3 className="mhead">{h}</h3>}<a className="item" href={`#/ejercicio/${e.id}`}><div className="grow"><div className="t">{e.name}{e.archived ? ' (oculto)' : ''}</div></div><I n="chev" className="chev" /></a></div>
      })}
    </div>
  )
}
