// Réglages, section Notifications : les petites notifications dans Hune.
import { Card } from '../../components/ui'
import { setPrefs, usePrefs, type PopupKind, type PopupPlace } from '../../core/prefs'
import { Choice, Row } from '../settings/fields'
import { popup } from './popups'

const onOff = [{ value: true, text: 'Oui' }, { value: false, text: 'Non' }]
const places: { value: PopupPlace; text: string }[] = [{ value: 'br', text: 'Bas droite' }, { value: 'bl', text: 'Bas gauche' }, { value: 'tr', text: 'Haut droite' }]
const kinds: { id: PopupKind; label: string; hint: string }[] = [
  { id: 'alert', label: 'Un problème sur mon PC', hint: 'Connexion suspecte, disque plein, sauvegarde ratée.' },
  { id: 'task', label: 'Un travail est fini', hint: 'Vidéo prête, fichier converti, envoi terminé.' },
  { id: 'news', label: 'Une nouvelle version de Hune', hint: 'Quand une mise à jour t’attend.' },
]

export function PopupsCard() {
  const prefs = usePrefs()
  const { popups, popupPlace, popupsOff } = prefs
  const toggle = (id: PopupKind) => setPrefs({ popupsOff: popupsOff.includes(id) ? popupsOff.filter((k) => k !== id) : [...popupsOff, id] })
  const kind = kinds.find((k) => !popupsOff.includes(k.id))?.id
  return (
    <Card anchor="popups" title="Petites notifications dans Hune">
      <ul className="settings-list">
        <Row label="Mes rappels" hint="Seulement ceux que tu demandes. Ils restent affichés jusqu’à ta réponse.">
          <Choice label="Mes rappels" value={!popupsOff.includes('reminder')} options={onOff} onChange={() => toggle('reminder')} />
        </Row>
        <Row label="Le reste de Hune" hint="Un problème, un travail fini, une nouvelle version : une petite fenêtre dans un coin, qui s’en va toute seule. Coupé au départ.">
          <Choice label="Petites notifications" value={popups} options={onOff} onChange={(on) => setPrefs({ popups: on })} />
        </Row>
        {popups && (
          <li>
            <fieldset className="module-choice popup-kinds">
              <legend className="muted small">Me prévenir pour</legend>
              {kinds.map((k) => (
                <label key={k.id} className="check">
                  <input type="checkbox" checked={!popupsOff.includes(k.id)} onChange={() => toggle(k.id)} />
                  <span><b>{k.label}</b><span className="muted small">{k.hint}</span></span>
                </label>
              ))}
            </fieldset>
          </li>
        )}
        <Row label="Où" hint="Si ton live en petit est déjà dans ce coin, elles passent de l’autre côté.">
          <Choice label="Coin des notifications" value={popupPlace} options={places} onChange={(place) => setPrefs({ popupPlace: place })} />
        </Row>
      </ul>
      {popups && kind && <div className="row-buttons"><button type="button" className="button button-sm" onClick={() => popup({ id: 'try', kind, title: 'Voilà à quoi ça ressemble', text: 'Elle s’en va toute seule au bout de quelques secondes.' })}>Voir un exemple</button></div>}
    </Card>
  )
}
