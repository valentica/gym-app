import { useEffect } from 'react'
import { useHash, useActive, useSettings } from './lib/hooks'
import { getSettings } from './lib/db'
import { watchRest } from './lib/rest'
import { Today } from './screens/Today'
import { Routines, RoutineEdit } from './screens/Routines'
import { Session } from './screens/Session'
import { History, WorkoutDetail } from './screens/History'
import { Progress, ExerciseDetail, ExercisesAll } from './screens/Progress'
import { Body } from './screens/Body'
import { Settings } from './screens/Settings'
import { AI } from './screens/AI'
import { Confirmer, Toaster } from './ui/kit'
import { I } from './ui/icons'

const TABS = [
  { href: '#/', icon: 'today', label: 'Hoy', match: (p: string) => p === '/' || p.startsWith('/sesion') },
  { href: '#/rutinas', icon: 'list', label: 'Rutinas', match: (p: string) => p.startsWith('/rutinas') },
  { href: '#/historial', icon: 'clock', label: 'Historial', match: (p: string) => p.startsWith('/historial') },
  { href: '#/progreso', icon: 'chart', label: 'Progreso', match: (p: string) => /^\/(progreso|ejercicio|ia)/.test(p) },
  { href: '#/cuerpo', icon: 'body', label: 'Cuerpo', match: (p: string) => p.startsWith('/cuerpo') },
]

function route(p: string) {
  const [, a, b] = p.split('/')
  switch (a) {
    case '': return <Today />
    case 'sesion': return <Session />
    case 'rutinas': return b ? <RoutineEdit id={b} /> : <Routines />
    case 'historial': return b ? <WorkoutDetail id={b} /> : <History />
    case 'progreso': return <Progress />
    case 'ejercicio': return <ExerciseDetail id={b} />
    case 'ejercicios': return <ExercisesAll />
    case 'cuerpo': return <Body />
    case 'ajustes': return <Settings />
    case 'ia': return <AI />
    default: return <Today />
  }
}

export default function App() {
  const p = useHash()
  const settings = useSettings()
  const active = useActive()
  useEffect(() => {
    const r = document.documentElement
    if (settings.theme === 'auto') r.removeAttribute('data-theme')
    else r.setAttribute('data-theme', settings.theme)
    const dark = settings.theme === 'dark' || (settings.theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches)
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#0e1116' : '#ffffff')
  }, [settings.theme])
  useEffect(() => {
    let o = { sound: true, vibrate: true }
    const t = setInterval(() => getSettings().then(s => { o = s }), 5000)
    getSettings().then(s => { o = s })
    const stop = watchRest(() => o)
    return () => { clearInterval(t); stop() }
  }, [])
  const inSession = p.startsWith('/sesion')
  return (
    <div className="app">
      {route(p)}
      {!inSession && (
        <nav className="tabs" aria-label="Secciones">
          {TABS.map(t => (
            <a key={t.href} href={t.href} className={(t.match(p) ? 'on' : '') + (t.label === 'Hoy' && active ? ' live' : '')} aria-current={t.match(p) ? 'page' : undefined}>
              <I n={t.icon} />{t.label}
            </a>
          ))}
        </nav>
      )}
      <Toaster />
      <Confirmer />
    </div>
  )
}
