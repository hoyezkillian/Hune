// Le panneau par-dessus le jeu est une fenêtre à part : ses couleurs, son pense-bête et sa page ne
// sont pas ceux de Hune. Ce qui ne changerait que lui se demande donc depuis la page Assistant.
import type { Ask, Job } from '../search/asks'
import { ownPage as ownDeeds } from '../search/deeds'

const ownPage: Job['kind'][] = ['show', 'look', 'look-undo', 'language', 'game', 'panel', 'evening']

export const inPanel = () => typeof document !== 'undefined' && document.documentElement.dataset.page === 'panel'

const possible = ({ job }: Ask) => !ownPage.includes(job.kind) && !(job.kind === 'deed' && ownDeeds.includes(job.deed.do))

/** La demande telle qu'elle peut se faire ici, ou null. Ce qui est laissé de côté est annoncé. */
export function fromHere(ask: Ask, panel = inPanel()): Ask | null {
  if (!panel) return ask
  if (ask.job.kind !== 'chain') return possible(ask) ? ask : null
  const asks = ask.job.asks.filter(possible)
  if (!asks.length) return null
  if (asks.length === ask.job.asks.length) return ask
  const missed = ask.job.asks.filter((a) => !possible(a)).map((a) => `« ${a.title} » : demande-le-moi depuis la page Assistant de Hune.`)
  return { ...ask, job: { ...ask.job, asks, missed: [...ask.job.missed, ...missed] }, confirm: ask.confirm ?? { steps: [], close: [], button: 'Tout faire' } }
}
