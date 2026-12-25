// La petite fenêtre qui s'ouvre en cliquant sur l'extension : est-elle branchée à Hune, et sinon, que faire ?
const $ = (id) => document.getElementById(id)
const say = (key) => chrome.i18n.getMessage(key)

function show(state) {
  document.body.dataset.state = state
  $('text').textContent = say(state)
  $('again').hidden = state !== 'refused'
  const link = { off: ['get', 'https://khoyez.me/hune/'], wait: ['open', 'http://127.0.0.1:8484/#/tidy'], on: ['open', 'http://127.0.0.1:8484/#/tidy'] }[state]
  $('link').hidden = !link
  if (link) {
    $('link').textContent = say(link[0])
    $('link').href = link[1]
  }
}

$('again').textContent = say('again')
$('privacy').textContent = say('privacy')
$('again').addEventListener('click', () => chrome.runtime.sendMessage({ ask: 'again' }))
chrome.runtime.onMessage.addListener((msg) => { if (msg.state) show(msg.state) })
chrome.runtime.sendMessage({ ask: 'state' }).then(({ state }) => show(state)).catch(() => show('off'))
