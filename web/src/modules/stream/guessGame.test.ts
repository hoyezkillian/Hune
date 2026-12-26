import { describe, expect, it } from 'vitest'
import { guessGame, lookups } from './guessGame'

const list = ['Just Chatting', 'League of Legends', 'Grand Theft Auto V', 'VALORANT', 'Counter-Strike', 'War Thunder', 'Minecraft', 'Fortnite', 'ELDEN RING', 'ELDEN RING NIGHTREIGN', 'Rust', 'Control', 'Music', 'Destiny 2',
  'Call of Duty: Warzone', 'Euro Truck Simulator 2', 'The Last of Us Part I', 'Baldur’s Gate 3', 'Hades', 'Hades II', 'World of Warcraft', 'The Legend of Zelda: Tears of the Kingdom', 'Dead by Daylight', 'Overwatch', 'It Takes Two', 'Once Human'].map((name) => ({ name }))
const guess = (t: string) => guessGame(t, list)?.name

describe('deviner le jeu', () => {
  it.each([
    ['live warthunder', 'War Thunder'], ['Live War Thunder', 'War Thunder'], ['live warthundr ce soir', 'War Thunder'], ['on sort les avions sur wartunder !', 'War Thunder'], ['war thunder', 'War Thunder'],
    ['mine craft avec les potes', 'Minecraft'], ['Soirée valorent', 'VALORANT'], ['LoL ranked', 'League of Legends'], ['live lol', 'League of Legends'], ['GTA RP : premier jour de police', 'Grand Theft Auto V'], ['gta 5', 'Grand Theft Auto V'],
    ['On finit elden ring', 'ELDEN RING'], ['eldenring nightreign à trois', 'ELDEN RING NIGHTREIGN'], ['live rust', 'Rust'], ['RUST', 'Rust'], ['warzone entre potes', 'Call of Duty: Warzone'], ['call of duty warzone', 'Call of Duty: Warzone'],
    ['euro truck, on livre des frites', 'Euro Truck Simulator 2'], ['baldurs gate 3', 'Baldur’s Gate 3'], ['Hades 2 découverte', 'Hades II'], ['hades', 'Hades'], ['live wow', 'World of Warcraft'], ['live cs2', 'Counter-Strike'],
    ['tears of the kingdom', 'The Legend of Zelda: Tears of the Kingdom'], ['pas de minecraft, live fortnite', 'Fortnite'], ['minecraft puis war thunder', 'Minecraft'], ['Discussion et café', 'Just Chatting'], ['Discussion puis minecraft', 'Minecraft'],
    ['live on war thunder with friends', 'War Thunder'], ['First time playing Dead by Daylight', 'Dead by Daylight'], ['it takes two avec ma sœur', 'It Takes Two'],
  ])('%s', (t, name) => expect(guess(t)).toBe(name))

  it.each(['', 'Soirée tranquille', 'On finit Malenia', 'trop drôle lol', 'trop lol ce soir', 'wow quelle soirée', 'je perds le contrôle', 'live chill avec les potes', 'Musique et bonne humeur', 'Destiny 3 un jour ?', 'pas de minecraft ce soir', 'the last soirée', 'la guerre des boutons', 'on est dead', 'once upon a time', 'World record ce soir', 'je suis rouillé, rust never sleeps'])(
    '« %s » ne donne rien', (t) => expect(guess(t)).toBeUndefined())

  it('cherche les mots utiles sur Twitch', () => {
    expect(lookups('live palia ce soir')).toEqual(['palia'])
    expect(lookups('Soirée chill')).toEqual([])
  })
  it('ne prend pas un mot au hasard dans une recherche large', () => {
    const found = [{ name: 'Potes' }, { name: 'Palia' }]
    expect(guessGame('les potes arrivent', found, true)).toBeNull()
    expect(guessGame('live palia ce soir', found, true)?.name).toBe('Palia')
  })
})
