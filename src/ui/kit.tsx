import { useEffect, useState, type ReactNode } from 'react'
import { I } from './icons'

export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title?: string; children: ReactNode }) {
  useEffect(() => {
    if (!open) return
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', k)
    document.body.style.overflow = 'hidden'
    return () => { window.removeEventListener('keydown', k); document.body.style.overflow = '' }
  }, [open, onClose])
  if (!open) return null
  return (
    <div className="scrim" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title} onClick={e => e.stopPropagation()}>
        <div className="grab" />
        {title && <h2>{title}</h2>}
        {children}
      </div>
    </div>
  )
}

export type MenuItem = { icon: string; label: string; onClick: () => void; danger?: boolean }
export function Menu({ items }: { items: MenuItem[] }) {
  return (
    <div className="menu">
      {items.map(it => (
        <button key={it.label} className={it.danger ? 'danger' : ''} onClick={it.onClick}>
          <I n={it.icon} />{it.label}
        </button>
      ))}
    </div>
  )
}

let toastFn: (s: string) => void = () => {}
export const toast = (s: string) => toastFn(s)
export function Toaster() {
  const [msg, setMsg] = useState<string | null>(null)
  useEffect(() => {
    let t: number
    toastFn = s => { setMsg(s); clearTimeout(t); t = window.setTimeout(() => setMsg(null), 2200) }
    const h = () => window.setTimeout(() => setMsg(null), 900)
    window.addEventListener('hashchange', h)
    return () => window.removeEventListener('hashchange', h)
  }, [])
  return msg ? <div className="toast" role="status">{msg}</div> : null
}

let confirmFn: (o: ConfirmOpts) => void = () => {}
type ConfirmOpts = { title: string; text?: string; ok: string; danger?: boolean; resolve: (v: boolean) => void }
export const ask = (title: string, text: string | undefined, ok: string, danger = false) =>
  new Promise<boolean>(resolve => confirmFn({ title, text, ok, danger, resolve }))
export function Confirmer() {
  const [o, setO] = useState<ConfirmOpts | null>(null)
  useEffect(() => { confirmFn = setO }, [])
  const done = (v: boolean) => { o?.resolve(v); setO(null) }
  return (
    <Sheet open={!!o} onClose={() => done(false)} title={o?.title}>
      {o?.text && <p className="mute" style={{ marginBottom: 18 }}>{o.text}</p>}
      <div className="row">
        <button className="btn grow" onClick={() => done(false)}>Cancelar</button>
        <button className={'btn grow ' + (o?.danger ? 'primary' : 'dark')} onClick={() => done(true)}>{o?.ok}</button>
      </div>
    </Sheet>
  )
}

export function Back({ to = '#/' }: { to?: string }) {
  return <a className="icon bg" href={to} aria-label="Volver" onClick={e => { if (history.length > 1) { e.preventDefault(); history.back() } }}><I n="back" /></a>
}

/** Campo numérico tolerante con coma decimal */
export function NumField({ value, onChange, placeholder, className, label, step }: {
  value?: number; onChange: (v: number | undefined) => void; placeholder?: string; className?: string; label: string; step?: 'dec' | 'int'
}) {
  const [txt, setTxt] = useState(value == null ? '' : String(value).replace('.', ','))
  useEffect(() => {
    const cur = txt.replace(',', '.')
    if ((value == null && txt !== '') || (value != null && Number(cur) !== value)) setTxt(value == null ? '' : String(value).replace('.', ','))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value])
  return (
    <input
      type="text"
      inputMode={step === 'int' ? 'numeric' : 'decimal'}
      aria-label={label}
      className={className}
      placeholder={placeholder}
      value={txt}
      onFocus={e => e.currentTarget.select()}
      onChange={e => {
        const t = e.target.value.replace(/[^0-9.,-]/g, '')
        setTxt(t)
        const n = parseFloat(t.replace(',', '.'))
        onChange(t === '' || isNaN(n) ? undefined : n)
      }}
    />
  )
}
