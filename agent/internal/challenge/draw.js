// Le dessin du panneau de défi, en SVG. Un seul fichier pour les deux côtés : la page que lit OBS
// (page.html l'intègre) et l'aperçu de HUNE Studio (web/src/modules/stream/panelDraw.ts l'importe).
// Aucun texte affiché ici : les mots arrivent par `words`. Les mesures sont en « em », la taille
// d'un texte normal ; tout grandit ensemble jusqu'à remplir le cadre.

const faces = {
  serif: 'Georgia, serif', sans: 'Segoe UI, Inter, system-ui, sans-serif',
  montserrat: 'hune-montserrat, sans-serif', poppins: 'hune-poppins, sans-serif', bebas: 'hune-bebas, sans-serif', anton: 'hune-anton, sans-serif',
  bangers: 'hune-bangers, sans-serif', marker: 'hune-marker, sans-serif', pacifico: 'hune-pacifico, cursive', mono: 'hune-mono, monospace',
}
export const face = (font) => faces[font] || faces.sans
const LINE = 1.18
const wide = new Set(['title', 'text', 'bar', 'games'])
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const n = (v) => Math.round(v * 1000) / 1000
const lum = (hex) => [.299, .587, .114].reduce((s, k, i) => s + parseInt(hex.slice(1 + 2 * i, 3 + 2 * i), 16) * k, 0)

export function clockText(ms) {
  const s = Math.floor(ms / 1000)
  return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map((v) => String(v).padStart(2, '0')).join(':')
}

/**
 * @param view    le défi (GET /api/challenge)
 * @param width   largeur du cadre, en pixels
 * @param height  hauteur du cadre
 * @param words   les mots de la page, dans la langue de Hune
 * @param measure largeur d'un texte à 100 px : (texte, police, graisse) => pixels
 * @param options picture : adresse de l'image de fond ('' : la page la pose elle-même) ;
 *                cover : adresse de l'image d'un jeu ; clip : préfixe des identifiants
 */
export function drawPanel(view, width, height, words, measure, options = {}) {
  const look = view.look, W = Math.max(1, width), H = Math.max(1, height), font = face(look.font)
  const picture = view.picture && view.picture.id ? view.picture : null
  const cover = options.cover || ((g) => g.image || (g.appId ? `https://cdn.cloudflare.steamstatic.com/steam/apps/${g.appId}/header.jpg` : ''))
  const prefix = options.clip || 'p'
  let clips = 0

  // Le cadre : tout l'espace, ou la forme de l'image importée, jamais déformée.
  let frame = { x: 0, y: 0, w: W, h: H }
  if (picture) {
    const w = Math.min(W, H * picture.ratio), h = w / picture.ratio
    frame = { x: (W - w) / 2, y: (H - h) / 2, w, h }
  }

  const solid = !picture && look.background && look.opacity >= 40
  const light = solid && lum(look.background) > 150
  const ink = light ? '#141413' : '#ffffff'
  const paint = (b) => (b.color === 'accent' ? look.accent : b.color || ink)
  // Un texte qui se confondrait avec ce qu'il y a derrière reçoit un liseré de l'autre clarté.
  const outline = (color, b) => {
    const back = b.plate ? 255 - (lum(color) > 128 ? 255 : 0) : solid ? lum(look.background) : -1
    return back < 0 || Math.abs(lum(color) - back) < 80 ? (lum(color) > 128 ? '#000000' : '#ffffff') : ''
  }

  const now = view.games.find((g) => g.id === view.current)
  const over = (g) => g.total > 0 && g.done >= g.total
  const unit = view.unit || 'boss'
  const of = (a, b) => (b > 0 ? `${a} / ${b}` : String(a))
  const counter = (id) => view.counters.find((c) => c.id === id)
  const allDone = view.games.reduce((s, g) => s + g.done, 0)
  const allTotal = view.games.length && view.games.every((g) => g.total > 0) ? view.games.reduce((s, g) => s + g.total, 0) : 0

  // Une ligne : t texte, s taille, w graisse, c couleur, sp espacement, up majuscules, wrap coupe aux mots.
  const small = (t, c) => ({ t, s: .78, w: 500, sp: .04, up: true, c, o: c ? 1 : .88 })
  const big = (t, more) => ({ t: String(t), s: 2.2, w: 700, ...more })
  const strong = (t) => ({ t, s: 1.3, w: 700, wrap: true })

  /** Ce que dit un bloc. null : rien à dire pour l'instant (aucun jeu, compteur supprimé). */
  function lines(b) {
    const label = (t) => (b.text === '-' ? [] : [small(b.text || t)])
    const a = counter(b.counter), z = counter(b.versus)
    switch (b.kind) {
      case 'title': return [{ t: b.text || words.title, s: 2.6, w: 700, sp: .02, up: true, wrap: true, shrink: .5 }]
      case 'text': return b.text ? [{ t: b.text, s: 1.05, w: 500, sp: .03, wrap: true }] : null
      case 'game': { const name = now ? now.name : view.playing; return name ? [strong(name), ...(b.text ? [small(b.text)] : [])] : null }
      case 'attempt': return [big(view.attempt), ...label(words.attempt)]
      case 'counter': return a ? [big(of(a.value, a.goal)), ...label(a.name)] : null
      case 'boss': return now ? [big(of(now.done, now.total)), ...label(unit)] : null
      case 'total': return view.games.length ? [big(of(allDone, allTotal)), ...label(`${words.total} ${unit}`)] : null
      case 'done': return view.games.length ? [big(`${view.games.filter(over).length} / ${view.games.length}`), ...label(words.games)] : null
      case 'last': return [...label(view.unit ? `${words.lastOther} : ${view.unit}` : words.last), strong(view.last || (allDone ? '—' : words.none))]
      case 'versus': return a && z ? [big(`${a.value} – ${z.value}`), ...label(`${a.name} – ${z.name}`)] : null
      case 'ratio': return a && z ? [big(`${a.value + z.value ? Math.round((100 * a.value) / (a.value + z.value)) : 0} %`), ...label(a.name)] : null
      case 'clock': return [big(clockText(view.elapsedMs), { live: 'clock' }), ...(b.text ? label('') : [])]
      case 'hour': return [big(options.hour || '21:30', { live: 'hour' }), ...(b.text ? label('') : [])]
      default: return null
    }
  }

  const wide100 = (l, t) => measure(l.up ? t.toUpperCase() : t, font, l.w) / 100 + t.length * (l.sp || 0)
  function wrap(l, max) {
    let size = l.s
    if (l.shrink && !look.free && wide100(l, l.t) * size > max) size = Math.max(l.s * l.shrink, max / wide100(l, l.t)) // un long titre ne rapetisse pas le reste
    const rows = []
    for (const word of l.t.split(' ')) {
      const last = rows.length - 1
      if (l.wrap && last >= 0 && wide100(l, `${rows[last]} ${word}`) * size <= max + .001) rows[last] += ` ${word}`
      else if (l.wrap || last < 0) rows.push(word)
      else rows[last] += ` ${word}`
    }
    return rows.map((t) => ({ ...l, t, s: size, width: wide100(l, t) * size }))
  }

  const text = (l, x, y, anchor, color, edge) => {
    const t = l.up ? l.t.toUpperCase() : l.t
    return `<text x="${n(x)}" y="${n(y)}" font-size="${n(l.s)}" font-weight="${l.w}"${l.sp ? ` letter-spacing="${n(l.sp * l.s)}"` : ''} text-anchor="${anchor}" fill="${color}"${l.o && l.o < 1 && !edge ? ` opacity="${l.o}"` : ''}${edge ? ` stroke="${edge}" stroke-opacity=".8" stroke-width="${n(l.s * .16)}" stroke-linejoin="round" paint-order="stroke"` : ''}${l.live ? ` data-live="${l.live}"` : ''}>${esc(t)}</text>`
  }

  /** Un bloc prêt à poser : sa taille, et comment le dessiner dans la place qu'on lui donne. */
  function piece(b, max, rowsOfGames) {
    const color = paint(b), edge = outline(color, b)
    if (b.kind === 'image') {
      if (!b.image) return null
      const w = Math.min(max, 5 * Math.sqrt(b.ratio || 1)), h = w / (b.ratio || 1)
      return { w, h, small: 99, draw: () => `<image href="${esc(b.image)}" width="${n(w)}" height="${n(h)}"/>` }
    }
    if (b.kind === 'cover') {
      if (!now) return null
      const w = Math.min(max, 9)
      return { w, h: (w * 215) / 460, small: 99, draw: () => vignette(now, w, false) }
    }
    if (b.kind === 'bar') {
      const c = counter(b.counter), done = c ? c.value : allDone, goal = c ? c.goal : allTotal
      if (!(goal > 0)) return null
      const part = Math.min(1, done / goal), label = b.text === '-' ? null : small(b.text || (c ? c.name : `${words.total} ${unit}`)), end = small(of(done, goal))
      const top = label ? 1.05 : 0
      return {
        w: Math.max(label ? wrap(label, 1e9)[0].width + wrap(end, 1e9)[0].width + 1 : 6, 12), h: top + .7, small: label ? .78 : 99, stretch: true,
        draw: (w) => `${label ? text(label, 0, .7, 'start', ink, outline(ink, b)) + text(end, w, .7, 'end', ink, outline(ink, b)) : ''}<rect y="${top}" width="${n(w)}" height=".7" rx=".35" fill="${ink}" fill-opacity=".25"${edge ? ` stroke="${edge}" stroke-opacity=".5" stroke-width=".06"` : ''}/><rect y="${top}" width="${n(Math.max(part ? .7 : 0, w * part))}" height=".7" rx=".35" fill="${b.color ? color : look.accent}"/>`,
      }
    }
    if (b.kind === 'games') {
      const list = view.games, cell = 7.2, gap = .7, cellH = 3.37 + 2.75
      if (!list.length) return null
      const natural = (r) => Math.ceil(list.length / r) * (cell + gap) - gap
      let rows = rowsOfGames || 1
      if (!rowsOfGames) while (rows < 4 && rows < list.length && max / natural(rows) < .62) rows++
      const per = Math.ceil(list.length / rows), k = Math.min(1, max / natural(rows))
      return {
        w: natural(rows) * k, h: (rows * (cellH + .5) - .5) * k, small: .68 * k,
        draw: () => `<g transform="scale(${n(k)})">${list.map((g, i) => {
          const row = Math.floor(i / per), inRow = Math.min(per, list.length - row * per)
          const x = (natural(rows) - (inRow * (cell + gap) - gap)) / 2 + (i % per) * (cell + gap), y = row * (cellH + .5)
          const on = g === now, tint = on ? look.accent : ink, side = outline(tint, b)
          const fit = (l) => { const w = wide100(l, l.t) * l.s; return w > cell ? { ...l, s: Math.max(l.s * .7, (l.s * cell) / w) } : l }
          let name = fit({ t: g.name, s: .85, w: 600 })
          while (name.t.length > 3 && wide100(name, name.t) * name.s > cell) name = { ...name, t: `${name.t.replace(/…$/, '').slice(0, -1).trimEnd()}…` }
          return `<g transform="translate(${n(x)} ${n(y)})" opacity="${on || over(g) ? 1 : .85}">${vignette(g, cell, on)}${text(name, cell / 2, 4.3, 'middle', tint, side)}${text({ t: of(g.done, g.total), s: .78, w: 600 }, cell / 2, 5.25, 'middle', ink, outline(ink, b))}${text({ t: over(g) ? words.done : on ? words.now : words.todo, s: .66, w: 500, up: true, sp: .06 }, cell / 2, 6.05, 'middle', tint, side)}</g>`
        }).join('')}</g>`,
      }
    }
    const said = lines(b)
    if (!said) return null
    const rows = said.flatMap((l) => wrap(l, max))
    const w = Math.max(...rows.map((l) => l.width)), h = rows.reduce((s, l) => s + l.s * LINE, 0)
    return {
      w, h, small: Math.min(...rows.map((l) => l.s)),
      draw: (space) => {
        const [x, anchor] = b.align === 'left' ? [0, 'start'] : b.align === 'right' ? [space, 'end'] : [space / 2, 'middle']
        let y = 0
        return rows.map((l) => { const out = text(l, x, y + l.s * .93, anchor, color, edge); y += l.s * LINE; return out }).join('')
      },
    }
  }

  function vignette(g, w, on) {
    const h = (w * 215) / 460, id = `${prefix}c${clips++}`, src = cover(g)
    const letters = g.name.split(/\s+/).map((v) => (/^([IVX]+|\d+)$/.test(v) ? v : v[0])).join('').slice(0, 5)
    return `<clipPath id="${id}"><rect width="${n(w)}" height="${n(h)}" rx=".25"/></clipPath><g clip-path="url(#${id})"><rect width="${n(w)}" height="${n(h)}" fill="#6f6f6c"/>${text({ t: letters, s: h * .36, w: 700, up: true }, w / 2, h * .63, 'middle', '#ffffff', '')}${src ? `<image href="${esc(src)}" width="${n(w)}" height="${n(h)}" preserveAspectRatio="xMidYMid slice"/>` : ''}</g>${on ? `<rect x="-.12" y="-.12" width="${n(w + .24)}" height="${n(h + .24)}" rx=".35" fill="none" stroke="${look.accent}" stroke-width=".16"/>` : ''}`
  }

  const boxes = {}
  let body = '', smallest = Infinity, em = 0
  const plate = (b, x, y, w, h, k) => (b.plate ? `<rect x="${n(x - .4 * k)}" y="${n(y - .25 * k)}" width="${n(w + .8 * k)}" height="${n(h + .5 * k)}" rx="${n(.4 * k)}" fill="${lum(paint(b)) > 128 ? '#000000' : '#ffffff'}" fill-opacity=".72"/>` : '')
  /** Pose un bloc : k pixels par em, x et y en pixels, w la largeur donnée. */
  const put = (b, p, x, y, w, k) => {
    body += `${plate(b, x, y, w, p.h * k, k)}<g data-id="${esc(b.id)}" transform="translate(${n(x)} ${n(y)}) scale(${n(k)})">${p.draw(w / k)}</g>`
    smallest = Math.min(smallest, p.small * k)
  }
  const shown = view.blocks.filter((b) => !b.hidden)

  if (look.free) { // chaque bloc dans son cadre, aussi grand que possible
    for (const b of shown) {
      const r = b.at || { x: .3, y: .3, w: .4, h: .2 }
      const box = { x: frame.x + r.x * frame.w, y: frame.y + r.y * frame.h, w: r.w * frame.w, h: r.h * frame.h }
      boxes[b.id] = r
      let best = null, bestK = 0
      const whole = piece(b, 1e9, 1)
      if (!whole) continue
      const pad = b.plate ? [.8, .5] : [0, 0] // le fond du texte reste dans le cadre
      const tries = b.kind === 'games' ? [1, 2, 3, 4] : [1, 1.05, 1.3, 1.6, 2, 2.4, 3, 3.6, 4.5, 6]
      for (const t of tries) {
        const p = b.kind === 'games' ? piece(b, 1e9, t) : piece(b, whole.w / t)
        const k = Math.min(p.stretch ? 1e9 : box.w / (p.w + pad[0]), box.h / (p.h + pad[1]))
        if (k > bestK * 1.02) { best = p; bestK = k }
      }
      if (best.stretch) bestK = Math.min(bestK, box.w / 8)
      const inner = box.w - pad[0] * bestK, w = best.stretch || (b.kind !== 'image' && b.kind !== 'cover' && b.kind !== 'games') ? inner : best.w * bestK
      if (b.plate && !best.stretch) { // le fond suit le texte, pas tout le cadre
        const tight = Math.min(inner, best.w * bestK)
        put(b, best, box.x + (b.align === 'left' ? pad[0] / 2 * bestK : b.align === 'right' ? box.w - tight - pad[0] / 2 * bestK : (box.w - tight) / 2), box.y + (box.h - best.h * bestK) / 2, tight, bestK)
      } else put(b, best, box.x + (box.w - w) / 2, box.y + (box.h - best.h * bestK) / 2, w, bestK)
    }
    em = Math.min(frame.w / 30, frame.h / 14)
  } else { // rangés tout seuls : les lignes larges seules, les autres côte à côte
    const pad = .9 + look.border / 100, gapY = .75, gapX = 1.5
    const arrange = (u) => {
      const inner = frame.w / u - 2 * pad, rows = []
      if (inner < 3) return null
      for (const b of shown) {
        const z = b.size / 100, extra = b.plate ? .8 : 0, p = piece(b, inner / z - extra)
        if (!p) continue
        const it = { b, p, z, w: (p.w + extra) * z, h: (p.h + (b.plate ? .5 : 0)) * z }
        const last = rows[rows.length - 1], full = wide.has(b.kind)
        if (!full && last && !last.full && last.w + gapX + it.w <= inner) { last.items.push(it); last.w += gapX + it.w; last.h = Math.max(last.h, it.h) } else rows.push({ full, items: [it], w: it.w, h: it.h })
      }
      const w = Math.max(0, ...rows.map((r) => r.w)), h = rows.reduce((s, r) => s + r.h + gapY, -gapY)
      return w <= inner + .01 && h <= frame.h / u - 2 * pad + .01 ? { rows, h, inner } : null
    }
    let low = 2, high = 300
    for (let i = 0; i < 16; i++) { const mid = (low + high) / 2; if (arrange(mid)) low = mid; else high = mid }
    em = low
    const done = arrange(low)
    let y = done ? frame.y + (frame.h - done.h * em) / 2 : 0
    for (const r of done ? done.rows : []) {
      let x = frame.x + (frame.w - r.w * em) / 2
      r.items.forEach((it, i) => {
        const k = em * it.z, extra = it.b.plate ? .8 * k : 0, w = it.p.stretch ? done.inner * em - extra : it.p.w * k
        const left = it.p.stretch ? frame.x + pad * em : x, top = y + ((r.h - it.h) / 2) * em
        if (i) body += `<line x1="${n(x - (gapX / 2) * em)}" x2="${n(x - (gapX / 2) * em)}" y1="${n(y)}" y2="${n(y + r.h * em)}" stroke="${ink}" stroke-opacity=".3" stroke-width="${n(em * .06)}"/>`
        put(it.b, it.p, left + extra / 2, top + (it.b.plate ? .25 * k : 0), w, k)
        boxes[it.b.id] = { x: (left - frame.x) / frame.w, y: (top - frame.y) / frame.h, w: (w + extra) / frame.w, h: (it.h * em) / frame.h }
        x += (it.w + gapX) * em
      })
      y += (r.h + gapY) * em
    }
  }

  const radius = Math.min(frame.w / 2, frame.h / 2, (em * look.radius) / 100), border = (em * look.border) / 100
  const rect = (inset, more) => `<rect x="${n(frame.x + inset)}" y="${n(frame.y + inset)}" width="${n(Math.max(0, frame.w - 2 * inset))}" height="${n(Math.max(0, frame.h - 2 * inset))}" rx="${n(Math.max(0, radius - inset))}" ${more}/>`
  const back = picture
    ? options.picture ? `<clipPath id="${prefix}b">${rect(0, '')}</clipPath><image href="${esc(options.picture)}" x="${n(frame.x)}" y="${n(frame.y)}" width="${n(frame.w)}" height="${n(frame.h)}" preserveAspectRatio="none" clip-path="url(#${prefix}b)"/>` : ''
    : look.background ? rect(0, `fill="${look.background}" fill-opacity="${look.opacity / 100}"`) : ''
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${n(W)}" height="${n(H)}" viewBox="0 0 ${n(W)} ${n(H)}" font-family="${font}" style="font-variant-numeric:tabular-nums">${back}${body}${border ? rect(border / 2, `fill="none" stroke="${look.accent}" stroke-width="${n(border)}"`) : ''}</svg>`
  return { svg, boxes, frame, radius, smallest: Number.isFinite(smallest) ? smallest : 0 }
}
