import { db, uid, saveSettings, type Exercise, type Muscle, type Routine } from './db'

// [nombre, músculo principal, secundarios, peso corporal]
const LIB: [string, Muscle, Muscle[]?, boolean?][] = [
  ['Press de banca', 'Pecho', ['Tríceps', 'Hombro']],
  ['Press de banca inclinado', 'Pecho', ['Hombro', 'Tríceps']],
  ['Press inclinado con mancuernas', 'Pecho', ['Hombro', 'Tríceps']],
  ['Press plano mancuernas', 'Pecho', ['Tríceps', 'Hombro']],
  ['Press pecho en máquina', 'Pecho', ['Tríceps']],
  ['Aperturas en polea', 'Pecho'],
  ['Aperturas mancuernas', 'Pecho'],
  ['Aperturas en máquina', 'Pecho'],
  ['Fondos', 'Pecho', ['Tríceps', 'Hombro'], true],
  ['Flexiones', 'Pecho', ['Tríceps'], true],
  ['Dominadas', 'Espalda', ['Bíceps'], true],
  ['Dominadas lastradas', 'Espalda', ['Bíceps']],
  ['Jalón de espalda', 'Espalda', ['Bíceps']],
  ['Jalón agarre estrecho', 'Espalda', ['Bíceps']],
  ['Remo con barra', 'Espalda', ['Bíceps']],
  ['Remo con mancuerna', 'Espalda', ['Bíceps']],
  ['Remo sentado en cable', 'Espalda', ['Bíceps']],
  ['Remo en máquina', 'Espalda', ['Bíceps']],
  ['Remo en T', 'Espalda', ['Bíceps']],
  ['Remo Isolateral', 'Espalda', ['Bíceps']],
  ['Tríceps con cuerda', 'Tríceps'],
  ['Curl Bayesiano', 'Bíceps'],
  ['Curl de martillo en cable', 'Bíceps', ['Antebrazo']],
  ['Pullover en polea', 'Espalda'],
  ['Peso muerto', 'Espalda', ['Isquios', 'Glúteo']],
  ['Press militar', 'Hombro', ['Tríceps']],
  ['Press hombro mancuernas', 'Hombro', ['Tríceps']],
  ['Press de hombros en máquina', 'Hombro', ['Tríceps']],
  ['Elevación lateral con mancuernas', 'Hombro'],
  ['Elevación lateral en polea', 'Hombro'],
  ['Pájaros / posterior', 'Hombro'],
  ['Face pull', 'Hombro', ['Espalda']],
  ['Encogimientos', 'Espalda'],
  ['Curl con barra', 'Bíceps'],
  ['Curl con mancuernas', 'Bíceps'],
  ['Curl de martillo', 'Bíceps', ['Antebrazo']],
  ['Curl inclinado', 'Bíceps'],
  ['Curl de bíceps en cable', 'Bíceps'],
  ['Curl predicador', 'Bíceps'],
  ['Tríceps en polea', 'Tríceps'],
  ['Tríceps tras nuca en polea', 'Tríceps'],
  ['Press francés', 'Tríceps'],
  ['Press banca agarre cerrado', 'Tríceps', ['Pecho']],
  ['Sentadilla', 'Cuádriceps', ['Glúteo']],
  ['Sentadilla frontal', 'Cuádriceps', ['Glúteo']],
  ['Sentadilla hack', 'Cuádriceps', ['Glúteo']],
  ['Sentadilla búlgara', 'Cuádriceps', ['Glúteo']],
  ['Prensa inclinada', 'Cuádriceps', ['Glúteo']],
  ['Extensión de piernas', 'Cuádriceps'],
  ['Zancadas', 'Cuádriceps', ['Glúteo']],
  ['Peso muerto rumano', 'Isquios', ['Glúteo']],
  ['Curl de piernas acostado', 'Isquios'],
  ['Curl de piernas sentado', 'Isquios'],
  ['Buenos días', 'Isquios', ['Glúteo']],
  ['Hip thrust', 'Glúteo', ['Isquios']],
  ['Abducción en máquina', 'Glúteo'],
  ['Aducción de cadera', 'Aductor'],
  ['Patada de glúteo en polea', 'Glúteo'],
  ['Gemelos de pie', 'Gemelo'],
  ['Gemelos en posición sentada', 'Gemelo'],
  ['Gemelos en prensa', 'Gemelo'],
  ['Plancha', 'Core', [], true],
  ['Crunch en cable', 'Core'],
  ['Elevación de piernas colgado', 'Core', [], true],
  ['Rueda abdominal', 'Core', [], true],
  ['Curl de muñeca', 'Antebrazo'],
]

const T = {
  push: ['Press de banca', 'Press inclinado con mancuernas', 'Press militar', 'Elevación lateral con mancuernas', 'Tríceps en polea', 'Tríceps tras nuca en polea'],
  pull: ['Dominadas', 'Remo con barra', 'Jalón de espalda', 'Face pull', 'Curl con barra', 'Curl de martillo'],
  legs: ['Sentadilla', 'Peso muerto rumano', 'Prensa inclinada', 'Curl de piernas sentado', 'Extensión de piernas', 'Gemelos de pie'],
  upper: ['Press de banca', 'Remo con barra', 'Press militar', 'Jalón de espalda', 'Elevación lateral con mancuernas', 'Curl con mancuernas', 'Tríceps en polea'],
  lower: ['Sentadilla', 'Peso muerto rumano', 'Prensa inclinada', 'Curl de piernas acostado', 'Gemelos de pie', 'Crunch en cable'],
}

export const TEMPLATES: { name: string; routines: [string, string[]][] }[] = [
  { name: 'Push / Pull / Legs', routines: [['Push', T.push], ['Pull', T.pull], ['Legs', T.legs]] },
  { name: 'Torso / Pierna', routines: [['Torso', T.upper], ['Pierna', T.lower]] },
]

export async function seedIfNeeded() {
  const s = await db.settings.get('main')
  if (s?.seeded) return
  const count = await db.exercises.count()
  if (count === 0) {
    const ex: Exercise[] = LIB.map(([name, muscle, secondary, bw]) => ({
      id: uid(), name, muscle, secondary: secondary?.length ? secondary : undefined, bodyweight: bw || undefined,
    }))
    await db.exercises.bulkAdd(ex)
  }
  await saveSettings({ seeded: true })
}

export async function addTemplate(idx: number) {
  const tpl = TEMPLATES[idx]
  const all = await db.exercises.toArray()
  const byName = new Map(all.map(e => [e.name, e.id]))
  const max = (await db.routines.orderBy('order').last())?.order ?? 0
  const routines: Routine[] = tpl.routines.map(([name, list], i) => ({
    id: uid(),
    name,
    order: max + i + 1,
    updatedAt: Date.now(),
    items: list.filter(n => byName.has(n)).map(n => ({
      exerciseId: byName.get(n)!, sets: 3, reps: '8-12',
    })),
  }))
  await db.routines.bulkAdd(routines)
}
