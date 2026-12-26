import { describe, expect, it } from 'vitest'
import { readReminder } from './reminders'

const now = new Date(2026, 11, 26, 13, 50) // samedi
const at = (day: number, h: number, m = 0) => new Date(2026, 11, day, h, m)
const LIVE = 'Lancer le live'
const STREAM = 'Start the stream'

describe('créer un rappel en une phrase', () => {
  it.each<[string, string, Date, string?]>([
    ['rappelle-moi de lancer le live à 20 h', LIVE, at(26, 20)],
    ['Rappelle moi de lancer le live a 20h', LIVE, at(26, 20)],
    ['rappelle-moi à 20h30 de lancer le live', LIVE, at(26, 20, 30)],
    ['Rappelle-moi de lancer le live à 20 heures.', LIVE, at(26, 20)],
    ['rappelle-moi de lancer le live à vingt heures', LIVE, at(26, 20)],
    ['peux-tu me rappeler de lancer le live ce soir à 8h ?', LIVE, at(26, 20)],
    ['rappelle-moi ce soir à 20h de lancer le live stp', LIVE, at(26, 20)],
    ['rappelle-moi de lancer le live à 8h du soir', LIVE, at(26, 20)],
    ['rappelle-moi demain matin à 9h d’appeler Léa', 'Appeler Léa', at(27, 9)],
    ['rappelle-moi de manger à 8h', 'Manger', at(27, 8)],
    ['rappelle-moi que je dois partir à 14 h', 'Je dois partir', at(26, 14)],
    ['préviens-moi dans 10 minutes', 'C’est l’heure !', at(26, 14)],
    ['rappelle-moi dans 1h30 de sortir le plat', 'Sortir le plat', at(26, 15, 20)],
    ['rappelle-moi de sortir le plat dans une heure et demie', 'Sortir le plat', at(26, 15, 20)],
    ['rappelle-moi dans une demi-heure de boire', 'Boire', at(26, 14, 20)],
    ['rappelle-moi de boire dans un quart d’heure', 'Boire', at(26, 14, 5)],
    ['rappelle-moi dans 3 jours à 20h de renouveler le domaine', 'Renouveler le domaine', at(29, 20)],
    ['mets un minuteur de 10 minutes', 'C’est l’heure !', at(26, 14)],
    ['mets un rappel à 20h : lancer le live', LIVE, at(26, 20)],
    ['ajoute un rappel pour lancer le live demain à 20h', LIVE, at(27, 20)],
    ['rappelle-moi de lancer le live lundi à 20 h', LIVE, at(28, 20)],
    ['rappelle-moi le 28 décembre à 18h d’appeler le dentiste', 'Appeler le dentiste', at(28, 18)],
    ['rappelle-moi de lancer le live ce soir à minuit', LIVE, at(27, 0)],
    ['rappelle-moi de manger demain midi', 'Manger', at(27, 12)],
    ['rappelle-moi de boire tous les jours à 9h', 'Boire', at(27, 9), 'day'],
    ['rappelle-moi tous les soirs à 8h de lancer le live', LIVE, at(26, 20), 'day'],
    ['rappelle-moi chaque samedi à 20h de lancer le live', LIVE, at(26, 20), 'week'],
    ['rappelle-moi de sortir les poubelles tous les lundis à 19h', 'Sortir les poubelles', at(28, 19), 'week'],
    ['rappelle-moi de regarder le match de 21 h à 20 h 30', 'Regarder le match de 21 h', at(26, 20, 30)],
    ['rappelle-moi de préparer la soirée de demain à 18 h', 'Préparer la soirée de demain', at(26, 18)],
    ['rappelle-moi de ne pas oublier le micro à 20h', 'Ne pas oublier le micro', at(26, 20)],
    ['rappelle-moi de fermer Chrome et lancer OBS à 20h', 'Fermer Chrome et lancer OBS', at(26, 20)],
    ['rappelle-moi dans 2 semaines de payer', 'Payer', new Date(2027, 0, 9, 13, 50)],
    ['rappelle-moi dans 30 secondes de boire', 'Boire', new Date(2026, 11, 26, 13, 50, 30)],
    ['rappelle-moi le 31 à 20h de sortir le champagne', 'Sortir le champagne', at(31, 20)],
    ['rappelle-moi de payer le loyer le 5 à 9h30', 'Payer le loyer', new Date(2027, 0, 5, 9, 30)],
    ['rappelle-moi lundi 4 à 9h de payer', 'Payer', new Date(2027, 0, 4, 9)],
    ['rappelle-moi de regarder le 20h à 19h50', 'Regarder le 20h', at(26, 19, 50)],
    ['minuteur 10 min', 'C’est l’heure !', at(26, 14)],
    ['réveille-moi à 7h', 'C’est l’heure !', at(27, 7)],
    // anglais
    ['remind me in 2 weeks to pay', 'Pay', new Date(2027, 0, 9, 13, 50)],
    ['remind me on the 31st at 8pm to call mom', 'Call mom', at(31, 20)],
    ['wake me up at 7am', 'C’est l’heure !', at(27, 7)],
    ['remind me to start the stream at 8pm', STREAM, at(26, 20)],
    ['Remind me at 8 pm to start the stream', STREAM, at(26, 20)],
    ['remind me to start the stream at 8', STREAM, at(26, 20)],
    ['remind me tomorrow at 8 to start the stream', STREAM, at(27, 8)],
    ['remind me to start the stream tonight at 8:30', STREAM, at(26, 20, 30)],
    ['can you remind me in 10 minutes to stretch?', 'Stretch', at(26, 14)],
    ['remind me to stretch in half an hour', 'Stretch', at(26, 14, 20)],
    ['remind me in an hour to stretch', 'Stretch', at(26, 14, 50)],
    ['set a timer for 10 minutes', 'C’est l’heure !', at(26, 14)],
    ['set a reminder to call mom on monday at 9am', 'Call mom', at(28, 9)],
    ['remind me to stretch every day at 9am', 'Stretch', at(27, 9), 'day'],
    ['remind me every monday at 7pm to take the trash out', 'Take the trash out', at(28, 19), 'week'],
    ['remind me to start the stream at 8pm and close Chrome', 'Start the stream at 8pm and close Chrome', at(26, 20)],
  ])('%s', (q, text, when, repeat = '') => {
    expect(readReminder(q, now)).toEqual({ kind: 'add', text, at: when, repeat })
  })

  it.each([
    ['rappelle-moi demain de lancer le live', 'hour'], ['rappelle-moi de lancer le live ce soir', 'hour'], ['mets un rappel', 'hour'], ['remind me tomorrow to stretch', 'hour'],
    ['mets un rappel pour lancer le live', 'hour'], ['rappelle-moi aujourd’hui à 9h de manger', 'past'],
    ['rappelle-moi de boire toutes les heures', 'often'], ['rappelle-moi tous les mois à 9h de payer', 'often'], ['remind me every weekday at 9am to stretch', 'often'],
    ['mes rappels', 'list'], ['montre-moi mes rappels', 'list'], ['quels sont mes rappels ?', 'list'], ['what are my reminders?', 'list'], ['show my reminders', 'list'],
  ])('%s : %s', (q, kind) => expect(readReminder(q, now)?.kind).toBe(kind))

  it.each([
    'rappelle-moi d’acheter du pain', 'remind me to buy bread', 'préviens-moi quand le live commence', 'préviens-moi si le disque est plein', 'alert me when the stream starts',
    'comment créer un rappel ?', 'how do I set a reminder', 'ne me rappelle pas le live à 20h', 'rappelle Léa à 20h', 'prévois un live demain à 21h', 'mets le brief à 7h', 'lance le live', 'note que je pars à 20h',
    'rappelle-moi de jouer pendant 2 h', 'coupe les notifications', '',
  ])('« %s » n’en crée pas', (q) => expect(readReminder(q, now)).toBeNull())
})

describe('supprimer un rappel', () => {
  const all = { reminders: [{ id: 'a', text: LIVE, at: at(26, 20).toISOString(), repeat: '' as const }, { id: 'b', text: 'Appeler Léa', at: at(27, 9).toISOString(), repeat: 'day' as const }], rung: [] }
  it.each([
    ['supprime le rappel lancer le live', 'a'], ['annule mon rappel de 20h', 'a'], ['annule le rappel de demain', 'b'], ['delete the reminder about Léa', 'b'], ['annule mon prochain rappel', 'a'],
  ])('%s', (q, id) => expect(readReminder(q, now, all)).toMatchObject({ kind: 'remove', id }))
  it.each([['supprime tous mes rappels', 'clear'], ['delete all my reminders', 'clear'], ['supprime le rappel', 'which'], ['supprime le rappel dentiste', 'none']])('%s : %s', (q, kind) => expect(readReminder(q, now, all)?.kind).toBe(kind))
  it('dit quand il n’y en a pas', () => expect(readReminder('supprime mes rappels', now, { reminders: [], rung: [] })?.kind).toBe('none'))
})
