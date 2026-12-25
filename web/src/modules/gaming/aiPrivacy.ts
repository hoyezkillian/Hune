import type { AiKind } from '../../core/types'

/** IA en ligne, la plus simple d'abord. Mistral est payante : une clé sans crédits est refusée (402).
 *  Adresse et modèle sont fixés dans l'agent (gaming/online.go), à garder d'accord. */
export const onlineAIs = {
  openrouter: {
    name: 'OpenRouter',
    pitch: 'Gratuite, sans carte bancaire. Environ 50 demandes par jour. Réservée aux 18 ans et plus.',
    keyUrl: 'https://openrouter.ai/settings/keys',
    keySite: 'openrouter.ai',
    data: 'OpenRouter confie tes textes à une IA gratuite, qui peut les garder un moment, souvent aux États-Unis. Dans ton compte, rubrique Privacy, tu choisis s’ils peuvent servir à entraîner des IA.',
  },
  groq: {
    name: 'Groq',
    pitch: 'Gratuite et très rapide, environ 100 demandes par jour. Réservée aux 18 ans et plus, pour développeurs. Si leur site refuse ton compte, prends OpenRouter.',
    keyUrl: 'https://console.groq.com/keys',
    keySite: 'console.groq.com',
    data: 'Groq s’engage à ne pas entraîner d’IA avec tes textes. Il peut les garder 30 jours en cas de panne ou d’abus, aux États-Unis.',
  },
  mistral: {
    name: 'Mistral',
    pitch: 'IA française, payante : ta clé ne marche que si tu achètes des crédits chez Mistral.',
    keyUrl: 'https://console.mistral.ai/api-keys',
    keySite: 'console.mistral.ai',
    data: 'Dans ton compte Mistral, rubrique Privacy, tu choisis si tes textes peuvent servir à entraîner son IA.',
  },
} as const

export type OnlineAI = keyof typeof onlineAIs
export const isOnlineAI = (kind: AiKind): kind is OnlineAI => kind in onlineAIs

/** Chez qui partent les textes ? null = ils restent sur ce PC (ou aucune IA). */
export function recipient(kind: AiKind, baseUrl: string): string | null {
  if (kind === '' || kind === 'off') return null
  if (isOnlineAI(kind)) return onlineAIs[kind].name
  if (kind === 'anthropic' || kind === 'claude-code') return 'Anthropic, qui fait Claude'
  try {
    const host = new URL(baseUrl).hostname
    return host === 'localhost' || host === '[::1]' || /^127(\.\d+){3}$/.test(host) ? null : host
  } catch {
    return 'le service que tu choisis'
  }
}
