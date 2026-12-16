// Copia automática en Google Drive (carpeta privada appDataFolder), solo desde el navegador.
import { getSettings, saveSettings } from './db'
import { backupJson, importBackup } from './backup'
import { weekStart, ymd } from './calc'

type TokenClient = { requestAccessToken: (o?: { prompt?: string }) => void; callback: (r: { access_token?: string; error?: string; expires_in?: number }) => void }
declare global { interface Window { google?: { accounts: { oauth2: { initTokenClient: (o: object) => TokenClient } } } } }

const SCOPE = 'https://www.googleapis.com/auth/drive.appdata'
let token: { v: string; exp: number } | null = (() => { try { const t = JSON.parse(sessionStorage.getItem('gym.gtok') || 'null'); return t && t.exp > Date.now() ? t : null } catch { return null } })()

function loadGis() {
  if (window.google?.accounts) return Promise.resolve()
  return new Promise<void>((res, rej) => {
    const s = document.createElement('script')
    s.src = 'https://accounts.google.com/gsi/client'
    s.onload = () => res(); s.onerror = () => rej(new Error('Sin conexión con Google'))
    document.head.appendChild(s)
  })
}

let clientId: string | undefined
export async function primeDrive() {
  const s = await getSettings()
  clientId = s.driveClientId
  if (s.driveOn && clientId && navigator.onLine) await loadGis().catch(() => {})
}

export function setDriveClient(id?: string) { clientId = id; if (id) loadGis().catch(() => {}) }

/** Síncrono hasta abrir la ventana de Google, para no perder el toque del usuario */
function getToken(interactive: boolean): Promise<string> {
  if (token && token.exp > Date.now() + 60000) return Promise.resolve(token.v)
  if (!clientId) return Promise.reject(new Error('Falta el ID de cliente de Google'))
  if (!window.google?.accounts) return loadGis().then(() => getToken(interactive))
  return new Promise((res, rej) => {
    const driveClientId = clientId
    const c = window.google!.accounts.oauth2.initTokenClient({
      client_id: driveClientId, scope: SCOPE,
      callback: (r: { access_token?: string; error?: string; expires_in?: number }) => {
        if (!r.access_token) return rej(new Error(r.error || 'Google no ha dado permiso'))
        token = { v: r.access_token, exp: Date.now() + (r.expires_in ?? 3600) * 1000 }
        sessionStorage.setItem('gym.gtok', JSON.stringify(token))
        res(r.access_token)
      },
      error_callback: (e: { type?: string }) => rej(new Error(e.type === 'popup_closed' ? 'Ventana de Google cerrada' : 'Hace falta volver a entrar en Google')),
    })
    c.requestAccessToken({ prompt: interactive ? 'consent' : '' })
  })
}

async function api(path: string, init: RequestInit = {}, tk: string) {
  const r = await fetch('https://www.googleapis.com' + path, { ...init, headers: { ...(init.headers || {}), Authorization: `Bearer ${tk}` } })
  if (!r.ok) throw new Error(`Drive ${r.status}`)
  return r
}

async function listFiles(tk: string) {
  const r = await api(`/drive/v3/files?spaces=appDataFolder&fields=files(id,name,modifiedTime,size)&orderBy=modifiedTime desc&pageSize=100`, {}, tk)
  return ((await r.json()).files ?? []) as { id: string; name: string; modifiedTime: string; size?: string }[]
}

async function upload(tk: string, name: string, body: string, id?: string) {
  const meta = id ? {} : { name, parents: ['appDataFolder'] }
  const b = 'gymbnd' + Math.random().toString(36).slice(2)
  const multipart = `--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${b}\r\nContent-Type: application/json\r\n\r\n${body}\r\n--${b}--`
  await api(`/upload/drive/v3/files${id ? '/' + id : ''}?uploadType=multipart`, { method: id ? 'PATCH' : 'POST', headers: { 'Content-Type': `multipart/related; boundary=${b}` }, body: multipart }, tk)
}

/** Sube la copia: un archivo "último" y uno por semana (se guardan 8 semanas). */
export async function driveBackup(interactive = false) {
  try {
    const tk = await getToken(interactive)
    const json = await backupJson(false)
    const files = await listFiles(tk)
    const latest = files.find(f => f.name === 'gym-copia-ultima.json')
    await upload(tk, 'gym-copia-ultima.json', json, latest?.id)
    const wk = `gym-copia-semana-${ymd(weekStart(Date.now()))}.json`
    await upload(tk, wk, json, files.find(f => f.name === wk)?.id)
    const weekly = files.filter(f => f.name.startsWith('gym-copia-semana-') && f.name !== wk).sort((a, b) => b.name.localeCompare(a.name))
    for (const f of weekly.slice(7)) await api(`/drive/v3/files/${f.id}`, { method: 'DELETE' }, tk).catch(() => {})
    await saveSettings({ driveOn: true, driveLast: Date.now(), driveError: undefined, lastBackup: Date.now() })
    return true
  } catch (e) {
    await saveSettings({ driveError: (e as Error).message })
    if (interactive) throw e
    return false
  }
}

export async function driveList() {
  const tk = await getToken(true)
  return (await listFiles(tk)).filter(f => f.name.startsWith('gym-copia-'))
}

export async function driveRestore(id: string) {
  const tk = await getToken(false).catch(() => getToken(true))
  const r = await api(`/drive/v3/files/${id}?alt=media`, {}, tk)
  return importBackup(await r.text())
}

/** Llamar tras terminar un entreno: no bloquea ni molesta si falla. */
/** Llamar en el mismo toque de «Guardar entreno»: pide el permiso ya y sube cuando `ready` termina */
export function autoDriveBackup(ready: Promise<unknown>) {
  getSettings().then(s => { if (s.driveOn && !navigator.onLine) saveSettings({ driveError: 'Pendiente: sin conexión al terminar el entreno' }) })
  if (!clientId || !navigator.onLine) return
  const t = getToken(false)
  Promise.all([t, ready]).then(() => driveBackup(false)).catch(e => saveSettings({ driveError: (e as Error).message }))
}

/** Si quedó una copia pendiente (sin cobertura en el gym), reintenta al volver la conexión */
export function watchPendingDrive() {
  primeDrive()
  const f = async () => { const s = await getSettings(); if (s.driveOn && s.driveError && navigator.onLine) driveBackup(false) }
  window.addEventListener('online', f)
  setTimeout(f, 4000)
}
