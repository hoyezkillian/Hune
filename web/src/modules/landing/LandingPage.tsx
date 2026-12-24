// Page d'accueil publique (khoyez.me/Hune) : présente l'outil et propose
// de tester la démo dans le navigateur ou de télécharger l'application.
import { AsciiHorizon } from './AsciiHorizon'

const RELEASES = 'https://github.com/hoyezkillian/Hune/releases/latest'
const REPO = 'https://github.com/hoyezkillian/Hune'

const features: { title: string; text: string; tags: string[]; soon?: boolean }[] = [
  { title: 'HUNE Security', text: 'Ton PC est-il protégé ? Ce message est-il une arnaque ? Hune surveille et te prévient.', tags: ['protection', 'arnaques', 'alertes'] },
  { title: 'HUNE Network', text: 'La santé de ton PC en direct, et tes dossiers sauvegardés tout seuls.', tags: ['cpu', 'ram', 'sauvegardes', 'alertes'] },
  { title: 'Mon PC', text: 'Ton PC rame ou il est plein ? Hune te dit pourquoi et t’aide à régler ça.', tags: ['nettoyage', 'lenteur', 'grand public'] },
  { title: 'Modes', text: 'Jeu, Travail ou Soirée : tes applis s’ouvrent et se ferment en un clic.', tags: ['applis', 'un clic', 'windows'] },
  { title: 'HUNE Studio', text: 'Ta chaîne Twitch, ton chat et tes scènes OBS au même endroit.', tags: ['twitch', 'obs', 'stream deck'] },
  { title: 'Mode Live', text: 'Un clic pour lancer ton live et prévenir Discord. Un rapport à la fin.', tags: ['obs', 'discord', 'rapport'] },
  { title: 'HUNE Gaming', text: 'Une idée de jeu pour ce soir, ton temps de jeu, et un tuto quand tu bloques.', tags: ['steam', 'fps', 'ia'] },
  { title: 'HUNE Editor', text: 'Garde les bons moments, ajoute textes et sous-titres, publie sur YouTube et TikTok.', tags: ['montage', 'sous-titres', 'tiktok'] },
  { title: 'Vue d’ensemble à ta façon', text: 'Choisis ce que tu veux voir en ouvrant Hune.', tags: ['widgets', 'personnalisable', 'grand public'] },
  { title: 'Alertes sur ton téléphone', text: 'Un souci sur ton PC, un live qui démarre : tu es prévenu, même loin de l’écran.', tags: ['iphone', 'android', 'sans compte'] },
  { title: 'Brief du matin', text: 'Chaque matin, l’essentiel de ta journée en quelques lignes.', tags: ['résumé', 'ia', 'discord'] },
]

// Captures de la démo (web/public/captures), refaites à chaque grosse version.
const shots = [
  { src: 'captures/overview.jpg', title: 'Vue d’ensemble', text: 'L’essentiel sur une page.', href: '#/overview' },
  { src: 'captures/security.jpg', title: 'HUNE Security', text: 'Ton PC est-il bien protégé ?', href: '#/security' },
  { src: 'captures/home.jpg', title: 'HUNE Network', text: 'Ce qui ralentit ton PC.', href: '#/home' },
  { src: 'captures/care.jpg', title: 'Mon PC', text: 'Pourquoi il rame, et comment l’aider.', href: '#/care' },
  { src: 'captures/modes.jpg', title: 'Modes', text: 'Tes applis prêtes en un clic.', href: '#/modes' },
  { src: 'captures/live.jpg', title: 'Mode Live', text: 'Tout préparer, puis lancer en un clic.', href: '#/stream' },
  { src: 'captures/scenes.jpg', title: 'Scènes OBS', text: 'Change de scène et place ta webcam à la souris.', href: '#/stream' },
  { src: 'captures/editor.jpg', title: 'HUNE Editor', text: 'Les bons moments de tes lives, prêts à publier.', href: '#/editor' },
  { src: 'captures/gaming.jpg', title: 'HUNE Gaming', text: 'Tes jeux, tes objectifs, tes tutos.', href: '#/gaming' },
]

const roadmap: { when: string; title: string; text: string; done?: boolean }[] = [
  { when: 'v0.1', title: 'Interface et agent Go', text: 'Dashboard, mesures réelles du PC, API protégée par jeton.', done: true },
  { when: 'v0.2', title: 'Application de bureau', text: 'Un seul .exe : fenêtre d’application ou navigateur, au choix.', done: true },
  { when: 'v0.3', title: 'Nouveau design', text: 'Page d’accueil, barre latérale, cartes arrondies, date et heure.', done: true },
  { when: 'v0.4', title: 'Fiche matérielle et graphes', text: 'Composants exacts du PC, graphes détaillés sur 5 min, décors ASCII, nouvel écran de lancement.', done: true },
  { when: 'v0.5', title: 'Sécurité réelle', text: 'Connexions et ports ouverts, Defender, pare-feu, services et journal des sessions Windows.', done: true },
  { when: 'v0.6', title: 'Détection et alertes', text: 'Score de risque, force brute et connexions suspectes, historique sur 90 jours, alertes Discord, relance en admin.', done: true },
  { when: 'v0.7', title: 'Twitch, jeux et serveur', text: 'HUNE Studio, HUNE Gaming avec recherche de tutos et IA branchable, sauvegardes et alertes de ressources.', done: true },
  { when: 'v0.8', title: 'Accès à distance', text: 'Connexion par mot de passe, HTTPS avec Tailscale ou Caddy dans Docker, assistant de premier lancement.', done: true },
  { when: 'v0.9', title: 'Mode Live et brief du matin', text: 'Préparer, lancer et suivre un live avec OBS, compte Twitch connecté, sessions de jeu avec FPS, IA locale détectée toute seule.', done: true },
  { when: 'v0.9.2', title: 'Plus simple à prendre en main', text: 'Vue d’ensemble personnalisable avec 11 widgets, guide « Par où commencer », menu plus lisible, une phrase d’explication sur chaque page.', done: true },
  { when: 'v0.9.3', title: 'Réglages d’affichage', text: 'Page Réglages : taille des icônes du menu (20, 16 ou 12 px), texte agrandi, animations et décors au choix, mises à jour vérifiées toutes les 10 minutes.', done: true },
  { when: 'v0.9.5', title: 'Dash-safety devient Hune', text: 'Nouveau nom et nouveau logo : HUNE Security, Network, Studio et Gaming. Jeton, historique et réglages repris tout seuls.', done: true },
  { when: 'v0.9.9', title: 'HUNE Editor', text: 'Montage des lives et des enregistrements : textes, sous-titres, formats verticaux, envoi sur YouTube et TikTok.', done: true },
  { when: 'v0.9.18', title: 'Des mots plus simples', text: 'Textes raccourcis, bulles « ? » pour les termes techniques, guides à déplier.', done: true },
  { when: 'v0.9.24', title: 'Utile tous les jours', text: 'Mon PC, Modes en un clic, vérificateur d’arnaque, idée de jeu pour ce soir, recherche Ctrl+K et scènes OBS.', done: true },
  { when: 'v0.9.30', title: 'Tout à la souris', text: 'Vue d’ensemble à ranger directement sur la page, menu qui se réduit, raccourcis clavier et Stream Deck.', done: true },
  { when: 'v0.9.35', title: 'Pendant et après le live', text: 'Aperçu OBS fluide, chat Twitch, clips proposés, démarrage avec Windows et alertes sur le téléphone.', done: true },
]

function Roadmap({ items }: { items: typeof roadmap }) {
  return (
    <ol className="roadmap">
      {items.map((r) => (
        <li key={r.when} className={r.done ? 'is-done' : ''}>
          <span className="when">{r.when}</span>
          <div>
            <b>{r.title}</b>
            <p>{r.text}</p>
          </div>
          <span className="state">{r.done ? 'fait' : 'à venir'}</span>
        </li>
      ))}
    </ol>
  )
}

export function LandingPage() {
  return (
    <>
      <section className="landing-hero">
        <AsciiHorizon />
        <div className="wrap landing-copy">
          <p className="eyebrow">Open source · gratuit · chez toi</p>
          <h1>
            Ta machine,
            <span>sous ton contrôle.</span>
          </h1>
          <p className="lede">
            La sécurité de ton PC, tes jeux et tes lives, dans une seule application.
            Tes données restent chez toi.
          </p>
          <div className="hero-actions">
            <a className="button button-lg button-primary" href="#/overview">Ouvrir la démo →</a>
            <a className="button button-lg" href={RELEASES} target="_blank" rel="noopener noreferrer">Télécharger l’app</a>
            <a className="button button-lg" href={REPO} target="_blank" rel="noopener noreferrer">Voir le code sur GitHub</a>
          </div>
          <p className="hint"><span className="status-dot" aria-hidden />La démo tourne dans ton navigateur avec des données fictives. Rien à installer.</p>
        </div>
      </section>

      <div className="wrap">
        <section className="block" id="apercu">
          <div className="block-top"><p className="label">Aperçu</p></div>
          <div className="shots">
            {shots.map((s) => (
              <a key={s.src} className="shot" href={s.href}>
                <img src={s.src} alt={`Capture de la page ${s.title} (données de démonstration)`} width={1440} height={900} loading="lazy" />
                <b>{s.title}</b>
                <span>{s.text}</span>
              </a>
            ))}
          </div>
        </section>

        <section className="block" id="fonctionnalites">
          <div className="block-top"><p className="label">Fonctionnalités</p></div>
          <div className="boxes boxes-2">
            {features.map((f) => (
              <article key={f.title} className={`box feature ${f.soon ? 'is-soon' : ''}`}>
                <h3>{f.title}{f.soon && <span className="tag">bientôt</span>}</h3>
                <p>{f.text}</p>
                <p className="tag-list">{f.tags.map((t) => <span key={t}>{t}</span>)}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="block" id="installer">
          <div className="block-top"><p className="label">Installer</p></div>
          <ol className="steps">
            <li>
              <b>Télécharge</b> le fichier de ton système sur la <a href={RELEASES} target="_blank" rel="noopener noreferrer">page Releases</a>.
              <span className="mono">Windows : Hune.exe</span>
            </li>
            <li>
              <b>Double-clique</b> dessus. Au premier lancement, Windows peut afficher « Windows a protégé votre ordinateur » : <em>Informations complémentaires</em> puis <em>Exécuter quand même</em>.
            </li>
            <li>
              <b>Choisis</b> comment l’ouvrir : en <em>application</em>, dans sa propre fenêtre, ou dans ton <em>navigateur</em>.
            </li>
          </ol>
          <p className="muted small-note">Disponible aussi pour Linux, Raspberry Pi et Mac. Aucune dépendance, aucun compte.</p>
        </section>

        <section className="block" id="securite">
          <div className="block-top"><p className="label">Sécurité</p></div>
          <ul className="rows">
            <li><span className="row-title">Local uniquement</span><span className="row-meta">127.0.0.1</span><p className="row-desc">L’agent n’écoute que ta propre machine : personne sur le réseau ne peut l’interroger.</p></li>
            <li><span className="row-title">Jeton secret</span><span className="row-meta">bearer</span><p className="row-desc">Chaque requête de données exige un jeton aléatoire, généré au premier lancement.</p></li>
            <li><span className="row-title">Mot de passe à distance</span><span className="row-meta">bcrypt · https</span><p className="row-desc">Ouvert depuis le réseau, l’outil exige un mot de passe, en HTTPS, et bloque l’adresse après 5 essais ratés.</p></li>
            <li><span className="row-title">Anti DNS rebinding</span><span className="row-meta">host check</span><p className="row-desc">Un site piégé ne peut pas se faire passer pour l’agent pour lire tes données.</p></li>
          </ul>
        </section>

        <section className="block" id="feuille-de-route">
          <div className="block-top"><p className="label">Feuille de route</p></div>
          <Roadmap items={roadmap.slice(-4)} />
          <details className="howto">
            <summary>Voir les étapes précédentes</summary>
            <div className="mt"><Roadmap items={roadmap.slice(0, -4)} /></div>
          </details>
        </section>

        <section className="block cta">
          <div className="block-top"><p className="label">Essayer</p></div>
          <h2>Envie de voir à quoi ça ressemble ?</h2>
          <div className="hero-actions">
            <a className="button button-lg button-primary" href="#/overview">Ouvrir la démo →</a>
            <a className="button button-lg" href={RELEASES} target="_blank" rel="noopener noreferrer">Télécharger l’app</a>
          </div>
        </section>
      </div>
    </>
  )
}
