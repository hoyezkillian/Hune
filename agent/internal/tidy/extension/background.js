// Extension de Hune : elle ne fait rien toute seule. Elle garde une liaison avec Hune, sur ce PC,
// et répond à trois demandes : donner la liste des onglets, en fermer, en rouvrir.
// La navigation privée lui est invisible. Aucun contenu de page n'est lu.

let socket = null
let connecting = false

const isWeb = (url) => /^https?:\/\//.test(url)
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms))

function browserName() {
  const brands = (navigator.userAgentData?.brands ?? []).map((b) => b.brand).join(' ')
  if (/Edge/.test(brands)) return ['msedge', 'Microsoft Edge']
  if (/Brave/.test(brands)) return ['brave', 'Brave']
  if (/Opera/.test(brands)) return ['opera', 'Opera']
  if (/Vivaldi/.test(brands + navigator.userAgent)) return ['vivaldi', 'Vivaldi']
  return ['chrome', 'Google Chrome']
}

/** Un numéro au hasard par profil de navigateur, pour rouvrir les onglets au bon endroit. */
async function clientId() {
  const { id } = await chrome.storage.local.get('id')
  if (id) return id
  const fresh = crypto.randomUUID()
  await chrome.storage.local.set({ id: fresh })
  return fresh
}

async function connect() {
  if (socket || connecting) return
  connecting = true
  try {
    // hune.json est écrit par Hune à côté de ce fichier : son adresse et la clé de l'extension.
    const config = await (await fetch(chrome.runtime.getURL('hune.json'), { cache: 'no-store' })).json()
    const id = await clientId()
    const ws = new WebSocket(config.url.replace(/^http/, 'ws') + '/api/tidy/extension/link')
    socket = ws
    ws.onopen = () => {
      const [browser, label] = browserName()
      ws.send(JSON.stringify({ key: config.key, id, browser, label, version: chrome.runtime.getManifest().version }))
    }
    ws.onclose = () => { if (socket === ws) socket = null } // l'alarme réessaie
    ws.onmessage = async (e) => {
      const msg = JSON.parse(e.data)
      if (msg.do === 'reload') return reloadOnce()
      if (!msg.id) return
      const answer = await handle(msg, new URL(config.url)).catch((err) => ({ error: String(err) }))
      if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ ...answer, id: msg.id }))
    }
  } catch {
    socket = null
  } finally {
    connecting = false
  }
}

/** Hune a mis le dossier à jour : on recharge, mais pas en boucle si le navigateur garde l'ancien. */
async function reloadOnce() {
  const { reloadedAt = 0 } = await chrome.storage.local.get('reloadedAt')
  if (Date.now() - reloadedAt < 3_600_000) return
  await chrome.storage.local.set({ reloadedAt: Date.now() })
  chrome.runtime.reload()
}

const address = (tab) => tab.pendingUrl || tab.url || ''

/** La page de Hune elle-même ne se range pas. */
function isHune(url, hune) {
  try {
    const u = new URL(url)
    return u.port === hune.port && ['127.0.0.1', 'localhost', hune.hostname].includes(u.hostname)
  } catch {
    return false
  }
}

const isBlank = (url) => /^(chrome|edge|brave|vivaldi|opera):\/\/(newtab|new-tab-page|startpage|startpageshared)\b|^about:blank$/.test(url)

async function handle(msg, hune) {
  if (msg.do === 'tabs') {
    const tabs = await chrome.tabs.query({})
    return {
      tabs: tabs
        .filter((t) => !t.incognito && isWeb(address(t)) && !isHune(address(t), hune))
        .map((t) => ({ id: t.id, window: t.windowId, url: address(t), title: t.title || address(t), pinned: t.pinned, audible: !!t.audible })),
    }
  }
  if (msg.do === 'close') return { left: await closeTabs(msg.tabs, hune) }
  if (msg.do === 'open') return { opened: await openWindows(msg.windows) }
  return { error: 'demande inconnue' }
}

async function closeTabs(ids, hune) {
  const wanted = new Set(ids)
  const all = (await chrome.tabs.query({})).filter((t) => !t.incognito)
  const targets = all.filter((t) => wanted.has(t.id) && !isHune(address(t), hune)).map((t) => t.id)
  // Une fenêtre où il ne reste que des onglets vides se ferme avec le reste.
  const blanks = all.filter((t) => isBlank(address(t)) && all.every((o) => o.windowId !== t.windowId || targets.includes(o.id) || isBlank(address(o)))).map((t) => t.id)
  // Une page peut demander « Quitter le site ? » : elle garde alors son onglet, on ne force pas.
  for (const id of [...targets, ...blanks]) chrome.tabs.remove(id).catch(() => {})
  let left = targets
  for (let i = 0; i < 20 && left.length; i++) {
    await sleep(200)
    const open = new Set((await chrome.tabs.query({})).map((t) => t.id))
    left = targets.filter((id) => open.has(id))
  }
  return left
}

async function openWindows(windows) {
  const before = await chrome.tabs.query({})
  let opened = 0
  for (const list of windows) {
    const tabs = list.filter((t) => isWeb(t.url))
    if (!tabs.length) continue
    const win = await chrome.windows.create({ url: tabs[0].url })
    opened++
    if (tabs[0].pinned) await chrome.tabs.update(win.tabs[0].id, { pinned: true })
    for (const t of tabs.slice(1)) {
      try {
        const tab = await chrome.tabs.create({ windowId: win.id, url: t.url, pinned: !!t.pinned, active: false })
        opened++
        await loaded(tab.id)
      } catch { /* adresse refusée par le navigateur : on passe à la suivante */ }
    }
  }
  // Le navigateur vient d'être lancé pour ça : sa page d'accueil vide n'a plus d'utilité.
  if (opened && before.length === 1 && isBlank(address(before[0]))) chrome.tabs.remove(before[0].id).catch(() => {})
  return opened
}

/** Un onglet à la fois, 2 s au plus chacun : 40 pages d'un coup bloqueraient un petit PC. */
async function loaded(id) {
  for (let i = 0; i < 20; i++) {
    const tab = await chrome.tabs.get(id).catch(() => null)
    if (!tab || tab.status === 'complete') return
    await sleep(100)
  }
}

// Le navigateur endort l'extension quand Hune est fermé : l'alarme la réveille pour réessayer.
chrome.alarms.create('connect', { periodInMinutes: 0.5 })
chrome.alarms.onAlarm.addListener(connect)
chrome.runtime.onStartup.addListener(connect)
chrome.runtime.onInstalled.addListener(connect)
connect()
