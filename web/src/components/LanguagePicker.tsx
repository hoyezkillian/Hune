// Choix de la langue : noms entiers dans les Réglages, « FR EN » dans l'en-tête du site.
import { useState } from 'react'
import { setLanguage } from '../core/language'
import { language, languages, type Language } from '../i18n'

export function LanguagePicker({ short = false }: { short?: boolean }) {
  const [error, setError] = useState<string | null>(null)

  async function choose(l: Language) {
    if (l === language) return
    setError(null)
    try {
      await setLanguage(l)
    } catch (e) {
      setError((e as Error).message)
    }
  }

  return (
    <>
      <div className={`segmented ${short ? 'language-short' : ''}`} role="group" aria-label="Langue">
        {languages.map((l) => (
          <button key={l.id} type="button" lang={l.id} className={l.id === language ? 'is-active' : ''} aria-pressed={l.id === language} aria-label={l.label} onClick={() => void choose(l.id)}>
            {short ? l.id.toUpperCase() : l.label}
          </button>
        ))}
      </div>
      {error && <p className="small accent-text-warn" role="alert">{error}</p>}
    </>
  )
}
