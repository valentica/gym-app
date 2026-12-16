import { useEffect, useMemo, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, uid, type Photo } from '../lib/db'
import { fmtDate, fmtDay, num, parseYmd, today } from '../lib/calc'
import { LineChart } from '../ui/charts'
import { NumField, Sheet, ask, toast } from '../ui/kit'
import { I } from '../ui/icons'

async function compress(file: Blob, max: number, q: number): Promise<Blob> {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' } as ImageBitmapOptions).catch(async () => {
    const img = new Image(); img.src = URL.createObjectURL(file); await img.decode(); return img
  })
  const w = 'width' in bmp ? bmp.width : 0, h = 'height' in bmp ? bmp.height : 0
  const s = Math.min(1, max / Math.max(w, h))
  const c = document.createElement('canvas')
  c.width = Math.round(w * s); c.height = Math.round(h * s)
  c.getContext('2d')!.drawImage(bmp as CanvasImageSource, 0, 0, c.width, c.height)
  return new Promise(r => c.toBlob(b => r(b!), 'image/jpeg', q))
}

function useUrl(b?: Blob) {
  const [u, setU] = useState<string>()
  useEffect(() => { if (!b) return; const x = URL.createObjectURL(b); setU(x); return () => URL.revokeObjectURL(x) }, [b])
  return u
}
function Thumb({ p, onClick, sel }: { p: Photo; onClick: () => void; sel?: boolean }) {
  const u = useUrl(p.thumb)
  return (
    <button className={'ph' + (sel ? ' sel' : '')} onClick={onClick} aria-label={`Foto del ${fmtDay(parseYmd(p.date))}`}>
      {u && <img src={u} alt="" loading="lazy" />}
      <span><b className="n">{fmtDay(parseYmd(p.date))}</b>{p.weight ? <em className="n">{num(p.weight)} kg</em> : null}</span>
    </button>
  )
}
function Full({ p }: { p: Photo }) {
  const u = useUrl(p.blob)
  return <figure className="full">{u && <img src={u} alt={`Foto del ${p.date}`} />}<figcaption><b>{fmtDate(parseYmd(p.date))}</b>{p.weight ? ` · ${num(p.weight)} kg` : ''}{p.note ? ` · ${p.note}` : ''}</figcaption></figure>
}

export function Body() {
  const bws = useLiveQuery(() => db.bodyweights.orderBy('date').toArray(), [])
  const photos = useLiveQuery(() => db.photos.orderBy('date').reverse().toArray(), [])
  const [w, setW] = useState<number | undefined>()
  const [date, setDate] = useState(today())
  const [view, setView] = useState<Photo | null>(null)
  const [cmp, setCmp] = useState<string[] | null>(null)
  const [showCmp, setShowCmp] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  const [newPhoto, setNewPhoto] = useState<{ blob: Blob; thumb: Blob; date: string; weight?: number; note?: string } | null>(null)

  const latestW = bws?.at(-1)
  const weightOn = (d: string) => {
    if (!bws?.length) return undefined
    let best = bws[0]
    for (const b of bws) if (Math.abs(parseYmd(b.date).getTime() - parseYmd(d).getTime()) < Math.abs(parseYmd(best.date).getTime() - parseYmd(d).getTime())) best = b
    return Math.abs(parseYmd(best.date).getTime() - parseYmd(d).getTime()) <= 7 * 864e5 ? best.weight : undefined
  }
  const data = useMemo(() => (bws ?? []).map(b => ({ t: parseYmd(b.date).getTime(), v: b.weight })), [bws])
  if (!bws || !photos) return null

  const saveW = async () => {
    if (!w || w < 20 || w > 400) { toast('Pon un peso válido'); return }
    const ex = await db.bodyweights.where('date').equals(date).first()
    await db.bodyweights.put({ id: ex?.id ?? uid(), date, weight: w })
    setW(undefined); toast('Peso guardado')
  }
  const trend = (() => {
    if (bws.length < 2) return null
    const last = bws.at(-1)!, ref = [...bws].reverse().find(b => parseYmd(last.date).getTime() - parseYmd(b.date).getTime() >= 28 * 864e5)
    return ref ? { d: last.weight - ref.weight, since: ref.date } : null
  })()

  const onFile = async (f?: File) => {
    if (!f) return
    try {
      const blob = await compress(f, 1400, 0.8)
      const thumb = await compress(f, 360, 0.7)
      const d = today()
      setNewPhoto({ blob, thumb, date: d, weight: weightOn(d) })
    } catch { toast('No se pudo leer la imagen') }
    if (file.current) file.current.value = ''
  }

  return (
    <div className="page">
      <div className="head"><h1>Cuerpo</h1></div>
      <div className="figs">
        <div><b>{latestW ? num(latestW.weight) : '–'}<small> kg</small></b><span>{latestW ? `Peso, ${fmtDay(parseYmd(latestW.date))}` : 'Peso corporal'}</span></div>
        {trend && <div><b>{trend.d > 0 ? '+' : ''}{num(trend.d)}<small> kg</small></b><span>desde {fmtDay(parseYmd(trend.since))}</span></div>}
        <div><b>{photos.length}</b><span>Fotos</span></div>
      </div>

      <section className="sec">
        <h2>Apuntar peso</h2>
        <div className="row" style={{ alignItems: 'flex-end' }}>
          <label className="f grow"><span>Kg</span><NumField label="Peso corporal en kg" className="n big" value={w} placeholder={latestW ? num(latestW.weight) : '75'} onChange={setW} /></label>
          <label className="f" style={{ flex: 1.4 }}><span>Fecha</span><input type="date" id="bw-date" value={date} max={today()} onChange={e => setDate(e.target.value || today())} /></label>
          <button className="btn primary" onClick={saveW}>Guardar</button>
        </div>
        <div style={{ marginTop: 20 }}><LineChart label="Peso corporal" data={data} fmt={v => num(v, 1)} /></div>
        {bws.length > 0 && <details className="det"><summary>Ver registros ({bws.length})</summary>
          <div className="list">{[...bws].reverse().map(b => (
            <div key={b.id} className="item"><span className="grow">{fmtDate(parseYmd(b.date))}</span><b className="n" style={{ fontSize: 20 }}>{num(b.weight)} kg</b>
              <button className="icon" aria-label="Borrar" onClick={async () => { if (await ask('¿Borrar este registro?', undefined, 'Borrar', true)) db.bodyweights.delete(b.id) }}><I n="trash" /></button></div>
          ))}</div></details>}
      </section>

      <section className="sec">
        <div className="row" style={{ marginBottom: 12 }}>
          <h2 className="grow">Fotos de progreso</h2>
          {photos.length >= 2 && <button className="btn sm" onClick={() => setCmp(cmp ? null : [])}>{cmp ? 'Cancelar' : 'Comparar'}</button>}
        </div>
        {cmp && <p className="note" style={{ marginBottom: 12 }}>Elige dos fotos para verlas lado a lado ({cmp.length}/2).</p>}
        <input ref={file} type="file" accept="image/*" id="ph-file" hidden onChange={e => onFile(e.target.files?.[0])} />
        <div className="phs">
          <button className="ph add" onClick={() => file.current?.click()}><I n="camera" /><span>Añadir foto</span></button>
          {photos.map(p => <Thumb key={p.id} p={p} sel={cmp?.includes(p.id)} onClick={() => {
            if (!cmp) return setView(p)
            const n = cmp.includes(p.id) ? cmp.filter(x => x !== p.id) : [...cmp, p.id].slice(-2)
            setCmp(n)
            if (n.length === 2) setShowCmp(true)
          }} />)}
        </div>
        <p className="mute tiny" style={{ marginTop: 10 }}>Las fotos se guardan comprimidas solo en este móvil. No se suben a ningún sitio.</p>
      </section>

      <Sheet open={!!newPhoto} onClose={() => setNewPhoto(null)} title="Nueva foto">
        {newPhoto && <div className="stack">
          <NewPreview b={newPhoto.thumb} />
          <div className="row">
            <label className="f grow"><span>Fecha</span><input type="date" id="np-date" value={newPhoto.date} max={today()} onChange={e => setNewPhoto({ ...newPhoto, date: e.target.value || today(), weight: weightOn(e.target.value || today()) ?? newPhoto.weight })} /></label>
            <label className="f grow"><span>Peso (kg)</span><NumField label="Peso" value={newPhoto.weight} onChange={v => setNewPhoto({ ...newPhoto, weight: v })} /></label>
          </div>
          <label className="f"><span>Nota</span><input type="text" id="np-note" placeholder="Frontal, en ayunas…" onChange={e => setNewPhoto({ ...newPhoto, note: e.target.value })} /></label>
          <button className="btn primary block" onClick={async () => {
            await db.photos.add({ id: uid(), ...newPhoto, note: newPhoto.note?.trim() || undefined })
            if (newPhoto.weight && !(await db.bodyweights.where('date').equals(newPhoto.date).first())) await db.bodyweights.add({ id: uid(), date: newPhoto.date, weight: newPhoto.weight })
            setNewPhoto(null); toast('Foto guardada')
          }}>Guardar foto</button>
        </div>}
      </Sheet>

      <Sheet open={!!view} onClose={() => setView(null)}>
        {view && <><Full p={view} />
          <button className="btn ghost danger block" style={{ marginTop: 12 }} onClick={async () => {
            if (await ask('¿Borrar foto?', undefined, 'Borrar', true)) { await db.photos.delete(view.id); setView(null) }
          }}><I n="trash" />Borrar foto</button></>}
      </Sheet>

      <Sheet open={showCmp} onClose={() => { setShowCmp(false); setCmp(null) }} title="Comparar">
        {cmp?.length === 2 && (() => {
          const ps = cmp.map(id => photos.find(p => p.id === id)!).filter(Boolean).sort((a, b) => a.date.localeCompare(b.date))
          const dw = ps[0]?.weight && ps[1]?.weight ? ps[1].weight - ps[0].weight : null
          const days = ps.length === 2 ? Math.round((parseYmd(ps[1].date).getTime() - parseYmd(ps[0].date).getTime()) / 864e5) : 0
          return <>
            <p className="mute" style={{ marginBottom: 10 }}>{days} días de diferencia{dw != null ? ` · ${dw > 0 ? '+' : ''}${num(dw)} kg` : ''}</p>
            <div className="cmp">{ps.map(p => <Full key={p.id} p={p} />)}</div>
          </>
        })()}
      </Sheet>
    </div>
  )
}
function NewPreview({ b }: { b: Blob }) { const u = useUrl(b); return u ? <img src={u} alt="Vista previa" style={{ maxHeight: 260, margin: '0 auto', borderRadius: 12 }} /> : null }
