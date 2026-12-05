import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import './styles.css'
import './transitions.css'
import { watchIosBar } from './lib/iosBar'
import { installSprings } from './lib/spring'

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
watchIosBar()
installSprings()

// Offline support. A new worker takes over quietly; the page is not reloaded, the next launch uses the new version.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}))
}
