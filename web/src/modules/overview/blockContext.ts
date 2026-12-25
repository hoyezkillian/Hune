// Ce qu'un bloc lit de ses réglages. Hors de la vue d'ensemble (la même carte sert parfois ailleurs),
// tout est dans son état de départ.
import { createContext, useContext } from 'react'
import { HEAD, shows, type BlockOptions } from './blockOptions'
import type { Placed } from './layout'

export interface BlockView {
  title?: string
  /** Titre masqué */
  bare: boolean
  shows: (part: string) => boolean
  hides: (item: string) => boolean
  /** Nombre de lignes : choisi, sinon selon la hauteur du bloc */
  count: (perRow: number) => number
}

export const blockView = ({ id, h }: Placed, o: BlockOptions = {}): BlockView => ({
  title: o.title,
  bare: !shows(id, o, HEAD),
  shows: (part) => shows(id, o, part),
  hides: (item) => o.hide?.includes(item) ?? false,
  count: (perRow) => o.count ?? perRow * h,
})

const plain: BlockView = { bare: false, shows: () => true, hides: () => false, count: (n) => n }

export const BlockContext = createContext<BlockView>(plain)
export const useBlock = () => useContext(BlockContext)
