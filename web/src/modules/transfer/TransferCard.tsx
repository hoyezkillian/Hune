// Carte « Mes réglages me suivent » : un fichier à garder, puis à redonner à Hune sur un autre PC
// ou après une réinstallation. Les comptes et les clés n'y vont que chiffrés par un mot de passe.
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Card } from '../../components/ui'
import { useAction } from '../../components/useAction'
import { checkSettings, isLive, restoreSettings, saveSettings, useTransfer } from '../../core/api'
import { goTo } from '../../core/goto'
import type { SettingsFile, SettingsSummary } from '../../core/types'
import { readBrowser, writeBrowser } from './browser'
import { itemName, skippedText } from './items'

const MIN_PASSWORD = 8
/** Juste après un retour, la page revient sur cette carte pour dire ce qui s'est passé. */
const JUST_NOW_MS = 2 * 60_000

type Step = { id: 'start' } | { id: 'save' } | { id: 'restore'; file: SettingsFile; summary: SettingsSummary }

export function TransferCard() {
  const [step, setStep] = useState<Step>({ id: 'start' })
  const [saved, setSaved] = useState('')
  const picker = useRef<HTMLInputElement>(null)
  const { busy, msg, run } = useAction()
  const { data } = useTransfer()
  const last = data?.last

  useEffect(() => {
    if (last && Date.now() - Date.parse(last.at) < JUST_NOW_MS) goTo('settings', ['transfer'])
  }, [last])

  const open = (picked: File | undefined) => {
    if (!picked) return
    setSaved('')
    void run(async () => {
      let file: SettingsFile
      try {
        file = JSON.parse(await picked.text()) as SettingsFile
      } catch {
        throw new Error('Ce fichier n’est pas une sauvegarde de Hune.')
      }
      setStep({ id: 'restore', file, summary: await checkSettings(file) })
    })
  }

  return (
    <Card anchor="transfer" title="Mes réglages me suivent" className="transfer-card">
      {last && step.id === 'start' && (
        <div className="notice" role="status">
          <b>Réglages retrouvés le {new Date(last.at).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' })}.</b>
          {last.skipped.length > 0 && <ul>{last.skipped.map((s, i) => <li key={i}>{skippedText(s)}</li>)}</ul>}
        </div>
      )}
      {step.id === 'start' && (
        <>
          <p>Nouveau PC ou réinstallation ? Garde tes réglages dans un fichier, et retrouve ton Hune comme tu l’as laissé.</p>
          {isLive
            ? (
              <div className="row-buttons">
                <button type="button" className="button button-primary" disabled={busy} onClick={() => { setSaved(''); setStep({ id: 'save' }) }}>Sauvegarder mes réglages</button>
                <button type="button" className="button" disabled={busy} onClick={() => picker.current?.click()}>J’ai déjà une sauvegarde</button>
                <input ref={picker} type="file" accept=".hune,.json" hidden onChange={(e) => { open(e.target.files?.[0]); e.target.value = '' }} />
              </div>
            )
            : <p className="muted small">Se fait dans l’application Hune, sur ton PC.</p>}
          {saved && <p className="small" role="status">« {saved} » est dans tes téléchargements. Copie-le sur une clé USB ou dans ton cloud : c’est lui qu’il faudra redonner à Hune.</p>}
          {msg?.text && <p className="small accent-text-warn" role="alert">{msg.text}</p>}
        </>
      )}
      {step.id === 'save' && <SaveForm onClose={() => setStep({ id: 'start' })} onSaved={(name) => { setSaved(name); setStep({ id: 'start' }) }} />}
      {step.id === 'restore' && <RestoreForm file={step.file} summary={step.summary} onClose={() => setStep({ id: 'start' })} />}
    </Card>
  )
}

function SaveForm({ onClose, onSaved }: { onClose: () => void; onSaved: (name: string) => void }) {
  const [accounts, setAccounts] = useState(false)
  const [password, setPassword] = useState('')
  const { busy, msg, run } = useAction()

  function submit(e: FormEvent) {
    e.preventDefault()
    void run(async () => {
      const file = await saveSettings(readBrowser(), accounts ? password : '')
      const day = new Date()
      const name = `Mon-Hune-${[day.getFullYear(), day.getMonth() + 1, day.getDate()].map((n) => String(n).padStart(2, '0')).join('-')}.hune`
      const url = URL.createObjectURL(new Blob([JSON.stringify(file)], { type: 'application/octet-stream' }))
      const a = document.createElement('a')
      a.href = url
      a.download = name
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 60_000)
      onSaved(name)
    })
  }

  return (
    <form className="transfer-form" onSubmit={submit}>
      <p>Dans le fichier : tes couleurs, ton menu, tes widgets, tes modes, tes raccourcis, tes notes et tes idées.</p>
      <label className="check">
        <input type="checkbox" checked={accounts} disabled={busy} onChange={(e) => setAccounts(e.target.checked)} />
        <span><b>Garder aussi mes comptes</b><span className="muted small">Twitch, YouTube, TikTok, OBS, Discord, Steam, IA et téléphone. Sinon, il faudra les rebrancher.</span></span>
      </label>
      {accounts && (
        <label className="transfer-password">
          Choisis un mot de passe pour les protéger
          <input className="input" type="password" autoComplete="new-password" autoFocus required minLength={MIN_PASSWORD} disabled={busy} value={password} onChange={(e) => setPassword(e.target.value)} />
          <span className="muted small">8 caractères au moins. Note-le bien : sans lui, tes comptes ne pourront pas être retrouvés.</span>
        </label>
      )}
      <div className="row-buttons">
        <button type="submit" className="button button-primary" disabled={busy}>{busy ? 'Préparation…' : 'Enregistrer le fichier'}</button>
        <button type="button" className="button" disabled={busy} onClick={onClose}>Annuler</button>
      </div>
      {msg?.text && <p className="small accent-text-warn" role="alert">{msg.text}</p>}
    </form>
  )
}

function RestoreForm({ file, summary, onClose }: { file: SettingsFile; summary: SettingsSummary; onClose: () => void }) {
  const [accounts, setAccounts] = useState(summary.locked)
  const [password, setPassword] = useState('')
  const { busy, msg, run } = useAction()
  const items = [...(file.browser ? ['Couleurs, menu et affichage'] : []), ...summary.items.map(itemName)]

  function submit(e: FormEvent) {
    e.preventDefault()
    void run(() => restoreSettings(file, accounts ? password : '', () => writeBrowser(file.browser)))
  }

  return (
    <form className="transfer-form" onSubmit={submit}>
      <p>Sauvegarde du <b>{new Date(summary.at).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' })}</b>{summary.pc && <>, faite sur <b>{summary.pc}</b></>}.</p>
      <ul className="transfer-items">{items.map((name) => <li key={name}>{name}</li>)}</ul>
      {summary.backups.length > 0 && (
        <div>
          <p className="small">Hune recommencera à copier ces dossiers :</p>
          <ul className="small">{summary.backups.map((b) => <li key={b}>{b}</li>)}</ul>
        </div>
      )}
      {summary.locked && (
        <>
          <label className="check">
            <input type="checkbox" checked={accounts} disabled={busy} onChange={(e) => setAccounts(e.target.checked)} />
            <span><b>Retrouver aussi mes comptes</b><span className="muted small">Décoche si tu n’as plus le mot de passe : le reste revient quand même.</span></span>
          </label>
          {accounts && (
            <label className="transfer-password">
              Mot de passe de la sauvegarde
              <input className="input" type="password" autoComplete="off" autoFocus required disabled={busy} value={password} onChange={(e) => setPassword(e.target.value)} />
            </label>
          )}
        </>
      )}
      <p className="muted small">Ces réglages remplacent ceux de ce PC. Tes notes déjà ici restent, et un compte absent de la sauvegarde reste branché. N’ouvre qu’une sauvegarde faite par toi.</p>
      <div className="row-buttons">
        <button type="submit" className="button button-primary" disabled={busy}>{busy ? 'Hune redémarre…' : 'Retrouver mes réglages'}</button>
        <button type="button" className="button" disabled={busy} onClick={onClose}>Annuler</button>
      </div>
      {msg?.text && <p className="small accent-text-warn" role="alert">{msg.text}</p>}
    </form>
  )
}
