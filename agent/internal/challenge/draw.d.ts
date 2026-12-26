// Types de draw.js, pour l'aperçu de HUNE Studio (web/src/modules/stream).
export interface PanelBox { x: number; y: number; w: number; h: number }
export interface PanelDrawing {
  svg: string
  /** Place de chaque bloc, en fractions du panneau */
  boxes: Record<string, PanelBox>
  frame: PanelBox
  radius: number
  /** Taille du plus petit texte, en pixels du cadre */
  smallest: number
}
export type Measure = (text: string, font: string, weight: number) => number
export function face(font: string): string
export function clockText(ms: number): string
export function drawPanel(
  view: object, width: number, height: number, words: Record<string, string>, measure: Measure,
  options?: { picture?: string; hour?: string; clip?: string; cover?: (game: { name: string; image: string; appId: number }) => string },
): PanelDrawing
