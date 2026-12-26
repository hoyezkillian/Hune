import type { AiKind } from '../../core/types'

/** IA en ligne. Seule OpenRouter est proposée. Groq (comptes bloqués) et Mistral (payante, clé sans crédits
 *  refusée en 402) restent ici pour ceux qui ont déjà enregistré une clé : choicesFor.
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
    pitch: 'Hune ne propose plus Groq, car leur site refuse souvent les comptes. Si ta clé marche encore, tu peux la garder. Sinon, passe à OpenRouter, gratuite aussi.',
    keyUrl: 'https://console.groq.com/keys',
    keySite: 'console.groq.com',
    data: 'Groq s’engage à ne pas entraîner d’IA avec tes textes. Il peut les garder 30 jours en cas de panne ou d’abus, aux États-Unis.',
  },
  mistral: {
    name: 'Mistral',
    pitch: 'Mistral est devenue payante : sans crédits achetés chez eux, ta clé est refusée. Passe à OpenRouter, gratuite.',
    keyUrl: 'https://console.mistral.ai/api-keys',
    keySite: 'console.mistral.ai',
    data: 'Dans ton compte Mistral, rubrique Privacy, tu choisis si tes textes peuvent servir à entraîner son IA.',
  },
} as const

export type OnlineAI = keyof typeof onlineAIs
export const isOnlineAI = (kind: AiKind): kind is OnlineAI => kind in onlineAIs

/** Les IA en ligne à montrer : OpenRouter, plus l'ancienne si sa clé est déjà enregistrée. */
export const choicesFor = (saved: AiKind, keySet: boolean): OnlineAI[] =>
  keySet && isOnlineAI(saved) && saved !== 'openrouter' ? ['openrouter', saved] : ['openrouter']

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
