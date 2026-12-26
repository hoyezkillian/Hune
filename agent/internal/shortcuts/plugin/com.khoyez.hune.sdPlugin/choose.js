// Réglage d'une touche : une seule question, « que fait-elle ? ».
const texts = {
  fr: {
    key: 'Cette touche', choose: 'Choisis une action', missing: 'introuvable',
    closed: 'Hune est fermé : ouvre-le pour choisir.', obs: 'Ouvre OBS pour voir tes scènes ici.',
    groups: { scene: 'Montrer une scène', sound: 'Couper ou remettre un son', live: 'Live', challenge: 'Défi', mode: 'Modes', panel: 'Par-dessus le jeu', tool: 'Outils' },
    names: { 'panel:toggle': 'Ouvrir ou refermer le panneau Hune', 'live:stream': 'Lancer ou arrêter le live (deux appuis)', 'live:record': 'Lancer ou arrêter l’enregistrement', 'live:replay': 'Garder les dernières secondes' },
  },
  en: {
    key: 'This key', choose: 'Choose an action', missing: 'not found',
    closed: 'Hune is closed: open it to choose.', obs: 'Open OBS to see your scenes here.',
    groups: { scene: 'Show a scene', sound: 'Mute or unmute a sound', live: 'Stream', challenge: 'Challenge', mode: 'Modes', panel: 'Over the game', tool: 'Tools' },
    names: { 'panel:toggle': 'Open or close the Hune panel', 'live:stream': 'Start or end the stream (press twice)', 'live:record': 'Start or stop recording', 'live:replay': 'Save the last few seconds' },
  },
}
const select = document.getElementById('action')
const help = document.getElementById('help')

// Appelée par le logiciel Stream Deck à l'ouverture des réglages.
window.connectElgatoStreamDeckSocket = (port, uuid, registerEvent, _info, actionInfo) => {
  const { action, payload } = JSON.parse(actionInfo)
  let chosen = payload.settings.action ?? ''
  const socket = new WebSocket(`ws://127.0.0.1:${port}`)
  const send = (event, data) => socket.send(JSON.stringify({ event, context: uuid, action, payload: data }))

  socket.onopen = () => {
    socket.send(JSON.stringify({ event: registerEvent, uuid }))
    send('sendToPlugin', { event: 'list' })
  }
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data)
    if (message.event === 'sendToPropertyInspector') show(message.payload)
  }
  select.onchange = () => { chosen = select.value; send('setSettings', { action: chosen }) }

  function show({ lang, open, actions, renamed }) {
    const { key, choose, missing, closed, obs, groups, names } = texts[lang] ?? texts.fr
    document.documentElement.lang = lang
    document.getElementById('key').textContent = key
    if (!actions.some((a) => a.id === chosen)) chosen = renamed[chosen] ?? chosen
    select.replaceChildren(new Option(choose, ''))
    for (const [id, label] of Object.entries(groups)) {
      const list = actions.filter((a) => a.group === id)
      if (!list.length) continue
      const group = document.createElement('optgroup')
      group.label = label
      group.append(...list.map((a) => new Option(names[a.id] ?? a.label, a.id)))
      select.append(group)
    }
    if (chosen && !actions.some((a) => a.id === chosen)) select.append(new Option(`${chosen.slice(chosen.indexOf(':') + 1)} (${missing})`, chosen))
    select.value = chosen
    help.textContent = !open ? closed : actions.some((a) => a.group === 'scene') ? '' : obs
  }
}
