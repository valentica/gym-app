import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, DEFAULT_SETTINGS, type Exercise } from './db'

export function useHash() {
  const [h, setH] = useState(location.hash || '#/')
  useEffect(() => {
    const f = () => { setH(location.hash || '#/'); window.scrollTo(0, 0) }
    window.addEventListener('hashchange', f)
    return () => window.removeEventListener('hashchange', f)
  }, [])
  return h.replace(/^#/, '') || '/'
}
export const go = (p: string) => { location.hash = p }

export const useSettings = () => useLiveQuery(async () => ({ ...DEFAULT_SETTINGS, ...(await db.settings.get('main')) }), [], DEFAULT_SETTINGS)

export function useExMap() {
  return useLiveQuery(async () => new Map<string, Exercise>((await db.exercises.toArray()).map(e => [e.id, e])), [], new Map<string, Exercise>())
}
export const useWorkouts = () => useLiveQuery(() => db.workouts.orderBy('startedAt').reverse().toArray(), [], undefined)
export const useActive = () => useLiveQuery(async () => (await db.workouts.toArray()).find(w => !w.endedAt) ?? null, [], undefined)

export function useNow(ms = 1000) {
  const [n, setN] = useState(Date.now())
  useEffect(() => { const t = setInterval(() => setN(Date.now()), ms); return () => clearInterval(t) }, [ms])
  return n
}
