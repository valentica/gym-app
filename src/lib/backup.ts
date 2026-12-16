import { db, getSettings, saveSettings } from './db'
import { ymd } from './calc'

const toDataUrl = (b: Blob) => new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result as string); r.onerror = rej; r.readAsDataURL(b) })
const fromDataUrl = async (s: string) => (await fetch(s)).blob()

export async function backupJson(withPhotos: boolean) {
  const s = await getSettings()
  const { apiKey: _k, ...settings } = s
  void _k
  const photos = withPhotos ? await Promise.all((await db.photos.toArray()).map(async p => ({ ...p, blob: await toDataUrl(p.blob), thumb: await toDataUrl(p.thumb) }))) : []
  const data = {
    app: 'gym', version: 1, exportedAt: new Date().toISOString(),
    exercises: await db.exercises.toArray(),
    routines: await db.routines.toArray(),
    workouts: await db.workouts.toArray(),
    bodyweights: await db.bodyweights.toArray(),
    settings,
    photos,
  }
  return JSON.stringify(data)
}

export async function exportBackup(withPhotos: boolean) {
  const blob = new Blob([await backupJson(withPhotos)], { type: 'application/json' })
  const name = `gym-copia-${ymd(new Date())}${withPhotos ? '-con-fotos' : ''}.json`
  const file = new File([blob], name, { type: 'application/json' })
  let shared = false
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: 'Copia de seguridad gym' }); shared = true } catch (e) { if ((e as Error).name === 'AbortError') return false }
  }
  if (!shared) {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob); a.download = name; a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 5000)
  }
  await saveSettings({ lastBackup: Date.now() })
  return true
}

export async function importBackup(text: string) {
  const d = JSON.parse(text)
  if (d?.app !== 'gym' || !Array.isArray(d.workouts)) throw new Error('Este archivo no es una copia de esta app.')
  const photos = await Promise.all((d.photos ?? []).map(async (p: { blob: string; thumb: string }) => ({ ...p, blob: await fromDataUrl(p.blob), thumb: await fromDataUrl(p.thumb) })))
  const keepKey = (await getSettings()).apiKey
  await db.transaction('rw', [db.exercises, db.routines, db.workouts, db.bodyweights, db.photos, db.settings], async () => {
    await Promise.all([db.exercises.clear(), db.routines.clear(), db.workouts.clear(), db.bodyweights.clear()])
    await db.exercises.bulkPut(d.exercises ?? [])
    await db.routines.bulkPut(d.routines ?? [])
    await db.workouts.bulkPut(d.workouts)
    await db.bodyweights.bulkPut(d.bodyweights ?? [])
    if (photos.length) { await db.photos.clear(); await db.photos.bulkPut(photos) }
    await db.settings.put({ ...d.settings, id: 'main', apiKey: keepKey, seeded: true })
  })
  return { workouts: d.workouts.length, photos: photos.length }
}
