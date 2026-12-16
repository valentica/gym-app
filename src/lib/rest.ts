import { useSyncExternalStore } from 'react'

type Rest = { end: number; total: number } | null
const KEY = 'gym.rest'
let state: Rest = (() => { try { const r = JSON.parse(localStorage.getItem(KEY) || 'null'); return r && r.end > Date.now() - 60000 ? r : null } catch { return null } })()
const subs = new Set<() => void>()
const emit = () => { localStorage.setItem(KEY, JSON.stringify(state)); subs.forEach(f => f()) }

export const rest = {
  start(sec: number) { unlockAudio(); state = { end: Date.now() + sec * 1000, total: sec }; fired = false; emit() },
  add(sec: number) { if (!state) return; state = { end: state.end + sec * 1000, total: Math.max(1, state.total + sec) }; if (state.end > Date.now()) fired = false; emit() },
  stop() { state = null; emit() },
  get: () => state,
}
export const useRest = () => useSyncExternalStore(f => { subs.add(f); return () => subs.delete(f) }, () => state)

let ctx: AudioContext | null = null
export function unlockAudio() {
  try {
    ctx ??= new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)()
    if (ctx.state === 'suspended') ctx.resume()
  } catch { /* sin audio */ }
}
export function beep() {
  if (!ctx) return
  const t = ctx.currentTime
  ;[0, 0.22, 0.44].forEach((d, i) => {
    const o = ctx!.createOscillator(), g = ctx!.createGain()
    o.type = 'square'; o.frequency.value = i === 2 ? 1320 : 880
    g.gain.setValueAtTime(0.0001, t + d)
    g.gain.exponentialRampToValueAtTime(0.25, t + d + 0.01)
    g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.16)
    o.connect(g).connect(ctx!.destination); o.start(t + d); o.stop(t + d + 0.18)
  })
}

let fired = false
export function watchRest(opts: () => { sound: boolean; vibrate: boolean }) {
  const tick = () => {
    if (!state || fired) return
    if (Date.now() >= state.end) {
      fired = true
      const o = opts()
      if (o.sound) beep()
      if (o.vibrate) navigator.vibrate?.([250, 120, 250, 120, 400])
      setTimeout(() => { if (state && Date.now() - state.end > 8000) rest.stop() }, 9000)
    }
  }
  const t = setInterval(tick, 250)
  return () => clearInterval(t)
}

let lock: WakeLockSentinel | null = null
export async function keepAwake(on: boolean) {
  try {
    if (on && !lock && 'wakeLock' in navigator && document.visibilityState === 'visible') {
      lock = await navigator.wakeLock.request('screen')
      lock.addEventListener('release', () => { lock = null })
    } else if (!on && lock) { await lock.release(); lock = null }
  } catch { /* no soportado */ }
}
