// Vérificateur d'arnaque : donne un avis sur un lien ou un message collé.
// Tout se passe dans la page (le message n'est envoyé nulle part). Dans l'application, l'agent
// ajoute ce qu'il apprend en ligne sur les liens (LinkFacts, agent/internal/scam).
// Règle de base : on ne dit jamais « c'est sûr », seulement « rien de suspect trouvé ».
import type { LinkFacts } from '../../core/types'

export type Verdict = 'danger' | 'warning' | 'calm'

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
  /** Mots cherchés dans l'adresse d'un site (sans espace ni accent) */
  words: string[]
  official: string[]
  /** Mot courant ou nom repris par des sites honnêtes : il faut un autre indice (« login », « colis »…) */
  common?: boolean
  /** Comment le message en parle, sans accent. Absent : trop ambigu (« free », « orange »). */
  said?: RegExp
}

const brands: Brand[] = [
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
  { name: 'EDF', words: ['edf'], official: ['edf.fr', 'edf.com'], common: true, said: /\bedf\b/ },
]

/** Mots qu'un faux site ajoute au nom d'une marque pour avoir l'air sérieux */
const baitWords = [
  'connexion', 'login', 'signin', 'secur', 'compte', 'account', 'client', 'espace', 'verif', 'update', 'paiement', 'payment',
  'livraison', 'delivery', 'colis', 'suivi', 'tracking', 'support', 'service', 'assistance', 'rembours', 'refund', 'facture', 'reglement',
  'amende', 'gift', 'nitro', 'promo', 'bonus', 'reward', 'claim', 'trade', 'wallet', 'airdrop', 'renouvel', 'vitale', 'infraction', 'gouv', 'offer',
]

/** Liste à garder identique à `shorteners` de agent/internal/scam/scam.go */
const shorteners = new Set(['bit.ly', 'tinyurl.com', 't.co', 'is.gd', 'v.gd', 'ow.ly', 'cutt.ly', 'rebrand.ly', 'rb.gy', 'shorturl.at', 't.ly', 's.id', 'buff.ly', 'urlz.fr', 'lc.cx', 'tiny.cc', 'goo.gl', 'bl.ink', 'shorturl.asia', 'qrco.de', 'did.li', 'urlr.me'])

/** Sites sérieux, mais où n'importe qui peut publier une page */
const openHosts = ['sites.google.com', 'docs.google.com', 'forms.gle', 'drive.google.com', 'storage.googleapis.com', 's3.amazonaws.com']
const freeHosting = ['web.app', 'firebaseapp.com', 'pages.dev', 'workers.dev', 'netlify.app', 'vercel.app', 'github.io', 'weebly.com', 'wixsite.com', 'blogspot.com', 'webflow.io', 'glitch.me', 'herokuapp.com', 'ngrok.io', 'ngrok-free.app', 'trycloudflare.com', 'r2.dev', 'myshopify.com', 'duckdns.org', '000webhostapp.com']

const riskyTlds = new Set(['top', 'xyz', 'icu', 'shop', 'click', 'cyou', 'sbs', 'cfd', 'buzz', 'rest', 'bond', 'monster', 'quest', 'vip', 'win', 'loan', 'zip', 'mov', 'tk', 'ml', 'ga', 'cf', 'gq', 'lol', 'support', 'live', 'online', 'site', 'store', 'fun', 'space', 'club', 'work', 'life', 'info', 'cc', 'ru', 'su', 'pw'])
const knownTlds = new Set([...riskyTlds, 'com', 'fr', 'net', 'org', 'eu', 'io', 'co', 'be', 'ch', 'ca', 'uk', 'app', 'dev', 'gg', 'tv', 'ly', 'gd', 'gl', 'biz', 'pro', 'link', 'page', 'cloud', 'tech', 'gift', 'gouv', 'us', 'pl', 'cn', 'in', 'br', 'at', 'cx', 'gy', 'ms'])
const freeMail = new Set(['gmail.com', 'outlook.com', 'outlook.fr', 'hotmail.com', 'hotmail.fr', 'yahoo.com', 'yahoo.fr', 'live.fr', 'laposte.net', 'orange.fr', 'free.fr', 'icloud.com', 'gmx.com', 'gmx.fr', 'proton.me', 'protonmail.com', 'mail.ru', 'aol.com'])
const twoPartTlds = new Set(['co.uk', 'org.uk', 'com.br', 'com.au', 'co.jp', 'com.tr', 'com.cn', 'co.in', 'com.mx', 'co.za', 'gouv.fr', 'asso.fr'])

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

function oneLetterApart(a: string, b: string): boolean {
  if (a === b || Math.abs(a.length - b.length) > 1) return false
  let i = 0
  while (i < a.length && a[i] === b[i]) i++
  let j = 0
  while (j < Math.min(a.length, b.length) - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++
  return Math.max(a.length, b.length) - i - j <= 1
}
/** Vrais mots à une lettre d'une marque */
const realWords = new Set(['finance', 'discard'])

type Fake = { brand: Brand; how: 'name' | 'lookalike' | 'close' }

/** Le site se fait-il passer pour une marque ? `host` : adresse telle qu'écrite, non officielle. */
export function impersonates(host: string): Fake | null {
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
      if (w.length >= 7 && tokens.some((t) => !realWords.has(t) && oneLetterApart(t, w))) return { brand, how: 'close' }
    }
  }
  return null
}

// ── Ce que dit le message ───────────────────────────────────

interface Rule { re: RegExp; points: number; text: string; why: string; story?: boolean }

const rules: Rule[] = [
  { re: /\b(coucou|salut|bonjour|hey|hello)?,? ?(maman|papa|mamie|papi)\b.{0,120}\b(nouveau|change|casse|perdu|numero|whatsapp|telephone)\b/, points: 65, text: 'Un « proche » qui écrit depuis un nouveau numéro', why: 'C’est une arnaque très répandue. Appelle ton proche sur son ancien numéro avant de répondre.' },
  { re: /\b(carte|code|coupon|recharge|ticket)s? (cadeaux?|pcs|transcash|neosurf|paysafecard|google play|itunes|steam)\b.{0,80}\b(envoi|envoy|donne|code|photo|achet|achat)|\b(achet|envoi|envoy|paye)\w*.{0,60}\b(cartes? cadeaux?|pcs|transcash|neosurf|paysafecard)\b|\b(buy|send).{0,40}\bgift cards?\b/, points: 60, text: 'On te demande de payer en cartes cadeaux ou en coupons', why: 'Aucune entreprise ni administration ne fait payer comme ça : l’argent est impossible à récupérer.' },
  { re: /\b(nitro (gratuit|offert)|free nitro|nitro (gift )?for free|(gratuit|offert|free).{0,20}nitro)\b/, points: 45, text: 'Une promesse de Discord Nitro gratuit', why: 'Ces messages servent presque toujours à voler ton compte Discord.' },
  { re: /\b(accident\w*|erreur|mistake).{0,60}(report|signal).{0,60}(steam|discord|account|compte)|\b(report|signal)\w*.{0,60}(steam|discord|account|compte).{0,60}(accident|erreur|mistake)/, points: 60, text: 'Quelqu’un dit avoir signalé ton compte par erreur', why: 'C’est une arnaque connue sur Steam et Discord : le faux « administrateur » veut prendre ton compte.' },
  { re: /\b(vote|voter|votez).{0,40}(for my|pour mon|pour notre|pour ma) (team|equipe|cousin|niece|fille|ami)/, points: 40, text: 'On te demande de voter pour une équipe ou un proche', why: 'La page de vote demande ensuite de te connecter, et vole ton mot de passe.' },
  { re: /\b(webcam|camera).{0,120}(video|filme|enregistre|record).{0,200}(bitcoin|btc|payer|paie|paye|envoie|pay)|\b(pirate|hacke|hacked).{0,200}(bitcoin|btc)\b/, points: 65, text: 'Une menace de diffuser des images de toi contre de l’argent', why: 'C’est un message envoyé à des milliers de gens. Dans l’immense majorité des cas, la vidéo n’existe pas. Ne paie pas.' },
  { re: /\b(anydesk|teamviewer|rustdesk|ultraviewer)\b/, points: 40, text: 'On te parle d’un logiciel de prise en main à distance', why: 'Avec lui, un inconnu voit ton écran et contrôle ton PC. Ne l’installe jamais à la demande de quelqu’un qui te contacte.' },
  { re: /\b(virus|infecte|infected)\b.{0,120}\b(appel|call|contact|telephone|support)/, points: 40, text: 'Un faux message de virus qui te dit d’appeler', why: 'Windows et ton antivirus ne te demandent jamais d’appeler un numéro.' },
  { re: /\b(gagn|earn|remuner)\w*.{0,40}\d+ ?(€|euros?|\$|eur).{0,40}(jour|heure|semaine|day|hour)|\b\d+ ?(€|euros?|\$|eur) (par|\/|a|per) ?(jour|day|heure)\b/, points: 40, text: 'De l’argent facile promis chaque jour', why: 'Les faux emplois finissent par te demander d’avancer de l’argent ou tes papiers.' },
  { re: /\b(doubl|multipli)\w*.{0,40}(crypto|bitcoin|mise|argent|investissement)|\b(rendement|profit|gain)s? (garanti|assure)|\bguaranteed (profit|return)|\bairdrop\b|\bseed phrase\b|\bphrase (de recuperation|secrete)\b/, points: 45, text: 'Une promesse de gain en crypto ou en investissement', why: 'Un gain garanti n’existe pas. Ne donne jamais la phrase secrète de ton portefeuille.' },
  { re: /\b(vous avez|tu as|you have|you've) (ete (tire|selectionne|choisi)|gagne|won|been selected)|\b(heureux|grand) gagnant|\breclame[rz]? (votre|ton) (prix|cadeau|gain)|\bclaim your (prize|reward|gift)/, points: 35, text: 'On t’annonce un gain ou un cadeau', why: 'Si tu n’as joué à rien, tu n’as rien gagné.' },
  { re: /\b(operation|paiement|achat|virement|transaction|prelevement)s?\b.{0,80}\b(si (ce n'est|vous n'etes) pas|si (cela|ca) ne vient pas|pas a l'origine|non reconnu|contacte|appele|rappele)/, points: 40, text: 'Un paiement inconnu pour te faire appeler ou cliquer', why: 'Un faux conseiller bancaire utilise la peur. Appelle ta banque avec le numéro au dos de ta carte, pas celui du message.', story: true },
  { re: /\b(rib|coordonnees bancaires|numero de (ta |votre )?carte|informations? (bancaires?|de paiement)|card (number|details))\b/, points: 20, text: 'On te parle de tes informations bancaires', why: 'Ne les donne jamais en suivant un lien reçu par message.', story: true },
  { re: /\b(compte|carte|acces|account|abonnement|subscription|forfait|ligne)\b.{0,50}\b(suspend\w*|bloque\w*|desactiv\w*|restreint\w*|limite[es]?\b|expir\w*|locked|resilie\w*|disabled|supprime\w*)/, points: 20, text: 'On te dit que ton compte ou ta carte est bloqué', why: 'La menace sert à te faire cliquer sans réfléchir. Va voir toi-même dans l’appli officielle.', story: true },
  { re: /\b(colis|livraison|livreur|package|parcel|delivery)\b/, points: 8, text: 'Le message parle d’un colis', why: 'Le faux colis est l’arnaque par SMS la plus courante. Vérifie ton suivi depuis le site où tu as acheté.', story: true },
  { re: /\b(frais|taxe|supplement|affranchissement|douane|customs|fee)s?\b.{0,60}\d+([.,]\d+)? ?(€|eur|euros?|\$)|\b(frais de (livraison|port|douane|dossier)).{0,60}(regl|pay)/, points: 25, text: 'Une petite somme à payer', why: 'Quelques euros paraissent sans danger : le but est de récupérer ton numéro de carte.', story: true },
  { re: /\b(amende|contravention|infraction|antai|stationnement)s?\b/, points: 12, text: 'Le message parle d’une amende', why: 'Une vraie amende se vérifie et se paie seulement sur amendes.gouv.fr ou antai.gouv.fr.', story: true },
  { re: /\b(carte vitale|ameli|cpam|cpf|compte formation|vignette crit'?air|crit'?air|la caf|dgfip|remboursement|refund)\b/, points: 12, text: 'Le message parle d’une aide, d’un remboursement ou d’une administration', why: 'Connecte-toi toi-même au site officiel : si c’est vrai, tu y trouveras le même message.', story: true },
  { re: /\b(urgent|immediatement|dans les (24|48|12) ?h|sous (24|48|12) ?h|derniers? (rappel|avis|delai)|avant (ce soir|minuit)|au plus vite|des maintenant|immediately|within (24|48) hours|last warning|final notice)/, points: 12, text: 'On te met la pression', why: 'Les escrocs veulent que tu agisses avant d’avoir réfléchi.' },
  { re: /\b(0 ?8 ?9[0-9])[ .]?(\d[ .]?){5,6}\b/, points: 20, text: 'Un numéro de téléphone qui coûte cher', why: 'Les numéros en 089 sont surtaxés.' },
]

// À part : un vrai message de banque dit « ne donnez JAMAIS votre code ».
const secretRule: Rule = {
  re: /\b(donne|envoi|envoy|communiqu|transmet|partag|confirm|renseign|saisi|entre|send|give|share|enter|confirm)\w*\b.{0,50}\b(mot de passe|mdp|code (recu|sms|secret|de (verification|securite|confirmation))|identifiants?|password|verification code|cryptogramme)\b/,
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
  let story = false
  for (const r of rules) {
    if (!r.re.test(message)) continue
    add(r.points, r.text, r.why)
    story ||= !!r.story
  }
  if (message.split(/[.!?\n]/).some((s) => secretRule.re.test(s) && !forbids.test(s))) add(secretRule.points, secretRule.text, secretRule.why)
  const saidBrands = brands.filter((b) => b.said?.test(message))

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
      add(0, `${domain} est bien un site officiel (${owner})`)
      continue
    }
    unofficial++

    const age = f?.created ? (now - new Date(f.created).getTime()) / DAY : null
    if (age !== null && age < 30) add(45, `${f!.domain} existe depuis ${age < 1 ? 'aujourd’hui' : age < 2 ? 'hier' : `${Math.floor(age)} jours`}`, 'Les faux sites sont créés juste avant d’être envoyés.')
    else if (age !== null && age < 180) add(18, `${f!.domain} est un site récent (moins de 6 mois)`, 'Ce n’est pas une preuve, mais les faux sites durent rarement longtemps.')
    else if (age !== null && age >= 730) add(0, `${f!.domain} existe depuis ${Math.floor(age / 365)} ans`)

    if (/^[\d.]+$/.test(host) || host.startsWith('[')) {
      add(45, 'Le lien mène à une suite de chiffres, pas à un nom de site', 'Un vrai site a un nom que tu peux reconnaître.')
      continue
    }
    const fake = impersonates(written)
    if (fake) {
      const official = fake.brand.official[0]
      const own = fake.how === 'name' && host.split('.').length === 2 && fake.brand.words.includes(host.split('.')[0])
      if (own) add(28, `${host} porte le nom de ${fake.brand.name}, mais ce n’est pas son adresse habituelle`, `L’adresse que Hune connaît est ${official}.`)
      else if (fake.how === 'close') add(45, `${host} ressemble à l’adresse de ${fake.brand.name}, à une lettre près`, `La vraie adresse est ${official}.`)
      else add(70, `${host} se fait passer pour ${fake.brand.name}`, `La vraie adresse est ${official}.`)
    } else if (/[\u0250-\uffff]/.test(written)) {
      add(45, 'L’adresse contient des lettres d’un autre alphabet', 'Elles ressemblent aux nôtres et servent à copier le nom d’un vrai site.')
    } else if (/(^|\.)xn--/.test(written)) {
      add(25, 'L’adresse contient des caractères spéciaux cachés', 'Ils peuvent servir à copier le nom d’un vrai site.')
    }

    if (/\.(exe|msi|scr|bat|cmd|apk|dmg|iso|vbs|js|ps1)$/i.test(u.pathname)) add(35, 'Le lien télécharge un programme', 'N’installe rien qui vient d’un message que tu n’attendais pas.')
    if ([...openHosts, ...freeHosting].some((h) => under(host, h))) add(15, `La page est hébergée gratuitement sur ${domain}`, 'N’importe qui peut y créer une page en quelques minutes.')
    if (riskyTlds.has(host.split('.').at(-1)!)) add(12, `L’adresse finit par « .${host.split('.').at(-1)} »`, 'Cette fin d’adresse est souvent utilisée par des sites jetables.')
    if (host.split('.').length > 4 || (host.match(/-/g)?.length ?? 0) >= 3) add(12, 'L’adresse est anormalement longue', 'Ce qui compte, c’est la fin du nom du site, juste avant le premier « / ».')
  }

  // Message et lien ne vont pas ensemble
  if (story && unofficial > 0) {
    if (saidBrands.length) add(40, `Le message parle de ${saidBrands[0].name}, mais le lien mène ailleurs`, `Le vrai site est ${saidBrands[0].official[0]}.`)
    else add(15, 'Le message te pousse à ouvrir un lien inconnu', 'Va plutôt sur le site officiel en tapant toi-même son adresse.')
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
    verdict: total >= 60 ? 'danger' : total >= 25 ? 'warning' : 'calm',
    signals: found.sort((a, b) => b.points - a.points).map(({ level, text, why }) => ({ level, text, why })),
    urls,
  }
}
