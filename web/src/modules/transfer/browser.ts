// Les réglages gardés par la page elle-même (localStorage) : couleurs, menu, langue, widgets,
// montages en cours… Tout ce qui commence par « hune » est repris : un nouveau réglage l'est donc
// sans rien ajouter ici.

type Store = Pick<Storage, 'length' | 'key' | 'getItem' | 'setItem'>

/** Propres à ce PC (caméra d'OBS autorisée, nouveautés déjà lues, mise à jour déjà annoncée), ou recalculés tout seuls (couleurs prêtes à l'emploi). */
const leftOut = ['hune-colors', 'hune-obs-video', 'hune-news-seen', 'hune-update-told']

const isSetting = (key: string) => (key === 'theme' || /^hune[-.]/.test(key)) && !leftOut.includes(key)

/** Préférences de l'éditeur. Les autres clés « hune-editor-… » sont le montage d'une vidéo. */
const editorPrefs = ['caption-style', 'format', 'format-clip', 'quality', 'transition', 'whisper'].map((k) => `hune-editor-${k}`)
const isEdit = (key: string) => key.startsWith('hune-editor-') && !editorPrefs.includes(key)

export function readBrowser(store: Store = localStorage): Record<string, string> {
  const out: Record<string, string> = {}
  for (let i = 0; i < store.length; i++) {
    const key = store.key(i)
    if (key && isSetting(key)) out[key] = store.getItem(key) ?? ''
  }
  return out
}

/** Pose les réglages d'un fichier. Un montage déjà commencé sur ce PC n'est jamais remplacé. */
export function writeBrowser(saved: unknown, store: Store = localStorage) {
  if (!saved || typeof saved !== 'object') return
  for (const [key, value] of Object.entries(saved)) {
    if (typeof value !== 'string' || !isSetting(key)) continue
    if (isEdit(key) && store.getItem(key) !== null) continue
    try {
      store.setItem(key, value)
    } catch {
      /* plus de place : les réglages suivants, plus petits, peuvent encore passer */
    }
  }
}
