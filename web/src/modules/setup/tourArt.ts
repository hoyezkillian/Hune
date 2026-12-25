// Petites animations de la visite guidée, dessinées en caractères comme les décors des pages.
// Une image = 4 lignes de 30 caractères au plus. La dernière est celle qu'on voit sans animation.
// Le build ne traduit pas les dessins : les mots anglais sont ici, jamais plus longs que l'espace
// prévu, et complétés d'espaces pour que les cadres restent droits.
import { language } from '../../i18n'

const english: [string, string][] = [
  ['Accueil', 'Home'], ['Mon PC', 'My PC'],
  ['mon pc rame', 'pc too slow'], ['mon pc', 'pc too'], ['Je regarde pourquoi', 'Finding out why'],
  ['tu as 1 h', 'you have 1 h'], ['celui-là !', 'this one!'],
  ['place nette', 'all clear'], ['Lancer', 'Start'], ['ton jeu', 'my game'], ['JEU ', 'GAME'], ['jeu ', 'game'], ['jeu', 'game'],
  ['titre', 'title'], ['hors ligne', 'offline'], ['ça démarre', 'starting'], ['EN DIRECT', 'LIVE'],
  ['à l’écran :', 'on screen: '], ['pause', 'break'], ['MDR', 'LOL'], ['un clip !', 'a clip!'],
  ['tout est rangé', 'all tidied up'],
  ['processeur', 'processor'], ['mémoire', 'memory'], ['disque', 'disk'], ['je regarde…', 'looking…'], ['trouvé !', 'found it!'],
  ['VIDÉO', 'VIDEO'], [' Mo', ' MB'], ['prête à être envoyée', 'ready to send'],
  ['Votre colis est bloqué', 'Your parcel is on hold'], ['payez 1,99 € ici', 'pay €1.99 here'], ['▓ ici ', '▓ here'], ['! louche !', '! shady !─'],
  ['comme tu préfères', 'just how you like'],
]
const inEnglish = (line: string) => english.reduce((s, [fr, en]) => s.replaceAll(fr, en.padEnd(fr.length)), line)
const f = (...lines: string[]) => (language === 'en' ? lines.map(inEnglish) : lines).join('\n')

export const menu = [
  f('┌─────────┐  ┌──────────────┐', '│▸ Accueil│  │ ▒▒▒▒▒  ▒▒▒▒▒ │', '│  Mon PC │  │ ▒▒▒▒▒  ▒▒▒▒▒ │', '└─────────┘  └──────────────┘'),
  f('┌─────────┐  ┌──────────────┐', '│  Accueil│  │              │', '│▸ Mon PC │→ │              │', '└─────────┘  └──────────────┘'),
  f('┌─────────┐  ┌──────────────┐', '│  Accueil│  │ Mon PC       │', '│▸ Mon PC │→ │ ▓▓▓▓▓▓▓▓▓▓   │', '└─────────┘  └──────────────┘'),
]

export const ask = [
  f('┌────────────────────────────┐', '│ > _                        │', '└────────────────────────────┘', ''),
  f('┌────────────────────────────┐', '│ > mon pc_                  │', '└────────────────────────────┘', ''),
  f('┌────────────────────────────┐', '│ > mon pc rame_             │', '└────────────────────────────┘', ''),
  f('┌────────────────────────────┐', '│ > mon pc rame              │', '└────────────────────────────┘', '  → Je regarde pourquoi'),
]

export const tonight = [
  f('  ┌─────┐  ┌─────┐  ┌─────┐', '  │  ?  │  │  ?  │  │  ?  │', '  └─────┘  └─────┘  └─────┘', '       tu as 1 h'),
  f('  ┌─────┐  ┌─────┐  ┌─────┐', '  │ ▒▒▒ │  │  ?  │  │  ?  │', '  └─────┘  └─────┘  └─────┘', '       tu as 1 h'),
  f('  ┌─────┐  ┌─────┐  ┌─────┐', '  │  ·  │  │ ▒▒▒ │  │  ?  │', '  └─────┘  └─────┘  └─────┘', '       tu as 1 h'),
  f('  ┌─────┐  ╔═════╗  ┌─────┐', '  │  ·  │  ║ ▶▶▶ ║  │  ·  │', '  └─────┘  ╚═════╝  └─────┘', '          celui-là !'),
]

export const mode = [
  f(' [x] [x] [x] [x]      ┌────┐', '  ░   ░   ░   ░       │jeu │', '                      └────┘', '  [ Lancer ]'),
  f('     [x] [x] [x]      ┌────┐', '      ░   ░   ░       │jeu │', '                      └────┘', '  [▓Lancer▓]'),
  f('             [x]      ┌────┐', '              ░       │jeu │', '                      └────┘', '  [▓Lancer▓]'),
  f('                      ╔════╗', '     place nette  →   ║JEU ║', '                      ╚════╝', '  [ Lancer ]'),
]

export const panel = [
  f('┌────────────────────────────┐', '│  /\\      ton jeu     /\\    │', '│ /  \\____/\\__________/  \\   │', '└────────────────────────────┘'),
  f('┌────────────────────────────┐', '│  /\\      ton jeu    ┌─────┐│', '│ /  \\____/\\_________ │HUNE ││', '└─────────────────────└─────┘┘'),
  f('┌────────────────────────────┐', '│  /\\      ton jeu    ┌─────┐│', '│ /  \\____/\\_________ │♪ ▓▓░││', '└─────────────────────└─────┘┘'),
]

export const live = [
  f('   [ ] titre', '   [ ] jeu', '', '   ○ hors ligne'),
  f('   [x] titre', '   [ ] jeu', '', '   ○ hors ligne'),
  f('   [x] titre', '   [x] jeu', '', '   ◐ ça démarre'),
  f('   [x] titre        ))', '   [x] jeu       ● ))', '                    ))', '   ● EN DIRECT'),
]

export const scenes = [
  f(' ╔══════╗ ┌──────┐ ┌──────┐', ' ║ jeu  ║ │ cam  │ │pause │', ' ╚══════╝ └──────┘ └──────┘', '  à l’écran : jeu'),
  f(' ┌──────┐ ╔══════╗ ┌──────┐', ' │ jeu  │ ║ cam  ║ │pause │', ' └──────┘ ╚══════╝ └──────┘', '  à l’écran : cam'),
  f(' ┌──────┐ ┌──────┐ ╔══════╗', ' │ jeu  │ │ cam  │ ║pause ║', ' └──────┘ └──────┘ ╚══════╝', '  à l’écran : pause'),
]

export const clips = [
  f('  chat', '  ▁▁▂▁▁▁▂▁▁▁▁▂▁▁▁▁▁▂▁▁▁▁', '  ──────────────────────', ''),
  f('  chat         MDR', '  ▁▁▂▁▁▁▂▁▅█▇▅▂▁▁▁▁▂▁▁▁▁', '  ──────────────────────', ''),
  f('  chat         MDR', '  ▁▁▂▁▁▁▂▁▅█▇▅▂▁▁▁▁▂▁▁▁▁', '  ────────[▓▓▓▓]────────', '           un clip !'),
]

export const tidy = [
  f(' ┌───┐┌───┐ ┌───┐', ' │ ▒ ││ ▒ │ │ ▒ │   ┌─────┐', ' └───┘└───┘ └───┘   │     │', '                    └─────┘'),
  f(' ┌───┐', ' │ ▒ │  → → →       ┌─────┐', ' └───┘              │ ▒ ▒ │', '                    └─────┘'),
  f('', '   tout est rangé   ┌─────┐', '                    │▒ ▒ ▒│', '                    └─────┘'),
]

export const slow = [
  f('  processeur  ░░░░░░░░░░', '  mémoire     ░░░░░░░░░░', '  disque      ░░░░░░░░░░', '  je regarde…'),
  f('  processeur  ▓▓░░░░░░░░', '  mémoire     ░░░░░░░░░░', '  disque      ░░░░░░░░░░', '  je regarde…'),
  f('  processeur  ▓▓░░░░░░░░', '  mémoire     ▓▓▓▓▓▓▓▓▓░', '  disque      ░░░░░░░░░░', '  je regarde…'),
  f('  processeur  ▓▓░░░░░░░░', '  mémoire     ▓▓▓▓▓▓▓▓▓░ ←', '  disque      ▓▓▓▓░░░░░░', '  trouvé !'),
]

export const files = [
  f('       ┌──────────┐', '       │  VIDÉO   │', '       │  48 Mo   │', '       └──────────┘'),
  f('         ┌──────┐', '      →  │VIDÉO │  ←', '      →  │31 Mo │  ←', '         └──────┘'),
  f('          ┌────┐', '          │9 Mo│', '          └────┘', '    prête à être envoyée'),
]

export const scam = [
  f('  ┌────────────────────────┐', '  │ Votre colis est bloqué │', '  │ payez 1,99 € ici       │', '  └────────────────────────┘'),
  f('  ┌────────────────────────┐', '  │ Votre colis est bloqué │', '  │ ▓▓▓▓▓▓▓▓▓▓▓▓ ici       │', '  └────────────────────────┘'),
  f('  ┌────────────────────────┐', '  │ Votre colis est bloqué │', '  │ ▓▓▓▓▓▓▓▓▓▓▓▓ ici       │', '  └──────── ! louche ! ────┘'),
]

export const yours = [
  f(' ┌──────────┐ ┌──────────┐', ' │    A     │ │    B     │', ' └──────────┘ └──────────┘', ''),
  f(' ┌──────────┐', ' │    A   ┌─┴────────┐', ' └────────┤    B     │', '          └──────────┘'),
  f(' ┌──────────┐ ┌──────────┐', ' │    B     │ │    A     │', ' └──────────┘ └──────────┘', '   comme tu préfères'),
]

export const ready = [
  f('             │', '             │', '        ▔▔▔▔▔▔▔▔▔▔▔', '             │'),
  f('             │', '       ╲▁▁▁▁▁▁▁▁▁▁▁╱', '             │', '      ~  ~  ~  ~  ~'),
  f('             │', '       ╲▁▁▁▁▁▁▁▁▁▁▁╱', '             │', '    ~  ~  ~  ~  ~  ~  ~'),
]
