import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/figtree/latin-400.css'
import '@fontsource/figtree/latin-600.css'
import '@fontsource/figtree/latin-700.css'
import '@fontsource/figtree/latin-800.css'
import '@fontsource/barlow-condensed/latin-600.css'
import '@fontsource/barlow-condensed/latin-700.css'
import './index.css'
import App from './App'
import { seedIfNeeded } from './lib/seed'
import { registerSW } from 'virtual:pwa-register'
import { watchPendingDrive } from './lib/drive'

seedIfNeeded()
navigator.storage?.persist?.()
registerSW({ immediate: true })
watchPendingDrive()

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
