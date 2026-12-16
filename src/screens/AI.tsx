import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, saveSettings, type BodyWeight } from '../lib/db'
import { useExMap, useSettings, useWorkouts } from '../lib/hooks'
import { buildSummary, DEFAULT_Q } from '../lib/summary'
import { Back, toast } from '../ui/kit'
import { I } from '../ui/icons'

const MODELS = [
  { id: 'claude-haiku-5-5', name: 'Haiku 5.5', note: 'el más barato' },
  { id: 'claude-sonnet-5-5', name: 'Sonnet 5.5', note: 'más fino, ~20× más caro' },
  { id: 'claude-opus-5-5', name: 'Opus 5.5', note: 'el mejor, ~40× más caro' },
]
const PRICE: Record<string, [number, number]> = { 'claude-haiku-5-5': [0.1, 0.5], 'claude-sonnet-5-5': [2, 10], 'claude-opus-5-5': [4, 20] }

function Md({ text }: { text: string }) {
  // markdown mínimo: títulos, listas y negritas; todo como texto, nunca HTML
  return <div className="md">{text.split('\n').map((l, i) => {
    const parts = l.replace(/^#+\s*/, '').replace(/^[-*]\s+/, '').split(/\*\*(.+?)\*\*/g).map((p, k) => k % 2 ? <b key={k}>{p}</b> : p)
    if (/^#+\s/.test(l)) return <h3 key={i}>{parts}</h3>
    if (/^[-*]\s+/.test(l)) return <li key={i}>{parts}</li>
    if (!l.trim()) return <br key={i} />
    return <p key={i}>{parts}</p>
  })}</div>
}

export function AI() {
  const ws = useWorkouts()
  const exMap = useExMap()
  const settings = useSettings()
  const bws = useLiveQuery(() => db.bodyweights.orderBy('date').toArray(), [], [] as BodyWeight[])
  const [weeks, setWeeks] = useState(8)
  const [q, setQ] = useState(DEFAULT_Q)
  const [ans, setAns] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [cost, setCost] = useState<string | null>(null)
  const summary = useMemo(() => ws ? buildSummary(ws, exMap, bws, settings.weeklyTarget, weeks) : '', [ws, exMap, bws, settings.weeklyTarget, weeks])
  const prompt = `${q}\n\n${summary}`
  const estTok = Math.round(prompt.length / 3.2)
  const model = settings.aiModel ?? 'claude-haiku-5-5'
  const [pi, po] = PRICE[model] ?? [1, 5]

  const copy = async () => {
    try { await navigator.clipboard.writeText(prompt); toast('Copiado. Pégalo en Claude.') }
    catch { toast('No se pudo copiar') }
  }
  const askApi = async () => {
    if (!settings.apiKey) return
    setBusy(true); setAns(null); setCost(null)
    try {
      const { default: Anthropic } = await import('@anthropic-ai/sdk')
      const client = new Anthropic({ apiKey: settings.apiKey, dangerouslyAllowBrowser: true })
      const r = await client.messages.create({
        model,
        max_tokens: 3000,
        output_config: { effort: 'low' },
        system: 'Eres un entrenador de fuerza experto. Respondes en español, breve y concreto, basándote solo en los datos que te dan. El usuario decide su progresión: sugiere, no impongas.',
        messages: [{ role: 'user', content: prompt }],
      } as Parameters<typeof client.messages.create>[0]) as import('@anthropic-ai/sdk').default.Message
      if (r.stop_reason === 'refusal') { setAns('El modelo no ha podido responder a esta petición.'); return }
      setAns(r.content.map(b => b.type === 'text' ? b.text : '').join('').trim())
      const c = (r.usage.input_tokens * pi + r.usage.output_tokens * po) / 1e6
      setCost(`${r.usage.input_tokens + r.usage.output_tokens} tokens · ≈ ${c < 0.01 ? '< 0,01' : c.toFixed(3).replace('.', ',')} $`)
    } catch (e) {
      const err = e as { status?: number; message?: string }
      setAns(err.status === 401 ? 'La API key no es válida.' : !navigator.onLine ? 'Sin conexión. Prueba cuando tengas cobertura o usa «Copiar».' : `Error: ${err.message ?? e}`)
    } finally { setBusy(false) }
  }

  return (
    <div className="page">
      <div className="head"><Back to="#/progreso" /><h1>Análisis IA</h1></div>
      <p className="mute">Nada se envía solo. Elige cómo quieres el análisis:</p>

      <div className="seg" style={{ margin: '16px 0' }}>
        {[4, 8, 12, 26].map(n => <button key={n} className={weeks === n ? 'on' : ''} onClick={() => setWeeks(n)}>{n} sem</button>)}
      </div>
      <label className="f"><span>Qué quieres saber</span><textarea id="ai-q" value={q} onChange={e => setQ(e.target.value)} /></label>

      <section className="aiopt">
        <h3>Gratis: copiar y pegar en Claude</h3>
        <p className="mute small">Copia un resumen compacto de tus datos (≈{estTok.toLocaleString('es-ES')} tokens) y pégalo en tu chat de Claude. No gasta nada aparte de tu plan.</p>
        <button className="btn dark block" onClick={copy}><I n="copy" />Copiar resumen</button>
      </section>

      <section className="aiopt">
        <h3>Con tu API key, dentro de la app</h3>
        {!settings.apiKey ? (
          <p className="mute small">Si añades una API key de Anthropic en <a href="#/ajustes"><b>Ajustes</b></a> puedes preguntar desde aquí. Con Haiku cada análisis cuesta menos de un céntimo.</p>
        ) : (
          <>
            <div className="seg" style={{ marginBottom: 8 }}>
              {MODELS.map(m => <button key={m.id} className={model === m.id ? 'on' : ''} onClick={() => saveSettings({ aiModel: m.id })}>{m.name}</button>)}
            </div>
            <p className="mute small" style={{ marginBottom: 10 }}>{MODELS.find(m => m.id === model)?.note} · coste estimado ≈ {(((estTok * pi) + 1500 * po) / 1e6).toFixed(4).replace('.', ',')} $</p>
            <button className="btn primary block" disabled={busy} onClick={askApi}><I n="spark" />{busy ? 'Analizando…' : 'Preguntar'}</button>
          </>
        )}
      </section>

      {ans && <section className="sec"><Md text={ans} />{cost && <p className="mute tiny" style={{ marginTop: 12 }}>{cost}</p>}</section>}

      <details className="det"><summary>Ver el resumen que se envía</summary><pre className="pre">{summary}</pre></details>
    </div>
  )
}
