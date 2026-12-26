// Dessin d'une touche (144 × 144) : une icône, le nom de l'action, et son état.
const icons = {
  scene: '<rect x="42" y="26" width="60" height="38" rx="5"/><path d="M58 74h28M72 64v10"/>',
  mic: '<rect x="62" y="20" width="20" height="34" rx="10"/><path d="M52 44a20 20 0 0 0 40 0M72 64v10M60 74h24"/>',
  sound: '<path d="M50 40v16h12l16 13V27L62 40zM88 38a14 14 0 0 1 0 20M96 30a25 25 0 0 1 0 36"/>',
  'live:stream': '<circle cx="72" cy="48" r="6"/><path d="M58 62a20 20 0 0 1 0-28M86 34a20 20 0 0 1 0 28M48 72a34 34 0 0 1 0-48M96 24a34 34 0 0 1 0 48"/>',
  'live:record': '<circle cx="72" cy="48" r="24"/><circle cx="72" cy="48" r="10" fill="currentColor"/>',
  'live:replay': '<path d="M50 48a22 22 0 1 0 8-17M58 18v14h14M72 36v13l9 6"/>',
  mode: '<path d="M78 18 52 52h20l-6 26 26-34H72z"/>',
  panel: '<rect x="40" y="24" width="64" height="46" rx="6"/><rect x="78" y="32" width="18" height="30" rx="3" fill="currentColor"/>',
  challenge: '<path d="M56 22h32v18a16 16 0 0 1-32 0zM56 28H44c0 12 4 18 14 19M88 28h12c0 12-4 18-14 19M72 56v14M58 74h28"/>',
  off: '<path d="M54 30l36 36M90 30 54 66"/>',
}

const escape = (s) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)

/** Coupe un nom en deux lignes au plus, entre les mots quand c'est possible. */
export function lines(text, max = 14) {
  const out = ['']
  for (const word of text.trim().split(/\s+/)) {
    const line = out[out.length - 1]
    if (line && line.length + 1 + word.length > max) out.push(word)
    else out[out.length - 1] = line ? `${line} ${word}` : word
  }
  const kept = out.slice(0, 2)
  if (out.length > 2) kept[1] += '…'
  return kept.map((l) => (l.length > max ? `${l.slice(0, max - 1)}…` : l))
}

/** action : null si la touche n'a rien à montrer. hint : le mot à écrire dans ce cas. */
export function draw(action, hint = '') {
  const on = action?.on ?? false
  const muted = action?.group === 'sound' && on
  const live = action?.group === 'live' && on
  // Scène affichée : touche claire. Son coupé ou live en cours : fond rouge.
  const [back, front] = muted || live ? ['#b3372b', '#ffffff'] : on ? ['#f1f0ea', '#191918'] : action ? ['#191918', '#f1f0ea'] : ['#191918', '#8b8a83']
  const icon = !action ? icons.off : icons[action.id] ?? (action.mic ? icons.mic : icons[action.group]) ?? icons.scene
  const text = lines(action ? action.label : hint)
  const size = text.some((l) => l.length > 12) ? 17 : 19 // « Enregistrement » doit tenir en entier
  const label = text.map((l, i) => `<text x="72" y="${(text.length > 1 ? 104 : 114) + i * 22}">${escape(l)}</text>`).join('')
  const strike = muted ? '<path d="M46 20l52 56" stroke-width="7"/>' : ''
  return `<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144" color="${front}">` +
    `<rect width="144" height="144" fill="${back}"/>` +
    `<g fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-linejoin="round">${icon}${strike}</g>` +
    `<g fill="currentColor" font-family="Segoe UI, Arial, sans-serif" font-size="${size}" font-weight="600" text-anchor="middle">${label}</g></svg>`
}
