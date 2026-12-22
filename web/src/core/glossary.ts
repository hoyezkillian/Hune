// Petit dictionnaire de l'outil : une phrase par terme technique, sans jargon.
// Affiché par la bulle « ? » (components/Help.tsx). Un nouveau terme s'ajoute ici.
export const glossary = {
  failedLogins: 'Quelqu’un a tapé un mauvais mot de passe pour entrer sur cet ordinateur. Un ou deux, c’est souvent toi. Beaucoup d’un coup, c’est louche.',
  connections: 'Les programmes de ton PC qui parlent avec Internet ou un autre appareil en ce moment. C’est normal d’en avoir plein.',
  ports: 'Un port, c’est une porte d’entrée numérotée. « Réseau » : d’autres appareils peuvent y frapper. « Ce PC » : elle ne s’ouvre que de l’intérieur.',
  risk: 'Une note de 0 à 100. 0 : rien à signaler. 100 : à traiter tout de suite. Le détail des points est affiché en dessous.',
  bruteForce: 'Un robot essaie plein de mots de passe à la suite. Un mot de passe long et unique suffit à le bloquer.',
  firewall: 'Le videur de ton PC : il bloque les connexions que tu n’as pas demandées. Il doit rester actif.',
  definitions: 'La liste des virus connus par ton antivirus. Plus elle est récente, mieux il te protège.',
  services: 'Des programmes qui tournent en arrière-plan, sans fenêtre.',
  journal: 'Ce que ton système a noté : qui s’est connecté, ce qui a échoué, ce qui a changé.',
  admin: 'Windows réserve certaines informations à l’administrateur. Il te demandera ton accord avant de relancer Hune.',
  cpu: 'Le cerveau du PC. À 100 % pendant longtemps, tout ralentit.',
  ram: 'L’espace de travail du PC. Quand elle est pleine, ferme des programmes ou des onglets.',
  network: 'Ce que ton PC télécharge (reçu) et envoie, en ce moment.',
  diskActivity: 'La vitesse à laquelle tes disques lisent et écrivent. Un pic pendant une installation ou un chargement, c’est normal.',
  tasks: 'Tout ce qui tourne sur le PC, y compris ce que Windows lance tout seul. Quelques centaines, c’est normal.',
  backup: 'Une copie d’un dossier, rangée dans un fichier .zip. Choisis un autre disque : si le premier lâche, tu gardes tout.',
  webhook: 'Un lien secret qui permet à Hune d’écrire dans un salon Discord. Ne le partage pas.',
  droppedFrames: 'Les images que tes spectateurs n’ont pas reçues. Sous 1 %, personne ne le remarque.',
  vod: 'La rediffusion d’un de tes lives sur Twitch.',
  obs: 'Le logiciel gratuit qui filme ton écran et l’envoie sur Twitch.',
  fps: 'Le nombre d’images par seconde. 60 : très fluide. 30 : correct. En dessous, ça saccade.',
  localAi: 'Une IA gratuite qui tourne sur ton PC : tes données ne partent pas sur Internet.',
  steamKey: 'Un code gratuit donné par Steam. Il permet à Hune de lire toute ta bibliothèque et tes succès.',
  youtubeKey: 'Un code gratuit donné par Google. Sans lui, la recherche s’ouvre dans YouTube. Avec, les vidéos s’affichent ici (environ 100 recherches par jour).',
  notes: 'L’IA relit tes notes et tes objectifs avant d’écrire un tuto, pour coller à ta partie.',
  whisper: 'L’IA (Whisper) tourne sur ton PC : ta voix n’est envoyée nulle part.',
  editVsDownload: '« Éditer » ouvre la vidéo tout de suite, sans la télécharger. « Télécharger » en garde une copie complète sur ton PC.',
} as const

export type Term = keyof typeof glossary
