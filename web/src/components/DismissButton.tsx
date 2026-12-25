import { IconClose } from './icons'

/** Croix qui retire une tâche finie de la liste, sans toucher au fichier. */
export function DismissButton({ name, onClick }: { name: string; onClick: () => void }) {
  return (
    <button type="button" className="icon-button" title="Retirer de la liste. Rien n’est supprimé de ton PC."
      aria-label={`Retirer ${name} de la liste, sans rien supprimer`} onClick={onClick}><IconClose /></button>
  )
}
