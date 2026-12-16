import { useEffect, useRef, useState } from 'react'
import { fmtDay } from '../lib/calc'

function useWidth() {
  const ref = useRef<HTMLDivElement>(null)
  const [w, setW] = useState(320)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(() => setW(el.clientWidth))
    ro.observe(el)
    setW(el.clientWidth)
    return () => ro.disconnect()
  }, [])
  return [ref, Math.max(w, 200)] as const
}

function niceTicks(min: number, max: number, n = 4) {
  if (min === max) { min -= 1; max += 1 }
  const span = max - min
  const step0 = span / n
  const mag = 10 ** Math.floor(Math.log10(step0))
  const step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => s >= step0) ?? step0
  const lo = Math.floor(min / step) * step, hi = Math.ceil(max / step) * step
  const out: number[] = []
  for (let v = lo; v <= hi + step / 2; v += step) out.push(Math.round(v * 1000) / 1000)
  return out
}

const MON = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']

export interface Pt { t: number; v: number; tip?: string }

export function LineChart({ data, fmt = v => String(Math.round(v)), height = 200, label, color = 'var(--blue)', zero }: {
  data: Pt[]; fmt?: (v: number) => string; height?: number; label: string; color?: string; zero?: boolean
}) {
  const [ref, W] = useWidth()
  const [hi, setHi] = useState<number | null>(null)
  if (data.length === 0) return <div className="chartempty">Sin datos todavía</div>
  const padL = 40, padR = 12, padT = 12, padB = 26
  const t0 = data[0].t, t1 = data[data.length - 1].t
  const vs = data.map(d => d.v)
  let lo = zero ? 0 : Math.min(...vs), hi2 = Math.max(...vs)
  if (!zero && hi2 - lo < 4) { const c = (lo + hi2) / 2; lo = c - 2; hi2 = c + 2 }
  const ticks = niceTicks(lo, hi2)
  const y0 = ticks[0], y1 = ticks[ticks.length - 1]
  const X = (t: number) => t1 === t0 ? (padL + W - padR) / 2 : padL + ((t - t0) / (t1 - t0)) * (W - padL - padR)
  const Y = (v: number) => padT + (1 - (v - y0) / (y1 - y0 || 1)) * (height - padT - padB)
  const path = data.map((d, i) => `${i ? 'L' : 'M'}${X(d.t).toFixed(1)},${Y(d.v).toFixed(1)}`).join('')
  // ticks de mes
  const months: number[] = []
  const d = new Date(t0); d.setDate(1); d.setHours(0, 0, 0, 0); d.setMonth(d.getMonth() + 1)
  while (d.getTime() <= t1) { months.push(d.getTime()); d.setMonth(d.getMonth() + 1) }
  const every = Math.max(1, Math.ceil(months.length / Math.max(2, Math.floor((W - padL) / 56))))
  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    const x = e.clientX - r.left
    let best = 0, bd = Infinity
    data.forEach((p, i) => { const dd = Math.abs(X(p.t) - x); if (dd < bd) { bd = dd; best = i } })
    setHi(best)
  }
  const h = hi != null ? data[hi] : null
  const dots = data.length <= 40
  return (
    <div className="chart" ref={ref}>
      <svg width={W} height={height} role="img" aria-label={label} onPointerMove={onMove} onPointerDown={onMove} onPointerLeave={() => setHi(null)}>
        {ticks.map(v => (
          <g key={v}>
            <line x1={padL} x2={W - padR} y1={Y(v)} y2={Y(v)} className="grid" />
            <text x={padL - 6} y={Y(v) + 4} textAnchor="end" className="axis">{fmt(v)}</text>
          </g>
        ))}
        {months.filter((_, i) => i % every === 0).map(m => (
          <text key={m} x={X(m)} y={height - 6} textAnchor="middle" className="axis">{MON[new Date(m).getMonth()]}</text>
        ))}
        {months.length === 0 && <text x={padL} y={height - 6} className="axis">{fmtDay(t0)}</text>}
        <path d={path} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        {dots && data.map((p, i) => <circle key={i} cx={X(p.t)} cy={Y(p.v)} r={4} fill={color} stroke="var(--bg)" strokeWidth={2} />)}
        {!dots && <circle cx={X(data.at(-1)!.t)} cy={Y(data.at(-1)!.v)} r={4.5} fill={color} stroke="var(--bg)" strokeWidth={2} />}
        {h && (
          <g>
            <line x1={X(h.t)} x2={X(h.t)} y1={padT} y2={height - padB} className="cross" />
            <circle cx={X(h.t)} cy={Y(h.v)} r={6} fill={color} stroke="var(--bg)" strokeWidth={2} />
          </g>
        )}
      </svg>
      {h && (
        <div className="tip" style={{ left: Math.min(Math.max(X(h.t), 70), W - 70), top: 0 }}>
          <b className="n">{fmt(h.v)}</b><span>{fmtDay(h.t)}{h.tip ? ` · ${h.tip}` : ''}</span>
        </div>
      )}
    </div>
  )
}

export interface Bar { key: string | number; label: string; v: number; tip?: string; now?: boolean }

export function BarChart({ data, fmt = v => String(Math.round(v)), height = 170, label, target, targetLabel }: {
  data: Bar[]; fmt?: (v: number) => string; height?: number; label: string; target?: number; targetLabel?: string
}) {
  const [ref, W] = useWidth()
  const [hi, setHi] = useState<number | null>(null)
  const padL = 34, padT = 14, padB = 24, padR = 4
  const max = Math.max(1, target ?? 0, ...data.map(d => d.v))
  const ticks = niceTicks(0, max, 3)
  const top = ticks[ticks.length - 1]
  const bw = (W - padL - padR) / Math.max(1, data.length)
  const Y = (v: number) => padT + (1 - v / top) * (height - padT - padB)
  const every = Math.ceil(data.length / Math.max(1, Math.floor((W - padL) / 40)))
  const h = hi != null ? data[hi] : null
  return (
    <div className="chart" ref={ref}>
      <svg width={W} height={height} role="img" aria-label={label} onPointerLeave={() => setHi(null)}>
        {ticks.map(v => (
          <g key={v}><line x1={padL} x2={W - padR} y1={Y(v)} y2={Y(v)} className="grid" /><text x={padL - 6} y={Y(v) + 4} textAnchor="end" className="axis">{fmt(v)}</text></g>
        ))}
        {data.map((d, i) => {
          const x = padL + i * bw + 1, w = Math.max(2, bw - 2 - Math.min(8, bw * 0.25)), y = Y(d.v), hgt = height - padB - y
          const r = Math.min(4, w / 2, hgt)
          return (
            <g key={d.key} onPointerEnter={() => setHi(i)} onPointerDown={() => setHi(i)}>
              <rect x={padL + i * bw} y={padT} width={bw} height={height - padT - padB} fill="transparent" />
              {d.v > 0 && <path d={`M${x},${height - padB}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${height - padB}Z`} className={'bar' + (d.now ? ' now' : '') + (hi === i ? ' hi' : '')} />}
              {i % every === 0 && <text x={x + w / 2} y={height - 7} textAnchor="middle" className="axis">{d.label}</text>}
            </g>
          )
        })}
        {target != null && target > 0 && (
          <g><line x1={padL} x2={W - padR} y1={Y(target)} y2={Y(target)} className="target" />
            {targetLabel && <text x={W - padR} y={Y(target) - 5} textAnchor="end" className="axis tl">{targetLabel}</text>}</g>
        )}
      </svg>
      {h && (
        <div className="tip" style={{ left: Math.min(Math.max(padL + (hi! + 0.5) * bw, 70), W - 70), top: 0 }}>
          <b className="n">{fmt(h.v)}</b><span>{h.tip ?? h.label}</span>
        </div>
      )}
    </div>
  )
}

/** Barras horizontales en HTML */
export function HBars({ rows, max, band }: { rows: { label: string; v: number; sub?: string }[]; max?: number; band?: [number, number] }) {
  const m = max ?? Math.max(1, band?.[1] ?? 0, ...rows.map(r => r.v))
  return (
    <div className="hbars">
      {rows.map(r => (
        <div key={r.label} className="hb">
          <span className="hbl">{r.label}</span>
          <div className="hbt">
            {band && <i className="band" style={{ left: `${(band[0] / m) * 100}%`, width: `${((band[1] - band[0]) / m) * 100}%` }} />}
            <i className="hbf" style={{ width: `${(r.v / m) * 100}%` }} />
          </div>
          <span className="hbv n">{r.sub ?? Math.round(r.v)}</span>
        </div>
      ))}
    </div>
  )
}
