// Le bloc « Raccourcis » : les actions proposées. L'identifiant sert à retenir celles qu'on masque.
import { IconArchive, IconBolt, IconBroom, IconGamepad, IconShield, IconSliders, IconTwitch, IconWrench } from '../../components/icons'

export const shortcuts = [
  { id: 'who', href: '#/security', icon: <IconShield />, text: 'Voir qui se connecte à mon PC' },
  { id: 'message', href: '#/security', icon: <IconShield />, text: 'Vérifier un message louche' },
  { id: 'backup', href: '#/home', icon: <IconArchive />, text: 'Sauvegarder un dossier' },
  { id: 'live', href: '#/stream', icon: <IconTwitch />, text: 'Préparer mon prochain live' },
  { id: 'tonight', href: '#/gaming', icon: <IconGamepad />, text: 'Trouver à quoi jouer ce soir' },
  { id: 'tuto', href: '#/gaming', icon: <IconGamepad />, text: 'Trouver un tuto pour mon jeu' },
  { id: 'slow', href: '#/care', icon: <IconBolt />, text: 'Trouver pourquoi mon PC rame' },
  { id: 'space', href: '#/care', icon: <IconBroom />, text: 'Faire de la place sur mon PC' },
  { id: 'discord', href: '#/tools', icon: <IconWrench />, text: 'Compresser une vidéo pour Discord' },
  { id: 'convert', href: '#/tools', icon: <IconWrench />, text: 'Convertir un fichier' },
  { id: 'alerts', href: '#/setup', icon: <IconSliders />, text: 'Recevoir les alertes sur Discord' },
]
