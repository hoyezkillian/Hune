// « Comptes et services » : une ligne par service, son état, et le formulaire du module déplié au clic.
// Les formulaires sont ceux des modules : rien n'est dupliqué.
import { useState, type ReactNode } from 'react'
import { Card } from '../../components/ui'
import { isLive, useGaming, useLive, usePublish, useServer, useTidy, useTwitch } from '../../core/api'
import { PublishAccounts } from '../editor/Publish'
import { GamingSettingsCard } from '../gaming/GamingSettingsCard'
import { ServerCard } from '../server/ServerCard'
import { serverStatus } from '../server/watch'
import { LiveSettingsForm } from '../stream/LiveSettingsForm'
import { TwitchSetup } from '../stream/TwitchSetup'
import { ExtensionCard } from '../tidy/ExtensionCard'
import { Row } from './fields'

type ServiceId = 'twitch' | 'obs' | 'steam' | 'publish' | 'tabs' | 'server'
interface Service { id: ServiceId; label: string; state: string; form: ReactNode }

export function AccountsSection() {
  const [open, setOpen] = useState<ServiceId | null>(null)
  const twitch = useTwitch()
  const live = useLive()
  const gaming = useGaming()
  const publish = usePublish()
  const tidy = useTidy()
  const server = useServer()
  const close = () => setOpen(null)

  const services: Service[] = []
  if (twitch.data) services.push({
    id: 'twitch', label: 'Twitch', state: twitch.data.configured ? `Chaîne reliée : ${twitch.data.channel}` : 'Pas encore relié. Pour tes lives, ton chat et tes rediffusions.',
    form: <TwitchSetup channel={twitch.data.channel} clientHint={twitch.data.clientHint} compact={twitch.data.configured} onSaved={() => setTimeout(twitch.reload, 2500)} />,
  })
  if (live.data) services.push({
    id: 'obs', label: 'OBS et annonces de live', state: live.data.obs.connected ? 'OBS est branché.' : 'OBS est fermé, ou pas encore branché.',
    form: <Card title="OBS et annonces de live"><LiveSettingsForm s={live.data.settings} onSaved={() => { close(); live.reload() }} /></Card>,
  })
  if (gaming.data) services.push({
    id: 'steam', label: 'Steam', state: gaming.data.steam.found || gaming.data.settings.steamKey ? 'Tes jeux sont trouvés.' : 'Introuvable sur ce PC. Tu peux relier ton compte.',
    form: <GamingSettingsCard s={gaming.data.settings} onSaved={gaming.reload} />,
  })
  if (publish.data) {
    const { youtube, tiktok } = publish.data
    services.push({
      id: 'publish', label: 'YouTube et TikTok',
      state: youtube.connected && tiktok.connected ? 'Les deux sont reliés.' : youtube.connected ? 'YouTube est relié.' : tiktok.connected ? 'TikTok est relié.' : 'Pas encore reliés. Pour publier tes montages.',
      form: <Card title="Publier sur YouTube et TikTok"><PublishAccounts data={publish.data} reload={publish.reload} /></Card>,
    })
  }
  const browsers = (tidy.data?.browsers ?? []).filter((b) => b.supported)
  if (browsers.some((b) => !b.connected)) services.push({
    id: 'tabs', label: 'Onglets du navigateur', state: browsers.some((b) => b.connected) ? 'Relié. Tu peux ajouter un autre navigateur.' : 'Pas encore relié. Pour ranger tes onglets.',
    form: <ExtensionCard browsers={tidy.data!.browsers} />,
  })
  if (server.data) services.push({
    id: 'server', label: 'Ton serveur', state: serverStatus(server.data),
    form: <ServerCard s={server.data} onChange={server.reload} />,
  })

  return (
    <>
      <Card anchor="accounts" title="Comptes et services">
        {services.length === 0 && <p className="muted small">Lecture des réglages…</p>}
        <ul className="settings-list">
          {services.map((s) => (
            <Row key={s.id} label={s.label} hint={s.state}>
              {isLive && <button type="button" className="button button-sm" data-opens={s.id === 'server' ? 'server' : undefined} aria-expanded={open === s.id} onClick={() => setOpen(open === s.id ? null : s.id)}>{open === s.id ? 'Fermer' : 'Régler'}</button>}
            </Row>
          ))}
        </ul>
        {!isLive && <p className="muted small">Se règle dans l’application Hune, sur ton PC.</p>}
      </Card>
      {services.find((s) => s.id === open)?.form}
    </>
  )
}
