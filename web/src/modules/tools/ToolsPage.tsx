import { useState } from 'react'
import { AgentError } from '../../components/AgentStatus'
import { AsciiBackdrop } from '../../components/AsciiBackdrop'
import { PageHero } from '../../components/ui'
import { useToolbox } from '../../core/api'
import { isStore } from '../../core/edition'
import { CaptureCard } from './CaptureCard'
import { DropCard } from './DropCard'
import { LinkCard } from './LinkCard'
import { ResultsCard } from './ResultsCard'
import { SortCard } from './SortCard'
import { toolsArt } from './art'

export function ToolsPage() {
  const [fast, setFast] = useState(false)
  const { data, error, reload } = useToolbox(fast ? 700 : 10_000)
  const running = data?.jobs.some((j) => j.state === 'running') ?? false
  if (running !== fast) setFast(running) // on ne regarde souvent que lorsqu'il se passe quelque chose
  return (
    <>
      <AsciiBackdrop art={toolsArt} speed={running ? 1.6 : 1} />
      <PageHero title="Outils" intro="Compresse, convertis, assemble, sans site plein de pubs. Tes fichiers restent sur ton PC." />
      <AgentError error={error} />
      <div className="stack">
        <DropCard onStarted={reload} />
        {data && <ResultsCard data={data} reload={reload} />}
        <div className="tools-pair">
          {!isStore && <LinkCard onStarted={reload} />}
          <CaptureCard available={data?.windows ?? true} onStarted={reload} />
        </div>
        <SortCard canUndo={data?.canUndo ?? 0} reload={reload} />
      </div>
    </>
  )
}
