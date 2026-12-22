// Page « Mon PC » fictive (démo) : un PC un peu chargé, avec de la place à récupérer.
import type { CareDiagnosis, CareItem, CareOverview } from './types'

const MB = 1024 ** 2
const GB = 1024 ** 3
const daysAgo = (d: number) => new Date(Date.now() - d * 86_400_000).toISOString()
const downloads = 'C:\\Users\\killian\\Downloads'
const file = (id: string, name: string, folder: string, bytes: number, days: number, extra: Partial<CareItem> = {}): CareItem =>
  ({ id, name, folder, bytes, date: daysAgo(days), dir: false, installer: false, ...extra })

export const careOverview: CareOverview = {
  bin: { supported: true, count: 37, bytes: 1.8 * GB },
  scan: {
    state: 'done',
    step: '',
    finishedAt: new Date().toISOString(),
    temp: { files: 4218, bytes: 3.4 * GB },
    downloads: [
      file('d1', 'debian-13-netinst.iso', downloads, 790 * MB, 143, { installer: true }),
      file('d2', 'Pack textures', downloads, 612 * MB, 98, { dir: true }),
      file('d3', 'OBS-Studio-Installer.exe', downloads, 148 * MB, 211, { installer: true }),
      file('d4', 'cours-reseaux.zip', downloads, 64 * MB, 87),
    ],
    duplicates: [
      { id: 'g1', bytes: 1.2 * GB, files: [file('f1', 'clip-boss-final.mp4', 'C:\\Users\\killian\\Videos', 1.2 * GB, 40), file('f2', 'clip-boss-final (1).mp4', downloads, 1.2 * GB, 32)] },
      { id: 'g2', bytes: 18 * MB, files: [file('f3', 'IMG_2041.png', 'C:\\Users\\killian\\Pictures', 18 * MB, 300), file('f4', 'IMG_2041 - Copie.png', 'C:\\Users\\killian\\Desktop', 18 * MB, 120)] },
    ],
    moreDownloads: 0,
    moreDuplicates: 0,
  },
}

export const careDiagnosis = (): CareDiagnosis => ({
  at: new Date().toISOString(),
  level: 'warning',
  headline: 'J’ai trouvé 2 raisons.',
  findings: [
    { id: 'ram', level: 'warning', title: 'Trop de choses sont ouvertes en même temps', text: 'La mémoire est remplie à 88 %, alors ton PC doit sans cesse ranger et ressortir des choses. Le plus gros est Photoshop (3,1 Go).', actions: [{ kind: 'close', app: 'Photoshop.exe', label: 'Fermer Photoshop' }] },
    { id: 'uptime', level: 'warning', title: 'Ton PC n’a pas redémarré depuis 12 jours', text: 'Un redémarrage remet tout à neuf. L’éteindre ne suffit pas toujours : il faut choisir « Redémarrer ». Enregistre ton travail avant.', actions: [{ kind: 'restart', app: '', label: 'Redémarrer mon PC' }] },
  ],
  checked: ['Processeur', 'Place sur le disque'],
})
