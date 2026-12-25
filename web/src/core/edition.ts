// Les deux versions de Hune : celle du site, et celle du Microsoft Store.

/**
 * Version du Microsoft Store : ses règles interdisent les droits administrateur et les mises à jour
 * faites par l'appli. La page cache donc ce qui en dépend (agent/internal/winstore).
 */
export const isStore = typeof window !== 'undefined' && window.__HUNE__?.store === true

/** Page de l'extension dans la boutique d'Edge. Vide tant qu'elle n'est pas publiée : Hune explique alors comment l'ajouter à la main. */
export const edgeExtension: string = ''
