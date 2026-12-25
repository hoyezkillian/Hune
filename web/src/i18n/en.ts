// Toutes les traductions anglaises, rangées par module. Chargé seulement si la page est en anglais.
const files = import.meta.glob<Record<string, string>>('./en/*.json', { eager: true, import: 'default' })

export default new Map(Object.values(files).flatMap((f) => Object.entries(f)))
