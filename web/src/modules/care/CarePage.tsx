import { AgentError } from '../../components/AgentStatus'
import { AsciiBackdrop } from '../../components/AsciiBackdrop'
import { PageHero } from '../../components/ui'
import { useCare } from '../../core/api'
import { SavingsCard } from '../savings/SavingsCard'
import { CleanCard } from './CleanCard'
import { SlowCard } from './SlowCard'
import { broomArt } from './broomArt'

export function CarePage() {
  const { data, error, reload } = useCare()
  const showClean = () => document.querySelector('[data-anchor="clean"]')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  return (
    <>
      <AsciiBackdrop art={broomArt} />
      <PageHero path="mon-pc" title="Mon PC" intro="Un PC lent ou plein, ça se règle. Hune cherche la cause et te propose quoi faire. Rien n’est supprimé ni fermé sans ton accord." />
      <AgentError error={error} />
      <div className="stack">
        <SlowCard onClean={showClean} />
        <CleanCard data={data} reload={reload} />
        <SavingsCard full />
      </div>
    </>
  )
}
