// « Un souci ? » : le message que quelqu'un envoie au créateur de Hune, par Formspree
// (un service qui transforme un formulaire en e-mail). L'adresse ci-dessous est publique :
// elle permet seulement d'écrire, jamais de lire les messages reçus.
//
// Règle à garder : `reportLines` donne TOUT ce qui part, et la carte l'affiche avant l'envoi.
// Rien d'autre ne doit être ajouté à la demande.
const FORM_URL = 'https://formspree.io/f/xjyrjkgz'
export const MAX_MESSAGE = 3000

export type ReportKind = 'bug' | 'idea'

export interface Draft {
  kind: ReportKind
  message: string
  /** Facultatif : seulement pour recevoir une réponse */
  email: string
  /** Joindre `details` : décoché au départ */
  withDetails: boolean
}

export interface Line { label: string; value: string }

/** « Edge 143 sur Windows » : le strict utile, lu dans ce que le navigateur dit à tous les sites. */
export function browserName(userAgent: string): string {
  // L'ordre compte : Edge et Opera se disent aussi « Chrome », et Chrome se dit « Safari ».
  const browsers: [string, RegExp][] = [
    ['Edge', /Edg\w*\/(\d+)/], ['Opera', /OPR\/(\d+)/], ['Firefox', /(?:Firefox|FxiOS)\/(\d+)/],
    ['Chrome', /(?:Chrome|CriOS)\/(\d+)/], ['Safari', /Version\/(\d+).*Safari/],
  ]
  const systems: [string, RegExp][] = [
    ['iPhone', /iPhone|iPad/], ['Android', /Android/], ['Windows', /Windows/], ['Mac', /Mac OS/], ['Linux', /Linux/],
  ]
  const found = browsers.map(([name, re]) => ({ name, version: re.exec(userAgent)?.[1] })).find((b) => b.version)
  const system = systems.find(([, re]) => re.test(userAgent))?.[0]
  return [found && `${found.name} ${found.version}`, system].filter(Boolean).join(' · ') || '?'
}

/** Tout ce qui part, dans l'ordre, tel qu'affiché avant l'envoi. */
export function reportLines(draft: Draft, details: Line[]): Line[] {
  const email = draft.email.trim()
  return [
    { label: 'Type', value: draft.kind === 'bug' ? 'Un souci' : 'Une idée' },
    { label: 'Message', value: draft.message.trim() },
    ...(email ? [{ label: 'E-mail', value: email }] : []),
    ...(draft.withDetails ? details : []),
  ]
}

/** Les mêmes lignes au format de Formspree : `email` sert d'adresse de réponse. */
export function reportBody(lines: Line[]): Record<string, string> {
  return Object.fromEntries(lines.map((l) => [l.label === 'E-mail' ? 'email' : l.label, l.value]))
}

export async function sendReport(lines: Line[]): Promise<void> {
  let res: Response
  try {
    res = await fetch(FORM_URL, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify(reportBody(lines)),
      signal: AbortSignal.timeout(20_000),
    })
  } catch {
    throw new Error('Le message n’est pas parti. Vérifie ta connexion à Internet, puis réessaie.')
  }
  if (res.ok) return
  if (res.status === 429) throw new Error('Trop de messages envoyés d’un coup. Réessaie dans quelques minutes.')
  const answer = (await res.json().catch(() => null)) as { errors?: { field?: string }[] } | null
  if (answer?.errors?.some((e) => e.field === 'email')) throw new Error('Cette adresse e-mail ne semble pas bonne. Corrige-la, ou laisse la case vide.')
  throw new Error('Le message n’est pas parti. Réessaie un peu plus tard.')
}
