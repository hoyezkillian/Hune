// L'apparence de Hune, demandée en une phrase : « mets un fond bleu et rose », « texte plus grand »,
// « cache Gaming du menu », « ajoute l'horloge à l'accueil ». Tout se change à la main dans les Réglages :
// ici on lit la phrase, dans les deux langues, et on rend un changement que looksDo.ts applique.
//
// Règles à garder :
//  - chaque mot de la phrase doit être compris, sinon rien n'est proposé ;
//  - rien n'est supprimé pour de bon : le dernier changement s'annule (« remets comme avant »).
import { addFamily, FAMILIES_MAX, NAME_MAX, placeFamily, placeModule, removeFamily, rowKey, toRows, type Family, type FootId, type MenuIconId, type ModuleId } from '../../core/menu'
import { paletteIds, palettes, type Glow, type PaletteId } from '../../core/palettes'
import { clampWidth, defaultMenu, defaultPrefs, menuWidth, type IconSize, type Prefs } from '../../core/prefs'
import { catalog, defaultBoard, placeWidget, resizeWidget, toggleWidget, type Board, type WidgetId } from '../overview/layout'
import { countChoices, TITLE_MAX, type Tint as BlockTint } from '../overview/blockOptions'
import type { Theme } from '../../components/theme'
import { language, type Language } from '../../i18n'
import type { Ask, Understood } from './asks'
import { tokenize } from './match'
import { BIGGER, forbids, list, OFF, ON, said, SMALLER, tooMuch, words, type Said } from './words'

/** Tout ce qui se voit et se change ici */
export interface Look { prefs: Prefs; theme: Theme; board: Board }
export type LookChange = (now: Look) => Look

const NOW = 'Tout de suite'
const ask = (id: string, title: string, change: LookChange, done: string, icon: Ask['icon'] = 'theme', replaces?: string[]): Ask =>
  ({ id: `ask-look-${id}`, title, sub: NOW, icon, job: { kind: 'look', change, done }, replaces })
const prefs = (patch: Partial<Prefs> | ((p: Prefs) => Partial<Prefs>)): LookChange =>
  (now) => ({ ...now, prefs: { ...now.prefs, ...(typeof patch === 'function' ? patch(now.prefs) : patch) } })
const board = (f: (b: Board) => Partial<Board>): LookChange => (now) => ({ ...now, board: { ...now.board, ...f(now.board) } })

// ── Couleurs ──

interface Color { hex: string; name: string; en: string; words: Set<string>; shade?: Theme }
// Le blanc et le noir ne teintent rien : ils choisissent le thème clair ou sombre.
const colors: Color[] = [
  { hex: '#4da3ff', name: 'bleu', en: 'blue', words: words('bleu bleue bleus bleues azur blue') },
  { hex: '#22d3ee', name: 'turquoise', en: 'turquoise', words: words('turquoise cyan canard teal aqua') },
  { hex: '#3ddc84', name: 'vert', en: 'green', words: words('vert verte verts vertes menthe emeraude green mint emerald') },
  { hex: '#a3e635', name: String.raw`citron vert`, en: 'lime', words: words('lime') },
  { hex: '#facc15', name: 'jaune', en: 'yellow', words: words('jaune jaunes yellow') },
  { hex: '#d4a72c', name: String.raw`doré`, en: 'gold', words: words('dore doree dorees gold golden') },
  { hex: '#ff8a1f', name: 'orange', en: 'orange', words: words('orange oranges abricot') },
  { hex: '#ff6f61', name: 'corail', en: 'coral', words: words('corail saumon coral salmon') },
  { hex: '#ff3b3b', name: 'rouge', en: 'red', words: words('rouge rouges red') },
  { hex: '#9f1239', name: 'bordeaux', en: 'burgundy', words: words('bordeaux burgundy') },
  { hex: '#ff5fa8', name: 'rose', en: 'pink', words: words('rose roses pink') },
  { hex: '#e11dd6', name: 'fuchsia', en: 'magenta', words: words('fuchsia magenta') },
  { hex: '#8b5cf6', name: 'violet', en: 'purple', words: words('violet violette violets violettes pourpre purple') },
  { hex: '#b79cf0', name: 'lavande', en: 'lavender', words: words('lavande lilas mauve lavender lilac') },
  { hex: '#4f46e5', name: 'indigo', en: 'indigo', words: words('indigo') },
  { hex: '#8a5a2b', name: 'marron', en: 'brown', words: words('marron brun brune chocolat brown') },
  { hex: '#d8c3a0', name: 'beige', en: 'beige', words: words('beige creme cream') },
  { hex: '#808080', name: 'gris', en: 'grey', words: words('gris grise argent argente grey gray silver') },
  { hex: '', name: 'noir', en: 'black', words: words('noir noire noirs noires black'), shade: 'dark' },
  { hex: '', name: 'blanc', en: 'white', words: words('blanc blanche blancs blanches white'), shade: 'light' },
]

// Les thèmes de la page Réglages, et d'autres façons de les demander.
const themes: [PaletteId, RegExp][] = [
  ['ocean', /\b(?:ocean|mer|sea|marin)\b/], ['aurora', /\b(?:aurores?(?: boreales?)?|aurora|northern lights)\b/],
  ['dusk', /\b(?:crepuscule|coucher de soleil|coucher du soleil|dusk|sunset)\b/], ['ember', /\b(?:braises?|feu|lave|flammes?|ember|fire|lava)\b/],
  ['forest', /\b(?:foret|nature|jungle|forest)\b/], ['amethyst', /\b(?:amethyste|amethyst)\b/], ['midnight', /\b(?:minuit|midnight)\b/],
  ['sand', /\b(?:sable|plage|desert|sand|beach)\b/], ['hune', /\b(?:hune)\b/],
]
const themeName = (id: PaletteId) => palettes.find((p) => p.id === id)?.label ?? ''

const COLOR = words('couleur couleurs coloris teinte teintes palette theme themes ambiance degrade degrades color colors colour colours gradient background tint')
const BACK = words('fond fonds arriere plan background ecran page pages interface hune appli application app logiciel dashboard site partout everywhere apparence look style')
const VIVID = words('vif vifs vive vives intense intenses flashy fluo neon sature saturees fort forte forts fortes vivid bright stronger bold brighter')
const SOFT = words('discret discrete discretes discrets doux douce douces leger legere legeres pale pales pastel pastels soft softer subtle lighter')
const DARK = words('sombre sombres fonce foncee foncees dark darker nuit night')
const LIGHT = words('clair claire claires clairs light lumineux lumineuse')
const DEFAULT = words('defaut origine depart normal normale normales normaux default original originals reset initial initiale usine')
const RANDOM = words('autre autres hasard aleatoire surprends surprend surprise differente different random another nouveau nouvelle nouvelles nouveaux new sympa sympas cool nice')


function colorsLook(raw: string): Ask | null {
  if (/(?<!\p{L})(?:à jour|a jour|up to date)(?!\p{L})/iu.test(raw)) return null
  const s = said(raw.replace(/#[0-9a-f]{6}\b/gi, ' '))
  const hexes = raw.match(/#[0-9a-f]{6}\b/gi) ?? []
  const wish = !!s.eat(ON)
  s.eat(words('par by'))
  const target = !!s.eat(COLOR)
  if (target) s.eat(words('menu')) // le menu suit les couleurs de Hune
  const back = !!s.eat(BACK)
  // « citron vert », « bleu nuit », « bleu ciel » : une seule couleur.
  const lime = !!s.take(/\bcitron vert\b/)
  const deep = !!s.take(/(?<=\b(?:bleu|blue|navy) )(?:nuit|marine|navy|roi|petrole)\b|\bnavy(?: blue)?\b/)
  const sky = !!s.take(/(?<=\bbleu )(?:ciel|clair)\b|\bsky(?= blue\b)/)
  const order = [...s.rest]
  const picked: (Color & { at: number })[] = []
  for (const c of colors) {
    const word = s.eat(c.words)
    if (word) picked.push({ ...c, name: language === 'en' ? c.en : c.name, at: order.indexOf(word) })
  }
  picked.sort((a, b) => a.at - b.at)
  const theme = target || back ? themes.find(([, re]) => s.take(re))?.[0] : undefined
  const shade: Theme | undefined = s.eat(DARK) || deep ? 'dark' : s.eat(LIGHT) || sky ? 'light' : picked.find((p) => p.shade)?.shade
  const less = !!s.take(/\b(?:moins|less)\b/)
  s.take(/\b(?:plus|more)\b/)
  const vivid = !!s.eat(VIVID), soft = !!s.eat(SOFT)
  const glow: Glow | undefined = less && !vivid && !soft && target ? 'soft' : vivid ? (less ? 'soft' : 'vivid') : soft ? (less ? 'vivid' : 'soft') : undefined
  const reset = !!s.eat(DEFAULT)
  const random = !!s.eat(RANDOM)
  // « sans couleur », « enlève la couleur »
  const none = /(?<!\p{L})(?:enl[èe]ve|retire|supprime|remove|sans|without|no)(?!\p{L})/iu.test(raw)
  if (none) s.eat(words('enleve retire supprime remove sans without no'))
  s.eat(words('mode type of the'))
  if (!s.only()) return null

  const tinted = [...hexes.map((hex) => ({ hex, name: hex })), ...(lime ? [{ hex: '#a3e635', name: language === 'en' ? 'lime' : String.raw`citron vert` }] : []), ...picked.filter((p) => p.hex)]
  const light = shade ? { theme: shade } : {}
  if (tinted.length && !none && (wish || target || back)) {
    const [a, b = a] = tinted
    const names = [...tinted.slice(0, 2), ...picked.filter((p) => p.shade)].map((c) => c.name)
    return ask('colors', `Mettre Hune en ${list(names)}`, (now) => ({ ...now, ...light, prefs: { ...now.prefs, palette: 'custom', tint: [a.hex.toLowerCase(), b.hex.toLowerCase()], glow: glow ?? now.prefs.glow } }), `Couleurs de Hune : ${list(names)}.`, 'theme', ['colors'])
  }
  if (picked.length && !none && (wish || target || back)) { // noir, blanc, ou les deux
    const both = picked.length > 1
    return ask('colors', both ? 'Mettre Hune en noir et blanc' : picked[0].shade === 'dark' ? 'Mettre un fond noir' : 'Mettre un fond blanc',
      (now) => ({ ...now, ...(both ? {} : light), prefs: { ...now.prefs, palette: 'hune' } }), both ? 'Hune est en noir et blanc.' : picked[0].shade === 'dark' ? 'Le fond est noir.' : 'Le fond est blanc.', 'theme', ['colors'])
  }
  if (theme && theme !== 'hune') {
    return ask('colors', `Mettre le thème ${themeName(theme)}`, (now) => ({ ...now, ...light, prefs: { ...now.prefs, palette: theme, glow: glow ?? now.prefs.glow } }), `Thème ${themeName(theme)} en place.`, 'theme', ['colors'])
  }
  if ((reset || (none && !picked.length)) && target) return ask('colors', 'Remettre les couleurs de départ', prefs({ palette: 'hune', glow: defaultPrefs.glow }), 'Hune est en noir et blanc, comme au départ.', 'theme', ['colors'])
  if (random && target) {
    return ask('colors', 'Essayer d’autres couleurs', prefs((p) => {
      const wheel: PaletteId[] = paletteIds.filter((id) => id !== 'custom' && id !== 'hune')
      return { palette: wheel[(wheel.indexOf(p.palette) + 1) % wheel.length] }
    }), 'Voilà d’autres couleurs. Redemande pour voir les suivantes.', 'theme', ['colors'])
  }
  if (shade && (target || wish || back || /\bmode\b/i.test(raw))) {
    return ask('theme', shade === 'dark' ? 'Passer en thème sombre' : 'Passer en thème clair', (now) => ({ ...now, theme: shade }), shade === 'dark' ? 'Hune est en sombre.' : 'Hune est en clair.', 'theme', ['do-theme'])
  }
  if (glow && (target || back)) {
    return ask('glow', glow === 'vivid' ? 'Rendre les couleurs plus vives' : 'Rendre les couleurs plus discrètes', (now) => ({ ...now, prefs: { ...now.prefs, glow, palette: now.prefs.palette === 'hune' && !less ? 'ocean' : now.prefs.palette } }), glow === 'vivid' ? 'Les couleurs sont plus vives.' : 'Les couleurs sont plus discrètes.', 'theme', ['colors'])
  }
  return null
}

// ── Texte, animations, dessins ──

const TEXT = words('texte textes police polices ecriture ecritures lettres lettre caracteres mots text texts font fonts letters words')
const SIZES: Prefs['text'][] = ['small', 'normal', 'large']
const step = <T>(items: readonly T[], now: T, by: 1 | -1) => items[Math.max(0, Math.min(items.length - 1, items.indexOf(now) + by))]

function textLook(raw: string): Ask | null {
  const s = said(raw)
  const zoom = s.take(/\b(dezoome|dezoomer|zoome|zoomer|zoom in|zoom out|ecris|ecrire)\b/)?.[1] ?? ''
  if (!s.eat(TEXT) && !zoom) return null
  s.eat(ON); s.eat(BACK); s.eat(words('taille size menu lire read easier facile'))
  const more = !!s.take(/\b(?:plus|more)\b/)
  const up = !!s.eat(BIGGER), down = !!s.eat(SMALLER), normal = !!s.eat(DEFAULT) || !!s.eat(words('moyen moyenne medium'))
  const verb = /agrandi|grossi|augment|enlarge|increase|rédui|redui|diminu|shrink|reduce|decrease|bigger|smaller|larger/i.test(raw)
  if (!s.only()) return null
  const by = up || zoom === 'zoome' || zoom === 'zoomer' || zoom === 'zoom in' ? 1 : down || zoom.startsWith('dezoom') || zoom === 'zoom out' ? -1 : 0
  if (!by && !normal) return null
  const to = (p: Prefs): Prefs['text'] => (normal && !by ? 'normal' : more || verb || zoom.includes('zoom') ? step(SIZES, p.text, by as 1 | -1) : by > 0 ? 'large' : 'small')
  return ask('text', by > 0 ? 'Agrandir le texte' : by < 0 ? 'Réduire le texte' : 'Remettre le texte en taille normale', prefs((p) => ({ text: to(p) })), by > 0 ? 'Le texte est plus grand.' : by < 0 ? 'Le texte est plus petit.' : 'Le texte est en taille normale.', 'gear', ['do-text', 'do-text-small'])
}

/** Allumé ou éteint ? null : la phrase ne le dit pas. « moins d'animations » les coupe. */
function onOff(s: Said): boolean | null {
  if (s.take(/\b(?:moins|sans|without|less|no|zero)\b/)) { s.eat(ON); return false }
  // « plus d'animations » se comprend dans les deux sens.
  if (s.take(/\b(?:plus|more)\b/)) return null
  if (s.eat(OFF)) { s.eat(ON); return false }
  return s.eat(ON) ? true : null
}

function comfortLook(raw: string): Ask | null {
  const lines: [Set<string>, 'motion' | 'ascii' | 'menuHints' | 'iconFrames', string, string, string, string, Set<string>, string?][] = [
    [words('animation animations mouvement mouvements animated'), 'motion', 'Remettre les animations', 'Couper les animations', 'Les animations sont de retour.', 'Les animations sont coupées.', words('entree fond'), 'do-motion'],
    [words('ascii dessin dessins decor decors illustrations drawing drawings art'), 'ascii', 'Afficher les dessins des pages', 'Cacher les dessins des pages', 'Les dessins sont affichés.', 'Les dessins sont cachés.', words('haut fond pages page top background symboles'), 'do-ascii'],
    [words('explication explications explanation explanations hint hints'), 'menuHints', 'Afficher les explications du menu', 'Cacher les explications du menu', 'Les explications du menu sont affichées.', 'Les explications du menu sont cachées.', words('menu sous under gauche left modules noms'), 'do-hints'],
    [words('cadre cadres contour contours frame frames border borders'), 'iconFrames', 'Afficher le cadre des icônes', 'Enlever le cadre des icônes', 'Les icônes du menu ont leur cadre.', 'Les icônes du menu n’ont plus de cadre.', words('icone icones icon icons menu autour around'), undefined],
  ]
  for (const [noun, key, onTitle, offTitle, onDone, offDone, near, replaced] of lines) {
    const s = said(raw)
    if (!s.eat(noun)) continue
    const frames = key === 'iconFrames' && !s.eat(words('icone icones icon icons'))
    const on = onOff(s)
    s.eat(near); s.eat(BACK)
    if (on === null || frames || !s.only()) continue
    return ask(key.toLowerCase(), on ? onTitle : offTitle, prefs({ [key]: on }), on ? onDone : offDone, 'gear', replaced ? [replaced] : undefined)
  }
  return null
}

// ── Menu de gauche ──

const MENU = words('menu sidebar barre laterale')
const moduleWords: Record<ModuleId, RegExp> = {
  tidy: /\b(?:tout ranger|tidy(?: up)?|clean up)\b/, care: /\b(?:mon pc|my pc)\b/, security: /\b(?:security|securite)\b/, home: /\b(?:network|reseau)\b/, modes: /\bmodes\b/,
  tools: /\b(?:outils|tools)\b/, gaming: /\b(?:gaming|jeux|games)\b/, stream: /\b(?:studio|stream)\b/, editor: /\b(?:editor|editeur|montage)\b/,
}
// Un module sans repère possible dans une phrase courte : « enlève mon pc » voudrait dire autre chose.
const shy: ModuleId[] = ['care', 'modes', 'tools', 'tidy']

/** Le module nommé, avec le nom de Hune ou celui choisi par la personne. */
function moduleIn(s: Said, names: Prefs['names']): ModuleId | null {
  for (const [id, name] of Object.entries(names)) {
    const key = tokenize(name ?? '').join(' ')
    if (key && s.take(new RegExp(`\\b${key}\\b`))) return id as ModuleId
  }
  s.take(/\bhune(?= (?:security|network|studio|gaming|editor))/)
  // Le premier cité : « Gaming au-dessus de Security » déplace Gaming.
  const text = s.rest.join(' ')
  const [first] = (Object.keys(moduleWords) as ModuleId[]).map((id) => ({ id, at: text.search(moduleWords[id]) })).filter((m) => m.at >= 0).sort((a, b) => a.at - b.at)
  if (first) s.take(moduleWords[first.id])
  return first?.id ?? null
}
const familyIn = (s: Said, families: Family[]) => families.find((f) => { const key = tokenize(f.title).join(' '); return key && s.take(new RegExp(`\\b${key}\\b`)) }) ?? null

const FIRST = /\b(?:en premier|en premiere|premier|premiere|tout en haut|en haut|au debut|first|to the top|at the top|top)\b/
const LAST = /\b(?:en dernier|dernier|derniere|tout en bas|en bas|a la fin|last|to the bottom|at the bottom|bottom)\b/
const MOVE = words('deplace deplacer place placer monte monter descends descendre bouge bouger range move put')

const iconWords: Record<MenuIconId, Set<string>> = {
  archive: words('boite carton box'), broom: words('balai broom'), shield: words('bouclier shield'), server: words('serveur server'), bolt: words('eclair bolt lightning'), wrench: words('cle wrench'),
  gamepad: words('manette gamepad controller'), twitch: words('twitch'), scissors: words('ciseaux scissors'), star: words('etoile star'), heart: words('coeur heart'), folder: words('dossier folder'),
  music: words('musique note music'), camera: words('camera'), chat: words('bulle bubble'), rocket: words('fusee rocket'), cup: words('tasse cafe cup coffee mug'), briefcase: words('mallette valise briefcase'),
  lock: words('cadenas lock padlock'), disk: words('disque disk'), home: words('maison house'), moon: words('lune moon'), pencil: words('crayon pencil'), grid: words('carres carreaux grid squares'),
}

function menuLook(raw: string, now: Look): Ask | null {
  const { names, families, hidden } = now.prefs
  const label = (id: ModuleId) => names[id] ?? moduleLabels[id]

  // « renomme Gaming en Mes jeux » : le nouveau nom se prend tel qu'il est écrit.
  const rename = /^\s*(?:renomme[rz]?|appelle|rename|call)\s+(.+?)\s+(?:en|par|to|as|comme)\s+[«"“]?\s*(.+?)\s*[»"”]?\s*$/i.exec(raw)
  if (rename) {
    const s = said(rename[1]), name = rename[2].slice(0, NAME_MAX)
    s.eat(MENU); s.eat(words('module groupe group'))
    const family = familyIn(s, families)
    const id = family ? null : moduleIn(s, names)
    if (!s.only() || (!id && !family)) return null
    return ask('rename', `Renommer « ${family?.title ?? label(id!)} » en « ${name} »`,
      prefs((p) => (id ? { names: { ...p.names, [id]: name } } : { families: p.families.map((f) => (f.id === family!.id ? { ...f, title: name } : f)) })), `C’est renommé « ${name} ».`, 'gear', ['edit-menu'])
  }

  const create = /^\s*(?:cr[ée]{1,2}r?|ajoute|fais|create|add|make)\s+(?:un|une|a)\s+(?:nouveau\s+|new\s+)?(?:groupe|group)\s+(?:(?:appelé|nommé|called|named)\s+)?[«"“]?\s*(.+?)\s*[»"”]?(?:\s+(?:dans|au|in|to)\s+(?:le\s+|the\s+|my\s+)?menu)?\s*$/i.exec(raw)
  if (create && families.length < FAMILIES_MAX) {
    const title = create[1].slice(0, NAME_MAX)
    return ask('group', `Créer le groupe « ${title} » dans le menu`, prefs((p) => ({ families: addFamily(p.families).map((f, i) => (i === p.families.length ? { ...f, title } : f)) })), `Le groupe « ${title} » est dans le menu. Demande-moi d’y mettre un module.`, 'gear', ['edit-menu'])
  }

  const s = said(raw)
  const menu = !!s.eat(MENU)
  s.eat(words('gauche left'))

  // Tout le menu
  if (menu) {
    const all = said(s.rest.join(' '))
    const icons = !!all.eat(words('icone icones icon icons'))
    all.eat(words('taille size espace espacement lignes ligne spacing space between entre largeur width'))
    if (all.eat(DEFAULT)) { all.eat(ON); if (all.only()) return ask('menu', 'Remettre le menu comme au départ', prefs({ ...defaultMenu, menu: true }), 'Le menu est comme au départ.', 'gear', ['edit-menu']) }
    const more = !!all.take(/\b(?:plus|more)\b/)
    const airy = !!all.eat(words('aere aeree aerer air airy spaced espace espacer')), tight = !!all.eat(words('serre serrer compact compacte tight tighter dense'))
    const up = !!all.eat(BIGGER) || !!all.eat(words('large')), down = !!all.eat(SMALLER) || !!all.eat(words('etroit etroite narrow'))
    const open = !!all.eat(words('ouvre ouvrir deplie deplier affiche afficher montre montrer remets remettre open expand show unfold')), fold = !!all.eat(words('enleve enlever retire retirer remove replie replier ferme fermer cache cacher masque masquer reduis reduire collapse close hide fold'))
    all.eat(ON); void more
    if (all.only()) {
      if (icons && (up || down)) return iconsLook(up)
      if (airy || tight) return ask('space', airy ? 'Aérer le menu' : 'Resserrer le menu', prefs({ menuSpace: airy ? 'airy' : 'compact' }), airy ? 'Le menu est plus aéré.' : 'Le menu est plus serré.', 'gear', ['edit-menu'])
      if (fold || (down && /r[ée]dui/i.test(raw))) return ask('menu', 'Réduire le menu de gauche', prefs({ menu: false }), 'Le menu ne montre plus que les icônes.', 'gear', ['do-menu'])
      if (open) return ask('menu', 'Ouvrir le menu de gauche', prefs({ menu: true }), 'Le menu est ouvert en entier.', 'gear', ['do-menu'])
      if (up || down) return ask('width', up ? 'Élargir le menu' : 'Rétrécir le menu', prefs((p) => ({ menu: true, menuWidth: !p.menu && up ? p.menuWidth : clampWidth(p.menuWidth + (up ? 54 : -42)) })), up ? 'Le menu est plus large.' : `Le menu est plus étroit (${menuWidth.min} pixels au moins).`, 'gear', ['do-menu'])
    }
  } else if (said(raw).eat(words('icones icons'))) {
    const only = said(raw)
    only.eat(words('icones icons taille size')); only.take(/\b(?:plus|more)\b/)
    const up = !!only.eat(BIGGER), down = !!only.eat(SMALLER)
    only.eat(ON)
    if (only.only() && (up || down)) return iconsLook(up)
  }

  // Un lien de la barre du haut
  const link = said(raw)
  if (link.eat(words('bouton boutons lien liens button link'))) {
    const foot: FootId | null = link.take(/\b(?:premier lancement|first launch|setup)\b/) ? 'setup' : link.take(/\b(?:theme clair ou sombre|theme|clair|sombre)\b/) ? 'theme' : link.take(/\b(?:accueil|home)\b/) ? 'site' : null
    const on = onOff(link)
    link.eat(words('barre haut top bar'))
    if (foot && on !== null && link.only()) return ask('link', on ? 'Remettre ce bouton dans la barre du haut' : 'Enlever ce bouton de la barre du haut', prefs((p) => ({ footHidden: on ? p.footHidden.filter((f) => f !== foot) : [...new Set([...p.footHidden, foot])] })), on ? 'Le bouton est de retour en haut.' : 'Le bouton est caché. Tu peux le redemander quand tu veux.', 'gear', ['edit-menu'])
  }

  // Un groupe
  const group = !!s.eat(words('groupe group'))
  const inside = group ? familyIn(s, families) : null
  const id = moduleIn(s, names)
  s.eat(words('module modules'))
  if (group && !id && inside && s.eat(OFF) && s.only() && families.length > 1) {
    return ask('group', `Enlever le groupe « ${inside.title} »`, prefs((p) => ({ families: removeFamily(p.families, inside.id) })), 'Le groupe est enlevé. Ses modules sont passés dans celui d’à côté.', 'gear', ['edit-menu'])
  }
  if (group && !id && inside) {
    const first = !!s.take(FIRST), last = !first && !!s.take(LAST)
    s.eat(MOVE); s.eat(ON)
    return (first || last) && s.only() ? ask('group', `Déplacer le groupe « ${inside.title} »`, prefs((p) => ({ families: placeFamily(p.families, inside.id, first ? 0 : p.families.length) })), 'Le groupe a changé de place.', 'gear', ['edit-menu']) : null
  }
  if (!id) return null
  const name = label(id)

  if (inside) {
    s.eat(MOVE); s.eat(ON)
    if (!s.only()) return null
    return ask(`move-${id}`, `Ranger ${name} dans « ${inside.title} »`, prefs((p) => {
      const rest = p.families.map((f) => ({ ...f, modules: f.modules.filter((m) => m !== id) }))
      return { families: rest.map((f) => (f.id === inside.id ? { ...f, modules: [...f.modules, id] } : f)) }
    }), `${name} est dans « ${inside.title} ».`, 'gear', ['edit-menu'])
  }

  // Son icône
  if (s.eat(words('icone icon'))) {
    const icon = (Object.keys(iconWords) as MenuIconId[]).find((i) => s.eat(iconWords[i]))
    s.eat(ON)
    return icon && s.only() ? ask(`icon-${id}`, `Changer l’icône de ${name}`, prefs((p) => ({ moduleIcons: { ...p.moduleIcons, [id]: icon } })), `${name} a sa nouvelle icône.`, 'gear', ['edit-menu']) : null
  }

  // Sa place
  const beside = s.take(/\b(avant|apres|dessous|dessus|sous|before|after|above|below)\b/)?.[1]
  const other = beside ? moduleIn(s, names) : null
  const first = !!s.take(FIRST), last = !first && !!s.take(LAST)
  if ((other && other !== id) || ((first || last) && menu)) {
    s.eat(words('au dessus en de juste')); s.eat(MOVE); s.eat(ON)
    if (!s.only()) return null
    const below = beside === 'apres' || beside === 'dessous' || beside === 'sous' || beside === 'after' || beside === 'below'
    return ask(`move-${id}`, `Déplacer ${name} dans le menu`, prefs((p) => {
      const rows = toRows(p.families).filter((r) => rowKey(r) !== `m:${id}`)
      const at = other ? rows.findIndex((r) => rowKey(r) === `m:${other}`) + (below ? 1 : 0) : first ? 1 : rows.length
      return { families: placeModule(p.families, id, at) }
    }), `${name} a changé de place dans le menu.`, 'gear', ['edit-menu'])
  }

  // Le montrer ou non
  const off = !!s.eat(OFF), on = !off && !!s.eat(ON)
  if (!s.only() || !(off || on)) return null
  // « supprime mes jeux » ne parle pas du menu.
  if (off ? !(menu || (!shy.includes(id) && /\b(?:security|network|gaming|studio|editor)\b/i.test(raw))) : !(menu || hidden.includes(id))) return null
  return ask(`module-${id}`, off ? `Cacher ${name} du menu` : `Remettre ${name} dans le menu`, prefs((p) => ({ hidden: off ? [...new Set([...p.hidden, id])] : p.hidden.filter((m) => m !== id) })),
    off ? `${name} n’est plus dans le menu. Sa page s’ouvre toujours par la recherche.` : `${name} est dans le menu.`, 'gear', ['edit-menu'])
}

const iconsLook = (up: boolean) => ask('icons', up ? 'Agrandir les icônes du menu' : 'Réduire les icônes du menu', prefs((p) => ({ icons: step<IconSize>([12, 16, 20], p.icons, up ? 1 : -1) })), up ? 'Les icônes sont plus grandes.' : 'Les icônes sont plus petites.', 'gear', ['edit-menu'])
/** Noms courts du menu (core/modules.tsx les redonne avec leurs dessins) */
const moduleLabels: Record<ModuleId, string> = { tidy: 'Tout ranger', care: 'Mon PC', security: 'Security', home: 'Network', modes: 'Modes', tools: 'Outils', gaming: 'Gaming', stream: 'Studio', editor: 'Editor' }

// ── Vue d'ensemble ──

const HOME = /\b(?:vue d ensemble|vue ensemble|page d accueil|accueil|tableau de bord|overview|home page|homepage|home screen)\b/
const BLOCK = words('bloc blocs widget widgets carte cartes block blocks card cards')
const blockWords: [WidgetId, RegExp][] = [
  ['clock', /\b(?:horloge|heure|clock)\b/], ['note', /\b(?:pense bete|bloc notes?|memo|sticky note|note)\b/], ['reminders', /\b(?:(?:mes |my )?(?:rappels?|reminders?))\b/], ['links', /\b(?:mes liens|my links|liens|links)\b/], ['brief', /\b(?:brief|resume)(?: (?:du matin|matin))?\b|\bmorning brief\b/],
  ['todo', /\b(?:a traiter|to do|todo)\b/], ['alerts', /\b(?:alertes(?: recentes)?|recent alerts|alerts)\b/], ['risk', /\b(?:score de risque|score|risque|risk score|risk)\b/], ['disks', /\b(?:espace disque|disques?|stockage|disk space|disks?|storage)\b/],
  ['savings', /\b(?:tu as economise|economies|economise|savings)\b/], ['scam', /\b(?:arnaques?|scams?)\b/], ['start', /\b(?:par ou commencer|commencer|where to start|getting started)\b/], ['backups', /\b(?:sauvegardes?|backups?)\b/],
  ['shortcuts', /\b(?:raccourcis|shortcuts)\b/], ['machines', /\b(?:machines?)\b/], ['live', /\b(?:stream|live|studio)\b/], ['gaming', /\b(?:semaine de jeu|temps de jeu|gaming|jeux|games)\b/], ['modes', /\bmodes?\b/], ['tidy', /\b(?:tout ranger|ranger|tidy up|tidy)\b/],
]
/** Des blocs qu'on ne confond avec rien d'autre : « ajoute l'horloge » suffit */
const obvious: WidgetId[] = ['clock', 'note', 'links', 'brief', 'todo', 'risk', 'savings', 'start']
const blockName = (id: WidgetId) => catalog.find((c) => c.id === id)!.name
const ADD = words('ajoute ajouter remets remettre affiche afficher montre montrer mets mettre add show put')
const tintWords: [BlockTint, Set<string>][] = [['blue', colors[0].words], ['violet', words('violet violette purple mauve')], ['pink', words('rose pink')], ['sand', words('sable beige sand')]]
const NUMBERS: Record<string, number> = { deux: 2, trois: 3, quatre: 4, cinq: 5, two: 2, three: 3, four: 4, five: 5 }

function boardLook(raw: string, now: Look): Ask | null {
  const rename = /^\s*(?:renomme[rz]?|appelle|rename|call)\s+(.+?)\s+(?:en|par|to|as|comme)\s+[«"“]?\s*(.+?)\s*[»"”]?\s*$/i.exec(raw)
  const s = said(rename ? rename[1] : raw)
  const here = !!s.take(HOME)
  // « le bloc notes » est un bloc, pas « le bloc » des notes.
  const id = blockWords.find(([w, re]) => (here || obvious.includes(w) || /\b(?:blocs?|widgets?|cartes?|blocks?|cards?)\b/i.test(raw)) && s.take(re))?.[0]
  const block = !!s.eat(BLOCK) || (id === 'note' && /bloc/i.test(raw))
  if (!(here || block || id)) return null
  s.eat(words('dans on dedans'))
  const make = (key: string, title: string, change: (b: Board) => Partial<Board>, done: string) => ask(key, title, board(change), done, 'grid', ['customize'])

  if (!id) {
    const cols = s.take(/\b([2-5]|deux|trois|quatre|cinq|two|three|four|five) (?:colonnes?|columns?)\b/)?.[1]
    if (cols) {
      s.eat(ON)
      const n = NUMBERS[cols] ?? Number(cols)
      return s.only() ? make('cols', `Mettre l’accueil sur ${n} colonnes`, () => ({ cols: n }), `La vue d’ensemble a ${n} colonnes, si l’écran est assez large.`) : null
    }
    const reset = !!s.eat(DEFAULT), airy = !!s.eat(words('aere aeree aerer aeres air airy espace espaces espacer spaced')), tight = !!s.eat(words('serre serree serres serrer compact compacte tight tighter dense'))
    s.take(/\b(?:plus|more)\b/); s.eat(ON); s.eat(words('espace space'))
    if (!s.only()) return null
    if (reset) return make('board', 'Remettre la vue d’ensemble comme au départ', () => defaultBoard(), 'La vue d’ensemble est comme au départ.')
    if (airy || tight) return make('gap', airy ? 'Espacer les blocs de l’accueil' : 'Resserrer les blocs de l’accueil', () => ({ space: airy ? 'airy' : 'tight' }), airy ? 'Les blocs sont plus espacés.' : 'Les blocs sont plus serrés.')
    return null
  }

  const name = now.board.options[id]?.title ?? blockName(id)
  const shown = now.board.widgets.some((w) => w.id === id)
  const add = (b: Board) => (b.widgets.some((w) => w.id === id) ? b.widgets : toggleWidget(b.widgets, id))
  if (rename) {
    const title = rename[2].slice(0, TITLE_MAX)
    return s.only() ? make(`title-${id}`, `Renommer le bloc « ${name} » en « ${title} »`, (b) => ({ options: { ...b.options, [id]: { ...b.options[id], title } } }), `Le bloc s’appelle « ${title} ».`) : null
  }
  // Sa couleur
  for (const [tint, set] of tintWords) {
    if (!s.eat(set)) continue
    s.eat(ON); s.eat(COLOR)
    return s.only() ? make(`tint-${id}`, `Changer la couleur du bloc « ${name} »`, (b) => ({ widgets: add(b), options: { ...b.options, [id]: { ...b.options[id], tint } } }), `Le bloc « ${name} » a sa couleur.`) : null
  }
  // Son nombre de lignes
  const lines = s.take(/\b(3|5|8) (?:lignes?|lines?|elements?|items?)\b/)?.[1]
  if (lines) {
    s.eat(ON)
    const count = countChoices.find((n) => n === Number(lines))
    return s.only() && (id === 'todo' || id === 'alerts') ? make(`count-${id}`, `Montrer ${lines} lignes dans « ${name} »`, (b) => ({ options: { ...b.options, [id]: { ...b.options[id], count } } }), `« ${name} » montre ${lines} lignes.`) : null
  }
  // Sa place et sa taille
  const first = !!s.take(FIRST), last = !first && !!s.take(LAST)
  if (first || last) {
    s.eat(MOVE); s.eat(ON)
    return s.only() ? make(`place-${id}`, `Mettre « ${name} » ${first ? 'en premier' : 'en dernier'}`, (b) => {
      const widgets = add(b)
      return { widgets: placeWidget(widgets, widgets.find((w) => w.id === id)!, first ? 0 : widgets.length) }
    }, `« ${name} » a changé de place sur la vue d’ensemble.`) : null
  }
  s.take(/\b(?:plus|more)\b/)
  const up = !!s.eat(BIGGER) || !!s.eat(words('large wide')), down = !!s.eat(SMALLER)
  if (up || down) {
    s.eat(ON); s.eat(words('taille size'))
    return s.only() ? make(`size-${id}`, up ? `Agrandir le bloc « ${name} »` : `Réduire le bloc « ${name} »`, (b) => {
      const widgets = add(b), w = widgets.find((x) => x.id === id)!
      return { widgets: resizeWidget(widgets, id, { w: w.w + (up ? 1 : -1), h: w.h }) }
    }, up ? `« ${name} » est plus large.` : `« ${name} » est plus petit.`) : null
  }
  const off = !!s.eat(OFF), on = !off && !!s.eat(ADD)
  if (!s.only() || !(off || on)) return null
  if (off) return shown ? make(`block-${id}`, `Enlever « ${name} » de l’accueil`, (b) => ({ widgets: b.widgets.filter((w) => w.id !== id) }), `« ${name} » n’est plus sur la vue d’ensemble. Tu peux le redemander.`) : make(`block-${id}`, `Enlever « ${name} » de l’accueil`, (b) => b, '')
  // « affiche le brief » demande à le lire ; « ajoute », à le garder sous les yeux.
  if (!here && !block && !/\b(?:ajoute|add|remets)/i.test(raw)) return null
  return make(`block-${id}`, `Ajouter « ${name} » à l’accueil`, (b) => ({ widgets: add(b) }), `« ${name} » est sur la vue d’ensemble.`)
}

// ── Tout ensemble ──

const LANGUAGES: [Language, Set<string>][] = [['en', words('anglais english')], ['fr', words('francais french')]]

function languageAsk(raw: string): Understood | null {
  const s = said(raw)
  const found = LANGUAGES.filter(([, set]) => s.eat(set))
  if (found.length !== 1) return null
  const wish = !!s.eat(ON) || !!s.eat(words('langue language parle parler speak'))
  s.eat(ON); s.eat(words('langue language')); s.eat(BACK)
  if (!wish || !s.only()) return null
  const [to] = found[0]
  if (to === language) return { asks: [], note: 'Hune est déjà dans cette langue.' }
  return { asks: [{ id: 'ask-language', title: to === 'en' ? 'Mettre Hune en anglais' : 'Mettre Hune en français', sub: 'Hune se recharge dans cette langue', icon: 'gear', job: { kind: 'language', to }, replaces: ['language'] }] }
}

function resetAsk(raw: string): Ask | null {
  const s = said(raw)
  if (!s.eat(DEFAULT)) return null
  s.eat(ON)
  if (!s.eat(words('affichage apparence display appearance look'))) return null
  return s.only() ? ask('reset', 'Remettre l’affichage de départ', prefs((p) => ({ ...defaultPrefs, families: p.families, names: p.names, moduleIcons: p.moduleIcons, hidden: p.hidden, footHidden: p.footHidden })), 'L’affichage est comme au départ. Ton menu garde son rangement.', 'gear') : null
}

const same = (a: Look, b: Look) => JSON.stringify(a) === JSON.stringify(b)
const undo = /^(?:non )?(?:annule|annuler|annule ca|defais|remets (?:tout )?comme avant|remets (?:comme )?(?:c|ca) etait(?: avant)?|comme avant|reviens en arriere|retour en arriere|undo|undo that|cancel that|go back|put it back|change it back)(?: (?:stp|svp|please))?$/

/** « un fond jaune et un texte plus grand » : un seul verbe pour plusieurs changements. */
function several(raw: string, now: Look): Understood | null {
  const parts = raw.split(/\s*,\s*|\s+(?:et|and)\s+/i).filter(Boolean)
  if (parts.length < 2 || parts.length > 5) return null
  const asks = parts.map((p) => (looksAsk(p, now) ?? looksAsk(String.raw`mets ${p}`, now))?.asks[0])
  const jobs = asks.flatMap((a) => (a?.job.kind === 'look' ? [a.job] : []))
  // Deux couleurs à la suite s'effaceraient l'une l'autre.
  if (jobs.length < parts.length || new Set(asks.map((a) => a!.id)).size < parts.length) return null
  return { asks: [ask('several', list(asks.map((a, i) => (i ? a!.title[0].toLowerCase() + a!.title.slice(1) : a!.title))), (from) => jobs.reduce((look, j) => j.change(look), from), jobs.map((j) => j.done).join(' '))] }
}

/** « change la couleur de fond », sans dire laquelle : on la demande. Et Windows garde son fond d'écran. */
function whichColor(raw: string): Understood | null {
  if (/(?<!\p{L})(?:son|volume|micro|musique|music|sound)(?!\p{L})/iu.test(raw)) return null
  const s = said(raw)
  const wallpaper = !!s.take(/\b(?:fond d ecran|fonds d ecran|wallpaper|desktop background)\b/)
  const wish = !!s.eat(ON), target = !!s.eat(COLOR), back = !!s.take(/\b(?:fond|background)\b/)
  s.eat(BACK); s.eat(words('windows pc ordi ordinateur bureau computer desktop hune'))
  for (const c of colors) s.eat(c.words)
  if (!s.only() || !wish) return null
  if (wallpaper) return { asks: [], note: 'Le fond d’écran de Windows se change dans Windows. Moi, je change les couleurs de Hune : « mets un fond bleu et violet ».' }
  return target || back ? { asks: [], note: 'Quelle couleur ? Par exemple : « mets un fond bleu et violet », « thème océan » ou « couleurs au hasard ».' } : null
}

/** Ce que la phrase change dans l'allure de Hune, ou null si elle parle d'autre chose. */
export function looksAsk(typed: string, now: Look): Understood | null {
  const raw = tooMuch(typed)
  if (undo.test(tokenize(raw).join(' '))) {
    return { asks: [{ id: 'ask-look-undo', title: 'Remettre comme avant', sub: 'Annule le dernier changement d’affichage', icon: 'theme', job: { kind: 'look-undo' } }] }
  }
  if (/fonds? d['’ ]?[ée]cran|wallpaper/i.test(raw) && !/hune/i.test(raw)) return whichColor(raw)
  const lang = languageAsk(raw)
  if (lang) return lang
  const found = resetAsk(raw) ?? colorsLook(raw) ?? textLook(raw) ?? comfortLook(raw) ?? menuLook(raw, now) ?? boardLook(raw, now)
  if (!found) return forbids(raw) ? null : several(raw, now) ?? whichColor(raw)
  if (found.job.kind === 'look' && same(found.job.change(now), now)) return { asks: [], note: 'C’est déjà comme ça.' }
  return { asks: [found] }
}

