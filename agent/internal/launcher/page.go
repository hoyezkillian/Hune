package launcher

import (
	"encoding/json"
	"net/http"
	"os"
	"strings"

	"github.com/hoyezkillian/hune/agent/internal/i18n"
)

// Handler sert la fenêtre d'accueil (GET /launcher) où l'on choisit comment ouvrir le dashboard.
// Le jeton est injecté dans la page pour qu'elle puisse appeler POST /api/launch
// et afficher quelques chiffres en direct (GET /api/metrics).
func Handler(token, version string) http.Handler {
	host, _ := os.Hostname()
	cfg, _ := json.Marshal(map[string]any{"token": token, "canApp": CanOpenApp(), "version": version, "host": host})
	french := strings.Replace(pageHTML, "/*CONFIG*/", "window.__HUNE__="+string(cfg)+";", 1)
	english := inEnglish.Replace(french)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Header().Set("Cache-Control", "no-store")
		page := french
		if i18n.Lang() == i18n.English {
			page = english
		}
		_, _ = w.Write([]byte(page))
	})
}

// inEnglish : les textes de la page, avec leur version anglaise.
// Un test vérifie que chacun est bien dans la page : en changer un oblige à le changer ici aussi.
var inEnglish = strings.NewReplacer(launcherTexts...)

var launcherTexts = []string{
	`<html lang="fr">`, `<html lang="en">`,
	`Lancement · Hune`, `Starting · Hune`,
	`Hune est actif`, `Hune is running`,
	`>Bienvenue<`, `>Welcome<`,
	`Tout est prêt.`, `All set.`,
	`Où veux-tu l'ouvrir&nbsp;?`, `Where should it open?`,
	`Hune veille déjà sur ton PC. Choisis comment l'afficher : tu pourras changer la prochaine fois.`, `Hune is already watching over your PC. Choose how to show it: you can change next time.`,
	`Sa propre fenêtre, comme un logiciel installé.`, `Its own window, like any installed app.`,
	`<b>Navigateur</b>`, `<b>Browser</b>`,
	`Un onglet dans ton navigateur habituel.`, `A tab in your usual browser.`,
	`local uniquement`, `this PC only`,
	`'Bonne nuit'`, `'Good night'`,
	`'Bonjour'`, `'Good morning'`,
	`'Bon après-midi'`, `'Good afternoon'`,
	`'Bonsoir'`, `'Good evening'`,
	`Indisponible : ni Edge ni Chrome trouvé sur ce PC.`, `Not available: neither Edge nor Chrome was found on this PC.`,
	`> ouverture…`, `> opening…`,
	`> c’est ouvert, cette fenêtre va se fermer.`, `> it is open, this window will close.`,
	`> échec de l’ouverture (`, `> could not open it (`,
	`' j '`, `' d '`,
	`' %'`, `'%'`,
	`' Go'`, `' GB'`,
}

// pageHTML reprend la page d'accueil du site : gros titre sur deux tons, boutons blancs,
// horizon en caractères ASCII en bas. Tout est dans ce fichier (pas de dépendance) :
// la fenêtre doit s'afficher instantanément, avant même que le dashboard soit chargé.
const pageHTML = `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Lancement · Hune</title>
<link rel="icon" href="/favicon.svg">
<meta name="theme-color" content="#0b0b0a">
<script>/*CONFIG*/document.documentElement.dataset.theme=(()=>{try{return localStorage.getItem('theme')}catch{}})()||(matchMedia('(prefers-color-scheme: light)').matches?'light':'dark')
// barre de titre de la fenêtre (Chrome/Edge --app) dans la couleur du fond, comme l'outil
document.querySelector('meta[name=theme-color]').content=document.documentElement.dataset.theme==='light'?'#f4f3ee':'#0b0b0a';
// couleurs choisies dans les Réglages, gardées toutes prêtes par web/src/core/paint.ts
try{const c=JSON.parse(localStorage.getItem('hune-colors')),e=document.documentElement;if(c&&c.mode===e.dataset.theme){e.dataset.palette=c.palette;e.style.cssText=c.css;document.querySelector('meta[name=theme-color]').content=c.bg}}catch{}</script>
<style>
:root{color-scheme:dark;--bg:#0b0b0a;--panel:#121211;--panel-2:#191918;--fg:#ecebe4;--dim:#8f8f88;--rule:#262624;--green:#c8f56c;--sans:Inter,ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;--mono:ui-monospace,"JetBrains Mono",Consolas,monospace}
:root[data-theme=light]{color-scheme:light;--bg:#f4f3ee;--panel:#fbfaf6;--panel-2:#ebe9e2;--fg:#151514;--dim:#64645e;--rule:#dad9d1;--green:#3d6b00}
*{box-sizing:border-box}
html,body{height:100%}
:root[data-palette] body::before{content:"";position:fixed;inset:0;z-index:-1;background:radial-gradient(95% 85% at 4% -8%,var(--glow-1),transparent 72%),radial-gradient(85% 95% at 104% 22%,var(--glow-2),transparent 70%),radial-gradient(100% 80% at 45% 112%,var(--glow-3),transparent 70%)}
body{margin:0;overflow:hidden;background:var(--bg);color:var(--fg);font:15px/1.5 var(--sans);-webkit-font-smoothing:antialiased}
canvas{position:fixed;inset:0;width:100%;height:100%;pointer-events:none;-webkit-mask-image:linear-gradient(to bottom,transparent 0,#000 55%);mask-image:linear-gradient(to bottom,transparent 0,#000 55%)}
.top{position:relative;z-index:1;display:flex;align-items:center;gap:10px;height:56px;padding:0 32px;border-bottom:1px solid var(--rule);font-weight:600}
.mark{display:grid;place-items:center;width:28px;height:28px;border:1px solid var(--rule);border-radius:50%;font:600 10px var(--mono);color:var(--fg)}
.top .live{margin-left:auto;display:flex;align-items:center;gap:8px;color:var(--dim);font:500 12px var(--mono)}
.dot{width:7px;height:7px;border-radius:50%;background:var(--green);box-shadow:0 0 0 3px color-mix(in srgb,var(--green) 18%,transparent);animation:pulse 2.4s ease-in-out infinite}
.lang{display:flex;margin-left:12px;padding:2px;border:1px solid var(--rule);border-radius:8px}
.lang button{min-width:32px;padding:3px 8px;border:0;border-radius:6px;background:none;color:var(--dim);font:500 12px var(--sans);cursor:pointer}
.lang button:hover,.lang button:focus-visible{color:var(--fg)}
.lang button[aria-pressed=true]{background:var(--panel-2);color:var(--fg)}
@keyframes pulse{50%{box-shadow:0 0 0 6px color-mix(in srgb,var(--green) 0%,transparent)}}
main{position:relative;z-index:1;padding:clamp(28px,7vh,64px) 32px 0;max-width:900px}
.eyebrow{margin:0 0 12px;color:var(--dim);font-size:14px}
h1{margin:0;font-size:clamp(40px,7.4vw,68px);font-weight:600;letter-spacing:-.05em;line-height:.98}
h1 span{display:block;color:var(--dim)}
.lede{max-width:46ch;margin:18px 0 0;color:color-mix(in srgb,var(--fg) 78%,var(--bg));font-size:16.5px}
.choices{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;max-width:640px;margin-top:28px}
button.choice{position:relative;display:grid;grid-template-columns:auto 1fr;gap:4px 14px;align-items:center;padding:16px 18px;border:1px solid var(--rule);border-radius:12px;background:color-mix(in srgb,var(--panel) 88%,transparent);color:var(--fg);text-align:left;font:inherit;cursor:pointer;backdrop-filter:blur(6px);transition:border-color .15s,background .15s,transform .15s}
button.choice:hover,button.choice:focus-visible{border-color:var(--dim);background:var(--panel-2);outline:none;transform:translateY(-1px)}
button.choice.primary{border-color:var(--fg);background:var(--fg);color:var(--bg)}
button.choice.primary:hover,button.choice.primary:focus-visible{background:color-mix(in srgb,var(--fg) 90%,var(--bg))}
button.choice.primary span,button.choice.primary pre{color:color-mix(in srgb,var(--bg) 62%,var(--fg))}
button.choice pre{grid-row:span 2;margin:0;color:var(--dim);font:10px/1.15 var(--mono)}
button.choice b{font-size:16px;letter-spacing:-.02em}
button.choice span{color:var(--dim);font-size:13px;line-height:1.4}
button.choice kbd{position:absolute;top:12px;right:14px;padding:0 6px;border:1px solid currentColor;border-radius:5px;font:10px/1.6 var(--mono);opacity:.45}
button.choice[disabled]{opacity:.45;cursor:not-allowed;transform:none}
.status{min-height:1.5em;margin:14px 0 0;color:var(--dim);font:12px var(--mono)}
.stats{position:fixed;left:0;right:0;bottom:0;z-index:1;display:flex;flex-wrap:wrap;gap:6px 22px;padding:12px 32px;border-top:1px solid var(--rule);background:color-mix(in srgb,var(--bg) 80%,transparent);backdrop-filter:blur(8px);color:var(--dim);font:12px var(--mono)}
.stats b{color:var(--fg);font-weight:500}
@media (max-width:640px){.choices{grid-template-columns:1fr}button.choice pre{display:none}}
@media (prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}
</style>
</head>
<body>
<canvas aria-hidden="true"></canvas>
<header class="top">
  <span class="mark" aria-hidden="true">H</span>Hune
  <span class="live"><span class="dot" aria-hidden="true"></span><span id="live">Hune est actif</span></span>
  <span class="lang" role="group" aria-label="Langue / Language"><button type="button" data-lang="fr" lang="fr" title="Français">FR</button><button type="button" data-lang="en" lang="en" title="English">EN</button></span>
</header>
<main>
  <p class="eyebrow" id="eyebrow">Bienvenue</p>
  <h1>Tout est prêt.<span>Où veux-tu l'ouvrir&nbsp;?</span></h1>
  <p class="lede">Hune veille déjà sur ton PC. Choisis comment l'afficher : tu pourras changer la prochaine fois.</p>
  <div class="choices">
    <button class="choice primary" type="button" data-mode="app" autofocus>
<pre aria-hidden="true">┌──────┐
│ ▪▪▪  │
│ ▬▬▬▬ │
└──────┘</pre>
      <b>Application</b>
      <span>Sa propre fenêtre, comme un logiciel installé.</span>
      <kbd>1</kbd>
    </button>
    <button class="choice" type="button" data-mode="web">
<pre aria-hidden="true">┌─┬────┐
├─┴────┤
│ ▬▬▬  │
└──────┘</pre>
      <b>Navigateur</b>
      <span>Un onglet dans ton navigateur habituel.</span>
      <kbd>2</kbd>
    </button>
  </div>
  <p class="status" role="status"></p>
</main>
<div class="stats" aria-live="off">
  <span>cpu <b id="s-cpu">…</b></span>
  <span>ram <b id="s-ram">…</b></span>
  <span>uptime <b id="s-up">…</b></span>
  <span style="margin-left:auto">127.0.0.1 · local uniquement</span>
</div>
<script>
const cfg = window.__HUNE__ || {};
const $ = (s) => document.querySelector(s);
const status = $('.status');
const appButton = $('[data-mode=app]');
const hour = new Date().getHours();
const hello = hour < 6 ? 'Bonne nuit' : hour < 12 ? 'Bonjour' : hour < 18 ? 'Bon après-midi' : 'Bonsoir';
$('#eyebrow').textContent = [hello + (cfg.host ? ' · ' + cfg.host : ''), 'Hune ' + (cfg.version || '')].join(' · ');

if (!cfg.canApp) {
  appButton.disabled = true;
  appButton.classList.remove('primary');
  $('[data-mode=web]').classList.add('primary');
  appButton.querySelector('span').textContent = 'Indisponible : ni Edge ni Chrome trouvé sur ce PC.';
}

async function launch(mode) {
  status.textContent = '> ouverture…';
  try {
    const res = await fetch('/api/launch?mode=' + mode, { method: 'POST', headers: { Authorization: 'Bearer ' + cfg.token } });
    if (!res.ok) throw new Error(res.status);
    status.textContent = '> c’est ouvert, cette fenêtre va se fermer.';
    setTimeout(() => window.close(), 700);
  } catch (e) {
    status.textContent = '> échec de l’ouverture (' + e.message + ').';
  }
}
// Langue : gardée par Hune (alertes, icône) et dans cette fenêtre, que l'application partage.
document.querySelectorAll('[data-lang]').forEach((b) => {
  b.setAttribute('aria-pressed', String(b.dataset.lang === document.documentElement.lang));
  b.addEventListener('click', async () => {
    const res = await fetch('/api/language', { method: 'PUT', headers: { Authorization: 'Bearer ' + cfg.token }, body: JSON.stringify({ language: b.dataset.lang }) }).catch(() => null);
    if (!res || !res.ok) return;
    try { localStorage.setItem('hune-lang', b.dataset.lang); } catch {}
    location.reload();
  });
});
document.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => launch(b.dataset.mode)));
addEventListener('keydown', (e) => {
  if (e.key === '1' && !appButton.disabled) launch('app');
  if (e.key === '2') launch('web');
});

// Quelques chiffres en direct, pour montrer que l'agent travaille déjà.
function uptime(s) {
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  return d ? d + ' j ' + h + ' h' : h ? h + ' h ' + m + ' min' : m + ' min';
}
async function refresh() {
  try {
    const head = { headers: { Authorization: 'Bearer ' + cfg.token } };
    const [machines, metrics] = await Promise.all([fetch('/api/machines', head).then((r) => r.json()), fetch('/api/metrics', head).then((r) => r.json())]);
    const mc = machines[0], m = mc && metrics[mc.id];
    if (!m) return;
    $('#s-cpu').textContent = m.cpuPercent + ' %';
    $('#s-ram').textContent = m.ramUsedGb + ' / ' + m.ramTotalGb + ' Go';
    $('#s-up').textContent = uptime(mc.uptimeSeconds);
    $('#live').textContent = 'Hune est actif · ' + (mc.os || '');
  } catch {}
}
refresh();
setInterval(refresh, 2000);

// Horizon ASCII (même dessin que la page d'accueil du site), en gris :
// seule la ligne de balayage prend une pointe de vert.
const canvas = $('canvas'), ctx = canvas.getContext('2d');
const RAMP = ' .·:-=+*#%@';
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
function draw(t) {
  const ratio = Math.min(devicePixelRatio || 1, 2), w = canvas.clientWidth, h = canvas.clientHeight;
  if (canvas.width !== w * ratio || canvas.height !== h * ratio) { canvas.width = w * ratio; canvas.height = h * ratio; }
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const css = getComputedStyle(document.documentElement);
  const fg = css.getPropertyValue('--fg').trim(), dim = css.getPropertyValue('--dim').trim(), green = css.getPropertyValue('--green').trim();
  const cell = 8;
  ctx.font = (cell + 2) + 'px ui-monospace, Consolas, monospace';
  ctx.textBaseline = 'top';
  const r = Math.max(w * 1.1, 760), cx = w * 0.62, cy = h * 0.8 + r;
  const scan = ((t / 9000) % 1) * w * 1.4 - w * 0.2;
  for (let y = 0; y < h; y += cell) {
    for (let x = 0; x < w; x += cell) {
      const edge = r - Math.hypot(x - cx, y - cy);
      let v = 0;
      if (edge > 0) {
        const rim = Math.exp(-edge / 38);
        const noise = (Math.sin(x * 0.045 + y * 0.09) + Math.sin(x * 0.013 - y * 0.05 + 1.7)) * 0.25 + 0.5;
        v = 0.18 + rim * 0.75 + noise * 0.22 * Math.min(1, edge / 120);
      } else if (edge > -26) v = (1 + edge / 26) * 0.35;
      if (v <= 0.05) continue;
      const near = Math.abs(x - scan) < 34 && edge > -10;
      ctx.globalAlpha = Math.min(1, v * (near ? 0.9 : 0.42));
      ctx.fillStyle = near ? green : edge < 14 ? fg : dim;
      ctx.fillText(RAMP[Math.min(RAMP.length - 1, Math.floor(v * (RAMP.length - 1)))], x, y);
    }
  }
  ctx.globalAlpha = 1;
}
let frame = 0;
function loop(t) { if (frame++ % 3 === 0) draw(t); requestAnimationFrame(loop); }
reduce ? draw(0) : requestAnimationFrame(loop);
addEventListener('resize', () => draw(performance.now()));
</script>
</body>
</html>`
