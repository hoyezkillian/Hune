// Petites scènes de la visite guidée : un curseur fait le geste à la place de la personne, et on
// voit ce que ça change. Dessinées en SVG (300 × 116) et non en caractères : selon les polices du
// PC, certains caractères sont plus larges que les autres et les cadres se décalaient.
// `draw(s)` donne l'image de l'instant `s` ; la dernière est celle qu'on voit sans animation.
import type { ReactNode } from 'react'
import type { ProfileId } from './profiles'
import { assistantScenes } from './assistantScenes'
import { Box, Button, Check, Cursor, Glass, Hills, Hune, Pad, Pause, Person, Play, Win } from './sceneParts'
import { at, seen } from './sceneStyle'
import type { StopId } from './tourSteps'

export interface Scene { steps: number; draw: (s: number) => ReactNode }

const menuRow = [20, 45, 70]
const chat = [5, 8, 4, 9, 6, 5, 10, 6, 7, 5, 9, 7, 5, 8, 6, 9, 5, 7, 4, 8, 6, 5, 9, 6]
const laugh: Record<number, number> = { 12: 20, 13: 34, 14: 44, 15: 38, 16: 24 }

export const scenes: Record<StopId, Scene> = {
  ...assistantScenes,
  menu: {
    steps: 3,
    draw: (s) => {
      const open = s >= 2
      return (
        <>
          <Box x={10} y={10} w={96} h={96} />
          <g style={at(16, open ? menuRow[1] : menuRow[0])}><Box x={0} y={0} w={84} h={22} r={6} c="s-soft" /></g>
          {menuRow.map((y) => <circle key={y} className="s-on" cx={28} cy={y + 11} r={3} />)}
          <text x={38} y={35}>Accueil</text>
          <text x={38} y={60}>Mon PC</text>
          <text x={38} y={85}>Sécurité</text>
          <Box x={116} y={10} w={174} h={96} />
          <g style={seen(!open)}>
            <text x={130} y={32}>Accueil</text>
            {[130, 206].flatMap((x) => [42, 72].map((y) => <Box key={`${x}-${y}`} x={x} y={y} w={70} h={24} r={5} c="s-soft" />))}
          </g>
          <g style={seen(open)}>
            <text x={130} y={32}>Mon PC</text>
            {[110, 72, 128].map((w, i) => <g key={w}><Box x={130} y={48 + i * 17} w={146} h={7} r={3.5} c="s-soft" /><Box x={130} y={48 + i * 17} w={w} h={7} r={3.5} c="s-on" /></g>)}
          </g>
          <Cursor x={s === 0 ? 190 : 88} y={s === 0 ? 84 : 58} click={open && 1} />
        </>
      )
    },
  },
  assistant: {
    steps: 5,
    draw: (s) => {
      const sent = s >= 3
      return (
        <>
          <g style={at(20, 26)}><Hune happy={s >= 4} /></g>
          <path className="s-dash" d="M10 98H90" />
          <Box x={104} y={78} w={184} h={28} r={9} />
          <circle className="s-soft" cx={272} cy={92} r={8} />
          <path className="s-line" d="M272 96V88.5M269 91L272 88L275 91" />
          <g style={{ ...at(0, sent ? -68 : 0), ...seen(s >= 1) }}>
            <g style={seen(sent)}><Box x={180} y={80} w={108} h={24} r={9} c="s-soft" /></g>
            <g style={at(sent ? 191 : 116, 96)}><text x={0} y={0}>{s === 1 ? 'Range' : 'Range tout'}</text></g>
          </g>
          <g style={{ ...at(104, s >= 4 ? 43 : 51), ...seen(s >= 4) }}>
            <Box x={0} y={0} w={130} h={28} r={9} c="s-on" />
            <g style={at(13, 10)}><path className="s-line" style={{ stroke: 'var(--panel)' }} d="M0 4L3.5 7.5L10 0" /></g>
            <text className="s-on-text" x={32} y={18}>Tout est rangé</text>
          </g>
        </>
      )
    },
  },
  tonight: {
    steps: 4,
    draw: (s) => (
      <>
        {[0, 1, 2].map((i) => (
          <g key={i}>
            <Box x={48 + i * 70} y={10} w={64} h={22} r={11} c={i === 1 && s >= 1 ? 's-on' : 's-box'} />
            <text className={`s-mid ${i === 1 && s >= 1 ? 's-on-text' : 's-dim'}`} x={80 + i * 70} y={25}>{i === 0 ? '30 min' : i === 1 ? '1 h' : '2 h'}</text>
          </g>
        ))}
        {[0, 1, 2].map((i) => (
          <g key={i} style={{ ...at(82 + i * 68, 74, s >= 3 && i === 1 ? 1.12 : 1), ...seen(!(s >= 2 && i !== 1), .3) }}>
            <Box x={-29} y={-29} w={58} h={58} c={s >= 3 && i === 1 ? 's-on' : 's-box'} />
            <g style={{ ...at(-20, -11), ...seen(!(s >= 3 && i === 1)) }}><Pad /></g>
            {i === 1 && <g style={{ ...at(-5, -8, 1.2), ...seen(s >= 3) }}><Play c="s-off" /></g>}
          </g>
        ))}
        <Cursor x={s === 0 ? 236 : s < 3 ? 156 : 160} y={s === 0 ? 70 : s < 3 ? 22 : 80} click={(s === 1 && 1) || (s >= 3 && 2)} />
      </>
    ),
  },
  gameMode: {
    steps: 3,
    draw: (s) => (
      <>
        {([[14, 12], [82, 10], [48, 30]] as const).map(([x, y], i) => <g key={x} style={{ ...at(x, y + (s >= 2 ? 8 : 0), s >= 2 ? .8 : 1), ...seen(s < 2), transitionDelay: `${i * .12}s` }}><Win /></g>)}
        <g style={seen(s >= 2)}><text className="s-dim" x={16} y={46}>Applis fermées</text></g>
        <Button x={14} y={80} w={76} pressed={s === 1}>Lancer</Button>
        <g style={{ ...at(222, 58, s >= 2 ? 1 : .72), ...seen(s >= 2, .45) }}>
          <Box x={-66} y={-46} w={132} h={92} />
          <g style={at(-26, -24, 1.3)}><Pad /></g>
          <text className="s-mid" x={0} y={32}>Ton jeu</text>
        </g>
        <Cursor x={s === 0 ? 130 : 78} y={s === 0 ? 100 : 94} click={s >= 1 && 1} />
      </>
    ),
  },
  panel: {
    steps: 4,
    draw: (s) => (
      <>
        <clipPath id="scene-game"><rect x={10} y={8} width={280} height={100} rx={8} /></clipPath>
        <Box x={10} y={8} w={280} h={100} r={8} />
        <g clipPath="url(#scene-game)">
          <g style={at(16, 28, 2)}><Hills /></g>
          <circle className="s-soft" cx={56} cy={32} r={9} />
          <text x={86} y={28}>Ton jeu</text>
          <g style={at(s >= 1 ? 168 : 300, 16)}>
            <Box x={0} y={0} w={114} h={84} r={9} c="s-on" />
            <text className="s-on-text" x={12} y={20} style={{ fontWeight: 700 }}>Hune</text>
            <text className="s-on-text" x={12} y={40}>Jeu</text>
            <text className="s-on-text" x={12} y={64}>Vocal</text>
            {[37, 61].map((y) => <rect key={y} x={50} y={y - 2} width={52} height={4} rx={2} fill="var(--panel)" opacity={.35} />)}
            <circle className="s-off" cx={92} cy={37} r={5} />
            <g style={at(s >= 3 ? 94 : 60, 61)}><circle className="s-off" r={5} /></g>
          </g>
        </g>
        {s >= 2 && <Cursor x={s >= 3 ? 262 : 228} y={78} click={s === 2 && 1} />}
      </>
    ),
  },
  live: {
    steps: 4,
    draw: (s) => (
      <>
        {[0, 1].map((i) => (
          <g key={i}>
            <Box x={14} y={12 + i * 30} w={124} h={24} r={7} />
            <text x={24} y={28 + i * 30}>{i === 0 ? 'Titre' : 'Jeu'}</text>
            <g style={{ ...at(118, 20 + i * 30), ...seen(s >= 1), transitionDelay: `${i * .25}s` }}><Check /></g>
          </g>
        ))}
        <Button x={14} y={78} w={124} pressed={s === 2}>Lancer le live</Button>
        <Box x={156} y={12} w={132} h={90} r={8} />
        <g style={{ ...at(196, 44, 1.3), ...seen(s >= 3, .4) }}><Person /></g>
        <g style={seen(s < 3)}><text className="s-dim" x={168} y={31}>Hors ligne</text></g>
        <g style={seen(s >= 3)}><circle className="s-live" cx={171} cy={27} r={4} /><text x={181} y={31}>En direct</text></g>
        <Cursor x={s < 2 ? 146 : 126} y={s < 2 ? 60 : 93} click={s >= 2 && 1} />
      </>
    ),
  },
  scenes: {
    steps: 5,
    draw: (s) => {
      const on = s < 2 ? 0 : s < 4 ? 1 : 2
      return (
        <>
          <Box x={12} y={10} w={162} h={96} r={8} />
          <g style={{ ...at(24, 38, 1.5), ...seen(on === 0) }}><Hills /></g>
          <g style={{ ...at(63, 42, 1.5), ...seen(on === 1) }}><Person /></g>
          <g style={{ ...at(77, 40, 1.4), ...seen(on === 2) }}><Pause /></g>
          <circle className="s-live" cx={25} cy={23} r={4} />
          <text className="s-dim" x={34} y={27}>Vu par tes viewers</text>
          {[0, 1, 2].map((i) => (
            <g key={i}>
              <Box x={188} y={10 + i * 34} w={100} h={28} r={7} c={i === on ? 's-on' : 's-box'} />
              <text className={i === on ? 's-on-text' : ''} x={200} y={28 + i * 34}>{i === 0 ? 'Jeu' : i === 1 ? 'Caméra' : 'Pause'}</text>
            </g>
          ))}
          <Cursor x={262} y={s === 0 ? 30 : s < 3 ? 60 : 94} click={(s === 2 && 1) || (s === 4 && 2)} />
        </>
      )
    },
  },
  clips: {
    steps: 4,
    draw: (s) => (
      <>
        <text className="s-dim" x={14} y={22}>Ton chat</text>
        {chat.map((h, i) => {
          const tall = laugh[i]
          return <g key={i} style={{ transformOrigin: '0 100px', transform: `scaleY(${tall && s < 1 ? h / tall : 1})` }}><Box x={14 + i * 11.5} y={100 - (tall ?? h)} w={7} h={tall ?? h} r={2} c={tall && s >= 2 ? 's-on' : 's-soft'} /></g>
        })}
        <g style={seen(s === 1)}><text className="s-mid" x={184} y={46}>MDR</text></g>
        <g style={seen(s >= 2)}><rect className="s-line" x={148} y={50} width={64} height={56} rx={6} /></g>
        <g style={{ ...at(140, s >= 3 ? 8 : 24), ...seen(s >= 3) }}>
          <Box x={0} y={0} w={82} h={30} r={8} c="s-on" />
          <g style={at(12, 8.5)}><Play c="s-off" /></g>
          <text className="s-on-text" x={31} y={19}>Un clip !</text>
        </g>
      </>
    ),
  },
  tidy: {
    steps: 4,
    draw: (s) => {
      const away = s >= 2
      return (
        <>
          <Box x={204} y={12} w={84} h={92} r={9} />
          {([[16, 10], [84, 14], [40, 32]] as const).map(([x, y], i) => <g key={x} style={{ ...at(away ? 217 : x, away ? 20 + i * 25 : y), transitionDelay: `${i * .12}s` }}><Win h={away ? 21 : 38} /></g>)}
          <g style={{ ...at(16, 28), ...seen(s >= 3) }}><g style={at(0, 6)}><Check /></g><text x={18} y={14}>Tout est rangé</text><text className="s-dim" x={18} y={31}>et facile à rouvrir</text></g>
          <Button x={16} y={82} w={76} pressed={s === 1}>Ranger</Button>
          <Cursor x={s === 0 ? 140 : 80} y={s === 0 ? 92 : 94} click={s >= 1 && 1} />
        </>
      )
    },
  },
  slow: {
    steps: 4,
    draw: (s) => {
      const full = [30, 122, 58]
      return (
        <>
          {full.map((w, i) => {
            const hot = i === 1 && s >= 3
            return (
              <g key={w}>
                <text x={16} y={29 + i * 32}>{i === 0 ? 'Processeur' : i === 1 ? 'Mémoire' : 'Disque'}</text>
                <Box x={92} y={20 + i * 32} w={132} h={11} r={5.5} c="s-soft" />
                <g style={{ transformOrigin: '92px 0', transform: `scaleX(${s >= i + 1 || s >= 3 ? 1 : .04})` }}><Box x={92} y={20 + i * 32} w={w} h={11} r={5.5} c={hot ? 's-hot' : 's-on'} /></g>
              </g>
            )
          })}
          <g style={seen(s >= 3)}><text className="s-hot" x={232} y={61} style={{ fontWeight: 700 }}>Trouvé !</text></g>
          <g style={{ ...at(238, 14 + Math.min(s, 2) * 32, 1.3), ...seen(s < 3) }}><Glass /></g>
        </>
      )
    },
  },
  files: {
    steps: 4,
    draw: (s) => (
      <>
        <rect className="s-dash" x={92} y={12} width={104} height={92} rx={10} />
        <g style={seen(s === 0)}><text className="s-mid s-dim" x={144} y={62}>Dépose ici</text></g>
        <g style={at(s === 0 ? 48 : s < 3 ? 144 : 246, s < 3 ? 58 : 48, s < 2 ? 1 : .74)}>
          <path className="s-box" d="M-25 -34H12L25 -21V34H-25Z" />
          <path className="s-box" d="M12 -34V-21H25Z" />
          <g style={at(-6, -14)}><Play /></g>
          <g style={seen(s < 2)}><text className="s-mid" x={0} y={24}>48 Mo</text></g>
          <g style={seen(s >= 2)}><text className="s-mid" x={0} y={24} style={{ fontSize: 15 }}>9 Mo</text></g>
        </g>
        <g style={seen(s >= 3)}><text className="s-mid" x={246} y={98}>Prête à envoyer</text></g>
        <g style={seen(s < 2)}><Cursor x={s === 0 ? 68 : 164} y={82} click={s === 1 && 1} /></g>
      </>
    ),
  },
  scam: {
    steps: 4,
    draw: (s) => (
      <>
        <path className="s-box" d="M28 14H206A10 10 0 0 1 216 24V78A10 10 0 0 1 206 88H44L28 102V88A10 10 0 0 1 18 78V24A10 10 0 0 1 28 14Z" />
        <text x={32} y={39}>Votre colis est bloqué.</text>
        <text x={32} y={66} style={{ textDecoration: 'underline' }}>Payez 1,99 € ici</text>
        <g style={seen(s >= 2)}><rect className="s-hot-line" x={25} y={51} width={120} height={23} rx={6} /></g>
        <g style={{ ...at(s === 0 ? 232 : s === 1 ? 176 : 154, s === 0 ? 24 : s === 1 ? 28 : 54, 1.4), ...seen(s < 3) }}><Glass /></g>
        <g style={{ ...at(228, s >= 3 ? 30 : 38), ...seen(s >= 3) }}>
          <path className="s-hot-line" d="M29 0L49 34H9ZM29 12V22M29 27.5V28" />
          <text className="s-mid s-hot" x={29} y={54} style={{ fontWeight: 700 }}>Louche !</text>
        </g>
      </>
    ),
  },
  yours: {
    steps: 4,
    draw: (s) => (
      <>
        {[14, 108, 202].map((x) => <rect key={x} className="s-dash" x={x} y={16} width={84} height={84} rx={9} style={{ opacity: .5 }} />)}
        <g style={at(202, 16)}><Box x={0} y={0} w={84} h={84} r={9} /><g style={at(24, 28, .9)}><Pad /></g></g>
        <g style={at(s >= 2 ? 14 : 108, 16)}><Box x={0} y={0} w={84} h={84} r={9} />{[24, 40, 56].map((y, i) => <Box key={y} x={16} y={y} w={52 - i * 12} h={6} r={3} c="s-soft" />)}</g>
        <g style={s === 0 || s === 1 ? at(14, 16) : s === 2 ? at(96, 8, 1.05) : at(108, 16)}>
          <Box x={0} y={0} w={84} h={84} r={9} c="s-on" />
          <path className="s-line" style={{ stroke: 'var(--panel)' }} d="M16 56L32 40L44 50L68 26" />
        </g>
        <Cursor x={s === 0 ? 150 : s === 1 ? 64 : 160} y={s === 0 ? 96 : 70} click={(s === 1 && 1) || (s === 3 && 2)} />
      </>
    ),
  },
  settings: {
    steps: 4,
    draw: (s) => (
      <>
        {[0, 1, 2].map((i) => {
          const on = s > i
          return (
            <g key={i} style={at(14 + i * 94, 12)}>
              <Box x={0} y={0} w={84} h={92} r={9} c={on ? 's-on' : 's-box'} />
              <g style={{ color: on ? 'var(--panel)' : 'var(--fg)' }}>
                <path className="s-line" style={{ stroke: 'currentColor' }}
                  d={i === 0 ? 'M42 54A17 17 0 1 1 42 20A17 17 0 0 1 42 54M42 20V54M42 26H55M42 34H58M42 42H58' : i === 1 ? 'M28 47H56C52 43 52 39 52 34A10 10 0 0 0 32 34C32 39 32 43 28 47M38 52A4 4 0 0 0 46 52M42 20V24' : 'M33 18H51A3 3 0 0 1 54 21V53A3 3 0 0 1 51 56H33A3 3 0 0 1 30 53V21A3 3 0 0 1 33 18M39 50H45'} />
              </g>
              <text className={`s-mid ${on ? 's-on-text' : ''}`} x={42} y={78}>{i === 0 ? 'Couleurs' : i === 1 ? 'Rappels' : 'Téléphone'}</text>
            </g>
          )
        })}
      </>
    ),
  },
}

const screen = 'M12 4H88A6 6 0 0 1 94 10V50A6 6 0 0 1 88 56H12A6 6 0 0 1 6 50V10A6 6 0 0 1 12 4M50 56V66M34 66H66'
/** Les dessins des réponses à « Tu fais quoi avec ton PC ? » */
export const profileDrawings: Record<ProfileId, ReactNode> = {
  games: <g style={at(17, 14, 1.65)}><Pad /></g>,
  stream: <><path className="s-line" d={screen} /><g style={at(32, 17, .9)}><Person /></g><circle className="s-live" cx={82} cy={15} r={4} /></>,
  work: <><path className="s-line" d="M20 12H50L62 24V69H20ZM50 12V24H62M31 12V4H63L74 15V60H62M29 37H53M29 47H53M29 57H43" /></>,
  all: (
    <>
      {[0, 1, 2, 3].map((i) => <Box key={i} x={14 + (i % 2) * 38} y={4 + Math.floor(i / 2) * 34} w={34} h={30} r={6} />)}
      <g style={at(21, 12.5, .5)}><Pad /></g><g style={at(64, 12.5)}><Play /></g>
      <path className="s-line" d="M23 48H39M23 54H39M23 60H33" />
      <path className="s-line" d="M69 45L77 48V55C77 60 69 63 69 63C69 63 61 60 61 55V48Z" />
    </>
  ),
}
