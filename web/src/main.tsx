// En premier : recopie les réglages gardés sous l'ancien nom (Dash-safety) avant que l'appli les lise.
import './core/storage'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './themes.css'
import App from './App.tsx'
import { installExternalLinks } from './core/links'
import { applyPrefs } from './core/prefs'

installExternalLinks()
applyPrefs()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
