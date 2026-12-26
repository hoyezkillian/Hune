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
export const Bell = () => <path className="s-line" style={{ stroke: 'var(--panel-2)' }} d="M1 12H14C12 10 12 8 12 6C12 -1 3 -1 3 6C3 8 3 10 1 12ZM6 15H9" />
export const Mic = ({ off }: { off?: boolean }) => <path className="s-line" style={off ? { stroke: 'var(--panel-2)' } : undefined} d="M4 3A3 3 0 0 1 10 3V7A3 3 0 0 1 4 7ZM1 7A6 6 0 0 0 13 7M7 13V16" />
/** La hune de l'Assistant, avec ses yeux ; elle sourit une fois la demande faite */
export const Hune = ({ happy }: { happy: boolean }) => (
  <>
    <Box x={26} y={0} w={8} h={12} r={3} c="s-on" />
    <path className="s-on" d="M2 16H58L47.3 35.3H12.7Z" />
    <Box x={26} y={39} w={8} h={32} r={3} c="s-on" />
    <g style={seen(!happy)}><Box x={19.5} y={20.5} w={4.5} h={9} r={2.2} c="s-off" /><Box x={36} y={20.5} w={4.5} h={9} r={2.2} c="s-off" /></g>
    <g style={seen(happy)}><path className="s-line" style={{ stroke: 'var(--panel-2)' }} d="M18.5 28Q22 22.5 25.5 28M34.5 28Q38 22.5 41.5 28" /></g>
  </>
)
/** La demande s'écrit (instant 0), part (1), puis la hune sourit au dernier instant. */
export const Asked = ({ s, happy, w, children }: { s: number; happy: boolean; w: number; children: ReactNode }) => (
  <>
    <g style={at(14, 26, .95)}><Hune happy={happy} /></g>
    <path className="s-dash" d="M8 95H80" />
    <g style={at(92, s >= 1 ? 9 : 44)}>
      <Box x={0} y={0} w={w} h={24} r={9} c={s >= 1 ? 's-soft' : 's-box'} />
      <text x={11} y={16}>{children}</text>
    </g>
  </>
)
