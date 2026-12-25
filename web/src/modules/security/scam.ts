// Vérificateur d'arnaque : donne un avis sur un lien ou un message collé.
// Tout se passe dans la page (le message n'est envoyé nulle part). Dans l'application, l'agent
// ajoute ce qu'il apprend en ligne sur les liens (LinkFacts, agent/internal/scam).
// Règle de base : on ne dit jamais « c'est sûr », seulement « rien de suspect trouvé ».
import type { LinkFacts } from '../../core/types'
import { englishPlan, englishRules, isEnglish } from './scamEnglish'
import { knownSites } from './scamSites'

/** unsure : aucun indice, mais rien ne prouve non plus que c'est honnête. calm : seulement des liens officiels connus. */
export type Verdict = 'danger' | 'warning' | 'unsure' | 'calm'

export interface Signal {
  level: 'critical' | 'warning' | 'ok'
  text: string
  /** Pourquoi c'est louche, en mots simples */
  why?: string
}

export interface ScamReport {
  verdict: Verdict
  signals: Signal[]
  /** Liens trouvés, à faire vérifier en ligne par l'agent */
  urls: string[]
}

// ── Marques souvent imitées ─────────────────────────────────

interface Brand {
  name: string
  /** Site connu sans fiche détaillée (scamSites.ts) */
  site?: boolean
  /** Mots cherchés dans l'adresse d'un site (sans espace ni accent) */
  words: string[]
  official: string[]
  /** Mot courant ou nom repris par des sites honnêtes : il faut un autre indice (« login », « colis »…) */
  common?: boolean
  /** Comment le message en parle, sans accent. Absent : trop ambigu (« free », « orange »). */
  said?: RegExp
}

/** Hébergeurs où chacun crée son site gratuitement */
const freeHosting = ['web.app', 'firebaseapp.com', 'pages.dev', 'workers.dev', 'netlify.app', 'vercel.app', 'github.io', 'weebly.com', 'wixsite.com', 'blogspot.com', 'webflow.io', 'glitch.me', 'herokuapp.com', 'ngrok.io', 'ngrok-free.app', 'trycloudflare.com', 'r2.dev', 'myshopify.com', 'duckdns.org', '000webhostapp.com']
/** Extensions en deux morceaux : le nom du site est juste avant */
const twoPartTlds = new Set(['co.uk', 'org.uk', 'com.br', 'com.au', 'co.jp', 'com.tr', 'com.cn', 'co.in', 'com.mx', 'co.za', 'gouv.fr', 'asso.fr', ...freeHosting])

const mainBrands: Brand[] = [
  { name: 'La Poste', words: ['laposte', 'colissimo'], official: ['laposte.fr', 'laposte.net', 'laposte.info', 'colissimo.fr'], said: /\b(la ?poste|colissimo)\b/ },
  { name: 'Chronopost', words: ['chronopost'], official: ['chronopost.fr', 'chronopost.com'], said: /\bchronopost\b/ },
  { name: 'Mondial Relay', words: ['mondialrelay'], official: ['mondialrelay.fr', 'mondialrelay.com'], said: /\bmondial ?relay\b/ },
  { name: 'DHL', words: ['dhl'], official: ['dhl.com', 'dhl.fr', 'dhl.de'], common: true, said: /\bdhl\b/ },
  { name: 'UPS', words: ['ups'], official: ['ups.com'], common: true },
  { name: 'DPD', words: ['dpd'], official: ['dpd.fr', 'dpd.com'], common: true, said: /\bdpd\b/ },
  { name: 'Vinted', words: ['vinted'], official: ['vinted.fr', 'vinted.com', 'vinted.be', 'vinted.es'], said: /\bvinted\b/ },
  { name: 'Leboncoin', words: ['leboncoin'], official: ['leboncoin.fr'], said: /\ble ?bon ?coin\b/ },
  { name: 'Amazon', words: ['amazon'], official: ['amazon.fr', 'amazon.com', 'amazon.de', 'amazon.es', 'amazon.it', 'amazon.co.uk', 'amazon.be', 'amazon.nl', 'amazon.ca', 'amzn.to', 'amzn.eu', 'primevideo.com', 'amazonaws.com'], common: true, said: /\bamazon\b/ },
  { name: 'PayPal', words: ['paypal'], official: ['paypal.com', 'paypal.fr', 'paypal.me'], said: /\bpaypal\b/ },
  { name: 'Netflix', words: ['netflix'], official: ['netflix.com'], said: /\bnetflix\b/ },
  { name: 'Spotify', words: ['spotify'], official: ['spotify.com', 'spotify.link'], common: true, said: /\bspotify\b/ },
  { name: 'Apple', words: ['apple', 'icloud'], official: ['apple.com', 'icloud.com'], common: true, said: /\b(apple id|identifiant apple|icloud)\b/ },
  { name: 'Google', words: ['google', 'gmail', 'youtube'], official: ['google.com', 'google.fr', 'gmail.com', 'youtube.com', 'youtu.be', 'goo.gle'], common: true, said: /\b(google|gmail|youtube)\b/ },
  { name: 'Microsoft', words: ['microsoft', 'outlook', 'office365'], official: ['microsoft.com', 'outlook.com', 'live.com', 'office.com', 'xbox.com', 'microsoftonline.com', 'aka.ms'], common: true, said: /\b(microsoft|outlook)\b/ },
  { name: 'Facebook', words: ['facebook', 'instagram', 'whatsapp'], official: ['facebook.com', 'fb.com', 'fb.me', 'instagram.com', 'whatsapp.com', 'wa.me', 'meta.com', 'messenger.com'], common: true, said: /\b(facebook|instagram)\b/ },
  { name: 'Steam', words: ['steamcommunity', 'steampowered', 'steam'], official: ['steamcommunity.com', 'steampowered.com', 's.team', 'steamstatic.com', 'valvesoftware.com'], common: true, said: /\bsteam\b/ },
  { name: 'Discord', words: ['discord'], official: ['discord.com', 'discord.gg', 'discordapp.com', 'discord.gift'], common: true, said: /\bdiscord\b/ },
  { name: 'Twitch', words: ['twitch'], official: ['twitch.tv'], common: true, said: /\btwitch\b/ },
  { name: 'Epic Games', words: ['epicgames', 'fortnite'], official: ['epicgames.com', 'fortnite.com'], common: true, said: /\b(epic games|fortnite)\b/ },
  { name: 'Roblox', words: ['roblox'], official: ['roblox.com'], common: true, said: /\brobl?ox\b/ },
  { name: 'l’Assurance maladie', words: ['ameli', 'cartevitale'], official: ['ameli.fr', 'assurance-maladie.fr', 'sesam-vitale.fr'], common: true, said: /\b(ameli|assurance maladie|carte vitale|cpam)\b/ },
  { name: 'la CAF', words: ['caf'], official: ['caf.fr'], common: true, said: /\b(la caf|allocations familiales)\b/ },
  { name: 'les impôts', words: ['impots', 'dgfip'], official: ['impots.gouv.fr'], common: true, said: /\b(les impots|impots\.gouv|dgfip|direction generale des finances)\b/ },
  { name: 'l’ANTAI (amendes)', words: ['antai', 'amende', 'amendes'], official: ['antai.gouv.fr', 'amendes.gouv.fr'], common: true, said: /\b(antai|amendes?|contraventions?)\b/ },
  { name: 'Mon compte formation', words: ['moncompteformation', 'cpf'], official: ['moncompteformation.gouv.fr'], common: true, said: /\b(cpf|compte formation)\b/ },
  { name: 'FranceConnect', words: ['franceconnect'], official: ['franceconnect.gouv.fr'], said: /\bfrance ?connect\b/ },
  { name: 'Doctolib', words: ['doctolib'], official: ['doctolib.fr', 'doctolib.com', 'doctolib.de'], said: /\bdoctolib\b/ },
  { name: 'Crédit Agricole', words: ['creditagricole'], official: ['credit-agricole.fr', 'credit-agricole.com', 'ca-paris.fr'], said: /\bcredit agricole\b/ },
  { name: 'La Banque Postale', words: ['labanquepostale'], official: ['labanquepostale.fr', 'labanquepostale.com'], said: /\bbanque postale\b/ },
  { name: 'BNP Paribas', words: ['bnpparibas'], official: ['bnpparibas', 'bnpparibas.com', 'bnpparibas.net', 'bnpparibas.fr', 'hellobank.fr'], said: /\bbnp\b/ },
  { name: 'Société Générale', words: ['societegenerale'], official: ['societegenerale.fr', 'societegenerale.com', 'sg.fr'], said: /\bsociete generale\b/ },
  { name: 'Caisse d’Épargne', words: ['caisseepargne', 'caissedepargne'], official: ['caisse-epargne.fr'], said: /\bcaisse d'?epargne\b/ },
  { name: 'Banque Populaire', words: ['banquepopulaire'], official: ['banquepopulaire.fr'], said: /\bbanque populaire\b/ },
  { name: 'Crédit Mutuel', words: ['creditmutuel'], official: ['creditmutuel.fr', 'creditmutuel.com', 'cic.fr'], said: /\bcredit mutuel\b/ },
  { name: 'BoursoBank', words: ['boursobank', 'boursorama'], official: ['boursobank.com', 'boursorama.com', 'boursorama-banque.com'], said: /\bbourso(bank|rama)\b/ },
  { name: 'Revolut', words: ['revolut'], official: ['revolut.com', 'revolut.me'], said: /\brevolut\b/ },
  { name: 'Binance', words: ['binance'], official: ['binance.com'], said: /\bbinance\b/ },
  { name: 'Coinbase', words: ['coinbase'], official: ['coinbase.com'], said: /\bcoinbase\b/ },
  { name: 'MetaMask', words: ['metamask'], official: ['metamask.io'], said: /\bmetamask\b/ },
  { name: 'Orange', words: ['orange'], official: ['orange.fr', 'orange.com'], common: true },
  { name: 'SFR', words: ['sfr'], official: ['sfr.fr', 'sfr.com', 'sfr.net'], common: true, said: /\bsfr\b/ },
  { name: 'Free', words: ['free', 'freemobile'], official: ['free.fr', 'free-mobile.fr'], common: true, said: /\bfree mobile\b/ },
  { name: 'Bouygues Telecom', words: ['bouygues', 'bouyguestelecom'], official: ['bouyguestelecom.fr'], common: true, said: /\bbouygues\b/ },
  { name: 'USPS', words: ['usps'], official: ['usps.com'], common: true, said: /\busps\b/ },
  { name: 'FedEx', words: ['fedex'], official: ['fedex.com'], common: true, said: /\bfedex\b/ },
  { name: 'Royal Mail', words: ['royalmail'], official: ['royalmail.com'], said: /\broyal mail\b/ },
  { name: 'Evri', words: ['evri'], official: ['evri.com'], common: true, said: /\bevri\b/ },
  { name: 'GOV.UK', words: ['hmrc', 'govuk'], official: ['gov.uk'], common: true, said: /\b(hmrc|gov\.uk)\b/ },
  { name: 'IRS', words: ['irs'], official: ['irs.gov'], common: true, said: /\birs\b/ },
  { name: 'E-ZPass', words: ['ezpass', 'ezdrivema'], official: ['e-zpassny.com', 'e-zpassiag.com'], said: /\be-?z ?pass\b/ },
  { name: 'Chase', words: ['chase'], official: ['chase.com'], common: true, said: /\bchase (bank|account|card|online|fraud|alert)|\bchase:/ },
  { name: 'Bank of America', words: ['bankofamerica'], official: ['bankofamerica.com'], said: /\bbank of america\b/ },
  { name: 'Wells Fargo', words: ['wellsfargo'], official: ['wellsfargo.com'], said: /\bwells fargo\b/ },
  { name: 'Barclays', words: ['barclays'], official: ['barclays.co.uk', 'barclays.com'], common: true, said: /\bbarclays\b/ },
  { name: 'HSBC', words: ['hsbc'], official: ['hsbc.com', 'hsbc.co.uk', 'hsbc.fr'], common: true, said: /\bhsbc\b/ },
  { name: 'Lloyds Bank', words: ['lloydsbank'], official: ['lloydsbank.com'], said: /\blloyds\b/ },
  { name: 'EDF', words: ['edf'], official: ['edf.fr', 'edf.com'], common: true, said: /\bedf\b/ },
]

const brands: Brand[] = [
  ...mainBrands,
  ...knownSites.map((official) => ({ name: official[0], words: [...new Set(official.map(siteLabel))].filter((w) => w.length > 2), official, common: true, site: true })),
]

/** « service-public.fr » → « servicepublic » */
function siteLabel(domain: string): string {
  return registrable(domain).split('.')[0].replace(/-/g, '')
}

/** Mots qu'un faux site ajoute au nom d'une marque pour avoir l'air sérieux */
const baitWords = [
  'connexion', 'login', 'signin', 'secur', 'compte', 'account', 'client', 'espace', 'verif', 'update', 'paiement', 'payment',
  'livraison', 'delivery', 'colis', 'suivi', 'tracking', 'support', 'service', 'assistance', 'rembours', 'refund', 'facture', 'reglement',
  'amende', 'gift', 'nitro', 'promo', 'bonus', 'reward', 'claim', 'trade', 'wallet', 'airdrop', 'renouvel', 'vitale', 'infraction', 'gouv', 'offer', 'parcel', 'toll', 'billing', 'unlock', 'alert',
]

/** Liste à garder identique à `shorteners` de agent/internal/scam/scam.go */
const shorteners = new Set(['bit.ly', 'tinyurl.com', 't.co', 'is.gd', 'v.gd', 'ow.ly', 'cutt.ly', 'rebrand.ly', 'rb.gy', 'shorturl.at', 't.ly', 's.id', 'buff.ly', 'urlz.fr', 'lc.cx', 'tiny.cc', 'goo.gl', 'bl.ink', 'shorturl.asia', 'qrco.de', 'did.li', 'urlr.me'])

/** Sites sérieux, mais où n'importe qui peut publier une page */
const openHosts = ['sites.google.com', 'docs.google.com', 'forms.gle', 'drive.google.com', 'storage.googleapis.com', 's3.amazonaws.com']
/** Liens officiels qui mènent à un inconnu : ils ne prouvent rien sur l'expéditeur */
const contactHosts = ['t.me', 'wa.me', 'discord.gg', 'paypal.me', 'revolut.me']

const riskyTlds = new Set(['top', 'xyz', 'icu', 'shop', 'click', 'cyou', 'sbs', 'cfd', 'buzz', 'rest', 'bond', 'monster', 'quest', 'vip', 'win', 'loan', 'zip', 'mov', 'tk', 'ml', 'ga', 'cf', 'gq', 'lol', 'support', 'live', 'online', 'site', 'store', 'fun', 'space', 'club', 'work', 'life', 'info', 'cc', 'ru', 'su', 'pw'])
const knownTlds = new Set([...riskyTlds, 'com', 'fr', 'net', 'org', 'eu', 'io', 'co', 'be', 'ch', 'ca', 'uk', 'app', 'dev', 'gg', 'tv', 'ly', 'gd', 'gl', 'biz', 'pro', 'link', 'page', 'cloud', 'tech', 'gift', 'gouv', 'gov', 'us', 'pl', 'cn', 'in', 'br', 'at', 'cx', 'gy', 'ms'])
const freeMail = new Set(['gmail.com', 'outlook.com', 'outlook.fr', 'hotmail.com', 'hotmail.fr', 'yahoo.com', 'yahoo.fr', 'live.fr', 'laposte.net', 'orange.fr', 'free.fr', 'icloud.com', 'gmx.com', 'gmx.fr', 'proton.me', 'protonmail.com', 'mail.ru', 'aol.com'])

// ── Lecture du message ──────────────────────────────────────

const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
const normalize = (s: string) => plain(s.replace(/[\u200b-\u200f\u2060\ufeff\u00ad]/g, '')).toLowerCase().replace(/[’‘`]/g, "'").replace(/\s+/g, ' ')

/** Retrouve les liens (même sans http) et les adresses e-mail d'un message. */
export function extract(text: string): { urls: string[]; emails: string[] } {
  let rest = text.replace(/[\u200b-\u200f\u2060\ufeff\u00ad]/g, '').replace(/\[\.\]|\(\.\)/g, '.').replace(/\bhxxp/gi, 'http')
  const urls: string[] = []
  const add = (raw: string) => {
    const clean = raw.replace(/[.,;:!?)\]}»"'’*_>]+$/, '')
    const url = /^https?:\/\//i.test(clean) ? clean : `http://${clean}`
    if (URL.canParse(url) && new URL(url).hostname.includes('.') && !urls.includes(url)) urls.push(url)
  }
  rest = rest.replace(/https?:\/\/[^\s<>"«»]+/gi, (m) => (add(m), ' '))
  const emails: string[] = []
  rest = rest.replace(/[\w.+-]+@([\w-]+\.)+[a-z]{2,}/gi, (m) => (emails.push(m.toLowerCase()), ' '))
  rest.replace(/(?<![\w.-])(?:[\p{L}\d](?:[\p{L}\d-]*[\p{L}\d])?\.)+(\p{L}{2,})(?::\d+)?(?:[/?#][^\s<>"«»]*)?/giu, (m, tld: string) => {
    // « fin.Merci » n'est pas un site : sans http, on exige une extension connue ou un chemin,
    // sauf si le message n'est rien d'autre que cette adresse.
    if (/^www\./i.test(m) || knownTlds.has(tld.toLowerCase()) || m.includes('/') || m === text.trim()) add(m)
    return ' '
  })
  return { urls, emails }
}

/** « suivi.colis.exemple.co.uk » → « exemple.co.uk » */
export function registrable(host: string): string {
  const parts = host.split('.')
  return parts.slice(twoPartTlds.has(parts.slice(-2).join('.')) ? -3 : -2).join('.')
}

const under = (host: string, domain: string) => host === domain || host.endsWith(`.${domain}`)

/** À qui appartient ce site, si c'est une adresse officielle connue */
function officialOwner(host: string): string | null {
  if (openHosts.some((h) => under(host, h))) return null
  const brand = brands.find((b) => b.official.some((d) => under(host, d)))
  if (brand) return brand.name
  if (/^google\.(com?\.)?[a-z]{2}$/.test(registrable(host))) return 'Google'
  if (host.endsWith('.gov')) return 'l’administration américaine'
  return under(host, 'gouv.fr') ? 'l’administration française' : null
}

/** Liens emballés par Google, Outlook, Steam… : on regarde la vraie destination. */
function unwrap(url: string): string {
  const u = new URL(url)
  const wrapped = (/(^|\.)google\.[a-z.]+$/.test(u.hostname) && u.pathname === '/url')
    || u.hostname === 'l.facebook.com' || u.hostname === 'l.instagram.com'
    || u.hostname.endsWith('.safelinks.protection.outlook.com')
    || (u.hostname.endsWith('youtube.com') && u.pathname === '/redirect')
    || (u.hostname === 'steamcommunity.com' && u.pathname.startsWith('/linkfilter'))
  const inner = wrapped && (u.searchParams.get('q') ?? u.searchParams.get('url') ?? u.searchParams.get('u'))
  return inner && /^https?:\/\//i.test(inner) && URL.canParse(inner) ? inner : url
}

// Lettres étrangères et chiffres qui ressemblent à une lettre latine : tout est ramené à une même forme.
const lookalike: Record<string, string> = { а: 'a', е: 'e', о: 'o', р: 'p', с: 'c', у: 'y', х: 'x', і: 'i', ѕ: 's', ԁ: 'd', ո: 'n', ν: 'v', ο: 'o', α: 'a', ı: 'i' }
const latin = (s: string) => plain([...s].map((c) => lookalike[c] ?? c).join(''))
const skeleton = (s: string) => latin(s).replace(/rn/g, 'm').replace(/vv/g, 'w').replace(/[i1|]/g, 'l').replace(/0/g, 'o').replace(/3/g, 'e').replace(/4/g, 'a').replace(/5/g, 's')

/** Une lettre oubliée, ajoutée ou changée, ou deux lettres voisines inversées */
function oneSlipApart(a: string, b: string): boolean {
  if (a === b || Math.abs(a.length - b.length) > 1) return false
  let i = 0
  while (i < a.length && a[i] === b[i]) i++
  let j = 0
  while (j < Math.min(a.length, b.length) - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++
  const changed = Math.max(a.length, b.length) - i - j
  return changed <= 1 || (a.length === b.length && changed === 2 && a[i] === b[i + 1] && a[i + 1] === b[i])
}

/** Marques qui sont aussi un mot courant : à une lettre près, on tombe sur trop de sites honnêtes. */
const ordinaryNames = new Set(['amende', 'amendes', 'apple', 'antai', 'battle', 'blizzard', 'boulanger', 'change', 'claude', 'conforama', 'crous', 'crypto', 'france', 'generali', 'impots', 'ionos', 'kick', 'liberation', 'mistral', 'notion', 'opera', 'orange', 'picard', 'proton', 'signal', 'slack', 'ulule', 'wise', 'shein', 'avast'])
/** Vrais mots à une lettre d'une marque */
const realWords = new Set(['finance', 'discard', 'discount', 'switch', 'stream', 'team', 'steak', 'cloud', 'mail', 'email', 'video', 'videos', 'interest', 'patron', 'fortune', 'equipe', 'party', 'dirty', 'darts', 'dart', 'looking', 'cooking', 'hooking', 'kooking', 'tinted', 'printed', 'minted', 'hinted', 'twister', 'letter', 'material', 'maternel', 'engine', 'engin', 'genie', 'ledge', 'ledges', 'lodger', 'canvas', 'figma', 'sigma', 'adore', 'enedis', 'cedex', 'macis', 'crypte', 'corsaire', 'corsaires', 'want', 'quant', 'carrefours', 'infomania', 'revolt', 'abrite', 'telegramme', 'twitchy', 'papal', 'speedtests', 'pinguin', 'coursers', 'titter', 'demy'])

type Fake = { brand: Brand; how: 'name' | 'lookalike' | 'close' | 'ending' }

/** Le site se fait-il passer pour une marque ? `host` : adresse telle qu'écrite, non officielle. */
export function impersonates(host: string): Fake | null {
  const label = latin(registrable(host)).split('.')[0]
  const base = latin(host).replace(/\.[^.]+$/, '')
  const tokens = base.split(/[.-]/).filter(Boolean)
  const rawTokens = host.replace(/\.[^.]+$/, '').split(/[.-]/).filter(Boolean)
  const glued = tokens.join('')
  for (const brand of brands) {
    for (const w of brand.words) {
      if (w.length >= 5 && rawTokens.some((t) => t !== w && skeleton(t) === skeleton(w))) return { brand, how: 'lookalike' }
      if (!brand.common && glued.includes(w)) return { brand, how: 'name' }
      if (brand.common && tokens.some((t) => t === w || (w.length >= 5 && t.startsWith(w)))) {
        const others = glued.replace(w, ' ')
        if (baitWords.some((b) => b !== w && others.includes(b))) return { brand, how: 'name' }
      }
    }
  }
  // Ensuite seulement : un indice plus net sur une autre marque passe avant une simple ressemblance.
  for (const brand of brands) {
    for (const w of brand.words) {
      if (w.length >= 5 && label.replace(/-/g, '') === w) return { brand, how: 'ending' }
      if (w.length < 5 || ordinaryNames.has(w)) continue
      const near = (t: string) => t !== w && !realWords.has(t) && oneSlipApart(t, w)
      // Nom court : seulement si c'est tout le nom du site, sinon on accuserait trop de monde.
      if (near(label.replace(/-/g, '')) || (w.length >= 6 && tokens.some(near))) return { brand, how: 'close' }
    }
  }
  return null
}

// ── Ce que dit le message ───────────────────────────────────

interface Rule { re: RegExp; /** La même arnaque, en anglais */ en?: RegExp; points: number; text: string; why: string; story?: boolean }

const rules: Rule[] = [
  { re: /\b(maman|papa|mamie|papi|mamy|papy)\b.{0,140}\b(nouveau (numero|num|tel|telephone|portable)|change de|casse|cassee|perdu mon|whatsapp|accident|avocat|\d+ euros|virement|(plus|vole) mon (tel|telephone|portable)|(telephone|portable|tel) est (mort|casse|tombe|hs))\b|\b(c'est|c) (ta fille|ton fils|ton enfant|ton petit|moi)\b.{0,140}\b((nouveau|change|plus).{0,20}(numero|num|tel|telephone|portable)|accident|virement|euros)\b/, en: englishRules.family, points: 65, text: 'Un « proche » avec un nouveau numéro ou un problème urgent', why: 'C’est une arnaque très répandue. Appelle ton proche sur son ancien numéro avant de répondre.' },
  { re: /\b(carte|code|coupon|recharge|ticket)s? (cadeaux?|pcs|transcash|neosurf|paysafecard|google play|itunes|steam)\b.{0,80}\b(envoi|envoy|donne|code|photo|achet|achat)|\b(achet|envoi|envoy|paye)\w*.{0,60}\b(cartes? (cadeaux?|google|itunes|steam|apple|amazon)|pcs|transcash|neosurf|paysafecard)\b/, en: englishRules.giftCards, points: 60, text: 'On te demande de payer en cartes cadeaux ou en coupons', why: 'Aucune entreprise ni administration ne fait payer comme ça : l’argent est impossible à récupérer.' },
  { re: /\b(nitro (gratuit|offert)|free nitro|nitro (gift )?for free|(gratuit|offert|free).{0,20}nitro)\b/, points: 45, text: 'Une promesse de Discord Nitro gratuit', why: 'Ces messages servent presque toujours à voler ton compte Discord.' },
  { re: /\b(accident\w*|erreur|mistake).{0,60}(report|signal).{0,60}(steam|discord|account|compte)|\b(report|signal)\w*.{0,60}(steam|discord|account|compte).{0,60}(accident|erreur|mistake)/, points: 60, text: 'Quelqu’un dit avoir signalé ton compte par erreur', why: 'C’est une arnaque connue sur Steam et Discord : le faux « administrateur » veut prendre ton compte.' },
  { re: /\b(vote|voter|votez).{0,40}(for my|pour mon|pour notre|pour ma) (team|equipe|cousin|niece|fille|ami)/, en: englishRules.vote, points: 40, text: 'On te demande de voter pour une équipe ou un proche', why: 'La page de vote demande ensuite de te connecter, et vole ton mot de passe.' },
  { re: /\b(webcam|camera).{0,120}(video|filme|enregistre|record).{0,200}(bitcoin|btc|payer|paie|paye|envoie|pay)|\b(pirate|hacke|hacked).{0,200}(bitcoin|btc)\b/, en: englishRules.blackmail, points: 65, text: 'Une menace de diffuser des images de toi contre de l’argent', why: 'C’est un message envoyé à des milliers de gens. Dans l’immense majorité des cas, la vidéo n’existe pas. Ne paie pas.' },
  { re: /\b(anydesk|teamviewer|rustdesk|ultraviewer)\b/, points: 40, text: 'On te parle d’un logiciel de prise en main à distance', why: 'Avec lui, un inconnu voit ton écran et contrôle ton PC. Ne l’installe jamais à la demande de quelqu’un qui te contacte.' },
  { re: /\b(virus|infecte|infected)\b.{0,120}\b(appel|call|contact|telephone|support)/, en: englishRules.virus, points: 40, text: 'Un faux message de virus qui te dit d’appeler', why: 'Windows et ton antivirus ne te demandent jamais d’appeler un numéro.' },
  { re: /\b(par|chaque|en) (like|likant)|\b(gagn|earn|remuner)\w*.{0,40}\d+ ?(€|euros?|\$|eur).{0,40}(jour|heure|semaine|day|hour)|\b\d+ ?(€|euros?|\$|eur) (par|\/|a|per) ?(jour|day|heure)\b/, en: englishRules.easyMoney, points: 40, text: 'De l’argent facile promis chaque jour', why: 'Les faux emplois finissent par te demander d’avancer de l’argent ou tes papiers.' },
  { re: /\b(doubl|multipli)\w*.{0,40}(crypto|bitcoin|mise|argent|investissement)|\b(rendement|profit|gain)s? (garanti|assure)|\bguaranteed (profit|return)|\bairdrop\b|\bseed phrase\b|\bphrase (de recuperation|secrete)\b/, en: englishRules.crypto, points: 45, text: 'Une promesse de gain en crypto ou en investissement', why: 'Un gain garanti n’existe pas. Ne donne jamais la phrase secrète de ton portefeuille.' },
  { re: /\b(photos?|videos?|images?) (de|sur) (toi|vous)\b|\b(toi|vous) (sur|dans) (cette|la|ce) (video|photo|lien)|\bis this you\b/, en: englishRules.curiosity, points: 30, text: 'On pique ta curiosité avec une photo ou une vidéo de toi', why: 'Le lien mène à une fausse page de connexion. Souvent, le compte de ton ami a été volé : demande-lui autrement.' },
  { re: /\b(si vous n'avez rien demande|si tu n'as rien demande|si vous n'etes pas (a l'origine|l'auteur)|if (this|it) was(n't| not) you|didn't request).{0,80}(cliqu|contact|appel|rappel|lien|ici|click|call)/, en: englishRules.notYou, points: 35, text: '« Si ce n’est pas toi, clique ou appelle »', why: 'La peur d’un piratage te fait réagir vite. Un vrai service te dit plutôt de ne rien faire.' },
  { re: /\b(western union|moneygram|mandat cash)\b|\b(depann\w*|pret(er|e|ez)|avanc(er|e|ez)|envo(yer|ie|yez))\b.{0,40}(\d+ ?(€|euros?)|de l'argent).{0,120}(urgen|rembours|rib|bloque|vole|vite)|\b(bloque|coince|vole).{0,120}(envo(yer|ie|yez)|pret(er|e|ez)) .{0,20}argent/, en: englishRules.urgentMoney, points: 40, text: 'Une demande d’argent en urgence', why: 'Même si ça vient d’un ami, son compte a pu être volé. Appelle-le avant d’envoyer quoi que ce soit.' },
  { re: /\b(gendarmerie|police|interpol|europol|brigade|tribunal|procureur|huissier|commissaire de justice)\b.{0,160}\b(convocation|convoque\w*|infraction|poursuites?|mandat|plainte|saisie|pedo\w*|mineurs?|reglez|payer|payez)\b/, en: englishRules.police, points: 45, text: 'Une fausse police ou une fausse justice', why: 'La police et la justice ne font jamais payer en ligne pour arrêter une plainte, et ne te menacent pas par SMS ou e-mail.' },
  { re: /\b(gratuit\w*|offert\w*|free|gagne\w*)\b.{0,40}\b(skins?|robux|v-?bucks|cle steam|abonnes|followers|bits|gift ?cards?)\b|\b(skins?|robux|v-?bucks|followers|gift ?cards?)\b.{0,40}\b(gratuit\w*|offert\w*|free|giving away)\b/, points: 40, text: 'Des skins, des clés ou de la monnaie de jeu gratuits', why: 'Ces sites demandent ton compte Steam, Discord ou Roblox, puis le volent.' },
  { re: /\b(sponsor|partenariat|collaboration)\w*\b.{0,160}\b(download|telecharg\w*|zip|rar|contract here|contrat ici)\b/, en: englishRules.sponsor, points: 45, text: 'Un faux sponsor qui fait télécharger un fichier', why: 'Les streamers reçoivent souvent ce piège : le « contrat » est un virus qui vole la chaîne. Demande un appel et un PDF.' },
  { re: /\bqr ?code\b.{0,80}\b(recevoir|recuperer|fonds|argent|paiement|payer)\b|\b(scann\w*).{0,60}\b(fonds|argent|paiement)\b/, en: englishRules.qrCode, points: 40, text: 'Un QR code à scanner pour de l’argent', why: 'Un QR code cache un lien. Pour recevoir de l’argent, tu n’as jamais rien à scanner.' },
  { re: /\b(soldat|militaire|veuve|orpheline?|diplomate|general)\b.{0,200}\b(or|argent|fonds|relation|colis|aide)\b/, en: englishRules.stranger, points: 40, text: 'Une histoire touchante d’un inconnu loin de chez toi', why: 'C’est le scénario classique de l’arnaque aux sentiments : la demande d’argent arrive ensuite.' },
  { re: /\b(placez|investissez|misez)\b.{0,60}\b(recuper|recev|touch|gagn)\w*/, points: 45, text: 'Un placement qui rapporte trop', why: 'Un gain rapide et sûr n’existe pas.' },
  { re: /\b(trompe|mauvais)\w* de (numero|destinataire)\b|\bwrong number\b/, points: 25, text: 'Un inconnu qui se trompe de numéro et veut discuter', why: 'C’est souvent le début d’une arnaque aux sentiments ou aux faux placements. Tu peux ne pas répondre.' },
  { re: /\b(paiement|payer|paye|payez|regler|virement|versez|payment|depot|acompte|garantie)\b.{0,60}\b(pcs|transcash|neosurf|paysafecard|bitcoin|crypto|usdt|cartes? cadeaux?|par mandat|western union)\b/, en: englishRules.untraceable, points: 40, text: 'Un paiement impossible à récupérer', why: 'Mandats, coupons et cryptos ne sont pas remboursables. C’est pour ça que les escrocs les demandent.' },
  { re: /\b(transporteur|coursier|livreur)\b.{0,100}\b(lien|paiement|payer|recevoir)\b|\b(votre|ton) annonce\b.{0,160}\b(lien|transporteur|coursier|mandat)\b/, en: englishRules.buyer, points: 40, text: 'Un acheteur ou un livreur qui veut passer par un lien ou un transporteur', why: 'Sur Leboncoin ou Vinted, paie et fais-toi payer seulement dans l’appli. Pour recevoir de l’argent, tu n’as jamais de lien à ouvrir.' },
  { re: /\b(succession|heritage|legue|leguer|defunt|decede|inheritance)\b.{0,160}(\d[\d ]{3,}|million|euros?|€|\$)|\b(don|heritage) de \d[\d ]{4,}/, en: englishRules.inheritance, points: 60, text: 'Un héritage ou un don venu d’un inconnu', why: 'On te demandera d’abord des « frais » à payer. L’argent promis n’existe pas.' },
  { re: /\b(invest|trading|crypto|bitcoin)\w*.{0,100}(par (jour|semaine|mois)|touche[rz]?|garanti|gagne|multipli|benefice|rendement|sans risque)/, en: englishRules.invest, points: 45, text: 'Un placement qui rapporte trop', why: 'Un gain rapide et sûr n’existe pas. Les faux sites montrent de faux bénéfices pour te faire verser plus.' },
  { re: /\b(vous avez|tu as|you have|you've) (ete (tire|selectionne|choisi)|gagne (un|une|le gros|\d)|won|been selected)|\b(heureux|grand|le|la) gagnante?\b|\b(tirage|tiree?) au sort\b|\bvous gagnez\b|\b(cadeau|lot|recompense|prix|carte|bon) .{0,40}(vous|t')( ?)attend|\breclame[rz]? (votre|ton) (prix|cadeau|gain)|\bclaim your (prize|reward|gift)/, en: englishRules.prize, points: 35, text: 'On t’annonce un gain ou un cadeau', why: 'Si tu n’as joué à rien, tu n’as rien gagné.' },
  { re: /\b(operation|paiement|achat|virement|transaction|prelevement|commande|commandee|e-?sim|connexion)s?\b.{0,80}\b(si (ce n'est|ce n'etait|vous n'etes|tu n'es) pas|s'il ne s'agit pas|si (cela|ca) ne vient pas|si vous ne reconnaiss|pas a l'origine|non reconnu|contacte|appele|rappele)/, en: englishRules.unknownPayment, points: 40, text: 'Un paiement inconnu pour te faire appeler ou cliquer', why: 'Un faux conseiller bancaire utilise la peur. Appelle ta banque avec le numéro au dos de ta carte, pas celui du message.', story: true },
  { re: /\b(colis|livraison|livreur|package|parcel|delivery)\b/, points: 8, text: 'Le message parle d’un colis', why: 'Le faux colis est l’arnaque par SMS la plus courante. Vérifie ton suivi depuis le site où tu as acheté.', story: true },
  { re: /\b(frais|taxe|supplement|affranchissement|douane|customs|fee)s?\b.{0,60}\d+([.,]\d+)? ?(€|eur|euros?|\$)|\b(frais de (livraison|port|douane|dossier)).{0,60}(regl|pay)/, en: englishRules.fees, points: 25, text: 'Une petite somme à payer', why: 'Quelques euros paraissent sans danger : le but est de récupérer ton numéro de carte.', story: true },
  { re: /\b(amende|contravention|infraction|antai|stationnement)s?\b/, en: englishRules.fine, points: 12, text: 'Le message parle d’une amende', why: 'Une vraie amende se vérifie et se paie seulement sur amendes.gouv.fr ou antai.gouv.fr.', story: true },
  { re: /\b(carte vitale|ameli|cpam|cpf|compte formation|vignette crit'?air|crit'?air|la caf|dgfip|remboursement|refund)\b/, en: englishRules.publicAid, points: 12, text: 'Le message parle d’une aide, d’un remboursement ou d’une administration', why: 'Connecte-toi toi-même au site officiel : si c’est vrai, tu y trouveras le même message.', story: true },
  { re: /\b(urgent|immediatement|dans les (24|48|12) ?h|sous (24|48|12) ?h|derniers? (rappel|avis|delai)|avant (ce soir|minuit)|au plus vite|des maintenant|immediately|within (24|48) hours|last warning|final notice)/, en: englishRules.pressure, points: 12, text: 'On te met la pression', why: 'Les escrocs veulent que tu agisses avant d’avoir réfléchi.' },
  { re: /\b(0 ?8 ?9[0-9])[ .]?(\d[ .]?){5,6}\b/, points: 20, text: 'Un numéro de téléphone qui coûte cher', why: 'Les numéros en 089 sont surtaxés.' },
]

// La plupart des messages de phishing suivent le même plan, quels que soient les mots :
// « il y a un problème avec TON compte » + « fais ceci » + « clique ici ». On cherche ce plan.
const topic = String.raw`(?:comptes?|cartes?|banques?|paiements?|prelevements?|virements?|abonnements?|mots? de passe|mdp|identifiants?|identite|acces|espaces?|profil|colis|livraisons?|commandes?|envois?|amendes?|factures?|dossiers?|remboursements?|forfaits?|lignes?|messages?|vignettes?|aides?|securipass|certicode|cle digitale|signalements?|domaine|windows|licence|antivirus|contrat|rib|site|photos?|box|internet|services?|mutuelle|loyer|retraite|taxes?|consommation|assurance|declarations?|reservation|candidature|securite|points?|webcam|cv|formation|sante|documents?|videos?|messagerie|boites?|mails?|e-?mails?|stockage|cloud|appareils?|ordinateurs?|pc|telephones?|coordonnees|donnees|informations?|infos?|adresses?|vehicules?|permis|droits?|allocations?|impots?|declaration|portefeuille|wallet|chaine|page|serveur|account|card|payment|password|subscription|parcel|package|order|identity)`
const plan = {
  /** Le message parle de quelque chose qui t'appartient */
  yours: new RegExp(String.raw`\b(?:votre|vos)\b|\b(?:ton|ta|tes|your)\b(?: [\w'-]+){0,3}? ${topic}\b|\b(cher|chere|dear) (client|cliente|utilisateur|abonne|membre|customer|user)|\b(vous avez|vous etes|vous devez|vous disposez|vous beneficiez|tu as) (un|une|encore|ete|droit|recu|\d)`),
  problem: /\b(suspend|suspen[ds]|bloqu|blok|desactiv|restrei|restrict|limite|limitation|expir|resili|anomali|inhabituel|suspect|non autoris|frauduleu|fraude|echou|echec|refus|rejet|impaye|en attente|en souffrance|probleme|souci|incident|incomplet|non reconnu|retourn|incorrect|invalid|erreur|clotur|ferme|interromp|interruption|coupure|avertissement|sinon|ne fonctionne|jamais repondu|pas repondu|trop[- ]percu|illegal|il manque|majoration|majore|derni(er|ere)s? (rappel|avis|relance|chance|jour)|mise en demeure|poursuite|penalit|arriv\w* a (expiration|echeance|terme)|n'a (pu|pas pu|pas ete)|n'est (pas|plus) (passe|protege|a jour|active|conforme|valide)|sera debite|hors[- ]forfait|recalcul|depasse|intrusion|fuite|verrouill|en cours|reste .{0,20}a payer|n'(avons|arrivons) pas|pas ete reglee?|pas pu etre|doi(t|vent) etre|saisie|huissier|compromis|pirat|hack|banni|plein|sature|pas de|valable|perdre|perdu|supprim|manqu|obligatoire|unusual|suspicious|locked|failed|declined|on hold|disabled|unpaid|overdue|une? (nouvelle )?connexion|tentatives?|nouvel appareil)/,
  action: /\b(cliqu|clik|click|appuy|rend(ez|s)[- ](vous|toi)|connect(ez|e)[- ]|identifi(ez|er|e[- ])|authentifi|confirm(ez|er|e (ton|ta|tes))\b|verifi(ez|er|e)\b|accept(ez|er|e)\b|ecout(ez|er|e)\b|valid(ez|er|e)\b|mett(ez|re) a jour|mets a jour|mise a jour|actualis|regularis|regler?z?\b|reglez|regle\b|payez|payer|paye\b|renouvel|renseign|rempli|complet(ez|er|e)\b|fourni|telecharg|repond|rappel(ez|er|le)|contact(ez|er|e)|appel(ez|er|le)|reactiv|debloqu|annul(ez|er|e)\b|sui(vez|vre|s) (le|ce)|activ(ez|er|e)\b|bloquez\b|recuper(ez|er|e)|reclam|choisi(ssez|r|s)|reprogramm|replanifi|consult(ez|er|e)|ouvr(ez|ir|e)|sais(issez|ir|is)|acced(ez|er|e)|remedi|communiqu(ez|er|e)\b|renvoy(ez|er)\b|corrig(ez|er|e)\b|rembourse[rz]\b|entre[rz]\b|transmett(ez|re)|envoyez|donne[rz]\b|ecri(s|vez)[- ]|protege[rz]\b|securis(ez|er|e)\b|ajoutez|profitez|rejoign|install(ez|er)\b|scann(ez|er|e)\b|inscrivez|sign(ez|er)\b|echang(ez|er)\b|finalis(ez|er)\b|planifi(ez|er)\b|tapez|download|enter|en reglant|command(ez|er)\b|fai(tes|re) (votre|appel|la|une)|utilis(ez|er)|evit(ez|er)|verify|update|confirm (your|now)|pay now|log ?in|sign ?in)/,
  /** Pousse vers un lien, même si le lien n'a pas été copié avec le message */
  click: /\b(cliqu|clik|click)\w*|\b(ce|le|un|notre|via|au|du) lien\b|\blien (ci-dessous|suivant|securise)|\bci-dessous\b|\[ ?(lien|link|url) ?\]|\b(ici|suivante?|adresse|sur|here) ?:|\bthis link\b|\blink below\b/,
  details: /\b(informations?|infos|coordonnees|donnees|identite|identifiants?|numero de (la |ta |votre )?carte|rib|iban|cryptogramme|cvv|carte bancaire|cb|piece d'identite|passeport|date de naissance|securite sociale|carte d'identite|formulaire|recovery phrase|card (number|details)|personal (information|details))\b/,
  refund: /\b(rembours\w*|indemnis\w*|trop[- ]percu|credit d'impot|cheque energie|prime|aide exceptionnelle|bon d'achat|compensation|refund)\b/,
  stranger: /\b(cher|chere|dear) (client|cliente|utilisateur|utilisatrice|abonne|abonnee|membre|customer|user|monsieur,? madame)/,
}

// À part : un vrai message de banque dit « ne donnez JAMAIS votre code ».
const secretRule: Rule = {
  re: /\b(donne|envoi|envoy|communiqu|transmet|partag|confirm|renseign|saisi|entre|send|give|share|enter|confirm)\w*\b.{0,50}\b(mot de passe|mdp|code (recu|sms|secret|que (tu|vous|t'as)|de (verification|securite|confirmation))|identifiants?|password|verification code|cryptogramme)\b/,
  points: 45, text: 'On te demande un mot de passe ou un code', why: 'Personne d’honnête ne te le demandera, même ta banque.',
}
const forbids = /\b(ne|n')\s?.{0,60}\b(jamais|aucun|pas)\b|\bjamais\b|\bnever\b|\bdo not\b|\bdon't\b/

// ── Avis final ──────────────────────────────────────────────

const DAY = 86_400_000

export function analyze(text: string, facts: LinkFacts[] = [], now = Date.now()): ScamReport {
  const { urls, emails } = extract(text)
  const message = normalize(text.replace(/https?:\/\/\S+/gi, ' '))
  const found: (Signal & { points: number })[] = []
  const add = (points: number, text: string, why?: string) => {
    if (!found.some((f) => f.text === text)) found.push({ points, level: points >= 40 ? 'critical' : points > 0 ? 'warning' : 'ok', text, why })
  }

  // Le message
  const en = isEnglish(message)
  const says = (part: 'yours' | 'problem' | 'action' | 'click' | 'details' | 'refund') => plan[part].test(message) || (en && englishPlan[part].test(message))
  let story = false
  for (const r of rules) {
    if (!r.re.test(message) && !(en && r.en?.test(message))) continue
    add(r.points, r.text, r.why)
    story ||= !!r.story
  }
  if (message.split(/[.!?\n]/).some((s) => (secretRule.re.test(s) || (en && englishPlan.secret.test(s))) && !forbids.test(s))) add(secretRule.points, secretRule.text, secretRule.why)

  const hosts = urls.map((u) => new URL(facts.find((x) => x.url === u)?.final || unwrap(u)).hostname.replace(/^www\./, ''))
  const allOfficial = hosts.length > 0 && hosts.every((h) => officialOwner(h) !== null && !contactHosts.includes(h))
  // Un message qui ne contient que des liens officiels a le droit de parler d'un paiement refusé.
  const w = allOfficial ? 0.3 : 1
  const saidBrands = brands.filter((b) => b.said?.test(message))
  // « SG Banque : connexion suspecte, vérifiez ici » : la marque suffit, sans « votre ».
  const acts = says('action') || says('click')
  const yours = says('yours') || ((saidBrands.length > 0 || /\bbanque\b/.test(message)) && acts)
  const hasClick = says('click') || (urls.length > 0 && message.trim().length > 12)
  const trouble = yours && says('problem') && acts
  const money = /\brecu (un|une) (virement|transfert|paiement|somme)\b/.test(message)
  const refund = (money || says('refund')) && acts && (yours || hasClick)
  if (trouble) add(35 * w, 'On t’annonce un problème et on te demande d’agir', 'C’est le plan de presque tous les faux messages. Va voir toi-même dans l’appli ou sur le site officiel.')
  const hurry = /\b(sous|dans|avant) (les )?\d+ ?h|\b(urgent|depech\w*|vite|places? limitees?|offre limitee|avant (lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)|dernier (jour|avertissement|rappel)|aujourd'hui|immediate|demain|au plus vite)/.test(message)
    || (en && englishPlan.hurry.test(message))
  const problems = new Set([...message.matchAll(new RegExp(plan.problem, 'g')), ...(en ? message.matchAll(new RegExp(englishPlan.problem, 'g')) : [])].map((m) => m[0].slice(0, 5))).size
  if (yours && !trouble && ((hurry && problems > 0) || problems > 1)) add(28 * w, 'On cherche à t’inquiéter', 'Vérifie toi-même dans l’appli ou sur le site officiel avant de faire quoi que ce soit.')
  // Une entreprise ou une administration qui réclame une somme précise par message
  const company = /\b(vous|votre|vos)\b/.test(message) || saidBrands.length > 0
  const asksMoney = company && /\d ?(€|euros?|eur)\b|\d ?€/.test(message) && /\b(pay(er|ez)|regl(er|ez)|manque|rembourse[rz]|command(er|ez)|majoration|frais|affranchissement)\b/.test(message)
    || (en && yours && englishPlan.asksMoney.test(message))
  if (asksMoney) add(28 * w, 'On te réclame une somme par message', 'Avant de payer, vérifie dans ton espace client ou au numéro que tu connais déjà.')
  if (refund) add(35 * w, 'On te promet de l’argent à récupérer', 'Un vrai remboursement arrive tout seul, sans lien à ouvrir ni carte à donner.')
  const bankDetails = /\b(coordonnees bancaires|rib|iban|cryptogramme|cvv|numero de (la |ta |votre )?carte|card (number|details)|moyens? de paiement)\b/.test(message)
    || (en && englishPlan.bankDetails.test(message))
  if ((yours || bankDetails) && acts && says('details') && !forbids.test(message)) add((bankDetails ? 35 : 25) * w, 'On te demande tes informations personnelles', 'Ne les donne jamais en suivant un lien reçu par message.')
  if (hasClick && (trouble || refund || story)) add(20 * w, 'On te pousse à ouvrir un lien', 'Tape toi-même l’adresse du site officiel, tu verras tout de suite si c’est vrai.')
  if (plan.stranger.test(message) && acts) add(10 * w, 'Le message ne t’appelle pas par ton nom', '« Cher client » permet d’envoyer le même message à des milliers de gens.')
  story ||= trouble || refund

  // Les liens
  let unofficial = 0
  for (const url of urls) {
    const f = facts.find((x) => x.url === url)
    const target = f?.final || unwrap(url)
    const u = new URL(target)
    const host = u.hostname.replace(/^www\./, '').replace(/\.$/, '')
    // new URL() réécrit les lettres étrangères (« xn--… ») : on garde aussi l'adresse telle qu'écrite.
    const written = (/^https?:\/\/(?:[^/?#]*@)?([^/?#:]+)/i.exec(target)?.[1] ?? host).toLowerCase().replace(/^www\./, '')
    const domain = registrable(host)

    if (f?.final) add(0, `Le lien raccourci mène en fait vers ${host}`, 'Hune a regardé où il renvoie, sans ouvrir le site.')
    else if (shorteners.has(host)) add(15, `Le lien ${host} cache sa vraie destination`, 'Un lien raccourci ne dit pas sur quel site tu vas arriver.')

    if (f?.blocked) add(100, `${host} est déjà connu comme dangereux`, 'Il est dans la liste des sites malveillants ou de vol de données de Cloudflare.')
    if (f?.missing) add(10, `${host} n’existe pas ou a été fermé`, 'Les faux sites sont souvent fermés au bout de quelques jours.')

    if (u.username) add(60, `L’adresse triche : elle mène à ${host}`, 'Ce qui est écrit avant le « @ » ne sert qu’à te tromper.')

    const owner = officialOwner(host)
    if (owner) {
      add(0, owner === domain ? `${domain} est un site connu` : `${domain} est bien un site officiel (${owner})`)
      continue
    }
    unofficial++

    const age = f?.created ? (now - new Date(f.created).getTime()) / DAY : null
    if (age !== null && age < 30) add(45, `${f!.domain} existe depuis ${age < 1 ? 'aujourd’hui' : age < 2 ? 'hier' : `${Math.floor(age)} jours`}`, 'Les faux sites sont créés juste avant d’être envoyés.')
    else if (age !== null && age < 180) add(18, `${f!.domain} est un site récent (moins de 6 mois)`, 'Ce n’est pas une preuve, mais les faux sites durent rarement longtemps.')

    if (/^[\d.]+$/.test(host) || host.startsWith('[')) {
      add(45, 'Le lien mène à une suite de chiffres, pas à un nom de site', 'Un vrai site a un nom que tu peux reconnaître.')
      continue
    }
    const fake = openHosts.some((h) => under(host, h)) ? null : impersonates(written)
    if (fake) {
      const official = fake.brand.official[0]
      const ending = host.split('.').at(-1)!
      if (fake.how === 'ending') {
        // « amazon.se » existe vraiment ; « github.co » ou « paypal.top » sont des pièges classiques.
        const trap = riskyTlds.has(ending) || ['co', 'cm', 'om', 'net', 'org'].includes(ending)
        add(trap ? 40 : 15, `${host} porte le nom de ${fake.brand.name}, mais ce n’est pas l’adresse que Hune connaît`, `L’adresse habituelle est ${official}.`)
      } else if (fake.how === 'close') add(60, `${host} ressemble à ${official}, à une lettre près`, `La vraie adresse est ${official}. Faute de frappe ou faux site : dans les deux cas, ne l’ouvre pas.`)
      else add(70, `${host} se fait passer pour ${fake.brand.name}`, `La vraie adresse est ${official}.`)
    } else if (/[\u0250-\uffff]/.test(written)) {
      add(45, 'L’adresse contient des lettres d’un autre alphabet', 'Elles ressemblent aux nôtres et servent à copier le nom d’un vrai site.')
    } else if (/(^|\.)xn--/.test(written)) {
      add(25, 'L’adresse contient des caractères spéciaux cachés', 'Ils peuvent servir à copier le nom d’un vrai site.')
    }

    // Un vieux site qui imite une marque reste un piège : son âge ne doit pas rassurer.
    if (!fake && age !== null && age >= 730) add(0, `${f!.domain} existe depuis ${Math.floor(age / 365)} ans`)
    if (/\.(exe|msi|scr|bat|cmd|apk|dmg|iso|vbs|js|ps1)$/i.test(u.pathname)) add(35, 'Le lien télécharge un programme', 'N’installe rien qui vient d’un message que tu n’attendais pas.')
    if ([...openHosts, ...freeHosting].some((h) => under(host, h))) add(15, `La page est hébergée gratuitement sur ${domain}`, 'N’importe qui peut y créer une page en quelques minutes.')
    if (riskyTlds.has(host.split('.').at(-1)!)) add(12, `L’adresse finit par « .${host.split('.').at(-1)} »`, 'Cette fin d’adresse est souvent utilisée par des sites jetables.')
    if (host.split('.').length > 4 || (host.match(/-/g)?.length ?? 0) >= 3) add(12, 'L’adresse est anormalement longue', 'Ce qui compte, c’est la fin du nom du site, juste avant le premier « / ».')
  }

  if (unofficial > 0 && /(-|\b)\d\d ?%|\b(solde|soldes|destockage|remise|offre (exclusive|limitee)|places? limitees?)\b/.test(message)) add(20, 'Une grosse promo sur un site inconnu', 'Les fausses boutiques cassent les prix, puis n’envoient rien. Cherche des avis sur ce site avant d’acheter.')

  // Message et lien ne vont pas ensemble
  if ((story || yours || (company && (acts || saidBrands.length > 0))) && unofficial > 0) {
    if (saidBrands.length) add(40, `Le message parle de ${saidBrands[0].name}, mais le lien mène ailleurs`, `Le vrai site est ${saidBrands[0].official[0]}.`)
    else add(25, 'Hune ne connaît pas le site de ce lien', 'Rien ne prouve qu’il appartient à celui qui t’écrit.')
  }

  // L'expéditeur
  for (const e of emails) {
    const host = e.split('@')[1]
    const fake = officialOwner(host) ? null : impersonates(host)
    if (fake) add(60, `L’adresse ${e} imite ${fake.brand.name}`, `Les vrais messages viennent de ${fake.brand.official[0]}.`)
    else if (freeMail.has(host) && story && saidBrands.length) add(40, `${e} est une adresse personnelle, pas celle de ${saidBrands[0].name}`, 'Une entreprise écrit depuis son propre nom de site.')
  }

  const total = found.reduce((n, f) => n + f.points, 0)
  return {
    verdict: total >= 60 ? 'danger' : total >= 25 ? 'warning' : allOfficial ? 'calm' : 'unsure',
    signals: found.sort((a, b) => b.points - a.points).map(({ level, text, why }) => ({ level, text, why })),
    urls,
  }
}

/** Avis de l'IA locale : elle peut faire monter la méfiance d'un cran, jamais rassurer (un message piégé pourrait la tromper). */
export function withAiDoubt(report: ScamReport, reason: string): ScamReport {
  if (report.verdict !== 'unsure') return report
  const signal: Signal = { level: 'warning', text: 'L’IA de ton PC trouve ce message louche', why: reason || 'Elle peut se tromper : vérifie avant de répondre.' }
  return { ...report, verdict: 'warning', signals: [signal, ...report.signals] }
}
