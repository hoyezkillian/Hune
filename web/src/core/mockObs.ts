// Scènes OBS de la démo : de fausses scènes qu'on peut vraiment manipuler (rien n'est enregistré).
import { demoChallenge } from './mockChallenge'
import type { Challenge, ObsChatLook, ObsDecor, ObsChoice, ObsItem, ObsItemChange, ObsKind, ObsRect, ObsSource, ObsState } from './types'

const full: ObsRect = { x: 0, y: 0, w: 1, h: 1 }
const cam: ObsRect = { x: 0.72, y: 0.72, w: 0.26, h: 0.26 }
const chatLook: ObsChatLook = { background: '#0b0b0a', opacity: 60, size: 28, fade: 0, commands: false, bubbles: false, names: '', border: 0, color: '#ffffff', radius: 50, top: false }
const noDecor: ObsDecor = { border: 0, color: '#ffffff', radius: 0, fade: 0, opacity: 100 }
const challengePlace: ObsRect = { x: 0.02, y: 0.04, w: 0.4, h: 0.36 }
const chatPlace: ObsRect = { x: 0.72, y: 0.04, w: 0.26, h: 0.62 }
const line: ObsRect = { x: 0.15, y: 0.42, w: 0.7, h: 0.16 }
const item = (id: number, name: string, kind: ObsKind, rect: ObsRect | null = full, shared: string[] = []): ObsItem =>
  ({ id, name, kind, visible: true, rect, ratio: rect && kind === 'text' ? (rect.w / rect.h) * (16 / 9) : 16 / 9, shared, crop: { l: 0, t: 0, r: 0, b: 0 }, stretched: false, chat: kind === 'chat' ? chatLook : null, decor: ['text', 'color', 'chat', 'challenge'].includes(kind) ? null : noDecor })

// Noms écrits comme des valeurs, jamais comme des clés : une clé ne se traduit pas, et la scène reste vide en anglais.
const chatLines: [string, string, string][] = [
  ['m0nkey', '#7ab8ff', 'on part sur Malenia ce soir ?'], ['lea_gg', '#ff9ccb', 'le son est nickel'], ['Nox', '#b9e06a', 'esquive à gauche !!'], ['Pixeline', '#ffffff', 'première fois ici, sympa le live'],
]
const texts: Record<string, string> = Object.fromEntries([['Texte', 'Ça commence bientôt'], ['Texte 2', 'Je reviens tout de suite']])
const colors: Record<string, string> = {}
const picked: Record<string, string | number> = Object.fromEntries([['Écran', 'left'], ['Jeu', ''], ['Webcam', 'cam'], ['Micro', 'usb'], ['Son du PC', 'default']])

const devices = {
  mic: [['default', 'Par défaut', 'celui choisi dans Windows'], ['usb', 'Blue Yeti', ''], ['cam', 'Logitech C920', '']],
  desktop: [['default', 'Par défaut', 'celui choisi dans Windows'], ['headset', 'Casque HyperX', ''], ['speakers', 'Enceintes Realtek', '']],
  media: [],
}

const choices: Partial<Record<ObsKind, Omit<ObsChoice, 'current'>[]>> = {
  screen: [
    { value: 'main', label: 'Écran principal', detail: 'DELL · 2560 × 1440', screen: { x: 0, y: 0, w: 2560, h: 1440 } },
    { value: 'left', label: 'Écran de gauche', detail: 'LG · 1920 × 1080', screen: { x: -1920, y: 240, w: 1920, h: 1080 } },
  ],
  game: [
    { value: '', label: 'Détection automatique', detail: 'le jeu en plein écran', screen: null },
    { value: 'er', label: 'ELDEN RING', detail: 'eldenring', screen: null },
  ],
  window: [
    { value: 'yt', label: 'YouTube', detail: 'chrome', screen: null },
    { value: 'dc', label: 'Discord', detail: 'Discord', screen: null },
  ],
  webcam: [{ value: 'cam', label: 'Logitech C920', detail: '', screen: null }, { value: 'virt', label: 'OBS Virtual Camera', detail: '', screen: null }],
}

let state: ObsState = {
  connected: true, error: '', running: true, window: 'hidden', streaming: false, video: false, width: 1920, height: 1080, current: 'En jeu',
  scenes: [
    { name: 'Ça commence', items: [item(2, 'Texte', 'text', line), item(1, 'Fond', 'color')] },
    { name: 'En jeu', items: [item(2, 'Webcam', 'webcam', cam, ['Discussion']), item(1, 'Jeu', 'game')] },
    { name: 'Mon écran', items: [item(1, 'Écran', 'screen')] },
    { name: 'Discussion', items: [item(1, 'Webcam', 'webcam', full, ['En jeu'])] },
    { name: 'Pause', items: [item(2, 'Texte 2', 'text', line), item(1, 'Fond 2', 'color')] },
  ],
  sounds: [
    { name: 'Micro', kind: 'mic', muted: false, volume: 85 },
    { name: 'Son du PC', kind: 'desktop', muted: false, volume: 60 },
  ],
  transition: 'Fondu', transitions: ['Coupure', 'Fondu'],
  kinds: ['screen', 'game', 'window', 'webcam', 'chat', 'challenge', 'text', 'image', 'web'],
  favorites: ['En jeu', 'Pause'],
}

const listeners = new Set<() => void>()
const update = (next: Partial<ObsState>) => { state = { ...state, ...next }; listeners.forEach((l) => l()) }
const editItems = (scene: string, f: (items: ObsItem[]) => ObsItem[]) =>
  update({ scenes: state.scenes.map((s) => (s.name === scene ? { ...s, items: f(s.items) } : s)) })

type Body = { on?: boolean; template?: string; show?: boolean; device?: string | number; scene: string; id: number; name: string; kind: ObsKind; text?: string; muted?: boolean; volume?: number } & ObsItemChange

function apply(method: string, path: string, b: Body): unknown {
  const url = new URL(path, 'http://demo')
  const scene = url.searchParams.get('scene') ?? b?.scene
  switch (`${method} ${url.pathname}`) {
    case 'POST /window': update({ window: b.show ? 'shown' : 'hidden' }); return
    case 'POST /switch': update({ current: b.scene }); return
    case 'PUT /favorite': {
      const others = state.favorites.filter((f) => f !== b.scene)
      update({ favorites: b.on ? [...others, b.scene] : others })
      return
    }
    case 'POST /scenes': {
      if (b.template !== 'end') break
      const name = 'Fin'
      if (!state.scenes.some((s) => s.name === name)) update({ scenes: [...state.scenes, { name, items: [item(1, 'Fond 2', 'color')] }] })
      return { scenes: [name], warnings: [] }
    }
    case 'PUT /transition': update({ transition: b.name }); return
    case 'PUT /sound': if (b.device !== undefined) picked[b.name] = b.device; update({ sounds: state.sounds.map((s) => (s.name === b.name ? { ...s, muted: b.muted ?? s.muted, volume: b.volume ?? s.volume } : s)) }); return
    case 'PUT /items':
      editItems(scene, (items) => {
        const i = items.findIndex((x) => x.id === b.id)
        if (i < 0) return items
        const it = { ...items[i], visible: b.visible ?? items[i].visible, rect: b.rect ?? items[i].rect, crop: b.crop ?? items[i].crop, stretched: b.stretch ?? items[i].stretched, chat: b.chat ?? items[i].chat, decor: b.decor ?? items[i].decor }
        if (it.rect && it.decor) it.ratio = (16 / 9) * (1 - it.crop.l - it.crop.r) / (1 - it.crop.t - it.crop.b)
        if (b.choice !== undefined) picked[it.name] = b.choice
        if (b.text !== undefined) texts[it.name] = b.text
        if (b.color !== undefined) colors[it.name] = b.color
        const rest = items.filter((x) => x.id !== b.id)
        rest.splice(Math.max(0, Math.min(rest.length, i - (b.move ?? 0))), 0, it)
        return rest
      })
      return
    case 'DELETE /scenes': {
      const i = state.scenes.findIndex((s) => s.name === scene)
      const scenes = state.scenes.filter((s) => s.name !== scene)
      if (i >= 0 && scenes.length > 0) update({ scenes, current: state.current === scene ? scenes[Math.min(i, scenes.length - 1)].name : state.current })
      return
    }
    case 'DELETE /items': editItems(scene, (items) => items.filter((x) => x.id !== Number(url.searchParams.get('id')))); return
    case 'POST /items': {
      const names: Partial<Record<ObsKind, string>> = { screen: 'Écran', game: 'Jeu', window: 'Fenêtre', webcam: 'Webcam', chat: 'Chat', challenge: 'Défi', text: 'Texte' }
      const base = names[b.kind]
      if (!base) break
      const used = state.scenes.flatMap((s) => s.items.map((i) => i.name))
      let name = base
      for (let n = 2; used.includes(name); n++) name = `${base} ${n}`
      const id = Math.max(0, ...(state.scenes.find((s) => s.name === scene)?.items ?? []).map((i) => i.id)) + 1
      const needsChoice = b.kind === 'screen' || b.kind === 'window' || b.kind === 'webcam'
      if (b.text) texts[name] = b.text
      editItems(scene, (items) => [{ ...item(id, name, b.kind, b.kind === 'webcam' ? cam : b.kind === 'chat' ? chatPlace : b.kind === 'challenge' ? challengePlace : b.kind === 'text' ? line : full), visible: !needsChoice }, ...items])
      return { id, name, needsChoice }
    }
  }
  throw new Error('Disponible dans l’application (.exe) : ici, ce sont des données de démo.')
}

demoChallenge.subscribe(() => update({ scenes: state.scenes.map((s) => ({ ...s })) })) // les aperçus se redessinent

export const demoObs = {
  get state() { return state },
  subscribe: (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } },
  send: async <T>(method: string, path: string, body?: unknown) => apply(method, path, body as Body) as T,
}

export function demoSource(name: string): ObsSource {
  const sound = state.sounds.find((s) => s.name === name)
  if (sound) return { kind: sound.kind === 'media' ? '' : sound.kind, text: '', color: '', url: '', choices: devices[sound.kind].map(([value, label, detail]) => ({ value, label, detail, screen: null, current: picked[name] === value })) }
  const kind = state.scenes.flatMap((s) => s.items).find((i) => i.name === name)?.kind ?? ''
  return { kind, text: texts[name] ?? '', color: colors[name] ?? '#ffffff', url: '', choices: (kind && choices[kind] ? choices[kind] : []).map((c) => ({ ...c, current: picked[name] === c.value })) }
}

/** Contour, coins, fondu et opacité, comme l'agent les dessine pour OBS (live/decor.go). */
function dress(r: ObsRect, d: ObsDecor, n: number, body: string): string {
  if (!d.border && !d.radius && !d.fade && d.opacity === 100) return body
  const x = r.x * 160, y = r.y * 90, w = r.w * 160, h = r.h * 90, side = Math.min(w, h)
  const b = (d.fade ? 0 : d.border / 1000) * side, f = (d.fade / 100) * side, round = Math.max(d.radius / 100, Math.min(0.5, d.fade / 100)) * side
  const box = (inset: number, more: string) => `<rect x="${x + inset}" y="${y + inset}" width="${Math.max(0, w - 2 * inset)}" height="${Math.max(0, h - 2 * inset)}" rx="${Math.max(0, round - inset)}" ${more}/>`
  return `<defs><filter id="f${n}" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="${f / 4}"/></filter><mask id="m${n}" maskUnits="userSpaceOnUse" x="0" y="0" width="160" height="90">${box(f / 2, `fill="#fff"${f ? ` filter="url(#f${n})"` : ''}`)}</mask></defs>`
    + `<g mask="url(#m${n})" opacity="${d.opacity / 100}">${body}${b ? box(b / 2, `fill="none" stroke="${d.color}" stroke-width="${b}"`) : ''}</g>`
}

/** Le défi, en plus simple que la page donnée à OBS (agent : challenge/page.html). */
function drawChallenge(r: ObsRect, c: Challenge): string {
  const l = c.look, x = r.x * 160, y = r.y * 90, w = r.w * 160, h = r.h * 90, u = Math.min(w / 46, h / 23), cx = x + w / 2
  const show = (p: Challenge['hide'][number]) => !c.hide.includes(p)
  const light = parseInt(l.background.slice(1, 3) || '0', 16) > 150 && l.opacity > 40, ink = light ? '#141413' : '#fff'
  const text = (tx: number, ty: number, size: number, s: string, fill = ink) => `<text x="${tx}" y="${ty}" text-anchor="middle" font-size="${size * u}" font-weight="700" fill="${fill}">${escape(s)}</text>`
  const now = c.games.find((g) => g.id === c.current), done = c.games.reduce((s, g) => s + g.done, 0), total = c.games.reduce((s, g) => s + g.total, 0)
  const facts: [string, string][] = [
    [now?.name ?? '', [c.rule, show('attempt') ? `Tentative ${c.attempt}` : ''].filter(Boolean).join(' · ')],
    [show('last') ? c.last || 'Aucun pour le moment' : `${done} / ${total}`, `Total ${c.unit || 'boss'} : ${done} / ${total}`],
    ...(show('deaths') ? [[String(c.deaths), c.deaths > 1 ? 'morts' : 'mort'] as [string, string]] : []),
  ]
  const cell = w / facts.length
  const games = show('games') && c.games.length > 1 ? c.games.map((g, i) => {
    const gw = (w - 2 * u) / c.games.length, gx = x + u + gw * i, on = g === now
    return `<g opacity="${on ? 1 : 0.75}"><rect x="${gx + 0.4 * u}" y="${y + 13.2 * u}" width="${gw - 0.8 * u}" height="${3.4 * u}" rx="${0.2 * u}" fill="#808080" fill-opacity=".4"${on ? ` stroke="${l.accent}" stroke-width="${0.2 * u}"` : ''}/>${text(gx + gw / 2, y + 15.4 * u, 1.2, g.name.split(' ').map((v) => v[0]).join('').toUpperCase())}${text(gx + gw / 2, y + 18.2 * u, 0.95, g.name.slice(0, 13), on ? l.accent : ink)}${text(gx + gw / 2, y + 19.8 * u, 1, `${g.done} / ${g.total}`)}</g>`
  }).join('') : ''
  return `<g font-family="${l.serif ? 'Georgia, serif' : 'Inter, Segoe UI, sans-serif'}">${l.background ? `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${(l.radius / 100) * u}" fill="${l.background}" fill-opacity="${l.opacity / 100}"/>` : ''}${l.border ? `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${(l.radius / 100) * u}" fill="none" stroke="${l.accent}" stroke-width="${(l.border / 100) * u}"/>` : ''}`
    + `${text(cx, y + 3.8 * u, 3, (c.title || 'Mon défi').toUpperCase())}${text(cx, y + 5.8 * u, 1, c.subtitle.toUpperCase())}${facts.map(([a, b], i) => text(x + cell * (i + 0.5), y + 9.2 * u, 1.5, a) + text(x + cell * (i + 0.5), y + 11.2 * u, 0.95, b.toUpperCase(), l.accent)).join('')}${games}</g>`
}

/** Le chat tel que la page donnée à OBS le dessine (agent : twitch/overlay.html). */
function drawChat(r: ObsRect, look: ObsChatLook): string {
  const px = 90 / 1080, size = look.size * px, x = r.x * 160, y = r.y * 90, w = r.w * 160, h = r.h * 90
  const light = parseInt(look.background.slice(1, 3) || '0', 16) > 150
  const ink = light ? '#141413' : '#fff'
  const wide = Math.max(4, Math.floor((w - size * 1.2) / (size * 0.56)))
  const rows: string[] = []
  for (const [name, color, text] of chatLines) {
    let row = `<tspan fill="${light ? ink : color}">${name}</tspan> : `, length = name.length + 3
    for (const word of text.split(' ')) {
      if (length + word.length > wide) { rows.push(row); row = ''; length = 0 }
      row += `${escape(word)} `
      length += word.length + 1
    }
    rows.push(row)
  }
  const back = `fill="${look.background}" fill-opacity="${look.opacity / 100}"`, edge = look.border ? ` stroke="${look.color}" stroke-width="${(size * look.border) / 100}"` : ''
  const round = (size * look.radius) / 100
  if (look.bubbles) {
    let end = y + h
    return [...chatLines].reverse().map(([name, color, text]) => {
      const tag = !!look.names, tall = size * 1.9, wide = Math.min(w, (text.length + (tag ? 0 : name.length + 3)) * size * 0.56 + size * 1.6)
      const top = end - tall, left = x + (tag ? size * 0.45 : 0)
      end = top - size * (tag ? 1.35 : 0.4)
      if (end < y) return ''
      const label = tag ? `<rect x="${x}" y="${top - size * 1.1}" width="${name.length * size * 0.62 + size * 1.4}" height="${size * 1.5}" rx="${Math.min(round, size * 0.75)}" fill="${look.names}"/><text x="${x + size * 0.7}" y="${top}" font-family="Inter, Segoe UI, sans-serif" font-weight="800" font-size="${size}" fill="#fff">${name}</text>` : ''
      const said = `<text x="${left + size * 0.8}" y="${top + size * 1.35}" font-family="Inter, Segoe UI, sans-serif" font-weight="600" font-size="${size}" fill="${ink}">${tag ? '' : `<tspan fill="${light ? ink : color}">${name}</tspan> : `}${escape(text)}</text>`
      return `<rect x="${left}" y="${top}" width="${wide}" height="${tall}" rx="${Math.min(round, tall / 2)}" ${back}${edge}/>${said}${label}`
    }).join('')
  }
  const shown = rows.slice(-Math.max(1, Math.floor((h - size) / (size * 1.45))))
  const lines = shown.map((l, i) => `<text x="${x + size * 0.6}" y="${y + h - size * 0.7 - (shown.length - 1 - i) * size * 1.45}" font-family="Inter, Segoe UI, sans-serif" font-weight="600" font-size="${size}" fill="${ink}"${look.background ? '' : ` stroke="#000" stroke-width="${size * 0.12}" paint-order="stroke"`}>${l}</text>`).join('')
  return `${look.background || edge ? `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${round}" ${look.background ? back : 'fill="none"'}${edge}/>` : ''}${lines}`
}

const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')

/** Dessin de chaque élément, dans un cadre de 160 × 90 étiré à sa place. */
function draw(i: ObsItem): string {
  switch (i.kind) {
    case 'game':
      return '<rect width="160" height="90" fill="#2a3340"/><circle cx="118" cy="26" r="13" fill="#e8c27a"/><path d="M0 62 32 34 58 58 88 28 128 60 160 42V90H0Z" fill="#1b222c"/><path d="M0 76 44 60 92 74 160 62V90H0Z" fill="#10151c"/><path d="M76 74v-12l3-4 3 4v12z" fill="#d6d5cd"/><rect x="6" y="6" width="44" height="3" rx="1" fill="#b9472f"/><rect x="6" y="11" width="32" height="3" rx="1" fill="#5d8a5a"/>'
    case 'webcam':
      return '<rect width="160" height="90" fill="#4a4d55"/><rect x="104" y="10" width="40" height="34" fill="#5d616b"/><circle cx="80" cy="38" r="16" fill="#d9b99b"/><path d="M62 36a18 18 0 0 1 36 0c-6-8-30-8-36 0Z" fill="#2b2320"/><path d="M44 90c2-24 16-32 36-32s34 8 36 32Z" fill="#23262c"/>'
    case 'screen':
    case 'window':
      return `<rect width="160" height="90" fill="${picked[i.name] === 'main' ? '#26384f' : '#30304a'}"/><rect x="14" y="10" width="92" height="58" rx="2" fill="#f1f0ea"/><rect x="14" y="10" width="92" height="7" fill="#c9c8c0"/><path d="M20 24h50M20 31h72M20 38h64M20 45h70M20 52h40" stroke="#9a9a92" stroke-width="2"/><rect x="92" y="34" width="54" height="40" rx="2" fill="#191918"/><path d="M97 42h24M97 48h36M97 54h18" stroke="#c8c7bf" stroke-width="2"/><rect y="84" width="160" height="6" fill="#16161a"/>`
    case 'color': return '<rect width="160" height="90" fill="#0b0b0a"/>'
    default: return ''
  }
}

export function demoShot(scene: string): string {
  const items = state.scenes.find((s) => s.name === scene)?.items ?? []
  const body = items.filter((i) => i.visible && i.rect).reverse().map((i, n) => {
    const r = i.rect as ObsRect
    if (i.kind === 'text') {
      const t = texts[i.name] ?? ''
      const size = Math.min(r.h * 90 * 0.8, (r.w * 160) / Math.max(1, t.length * 0.54))
      return `<text x="${(r.x + r.w / 2) * 160}" y="${(r.y + r.h / 2) * 90 + size * 0.35}" font-family="Inter, Segoe UI, sans-serif" font-weight="700" font-size="${size}" fill="${colors[i.name] ?? '#fff'}" text-anchor="middle">${escape(t)}</text>`
    }
    if (i.chat) return drawChat(r, i.chat)
    if (i.kind === 'challenge') return drawChallenge(r, demoChallenge.state)
    const c = i.crop
    return dress(r, i.decor ?? noDecor, n, `<svg x="${r.x * 160}" y="${r.y * 90}" width="${r.w * 160}" height="${r.h * 90}" viewBox="${c.l * 160} ${c.t * 90} ${(1 - c.l - c.r) * 160} ${(1 - c.t - c.b) * 90}" preserveAspectRatio="none">${draw(i)}</svg>`)
  }).join('')
  return `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 90"><rect width="160" height="90"/>${body}</svg>`)}`
}
