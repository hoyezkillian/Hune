// Logique de l'assistant de premier lancement, sans React (testée dans steps.test.ts).

export type StepId = 'welcome' | 'admin' | 'discord' | 'twitch' | 'gaming' | 'done'

export interface SetupStatus {
  /** null = on ne sait pas encore (lecture en cours ou module absent) */
  admin: boolean | null
  /** la relance en admin n'existe que sous Windows */
  adminSupported: boolean
  discord: boolean | null
  twitch: boolean | null
  /** Steam trouvé sur le disque */
  steam: boolean | null
  ai: boolean | null
}

export const order: StepId[] = ['welcome', 'admin', 'discord', 'twitch', 'gaming', 'done']

/** Étape réglée ? (welcome et done n'ont rien à régler) */
export function isDone(id: StepId, s: SetupStatus): boolean | null {
  switch (id) {
    case 'admin': return s.adminSupported ? s.admin : true
    case 'discord': return s.discord
    case 'twitch': return s.twitch
    case 'gaming': return s.ai
    default: return null
  }
}

/** Nombre d'étapes réglables déjà faites, sur le total */
export function progress(s: SetupStatus): { done: number; total: number } {
  const ids: StepId[] = ['admin', 'discord', 'twitch', 'gaming']
  return { done: ids.filter((id) => isDone(id, s) === true).length, total: ids.length }
}

// L'assistant s'ouvre tout seul au premier lancement de l'application, une seule fois.
const KEY = 'hune.setup.seen'

export function setupSeen(storage: Pick<Storage, 'getItem'> = localStorage): boolean {
  try {
    return storage.getItem(KEY) === '1'
  } catch {
    return true // stockage bloqué : on n'insiste pas
  }
}

export function markSetupSeen(storage: Pick<Storage, 'setItem'> = localStorage) {
  try {
    storage.setItem(KEY, '1')
  } catch {
    /* rien à faire */
  }
}

// Question du premier lancement : elle revient à chaque démarrage de l'appli (une fois par fenêtre),
// jusqu'à ce qu'on y réponde ou qu'on coche « Ne plus demander au démarrage ».
const HIDE = 'hune.welcome.hidden'
const SHOWN = 'hune.welcome.shown'

export function shouldShowWelcome(
  local: Pick<Storage, 'getItem'> = localStorage,
  session: Pick<Storage, 'getItem'> = sessionStorage,
): boolean {
  try {
    return local.getItem(HIDE) !== '1' && session.getItem(SHOWN) !== '1'
  } catch {
    return false
  }
}

export function closeWelcome(
  hideForever: boolean,
  local: Pick<Storage, 'setItem' | 'removeItem'> = localStorage,
  session: Pick<Storage, 'setItem'> = sessionStorage,
) {
  try {
    session.setItem(SHOWN, '1')
    if (hideForever) local.setItem(HIDE, '1')
    else local.removeItem(HIDE)
  } catch {
    /* stockage bloqué : rien à retenir */
  }
}

/** La question du premier lancement est-elle masquée au démarrage ? */
export function welcomeHidden(local: Pick<Storage, 'getItem'> = localStorage): boolean {
  try {
    return local.getItem(HIDE) === '1'
  } catch {
    return false
  }
}
