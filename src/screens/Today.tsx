import { useLiveQuery } from 'dexie-react-hooks'
import { db, type Routine, type Workout } from '../lib/db'
import { fmtClock, fmtDate, fmtDur, kg, setCount, tonnage, weekStart, ymd } from '../lib/calc'
import { go, useActive, useExMap, useNow, useSettings, useWorkouts } from '../lib/hooks'
import { startWorkout } from '../lib/workout'
import { I } from '../ui/icons'

const DOW = ['L', 'M', 'X', 'J', 'V', 'S', 'D']

export function WeekLine({ workouts, target }: { workouts: Workout[]; target: number }) {
  const ws = weekStart(Date.now())
  const days = DOW.map((_, i) => { const d = new Date(ws); d.setDate(d.getDate() + i); return d })
  const trained = new Set(workouts.filter(w => w.endedAt && w.startedAt >= ws).map(w => ymd(w.startedAt)))
  const t = ymd(new Date())
  const n = trained.size
  return (
    <div className="week">
      <div className="weekline">
        {days.map((d, i) => {
          const k = ymd(d)
          return (
            <div key={k} className={'st' + (trained.has(k) ? ' on' : '') + (k === t ? ' now' : '')}>
              <i /><span>{DOW[i]}</span>
            </div>
          )
        })}
      </div>
      <p className="weektxt"><b className="n">{n}</b><span className="n">/{target}</span> entrenos esta semana{n >= target ? ' · objetivo cumplido' : ''}</p>
    </div>
  )
}

function ago(t: number) {
  const d = Math.round((new Date(ymd(Date.now())).getTime() - new Date(ymd(t)).getTime()) / 864e5)
  return d <= 0 ? 'hoy' : d === 1 ? 'ayer' : `hace ${d} días`
}

export function Today() {
  const workouts = useWorkouts()
  const active = useActive()
  const settings = useSettings()
  const exMap = useExMap()
  const routines = useLiveQuery(() => db.routines.orderBy('order').toArray(), [], [] as Routine[])
  const now = useNow(1000)
  if (!workouts) return null
  const done = workouts.filter(w => w.endedAt)
  const lastByRoutine = new Map<string, number>()
  for (const w of done) if (w.routineId && !lastByRoutine.has(w.routineId)) lastByRoutine.set(w.routineId, w.startedAt)
  const lastW = done[0]

  const start = async (r?: Routine) => { await startWorkout(r); go('/sesion') }

  return (
    <div className="page">
      <div className="head">
        <div className="grow">
          <p className="mute small" style={{ fontWeight: 600 }}>{fmtDate(Date.now())}</p>
          <h1>Hoy</h1>
        </div>
        <a className="icon bg" href="#/ajustes" aria-label="Ajustes"><I n="gear" /></a>
      </div>

      {active && (
        <a className="live" href="#/sesion">
          <div className="grow">
            <span className="small">Entreno en marcha</span>
            <b>{active.name}</b>
          </div>
          <span className="n livet">{fmtClock((now - active.startedAt) / 1000)}</span>
          <I n="chev" className="chev" />
        </a>
      )}

      <WeekLine workouts={done} target={settings.weeklyTarget} />

      <section className="sec">
        <div className="row" style={{ marginBottom: 6 }}>
          <h2 className="grow">Empezar</h2>
          <a className="link" href="#/rutinas">Editar rutinas</a>
        </div>
        {routines.length === 0 && (
          <div className="note" style={{ marginBottom: 12 }}>Aún no tienes rutinas. Crea la tuya o parte de una plantilla PPL o Torso/Pierna en <a href="#/rutinas"><b>Rutinas</b></a>, o empieza un entreno libre y guárdalo como rutina al terminar.</div>
        )}
        <div className="list">
          {routines.map(r => (
            <button key={r.id} className="item rt" disabled={!!active} onClick={() => start(r)}>
              <div className="grow">
                <div className="t">{r.name}</div>
                <div className="s">{r.items.map(i => exMap.get(i.exerciseId)?.name).filter(Boolean).join(', ') || 'Sin ejercicios'}</div>
              </div>
              <span className="tiny mute" style={{ whiteSpace: 'nowrap' }}>{lastByRoutine.has(r.id) ? ago(lastByRoutine.get(r.id)!) : ''}</span>
              <span className="go"><I n="play" /></span>
            </button>
          ))}
        </div>
        <button className="btn ghost block" style={{ marginTop: 14 }} disabled={!!active} onClick={() => start()}><I n="plus" />Entreno libre</button>
      </section>

      {lastW && (
        <section className="sec">
          <h2>Último entreno</h2>
          <a className="item" href={`#/historial/${lastW.id}`}>
            <div className="grow">
              <div className="t">{lastW.name} · {ago(lastW.startedAt)}</div>
              <div className="s">{fmtDur((lastW.endedAt ?? lastW.startedAt) - lastW.startedAt)} · {setCount(lastW)} series · {kg(tonnage(lastW))}</div>
            </div>
            <I n="chev" className="chev" />
          </a>
        </section>
      )}
    </div>
  )
}
