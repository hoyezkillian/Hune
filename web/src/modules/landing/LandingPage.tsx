// Page d'accueil publique (khoyez.me/Hune) : présente l'outil et propose
// de tester la démo dans le navigateur ou de télécharger l'application.
import { AsciiHorizon } from './AsciiHorizon'

const RELEASES = 'https://github.com/hoyezkillian/Hune/releases/latest'
const REPO = 'https://github.com/hoyezkillian/Hune'

const features: { title: string; text: string; tags: string[]; soon?: boolean }[] = [
  { title: 'HUNE Security', text: 'Connexions SSH, échecs de connexion, scans de ports, IP suspectes : l’historique des événements de tes machines.', tags: ['ssh', 'fail2ban', 'alertes'] },
  { title: 'HUNE Network', text: 'CPU, RAM, disques, programmes gourmands, sauvegardes .zip planifiées et alertes de surcharge, en direct.', tags: ['cpu', 'ram', 'sauvegardes', 'alertes'] },
  { title: 'Mon PC', text: 'Ton PC rame ou il est plein ? Hune t’explique pourquoi en français simple, propose le bouton qui règle le problème et nettoie ce que tu choisis.', tags: ['nettoyage', 'lenteur', 'grand public'] },
  { title: 'HUNE Studio', text: 'Ta chaîne Twitch : live en cours, rediffusions, clips, audience de chaque session, planning et boîte à idées. Connecte ton compte pour changer le titre et la catégorie.', tags: ['twitch', 'planning', 'vod'] },
  { title: 'Mode Live', text: 'Avant le live : OBS prêt, programmes gourmands fermés en un clic, annonce Discord. Pendant : suivi toutes les 5 s. Après : un rapport complet.', tags: ['obs', 'discord', 'rapport'] },
  { title: 'HUNE Gaming', text: 'Bibliothèque Steam, sessions de jeu détectées seules avec FPS, CPU et GPU, objectifs, notes, et tutos écrits par une IA locale trouvée toute seule.', tags: ['steam', 'fps', 'ia'] },
  { title: 'Vue d’ensemble à ta façon', text: 'Choisis tes widgets, range-les et règle leur largeur : score de sécurité, disques, prochain live, semaine de jeu, sauvegardes, raccourcis. Un guide montre par où commencer.', tags: ['widgets', 'personnalisable', 'grand public'] },
  { title: 'Brief du matin', text: 'Chaque matin, un résumé de tous les modules en tête de l’accueil : sécurité, PC, stream et jeux, rédigé par ton IA et envoyé sur Discord si tu veux.', tags: ['résumé', 'ia', 'discord'] },
]

// Captures de la démo (web/public/captures), refaites à chaque grosse version.
const shots = [
  { src: 'captures/overview.jpg', title: 'Vue d’ensemble', text: 'Tes widgets au choix : score de sécurité, disques, alertes, ce qu’il faut traiter.', href: '#/overview' },
  { src: 'captures/security.jpg', title: 'HUNE Security', text: 'Score de risque, force brute, ports exposés, pare-feu et antivirus.', href: '#/security' },
  { src: 'captures/home.jpg', title: 'HUNE Network', text: 'Processeur, mémoire, réseau et disques en direct, sur 5 minutes.', href: '#/home' },
  { src: 'captures/stream.jpg', title: 'HUNE Studio', text: 'Ta chaîne Twitch : audience, rediffusions, planning et idées.', href: '#/stream' },
  { src: 'captures/live.jpg', title: 'Mode Live', text: 'OBS, programmes gourmands, titre du live et annonce Discord.', href: '#/stream' },
  { src: 'captures/gaming.jpg', title: 'HUNE Gaming', text: 'Bibliothèque Steam, sessions de jeu avec FPS, objectifs et tutos.', href: '#/gaming' },
]

const roadmap = [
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
  { when: 'plus tard', title: 'Découpe de VOD', text: 'Repérer et couper les meilleurs moments des lives Twitch.' },
]

export function LandingPage() {
  return (
    <>
      <section className="landing-hero">
        <AsciiHorizon />
        <div className="wrap landing-copy">
          <p className="eyebrow">Open source · auto-hébergé · v0.9.5</p>
          <h1>
            Ta machine,
            <span>sous ton contrôle.</span>
          </h1>
          <p className="lede">
            Un dashboard de cybersécurité et de gestion de serveur, dans un seul fichier, hébergé chez toi.
            Tes données ne quittent jamais ta machine.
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
              <span className="mono">Windows : hune-windows-amd64.exe</span>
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
          <ol className="timeline">
            {roadmap.map((r) => (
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
