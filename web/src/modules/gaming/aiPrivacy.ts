import type { AiKind } from '../../core/types'

/** IA en ligne gratuites. Adresse et modèle sont fixés dans l'agent (gaming/online.go), à garder d'accord. */
export const freeAIs = {
  mistral: {
    name: 'Mistral',
    pitch: 'IA française, sans carte bancaire à donner.',
    keyUrl: 'https://console.mistral.ai/api-keys',
    keySite: 'console.mistral.ai',
    data: 'Avec l’offre gratuite, Mistral peut se servir de tes textes pour entraîner son IA. Tu peux le refuser dans ton compte Mistral, rubrique Privacy.',
  },
  groq: {
    name: 'Groq',
    pitch: 'Très rapide. Environ 100 demandes par jour. Réservé aux 18 ans et plus, pour développeurs.',
    keyUrl: 'https://console.groq.com/keys',
    keySite: 'console.groq.com',
    data: 'Groq s’engage à ne pas entraîner d’IA avec tes textes. Il peut les garder 30 jours en cas de panne ou d’abus, aux États-Unis.',
  },
} as const

export type FreeAI = keyof typeof freeAIs
export const isFreeAI = (kind: AiKind): kind is FreeAI => kind in freeAIs

/** Chez qui partent les textes ? null = ils restent sur ce PC (ou aucune IA). */
export function recipient(kind: AiKind, baseUrl: string): string | null {
  if (kind === '' || kind === 'off') return null
  if (isFreeAI(kind)) return freeAIs[kind].name
  if (kind === 'anthropic' || kind === 'claude-code') return 'Anthropic, qui fait Claude'
  try {
    const host = new URL(baseUrl).hostname
    return host === 'localhost' || host === '[::1]' || /^127(\.\d+){3}$/.test(host) ? null : host
  } catch {
    return 'le service que tu choisis'
  }
}
