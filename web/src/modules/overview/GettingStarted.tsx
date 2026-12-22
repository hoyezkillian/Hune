// « Par où commencer » : ce qu'on peut faire dans chaque module, en mots simples.
// Pensé pour quelqu'un qui ouvre Hune pour la première fois.
import { IconBroom, IconGamepad, IconScissors, IconServer, IconShield, IconTwitch } from '../../components/icons'
import { isLive } from '../../core/api'

const modules = [
  {
    href: '#/security', icon: <IconShield />, name: 'HUNE Security',
    can: ['Vérifier que ton PC est protégé', 'Savoir si un message est une arnaque'],
  },
  {
    href: '#/home', icon: <IconServer />, name: 'HUNE Network',
    can: ['Voir la santé de ton PC en direct', 'Sauvegarder tes dossiers tout seul'],
  },
  {
    href: '#/care', icon: <IconBroom />, name: 'Mon PC',
    can: ['Trouver pourquoi ton PC rame', 'Faire de la place en quelques clics'],
  },
  {
    href: '#/stream', icon: <IconTwitch />, name: 'HUNE Studio',
    can: ['Planifier tes lives et tes idées', 'Lancer un live en un clic'],
  },
  {
    href: '#/gaming', icon: <IconGamepad />, name: 'HUNE Gaming',
    can: ['Suivre ton temps de jeu', 'Trouver un tuto quand tu bloques'],
  },
  {
    href: '#/editor', icon: <IconScissors />, name: 'HUNE Editor',
    can: ['Garder les bons moments d’un live', 'Ajouter textes et sous-titres'],
  },
]

export function GettingStarted({ onHide }: { onHide: () => void }) {
  return (
    <section className="card start" aria-labelledby="start-title">
      <div className="start-head">
        <div>
          <h2 id="start-title">Par où commencer ?</h2>
          <p className="muted">
            {isLive ? 'Choisis ce que tu veux faire.' : 'C’est une démo : clique partout, rien ne casse.'}
          </p>
        </div>
        <div className="start-actions">
          {isLive && <a className="button button-sm button-primary" href="#/setup">Configurer en 5 min</a>}
          <button type="button" className="button button-sm" onClick={onHide}>Masquer ce guide</button>
        </div>
      </div>
      <ul className="start-grid">
        {modules.map((m) => (
          <li key={m.href}>
            <a href={m.href}>
              <span className="start-icon">{m.icon}</span>
              <b>{m.name}</b>
              <ul>{m.can.map((c) => <li key={c}>{c}</li>)}</ul>
              <span className="start-go">Ouvrir <span aria-hidden>→</span></span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  )
}
