// En premier : recopie les réglages gardés sous l'ancien nom (Dash-safety) avant que l'appli les lise.
import './core/storage'
import './index.css'
import './themes.css'
import { loadLanguage } from './i18n'

// La langue d'abord : les pages lisent leurs textes dès leur chargement.
void loadLanguage().finally(() => import('./start'))
