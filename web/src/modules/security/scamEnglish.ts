// Vérificateur d'arnaque, messages en anglais : mêmes pièges et mêmes avis que les règles françaises
// de scam.ts, avec les mots des arnaques anglaises. Lu seulement si le message est en anglais,
// pour ne jamais accuser un message français. Essais : englishScams et englishHonest de scamSamples.ts.
// Le texte reçu est déjà en minuscules, sans accent et sans adresse de site.

const few = /\b(the|you|your|you're|you've|is|are|was|this|we|my|have|has|been|please|to|for|and|with|it|i'm|us|from|what|they|of|about|can|be|will|that|by|now|if|not|she|he)\b/g
/** Au moins deux petits mots anglais différents */
export const isEnglish = (message: string) => new Set(message.match(few)).size >= 2

const amount = String.raw`(?:[$£€] ?\d[\d.,]*k?|\d[\d.,]* ?(?:€|\$|£|euros?|dollars?|pounds?|usd|gbp|eur)(?![a-z]))`
const topic = String.raw`(?:accounts?|cards?|banks?|payments?|subscriptions?|memberships?|passwords?|parcels?|packages?|delivery|deliveries|shipments?|orders?|invoices?|bills?|refunds?|tax(?:es)?|identity|profile|access|devices?|computer|pc|phone|windows|licen[sc]e|mailbox|inbox|e-?mails?|storage|cloud|photos|wallet|channel|page|server|domain|website|vehicle|benefits?|insurance|details|information|data|address|sim|service|security|tolls?|balance|transactions?|apple id|icloud)`

/** Le plan de presque tous les faux messages (voir « plan » dans scam.ts) */
export const englishPlan = {
  yours: new RegExp(String.raw`\byour(?: [\w'-]+){0,3}? ${topic}\b|\bdear (customer|user|client|member|sir|valued|account|taxpayer)|\byou(?:'ve| have| owe| missed| are)? (an? (unpaid|outstanding|pending|overdue|unclaimed|package|parcel|refund)|unpaid|outstanding|overdue|missed (a|your)|been (charged|billed))\b`),
  problem: /\b(suspen[ds]|block(ed|ing)\b|locked|disabl|deactivat|restrict|limited\b|expir|terminat|unusual|suspicious|unauthori[sz]ed|fraud|fail(ed|ure)|declined|rejected|unpaid|overdue|outstanding|on hold|being held|pending|problem|issue|incomplete|incorrect|invalid|error|closed|closure|compromis|hack|breach|violat|infring|copyright|could(n't| not)|unable to|undeliver|missed|unsuccessful|not been (delivered|verified|paid)|penalt|late fee|legal action|(final|last) (notice|reminder|warning|chance)|(is|are|almost) full|will be (charged|deleted|removed|returned|closed|erased|lost)|been charged)/,
  action: /\b(click|tap|log ?in|sign ?in|verify|confirm|update|renew|pay\b|settle|call\b|contact\b|reply|respond|download|install|restore|reactivat|unlock|cancel|claim|follow (the|this)|visit|submit|enter|provide|reschedul|review|scan|secure (it|your)|act now|fill|appeal|upgrade)/,
  click: /\b(click|tap)\w*|\b(this|the|our|via|following|secure) link\b|\blink below\b|\bbelow\b|\[ ?(link|url) ?\]|\b(here|now|at|visit|link|online) ?:/,
  details: /\b((personal|billing|bank|banking|card|payment|account|login|contact) (details|info|information|data|numbers?)|social security number|ssn|date of birth|passport|cvv|routing number|sort code|credentials|recovery phrase|identity|driver'?s licen[sc]e)\b/,
  bankDetails: /\b((bank|banking|card|payment|billing) (details|info|information|numbers?)|cvv|routing number|sort code|payment method)\b/,
  refund: /\b(refund\w*|rebate|compensation|reimburs\w*|overpaid|overpayment|stimulus|unclaimed (money|funds|payment)|payout|received a (payment|transfer))\b/,
  hurry: /\bwithin \d+ ?(h|hours?|hrs?|days?|minutes?)\b|\b(urgent\w*|hurry|asap|immediately|today|tonight|act now|last chance|limited time|right away)\b/,
  asksMoney: new RegExp(String.raw`(?=.*${amount}).*\b(pay|owe|fee|due|settle|charged|postage)\b`),
  secret: /\b(give|send|sent|share|tell|confirm|forward|read|provide|need|text|reply)\w*\b.{0,50}\b(password|passcode|pin (code|number)|(verification|security|login|sms|one[- ]time|(6|six)[- ]digit) code|code (you|we (just )?sent|i (just )?sent|sent to|from the (sms|text)))\b/,
}

/** Une entrée par règle de scam.ts, qui garde son avis et ses points. */
export const englishRules = {
  family: new RegExp(String.raw`\b(mum|mom|mummy|mommy|dad|daddy|grandma|grandpa|gran|nan|it's me|your (son|daughter|grandson|granddaughter))\b.{0,140}\b(new (number|phone)|temporary number|changed my number|whatsapp|bail\b|lawyer|(send|transfer|pay|need).{0,30}${amount}.{0,60}(urgent|asap|today|right now|explain))`),
  giftCards: /\b(gift|steam|apple|google play|itunes|amazon|razer) ?(gift )?cards?\b.{0,100}\b(codes?|photos? of|pictures? of|scratch|the back)\b|\b(buy|purchase|send|pay)\b.{0,60}\b(gift cards|itunes cards?|google play cards?|steam cards)\b/,
  vote: /\bvote\b.{0,20}\bfor (my|our) ([\w']+ ){0,2}(team|cousin|niece|nephew|daughter|son|friend|sister|brother)/,
  blackmail: /\b(webcam|camera|your (screen|device|browser))\b.{0,200}\b(recorded|recording|video|footage|filmed)\b.{0,250}\b(bitcoin|btc|pay|payment)|\b(hacked|malware|spyware)\b.{0,250}\b(bitcoin|btc)\b|\b(nudes?|intimate|explicit)\b.{0,200}\b(pay|bitcoin|send (it|them) to (all|everyone|your))/,
  virus: /\b(virus(es)?|infected|malware|trojan|spyware)\b.{0,120}\b(call|toll[- ]free|technician|support)\b/,
  easyMoney: new RegExp(String.raw`\b(earn|make|get paid|paid|income|salary)\b.{0,50}${amount}.{0,40}\b(day|daily|week|weekly)\b|${amount} ?(-|to|/|a|per)? ?(${amount} )?(a|per|/) ?(day|week)\b|\bwork from home\b.{0,120}\b(whatsapp|telegram|no experience|daily)|\b(like|liking|rate|rating|reviewing) (videos?|youtube|hotels?|products?|apps?)\b.{0,100}\b(earn|paid|money|commission)`),
  crypto: /\bdouble (your|my)\b.{0,30}\b(bitcoin|btc|eth|crypto|money|investment)|\bguaranteed\b.{0,20}\b(profit|return|income)s?\b|\b(recovery|secret|backup) phrase\b|\bfree\b.{0,20}\b(bitcoin|btc|eth|crypto|tokens)\b/,
  curiosity: /\bis (this|that) (really )?you\b.{0,30}(video|photo|pic|\?)|\b(you're|you are|you) in (this|that) (video|photo|picture)|\b(photos?|pictures?|videos?) of you\b.{0,40}\b(here|link|online|website)\b|\blook what (i found|they (said|posted))/,
  notYou: /\bif (this|it) (was|is)(n't| not) you.{0,80}\b(click|call|tap|link|visit)|\b(didn't|did not) (request|authori[sz]e|make|place) this.{0,80}\b(click|call|tap|link|visit)/,
  urgentMoney: new RegExp(String.raw`\b(lend|loan|send|wire|transfer|borrow)\b.{0,60}(${amount}|money|cash).{0,120}\b(urgent\w*|asap|emergency|stuck|stranded|stolen|hospital)|\b(stuck|stranded|stolen|robbed|emergency)\b.{0,140}\b(send|lend|wire|transfer)\b.{0,30}(money|cash|${amount})`),
  police: /\b(police|fbi|interpol|court|sheriff|irs|hmrc|social security|bailiffs?|law enforcement|immigration|department of justice)\b.{0,160}\b(arrest\w*|warrant|lawsuit|prosecut\w*|legal action|summons|criminal|pay (now|immediately|a fine|the fine|to avoid))\b/,
  sponsor: /\b(sponsor|partnership|collab)\w*\b.{0,200}\b(download|zip|rar|contract (here|below|attached)|install)\b/,
  qrCode: /\bscan\b.{0,40}\bqr\b.{0,80}\b(receive|claim|verify|funds|avoid|unlock)\b/,
  stranger: /\b(soldier|widow|widower|orphan|diplomat|us army|oil rig)\b.{0,200}\b(gold|funds?|money|package|relationship|trust)\b/,
  invest: /\b(invest|trading|trader|crypto|bitcoin|forex)\w*\b.{0,120}\b(per (day|week|month)|daily profits?|weekly profits?|risk[- ]free|(huge|massive|big|high) (profit|return)s?|\d+ ?% (returns?|profits?|daily|a (day|week|month)|roi)|passive income)\b/,
  untraceable: /\b(pay|payment|deposit|fee|balance)\b.{0,60}\b(bitcoin|crypto|usdt|gift cards?|western union|moneygram|paysafecard)\b/,
  buyer: /\b(courier|shipping agent|movers?|delivery agent)\b.{0,120}\b(link|payment|pay|fee)\b|\b(your|the) (ad|listing|item)\b.{0,160}\b(courier|shipping agent|cashier'?s che(ck|que)|link|verification code)\b/,
  inheritance: new RegExp(String.raw`\b(inherit\w*|next of kin|deceased|beneficiary|late (husband|client|father))\b.{0,200}(\d[\d,. ]{4,}|million|billion)|\bdonation of ${amount}`),
  prize: /\b(you('ve| have| are|'re)?|congratulations|congrats)\b.{0,60}\b(won|win|winner|chosen|selected)\b.{0,50}\b(prize|iphone|gift|lottery|voucher|reward|giveaway|sweepstakes?|[$£€])|\b(lucky|lottery|grand prize) winner\b|\b(prize|reward|gift|voucher)\b.{0,30}\b(waiting|reserved|awaits|unclaimed)|\bclaim (your|the) (free |exclusive )?(prize|reward|gift|voucher|iphone)/,
  unknownPayment: /\b(payment|purchase|transfer|transaction|charge|order|payee|withdrawal|log-?in|sign-?in)s?\b.{0,140}\b(if (this|it) (was|is)(n't| not)|if not you|wasn't you|not you\?|(didn't|did not|don't|do not) (recogni[sz]e|authori[sz]e|make|place|approve)|to (cancel|dispute|stop)).{0,80}\b(call|click|tap|reply|visit|contact|here|\+?[\d (-]{7,})|\b(renew\w*|charged)\b.{0,80}\bcall (us|now|our|\+?\d)/,
  fees: new RegExp(String.raw`\b(fee|duty|duties|customs|postage|tolls?|redelivery|shipping charge)s?\b.{0,60}${amount}|${amount}.{0,30}\b(fee|duty|postage|customs|tolls?)\b`),
  fine: /\b((parking|traffic|speeding) (ticket|fine|violation|charge)s?|penalty charge|unpaid tolls?|toll (violation|charge|balance|invoice))\b/,
  publicAid: /\b(irs|hmrc|medicare|social security|tax (refund|rebate)|student loan|stimulus)\b/,
  pressure: /\b(urgent|immediately|within \d+ ?(h|hours?|hrs?|minutes?)|(final|last) (notice|warning|reminder|chance)|act now|expires? (today|tonight|soon)|to avoid (being|a|any|further|late|legal|penalt\w*|suspension|service))\b/,
}
