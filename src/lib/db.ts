import Dexie, { type EntityTable } from 'dexie'

export type Muscle =
  | 'Pecho' | 'Espalda' | 'Hombro' | 'Bíceps' | 'Tríceps' | 'Cuádriceps'
  | 'Isquios' | 'Glúteo' | 'Aductor' | 'Gemelo' | 'Core' | 'Antebrazo' | 'Otro'

export const MUSCLES: Muscle[] = [
  'Pecho', 'Espalda', 'Hombro', 'Bíceps', 'Tríceps', 'Cuádriceps',
  'Isquios', 'Glúteo', 'Aductor', 'Gemelo', 'Core', 'Antebrazo', 'Otro',
]

export interface Exercise {
  id: string
  name: string
  muscle: Muscle
  secondary?: Muscle[]
  bodyweight?: boolean
  notes?: string
  archived?: boolean
}

export interface RoutineItem {
  exerciseId: string
  sets: number
  reps?: string // objetivo libre: "6-8", "10"
  rest?: number // segundos
  note?: string
}

export interface Routine {
  id: string
  name: string
  items: RoutineItem[]
  order: number
  updatedAt: number
}

export interface SetEntry {
  weight?: number
  reps?: number
  rir?: number
  done: boolean
  warmup?: boolean
  at?: number
}

export interface WorkoutEntry {
  exerciseId: string
  sets: SetEntry[]
  rest?: number
  reps?: string
  note?: string
}

export interface Workout {
  id: string
  name: string
  routineId?: string
  startedAt: number
  endedAt?: number
  entries: WorkoutEntry[]
  notes?: string
  source?: string
}

export interface BodyWeight {
  id: string
  date: string // YYYY-MM-DD local
  weight: number
}

export interface Photo {
  id: string
  date: string
  weight?: number
  note?: string
  blob: Blob
  thumb: Blob
}

export interface Settings {
  id: 'main'
  weeklyTarget: number
  defaultRest: number
  theme: 'auto' | 'light' | 'dark'
  apiKey?: string
  aiModel?: string
  lastBackup?: number
  sound: boolean
  vibrate: boolean
  keepAwake: boolean
  seeded?: boolean
  driveClientId?: string
  driveOn?: boolean
  driveLast?: number
  driveError?: string
}

export const DEFAULT_SETTINGS: Settings = {
  id: 'main',
  weeklyTarget: 4,
  defaultRest: 120,
  theme: 'auto',
  sound: true,
  vibrate: true,
  keepAwake: true,
  aiModel: 'claude-haiku-5-5',
  driveClientId: '614161880976-0o4dq823pd1daa5v51n7dl1h2ngpmppk.apps.googleusercontent.com',
}

export const db = new Dexie('gym') as Dexie & {
  exercises: EntityTable<Exercise, 'id'>
  routines: EntityTable<Routine, 'id'>
  workouts: EntityTable<Workout, 'id'>
  bodyweights: EntityTable<BodyWeight, 'id'>
  photos: EntityTable<Photo, 'id'>
  settings: EntityTable<Settings, 'id'>
}

db.version(1).stores({
  exercises: 'id, name, muscle',
  routines: 'id, order',
  workouts: 'id, startedAt, endedAt, routineId',
  bodyweights: 'id, date',
  photos: 'id, date',
  settings: 'id',
})

export const uid = () =>
  (crypto.randomUUID?.() ?? Math.random().toString(36).slice(2) + Date.now().toString(36))

export async function getSettings(): Promise<Settings> {
  const s = await db.settings.get('main')
  return { ...DEFAULT_SETTINGS, ...s }
}

export async function saveSettings(patch: Partial<Settings>) {
  const s = await getSettings()
  await db.settings.put({ ...s, ...patch, id: 'main' })
}
