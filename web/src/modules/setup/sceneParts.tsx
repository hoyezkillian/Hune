// Les pièces des petites scènes de la visite (`scenes.tsx`).
import type { ReactNode } from 'react'
import { at, seen } from './sceneStyle'

/** Le curseur ; `click` dessine l'onde du clic (une nouvelle valeur la relance). */
export const Cursor = ({ x, y, click }: { x: number; y: number; click?: number | false }) => (
  <g style={at(x, y)}>
    {click !== undefined && click !== false && <circle key={click} className="s-click" r={11} />}
    <path className="s-arrow" d="M0 0V15L4 11.4L6.6 17L9.4 15.7L6.9 10.3H12Z" />
  </g>
)
export const Box = ({ x, y, w, h, r = 7, c = 's-box' }: { x: number; y: number; w: number; h: number; r?: number; c?: string }) =>
  <rect className={c} x={x} y={y} width={w} height={h} rx={r} />
/** Une petite fenêtre : barre du haut et deux lignes */
export const Win = ({ w = 58, h = 38 }: { w?: number; h?: number }) => (
  <>
    <Box x={0} y={0} w={w} h={h} r={5} />
    <path className="s-line" style={{ strokeWidth: 1.2 }} d={`M${w - 11} 4.5l4 4m0-4l-4 4`} />
    <Box x={7} y={14} w={w - 24} h={4} r={2} c="s-soft" />
    {h > 30 && <Box x={7} y={23} w={w - 34} h={4} r={2} c="s-soft" />}
  </>
)
export const Check = () => <path className="s-line" d="M0 4L3.5 7.5L10 0" />
export const Play = ({ c = 's-on' }: { c?: string }) => <path className={c} d="M0 0L11 6.5L0 13Z" />
export const Glass = () => <path className="s-line" d="M5.5 11A5.5 5.5 0 1 0 5.5 0A5.5 5.5 0 0 0 5.5 11M9.6 9.6L14 14" />
export const Pad = () => (
  <>
    <path className="s-line" d="M9 0H31C37 0 40 5 40 12C40 19 38 23 34 23C30 23 29 17 25 17H15C11 17 10 23 6 23C2 23 0 19 0 12C0 5 3 0 9 0Z" />
    <path className="s-line" d="M11 5.5V11.5M8 8.5H14" />
    <circle className="s-on" cx={27} cy={10.5} r={1.8} /><circle className="s-on" cx={31} cy={6.5} r={1.8} />
  </>
)
export const Hills = () => <path className="s-soft" d="M0 40L26 8L44 28L62 14L92 40Z" />
export const Person = () => <path className="s-soft" d="M20 18A9 9 0 1 0 20 0A9 9 0 0 0 20 18M0 40C0 28 8 22 20 22C32 22 40 28 40 40Z" />
export const Pause = () => <><Box x={0} y={0} w={8} h={26} r={2} c="s-soft" /><Box x={16} y={0} w={8} h={26} r={2} c="s-soft" /></>
export const Button = ({ x, y, w, children, pressed }: { x: number; y: number; w: number; children: ReactNode; pressed: boolean }) => (
  <g style={at(x, y)}>
    <Box x={0} y={0} w={w} h={24} r={8} c="s-on" />
    <g style={seen(!pressed, .7)}><text className="s-mid s-on-text" x={w / 2} y={16}>{children}</text></g>
  </g>
)
