// Faire ce que deeds.ts a compris, et le raconter en phrases simples.
import { block, findCounter, freeSpot, namedCounter, readyCounters, readyId, withCounters } from '../stream/challengeBlocks'
import { addGoal, addReminder, addStreamPlan, captureScreen, captureZone, createBackup, deleteBackup, deleteStreamIdea, deleteStreamPlan, downloadVod, getAlertSettings, isLive, pressChallenge, readChallenge, setChallenge, readNow, refreshDeals, requestElevation, reloadWhenAgentIsBack, runAction, runShortcut, saveAlertSettings, saveMode, savePanel, saveShortcuts, send, sendObs, setAutostart, setGoalDone, setStreamIdeaStatus, showServer, testAlert, testPhone, undoSort, applyUpdate, checkUpdateNow, readNoticeSettings, readObs, readReminders, removeReminder } from '../../core/api'
import { agree } from '../../core/format'
import { goTo } from '../../core/goto'
import { demoShortcuts } from '../../core/mockShortcuts'
import type { BriefOverview, EditorOverview, ModesOverview, ShortcutsOverview, SecurityReport, ServerState } from '../../core/types'
import { editMenu } from '../../components/menuEditing'
import { catalog, loadBoard, postBoard, toggleWidget, type WidgetId } from '../overview/layout'
import { LINKS_KEY, LINKS_MAX, NOTE_KEY, NOTE_MAX, parseLinks, siteName } from '../overview/siteLinks'
import { openNews } from '../news/news'
import { allowed } from '../notices/popups'
import { dayText, howText, repeatText } from '../reminders/when'
import { showGuide } from '../setup/guide'
import { setMini } from '../stream/mini'
import { shortcutFor, type Deed } from './deeds'
import type { Outcome } from './runAsk'

const done = (...lines: string[]): Outcome => ({ ok: true, lines })
const sorry = (...lines: string[]): Outcome => ({ ok: false, lines })
const toPhone: Outcome['next'] = { label: 'Relier mon téléphone', route: 'settings', anchors: ['phone'] }

export const keep = (key: string, value: string) => {
  try { localStorage.setItem(key, value) } catch { throw new Error('Impossible de garder ça dans ce navigateur.') }
  window.dispatchEvent(new Event('hune:own')) // le bloc déjà affiché se relit
}
export const read = (key: string) => { try { return localStorage.getItem(key) } catch { return null } }

/** Le bloc qui montre ce qu'on vient d'ajouter doit être sur la page. */
export function showBlock(id: WidgetId): string[] {
  const board = loadBoard()
  if (board.widgets.some((w) => w.id === id)) return []
  postBoard({ ...board, widgets: toggleWidget(board.widgets, id) })
  return [`J’ai ajouté le bloc « ${catalog.find((c) => c.id === id)!.name} » à la vue d’ensemble.`]
}

/** Ce que la démo sait montrer, sans rien changer sur le PC */
export const pretend: Deed['do'][] = ['record', 'replay', 'obs-window', 'transition', 'obs-volume', 'scene-new', 'scene-delete', 'item-show', 'item-new', 'panel-set', 'key']

/** Comment Hune préviendra ; sans réponse, rien : le rappel, lui, est créé. */
export const reminderWays = () => readNoticeSettings().then((s) => [howText(s, allowed('reminder'))], () => [])

export async function perform(d: Deed): Promise<Outcome> {
  const obsPage = (label: string): Outcome['next'] => ({ label, route: 'stream', anchors: ['obs-scenes'] })
  switch (d.do) {
    case 'go': goTo(d.route, d.anchors); return done('C’est ouvert.')
    case 'tour': showGuide({ view: d.assistant ? 'assistant' : 'ask' }); return done('La visite commence.')
    case 'news': openNews(); return done('Les nouveautés sont ouvertes.')
    case 'edit-menu': editMenu(); return done('Le menu est prêt à être rangé.')

    // OBS
    case 'record': {
      const { actions } = isLive ? await readNow<ShortcutsOverview>('/api/shortcuts') : demoShortcuts.state
      const now = actions.find((a) => a.id === 'live:record')
      if (now?.on === d.on) return done(d.on ? 'OBS enregistre déjà.' : 'Aucun enregistrement n’est en cours.')
      await runShortcut('live:record')
      return d.on ? done('OBS enregistre. Dis-moi « arrête l’enregistrement » quand tu as fini.')
        : { ...done('L’enregistrement est arrêté.'), next: { label: 'Voir mes enregistrements', route: 'editor', anchors: ['recordings'] } }
    }
    case 'replay': {
      const said = await runShortcut('live:replay')
      return done(`${said.slice(0, 1).toUpperCase()}${said.slice(1)}.`)
    }
    case 'obs-window': await sendObs('POST', '/window', { show: d.show }); return done(d.show ? 'OBS est affiché.' : 'OBS est caché, près de l’horloge.')
    case 'obs-connect': return done((await send<{ message: string }>('POST', '/api/live/obs/connect')).message)
    case 'transition': await sendObs('PUT', '/transition', { name: d.name }); return done(`Transition : « ${d.name} ».`)
    case 'obs-volume': await sendObs('PUT', '/sound', { name: d.name, volume: d.volume, muted: false }); return done(`« ${d.name} » est à ${d.volume} %.`)
    case 'scene-new': {
      const made = await sendObs<{ scenes: string[]; warnings: string[] }>('POST', '/scenes', { template: d.template })
      return { ok: !made.warnings.length, lines: [...made.scenes.map((s) => `Scène « ${s} » ajoutée.`), ...made.warnings], next: obsPage('Voir mes scènes') }
    }
    case 'scene-rename': await sendObs('PUT', '/scenes', { scene: d.from, name: d.to }); return done(`La scène s’appelle « ${d.to} ».`)
    case 'scene-delete': {
      if ((await readObs()).streaming) return sorry('Tu es en live : attends la fin pour supprimer une scène.')
      await sendObs('DELETE', `/scenes?scene=${encodeURIComponent(d.name)}`)
      return done(`La scène « ${d.name} » est supprimée.`)
    }
    case 'item-show': await sendObs('PUT', '/items', { scene: d.scene, id: d.id, visible: d.visible }); return done(d.visible ? `« ${d.name} » est affiché.` : `« ${d.name} » est caché.`)
    case 'item-new': {
      const made = await sendObs<{ name: string; needsChoice: boolean }>('POST', '/items', { scene: d.scene, kind: d.what, text: d.text })
      return made.needsChoice ? { ok: true, lines: [`« ${made.name} » est ajouté, mais caché.`, 'Choisis lequel montrer : il apparaîtra ensuite.'], next: obsPage('Choisir') } : { ...done(`« ${made.name} » est dans la scène « ${d.scene} ».`), next: obsPage('Le placer') }
    }
    case 'mini': setMini({ ...(d.video !== undefined && { on: d.video }), ...(d.chat !== undefined && { chat: d.chat }), ...(d.corner && { corner: d.corner }) }); return done(d.video === false || (d.chat === false && d.video === undefined) ? 'La petite fenêtre est fermée.' : 'La petite fenêtre te suit sur toutes les pages, dès qu’il y a quelque chose à montrer.')
    case 'challenge-add': {
      const now = await readChallenge(), known = findCounter(now.counters, d.name)
      if (known && now.blocks.some((b) => b.kind === 'counter' && b.counter === known.id)) return { ...sorry(`« ${known.name} » est déjà dans ton défi.`), next: obsPage('Voir mon défi') }
      const made = known ?? readyCounters().find((c) => c.id === readyId(d.name)) ?? namedCounter(d.name.slice(0, 1).toUpperCase() + d.name.slice(1))
      await setChallenge({ counters: withCounters(now.counters, [made]), blocks: [...now.blocks, block('counter', { counter: made.id, at: now.look.free ? freeSpot(now.blocks) : null })] })
      return { ...done(`« ${made.name} » est dans ton défi.`), next: obsPage('Voir mon défi') }
    }
    case 'challenge':
      if (d.what !== 'boss' && !d.what.startsWith('attempt')) {
        const found = findCounter((await readChallenge()).counters, d.what)
        if (!found) return { ...sorry('Ce compteur n’est pas dans ton défi. Dis « ajoute un compteur de… » pour le créer.'), next: obsPage('Voir mon défi') }
        await pressChallenge(found.id, { by: d.by })
      } else await pressChallenge(d.what, { name: d.name, by: d.by })
      return { ...done(d.what === 'attempt' ? 'C’est reparti : les compteurs sont à zéro.' : 'C’est compté dans ton défi.'), next: obsPage('Voir mon défi') }
    case 'discord-live':
      try {
        await send('PUT', '/api/live/settings', d.which === 'announce' ? { announce: d.on } : { recap: d.on })
      } catch (e) {
        if (e instanceof TypeError || !d.on) throw e
        return { ...sorry('Il manque l’adresse du salon Discord.'), next: { label: 'Choisir le salon Discord', route: 'stream', anchors: ['live-setup', 'live', 'twitch-needed'] } }
      }
      return done(d.on ? 'C’est activé sur Discord.' : 'C’est coupé sur Discord.')

    // Planning et idées
    case 'plan': await addStreamPlan({ start: d.start.toISOString(), durationMinutes: d.minutes, title: d.title, game: d.game, notes: '' }); return { ...done(`« ${d.title} » est dans ton planning.`), next: { label: 'Voir mon planning', route: 'stream', anchors: ['planning'] } }
    case 'plan-remove': await deleteStreamPlan(d.id); return done(`« ${d.title} » n’est plus dans ton planning.`)
    case 'idea-status': await setStreamIdeaStatus(d.id, 'done'); return done(`« ${d.title} » est marquée comme faite.`)
    case 'idea-remove': await deleteStreamIdea(d.id); return done(`L’idée « ${d.title} » est supprimée.`)

    // PC
    case 'capture': await captureScreen(d.delay); return { ...done(`Capture dans ${d.delay} s. Elle va dans Téléchargements, dossier Hune.`), next: { label: 'Voir la capture', route: 'tools', anchors: ['capture'] } }
    case 'snip': await captureZone(); return done('Trace un cadre avec la souris : l’image est copiée, prête à coller.')
    case 'ip': return done((await runAction(d.block ? 'block' : 'unblock', d.ip)).message)
    case 'firewall': {
      const p = Object.values(await readNow<Record<string, SecurityReport>>('/api/security'))[0]?.protection
      if (!p?.available || !p.firewall?.length) return { ...sorry('Hune ne peut pas lire l’état du pare-feu sur ce PC.'), next: { label: 'Voir ma protection', route: 'security', anchors: ['protection'] } }
      const off = p.firewall.filter((f) => !f.enabled)
      for (const f of off) await runAction('firewall-on', f.profile)
      return done(off.length ? 'Ton pare-feu est rallumé.' : 'Ton pare-feu est déjà allumé.')
    }
    case 'defender': return done((await runAction('open-defender', '')).message)
    case 'brief': {
      await send('POST', '/api/brief', { discord: d.discord })
      if (d.discord) return done('Ton brief est parti dans Discord.')
      const { brief } = await readNow<BriefOverview>('/api/brief')
      return { ok: true, lines: brief ? [brief.headline, ...brief.items.slice(0, 5).map((i) => `${i.text}.`)] : ['Ton brief est prêt.'], next: { label: 'Lire mon brief', route: 'overview', anchors: ['brief'] } }
    }
    case 'brief-hour': case 'brief-discord': {
      const { settings } = await readNow<BriefOverview>('/api/brief')
      if (d.do === 'brief-discord' && d.on && !settings.discordHint) return { ...sorry('Il manque l’adresse du salon Discord.'), next: { label: 'La coller', route: 'overview', anchors: ['brief-setup', 'brief'] } }
      await send('PUT', '/api/brief/settings', { hour: d.do === 'brief-hour' ? d.hour : settings.hour, discord: d.do === 'brief-discord' ? d.on : settings.discord })
      return done(d.do === 'brief-hour' ? `Ton brief sera prêt tous les jours à ${d.hour} h.` : d.on ? 'Ton brief partira sur Discord tous les jours.' : 'Ton brief ne part plus sur Discord.')
    }
    case 'backup-new': await createBackup(d.input); return { ...done(`La sauvegarde « ${d.input.name} » est créée.`), next: { label: 'Voir mes sauvegardes', route: 'home', anchors: ['backups'] } }
    case 'backup-remove': await deleteBackup(d.id); return done(`La sauvegarde « ${d.name} » est arrêtée. Les copies déjà faites sont toujours là.`)
    case 'undo-sort': {
      const r = await undoSort()
      return done(r.moved ? agree(r.moved, `${r.moved} fichier(s) remis à leur place.`) : 'Il n’y a pas de rangement à annuler.')
    }

    // Réglages
    case 'server': {
      const now = await readNow<ServerState>('/api/server')
      if (!now.linked) return { ...sorry('Aucun serveur n’est relié à Hune.'), next: { label: 'Relier mon serveur', route: 'settings', anchors: ['server'] } }
      await showServer(d.on)
      return d.on ? { ...done('Ton serveur s’affiche à côté de ton PC.'), next: { label: 'Voir les deux', route: 'home', anchors: ['together'] } } : done('Ton serveur est masqué. Il reste relié.')
    }
    case 'autostart': await setAutostart(d.on); return done(d.on ? 'Hune se lancera avec Windows, sans fenêtre.' : 'Hune ne se lance plus avec Windows.')
    case 'update': {
      const u = await checkUpdateNow()
      if (u.error) return sorry('Impossible de vérifier : regarde ta connexion Internet, puis réessaie.')
      if (!u.available) return done(u.supported ? `Hune est déjà à jour (${u.current}).` : 'Cette copie de Hune ne se met pas à jour.')
      await applyUpdate(u.current)
      return done('Hune se met à jour et redémarre.')
    }
    case 'elevate': {
      const r = await requestElevation()
      if (r === 'restarting') { void reloadWhenAgentIsBack(); return done('Hune redémarre en administrateur.') }
      return r === 'cancelled' ? sorry('Tu as répondu Non à Windows : rien n’a changé.') : sorry('Impossible sur cette machine.')
    }
    case 'phone-test': case 'phone-kind': case 'phone-off': {
      const s = await getAlertSettings()
      if (!s?.phoneConfigured) return { ...sorry('Ton téléphone n’est pas encore relié à Hune.'), next: toPhone }
      if (d.do === 'phone-test') {
        const error = await testPhone()
        return error ? sorry(error) : done('La notification arrive dans 10 secondes. Quitte l’appli ntfy pour la voir.')
      }
      await saveAlertSettings(d.do === 'phone-off' ? { phone: false } : { phoneKinds: { [d.kind]: d.on } })
      return done(d.do === 'phone-off' ? 'Ton téléphone ne reçoit plus rien de Hune.' : d.on ? 'C’est activé sur ton téléphone.' : 'C’est coupé sur ton téléphone.')
    }
    case 'discord-test': {
      const s = await getAlertSettings()
      if (!s?.discordConfigured) return { ...sorry('Discord n’est pas relié aux alertes de Hune.'), next: { label: 'Le relier', route: 'security', anchors: ['alerts'] } }
      const error = await testAlert()
      return error ? sorry(error) : done('Le message d’essai est parti sur Discord.')
    }
    case 'severity': await saveAlertSettings({ minSeverity: d.critical ? 'critical' : 'warning' }); return done(d.critical ? 'Tu ne recevras que les alertes graves.' : 'Tu recevras toutes les alertes.')
    case 'panel-set': await savePanel(d.patch); return done('C’est réglé pour le panneau.')
    case 'key': {
      const { keyboard, actions } = isLive ? await readNow<ShortcutsOverview>('/api/shortcuts') : demoShortcuts.state
      if (!keyboard) return sorry('Les raccourcis clavier marchent seulement sous Windows.')
      const action = shortcutFor(d.what, actions)
      const next: Outcome['next'] = { label: 'Voir mes raccourcis', route: 'stream', anchors: ['shortcuts'] }
      if (!action) return { ...sorry('Je ne trouve pas cette action parmi tes raccourcis.'), next }
      if (!d.keys && !action.keys) return done(`« ${action.label} » n’a pas de raccourci.`)
      await saveShortcuts({ [action.id]: d.keys })
      return { ...done(d.keys ? `${d.keys.replace('Shift', 'Maj').replaceAll('+', ' + ')} : « ${action.label} ».` : `« ${action.label} » n’a plus de raccourci.`), next }
    }
    case 'mode-edit': {
      // Relu maintenant : le mode a pu changer depuis la phrase.
      const mode = (await readNow<ModesOverview>('/api/modes')).modes.find((m) => m.id === d.mode)
      if (!mode) return sorry('Ce mode n’existe pas ici.')
      const edit = <T extends { name: string }>(now: T[], { add, remove }: { add: T[]; remove: T[] }, key: (x: T) => string) =>
        [...now.filter((x) => ![...add, ...remove].some((y) => key(y) === key(x))), ...add]
      await saveMode(d.mode, { open: edit(mode.open, d.open, (x) => x.id), close: edit(mode.close, d.close, (x) => x.name) })
      return { ...done('Ton mode est changé.'), next: { label: 'Voir mes modes', route: 'modes', anchors: [] } }
    }

    // Jeux, vidéos, notes
    case 'deals': {
      const r = await refreshDeals()
      const next: Outcome['next'] = { label: 'Voir les promos', route: 'gaming', anchors: ['deals'] }
      if (r.state === 'loading') return { ...done('Hune regarde les prix. Ils s’affichent dans HUNE Gaming.'), next }
      if (r.state !== 'ok') return { ...sorry(r.error || 'Je n’ai pas pu lire ta liste de souhaits Steam.'), next }
      return { ...done(r.items.length ? agree(r.items.length, `${r.items.length} jeu(x) de ta liste en promo.`) : 'Aucun jeu de ta liste n’est en promo.', ...r.items.slice(0, 3).map((i) => `${i.name}`)), next }
    }
    case 'goal': await addGoal({ appId: d.appId, title: d.title, targetHours: d.hours }); return done(`Objectif ajouté pour ${d.game}.`)
    case 'goal-done': await setGoalDone(d.id, true); return done(`Bravo ! « ${d.title} » est coché.`)
    case 'vod': {
      const vod = (await readNow<EditorOverview>('/api/editor')).vods[0]
      const next: Outcome['next'] = { label: 'Suivre le téléchargement', route: 'editor', anchors: ['editor-vods'] }
      if (!vod) return sorry('Je ne trouve pas de rediffusion sur ta chaîne.')
      await downloadVod(vod.id, vod.title)
      return { ...done(`« ${vod.title} » se télécharge.`), next }
    }
    case 'remind': case 'remind-list': case 'remind-remove': case 'remind-clear': {
      const next: Outcome['next'] = { label: 'Voir mes rappels', route: 'settings', anchors: ['reminders'] }
      const now = new Date()
      if (d.do === 'remind') {
        await addReminder(d.text, d.at, d.repeat)
        const how = await reminderWays()
        return { ...done(`C’est noté. Je te préviens ${d.repeat ? repeatText(d.repeat, d.at) : dayText(d.at, now)}.`, ...(d.repeat ? [`Le premier : ${dayText(d.at, now)}.`] : []), ...how), next }
      }
      if (d.do === 'remind-remove') { await removeReminder(d.id); return done(`Le rappel « ${d.text} » est supprimé.`) }
      const { reminders, rung } = await readReminders()
      if (d.do === 'remind-clear') {
        for (const r of [...reminders, ...rung]) await removeReminder(r.id)
        return done('Tu n’as plus de rappel.')
      }
      if (!reminders.length) return { ...done('Tu n’as pas de rappel. Dis-moi par exemple : « rappelle-moi de lancer le live à 20 h ».') }
      return { ...done(...reminders.slice(0, 8).map((r) => `${r.text} : ${[dayText(new Date(r.at), now), repeatText(r.repeat, new Date(r.at))].filter(Boolean).join(', ')}.`)), next }
    }
    case 'memo': {
      const before = read(NOTE_KEY) ?? ''
      const text = `${before.trimEnd()}${before.trim() ? '\n' : ''}${d.text}`
      if (text.length > NOTE_MAX) return sorry('Ton pense-bête est plein. Fais un peu de tri, puis réessaie.')
      keep(NOTE_KEY, text)
      return { ...done('C’est noté.', ...showBlock('note')), next: { label: 'Voir mon pense-bête', route: 'overview', anchors: ['note'] } }
    }
    case 'memo-read': {
      const text = (read(NOTE_KEY) ?? '').trim()
      return done(...(text ? text.split(/\n+/).slice(0, 20) : ['Il est vide pour l’instant.']))
    }
    case 'memo-clear': keep(NOTE_KEY, ''); return done('Ton pense-bête est vide.')
    case 'link-add': case 'link-remove': {
      const links = parseLinks(read(LINKS_KEY)).filter((l) => (d.do === 'link-add' ? l.url !== d.url : siteName(l.url) !== siteName(d.url)))
      if (d.do === 'link-add' && links.length >= LINKS_MAX) return sorry('Ta liste de liens est pleine. Retires-en un d’abord.')
      keep(LINKS_KEY, JSON.stringify(d.do === 'link-add' ? [...links, { url: d.url, name: siteName(d.url) }] : links))
      return done(d.do === 'link-add' ? `${siteName(d.url)} est dans tes liens.` : `${siteName(d.url)} n’est plus dans tes liens.`, ...(d.do === 'link-add' ? showBlock('links') : []))
    }
  }
}
