import { createContext } from 'react'

/** Nom choisi pour une carte, ou titre masqué : posé par la vue d'ensemble autour de chaque bloc. */
export const CardLook = createContext<{ title?: string; bare?: boolean }>({})
