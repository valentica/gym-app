import { useEffect, useRef, useState } from 'react'
import { db, saveSettings, MUSCLES, type Muscle } from '../lib/db'
import { fmtClock, fmtDate, fmtDay, num } from '../lib/calc'
import { useSettings } from '../lib/hooks'
import { commitImport, guessMuscle, interpret, type Parsed } from '../lib/importer'
import { exportBackup, importBackup } from '../lib/backup'
import { driveBackup, driveList, driveRestore, setDriveClient } from '../lib/drive'
import { Back, Sheet, ask, toast } from '../ui/kit'
import { I } from '../ui/icons'

export function Settings() {
  const s = useSettings()
  const csv = useRef<HTMLInputElement>(null)
  const json = useRef<HTMLInputElement>(null)
  const [parsed, setParsed] = useState<Parsed | null>(null)
  const [unit, setUnit] = useState<'kg' | 'lb'>('kg')
  const [muscles, setMuscles] = useState<Record<string, Muscle>>({})
  const [busy, setBusy] = useState(false)
  const [persisted, setPersisted] = useState<boolean | null>(null)
  const [usage, setUsage] = useState<string>('')
  const [showKey, setShowKey] = useState(false)
  const [dFiles, setDFiles] = useState<{ id: string; name: string; modifiedTime: string }[] | null>(null)
  const [dBusy, setDBusy] = useState(false)
  useEffect(() => { if (s.driveClientId) setDriveClient(s.driveClientId) }, [s.driveClientId])
  useEffect(() => {
    navigator.storage?.persisted?.().then(setPersisted)
    navigator.storage?.estimate?.().then(e => e.usage != null && setUsage(`${num(e.usage / 1048576, 1)} MB usados`))
  }, [])

  const onCsv = async (f?: File) => {
    if (!f) return
    try {
      const p = interpret(await f.text())
      setParsed(p); setUnit(p.unitGuess)
      const existing = new Set((await db.exercises.toArray()).map(e => e.name.toLowerCase()))
      setMuscles(Object.fromEntries(p.exerciseNames.filter(n => !existing.has(n.toLowerCase())).map(n => [n, guessMuscle(n)])))
    } catch (e) { toast((e as Error).message) }
    if (csv.current) csv.current.value = ''
  }
  const doImport = async () => {
    if (!parsed) return
    setBusy(true)
    try {
      const r = await commitImport(parsed, unit, muscles)
      setParsed(null)
      toast(`Importados ${r.workouts} entrenos${r.skipped ? ` (${r.skipped} ya estaban)` : ''}`)
    } catch (e) { toast('Error al importar: ' + (e as Error).message) }
    setBusy(false)
  }
  const onJson = async (f?: File) => {
    if (!f) return
    if (!(await ask('¿Restaurar esta copia?', 'Se sustituyen todos los datos actuales de la app por los de la copia.', 'Restaurar', true))) return
    try { const r = await importBackup(await f.text()); toast(`Restaurados ${r.workouts} entrenos`) } catch (e) { toast((e as Error).message) }
    if (json.current) json.current.value = ''
  }
  const sample = parsed?.weightsRaw[0]
  const days = s.lastBackup ? Math.floor((Date.now() - s.lastBackup) / 864e5) : null

  return (
    <div className="page">
      <div className="head"><Back /><h1>Ajustes</h1></div>

      <section>
        <h2 style={{ marginBottom: 12 }}>Entreno</h2>
        <div className="switch"><span className="grow">Objetivo de entrenos por semana<br /><span className="mute tiny">Se usa para la adherencia</span></span>
          <div className="row"><button className="icon bg" aria-label="Menos" onClick={() => saveSettings({ weeklyTarget: Math.max(1, s.weeklyTarget - 1) })}>−</button><b className="n" style={{ fontSize: 26, width: 28, textAlign: 'center' }}>{s.weeklyTarget}</b><button className="icon bg" aria-label="Más" onClick={() => saveSettings({ weeklyTarget: Math.min(7, s.weeklyTarget + 1) })}>+</button></div>
        </div>
        <div className="switch"><span className="grow">Descanso por defecto</span>
          <div className="row"><button className="icon bg" aria-label="Menos" onClick={() => saveSettings({ defaultRest: Math.max(15, s.defaultRest - 15) })}>−</button><b className="n" style={{ fontSize: 26, width: 56, textAlign: 'center' }}>{fmtClock(s.defaultRest)}</b><button className="icon bg" aria-label="Más" onClick={() => saveSettings({ defaultRest: s.defaultRest + 15 })}>+</button></div>
        </div>
        <label className="switch"><span className="grow">Pitido al acabar el descanso</span><input type="checkbox" id="st-sound" checked={s.sound} onChange={e => saveSettings({ sound: e.target.checked })} /></label>
        <label className="switch"><span className="grow">Vibración al acabar el descanso<br /><span className="mute tiny">En iPhone Safari no permite vibrar</span></span><input type="checkbox" id="st-vib" checked={s.vibrate} onChange={e => saveSettings({ vibrate: e.target.checked })} /></label>
        <label className="switch"><span className="grow">Pantalla siempre encendida durante el entreno</span><input type="checkbox" id="st-awake" checked={s.keepAwake} onChange={e => saveSettings({ keepAwake: e.target.checked })} /></label>
        <div className="switch"><span className="grow">Tema</span>
          <div className="seg" style={{ width: 230 }}>{(['auto', 'light', 'dark'] as const).map(t => <button key={t} className={s.theme === t ? 'on' : ''} onClick={() => saveSettings({ theme: t })}>{t === 'auto' ? 'Auto' : t === 'light' ? 'Claro' : 'Oscuro'}</button>)}</div>
        </div>
      </section>

      <section className="sec">
        <h2>Tus datos</h2>
        <p className="mute small" style={{ marginBottom: 12 }}>Todo se guarda solo en este dispositivo, sin cuentas ni servidores. Si borras los datos del navegador o cambias de móvil, los pierdes, así que haz copias de vez en cuando (por ejemplo, guárdala en Drive o envíatela por WhatsApp).</p>
        <div className={'note' + (days == null || days > 14 ? ' warn' : '')} style={{ marginBottom: 12 }}>
          {days == null ? 'Aún no has hecho ninguna copia de seguridad.' : `Última copia: ${fmtDate(s.lastBackup!)}${days > 0 ? ` (hace ${days} días)` : ''}.`}{usage && ` ${usage}.`}{persisted === false && ' El navegador podría borrar los datos si le falta espacio; instalar la app en la pantalla de inicio lo evita.'}
        </div>
        <div className="row wrap">
          <button className="btn dark grow" onClick={() => exportBackup(false)}><I n="download" />Copia sin fotos</button>
          <button className="btn grow" onClick={() => exportBackup(true)}><I n="download" />Copia con fotos</button>
        </div>
        <button className="btn ghost block" style={{ marginTop: 10 }} onClick={() => json.current?.click()}><I n="upload" />Restaurar una copia</button>
        <input ref={json} type="file" accept="application/json,.json" id="st-json" hidden onChange={e => onJson(e.target.files?.[0])} />
      </section>


      <section className="sec">
        <h2>Copia automática en Google Drive</h2>
        <p className="mute small" style={{ marginBottom: 12 }}>Al terminar cada entreno se sube una copia (sin fotos) a una carpeta privada de la app en tu Drive: la última y una por semana de las 8 últimas. Si no hay cobertura, se sube cuando vuelva.</p>
        {s.driveOn && <div className={'note' + (s.driveError ? ' warn' : '')} style={{ marginBottom: 12 }}>
          {s.driveLast ? `Última copia en Drive: ${fmtDate(s.driveLast)} a las ${new Date(s.driveLast).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}.` : 'Activada.'}{s.driveError ? ` Último intento: ${s.driveError}.` : ''}
        </div>}
        <label className="f" style={{ marginBottom: 10 }}><span>ID de cliente de Google</span>
          <input type="text" id="st-gclient" placeholder="…apps.googleusercontent.com" defaultValue={s.driveClientId ?? ''} autoComplete="off"
            onBlur={e => { const v = e.target.value.trim() || undefined; saveSettings({ driveClientId: v }); setDriveClient(v) }} /></label>
        <div className="row wrap">
          <button className="btn dark grow" disabled={!s.driveClientId || dBusy} onClick={async () => {
            setDBusy(true)
            try { await driveBackup(true); toast('Copia subida a Drive') } catch (e) { toast((e as Error).message) }
            setDBusy(false)
          }}><I n="upload" />{s.driveOn ? 'Copiar ahora' : 'Conectar con Google'}</button>
          {s.driveOn && <button className="btn grow" disabled={dBusy} onClick={async () => {
            try { setDFiles(await driveList()) } catch (e) { toast((e as Error).message) }
          }}><I n="download" />Restaurar de Drive</button>}
        </div>
        {s.driveOn && <button className="link" onClick={() => saveSettings({ driveOn: false })}>Desactivar copia automática</button>}
      </section>

      <section className="sec">
        <h2>Importar historial</h2>
        <p className="mute small" style={{ marginBottom: 12 }}>Exporta tus datos desde los ajustes de Liftoff (archivo CSV) y elígelo aquí. También vale el CSV de Strong o Hevy. Si importas dos veces el mismo archivo, los entrenos repetidos se saltan.</p>
        <button className="btn dark block" onClick={() => csv.current?.click()}><I n="upload" />Elegir archivo CSV</button>
        <input ref={csv} type="file" accept=".csv,text/csv,text/plain" id="st-csv" hidden onChange={e => onCsv(e.target.files?.[0])} />
      </section>

      <section className="sec">
        <h2>Análisis con IA (opcional)</h2>
        <p className="mute small" style={{ marginBottom: 12 }}>Sin API key puedes copiar el resumen y pegarlo en Claude gratis. Si quieres preguntar desde la app, pega una API key de Anthropic (console.anthropic.com). Se guarda solo en este móvil y solo se usa cuando pulsas «Preguntar».</p>
        <div className="row">
          <input type={showKey ? 'text' : 'password'} id="st-key" placeholder="sk-ant-…" defaultValue={s.apiKey ?? ''} autoComplete="off" onBlur={e => saveSettings({ apiKey: e.target.value.trim() || undefined })} />
          <button className="icon bg" aria-label={showKey ? 'Ocultar' : 'Mostrar'} onClick={() => setShowKey(!showKey)}><I n={showKey ? 'x' : 'search'} /></button>
        </div>
      </section>

      <section className="sec">
        <h2>Compartir con un amigo</h2>
        <p className="mute small">Pásale el enlace de la app. Cada uno tiene sus datos en su propio móvil; nadie ve los del otro.</p>
      </section>

      <section className="sec">
        <a className="item" href="#/ejercicios"><span className="grow t">Ejercicios</span><I n="chev" className="chev" /></a>
        <button className="btn ghost danger block" style={{ marginTop: 20 }} onClick={async () => {
          if (!(await ask('¿Borrar todos los datos?', 'Entrenos, rutinas, peso y fotos de este móvil. Haz antes una copia si la quieres.', 'Borrar todo', true))) return
          await db.delete(); localStorage.clear(); location.reload()
        }}><I n="trash" />Borrar todos los datos</button>
        <p className="mute tiny" style={{ marginTop: 16 }}>Versión {__APP_VERSION__}</p>
      </section>

      <Sheet open={!!dFiles} onClose={() => setDFiles(null)} title="Copias en Drive">
        <p className="mute small" style={{ marginBottom: 10 }}>Al restaurar se sustituyen los datos actuales de este móvil.</p>
        <div className="list">{dFiles?.map(f => (
          <button key={f.id} className="item" onClick={async () => {
            if (!(await ask('¿Restaurar esta copia?', 'Se sustituyen todos los datos actuales.', 'Restaurar', true))) return
            try { const r = await driveRestore(f.id); setDFiles(null); toast(`Restaurados ${r.workouts} entrenos`) } catch (e) { toast((e as Error).message) }
          }}>
            <div className="grow"><div className="t">{f.name === 'gym-copia-ultima.json' ? 'Última copia' : `Semana del ${f.name.slice(17, 27)}`}</div><div className="s">{fmtDate(new Date(f.modifiedTime).getTime())}</div></div>
          </button>
        ))}{dFiles?.length === 0 && <p className="empty">No hay copias todavía.</p>}</div>
      </Sheet>

      <Sheet open={!!parsed} onClose={() => setParsed(null)} title={`Importar de ${parsed?.source}`}>
        {parsed && <div className="stack">
          <div className="figs">
            <div><b>{parsed.workouts.length}</b><span>entrenos</span></div>
            <div><b>{parsed.exerciseNames.length}</b><span>ejercicios</span></div>
          </div>
          {parsed.workouts.length > 0 && <p className="mute small">Del {fmtDay(parsed.workouts[0].start)} {new Date(parsed.workouts[0].start).getFullYear()} al {fmtDay(parsed.workouts.at(-1)!.start)} {new Date(parsed.workouts.at(-1)!.start).getFullYear()}</p>}
          {!parsed.unitFixed && <div>
            <p style={{ fontWeight: 700, marginBottom: 6 }}>Los pesos del archivo están en</p>
            <div className="seg"><button className={unit === 'lb' ? 'on' : ''} onClick={() => setUnit('lb')}>Libras</button><button className={unit === 'kg' ? 'on' : ''} onClick={() => setUnit('kg')}>Kilos</button></div>
            {sample != null && <p className="mute small" style={{ marginTop: 6 }}>Ejemplo: {num(sample, 2)} → <b>{num(unit === 'lb' ? sample / 2.20462262185 : sample, 1)} kg</b>{unit === parsed.unitGuess ? ' (detectado automáticamente)' : ''}</p>}
          </div>}
          {Object.keys(muscles).length > 0 && <div>
            <p style={{ fontWeight: 700 }}>Ejercicios nuevos y su músculo</p>
            <p className="mute small" style={{ marginBottom: 8 }}>Lo he adivinado por el nombre; corrige lo que no cuadre. Sirve para el volumen por músculo.</p>
            {Object.entries(muscles).map(([n, m]) => (
              <div key={n} className="row" style={{ padding: '6px 0', borderBottom: '1px solid var(--line)' }}>
                <span className="grow small" style={{ fontWeight: 600 }}>{n}</span>
                <select aria-label={`Músculo de ${n}`} style={{ width: 140, minHeight: 40 }} value={m} onChange={e => setMuscles({ ...muscles, [n]: e.target.value as Muscle })}>{MUSCLES.map(x => <option key={x}>{x}</option>)}</select>
              </div>
            ))}
          </div>}
          <button className="btn primary block" disabled={busy || !parsed.workouts.length} onClick={doImport}>{busy ? 'Importando…' : `Importar ${parsed.workouts.length} entrenos`}</button>
        </div>}
      </Sheet>
    </div>
  )
}
