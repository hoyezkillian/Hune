import { describe, expect, it } from 'vitest'
import type { LinkFacts } from '../../core/types'
import { analyze, extract, impersonates, registrable, withAiDoubt } from './scam'
import { englishHonest, englishScams, fakeLinks, honest, honestLinks, scams, tooCautious } from './scamSamples'

const facts = (url: string, over: Partial<LinkFacts> = {}): LinkFacts => ({ url, final: '', domain: '', created: null, blocked: false, missing: false, checked: true, ...over })
const verdict = (t: string) => analyze(t).verdict
const flagged = (t: string) => ['danger', 'warning'].includes(verdict(t))

describe('extract', () => {
  it('finds links with or without http and drops trailing punctuation', () => {
    expect(extract('Va sur https://a.com/x?y=1. Ou www.b.fr, ou suivi-colis.top/ab !').urls).toEqual(['https://a.com/x?y=1', 'http://www.b.fr', 'http://suivi-colis.top/ab'])
  })
  it('does not take a missing space or an e-mail for a site', () => {
    expect(extract('C’est la fin.Merci à toi. Écris à bob@gmail.com')).toEqual({ urls: [], emails: ['bob@gmail.com'] })
  })
  it('accepts any ending when the text is only an address', () => {
    expect(extract('exemple.museum').urls).toEqual(['http://exemple.museum'])
  })
})

describe('impersonates', () => {
  it.each([
    ['paypa1.com', 'PayPal'], ['paypal.com.verif.ru', 'PayPal'], ['rnondialrelay.com', 'Mondial Relay'], ['steamcommunlty.com', 'Steam'],
    ['dlscord.com', 'Discord'], ['ameli-remboursement.fr', 'l’Assurance maladie'], ['раypal.com', 'PayPal'], ['chronoposte.net', 'Chronopost'],
    ['steamgift.top', 'Steam'], ['connexion-orange.com', 'Orange'],
  ])('%s copies %s', (host, name) => expect(impersonates(host)?.brand.name).toBe(name))

  it.each(['twitchtracker.com', 'steamdb.info', 'finance.fr', 'nintendo-switch.fr', 'amelioration.fr', 'orangerie.fr', 'pineapple.com', 'khoyez.me', 'freepik.com', 'top.gg'])(
    '%s is left alone', (host) => expect(impersonates(host)).toBeNull())
})

describe('analyze: scams', () => {
  it.each([
    'Votre colis Chronopost est en attente. Merci de régler 1,99 € de frais : https://chrono-suivi.top/fr',
    'Coucou maman, j’ai cassé mon téléphone, voici mon nouveau numéro, écris-moi sur WhatsApp',
    'ANTAI : dernier rappel avant majoration de votre amende https://antai-amende-gouv.com',
    'https://paypal.com@evil-site.ru/login',
    'hey i accidentally reported your steam account, contact this admin',
    'Free nitro for you! https://dlscord.gift/abc',
    'Votre carte vitale expire. Mettez à jour : https://ameli-renouvellement.info',
    'Achète 3 cartes cadeaux et envoie-moi les codes, je suis en réunion',
  ])('flags: %s', (t) => expect(verdict(t)).toBe('danger'))

  it.each([
    'Paiement de 899 € en cours. Si vous n’êtes pas à l’origine, appelez le 01 23 45 67 89',
    'Donne-moi le code reçu par SMS',
    'Gagne 200 € par jour depuis chez toi, contacte-moi',
  ])('is at least wary of: %s', (t) => expect(flagged(t)).toBe(true))
})

describe('analyze: honest messages', () => {
  it.each([
    'https://www.twitch.tv/keywoz', 'khoyez.me', 'https://impots.gouv.fr/accueil', 'https://github.com/hoyezkillian/hune',
    'Votre colis Chronopost arrive demain. Suivi : https://www.chronopost.fr/tracking?id=3',
    'Votre code est 123456. Ne communiquez jamais ce code de vérification à personne.',
    'Salut, on se voit samedi ? Regarde ce resto : https://www.lafourchette.com',
    'Bonjour maman, je passe demain midi',
    'Votre commande Amazon a été livrée. https://www.amazon.fr/gp/css/order-history',
  ])('stays calm: %s', (t) => expect(flagged(t)).toBe(false))
})

describe('sample messages', () => {
  it.each(scams)('flags: %s', (t) => expect(flagged(t)).toBe(true))
  it.each(fakeLinks)('sees through %s', (t) => expect(flagged(t)).toBe(true))
  it.each([...honest, ...honestLinks])('leaves alone: %s', (t) => expect(flagged(t)).toBe(false))
  it.each(tooCautious)('never calls it a scam: %s', (t) => expect(verdict(t)).not.toBe('danger'))

  it.each(englishScams)('flags in English: %s', (t) => expect(flagged(t)).toBe(true))
  it.each(englishHonest)('leaves alone in English: %s', (t) => expect(flagged(t)).toBe(false))
  it('gives the English examples of the card the right verdict', () => {
    expect(verdict(englishScams[0])).toBe('danger')
    expect(verdict('Hi mum, my phone is broken, this is my new number. Text me quickly on WhatsApp')).toBe('danger')
    expect(verdict('Hey, are you coming to the party tonight?')).toBe('unsure')
  })

  it('never says a message is fine when nothing proves it', () => {
    expect(verdict('Salut, tu viens manger ce soir ?')).toBe('unsure')
    expect(verdict('https://boutique-velo.fr')).toBe('unsure')
    expect(verdict('https://github.com/hoyezkillian')).toBe('calm')
    expect(verdict('https://wa.me/33612345678')).toBe('unsure')
  })
  it('explains a typo with the real address', () => {
    const r = analyze('https://githb.com/hoyezkillian')
    expect(r.verdict).toBe('danger')
    expect(r.signals[0].why).toContain('github.com')
    const old = analyze('https://githb.com', [facts('https://githb.com', { domain: 'githb.com', created: '2012-01-01T00:00:00Z' })])
    expect(old.signals.some((s) => s.text.includes('existe depuis'))).toBe(false)
  })
})

describe('withAiDoubt', () => {
  it('raises an unsure verdict to a warning, never more, and never lowers one', () => {
    const r = withAiDoubt(analyze('Salut, tu viens manger ce soir ?'), 'Demande étrange')
    expect(r.verdict).toBe('warning')
    expect(r.signals[0].why).toContain('Demande étrange')
    const danger = analyze('https://githb.com')
    expect(withAiDoubt(danger, 'x')).toBe(danger)
  })
})

describe('analyze: online facts', () => {
  const url = 'https://bit.ly/abc'
  it('warns that a short link hides its target, then judges the real one', () => {
    expect(analyze(url).signals[0].text).toContain('cache sa vraie destination')
    const r = analyze(url, [facts(url, { final: 'https://paypal-login.top/x', domain: 'paypal-login.top' })])
    expect(r.verdict).toBe('danger')
    expect(r.signals.some((s) => s.text.includes('cache sa vraie'))).toBe(false)
  })
  it('trusts the blocklist, and distrusts brand-new sites', () => {
    const u = 'https://example-boutique.fr'
    const now = Date.parse('2026-12-22T00:00:00Z')
    expect(analyze(u, [facts(u, { blocked: true })]).verdict).toBe('danger')
    expect(analyze(u, [facts(u, { domain: 'example-boutique.fr', created: '2026-12-15T00:00:00Z' })], now).verdict).toBe('warning')
    expect(analyze(u, [facts(u, { domain: 'example-boutique.fr', created: '2016-12-15T00:00:00Z' })], now).verdict).toBe('unsure')
  })
  it('looks through links wrapped by Google', () => {
    expect(verdict('https://www.google.com/url?q=https%3A%2F%2Fpaypa1.com%2F&sa=D')).toBe('danger')
  })
})

it('registrable keeps two-part endings', () => {
  expect(registrable('a.b.exemple.co.uk')).toBe('exemple.co.uk')
  expect(registrable('www.impots.gouv.fr')).toBe('impots.gouv.fr')
})
