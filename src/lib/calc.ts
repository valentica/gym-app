import type { Exercise, Muscle, SetEntry, Workout } from './db'

export const pad = (n: number) => String(n).padStart(2, '0')
export const ymd = (d: Date | number) => {
  const x = new Date(d)
  return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`
}
export const today = () => ymd(new Date())
export const parseYmd = (s: string) => {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d)
}

/** Lunes 00:00 de la semana de la fecha */
export function weekStart(t: number | Date) {
  const d = new Date(t)
  d.setHours(0, 0, 0, 0)
  const day = (d.getDay() + 6) % 7
  d.setDate(d.getDate() - day)
  return d.getTime()
}

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
const DAYS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb']
export const fmtDay = (t: number | Date) => { const d = new Date(t); return `${d.getDate()} ${MONTHS[d.getMonth()]}` }
export const fmtDate = (t: number | Date) => {
  const d = new Date(t)
  const sameYear = d.getFullYear() === new Date().getFullYear()
  return `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}${sameYear ? '' : ' ' + d.getFullYear()}`
}
export const fmtTime = (t: number) => { const d = new Date(t); return `${pad(d.getHours())}:${pad(d.getMinutes())}` }
export const fmtDur = (ms: number) => {
  const m = Math.round(ms / 60000)
  return m >= 60 ? `${Math.floor(m / 60)} h ${pad(m % 60)} min` : `${m} min`
}
export const fmtClock = (s: number) => `${Math.floor(s / 60)}:${pad(Math.max(0, Math.floor(s % 60)))}`

export const num = (n: number | undefined, d = 1) => {
  if (n == null || isNaN(n)) return '–'
  const r = Math.round(n * 10 ** d) / 10 ** d
  return r.toLocaleString('es-ES', { maximumFractionDigits: d })
}
export const kg = (n: number) => n >= 10000 ? `${num(n / 1000, 1)} t` : `${num(n, 0)} kg`

/** 1RM estimado (Epley). Solo fiable hasta ~12 reps. Si hay RIR, se suman las reps en reserva. */
export function e1rm(weight?: number, reps?: number, rir?: number) {
  if (!weight || !reps || reps < 1) return 0
  const r = reps + (rir && rir > 0 ? Math.min(rir, 4) : 0)
  if (r === 1) return weight
  if (r > 15) return 0
  return weight * (1 + r / 30)
}

export const workSets = (sets: SetEntry[]) => sets.filter(s => s.done && !s.warmup && (s.reps ?? 0) > 0)

export const tonnage = (w: Workout) =>
  w.entries.reduce((a, e) => a + workSets(e.sets).reduce((b, s) => b + (s.weight ?? 0) * (s.reps ?? 0), 0), 0)

export const setCount = (w: Workout) => w.entries.reduce((a, e) => a + workSets(e.sets).length, 0)

export interface ExPoint { t: number; e1rm: number; top: SetEntry; vol: number; sets: number; maxW: number; maxReps: number }

/** Una fila por sesión en la que aparece el ejercicio */
export function exerciseHistory(workouts: Workout[], exId: string): ExPoint[] {
  const out: ExPoint[] = []
  for (const w of workouts) {
    if (!w.endedAt) continue
    const sets = w.entries.filter(e => e.exerciseId === exId).flatMap(e => workSets(e.sets))
    if (!sets.length) continue
    let best = sets[0], be = 0, vol = 0, maxW = 0, maxReps = 0
    for (const s of sets) {
      const v = e1rm(s.weight, s.reps, s.rir)
      if (v > be) { be = v; best = s }
      vol += (s.weight ?? 0) * (s.reps ?? 0)
      maxW = Math.max(maxW, s.weight ?? 0)
      maxReps = Math.max(maxReps, s.reps ?? 0)
    }
    if (!be) best = sets.reduce((a, b) => ((b.weight ?? 0) > (a.weight ?? 0) || ((b.weight ?? 0) === (a.weight ?? 0) && (b.reps ?? 0) > (a.reps ?? 0)) ? b : a))
    out.push({ t: w.startedAt, e1rm: be, top: best, vol, sets: sets.length, maxW, maxReps })
  }
  return out.sort((a, b) => a.t - b.t)
}

export interface Records { e1rm?: { v: number; t: number; s: SetEntry }; maxW?: { v: number; t: number; reps: number }; maxReps?: { v: number; t: number; w: number }; vol?: { v: number; t: number } }

export function records(hist: ExPoint[]): Records {
  const r: Records = {}
  for (const p of hist) {
    if (p.e1rm && (!r.e1rm || p.e1rm > r.e1rm.v)) r.e1rm = { v: p.e1rm, t: p.t, s: p.top }
    if (p.maxW && (!r.maxW || p.maxW > r.maxW.v)) r.maxW = { v: p.maxW, t: p.t, reps: p.top.weight === p.maxW ? p.top.reps ?? 0 : 0 }
    if (p.maxReps && (!r.maxReps || p.maxReps > r.maxReps.v)) r.maxReps = { v: p.maxReps, t: p.t, w: 0 }
    if (p.vol && (!r.vol || p.vol > r.vol.v)) r.vol = { v: p.vol, t: p.t }
  }
  return r
}

export interface WeekStat { start: number; sessions: number; tonnage: number; sets: number; byMuscle: Partial<Record<Muscle, number>>; days: Set<string> }

export function weeklyStats(workouts: Workout[], exMap: Map<string, Exercise>, weeks: number): WeekStat[] {
  const now = weekStart(Date.now())
  const list: WeekStat[] = []
  for (let i = weeks - 1; i >= 0; i--) {
    const d = new Date(now); d.setDate(d.getDate() - i * 7)
    list.push({ start: d.getTime(), sessions: 0, tonnage: 0, sets: 0, byMuscle: {}, days: new Set() })
  }
  const idx = new Map(list.map((w, i) => [w.start, i]))
  for (const w of workouts) {
    if (!w.endedAt) continue
    const i = idx.get(weekStart(w.startedAt))
    if (i == null) continue
    const ws = list[i]
    ws.sessions++
    ws.days.add(ymd(w.startedAt))
    ws.tonnage += tonnage(w)
    for (const e of w.entries) {
      const n = workSets(e.sets).length
      if (!n) continue
      ws.sets += n
      const ex = exMap.get(e.exerciseId)
      const m = ex?.muscle ?? 'Otro'
      ws.byMuscle[m] = (ws.byMuscle[m] ?? 0) + n
      for (const s of ex?.secondary ?? []) ws.byMuscle[s] = (ws.byMuscle[s] ?? 0) + n * 0.5
    }
  }
  return list
}

/** Última sesión terminada con ese ejercicio (antes de `before`) */
export function lastSetsFor(workouts: Workout[], exId: string, before?: number): { t: number; sets: SetEntry[] } | null {
  let best: Workout | null = null
  for (const w of workouts) {
    if (!w.endedAt || (before && w.startedAt >= before)) continue
    if (!w.entries.some(e => e.exerciseId === exId && e.sets.some(s => s.done))) continue
    if (!best || w.startedAt > best.startedAt) best = w
  }
  if (!best) return null
  return { t: best.startedAt, sets: best.entries.filter(e => e.exerciseId === exId).flatMap(e => e.sets.filter(s => s.done)) }
}

export const setLabel = (s: SetEntry) =>
  `${s.weight != null ? num(s.weight, 2) : '–'}×${s.reps ?? '–'}${s.rir != null ? ` @${s.rir}` : ''}`

export function norm(s: string) {
  return s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim()
}
