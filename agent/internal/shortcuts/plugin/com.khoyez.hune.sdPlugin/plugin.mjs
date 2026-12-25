// Plugin Stream Deck de Hune. Lancé par le logiciel d'Elgato (Node.js), qui lui parle par WebSocket :
// https://docs.elgato.com/streamdeck/sdk/references/websocket/plugin
// Il ne fait que relayer : la liste des actions et leur état viennent de Hune, sur ce PC.
import { readdir, readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { draw } from './draw.mjs'

const VERSION = '1.3.0.0' // la même que dans manifest.json
const arg = (name) => process.argv[process.argv.indexOf(name) + 1]

/** deck.json, écrit par Hune : dans %AppData%, ou dans le dossier de son paquet s'il vient du Microsoft Store.
 *  Avec les deux versions sur le même PC, le plus récent est celui du Hune lancé en dernier. */
async function configFile() {
  if (process.env.HUNE_DATA_DIR) return join(process.env.HUNE_DATA_DIR, 'deck.json')
  const site = join(process.env.APPDATA ?? '', 'hune', 'deck.json')
  const packages = join(process.env.LOCALAPPDATA ?? '', 'Packages')
  const names = await readdir(packages).catch(() => [])
  const files = [site, ...names.filter((n) => /(^|\.)Hune_/i.test(n)).map((n) => join(packages, n, 'LocalState', 'hune', 'deck.json'))]
  const dated = await Promise.all(files.map(async (f) => ({ f, at: (await stat(f).catch(() => null))?.mtimeMs ?? 0 })))
  return dated.sort((a, b) => b.at - a.at)[0].f
}

const deck = new WebSocket(`ws://127.0.0.1:${arg('-port')}`)
const keys = new Map() // touche affichée → { action, drawn }
let state = null // dernière réponse de Hune, null s'il est fermé
let lang = process.argv.join(' ').includes('"language":"fr') ? 'fr' : 'en' // celle du logiciel Stream Deck, puis celle de Hune
let panel = null // réglages d'une touche ouverts dans le logiciel

const send = (event, context, payload) => deck.send(JSON.stringify({ event, context, payload }))

async function hune(path, body) {
  const { url, key } = JSON.parse(await readFile(await configFile(), 'utf8'))
  const res = await fetch(url + path, {
    method: body ? 'POST' : 'GET',
    headers: { 'X-Hune-Deck': key, 'X-Hune-Deck-Version': VERSION, ...(body && { 'Content-Type': 'application/json' }) },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(body ? 35_000 : 6_000), // un mode met parfois du temps à fermer ses applis
  })
  if (!res.ok) throw new Error(`Hune : ${res.status}`)
  return res.json()
}

const words = {
  fr: { choose: 'À choisir', closed: 'Hune fermé', missing: 'Pas trouvé', setup: 'À régler' },
  en: { choose: 'Choose', closed: 'Hune closed', missing: 'Not found', setup: 'Set up' },
}
const hints = () => words[lang]

/** Une scène renommée dans Hune garde sa touche. */
const follow = (id) => (state?.actions.some((a) => a.id === id) ? id : state?.renamed[id] ?? id)

function show(context, key) {
  const action = state?.actions.find((a) => a.id === follow(key.action))
  const svg = draw(action ?? null, !key.action ? hints().choose : !state ? hints().closed : /^(scene|sound|live):/.test(key.action) ? hints().missing : hints().setup)
  if (svg === key.drawn) return
  key.drawn = svg
  send('setImage', context, { image: `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`, target: 0 })
}

const list = () => ({ lang, open: state !== null, actions: state?.actions ?? [], renamed: state?.renamed ?? {} })

async function refresh() {
  const before = JSON.stringify(state)
  state = await hune('/api/deck').catch(() => null)
  if (words[state?.lang]) lang = state.lang
  for (const [context, key] of keys) show(context, key)
  if (panel && JSON.stringify(state) !== before) send('sendToPropertyInspector', panel, list())
}

async function press(context, id) {
  if (!id) return send('showAlert', context)
  try {
    await hune('/api/deck/press', { action: follow(id) })
    await refresh()
  } catch {
    send('showAlert', context)
  }
}

deck.onopen = () => {
  deck.send(JSON.stringify({ event: arg('-registerEvent'), uuid: arg('-pluginUUID') }))
  const loop = () => refresh().finally(() => setTimeout(loop, state && keys.size ? 1_000 : 3_000))
  loop()
}
deck.onclose = () => process.exit()
deck.onmessage = ({ data }) => {
  const { event, context, payload } = JSON.parse(data)
  switch (event) {
    case 'willAppear':
    case 'didReceiveSettings': {
      const key = { action: payload.settings.action ?? '', drawn: '' }
      keys.set(context, key)
      show(context, key)
      refresh() // sans attendre le prochain tour : la page du Stream Deck vient de changer
      break
    }
    case 'willDisappear': keys.delete(context); break
    case 'keyDown': press(context, payload.settings.action); break
    case 'propertyInspectorDidAppear': panel = context; break
    case 'propertyInspectorDidDisappear': if (panel === context) panel = null; break
    case 'sendToPlugin': panel = context; send('sendToPropertyInspector', context, list()); break
  }
}
