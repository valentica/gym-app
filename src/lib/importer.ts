import { db, uid, type Exercise, type Muscle, type SetEntry, type Workout } from './db'
import { norm } from './calc'

export function parseCSV(text: string): string[][] {
  text = text.replace(/^﻿/, '')
  const first = text.split('\n')[0]
  const delim = [',', ';', '\t'].sort((a, b) => first.split(b).length - first.split(a).length)[0]
  const rows: string[][] = []
  let row: string[] = [], f = '', q = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++ } else q = false }
      else f += c
    } else if (c === '"') q = true
    else if (c === delim) { row.push(f); f = '' }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++
      row.push(f); f = ''
      if (row.some(x => x !== '')) rows.push(row)
      row = []
    } else f += c
  }
  row.push(f)
  if (row.some(x => x !== '')) rows.push(row)
  return rows
}

const RULES: [RegExp, Muscle][] = [
  [/curl (de )?pierna|femoral|isquio|leg curl|hamstring|buenos dias|good morning|rumano|romanian|rdl|stiff/, 'Isquios'],
  [/aduc|adduct/, 'Aductor'],
  [/abduc|abduct|hip thrust|gluteo|glute|puente|patada/, 'Glúteo'],
  [/gemelo|calf|calves|soleo|pantorrilla/, 'Gemelo'],
  [/sentadilla|squat|prensa|leg press|extension de (pierna|cuadriceps)|leg extension|zancada|lunge|bulgara|hack|cuadriceps/, 'Cuádriceps'],
  [/triceps|tricep|press frances|skull|fondos en banco|pushdown|tras nuca/, 'Tríceps'],
  [/curl|biceps|bicep|bayesian|martillo|hammer|predicador|preacher/, 'Bíceps'],
  [/lateral|hombro|shoulder|militar|overhead|press arnold|face pull|posterior|pajaro|rear delt|deltoid/, 'Hombro'],
  [/remo|row|jalon|pulldown|dominada|pull.?up|chin|pullover|espalda|lat |peso muerto|deadlift|encogimiento|shrug/, 'Espalda'],
  [/press (de )?banca|bench|pecho|chest|apertura|fly|pec|fondos|dip|flexion|push.?up|press inclinado|incline press|cruce/, 'Pecho'],
  [/crunch|abdominal|abs|plancha|plank|core|oblicuo|rueda|elevacion de piernas|leg raise/, 'Core'],
  [/muneca|wrist|antebrazo|forearm/, 'Antebrazo'],
]
export function guessMuscle(name: string): Muscle {
  const n = norm(name)
  for (const [re, m] of RULES) if (re.test(n)) return m
  return 'Otro'
}

function parseDate(s: string): number {
  s = s.trim()
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?/)
  if (m) return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] ?? 0)).getTime()
  // Hevy: "30 Mar 2024, 07:12"
  m = s.match(/^(\d{1,2}) (\w{3})\w* (\d{4}),? (\d{1,2}):(\d{2})/)
  if (m) {
    const mon = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'].indexOf(m[2].toLowerCase().slice(0, 3))
    const mon2 = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'].indexOf(m[2].toLowerCase().slice(0, 3))
    return new Date(+m[3], mon >= 0 ? mon : mon2, +m[1], +m[4], +m[5]).getTime()
  }
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[ ,]+(\d{1,2}):(\d{2}))?/)
  if (m) return new Date(+m[3], +m[2] - 1, +m[1], +(m[4] ?? 12), +(m[5] ?? 0)).getTime()
  const t = Date.parse(s)
  return isNaN(t) ? NaN : t
}
function parseDuration(s: string): number {
  if (!s) return 0
  const h = s.match(/(\d+)\s*(h|hour)/i), mi = s.match(/(\d+)\s*(m(?!s)|min)/i), se = s.match(/(\d+)\s*(s|sec)/i)
  if (h || mi || se) return ((+(h?.[1] ?? 0)) * 3600 + (+(mi?.[1] ?? 0)) * 60 + (+(se?.[1] ?? 0))) * 1000
  const c = s.match(/^(\d+):(\d{2})(?::(\d{2}))?$/)
  if (c) return c[3] ? (+c[1] * 3600 + +c[2] * 60 + +c[3]) * 1000 : (+c[1] * 60 + +c[2]) * 1000
  return 0
}

export interface Parsed {
  source: string
  workouts: { start: number; end?: number; name: string; notes?: string; entries: { name: string; note?: string; sets: { w?: number; r?: number; rpe?: number; warm?: boolean }[] }[] }[]
  exerciseNames: string[]
  weightsRaw: number[]
  unitGuess: 'kg' | 'lb'
  unitFixed: boolean
}

const H = (hs: string[], ...names: string[]) => hs.findIndex(h => names.includes(norm(h).replace(/\s+/g, ' ')))

export function interpret(text: string): Parsed {
  const rows = parseCSV(text)
  if (rows.length < 2) throw new Error('El archivo está vacío o no es un CSV.')
  const hs = rows[0]
  const iDate = H(hs, 'fecha', 'date', 'start_time', 'start time')
  const iEnd = H(hs, 'end_time', 'end time')
  const iDur = H(hs, 'duracion', 'duration')
  const iWName = H(hs, 'nombre del entreno', 'workout name', 'title', 'workout')
  const iEx = H(hs, 'nombre del ejercicio', 'exercise name', 'exercise_title', 'exercise')
  const iOrder = H(hs, 'orden de las series', 'set order', 'set_index')
  const iType = H(hs, 'set_type')
  const iWkg = H(hs, 'weight_kg')
  const iW = iWkg >= 0 ? iWkg : H(hs, 'peso', 'weight', 'weight_lbs')
  const iR = H(hs, 'reps', 'repeticiones')
  const iRpe = H(hs, 'rpe')
  const iNote = H(hs, 'notas', 'notes', 'exercise_notes')
  const iWNote = H(hs, 'workout notes', 'description', 'notas del entreno')
  if (iDate < 0 || iEx < 0) throw new Error('No reconozco el formato: faltan las columnas de fecha o ejercicio.')
  const source = norm(hs[iDate]) === 'fecha' ? 'Liftoff' : hs.includes('exercise_title') ? 'Hevy' : 'CSV'

  const byKey = new Map<string, Parsed['workouts'][number]>()
  const names = new Set<string>()
  const weights: number[] = []
  for (const r of rows.slice(1)) {
    const start = parseDate(r[iDate] ?? '')
    const exName = (r[iEx] ?? '').trim()
    if (isNaN(start) || !exName) continue
    const key = r[iDate] + '|' + (iWName >= 0 ? r[iWName] : '')
    let w = byKey.get(key)
    if (!w) {
      const endT = iEnd >= 0 ? parseDate(r[iEnd]) : NaN
      const dur = iDur >= 0 ? parseDuration(r[iDur]) : 0
      w = { start, end: !isNaN(endT) ? endT : dur ? start + dur : undefined, name: (iWName >= 0 ? r[iWName] : '').trim(), notes: iWNote >= 0 ? r[iWNote]?.trim() || undefined : undefined, entries: [] }
      byKey.set(key, w)
    }
    let e = w.entries.at(-1)
    if (!e || e.name !== exName) { e = { name: exName, note: iNote >= 0 ? r[iNote]?.trim().replace(/^\.$/, '') || undefined : undefined, sets: [] }; w.entries.push(e) }
    const wt = parseFloat((r[iW] ?? '').replace(',', '.'))
    const reps = parseFloat((r[iR] ?? '').replace(',', '.'))
    const rpe = iRpe >= 0 ? parseFloat((r[iRpe] ?? '').replace(',', '.')) : NaN
    const warm = (iType >= 0 && /warm/i.test(r[iType])) || (iOrder >= 0 && /^w/i.test(r[iOrder] ?? ''))
    if (isNaN(reps) && isNaN(wt)) continue
    names.add(exName)
    if (wt > 0) weights.push(wt)
    e.sets.push({ w: isNaN(wt) ? undefined : wt, r: isNaN(reps) ? undefined : reps, rpe: isNaN(rpe) || rpe === 0 ? undefined : rpe, warm })
  }
  // ¿libras? si al pasar a kg quedan números "redondos" más a menudo que en bruto
  const round = (x: number) => Math.abs(x * 4 - Math.round(x * 4)) < 0.02
  const asKg = weights.filter(round).length, asLb = weights.filter(x => round(x / 2.20462262185)).length
  return {
    source,
    workouts: [...byKey.values()].filter(w => w.entries.some(e => e.sets.length)).sort((a, b) => a.start - b.start),
    exerciseNames: [...names],
    weightsRaw: weights,
    unitGuess: iWkg >= 0 ? 'kg' : asLb > asKg ? 'lb' : 'kg',
    unitFixed: iWkg >= 0,
  }
}

export async function commitImport(p: Parsed, unit: 'kg' | 'lb', muscles: Record<string, Muscle>) {
  const all = await db.exercises.toArray()
  const byNorm = new Map(all.map(e => [norm(e.name), e.id]))
  const newEx: Exercise[] = []
  for (const n of p.exerciseNames) {
    if (byNorm.has(norm(n))) continue
    const id = uid()
    newEx.push({ id, name: n, muscle: muscles[n] ?? guessMuscle(n) })
    byNorm.set(norm(n), id)
  }
  const existing = new Set((await db.workouts.toArray()).map(w => Math.round(w.startedAt / 60000)))
  const conv = (x?: number) => x == null ? undefined : unit === 'lb' ? Math.round((x / 2.20462262185) * 10) / 10 : x
  const out: Workout[] = []
  let skipped = 0
  for (const w of p.workouts) {
    if (existing.has(Math.round(w.start / 60000))) { skipped++; continue }
    const muscleNames = [...new Set(w.entries.map(e => muscles[e.name] ?? guessMuscle(e.name)))].slice(0, 2)
    out.push({
      id: uid(),
      name: w.name || muscleNames.join(' + ') || 'Entreno',
      startedAt: w.start,
      endedAt: w.end && w.end > w.start ? w.end : w.start + 60 * 60000,
      notes: w.notes,
      source: p.source,
      entries: w.entries.filter(e => e.sets.length).map(e => ({
        exerciseId: byNorm.get(norm(e.name))!,
        note: e.note,
        sets: e.sets.map<SetEntry>(s => ({ weight: conv(s.w), reps: s.r, rir: s.rpe != null ? Math.max(0, Math.round(10 - s.rpe)) : undefined, done: true, warmup: s.warm || undefined })),
      })),
    })
  }
  await db.transaction('rw', db.exercises, db.workouts, async () => {
    await db.exercises.bulkAdd(newEx)
    await db.workouts.bulkAdd(out)
  })
  return { workouts: out.length, exercises: newEx.length, skipped }
}
