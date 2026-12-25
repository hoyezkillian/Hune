import { describe, expect, it } from 'vitest'
import { catalogue, report } from './missing.ts'
import { translate } from './messages.ts'

const read = (code: string) => {
  const r = translate(code, '/web/src/a.tsx')!
  return { texts: r.messages.map((m) => m.text), code: r.code.replace(/^import[^;]*;/, '') }
}

describe('repérage des textes', () => {
  it('prend une phrase entière, avec ce qui change', () => {
    expect(read('const a = `Fermer ${n} applis`')).toEqual({ texts: ['Fermer {0} applis'], code: 'const a = __t("Fermer {0} applis", (n))' })
  })

  it('garde les éléments à leur place dans la phrase', () => {
    const r = read('const a = <p>Va dans <b>Réglages</b> pour {n} choses.</p>')
    expect(r.texts).toEqual(['Va dans {0} pour {1} choses.', 'Réglages'])
    expect(r.code.replaceAll(' ,', ',')).toBe('const a = <p>{__x("Va dans {0} pour {1} choses.", <b>{__t("Réglages")}</b>, (n))}</p>')
  })

  it('garde la marque du pluriel et l’espace d’avant les signes', () => {
    const r = read('const a = <p><b>{n}</b> : onglet{s} évité{s}</p>')
    expect(r.texts).toEqual([': onglet{0} évité{1}'])
    expect(r.code.replaceAll(' ,', ',')).toBe('const a = <p><b>{n}</b>{__x(" : onglet{0} évité{1}", (s), (s))}</p>')
  })

  it('laisse ce qui ne se lit pas', () => {
    expect(read('const a = <a className="button button-sm" href="#/x" data-x="Un mot">{x === "Un mot" ? 1 : f(`${n}px`)}</a>').texts).toEqual([])
  })

  it('lit les attributs et les espaces insécables', () => {
    expect(read('const a = <a title="Ça&nbsp;va ?" />').texts).toEqual(['Ça va ?'])
  })
})

describe('traductions', () => {
  it('sont complètes : chaque texte a son anglais (liste : npm run i18n)', () => {
    const { missing, unused } = report()
    expect({ missing, unused }).toEqual({ missing: [], unused: [] })
  })
  it('n’inventent pas de {0} absent du français', () => {
    const holes = (s: string) => [...s.matchAll(/\{\d+\}/g)].map((m) => m[0])
    expect([...catalogue()].filter(([fr, en]) => holes(en).some((h) => !holes(fr).includes(h)))).toEqual([])
  })
})
