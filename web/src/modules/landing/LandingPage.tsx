// Page d'accueil publique (khoyez.me/hune) : présente l'outil et propose
// de tester la démo dans le navigateur ou de télécharger l'application.
import { language } from '../../i18n'
import { AsciiHorizon } from './AsciiHorizon'

const RELEASES = 'https://github.com/hoyezkillian/hune/releases/latest'
const REPO = 'https://github.com/hoyezkillian/hune'

const features: { title: string; text: string; tags: string[]; soon?: boolean }[] = [
  { title: 'Assistant', text: 'Écris ce que tu veux, avec tes mots. Hune le fait, ou te répond. Et il demande ton ok avant de fermer ou supprimer.', tags: ['discussion', 'sans ia', 'ia au choix'] },
  { title: 'Parle à Hune', text: 'Les mains prises ? Dis-le au micro, même en pleine partie. Ta voix est comprise sur ton PC et n’en sort jamais.', tags: ['micro', 'en jeu', 'hors ligne'] },
  { title: 'Rappels', text: '« Rappelle-moi de lancer le live à 20 h » : Hune te prévient à l’heure, même quand tu joues.', tags: ['windows', 'en jeu'] },
  { title: 'HUNE Security', text: 'Un SMS louche ? Une connexion suspecte ? Hune te le dit clairement, et te montre quoi faire.', tags: ['protection', 'arnaques', 'alertes'] },
  { title: 'HUNE Network', text: 'Repère ce qui épuise ton PC, et mets tes dossiers à l’abri, sans y penser. Tu as un serveur Linux ? Vois-le juste à côté.', tags: ['cpu', 'ram', 'sauvegardes', 'serveur'] },
  { title: 'Mon PC', text: 'Ton PC rame ? Découvre pourquoi, avec un bouton pour agir. Et récupère de la place en quelques clics.', tags: ['nettoyage', 'lenteur', 'grand public'] },
  { title: 'Tout ranger', text: 'Quarante onglets, dix applis ouvertes ? Un clic, et ton écran respire. Tout se rouvre quand tu veux.', tags: ['applis', 'onglets', 'windows'] },
  { title: 'Modes', text: 'Jeu, Travail ou Soirée : un clic, et ton PC est prêt. Les bonnes applis s’ouvrent, les autres se ferment.', tags: ['applis', 'un clic', 'windows'] },
  { title: 'Outils', text: 'Vidéo trop lourde pour Discord ? Photo d’iPhone illisible ? PDF à assembler ? Dépose ton fichier, c’est réglé. Sans site plein de pubs.', tags: ['discord', 'conversion', 'pdf'] },
  { title: 'HUNE Studio', text: 'Tes scènes, ton chat et ta chaîne Twitch sur un seul écran. Place et décore ta caméra et ton chat à la souris, affiche tes boss battus et tes morts : tes viewers les voient aussitôt.', tags: ['twitch', 'obs', 'stream deck'] },
  { title: 'Mode Live', text: 'Lance ton live et préviens ta communauté en un clic. À la fin, un rapport te dit comment ça s’est passé.', tags: ['obs', 'discord', 'rapport'] },
  { title: 'HUNE Gaming', text: 'Trop de jeux, pas d’idée ? Hune choisit avec toi selon ton temps libre, et t’aide quand tu bloques.', tags: ['steam', 'fps', 'ia'] },
  { title: 'Hune par-dessus ton jeu', text: 'Son, chat, caméra et FPS dans une vignette à ton goût, devant ta partie. Tes spectateurs ne la voient pas.', tags: ['overlay', 'fps', 'chat'] },
  { title: 'HUNE Editor', text: 'Transforme tes lives en vidéos : bons moments, sous-titres automatiques, format vertical, envoi sur YouTube et TikTok.', tags: ['montage', 'sous-titres', 'tiktok'] },
  { title: 'Vue d’ensemble à ta façon', text: 'Ton écran, tes règles : glisse les blocs, agrandis-les, change leur couleur et garde seulement ce qui te sert.', tags: ['widgets', 'personnalisable', 'grand public'] },
  { title: 'Alertes sur ton téléphone', text: 'Un souci sur ton PC, un live qui démarre : ton téléphone te prévient, même loin de l’écran.', tags: ['iphone', 'android', 'sans compte'] },
  { title: 'Brief du matin', text: 'Ton PC, tes lives et tes jeux résumés en quelques lignes. Tu sais tout avant la fin du café.', tags: ['résumé', 'ia', 'discord'] },
]

// Captures de la démo (web/public/captures), refaites à chaque grosse version.
const shots = [
  { src: 'captures/overview.jpg', title: 'Vue d’ensemble', text: 'Un coup d’œil, et tu sais tout.', href: '#/overview' },
  { src: 'captures/security.jpg', title: 'HUNE Security', text: 'Les risques repérés, et quoi faire.', href: '#/security' },
  { src: 'captures/home.jpg', title: 'HUNE Network', text: 'Repère ce qui épuise ton PC.', href: '#/home' },
  { src: 'captures/care.jpg', title: 'Mon PC', text: 'Trouve ce qui le ralentit et fais de la place.', href: '#/care' },
  { src: 'captures/modes.jpg', title: 'Modes', text: 'Un clic, et ton PC est prêt.', href: '#/modes' },
  { src: 'captures/live.jpg', title: 'Mode Live', text: 'Tout est vérifié. Tu n’as plus qu’à lancer.', href: '#/stream' },
  { src: 'captures/scenes.jpg', title: 'Scènes OBS', text: 'Pilote tes scènes à la souris, sans quitter Hune.', href: '#/stream' },
  { src: 'captures/editor.jpg', title: 'HUNE Editor', text: 'De ton live à TikTok, sans logiciel de montage.', href: '#/editor' },
  { src: 'captures/gaming.jpg', title: 'HUNE Gaming', text: 'Le bon jeu ce soir, un tuto si tu bloques.', href: '#/gaming' },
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
  { when: 'v0.9.38', title: 'Hune à ton image', text: 'Thèmes de couleur, menu à personnaliser, visite guidée, français ou anglais. Et Tout ranger, Outils et un panneau par-dessus le jeu.', done: true },
  { when: 'v1.0', title: 'La première grande version', text: 'Assistant à qui tout demander, barre du haut, vue d’ensemble réglable bloc par bloc, et chaque page revue une par une.', done: true },
  { when: 'v1.0.1', title: 'Parle, il s’en occupe', text: 'Micro, rappels, PC et serveur côte à côte, vignette en jeu à ton goût, scènes OBS à décorer (chat, contours, défi) et page Réglages réunie.', done: true },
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
            Un PC mieux protégé et bien rangé, des lives lancés en un clic, des vidéos prêtes à publier.
            Une seule appli, sans compte à créer.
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
        <section className="block" id="hune">
          <div className="block-top"><h2 className="label">C’est quoi, Hune ?</h2></div>
          <div className="about">
            <p><b>Hune est un dashboard tout-en-un pour Windows</b> : une application gratuite et open source qui réunit l’entretien de ton PC, sa sécurité, tes jeux, tes lives Twitch et ton montage vidéo.</p>
            <p>Elle t’aide à nettoyer ton PC, à comprendre pourquoi il rame, à reconnaître un SMS d’arnaque, à piloter OBS et à découper tes rediffusions. Elle tourne sur ton ordinateur, sans compte à créer.</p>
            <p>Son nom vient de la marine : la hune est la plateforme en haut du mât, d’où l’on voit tout arriver.</p>
          </div>
        </section>

        <section className="block" id="apercu">
          <div className="block-top"><h2 className="label">Aperçu</h2></div>
          <div className="shots">
            {shots.map((s) => (
              <a key={s.src} className="shot" href={s.href}>
                <img src={language === 'en' ? s.src.replace('captures/', 'captures/en/').replace('.jpg', '.webp') : s.src} alt={`Capture de la page ${s.title} (données de démonstration)`} width={1440} height={900} loading="lazy" />
                <b>{s.title}</b>
                <span>{s.text}</span>
              </a>
            ))}
          </div>
        </section>

        <section className="block" id="fonctionnalites">
          <div className="block-top"><h2 className="label">Fonctionnalités</h2></div>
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
          <div className="block-top"><h2 className="label">Installer</h2></div>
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
          <div className="block-top"><h2 className="label">Sécurité</h2></div>
          <ul className="rows">
            <li><span className="row-title">Local uniquement</span><span className="row-meta">127.0.0.1</span><p className="row-desc">Par défaut, Hune ne répond qu’à ton propre PC : personne d’autre sur le réseau ne peut l’interroger.</p></li>
            <li><span className="row-title">Jeton secret</span><span className="row-meta">bearer</span><p className="row-desc">Chaque requête de données exige un jeton aléatoire, généré au premier lancement.</p></li>
            <li><span className="row-title">Mot de passe à distance</span><span className="row-meta">bcrypt · https</span><p className="row-desc">Ouvert depuis le réseau, l’outil exige un mot de passe, en HTTPS, et bloque l’adresse après 5 essais ratés.</p></li>
            <li><span className="row-title">Anti DNS rebinding</span><span className="row-meta">host check</span><p className="row-desc">Un site piégé ne peut pas se faire passer pour Hune pour lire tes données.</p></li>
          </ul>
        </section>

        <section className="block" id="feuille-de-route">
          <div className="block-top"><h2 className="label">Feuille de route</h2></div>
          <Roadmap items={roadmap.slice(-4)} />
          <details className="howto">
            <summary>Voir les étapes précédentes</summary>
            <div className="mt"><Roadmap items={roadmap.slice(0, -4)} /></div>
          </details>
        </section>

        <section className="block cta">
          <div className="block-top"><p className="label">Essayer</p></div>
          <h2>Essaie Hune maintenant, sans rien installer.</h2>
          <div className="hero-actions">
            <a className="button button-lg button-primary" href="#/overview">Ouvrir la démo →</a>
            <a className="button button-lg" href={RELEASES} target="_blank" rel="noopener noreferrer">Télécharger l’app</a>
          </div>
        </section>
      </div>
    </>
  )
}
