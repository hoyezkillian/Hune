import { describe, expect, it } from 'vitest'
import { actionCommands, staticCommands, suggestedIds } from './commands'
import { search, tokenize, typos } from './match'

const all = [...staticCommands, ...actionCommands({ dark: true, text: 'normal', menu: true, motion: true, ascii: true, hints: true })]
const first = (q: string) => search(q, all)[0]?.id
const ids = (q: string) => search(q, all).map((c) => c.id)

describe('search', () => {
  it.each([
    ['mon pc rame', 'slow'],
    ['pourquoi mon ordinateur est lent ?', 'slow'],
    ['nettoyer mon pc', 'clean'],
    ['vider la corbeille', 'clean'],
    ['récupérer un fichier supprimé', 'bin'],
    ['je veux sauvegarder mes photos', 'backup-form'],
    ['antivirus', 'protection'],
    ['est-ce que je suis piraté', 'detection'],
    ['place disque', 'disks'],
    ['lancer un live', 'live'],
    ['changer le titre', 'live-title'],
    ['thème clair', 'do-theme'],
    ['écrire plus gros', 'do-text'],
    ['texte plus petit', 'do-text-small'],
    ['réduire le menu', 'do-menu'],
    ['carte graphique', 'hardware'],
    ['tiktok', 'publish'],
    ['connecter twitch', 'twitch-setup'],
    ['réglages', 'settings'],
    ['quoi de neuf', 'news'],
    ['nouveautés de la mise à jour', 'news'],
    ['masquer un module', 'edit-menu'],
    ['renommer un module du menu', 'edit-menu'],
    ['menu trop serré', 'edit-menu'],
    ['temps de jeu', 'sessions'],
    ['montage', 'editor'],
    ['à quoi je joue ce soir', 'tonight'],
    ['jeux en promo', 'deals'],
    ['compresser une vidéo', 'compress'],
    ['vidéo trop lourde pour discord', 'compress'],
    ['convertir heic en jpg', 'convert-image'],
    ['mkv en mp4', 'convert-video'],
    ['fusionner des pdf', 'pdf'],
    ['télécharger une vidéo youtube', 'video-link'],
    ['capture d’écran', 'capture'],
    ['ranger mes téléchargements', 'sort-downloads'],
    ['overlay en jeu', 'panel'],
    ['baisser le son de spotify', 'mixer'],
    ['signaler un bug', 'report'],
    ['j’ai une idée', 'report'],
    ['contacter le créateur', 'report'],
    ['tout ranger', 'tidy'],
    ['trop d’onglets ouverts', 'tidy'],
    ['retrouver mes onglets', 'tidy-back'],
  ])('« %s » mène à %s', (query, id) => expect(first(query)).toBe(id))

  it('tolère les fautes de frappe', () => {
    expect(first('antiviruss')).toBe('protection')
    expect(ids('sauvgarde')).toContain('backups')
    expect(first('regalges')).toBe('settings')
  })

  it('trouve pendant la frappe', () => {
    expect(ids('sauv')).toContain('backups')
    expect(ids('disq')).toContain('disks')
  })

  it('ne renvoie rien pour du vide ou de l’inconnu', () => {
    expect(ids('  ')).toEqual([])
    expect(ids('zzzzqqqq')).toEqual([])
  })

  it('garde un résultat quand un mot de la phrase est inconnu', () => {
    expect(ids('antivirus kaspersky')).toContain('protection')
  })
})

it('ne lance une sauvegarde que si on la nomme', () => {
  const run = { ...staticCommands[0], id: 'run', title: 'Lancer la sauvegarde « Photos »', sub: '', words: 'sauvegarder copie backup demarrer', discreet: true }
  expect(search('sauvegarde', [...all, run])[0].id).not.toBe('run')
  expect(search('sauvegarde photos', [...all, run])[0].id).toBe('run')
})

it('compte les fautes, lettres inversées comprises', () => {
  expect(typos('disque', 'disque')).toBe(0)
  expect(typos('dsique', 'disque')).toBe(1)
  expect(tokenize('L’œil, déjà !')).toEqual(['l', 'oeil', 'deja'])
})

// Garde-fou : si quelqu'un renomme ou retire une carte, la recherche ne doit pas mener dans le vide.
describe('commands', () => {
  const sources = Object.values(import.meta.glob('../**/*.tsx', { query: '?raw', import: 'default', eager: true }) as Record<string, string>).join('\n')
  it('chaque endroit cité existe dans une page', () => {
    for (const a of staticCommands.flatMap((c) => c.anchors ?? [])) expect(sources, a).toMatch(new RegExp(`anchor(=|': ')["']?${a}["']`))
  })
  it('les identifiants sont uniques et les suggestions existent', () => {
    expect(new Set(all.map((c) => c.id)).size).toBe(all.length)
    for (const id of suggestedIds) expect(all.map((c) => c.id)).toContain(id)
  })
})
