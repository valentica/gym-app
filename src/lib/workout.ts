import { db, uid, getSettings, type Routine, type Workout, type WorkoutEntry, type RoutineItem } from './db'
import { e1rm, exerciseHistory, workSets } from './calc'

export async function startWorkout(routine?: Routine) {
  const active = (await db.workouts.toArray()).find(w => !w.endedAt)
  if (active) return active.id
  const s = await getSettings()
  const entries: WorkoutEntry[] = (routine?.items ?? []).map(it => ({
    exerciseId: it.exerciseId,
    reps: it.reps,
    rest: it.rest ?? s.defaultRest,
    note: it.note,
    sets: Array.from({ length: Math.max(1, it.sets) }, () => ({ done: false })),
  }))
  const w: Workout = { id: uid(), name: routine?.name ?? 'Entreno libre', routineId: routine?.id, startedAt: Date.now(), entries }
  await db.workouts.add(w)
  return w.id
}

export const saveWorkout = (w: Workout) => db.workouts.put(w)

/** Limpia series vacías y cierra la sesión */
export async function finishWorkout(w: Workout) {
  const entries = w.entries
    .map(e => ({ ...e, sets: e.sets.filter(s => s.done) }))
    .filter(e => e.sets.length)
  const done = { ...w, entries, endedAt: Date.now() }
  await db.workouts.put(done)
  return done
}

export const toItems = (w: Workout, defRest: number): RoutineItem[] =>
  w.entries.map(e => ({ exerciseId: e.exerciseId, sets: Math.max(1, e.sets.filter(s => !s.warmup).length), reps: e.reps, rest: e.rest ?? defRest, note: e.note }))

export function routineChanged(r: Routine, w: Workout) {
  const a = r.items.map(i => `${i.exerciseId}:${i.sets}`).join('|')
  const b = w.entries.map(e => `${e.exerciseId}:${Math.max(1, e.sets.filter(s => !s.warmup).length)}`).join('|')
  return a !== b
}

export async function saveRoutineFrom(w: Workout, name: string, routineId?: string) {
  const s = await getSettings()
  const items = toItems(w, s.defaultRest)
  if (routineId) {
    await db.routines.update(routineId, { items, updatedAt: Date.now() })
    return routineId
  }
  const max = (await db.routines.orderBy('order').last())?.order ?? 0
  const id = uid()
  await db.routines.add({ id, name, items, order: max + 1, updatedAt: Date.now() })
  return id
}

/** Mejor 1RM estimado previo para un ejercicio (excluyendo un entreno) */
export async function bestBefore(exId: string, excludeId: string) {
  const ws = (await db.workouts.toArray()).filter(w => w.id !== excludeId)
  const h = exerciseHistory(ws, exId)
  return {
    e1rm: Math.max(0, ...h.map(p => p.e1rm)),
    maxW: Math.max(0, ...h.map(p => p.maxW)),
    any: h.length > 0,
  }
}

export function prsInWorkout(w: Workout, all: Workout[]) {
  const before = all.filter(x => x.endedAt && x.startedAt < w.startedAt)
  const out: { exerciseId: string; kind: string; value: number }[] = []
  for (const e of w.entries) {
    const sets = workSets(e.sets)
    if (!sets.length) continue
    const h = exerciseHistory(before, e.exerciseId)
    if (!h.length) continue
    const pe = Math.max(0, ...h.map(p => p.e1rm)), pw = Math.max(0, ...h.map(p => p.maxW))
    const ce = Math.max(0, ...sets.map(s => e1rm(s.weight, s.reps, s.rir))), cw = Math.max(0, ...sets.map(s => s.weight ?? 0))
    if (ce > pe && pe > 0) out.push({ exerciseId: e.exerciseId, kind: '1RM est.', value: ce })
    if (cw > pw && pw > 0) out.push({ exerciseId: e.exerciseId, kind: 'Peso máx.', value: cw })
  }
  return out
}
