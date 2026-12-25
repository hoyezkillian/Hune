import { language } from '../i18n'

/** Le build ne traduit pas les dessins : les mots anglais sont ici, jamais plus longs, complétés d'espaces. */
const english: [string, string][] = [
  ['nettoyage...', 'cleaning...'], ['tout va bien', 'all is well'], ['jeu         travail       soirée', 'game         work        evening'],
  ['icones ', 'icons'], ['texte ', 'text'], ['grand ', 'large'], ['début', 'start'], ['[O] fin', '[O] end'],
  ['temps de jeu', 'time played'], ['succès   ', 'trophies'], [' premier lancement ', ' first setup ──────'], ['agent lancé', 'running'],
  ['mode administrateur', 'administrator mode'], ['alertes Discord', 'Discord alerts'], ['chaîne Twitch ', 'Twitch channel'], ['Steam + IA', 'Steam + AI'],
  ['tout reste sur cette machine', 'it all stays on this machine'], ['filtré', 'filter'], ['ouvert', 'open'],
]
export const translated = (line: string) => (language === 'en' ? english.reduce((s, [fr, en]) => s.replaceAll(fr, en.padEnd(fr.length)), line) : line)
