import { describe, expect, it } from 'vitest'
import { defaultPrefs } from '../../core/prefs'
import { defaultBoard } from '../overview/layout'
import { looksAsk, type Look } from './looks'

const now: Look = { prefs: { ...defaultPrefs }, theme: 'dark', board: defaultBoard() }
/** Ce que devient Hune, ou null si rien n'est proposé */
function after(q: string, from = now): Look | null {
  const job = looksAsk(q, from)?.asks[0]?.job
  return job?.kind === 'look' ? job.change(from) : null
}
const id = (q: string) => looksAsk(q, now)?.asks[0]?.id ?? null

describe('l’allure de Hune', () => {
  it.each([
    ['met se type de couleur en fond : #4DA3FF', ['#4da3ff', '#4da3ff']],
    ['met se type de couelru en fond : bleu', ['#4da3ff', '#4da3ff']], ['jveux un fond bleu', ['#4da3ff', '#4da3ff']],
    ['mets un fond bleu', ['#4da3ff', '#4da3ff']],
    ['mets du bleu et du rose en fond', ['#4da3ff', '#ff5fa8']],
    ['mets du rose et du bleu en fond', ['#ff5fa8', '#4da3ff']],
    ['change la couleur en violet', ['#8b5cf6', '#8b5cf6']],
    ['je veux Hune en rouge', ['#ff3b3b', '#ff3b3b']],
    ['met une couelur verte en fond stp', ['#3ddc84', '#3ddc84']],
    ['mets un fond citron vert', ['#a3e635', '#a3e635']],
    ['tu peux mettre le fond en orange ?', ['#ff8a1f', '#ff8a1f']],
    ['fond bleu nuit', ['#4da3ff', '#4da3ff']],
    ['set a blue background', ['#4da3ff', '#4da3ff']],
    ['make the background purple and pink', ['#8b5cf6', '#ff5fa8']],
    ['change the color to green', ['#3ddc84', '#3ddc84']],
  ])('« %s »', (q, tint) => {
    const p = after(q)?.prefs
    expect(p?.palette).toBe('custom')
    expect(p?.tint).toEqual(tint)
  })

  it('choisit un thème tout prêt, clair ou sombre, vif ou discret', () => {
    expect(after('mets le thème océan')?.prefs.palette).toBe('ocean')
    expect(after('switch to the forest theme')?.prefs.palette).toBe('forest')
    expect(after('passe en thème clair')?.theme).toBe('light')
    expect(after('mode clair')?.theme).toBe('light')
    expect(after('light mode')?.theme).toBe('light')
    expect(after('mets un fond blanc')?.theme).toBe('light')
    expect(after('mets un fond bleu clair')?.theme).toBe('light')
    expect(after('des couleurs plus vives')?.prefs.glow).toBe('vivid')
    expect(after('mets un fond rose discret')?.prefs.glow).toBe('soft')
    expect(after('change de couleur au hasard')?.prefs.palette).not.toBe('hune')
    expect(looksAsk('thème sombre', now)?.note).toBe('C’est déjà comme ça.')
  })

  it.each([
    ['agrandis le texte', { text: 'large' }], ['écris plus gros', { text: 'large' }], ['texte plus petit', { text: 'small' }], ['bigger text', { text: 'large' }], ['make the text smaller', { text: 'small' }],
    ['coupe les animations', { motion: false }], ['turn off animations', { motion: false }], ['enlève les dessins ascii', { ascii: false }], ['cache les explications du menu', { menuHints: false }],
    ['réduis le menu', { menu: false }], ['replie le menu', { menu: false }], ['collapse the menu', { menu: false }], ['aère le menu', { menuSpace: 'airy' }], ['icônes plus petites', { icons: 16 }],
    ['cache Gaming du menu', { hidden: ['gaming'] }], ['hide Gaming from the menu', { hidden: ['gaming'] }], ['enlève l’éditeur du menu', { hidden: ['editor'] }],
    ['renomme Gaming en Mes jeux', { names: { gaming: 'Mes jeux' } }], ['rename Studio to My Stream', { names: { stream: 'My Stream' } }],
  ])('« %s »', (q, patch) => expect(after(q)?.prefs).toMatchObject(patch))

  it('comprend « trop » à l’endroit', () => {
    for (const q of ['le texte est trop petit', 'c’est trop petit', 'the text is too small']) expect(after(q)?.prefs.text).toBe('large')
    expect(after('le texte est trop grand')?.prefs.text).toBe('small')
    expect(after('c’est trop sombre')?.theme).toBe('light')
    expect(after('le menu est trop serré')?.prefs.menuSpace).toBe('airy')
  })

  it('fait plusieurs changements à la fois, et demande la couleur qui manque', () => {
    const both = after('mets un fond jaune et un texte plus grand')?.prefs
    expect(both).toMatchObject({ palette: 'custom', text: 'large' })
    expect(looksAsk('change la couleur de fond', now)?.note).toMatch(/Quelle couleur/)
    expect(looksAsk('change mon fond d’écran', now)?.note).toMatch(/Windows/)
    expect(looksAsk('mets hune à jour', now)).toBeNull()
  })

  it('range le menu', () => {
    const first = after('mets Studio en premier dans le menu')!.prefs.families
    expect(first[0].modules[0]).toBe('stream')
    expect(after('mets Gaming au-dessus de Security')!.prefs.families[0].modules).toContain('gaming')
    const made = after('crée un groupe Boulot dans le menu')!
    expect(made.prefs.families.at(-1)?.title).toBe('Boulot')
    expect(after('mets Network dans le groupe Boulot', made)!.prefs.families.at(-1)?.modules).toEqual(['home'])
  })

  it('arrange la vue d’ensemble', () => {
    const has = (l: Look | null, w: string) => l?.board.widgets.some((x) => x.id === w)
    expect(has(after('ajoute l’horloge à l’accueil'), 'clock')).toBe(true)
    expect(has(after('add the clock to the home page'), 'clock')).toBe(true)
    expect(has(after('ajoute le bloc rappels à la vue d’ensemble'), 'reminders')).toBe(true)
    const with3 = after('mets l’accueil sur 3 colonnes')!
    expect(with3.board.cols).toBe(3)
    const shown = now.board.widgets[0].id
    expect(shown).toBeTruthy()
    expect(after('mets le bloc pense-bête en premier')?.board.widgets[0].id).toBe('note')
    expect(has(after('enlève le bloc alertes'), 'alerts')).toBeFalsy()
  })

  it('revient en arrière et change de langue', () => {
    expect(id('remets comme avant')).toBe('ask-look-undo')
    expect(id('annule')).toBe('ask-look-undo')
    expect(id('undo that')).toBe('ask-look-undo')
    expect(id('mets Hune en anglais')).toBe('ask-language')
    expect(looksAsk('mets Hune en français', now)?.note).toBeTruthy()
  })

  it.each([
    'mets un fond bleu à ma vidéo', 'ouvre mon image bleue', 'mets du texte sur ma vidéo', 'rouge', 'blue', 'mets la scène pause', 'réduis ma vidéo', 'agrandis ma photo', 'ferme le menu de Steam', 'enlève mon pc', 'cache ma webcam',
    'traduis mon texte en anglais', 'supprime mes jeux', 'mode jeu', 'ajoute une note sur mon jeu', 'mets de la musique', 'monte le son du pc à fond', 'baisse le son', 'coupe le son', 'live en direct', 'mets mes sous-titres en jaune', 'lance hades', 'orange', 'annule mon live de demain',
  ])('« %s » ne change rien', (q) => expect(looksAsk(q, now)).toBeNull())
})
