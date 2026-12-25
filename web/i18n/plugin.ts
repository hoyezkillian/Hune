// Branche la traduction dans Vite (site, .exe et tests).
import type { Plugin } from 'vite'
import { isTranslated, translate } from './messages.ts'

export const i18n = (): Plugin => ({
  name: 'hune-i18n',
  enforce: 'pre',
  transform(code, id) {
    const file = id.split('?')[0]
    if (!isTranslated(file) || id.includes('?')) return null
    const done = translate(code, file)
    return done && { code: done.code, map: done.map }
  },
})
