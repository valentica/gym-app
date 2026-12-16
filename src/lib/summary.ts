import type { BodyWeight, Exercise, Workout } from './db'
import { e1rm, exerciseHistory, num, weeklyStats, workSets, ymd } from './calc'

/** Resumen compacto en texto para pegar en un chat de IA (pocos tokens). */
export function buildSummary(ws: Workout[], exMap: Map<string, Exercise>, bws: BodyWeight[], target: number, weeks: number) {
  const done = ws.filter(w => w.endedAt)
  const since = Date.now() - weeks * 7 * 864e5
  const recent = done.filter(w => w.startedAt >= since).sort((a, b) => a.startedAt - b.startedAt)
  const L: string[] = []
  L.push(`Datos de entrenamiento de fuerza, últimas ${weeks} semanas (pesos en kg; series "peso×reps", @n = RIR).`)
  L.push(`Objetivo: ${target} entrenos/semana. Entrenos en el periodo: ${recent.length}.`)

  const st = weeklyStats(done, exMap, weeks)
  L.push('\nSemanas (inicio: entrenos, series efectivas, tonelaje):')
  L.push(st.map(s => `${ymd(s.start).slice(5)}: ${s.sessions}, ${s.sets}, ${Math.round(s.tonnage)}`).join(' | '))

  const last4 = st.slice(-5, -1)
  const muscles = new Map<string, number>()
  last4.forEach(s => Object.entries(s.byMuscle).forEach(([m, v]) => muscles.set(m, (muscles.get(m) ?? 0) + (v ?? 0) / Math.max(1, last4.length))))
  L.push('\nSeries/semana por músculo (media 4 semanas, secundarios cuentan 0,5): ' + [...muscles.entries()].sort((a, b) => b[1] - a[1]).map(([m, v]) => `${m} ${num(v, 1)}`).join(', '))

  L.push('\nPor ejercicio (sesiones en orden; mejor serie y 1RM estimado Epley):')
  const ids = new Set(recent.flatMap(w => w.entries.map(e => e.exerciseId)))
  for (const id of ids) {
    const ex = exMap.get(id)
    const h = exerciseHistory(recent, id)
    if (!h.length) continue
    const pts = h.map(p => `${ymd(p.t).slice(5)} ${num(p.top.weight, 1)}×${p.top.reps}${p.top.rir != null ? '@' + p.top.rir : ''}(${p.sets}s)`)
    const e0 = h[0].e1rm, e1 = h.at(-1)!.e1rm
    const trend = e0 && e1 ? ` Δ1RM ${e1 >= e0 ? '+' : ''}${num(((e1 - e0) / e0) * 100, 0)}%` : ''
    L.push(`- ${ex?.name ?? id} [${ex?.muscle ?? '?'}]: ${pts.slice(-8).join(', ')}${h.length > 8 ? ` (${h.length} sesiones)` : ''}.${trend}`)
  }

  const lastW = recent.at(-1)
  if (lastW) {
    L.push(`\nÚltimo entreno (${ymd(lastW.startedAt)}, ${lastW.name}):`)
    for (const e of lastW.entries) {
      const s = workSets(e.sets)
      L.push(`- ${exMap.get(e.exerciseId)?.name}: ${s.map(x => `${num(x.weight, 1)}×${x.reps}${x.rir != null ? '@' + x.rir : ''}`).join(', ')}${s.length ? ` (1RM est. ${num(Math.max(...s.map(x => e1rm(x.weight, x.reps, x.rir))), 0)})` : ''}`)
    }
    if (lastW.notes) L.push(`Notas: ${lastW.notes}`)
  }

  const bw = bws.filter(b => new Date(b.date).getTime() >= since)
  if (bw.length) L.push(`\nPeso corporal: ${bw.slice(-10).map(b => `${b.date.slice(5)} ${num(b.weight, 1)}`).join(', ')}`)
  return L.join('\n')
}

export const DEFAULT_Q = 'Analiza mi progreso: qué ejercicios avanzan y cuáles están estancados, si el volumen por músculo está equilibrado, y dame 3-5 recomendaciones concretas para las próximas semanas. Sé breve y directo.'
