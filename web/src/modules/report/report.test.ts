import { afterEach, describe, expect, it, vi } from 'vitest'
import { browserName, reportBody, reportLines, sendReport, type Draft } from './report'

const draft: Draft = { kind: 'bug', message: '  Le son coupe  ', email: '', withDetails: false }
const details = [{ label: 'Version', value: 'v0.9.37' }]

afterEach(() => vi.unstubAllGlobals())

describe('ce qui part', () => {
  it('sans accord : seulement le type et le message', () => {
    expect(reportBody(reportLines(draft, details))).toEqual({ Type: 'Un souci', Message: 'Le son coupe' })
  })
  it('avec accord : les détails et l’adresse de réponse', () => {
    expect(reportBody(reportLines({ ...draft, kind: 'idea', email: ' a@b.fr ', withDetails: true }, details)))
      .toEqual({ Type: 'Une idée', Message: 'Le son coupe', email: 'a@b.fr', Version: 'v0.9.37' })
  })
})

it.each([
  ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0', 'Edge 143 · Windows'],
  ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36', 'Chrome 143 · Windows'],
  ['Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1', 'Safari 26 · iPhone'],
  ['Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0', 'Firefox 140 · Linux'],
  ['', '?'],
])('navigateur %#', (ua, name) => expect(browserName(ua)).toBe(name))

describe('envoi', () => {
  const lines = reportLines(draft, [])
  const answer = (status: number, body: unknown = {}) => vi.fn(async (_url: string, _init: RequestInit) => new Response(JSON.stringify(body), { status }))

  it('envoie exactement les lignes affichées', async () => {
    const f = answer(200)
    vi.stubGlobal('fetch', f)
    await sendReport(lines)
    expect(JSON.parse(f.mock.calls[0][1].body as string)).toEqual(reportBody(lines))
  })
  it.each([
    [429, {}, /Trop de messages/],
    [422, { errors: [{ field: 'email' }] }, /adresse e-mail/],
    [500, {}, /un peu plus tard/],
  ])('erreur %i', async (status, body, text) => {
    vi.stubGlobal('fetch', answer(status, body))
    await expect(sendReport(lines)).rejects.toThrow(text)
  })
  it('sans Internet', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch') }))
    await expect(sendReport(lines)).rejects.toThrow(/connexion à Internet/)
  })
})
