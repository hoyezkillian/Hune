// Choix d'allure du menu, partagés par « Personnaliser le menu » et la page Réglages.
import type { IconSize, MenuSpace } from '../core/prefs'

export const menuSpaces: { value: MenuSpace; text: string }[] = [{ value: 'compact', text: 'Serré' }, { value: 'normal', text: 'Normal' }, { value: 'airy', text: 'Aéré' }]
export const iconSizes: { value: IconSize; text: string }[] = [{ value: 12, text: 'Petites' }, { value: 16, text: 'Moyennes' }, { value: 20, text: 'Grandes' }]
