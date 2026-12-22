import { AgentError } from '../../components/AgentStatus'
import { AsciiBackdrop } from '../../components/AsciiBackdrop'
import { PageHero } from '../../components/ui'
import { useCare } from '../../core/api'
import { CleanCard } from './CleanCard'
import { SlowCard } from './SlowCard'
import { broomArt } from './broomArt'

export function CarePage() {
  const { data, error, reload } = useCare()
  const showClean = () => document.getElementById('nettoyer')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  return (
    <>
      <AsciiBackdrop art={broomArt} />
      <PageHero path="mon-pc" title="Mon PC" intro="Ton PC est lent ou plein ? Hune trouve pourquoi et t’aide à régler ça. Rien n’est supprimé ni fermé sans ton accord." />
      <AgentError error={error} />
      <div className="stack">
        <SlowCard onClean={showClean} />
        <div id="nettoyer"><CleanCard data={data} reload={reload} /></div>
      </div>
    </>
  )
}
