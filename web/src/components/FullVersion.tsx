// Version du Microsoft Store : dire ce qui manque, et que Hune complet existe. Les règles du Store
// (10.1.5, 10.2.9) laissent parler des limites de l'appli, mais pas proposer un téléchargement
// ailleurs : du texte seulement, jamais de lien ni de bouton vers le fichier (store/LISEZMOI.md).
import type { ReactNode } from 'react'
import { isStore } from '../core/edition'
import { goTo } from '../core/goto'
import { Card } from './ui'

/** Une ligne là où une fonction manque. Rien dans la version complète. */
export function FullVersionNote({ children, className = '' }: { children: ReactNode; className?: string }) {
  if (!isStore) return null
  return <p className={`muted small ${className}`}>{children} <button type="button" className="linklike" onClick={() => goTo('settings', ['edition'])}>Voir les différences</button></p>
}

/** Réglages : ce que la version complète fait en plus. */
export function EditionCard() {
  if (!isStore) return null
  return (
    <Card anchor="edition" title="Ta version de Hune">
      <p>Tu as la version du Microsoft Store. Windows la met à jour tout seul.</p>
      <p>Il existe aussi une version complète, proposée sur le site de Hune. Elle peut demander les droits administrateur, ce que le Store ne permet pas. Elle sait donc aussi :</p>
      <ul>
        <li>mesurer les images par seconde (FPS) de tes jeux ;</li>
        <li>te montrer les mots de passe ratés sur ton PC ;</li>
        <li>bloquer une adresse suspecte ;</li>
        <li>réactiver le pare-feu et relancer un service.</li>
      </ul>
      <p className="muted small">Elle est gratuite aussi, et peut reprendre tes réglages : enregistre-les avec « Mes réglages me suivent ». Garde une seule des deux ouverte à la fois.</p>
    </Card>
  )
}
