import { describe, expect, it } from 'vitest'
import { readLive, type LiveDetails } from './liveDetails'

const read = (q: string) => readLive(q)?.details

describe('readLive', () => {
  it.each<[string, LiveDetails]>([
    ['prépare mon live', {}],
    ['prépare mon live twitch avec mes scene favoris que j’aurais choisi en avance', { favorites: true }],
    ['prépare mon live avec mes scènes favorites, le titre On finit Malenia et la description Soirée tranquille, venez nombreux', { favorites: true, title: 'On finit Malenia', description: 'Soirée tranquille, venez nombreux' }],
    ['Prépare mon live sur Elden Ring avec le titre "On finit Malenia et on dort" et la description "Pas de spoil !"', { category: 'Elden Ring', title: 'On finit Malenia et on dort', description: 'Pas de spoil !' }],
    ['je veux le titre La scène finale et la descritption Dernier boss a mon live twitch', { title: 'La scène finale', description: 'Dernier boss' }],
    ['prépare mon live : titre = Test ; description = Du calme ; catégorie = Minecraft', { title: 'Test', description: 'Du calme', category: 'Minecraft' }],
    ['prépare mon live avec le titre live warthunder', { title: 'live warthunder' }],
    ['prépare mon live, le titre de mon live est Go', { title: 'Go' }],
    ['prépare mon live twitch, titre du live : live war thunder', { title: 'live war thunder' }],
    ['prépare mon live et commence sur Pause', { scene: 'Pause' }],
    ['prépare mon live avec la scène Ça commence et le titre Go', { scene: 'Ça commence', title: 'Go' }],
    ['prépare mon live et propose-moi des scènes', { suggest: true }],
    ['je vais streamer, on joue à Hades, titre : Une dernière run', { category: 'Hades', title: 'Une dernière run' }],
    ['prépare mon live discussion, catégorie discussion', { category: 'Just Chatting' }],
    ['prépare mon live sur twitch', {}],
    ['change le titre de mon live en Soirée chill et la catégorie en Minecraft', { title: 'Soirée chill', category: 'Minecraft' }],
    ['prepare my stream on Elden Ring with the title We beat Malenia and the description Chill night', { category: 'Elden Ring', title: 'We beat Malenia', description: 'Chill night' }],
    ['prepare my stream on Elden Ring with the title Boss night and my favorite scenes', { favorites: true, title: 'Boss night', category: 'Elden Ring' }],
    ['get my stream ready with my favorite scenes, title: No sleep', { favorites: true, title: 'No sleep' }],
    ['prépare mon live avec le titre Go et propose-moi des scènes', { title: 'Go', suggest: true }],
    ['prepare my stream and suggest some scenes', { suggest: true }],
    ['prépare mon live, n’oublie pas la description Salut', { description: 'Salut' }],
  ])('%s', (q, details) => expect(read(q)).toEqual(details))

  it.each(['ne prépare pas mon live', 'comment préparer mon live', 'prépare une vidéo', 'mets le titre X et la description Y à ma vidéo youtube', 'c’est quoi le titre de mon live ?', 'il fait beau', 'don’t prepare my stream', 'prépare tout sauf mon live'])(
    '« %s » n’est pas une préparation', (q) => expect(readLive(q)).toBeNull())
})
